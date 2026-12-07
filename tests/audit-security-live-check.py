"""Read-only security checks; never persist QA policies or source data."""
import json,subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
root=Path('/home/user/doutor-momento2')
env=json.loads(subprocess.check_output(['bun','--env-file='+str(root/'.env'),'-e','console.log(JSON.stringify({password:process.env.DOUTOR_LOGIN_PASSWORD,origin:process.env.AUTH_PREVIEW_ORIGIN}))'],cwd=root,text=True))
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox']);c=b.new_context();page=c.new_page()
 origin=env['origin'];rpc=origin+'/api/rpc/dashboard/'
 checks={}
 for name,args in [('read',{'from':'2026-11-01','to':'2026-11-01','snapshotOnly':True}),('analysis',{'from':'2026-11-01','to':'2026-11-01','snapshotOnly':True}),('syncProgress',{'from':'2026-11-01','to':'2026-11-01','attempt':0}),('shiftSettings',{})]:
  r=c.request.post(rpc+name,data={'json':args});assert r.status==401;checks['unauth_'+name]=r.status
 # Invalid unauthenticated write input: authorization must reject it, no mutation.
 r=c.request.post(rpc+'saveShiftSettings',data={'json':{}});checks['unauth_saveShiftSettings']=r.status;assert r.status==401
 page.goto(origin,wait_until='networkidle',timeout=60000);page.get_by_label('Senha',exact=True).fill(env['password']);page.get_by_role('button',name='Entrar no dashboard',exact=True).click()
 expect(page.get_by_role('heading',name='Controle de apontamentos',exact=True)).to_be_visible(timeout=90000)
 evil='https://untrusted-audit.invalid'
 pre=c.request.fetch(rpc+'shiftSettings',method='OPTIONS',headers={'Origin':evil,'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'content-type'})
 read=c.request.post(rpc+'shiftSettings',headers={'Origin':evil},data={'json':{}})
 checks['foreign_origin']={'preflightStatus':pre.status,'allowOrigin':pre.headers.get('access-control-allow-origin'),'allowCredentials':pre.headers.get('access-control-allow-credentials'),'authenticatedReadStatus':read.status,'readAllowOrigin':read.headers.get('access-control-allow-origin')}
 assert read.status==200 and read.headers.get('access-control-allow-origin')==evil
 # Authentication handler itself has its own origin guard.
 auth=c.request.post(origin+'/api/auth/sign-in/email',headers={'Origin':evil},data={'email':'audit-invalid@example.invalid','password':'invalid-audit-password'})
 checks['authForeignOriginStatus']=auth.status;assert auth.status==403
 for args in [{'from':'2026-02-30','to':'2026-03-01'}, {'from':'2026-11-02','to':'2026-11-01'}, {'from':'2026-10-01','to':'2026-11-01'}, {'from':'2099-01-01','to':'2099-01-01'}, {'from':'2026-11-01','to':'2026-11-01','groups':['invalid']}]:
  r=c.request.post(rpc+'analysis',data={'json':args});assert r.status==400
 checks['invalidReportsRejected']=5
 health=c.request.get(origin+'/api/health');checks['health']=health.json()
 html=c.request.get(origin);checks['securityHeaders']={k:html.headers.get(k) for k in ['content-security-policy','x-content-type-options','strict-transport-security','referrer-policy']}
 (root/'audit.report/security-check.json').write_text(json.dumps(checks,indent=2))
 print(json.dumps(checks,indent=2));b.close()
