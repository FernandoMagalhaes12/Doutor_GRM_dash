"""One authenticated validation via the preview server and a read-only revision check."""
import json, subprocess, time
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parent.parent
creds = json.loads(subprocess.check_output(['bun','-e','console.log(JSON.stringify({origin:process.env.AUTH_PREVIEW_ORIGIN,password:process.env.DOUTOR_LOGIN_PASSWORD}))'],cwd=root,text=True))
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    ctx = browser.new_context()
    page = ctx.new_page()
    rpc = 'http://localhost:4200/api/rpc/dashboard/'
    dates = {'from':'2026-11-22','to':'2026-11-22'}
    assert ctx.request.post(rpc+'validateSelection',data={'json':dates}).status==401
    page.route('**/api/rpc/dashboard/validateSelection', lambda route: route.abort())
    page.goto(creds['origin'],wait_until='domcontentloaded')
    page.get_by_label('Senha', exact=True).fill(creds['password'])
    page.get_by_role('button',name='Entrar no dashboard',exact=True).click()
    expect(page.get_by_role('heading',name='Controle de apontamentos',exact=True)).to_be_visible(timeout=30000)
    token = page.evaluate("sessionStorage.getItem('doutor_session')")
    headers = {'Authorization':'Bearer '+token} if token else {}
    def req(name,args):
        return ctx.request.post(rpc+name,headers=headers,data={'json':args},timeout=85000)
    assert req('validateSelection',{'from':'2099-01-01','to':'2099-01-01'}).status==400
    prior = req('analysis',{**dates,'snapshotOnly':True})
    assert prior.status==200,prior.status
    before = prior.json()['json']['sync']['lastSuccess']
    started = time.monotonic()
    result = req('validateSelection',dates)
    elapsed = round((time.monotonic()-started)*1000)
    if result.status!=200:
        raise AssertionError(f'RPC validation returned HTTP {result.status} in {elapsed}ms')
    validation = result.json()['json']
    snap = req('analysis',{**dates,'snapshotOnly':True})
    assert snap.status==200,snap.status
    report = snap.json()['json']
    assert report['sync']['lastSuccess']==validation['lastSuccess']
    if validation['validated']:
        assert validation['lastSuccess'] > (before or 0) and report['data']['records']
    print(json.dumps({**{k:validation[k] for k in ('validated','hasData','lastSuccess','retryInMs','error')},'elapsedMs':elapsed,'snapshotRevisionMatches':True,'records':len(report['data']['records'])},ensure_ascii=False))
    browser.close()
