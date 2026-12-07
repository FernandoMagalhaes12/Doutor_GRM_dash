import csv,io,json,subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
root=Path('/home/user/doutor-momento2')
env=json.loads(subprocess.check_output(['bun','--env-file='+str(root/'.env'),'-e','console.log(JSON.stringify({password:process.env.DOUTOR_LOGIN_PASSWORD,origin:process.env.AUTH_PREVIEW_ORIGIN}))'],cwd=root,text=True))
def verify(payload):
    d=payload['data'];a=d['shiftAudit']
    assert payload['sync']['hasData'],payload['sync']['error']
    assert not payload['sync']['error'],payload['sync']['error']
    assert d['totalSeconds']==sum(r['analysisSeconds'] for r in d['records'])
    assert a['originalSeconds']==a['adjustedSeconds']+a['excludedSeconds']
    for r in d['records']:
        assert r['clippedSeconds']==r['adjustedClippedSeconds']+r['excludedSeconds']
        assert r['seconds']==(r['end']-r['start'])/1000
        assert r['start']-r['sourceStartDate']==10800000
        if r['situationKey']!='TROCA DE TURNO/INSPECAO':
            assert r['excludedSeconds']==0
            assert r['adjustedClippedSeconds']==r['clippedSeconds']
    for key in ['situations','categories','primary']:
        assert sum(r['seconds'] for r in d[key]['buckets'])==d['totalSeconds']
    assert sum(r['seconds'] for r in d['equipment'])==d['totalSeconds']
    assert sum(r['excludedSeconds'] for r in a['daily'])==a['excludedSeconds']
    assert d['totalCalendar']<=len(d['categories']['days'])*86400
    assert all(r['totalCalendar']<=86400 for r in d['categories']['days'])
    return d
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/google-chrome',headless=True,args=['--no-sandbox'])
    context=browser.new_context(viewport={'width':1440,'height':1100},accept_downloads=True)
    page=context.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(env['origin'],wait_until='networkidle',timeout=60000)
    rpc=env['origin']+'/api/rpc/dashboard/'
    assert context.request.post(rpc+'shiftSettings',data={'json':{}}).status==401
    page.get_by_label('Senha',exact=True).fill(env['password'])
    def action(fn):
        with page.expect_response(lambda r:'/api/rpc/dashboard/analysis' in r.url and r.status==200,timeout=90000) as response:fn()
        d=verify(response.value.json()['json'])
        expect(page.locator('.sync-strip[data-fetching="true"]')).not_to_be_visible(timeout=90000)
        return d
    base=action(lambda:page.get_by_role('button',name='Entrar no dashboard',exact=True).click())
    assert base['shiftAudit']['mode']=='adjusted'
    expect(page.get_by_role('heading',name='Tempo dentro da jornada',exact=True)).to_be_visible()
    settings=context.request.post(rpc+'shiftSettings',data={'json':{}}).json()['json']
    assert settings['versions'][0]['effectiveFrom']=='2025-01-01'
    invalid={k:v for k,v in settings['versions'][0].items() if k not in ['id','createdAt']};invalid['dayEnd']='01:00'
    assert context.request.post(rpc+'saveShiftSettings',data={'json':{'policy':invalid,'expectedRevision':settings['revision']}}).status==400
    original=action(lambda:page.get_by_role('button',name='Original GRM',exact=True).click())
    assert original['totalSeconds']==original['shiftAudit']['originalSeconds']
    assert original['totalStarts']==base['totalStarts']
    assert original['averageSeconds']==base['averageSeconds']
    original_map={r['key']:r for r in original['records']}
    for r in base['records']:
        assert r['start']==original_map[r['key']]['start']
        assert r['seconds']==original_map[r['key']]['seconds']
    adjusted=action(lambda:page.get_by_role('button',name='Ajustado',exact=True).click())
    page.get_by_label('Selecionar situações',exact=True).click()
    selected=action(lambda:page.get_by_role('checkbox',name='TROCA DE TURNO/INSPECAO',exact=True).check())
    page.get_by_label('Selecionar situações',exact=True).click()
    assert selected['records']
    assert all(r['situationKey']=='TROCA DE TURNO/INSPECAO' for r in selected['records'])
    base_records={r['key']:r for r in adjusted['records']}
    for r in selected['records']:assert r['adjustedClippedSeconds']==base_records[r['key']]['adjustedClippedSeconds']
    with page.expect_download(timeout=60000) as dl:page.get_by_role('button',name='Exportar CSV',exact=True).click()
    rows=list(csv.DictReader(io.StringIO(Path(dl.value.path()).read_text(encoding='utf-8-sig')),delimiter=';'))
    assert len(rows)==len(selected['records'])
    assert sum(float(r['Segundos no filtro']) for r in rows)==selected['shiftAudit']['originalSeconds']
    assert sum(float(r['Segundos ajustados no filtro']) for r in rows)==selected['shiftAudit']['adjustedSeconds']
    assert sum(float(r['Segundos desconsiderados no filtro']) for r in rows)==selected['shiftAudit']['excludedSeconds']
    assert sum(float(r['Segundos da análise selecionada']) for r in rows)==selected['totalSeconds']
    assert all(r['Revisão dos parâmetros']==selected['shiftAudit']['revision'] for r in rows)
    page.locator('#shift-adjustment').screenshot(path=str(root/'tests/shift-adjustment-comparison.png'))
    page.get_by_text('Conferir descontos e participação por equipamento',exact=False).click()
    expect(page.get_by_role('button',name='Participação nos turnos',exact=True)).to_be_visible()
    page.get_by_role('button',name='Participação nos turnos',exact=True).click()
    assert page.locator('.shift-details table tbody tr').count()>0
    page.locator('#shift-adjustment').screenshot(path=str(root/'tests/shift-adjustment-audit.png'))
    page.get_by_text('Parâmetros de jornada e histórico de versões',exact=False).click()
    expect(page.get_by_label('Vigência da jornada',exact=True)).to_be_visible()
    assert page.get_by_label('Entrada diurno seg–sex',exact=True).input_value()=='07:00'
    assert page.get_by_label('Saída diurno seg–sex',exact=True).input_value()=='18:00'
    page.set_viewport_size({'width':390,'height':844})
    page.wait_for_function('document.documentElement.scrollWidth<=window.innerWidth',timeout=5000)
    assert page.evaluate('document.documentElement.scrollWidth<=window.innerWidth'),'Mobile overflow'
    page.locator('#shift-adjustment').screenshot(path=str(root/'tests/shift-adjustment-mobile.png'))
    page.set_viewport_size({'width':900,'height':1000})
    page.wait_for_function('document.documentElement.scrollWidth<=window.innerWidth',timeout=5000)
    assert page.evaluate('document.documentElement.scrollWidth<=window.innerWidth'),'Tablet overflow'
    page.get_by_role('button',name='Sair do painel',exact=True).click()
    expect(page.get_by_role('heading',name='Acesso ao painel')).to_be_visible(timeout=20000)
    assert context.request.post(rpc+'shiftSettings',data={'json':{}}).status==401
    valid={k:v for k,v in settings['versions'][0].items() if k not in ['id','createdAt']}
    assert context.request.post(rpc+'saveShiftSettings',data={'json':{'policy':valid,'expectedRevision':settings['revision']}}).status==401
    assert not errors,errors
    today=[r for r in selected['shiftAudit']['daily'] if r['date']=='2026-11-09']
    print(json.dumps({'realAPI':True,'records':len(base['records']),'selectedTurnRecords':len(selected['records']),'originalTurnSeconds':selected['shiftAudit']['originalSeconds'],'adjustedTurnSeconds':selected['shiftAudit']['adjustedSeconds'],'excludedTurnSeconds':selected['shiftAudit']['excludedSeconds'],'today09Nov':{'equipment':len(today),'originalSeconds':sum(r['originalSeconds'] for r in today),'adjustedSeconds':sum(r['adjustedSeconds'] for r in today),'excludedSeconds':sum(r['excludedSeconds'] for r in today)},'csvAudit':'passed','originalTimestampsAndStarts':'passed','classificationIndependentOfSituationFilter':'passed','settingsAuthAndValidation':'passed','mobileTablet':'passed','jsErrors':errors},ensure_ascii=False,indent=2))
    browser.close()