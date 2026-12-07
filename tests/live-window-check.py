import csv, io, json, subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
root = Path('/home/user/doutor-momento2')
env = json.loads(subprocess.check_output(['bun', '--env-file='+str(root/'.env'), '-e', 'console.log(JSON.stringify({password:process.env.DOUTOR_LOGIN_PASSWORD,origin:process.env.AUTH_PREVIEW_ORIGIN}))'], cwd=root, text=True))
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--no-sandbox'])
    context = browser.new_context(viewport={'width':1440,'height':1000}, accept_downloads=True)
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(env['origin'], wait_until='networkidle', timeout=60000)
    page.get_by_label('Senha', exact=True).fill(env['password'])
    with page.expect_response(lambda r: '/api/rpc/dashboard/read' in r.url, timeout=60000) as response:
        page.get_by_role('button', name='Entrar no dashboard').click()
    assert response.value.status == 200
    payload = response.value.json()['json']
    assert payload['sync']['hasData'] and not payload['sync']['error'], payload['sync']['error']
    assert payload['audit']['accepted'] + payload['audit']['outsideQuery'] == payload['audit']['unique']
    expect(page.get_by_text('API conectada', exact=True)).to_be_visible(timeout=20000)
    expect(page.get_by_role('heading', name='Evolução diária')).to_be_visible()
    assert not page.locator('[role=alert]').count()
    page.screenshot(path=str(root/'tests/dashboard-validated-desktop.png'), full_page=True)
    with page.expect_download() as download:
        page.get_by_role('button', name='Exportar CSV', exact=True).click()
    rows = list(csv.reader(io.StringIO(Path(download.value.path()).read_text(encoding='utf-8-sig')), delimiter=';'))
    assert len(rows)-1 == len(payload['data']['records'])
    page.get_by_text('Metodologia e auditoria da integração').click()
    expect(page.get_by_text('Extras excluídos:', exact=False)).to_be_visible()
    page.set_viewport_size({'width':390,'height':844})
    page.screenshot(path=str(root/'tests/dashboard-validated-mobile.png'), full_page=True)
    assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth'), 'Overflow mobile'
    page.get_by_role('button', name='Sair do painel').click()
    expect(page.get_by_role('heading', name='Acesso ao painel')).to_be_visible(timeout=20000)
    assert not errors, errors
    print(json.dumps({'preview':'HTTPS real, sem interceptação','audit':payload['audit'],'recordsInPeriod':len(payload['data']['records']),'queueSeconds':payload['data']['queueSeconds'],'csvRows':len(rows)-1,'mobileOverflow':False,'jsErrors':errors}, ensure_ascii=False, indent=2))
    browser.close()