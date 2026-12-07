import csv,io,json,subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
root=Path('/home/user/doutor-momento2')
env=json.loads(subprocess.check_output(['bun','--env-file='+str(root/'.env'),'-e','console.log(JSON.stringify({password:process.env.DOUTOR_LOGIN_PASSWORD,origin:process.env.AUTH_PREVIEW_ORIGIN}))'],cwd=root,text=True))
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/google-chrome',headless=True,args=['--no-sandbox'])
    context=browser.new_context(viewport={'width':1440,'height':1000},accept_downloads=True)
    page=context.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    session=context.new_cdp_session(page)
    session.send('Network.enable',{'maxTotalBufferSize':200000000,'maxResourceBufferSize':100000000})
    page.goto(env['origin'],wait_until='networkidle',timeout=60000)
    page.get_by_label('Senha',exact=True).fill(env['password'])
    page.get_by_role('button',name='Entrar no dashboard').click()
    expect(page.get_by_role('heading',name='Controle de apontamentos')).to_be_visible(timeout=60000)
    page.get_by_label('Data inicial',exact=True).fill('2026-10-01')
    with page.expect_response(lambda r:'/api/rpc/dashboard/analysis' in r.url and r.status==200,timeout=90000) as response:
        page.get_by_label('Data final',exact=True).fill('2026-10-31')
    api=context.request.post(env['origin']+'/api/rpc/dashboard/analysis',data={'json':{'from':'2026-10-01','to':'2026-10-31','mode':'adjusted'}},timeout=90000)
    assert api.status==200,api.status
    payload=api.json()['json'];d=payload['data'];sync=payload['sync']
    assert not sync['error'],sync['error']
    assert len(d['categories']['days'])==31
    expect(page.locator('.sync-strip[data-fetching="true"]')).not_to_be_visible(timeout=90000)
    if sync['loadingPeriod']:
        expect(page.get_by_text('Carregando o período em partes:',exact=False)).to_be_visible()
        assert not sync['hasData'] or len(d['records'])>0
        page.screenshot(path=str(root/'tests/monthly-progress.png'),full_page=False)
        print(json.dumps({'stage':'revalidation','loadedParts':sync['loadedParts'],'totalParts':sync['totalParts'],'previousCompleteBaseAvailable':sync['hasData']},indent=2))
    if sync['hasData']:
        assert sync['hasData']
        expect(page.get_by_role('button',name='Exportar CSV',exact=True)).to_be_enabled(timeout=60000)
        expect(page.get_by_role('heading',name='Evolução diária',exact=True)).to_be_visible(timeout=60000)
        total=d['totalSeconds']
        assert total==sum(r['analysisSeconds'] for r in d['records'])
        assert d['shiftAudit']['originalSeconds']==sum(r['clippedSeconds'] for r in d['records'])
        assert d['shiftAudit']['originalSeconds']==d['shiftAudit']['adjustedSeconds']+d['shiftAudit']['excludedSeconds']
        assert total==sum(x['seconds'] for x in d['equipment'])
        assert total==sum(x['seconds'] for x in d['situations']['buckets'])
        assert total==sum(x['seconds'] for x in d['categories']['buckets'])
        assert total==sum(x['seconds'] for x in d['primary']['buckets'])
        assert d['totalCalendar']<=31*86400
        assert all(x['totalCalendar']<=86400 for x in d['categories']['days'])
        assert all(r['start']-r['sourceStartDate']==10800000 for r in d['records'])
        assert all(r['seconds']==(r['sourceEndDate']-r['sourceStartDate'])/1000 for r in d['records'])
        assert len(set(r['key'] for r in d['records']))==len(d['records'])
        assert abs(d['pareto'][-1]['cumulative']-100)<0.000001
        with page.expect_download(timeout=60000) as download:page.get_by_role('button',name='Exportar CSV',exact=True).click()
        rows=list(csv.reader(io.StringIO(Path(download.value.path()).read_text(encoding='utf-8-sig')),delimiter=';'))
        assert len(rows)-1==len(d['records'])
        assert sum(float(r[23]) for r in rows[1:])==total
        assert sum(float(r[13]) for r in rows[1:])==d['shiftAudit']['originalSeconds']
        assert sum(float(r[21]) for r in rows[1:])==d['shiftAudit']['excludedSeconds']
        page.screenshot(path=str(root/'tests/monthly-31-days.png'),full_page=False)
        page.set_viewport_size({'width':390,'height':844})
        assert page.evaluate('document.documentElement.scrollWidth<=window.innerWidth')
        page.screenshot(path=str(root/'tests/monthly-31-days-mobile.png'),full_page=False)
        print(json.dumps({'stage':'complete','realAPI':True,'days':31,'parts':sync['totalParts'],'records':len(d['records']),'adjustedSeconds':total,'originalSeconds':d['shiftAudit']['originalSeconds'],'excludedSeconds':d['shiftAudit']['excludedSeconds'],'csvRows':len(rows)-1,'calendarUnionBound':'passed','sourceClock':'passed','mobile':'passed','jsErrors':errors},indent=2))
    assert not errors,errors
    page.get_by_role('button',name='Sair do painel').click()
    expect(page.get_by_role('heading',name='Acesso ao painel')).to_be_visible(timeout=20000)
    browser.close()