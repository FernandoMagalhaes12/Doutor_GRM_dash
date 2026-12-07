import csv, io, json, math, subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
root=Path('/home/user/doutor-momento2')
env=json.loads(subprocess.check_output(['bun','--env-file='+str(root/'.env'),'-e','console.log(JSON.stringify({password:process.env.DOUTOR_LOGIN_PASSWORD,origin:process.env.AUTH_PREVIEW_ORIGIN}))'],cwd=root,text=True))
def hms(n):
 n=math.floor(n+.5);return f'{n//3600:02}:{n%3600//60:02}:{n%60:02}'
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
 c=b.new_context(viewport={'width':1440,'height':1100},accept_downloads=True);page=c.new_page();errors=[]
 page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto(env['origin'],wait_until='networkidle',timeout=60000)
 page.get_by_label('Senha',exact=True).fill(env['password'])
 with page.expect_response(lambda r:'/api/rpc/dashboard/analysis' in r.url and r.status==200,timeout=90000) as res:
  page.get_by_role('button',name='Entrar no dashboard',exact=True).click()
 card=page.locator('.distribution-drilldown')
 def settle():expect(page.locator('.sync-strip[data-fetching="true"]')).not_to_be_visible(timeout=90000)
 def current():
  args={'from':page.get_by_label('Data inicial',exact=True).input_value(),'to':page.get_by_label('Data final',exact=True).input_value(),'mode':'adjusted','snapshotOnly':True}
  group=page.get_by_label('Categoria',exact=True).input_value()
  args['groups']=['Manutenção corretiva','Manutenção preventiva'] if group=='Manutenção' else [group] if group else []
  args['reasons']=reasons[:]
  response=c.request.post(env['origin']+'/api/rpc/dashboard/analysis',data={'json':args},timeout=90000)
  assert response.status==200
  d=response.json()['json']['data']
  assert sum(r['analysisSeconds'] for r in d['records'])==d['totalSeconds']
  assert d['shiftAudit']['originalSeconds']==d['shiftAudit']['adjustedSeconds']+d['shiftAudit']['excludedSeconds']
  expect(page.get_by_test_id('kpi-0')).to_have_text(hms(d['totalSeconds']),timeout=90000)
  expect(card.locator('.donut-center strong')).to_have_text(hms(d['totalSeconds']))
  return d
 reasons=[];settle();d=current()
 totals={}
 for x in d['categories']['buckets']:
  k='Manutenção' if x['key'] in ['Manutenção corretiva','Manutenção preventiva'] else x['key'];totals[k]=totals.get(k,0)+x['seconds']
 expected=sorted([(k,v) for k,v in totals.items() if v>0],key=lambda x:(-x[1],x[0]))
 assert card.locator('.distribution-choice').all_text_contents()==[k for k,v in expected]
 assert card.locator('.distribution-legend small').all_text_contents()==[hms(v) for k,v in expected]
 card.get_by_role('button',name='Analisar Manutenção',exact=True).click();settle();d=current()
 assert all(r['group'] in ['Manutenção corretiva','Manutenção preventiva'] for r in d['records'])
 expect(card).to_have_attribute('data-level','situations')
 positive=sorted([x for x in d['situations']['buckets'] if x['seconds']>0],key=lambda x:(-x['seconds'],x['name']))
 assert card.locator('.distribution-choice').count()==len(positive)
 key=positive[0]['key'];name=positive[0]['name'];reasons=[key]
 card.get_by_role('button',name='Analisar '+name,exact=True).focus();page.keyboard.press('Enter');settle();d=current()
 assert all(r['situationKey']==key for r in d['records'])
 with page.expect_download() as dl:page.get_by_role('button',name='Exportar CSV',exact=True).click()
 rows=list(csv.DictReader(io.StringIO(Path(dl.value.path()).read_text(encoding='utf-8-sig')),delimiter=';'))
 assert len(rows)==len(d['records'])
 assert sum(float(r['Segundos da análise selecionada']) for r in rows)==d['totalSeconds']
 # Existing refresh, with the selection retained; no provider bypass in app code.
 expect(page.locator('.sync-strip button')).to_be_enabled(timeout=180000)
 page.locator('.sync-strip button').click();settle()
 expect(page.get_by_label('Categoria',exact=True)).to_have_value('Manutenção')
 expect(card.locator('.distribution-path')).to_contain_text(name)
 for width in [390,900,1440]:
  page.set_viewport_size({'width':width,'height':1100})
  page.wait_for_function('document.documentElement.scrollWidth <= innerWidth',timeout=10000)
  card.screenshot(path=str(root/f'tests/distribution-drilldown-{width}.png'))
 card.get_by_role('button',name='Voltar aos apontamentos do grupo',exact=True).click();reasons=[];settle();current()
 before=[page.get_by_label(x,exact=True).input_value() for x in ['Data inicial','Data final','Equipamento','Estado operacional API']]
 card.get_by_role('button',name='Voltar aos grupos · limpar seleção',exact=True).click();settle();current()
 assert before==[page.get_by_label(x,exact=True).input_value() for x in ['Data inicial','Data final','Equipamento','Estado operacional API']]
 expect(card).to_have_attribute('data-level','groups')
 assert not errors,errors
 print(json.dumps({'groups':expected,'maintenanceTypes':len(positive),'selectedCsvRows':len(rows),'javascriptErrors':errors},ensure_ascii=False))
 b.close()
