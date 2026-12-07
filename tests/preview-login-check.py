import json, subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
root=Path('/home/user/doutor-momento2')
env=json.loads(subprocess.check_output(['bun','--env-file='+str(root/'.env'),'-e','console.log(JSON.stringify({password:process.env.DOUTOR_LOGIN_PASSWORD,origin:process.env.AUTH_PREVIEW_ORIGIN}))'],cwd=root,text=True))
origin=env['origin']
# Login uses the actual HTTPS preview origin. No GRM query is needed to
# diagnose access: intercept only the dashboard query, never authentication.
placeholder={'json':{'data':{'records':[],'tags':[],'shifts':[],'days':[],'buckets':[]},'sync':{'hasData':False,'stale':True,'error':None,'lastSuccess':None,'nextAttempt':0},'audit':None,'query':None}}
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/google-chrome',headless=True,args=['--no-sandbox'])
    context=browser.new_context(viewport={'width':390,'height':844})
    context.route('**/api/rpc/dashboard/read',lambda r:r.fulfill(status=200,content_type='application/json',body=json.dumps(placeholder)))
    page=context.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(origin,wait_until='networkidle',timeout=60000)
    expect(page.get_by_role('heading',name='Acesso ao painel')).to_be_visible()
    denied=context.request.post(origin+'/api/auth/sign-in/email',data={'email':'invalid@example.com','password':'Invalid-QA-password-only'},headers={'Origin':'https://not-authorized.example'})
    assert denied.status==403,denied.status
    page.get_by_label('Senha',exact=True).fill('Invalid-QA-password-only')
    page.get_by_role('button',name='Entrar no dashboard').click()
    expect(page.get_by_role('alert')).to_contain_text('E-mail ou senha não conferem',timeout=20000)
    page.get_by_label('Senha',exact=True).fill(env['password'])
    page.get_by_role('button',name='Entrar no dashboard').click()
    expect(page.get_by_role('heading',name='Controle de filas.')).to_be_visible(timeout=20000)
    page.reload(wait_until='networkidle')
    expect(page.get_by_role('heading',name='Controle de filas.')).to_be_visible(timeout=20000)
    page.get_by_role('button',name='Sair do painel').click()
    expect(page.get_by_role('heading',name='Acesso ao painel')).to_be_visible(timeout=20000)
    assert not errors,errors
    print('Prévia HTTPS real: login, persistência após recarga e logout aprovados; origem não autorizada bloqueada (403); erro de senha distinguido. Nenhuma chamada GRM.')
    browser.close()