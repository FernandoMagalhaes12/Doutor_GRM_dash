import csv
import io
import json
import math
import re
import subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

root = Path('/home/user/doutor-momento2')
env = json.loads(subprocess.check_output(['bun', '--env-file='+str(root/'.env'), '-e', 'console.log(JSON.stringify({password:process.env.DOUTOR_LOGIN_PASSWORD,origin:process.env.AUTH_PREVIEW_ORIGIN}))'], cwd=root, text=True))
def hms(seconds):
    seconds = math.floor(seconds + 0.5)
    return f'{seconds//3600:02}:{seconds%3600//60:02}:{seconds%60:02}'
def integer(n):
    return f'{n:,}'.replace(',', '.')
def checked(response):
    payload = response.json()['json']
    assert payload['sync']['hasData'], payload['sync']
    d = payload['data']
    assert sum(r['analysisSeconds'] for r in d['records']) == d['totalSeconds']
    assert d['shiftAudit']['originalSeconds'] == d['shiftAudit']['adjustedSeconds'] + d['shiftAudit']['excludedSeconds']
    return d

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--no-sandbox'])
    context = browser.new_context(viewport={'width':1440,'height':1100}, accept_downloads=True)
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(env['origin'], wait_until='networkidle', timeout=60000)
    page.get_by_label('Senha', exact=True).fill(env['password'])
    with page.expect_response(lambda r: '/api/rpc/dashboard/analysis' in r.url and r.status == 200, timeout=90000) as response:
        page.get_by_role('button', name='Entrar no dashboard', exact=True).click()
    base = checked(context.request.post(env['origin']+'/api/rpc/dashboard/analysis',data={'json':{'from':page.get_by_label('Data inicial',exact=True).input_value(),'to':page.get_by_label('Data final',exact=True).input_value(),'mode':'adjusted','snapshotOnly':True}},timeout=90000))

    def verify_ui(d):
        expect(page.locator('.sync-strip[data-fetching="true"]')).not_to_be_visible(timeout=90000)
        for i,value in enumerate([hms(d['totalSeconds']),hms(d['totalCalendar']),integer(d['totalStarts']),hms(d['averageSeconds']) if d['totalStarts'] else '—']):
            expect(page.get_by_test_id('kpi-'+str(i))).to_have_text(value)
        expect(page.get_by_text('Apontamentos GRM no período', exact=True)).to_be_visible()
        expect(page.get_by_text('Média original GRM / apontamento', exact=True).first).to_be_visible()
        for field,key in [('shift-original','originalSeconds'),('shift-excluded','excludedSeconds'),('shift-adjusted','adjustedSeconds')]:
            expect(page.get_by_test_id(field)).to_have_text(hms(d['shiftAudit'][key]))
        expect(page.locator('.donut-center strong')).to_have_text(hms(d['totalSeconds']))
        totals = {}
        for bucket in d['categories']['buckets']:
            key = 'Manutenção' if bucket['key'] in ['Manutenção corretiva','Manutenção preventiva'] else bucket['key']
            totals[key] = totals.get(key,0) + bucket['seconds']
        grouped = sorted([(key,value) for key,value in totals.items() if value > 0],key=lambda item:(-item[1],item[0]))
        assert page.locator('.distribution-legend small').all_text_contents() == [hms(value) for key,value in grouped]
        summary = page.locator('section').filter(has=page.get_by_role('heading',name='Resumo por situação',exact=True))
        assert summary.locator('thead th').count() == 7
        expect(summary.get_by_role('columnheader',name='Calendário (HH:mm:ss)',exact=True)).to_be_visible()
        buckets = sorted(d['situations']['buckets'],key=lambda b:(-b['seconds'],b['name']))
        for i,b in enumerate(buckets[:12]):
            cells = summary.locator('tbody tr').nth(i).locator('td').all_text_contents()
            assert cells[2] == hms(b['seconds']), cells
            assert cells[3] == str(b['starts'])
            assert cells[4] == (hms(b['fullSeconds']/b['starts']) if b['starts'] else '—')
            assert cells[5] == hms(b['calendar'])
        foot = summary.locator('tfoot td').all_text_contents()
        assert foot[2] == hms(d['totalSeconds']) and foot[5] == hms(d['totalCalendar'])
        calendar = page.locator('.calendar-panel')
        assert calendar.locator('thead th').count() == len(d['primary']['buckets'])+2
        assert calendar.locator('tfoot td').last.inner_text() == hms(d['totalCalendar'])
        assert not page.get_by_role('button',name='Inícios',exact=True).count()
        assert all(re.fullmatch(r'\d{2,}:\d{2}:\d{2}', v.strip()) for v in page.locator('#logs tbody tr td:nth-child(10)').all_text_contents())

    verify_ui(base)
    page.locator('.kpi-grid').screenshot(path=str(root/'tests/duration-cards-desktop.png'))
    page.locator('.overview-grid').screenshot(path=str(root/'tests/duration-overview-desktop.png'))
    page.locator('section').filter(has=page.get_by_role('heading',name='Resumo por situação',exact=True)).screenshot(path=str(root/'tests/duration-summary-desktop.png'))
    for width,height in [(390,844),(900,1000)]:
        page.set_viewport_size({'width':width,'height':height})
        page.wait_for_function('document.documentElement.scrollWidth <= window.innerWidth', timeout=5000)
        assert page.locator('.kpi-value').evaluate_all('(els) => els.every(el => el.scrollWidth <= el.clientWidth)'), 'Clipped card duration'
        page.locator('.kpi-grid').screenshot(path=str(root/f'tests/duration-cards-{width}.png'))
    page.set_viewport_size({'width':1440,'height':1100})
    page.get_by_label('Data inicial', exact=True).fill('2026-10-01')
    with page.expect_response(lambda r: '/api/rpc/dashboard/analysis' in r.url and r.status==200 and r.request.post_data_json['json']['to']=='2026-10-31', timeout=90000) as monthly_response:
        page.get_by_label('Data final', exact=True).fill('2026-10-31')
    expect(page.locator('.sync-strip[data-fetching="true"]')).not_to_be_visible(timeout=90000)
    # The 40 MB report exceeds Chromium's inspector cache; read it through the
    # authenticated request context and verify the rendered UI against that data.
    monthly = checked(context.request.post(env['origin']+'/api/rpc/dashboard/analysis',data={'json':{'from':'2026-10-01','to':'2026-10-31','mode':'adjusted','snapshotOnly':True}},timeout=90000))
    verify_ui(monthly)
    with page.expect_download(timeout=60000) as download:
        page.get_by_role('button',name='Exportar CSV',exact=True).click()
    rows = list(csv.DictReader(io.StringIO(Path(download.value.path()).read_text(encoding='utf-8-sig')),delimiter=';'))
    assert len(rows) == len(monthly['records'])
    assert sum(float(r['Segundos da análise selecionada']) for r in rows) == monthly['totalSeconds']
    assert sum(float(r['Segundos no filtro']) for r in rows) == monthly['shiftAudit']['originalSeconds']
    assert all(r['Tempo no filtro HH:mm:ss'] == hms(float(r['Segundos no filtro'])) for r in rows)
    for width,height in [(1440,1100),(390,844),(900,1000)]:
        page.set_viewport_size({'width':width,'height':height})
        page.wait_for_function('document.documentElement.scrollWidth <= window.innerWidth',timeout=5000)
        assert page.locator('.kpi-value').evaluate_all('(els) => els.every(el => el.scrollWidth <= el.clientWidth)'), 'Clipped monthly duration'
    page.get_by_role('button',name='Apontamentos',exact=True).first.click()
    page.get_by_role('button',name='Calendário',exact=True).first.click()
    page.get_by_role('button',name='h-eq',exact=True).first.click()
    page.set_viewport_size({'width':1440,'height':1100})
    with page.expect_response(lambda r: '/api/rpc/dashboard/read' in r.url and r.status==200,timeout=90000) as queue_response:
        page.get_by_role('button',name='Visão de filas',exact=True).click()
    queue = queue_response.value.json()['json']['data']
    for i,seconds in enumerate([queue['queueSeconds']]+[b['seconds'] for b in queue['buckets']]):
        expect(page.locator('.kpi-value').nth(i)).to_have_text(hms(seconds))
    assert page.locator('.donut-center strong').inner_text() == hms(queue['totalSeconds'])
    page.locator('.kpi-grid').screenshot(path=str(root/'tests/duration-queue-desktop.png'))
    page.set_viewport_size({'width':390,'height':844})
    page.wait_for_function('document.documentElement.scrollWidth <= window.innerWidth',timeout=5000)
    assert page.locator('.kpi-value').evaluate_all('(els) => els.every(el => el.scrollWidth <= el.clientWidth)')
    assert not errors, errors
    print(json.dumps({'realData':True,'defaultCalendar':hms(base['totalCalendar']),'defaultEquipment':hms(base['totalSeconds']),'monthlyCalendar':hms(monthly['totalCalendar']),'monthlyEquipment':hms(monthly['totalSeconds']),'monthlyRecords':len(monthly['records']),'monthlyCSV':'unchanged seconds and columns verified','cardsTablesDistribution':'HH:mm:ss verified','pointLabels':'passed','mobileTabletAndLongHours':'passed','originalQueueSeconds':queue['queueSeconds'],'jsErrors':errors},ensure_ascii=False,indent=2))
    page.get_by_role('button',name='Sair do painel',exact=True).click()
    expect(page.get_by_role('heading',name='Acesso ao painel')).to_be_visible(timeout=20000)
    browser.close()