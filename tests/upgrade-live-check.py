import csv,io,json,subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
root=Path('/home/user/doutor-momento2')
env=json.loads(subprocess.check_output(['bun','--env-file='+str(root/'.env'),'-e','console.log(JSON.stringify({password:process.env.DOUTOR_LOGIN_PASSWORD,origin:process.env.AUTH_PREVIEW_ORIGIN}))'],cwd=root,text=True))
def verify(payload):
    d=payload['data']
    assert payload['sync']['hasData'],payload['sync']['error']
    # Provider availability is not a prerequisite for using a valid snapshot.
    # An error must remain explicit while integrity/auth/filter checks still pass.
    if payload['sync']['error']:assert payload['sync']['lastSuccess']>0
    assert sum(r['analysisSeconds'] for r in d['records'])==d['totalSeconds']
    assert d['shiftAudit']['originalSeconds']==d['shiftAudit']['adjustedSeconds']+d['shiftAudit']['excludedSeconds']
    assert sum(e['seconds'] for e in d['equipment'])==d['totalSeconds']
    assert sum(b['seconds'] for b in d['situations']['buckets'])==d['totalSeconds']
    assert sum(b['seconds'] for b in d['categories']['buckets'])==d['totalSeconds']
    assert sum(b['seconds'] for b in d['primary']['buckets'])==d['totalSeconds']
    assert sum(x['totalCalendar'] for x in d['primary']['days'])==d['totalCalendar']
    assert all(r['seconds']==(r['end']-r['start'])/1000 for r in d['records'])
    assert all(r['start']-r['sourceStartDate']==10800000 for r in d['records'])
    assert all(r['end']-r['sourceEndDate']==10800000 for r in d['records'])
    if d['pareto']:assert abs(d['pareto'][-1]['cumulative']-100)<0.000001
    return d
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',headless=True,args=['--no-sandbox'])
    context=b.new_context(viewport={'width':1440,'height':1000},accept_downloads=True)
    page=context.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    displayed=[]
    # Read large reports through authenticated HTTP; inspector bodies can be evicted.
    page.goto(env['origin'],wait_until='networkidle',timeout=60000)
    rpc=env['origin']+'/api/rpc/dashboard/analysis'
    denied=context.request.post(rpc,data={'json':{'from':'2026-11-01','to':'2026-11-01'}})
    assert denied.status==401,denied.status
    page.get_by_label('Senha',exact=True).fill(env['password'])
    def action(fn):
        with page.expect_response(lambda r:'/api/rpc/dashboard/analysis' in r.url and r.status==200,timeout=60000) as response:fn()
        expect(page.locator('.sync-strip[data-fetching="true"]')).not_to_be_visible(timeout=60000)
        expect(page.get_by_text('Atualizando dados…',exact=True)).not_to_be_visible(timeout=60000)
        args=dict(response.value.request.post_data_json['json']);args['snapshotOnly']=True
        payload=context.request.post(rpc,data={'json':args},timeout=90000).json()['json'];displayed.append(payload);verify(payload)
        return payload
    base=action(lambda:page.get_by_role('button',name='Entrar no dashboard').click());data=verify(base)
    def restore():
        # A fresh query-cache hit legitimately emits no HTTP response.
        page.get_by_role('button',name='Restaurar filtros',exact=True).click()
        seconds=round(data['totalSeconds'])
        expect(page.get_by_test_id('kpi-0')).to_have_text(f'{seconds//3600:02}:{seconds%3600//60:02}:{seconds%60:02}',timeout=60000)
        for label in ['Categoria','Equipamento','Estado operacional API']:
            expect(page.get_by_label(label,exact=True)).to_have_value('')
    expect(page.get_by_role('heading',name='Controle de apontamentos')).to_be_visible()
    for invalid in [{'from':'2099-01-01','to':'2099-01-01'},{'from':'2026-01-01','to':'2026-02-02'},{'from':'2026-02-30','to':'2026-03-01'}]:
        rejected=context.request.post(rpc,data={'json':invalid})
        assert rejected.status==400,(invalid,rejected.status)
    expect(page.get_by_text('Falha na sincronização' if base['sync']['error'] else 'Dados atrasados' if base['sync']['stale'] else 'API conectada',exact=True)).to_be_visible()
    if base['sync']['error']:
        expect(page.get_by_role('alert')).to_contain_text(base['sync']['error'])
        expect(page.get_by_role('alert')).to_contain_text('Os indicadores usam a última base válida.')
    expect(page.get_by_role('heading',name='Evolução diária',exact=True)).to_be_visible()
    expect(page.get_by_role('heading',name='Evolução diária por categoria',exact=True)).to_be_visible()
    expect(page.get_by_role('heading',name='Pareto dos apontamentos',exact=True)).to_be_visible()
    assert len([x for x in data['catalogue'] if x['group']!='Não catalogado'])==77
    assert not page.get_by_text('Foco da próxima investigação',exact=True).count()
    page.screenshot(path=str(root/'tests/upgrade-desktop.png'),full_page=True)
    page.get_by_role('button',name='Calendário',exact=True).first.click()
    page.get_by_role('button',name='Apontamentos',exact=True).first.click()
    page.get_by_role('button',name='h-eq',exact=True).first.click()
    page.get_by_label('Selecionar situações',exact=True).click()
    one=action(lambda:page.get_by_role('checkbox',name='PRODUZINDO/OPERANDO',exact=True).check())
    assert all(r['situationKey']=='PRODUZINDO/OPERANDO' for r in one['data']['records'])
    two=action(lambda:page.get_by_role('checkbox',name='FILA NO CARREGAMENTO',exact=True).check())
    assert len(two['data']['situations']['buckets'])==2
    assert all(r['situationKey'] in ['PRODUZINDO/OPERANDO','FILA NO CARREGAMENTO'] for r in two['data']['records'])
    page.get_by_label('Selecionar situações',exact=True).click()
    with page.expect_download() as dl:page.get_by_role('button',name='Exportar CSV',exact=True).click()
    rows=list(csv.reader(io.StringIO(Path(dl.value.path()).read_text(encoding='utf-8-sig')),delimiter=';'))
    assert len(rows)-1==len(two['data']['records'])
    assert sum(float(r[13]) for r in rows[1:])==two['data']['totalSeconds']
    assert all(r[8] and r[9] for r in rows[1:])
    assert all(float(r[17])-float(r[16])==float(r[11])*1000 for r in rows[1:])
    expected_start=next((r for r in data['records'] if r['id']=='52972338'),None)
    if expected_start:
        assert expected_start['sourceStartDate']==1793954449000
        assert expected_start['start']==1793965249000
    page.screenshot(path=str(root/'tests/upgrade-two-situations.png'),full_page=True)
    maintenance=action(lambda:page.get_by_label('Categoria',exact=True).select_option('Manutenção corretiva'))
    assert all(r['group']=='Manutenção corretiva' for r in maintenance['data']['records'])
    restore()
    if data['equipment']:
        tag=data['equipment'][0]['tag']
        equipment=action(lambda:page.get_by_label('Equipamento',exact=True).select_option(tag))
        assert all(r['tag']==tag for r in equipment['data']['records'])
    restore()
    if data['statuses']:
        status=data['statuses'][0]
        state=action(lambda:page.get_by_label('Estado operacional API',exact=True).select_option(status))
        assert all(r['status']==status for r in state['data']['records'])
    restore()
    page.set_viewport_size({'width':390,'height':844})
    page.screenshot(path=str(root/'tests/upgrade-mobile.png'),full_page=True)
    assert page.evaluate('document.documentElement.scrollWidth<=window.innerWidth'),'Mobile overflow'
    page.get_by_label('Selecionar situações',exact=True).click()
    assert page.evaluate('document.documentElement.scrollWidth<=window.innerWidth'),'Picker mobile overflow'
    expect(page.get_by_role('checkbox',name='EXEC MANUT PREVENTIVA',exact=True)).to_be_attached()
    page.get_by_label('Selecionar situações',exact=True).click()
    page.set_viewport_size({'width':900,'height':1000})
    page.get_by_label('Selecionar situações',exact=True).click()
    assert page.evaluate('document.documentElement.scrollWidth<=window.innerWidth'),'Picker tablet overflow'
    page.get_by_label('Selecionar situações',exact=True).click()
    page.set_viewport_size({'width':1440,'height':1000})
    clock=action(lambda:page.get_by_label('Equipamento',exact=True).select_option('CB-327'))
    movement=next(r for r in clock['data']['records'] if r['id']=='52972338')
    assert movement['start']==1793965249000
    page.get_by_label('Buscar apontamentos nesta tabela',exact=True).fill('52972338')
    expect(page.locator('#logs tbody tr')).to_have_count(1)
    expect(page.locator('#logs tbody tr')).to_contain_text('08:40:49')
    page.locator('#logs').screenshot(path=str(root/'tests/grm-clock-corrected.png'))
    page.get_by_label('Buscar apontamentos nesta tabela',exact=True).fill('')
    restore()
    with page.expect_response(lambda r:'/api/rpc/dashboard/read' in r.url and r.status==200,timeout=60000) as legacy:page.get_by_role('button',name='Visão de filas',exact=True).click()
    old=legacy.value.json()['json']
    assert old['sync']['hasData']
    if old['sync']['error']:assert old['sync']['lastSuccess']>0
    expect(page.get_by_role('heading',name='Controle de filas.')).to_be_visible()
    expect(page.get_by_role('heading',name='Distribuição das horas',exact=True)).to_be_visible()
    expect(page.get_by_role('heading',name='Pareto dos apontamentos',exact=True)).to_be_visible()
    assert not page.get_by_text('Foco da próxima investigação',exact=True).count()
    page.screenshot(path=str(root/'tests/upgrade-queue-preserved.png'),full_page=True)
    page.get_by_role('button',name='Sair do painel').click()
    expect(page.get_by_role('heading',name='Acesso ao painel')).to_be_visible(timeout=20000)
    denied=context.request.post(rpc,data={'json':{'from':'2026-11-01','to':'2026-11-01'}})
    assert denied.status==401,denied.status
    assert not errors,errors
    print(json.dumps({'realAPI':True,'catalogue':77,'allRecords':len(data['records']),'allSeconds':data['totalSeconds'],'selectedCSVRows':len(rows)-1,'legacyQueueSeconds':old['data']['queueSeconds'],'singleMultipleCategoryEquipmentStatusFilters':'passed','mobileTablet':'passed','unauthenticatedRPCAndInvalidDates':'passed','grmClockAndRawCSV':'passed','providerErrorAtStart':base['sync']['error'],'lastValidBase':base['sync']['lastSuccess'],'jsErrors':errors},ensure_ascii=False,indent=2))
    b.close()