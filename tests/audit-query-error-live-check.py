"""Inject transport errors only in the browser, with real snapshot contents."""
import copy,json,os,subprocess,time
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
root=Path('/home/user/doutor-momento2')
env=json.loads(subprocess.check_output(['bun','--env-file='+str(root/'.env'),'-e','console.log(JSON.stringify({password:process.env.DOUTOR_LOGIN_PASSWORD,origin:process.env.AUTH_PREVIEW_ORIGIN}))'],cwd=root,text=True))
expected=os.environ.get('AUDIT_EXPECT_STATUS','API conectada')
results=[]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox']);c=b.new_context(viewport={'width':1440,'height':1000})
 for view in ['analysis','read']:
  page=c.new_page();failing=[False];cache={}
  def report(route):
   if failing[0]:route.fulfill(status=503,content_type='application/json',body=json.dumps({'json':{'message':'Falha de transporte controlada pela auditoria'}}));return
   args=route.request.post_data_json['json'];key=json.dumps(args,sort_keys=True)
   if key not in cache:
    response=route.fetch(post_data=json.dumps({'json':{**args,'snapshotOnly':True}}),timeout=90000);assert response.status==200
    cache[key]=response.json()['json']
   data=copy.deepcopy(cache[key]);data['sync'].update(refreshing=False,error=None,stale=False,lastSuccess=int(time.time()*1000),nextAttempt=0)
   route.fulfill(status=200,content_type='application/json',body=json.dumps({'json':data}))
  page.route('**/api/rpc/dashboard/analysis',report);page.route('**/api/rpc/dashboard/read',report)
  page.goto(env['origin'],wait_until='networkidle',timeout=60000)
  if page.get_by_label('Senha',exact=True).count():
   page.get_by_label('Senha',exact=True).fill(env['password']);page.get_by_role('button',name='Entrar no dashboard',exact=True).click()
  expect(page.get_by_role('heading',name='Controle de apontamentos',exact=True)).to_be_visible(timeout=90000)
  if view=='read':
   page.get_by_role('button',name='Visão de filas',exact=True).click()
   expect(page.get_by_role('heading',name='Controle de filas.',exact=True)).to_be_visible(timeout=90000)
  expect(page.locator('.sync-strip button')).to_be_enabled(timeout=90000)
  value=page.get_by_test_id('kpi-0').inner_text() if view=='analysis' else page.locator('.kpi-value').first.inner_text()
  failing[0]=True
  with page.expect_response(lambda r:'/api/rpc/dashboard/'+view in r.url and r.status==503):page.locator('.sync-strip button').click()
  expect(page.get_by_role('alert')).to_contain_text('Service Unavailable')
  expect(page.locator('.sync-strip').locator('span').first).to_have_text(expected)
  if expected!='API conectada':assert page.locator('.sync-strip .sync-ok').count()==0
  page.locator('.sync-strip').screenshot(path=str(root/f'audit.report/query-error-{view}.png'))
  results.append({'view':view,'statusAfter503':expected,'basePreserved':page.get_by_test_id('kpi-0').inner_text()==value if view=='analysis' else page.locator('.kpi-value').first.inner_text()==value})
  assert results[-1]['basePreserved'];page.close()
 b.close()
(root/'audit.report/query-error-check.json').write_text(json.dumps(results,indent=2));print(json.dumps(results))
