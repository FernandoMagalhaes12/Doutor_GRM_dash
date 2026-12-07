"""Check the maintenance drill-down and CSV using saved GRM data without querying the provider."""
import csv, io, json, subprocess
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parent.parent
creds = json.loads(subprocess.check_output(['bun', '-e', 'console.log(JSON.stringify({password:process.env.DOUTOR_LOGIN_PASSWORD,origin:process.env.AUTH_PREVIEW_ORIGIN}))'], cwd=root, text=True))

def is_report(response):
    return response.url.endswith('/dashboard/analysis') and response.status == 200

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    page = browser.new_page(viewport={'width':1440, 'height':1000}, accept_downloads=True)
    page.clock.set_fixed_time('2026-11-03T15:00:00Z')
    page.route('**/api/rpc/dashboard/validateSelection', lambda route: route.abort())
    errors = []
    page.on('pageerror', lambda err: errors.append(type(err).__name__))
    page.goto(creds['origin'], wait_until='domcontentloaded')
    page.get_by_label('Senha', exact=True).fill(creds['password'])
    with page.expect_response(is_report, timeout=45000) as initial:
        page.get_by_role('button', name='Entrar no dashboard', exact=True).click()
    full = initial.value.json()['json']['data']
    maintenance = {'Aguardando manutenção','Manutenção preventiva','Manutenção corretiva'}
    expected = [r for r in full['records'] if r['group'] in maintenance]
    assert {r['group'] for r in expected} == maintenance
    chart = page.get_by_role('region', name='Distribuição interativa das horas')
    with page.expect_response(is_report) as group:
        chart.get_by_role('button', name='Analisar Manutenção', exact=True).click()
    grouped = group.value.json()['json']['data']
    assert len(grouped['records']) == len(expected)
    assert grouped['totalSeconds'] == sum(r['analysisSeconds'] for r in expected)
    with page.expect_response(is_report) as reason:
        chart.get_by_role('button', name='Analisar AG MANUTENCAO', exact=True).click()
    selected = reason.value.json()['json']['data']
    assert selected['records'] and {r['group'] for r in selected['records']} == {'Aguardando manutenção'}
    export = page.get_by_role('button',name='Exportar CSV',exact=True)
    expect(export).to_be_enabled()
    with page.expect_download() as download:
        export.click()
    rows = list(csv.DictReader(io.StringIO(Path(download.value.path()).read_text(encoding='utf-8-sig')), delimiter=';'))
    assert len(rows) == len(selected['records'])
    assert {r['Categoria catálogo'] for r in rows} == {'Aguardando manutenção'}
    assert {r['Apontamento API'] for r in rows} == {'AG MANUTENCAO'}
    with page.expect_response(is_report) as downtime:
        page.get_by_label('Categoria', exact=True).select_option('Parada Operacional')
    stopped = downtime.value.json()['json']['data']
    assert stopped['records'] and not any(r['reason'] == 'AG MANUTENCAO' for r in stopped['records'])
    page.set_viewport_size({'width':390,'height':844})
    page.wait_for_function('document.documentElement.scrollWidth <= innerWidth', timeout=10000)
    assert not errors, errors
    print(json.dumps({'maintenanceRecords':len(expected),'awaitingMaintenanceRecords':len(rows),'outsideOperationalDowntime':True,'csvMatches':True,'mobileOverflow':False,'jsErrors':errors}))
    browser.close()
