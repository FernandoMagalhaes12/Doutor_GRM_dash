import csv
import io
import json
import subprocess
from datetime import datetime, timezone
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

root = Path('/home/user/doutor-momento2')
env = json.loads(subprocess.check_output(['bun', '--env-file=' + str(root / '.env'), '-e', 'console.log(JSON.stringify({password:process.env.DOUTOR_LOGIN_PASSWORD,origin:process.env.AUTH_PREVIEW_ORIGIN}))'], cwd=root, text=True))
turn = 'TROCA DE TURNO/INSPECAO'
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--no-sandbox'])
    context = browser.new_context(viewport={'width':1440, 'height':1100}, accept_downloads=True)
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(env['origin'], wait_until='networkidle', timeout=60000)
    page.get_by_label('Senha', exact=True).fill(env['password'])
    with page.expect_response(lambda r: '/api/rpc/dashboard/analysis' in r.url and r.status == 200, timeout=90000):
        page.get_by_role('button', name='Entrar no dashboard', exact=True).click()
    with page.expect_response(lambda r: '/api/rpc/dashboard/analysis' in r.url and r.status == 200, timeout=90000) as response:
        page.get_by_label('Data inicial', exact=True).fill('2026-11-09')
    payload = response.value.json()['json']
    d = payload['data']
    assert page.get_by_label('Data final', exact=True).input_value() == '2026-11-09'
    assert payload['sync']['hasData'], payload['sync']
    assert d['shiftAudit']['mode'] == 'adjusted'
    assert d['finish'] <= int(datetime(2026,11,9,21,tzinfo=timezone.utc).timestamp()*1000), 'Independent check is specifically for daytime before 18:00 Brasilia'
    day_start = int(datetime(2026,11,9,10,tzinfo=timezone.utc).timestamp()*1000)
    target = [r for r in d['records'] if r['situationKey'] == turn]
    for r in d['records']:
        assert r['clippedSeconds'] == r['adjustedClippedSeconds'] + r['excludedSeconds']
        assert r['seconds'] == (r['end']-r['start'])/1000
        if r['situationKey'] == turn:
            expected = max(0, min(r['end'], d['finish']) - max(r['start'], day_start))/1000
            assert expected == r['adjustedClippedSeconds'], (r['id'], expected, r['adjustedClippedSeconds'])
            assert all(a >= day_start for a,b in r['retainedIntervals'])
        else:
            assert r['excludedSeconds'] == 0
            assert r['adjustedClippedSeconds'] == r['clippedSeconds']
    original_turn = sum(r['clippedSeconds'] for r in target)
    adjusted_turn = sum(r['adjustedClippedSeconds'] for r in target)
    excluded_turn = sum(r['excludedSeconds'] for r in target)
    assert original_turn == adjusted_turn + excluded_turn
    assert sum(r['analysisSeconds'] for r in d['records']) == d['totalSeconds']
    for key in ['situations','categories','primary']:
        assert sum(b['seconds'] for b in d[key]['buckets']) == d['totalSeconds']
    bucket = next(b for b in d['situations']['buckets'] if b['key'] == turn)
    assert bucket['seconds'] == adjusted_turn
    with page.expect_download(timeout=60000) as download:
        page.get_by_role('button', name='Exportar CSV', exact=True).click()
    rows = list(csv.DictReader(io.StringIO(Path(download.value.path()).read_text(encoding='utf-8-sig')), delimiter=';'))
    assert len(rows) == len(d['records'])
    assert sum(float(r['Segundos da análise selecionada']) for r in rows) == d['totalSeconds']
    assert sum(float(r['Segundos desconsiderados no filtro']) for r in rows) == excluded_turn
    page.locator('#method summary').click()
    expect(page.get_by_role('heading', name='Troca de turno/inspeção — o que corrigimos', exact=True)).to_be_visible()
    expect(page.get_by_text('Conferência no filtro atual', exact=True)).to_be_visible()
    page.locator('#method').screenshot(path=str(root/'tests/turn-change-method-desktop.png'))
    page.set_viewport_size({'width':390,'height':844})
    page.wait_for_function('document.documentElement.scrollWidth <= window.innerWidth', timeout=5000)
    expect(page.get_by_role('heading', name='Troca de turno/inspeção — o que corrigimos', exact=True)).to_be_visible()
    page.locator('#method').screenshot(path=str(root/'tests/turn-change-method-mobile.png'))
    assert not errors, errors
    summary = {
        'date':'2026-11-09', 'query':payload['query'], 'records':len(d['records']),
        'turnRecords':len(target), 'turnEquipment':len(set(r['tag'] for r in target)),
        'originalTotalSeconds':d['shiftAudit']['originalSeconds'], 'adjustedTotalSeconds':d['totalSeconds'],
        'originalTurnSeconds':original_turn, 'adjustedTurnSeconds':adjusted_turn, 'excludedTurnSeconds':excluded_turn,
        'adjustedShare':adjusted_turn/d['totalSeconds']*100 if d['totalSeconds'] else 0,
        'originalShare':original_turn/d['shiftAudit']['originalSeconds']*100 if d['shiftAudit']['originalSeconds'] else 0,
        'pendingSeconds':d['shiftAudit']['pendingSeconds'], 'provisionalExcludedSeconds':d['shiftAudit']['provisionalExcludedSeconds'],
        'turnBefore07RetainedSeconds':0, 'independentDaytimeIntersection':'passed', 'otherSituationsUnchanged':'passed',
        'csvAndAggregates':'passed', 'methodologyDesktopMobile':'passed', 'jsErrors':errors,
        'topRetainedEquipment':[{'tag':tag, 'adjustedSeconds':sum(r['adjustedClippedSeconds'] for r in target if r['tag']==tag)} for tag in sorted(set(r['tag'] for r in target), key=lambda tag: -sum(r['adjustedClippedSeconds'] for r in target if r['tag']==tag))[:10]],
    }
    (root/'tests/turn-change-day-summary.json').write_text(json.dumps(summary, ensure_ascii=False, indent=2))
    print(json.dumps(summary, ensure_ascii=False, indent=2))
    page.get_by_role('button', name='Sair do painel', exact=True).click()
    expect(page.get_by_role('heading', name='Acesso ao painel')).to_be_visible(timeout=20000)
    browser.close()