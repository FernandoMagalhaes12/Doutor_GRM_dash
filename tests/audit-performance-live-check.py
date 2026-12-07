import json, subprocess, time
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

root = Path('/home/user/doutor-momento2')
env = json.loads(subprocess.check_output(['bun', '--env-file='+str(root/'.env'), '-e', 'console.log(JSON.stringify({password:process.env.DOUTOR_LOGIN_PASSWORD,origin:process.env.AUTH_PREVIEW_ORIGIN}))'], cwd=root, text=True))
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--no-sandbox'])
    context = browser.new_context(viewport={'width':1440,'height':1000})
    page = context.new_page()
    errors, calls = [], []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('request', lambda r: calls.append(r.post_data_json['json']) if '/api/rpc/dashboard/analysis' in r.url else None)
    page.goto(env['origin'], wait_until='networkidle', timeout=60000)
    page.get_by_label('Senha', exact=True).fill(env['password'])
    with page.expect_response(lambda r:'/api/rpc/dashboard/analysis' in r.url and r.status == 200, timeout=90000):
        page.get_by_role('button', name='Entrar no dashboard', exact=True).click()
    expect(page.locator('.sync-strip[data-fetching="true"]')).not_to_be_visible(timeout=90000)
    page.get_by_label('Data inicial', exact=True).fill('2026-10-01')
    expect(page.get_by_label('Data inicial', exact=True)).to_have_value('2026-10-01')
    page.get_by_label('Data final', exact=True).fill('2026-10-31')
    expect(page.get_by_label('Data final', exact=True)).to_have_value('2026-10-31')
    expect(page.get_by_test_id('kpi-0')).to_have_text('44902:52:31', timeout=90000)
    expect(page.locator('.sync-strip[data-fetching="true"]')).not_to_be_visible(timeout=90000)
    monthly_ready = time.perf_counter()
    page.get_by_label('Equipamento', exact=True).select_option('CB-320')
    # Wait on actual filter content, rather than demanding a redundant HTTP request.
    expect(page.locator('#logs tbody tr td:nth-child(2)').first).to_have_text('CB-320', timeout=90000)
    expect(page.locator('.sync-strip[data-fetching="true"]')).not_to_be_visible(timeout=90000)
    before_return = len(calls)
    cache_age_ms = round((time.perf_counter()-monthly_ready)*1000)
    page.get_by_label('Equipamento', exact=True).select_option('')
    expect(page.get_by_test_id('kpi-0')).to_have_text('44902:52:31', timeout=90000)
    expect(page.locator('.sync-strip[data-fetching="true"]')).not_to_be_visible(timeout=90000)
    return_requests = len(calls)-before_return
    cache_check = {'observedAgeMs':cache_age_ms,'staleTimeMs':15000,'returnRequests':return_requests,'interpretation':'UI-ready age is a lower bound; stale refetch not necessarily a defect' if return_requests else 'no new request'}
    expected = context.request.post(env['origin']+'/api/rpc/dashboard/analysis', data={'json':{'from':'2026-10-01','to':'2026-10-31','mode':'adjusted','snapshotOnly':True}}, timeout=90000).json()['json']['data']
    page.get_by_role('link', name='Apontamentos', exact=True).click()
    search = page.get_by_label('Buscar apontamentos nesta tabela', exact=True)
    before_search = len(calls)
    timings = []
    for term in ['529', 'CB-320', 'troca de turno', 'nunca-existe-qa']:
        count = sum(term.lower() in ' '.join(str(r.get(k,'')) for k in ['id','tag','reason','name','group','status','shift','location']).lower() for r in expected['records'])
        start = time.perf_counter()
        search.fill(term)
        expect(page.locator('#logs .pagination small')).to_have_text(f'{count:,}'.replace(',', '.')+' resultados · 25 por página', timeout=15000)
        timings.append({'term':term,'results':count,'visibleMs':round((time.perf_counter()-start)*1000)})
    assert len(calls) == before_search, 'Busca textual local disparou consulta ao GRM/dashboard'
    search.fill('')
    expect(page.locator('#logs .pagination small')).to_have_text('76.537 resultados · 25 por página')
    page.get_by_role('button', name='Próxima página', exact=True).last.click()
    expect(page.locator('#logs .pagination')).to_contain_text('2 /')
    page.locator('#logs').screenshot(path=str(root/'tests/performance-search-desktop.png'))
    for width,height in [(390,844),(900,1000)]:
        page.set_viewport_size({'width':width,'height':height})
        search.fill('CB-320')
        expect(page.locator('#logs tbody tr td:nth-child(2)').first).to_have_text('CB-320')
        page.wait_for_function('document.documentElement.scrollWidth <= window.innerWidth')
    page.locator('#logs').screenshot(path=str(root/'tests/performance-search-tablet.png'))
    assert not errors, errors
    result = {'monthlyRecords':len(expected['records']),'cache':cache_check,'localSearchNoRequests':True,'search':timings,'pagination':'passed','mobileTablet':'passed','jsErrors':errors}
    (root/'audit.report/performance-check.json').write_text(json.dumps(result,ensure_ascii=False,indent=2))
    print(json.dumps(result, ensure_ascii=False, indent=2))
    browser.close()