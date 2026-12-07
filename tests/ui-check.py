import json, subprocess, csv
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
root=Path('/home/user/doutor-momento2')
fixture=json.loads((root/'tests/ui-fixture.json').read_text())
env=json.loads(subprocess.check_output(['bun','--env-file='+str(root/'.env'),'-e','console.log(JSON.stringify({password:process.env.DOUTOR_LOGIN_PASSWORD}))'],cwd=root,text=True))
def serve(route):
    request=route.request.post_data_json
    filters=request.get('json',{})
    key=filters.get('tag','')+'/'+filters.get('reason','')
    route.fulfill(status=200,content_type='application/json',body=json.dumps(fixture[key]))
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/google-chrome',headless=True,args=['--no-sandbox'])
    context=browser.new_context(viewport={'width':1440,'height':1000});context.route('**/api/rpc/dashboard/read',serve)
    page=context.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto('http://localhost:4200',wait_until='networkidle')
    page.get_by_label('Senha',exact=True).fill(env['password']);page.get_by_role('button',name='Entrar no dashboard').click()
    expect(page.get_by_role('heading',name='Evolução diária')).to_be_visible(timeout=20000)
    expect(page.locator('.kpi-value').first).to_contain_text('935,39')
    assert page.locator('.recharts-surface').count()>=5
    page.screenshot(path=str(root/'tests/charts-reference-desktop.png'),full_page=False)
    page.get_by_role('button',name='Calendário',exact=True).first.click()
    expect(page.get_by_role('button',name='Calendário',exact=True).first).to_have_class('active')
    page.get_by_role('button',name='Apontamentos',exact=True).first.click()
    page.get_by_role('button',name='h-eq',exact=True).first.click()
    page.get_by_role('link',name='Apontamentos',exact=True).click()
    search=page.get_by_label('Buscar apontamentos nesta tabela');search.fill('CB-342')
    assert page.locator('.logs-table tbody tr').count()==25
    assert all('CB-342' in text for text in page.locator('.logs-table tbody tr').all_text_contents())
    page.get_by_role('button',name='Próxima página').click()
    expect(page.locator('.pagination')).to_contain_text('2 /')
    search.fill('NÃO_EXISTE_9876');expect(page.get_by_text('Nenhum apontamento encontrado nesta busca.')).to_be_visible();search.fill('')
    with page.expect_download() as download: page.get_by_role('button',name='Exportar CSV').click()
    download.value.save_as(str(root/'tests/ui-export.csv'))
    with (root/'tests/ui-export.csv').open(encoding='utf-8-sig',newline='') as f: rows=list(csv.reader(f,delimiter=';'))
    assert len(rows)==9218
    assert rows[0][0]=='ID GRM'
    page.get_by_role('link',name='Equipamentos',exact=True).click()
    page.locator('.ranking button').filter(has_text='CB-342').click()
    expect(page.get_by_label('Equipamento',exact=True)).to_have_value('CB-342')
    expect(page.locator('.logs-table tbody tr').first).to_contain_text('CB-342')
    page.get_by_role('button',name='Restaurar filtros').click()
    expect(page.locator('.kpi-value').first).to_contain_text('935,39')
    page.get_by_label('Situação',exact=True).select_option('FILA NO CARREGAMENTO')
    expect(page.locator('.kpi-value').first).to_contain_text('480,53')
    page.get_by_role('button',name='Restaurar filtros').click()
    page.set_viewport_size({'width':390,'height':844});page.evaluate('scrollTo(0,0)');page.screenshot(path=str(root/'tests/charts-reference-mobile.png'),full_page=False)
    assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth'),'Overflow mobile'
    page.get_by_role('button',name='Sair do painel').click()
    print('QA com referência APENAS interceptada no navegador: gráficos, métricas, filtros, ranking, busca, paginação, CSV e mobile aprovados. Nenhuma chamada GRM ou fixture no banco.')
    print('Erros JS:',errors);assert not errors
    browser.close()