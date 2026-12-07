import json, subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
root=Path('/home/user/doutor-momento2')
env=json.loads(subprocess.check_output(['bun','--env-file='+str(root/'.env'),'-e','console.log(JSON.stringify({password:process.env.DOUTOR_LOGIN_PASSWORD}))'],cwd=root,text=True))
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/google-chrome',headless=True,args=['--no-sandbox'])
    context=browser.new_context(viewport={'width':1440,'height':1000})
    page=context.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto('http://localhost:4200',wait_until='networkidle')
    expect(page.get_by_role('heading',name='Acesso ao painel')).to_be_visible()
    page.screenshot(path=str(root/'tests/login-desktop.png'),full_page=True)
    unauthorized=context.request.post('http://localhost:4200/api/rpc/dashboard/read',data={'json':{'from':'2026-10-01','to':'2026-10-30'}})
    assert unauthorized.status==401,unauthorized.status
    signup=context.request.post('http://localhost:4200/api/auth/sign-up/email',data={'email':'test@example.com','password':'DontCreateThisAccount1','name':'Test'},headers={'Origin':'http://localhost:4200'})
    assert signup.status>=400,signup.status
    page.get_by_label('Senha',exact=True).fill(env['password'])
    page.get_by_role('button',name='Entrar no dashboard').click()
    expect(page.get_by_role('heading',name='Controle de apontamentos', exact=True)).to_be_visible(timeout=20000)
    page.wait_for_load_state('networkidle')
    expect(page.locator('.sync-strip[data-fetching="true"]')).not_to_be_visible(timeout=60000)
    page.screenshot(path=str(root/'tests/dashboard-live-desktop.png'),full_page=True)
    print('Login válido; cadastro público bloqueado; RPC sem sessão bloqueado.')
    api_errors=page.locator('[role=alert]').all_text_contents();print('Estado da API:',api_errors)
    page.get_by_role('link', name='Metodologia', exact=True).press('Enter')
    method = page.get_by_role('region', name='Metodologia', exact=True)
    expect(method).to_be_focused()
    method.get_by_text('Duração, calendário e métricas GRM', exact=True).press('Enter')
    expect(method.get_by_text('2 equipamentos × 1 hora simultânea', exact=False)).to_be_visible()
    page.set_viewport_size({'width':390,'height':844});page.screenshot(path=str(root/'tests/dashboard-live-mobile.png'),full_page=True)
    assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth'),'Overflow mobile'
    page.get_by_role('button',name='Sair do painel').click()
    expect(page.get_by_role('heading',name='Acesso ao painel')).to_be_visible(timeout=20000)
    assert page.evaluate('sessionStorage.getItem("doutor_session")') is None
    page.reload(wait_until='networkidle');expect(page.get_by_role('heading',name='Acesso ao painel')).to_be_visible()
    page.screenshot(path=str(root/'tests/login-mobile.png'),full_page=True)
    print('Logout e recarga sem acesso; mobile sem overflow; erros JS:',errors)
    assert not errors,errors
    browser.close()