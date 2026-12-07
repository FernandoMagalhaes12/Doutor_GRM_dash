"""Check dashboard and CSV against an authenticated historical GRM snapshot."""
import csv, io, json, math, subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parent.parent
env = json.loads(subprocess.check_output(['bun', '--env-file='+str(root/'.env'), '-e', 'console.log(JSON.stringify({password:process.env.DOUTOR_LOGIN_PASSWORD,origin:process.env.AUTH_PREVIEW_ORIGIN}))'], cwd=root, text=True))
def hms(seconds):
    n = math.floor(seconds + 0.5)
    return f'{n//3600:02d}:{n%3600//60:02d}:{n%60:02d}'

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    context = browser.new_context(viewport={'width':1440,'height':1000}, accept_downloads=True)
    page = context.new_page()
    page.clock.set_fixed_time('2026-11-03T15:00:00Z')
    errors, sent = [], []
    page.on('pageerror', lambda e: errors.append(str(e)))
    def use_saved_snapshot(route):
        args = route.request.post_data_json['json']
        sent.append(args)
        route.continue_(post_data=json.dumps({'json':{**args,'snapshotOnly':True}}))
    page.route('**/api/rpc/dashboard/analysis', use_saved_snapshot)
    page.goto(env['origin'], wait_until='domcontentloaded', timeout=60000)
    page.get_by_label('Senha', exact=True).fill(env['password'])
    with page.expect_response(lambda r: '/api/rpc/dashboard/analysis' in r.url and r.status==200, timeout=90000) as response:
        page.get_by_role('button', name='Entrar no dashboard', exact=True).click()
    adjusted = response.value.json()['json']['data']
    assert sent[0]['from']=='2026-11-01' and sent[0]['to']=='2026-11-03', sent[0]
    assert adjusted['shiftAudit']['version']=='shift-overlap-v2-weekend'
    assert adjusted['records']
    assert adjusted['shiftAudit']['excludedSeconds'] > 0
    expect(page.get_by_test_id('kpi-0')).to_have_text(hms(adjusted['totalSeconds']))
    expect(page.get_by_test_id('shift-excluded')).to_have_text(hms(adjusted['shiftAudit']['excludedSeconds']))
    with page.expect_download(timeout=30000) as download:
        page.get_by_role('button', name='Exportar CSV', exact=True).click()
    rows = list(csv.DictReader(io.StringIO(Path(download.value.path()).read_text(encoding='utf-8-sig')), delimiter=';'))
    assert len(rows)==len(adjusted['records'])
    assert sum(float(row['Segundos da análise selecionada']) for row in rows)==adjusted['totalSeconds']
    assert sum(float(row['Segundos desconsiderados no filtro']) for row in rows)==adjusted['shiftAudit']['excludedSeconds']
    with page.expect_response(lambda r: '/api/rpc/dashboard/analysis' in r.url and r.status==200, timeout=90000) as response:
        page.get_by_role('button', name='Original GRM', exact=True).click()
    original = response.value.json()['json']['data']
    assert original['shiftAudit']['mode']=='original'
    expect(page.get_by_test_id('kpi-0')).to_have_text(hms(original['totalSeconds']))
    assert original['totalSeconds']-adjusted['totalSeconds']==adjusted['shiftAudit']['excludedSeconds']
    page.set_viewport_size({'width':390,'height':844})
    page.wait_for_function('document.documentElement.scrollWidth <= innerWidth', timeout=10000)
    assert not errors, errors
    print(json.dumps({'records':len(rows),'originalSeconds':original['totalSeconds'],'adjustedSeconds':adjusted['totalSeconds'],'excludedSeconds':adjusted['shiftAudit']['excludedSeconds'],'csvMatched':True,'mobileOverflow':False,'jsErrors':errors}))
    browser.close()