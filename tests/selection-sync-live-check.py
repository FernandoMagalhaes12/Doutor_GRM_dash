"""Exercise the browser scheduler; only synchronization replies are simulated.
Report data comes from authenticated historical GRM snapshots. No provider calls.
"""
import json
import subprocess
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parent.parent
env = json.loads(subprocess.check_output(['bun', '-e', 'console.log(JSON.stringify({password:process.env.DOUTOR_LOGIN_PASSWORD,origin:process.env.AUTH_PREVIEW_ORIGIN}))'], cwd=root, text=True))
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    context = browser.new_context(viewport={'width':1440,'height':1000})
    page = context.new_page()
    page.clock.install(time='2026-11-03T15:00:00Z')
    validation, reports, failures, snapshots = [], [], [], {}
    page.on('pageerror', lambda exc: failures.append(str(exc)))
    revision = 100
    branch = 'initial'
    held = []

    def send(route, payload):
        route.fulfill(status=200, content_type='application/json', body=json.dumps({'json':payload}))

    def report(route):
        args = route.request.post_data_json['json']
        assert args.get('snapshotOnly') is True
        name = route.request.url.rsplit('/',1)[-1]
        reports.append((name,args))
        # Keep the browser test deterministic without replacing real KPI data.
        cache_key = json.dumps([name,args], sort_keys=True)
        if cache_key not in snapshots:
            response = route.fetch(timeout=40000)
            assert response.status == 200, response.status
            snapshots[cache_key] = response.json()['json']
        payload = snapshots[cache_key]
        payload['sync']['lastSuccess'] = revision if payload['sync']['hasData'] else None
        send(route, payload)

    def validate(route):
        global revision
        args = route.request.post_data_json['json']
        validation.append(args)
        if branch == 'hold':
            held.append(route)
            return
        if branch == 'waiting' or (branch == 'initial' and len(validation) == 1):
            send(route, {'validated':False,'lastSuccess':revision,'retryInMs':12000,'error':'API GRM HTTP 429.'})
        elif branch == 'stale':
            send(route, {'validated':True,'lastSuccess':revision+1,'retryInMs':60000,'error':None})
        else:
            revision += 1
            send(route, {'validated':True,'lastSuccess':revision,'retryInMs':60000,'error':None})

    page.route('**/api/rpc/dashboard/analysis', report)
    page.route('**/api/rpc/dashboard/read', report)
    page.route('**/api/rpc/dashboard/validateSelection', validate)
    page.goto(env['origin'], wait_until='domcontentloaded')
    page.get_by_label('Senha', exact=True).fill(env['password'])
    page.get_by_role('button',name='Entrar no dashboard',exact=True).click()
    heading = page.get_by_role('heading',name='Controle de apontamentos',exact=True)
    expect(heading).to_be_visible(timeout=30000)
    connected = page.get_by_text('API conectada',exact=True)
    error = page.get_by_text('Falha na sincronização · nova tentativa automática',exact=True)
    expect(error).to_be_visible(timeout=30000)
    expect(page.get_by_text('Última base válida desta seleção', exact=False)).to_be_visible(timeout=30000)
    expect(page.get_by_test_id('kpi-0')).not_to_have_text('—')
    original = page.get_by_test_id('kpi-0').inner_text()
    assert len(validation)==1 and len(reports)==1
    page.clock.fast_forward(8000)
    assert len(validation)==1 and len(reports)==1
    page.clock.fast_forward(4500)
    expect(connected).to_be_visible(timeout=30000)
    expect(page.get_by_test_id('kpi-0')).to_have_text(original)
    assert len(validation)==2 and len(reports)==2
    page.clock.fast_forward(55_000)
    assert len(validation)==2
    page.clock.fast_forward(6_000)
    expect(connected).to_be_visible(timeout=30000)
    assert len(validation)==3 and len(reports)==3

    branch = 'hold'
    equipment = page.get_by_label('Equipamento',exact=True)
    tag = equipment.locator('option').nth(1).evaluate('(option) => option.value')
    equipment.select_option(tag)
    expect(page.get_by_text('Validando com o GRM…',exact=True)).to_be_visible()
    with page.expect_request('**/api/rpc/dashboard/validateSelection'):
        page.clock.fast_forward(300)
    assert len(held)==1
    branch = 'waiting'
    equipment.select_option('')
    expect(connected).to_have_count(0)
    page.clock.fast_forward(300)
    expect(error).to_be_visible()
    send(held[0], {'validated':True,'lastSuccess':revision,'retryInMs':60000,'error':None})
    expect(error).to_be_visible()
    assert len(validation)==5

    branch = 'stale'
    page.clock.fast_forward(12_500)
    expect(page.get_by_text('O GRM respondeu, mas não foi possível carregar a base validada.',exact=False)).to_be_visible(timeout=30000)
    expect(connected).to_have_count(0)
    assert len(validation)==6

    branch = 'success'
    page.get_by_role('button',name='Visão de filas',exact=True).click()
    expect(page.get_by_role('heading',name='Controle de filas.',exact=True)).to_be_visible()
    page.clock.fast_forward(350)
    expect(connected).to_be_visible(timeout=30000)
    assert len(validation)==7
    page.get_by_label('Data inicial',exact=True).fill('2026-11-02')
    with page.expect_request('**/api/rpc/dashboard/validateSelection'):
        page.clock.fast_forward(350)
    assert validation[-1]=={'from':'2026-11-02','to':'2026-11-03'}
    page.set_viewport_size({'width':390,'height':844})
    page.wait_for_function('document.documentElement.scrollWidth <= innerWidth')
    expect(page.locator('.sync-strip:not([data-fetching="true"])')).to_be_visible()
    page.unroute_all(behavior="wait")
    browser.close()
    assert not failures, failures
    print(json.dumps({'validationRequests':len(validation),'snapshotReads':len(reports),'retryAfterRespected':True,'refreshAfter60Seconds':True,'discardedOldFilter':True,'staleRevisionRejected':True,'bothViews':True,'mobileOverflow':False,'jsErrors':failures}))
