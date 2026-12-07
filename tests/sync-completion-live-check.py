"""Historical check for the legacy syncProgress polling UI.
For the current scheduler, run selection-sync-live-check.py instead.

Real authenticated UI + browser-only controlled completion/failure signals.
All report data comes from snapshotOnly RPC. No QA events or state are persisted.
"""
import copy, json, os, subprocess, time
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

root = Path('/home/user/doutor-momento2')
env = json.loads(subprocess.check_output(['bun', '--env-file='+str(root/'.env'), '-e', 'console.log(JSON.stringify({password:process.env.DOUTOR_LOGIN_PASSWORD,origin:process.env.AUTH_PREVIEW_ORIGIN}))'], cwd=root, text=True))
results = []
report_cache = {}
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--no-sandbox'])
    saved_session = None
    for view, scenario in [('analysis','success'),('read','success'),('analysis','provider-error'),('analysis','progress-error'),('analysis','reload-error'),('analysis','filter-race')]:
        print('Testing', view, scenario, flush=True)
        context = browser.new_context(viewport={'width':1440,'height':1000}, storage_state=saved_session)
        page = context.new_page()
        # Optional bounded real historical window, to separate completion logic
        # from browser serialization/rendering cost of the current month.
        if os.environ.get("AUDIT_DAY"):
            page.clock.set_fixed_time(os.environ["AUDIT_DAY"] + "T15:00:00Z")
        errors, reports, polls = [], [], []
        pending = []
        baseline = {}
        attempt = int(time.time()*1000)
        final_stamp = attempt + 1000
        page.on('pageerror', lambda e: errors.append(str(e)))
        progress_url = env['origin']+'/api/rpc/dashboard/syncProgress'
        anonymous = p.request.new_context()
        assert anonymous.post(progress_url, data={'json':{'from':'2026-11-01','to':'2026-11-01','attempt':0}}).status == 401
        anonymous.dispose()
        def fulfill(route, payload):
            route.fulfill(status=200, content_type='application/json', body=json.dumps({'json':payload}))
        def report(route):
            original = route.request.post_data_json['json']
            name = route.request.url.rsplit('/',1)[-1]
            reports.append((name, dict(original)))
            # Forward via authenticated browser session, explicitly read-only.
            if original.get('snapshotOnly') and scenario == 'reload-error':
                route.fulfill(status=503, content_type='application/json', body=json.dumps({'json':{'message':'QA reload failure'}}))
                return
            key = json.dumps([name,{k:v for k,v in original.items() if k!='snapshotOnly'}],sort_keys=True)
            if key not in report_cache:
                response = route.fetch(post_data=json.dumps({'json':{**original,'snapshotOnly':True}}), timeout=90000)
                assert response.status == 200, (scenario, response.status, response.json().get('json',{}).get('message','RPC error'))
                report_cache[key] = response.json()['json']
            payload = copy.deepcopy(report_cache[key])
            assert payload['sync']['hasData'], payload['sync']
            baseline[name] = payload
            if name == view:
                is_new_filter = scenario == 'filter-race' and original.get('tag')
                payload['sync'].update(refreshing=not original.get('snapshotOnly') and not is_new_filter,
                    lastAttempt=attempt, nextAttempt=attempt+60000, error=None, stale=False,
                    lastSuccess=final_stamp if original.get('snapshotOnly') or is_new_filter else attempt-10000)
            else:
                payload['sync']['refreshing'] = False
            fulfill(route, payload)
        def progress(route):
            args = route.request.post_data_json['json']
            polls.append(args)
            if scenario == 'filter-race':
                pending.append(route)
                return
            if scenario == 'progress-error':
                route.fulfill(status=503, content_type='application/json', body=json.dumps({'json':{'message':'QA metadata failure'}}))
                return
            fulfill(route, {'requestedAttempt':args['attempt'],'refreshing':len(polls)==1,
                'lastSuccess':final_stamp, 'lastAttempt':attempt, 'nextAttempt':attempt+60000,
                'error':'API GRM HTTP 429. Última base válida preservada.' if scenario=='provider-error' and len(polls)>1 else None})
        page.route('**/api/rpc/dashboard/analysis', report)
        page.route('**/api/rpc/dashboard/read', report)
        page.route('**/api/rpc/dashboard/syncProgress', progress)
        page.goto(env['origin'], wait_until='domcontentloaded', timeout=60000)
        if saved_session is None:
            page.get_by_label('Senha', exact=True).fill(env['password'])
            page.get_by_role('button', name='Entrar no dashboard', exact=True).click()
        expect(page.get_by_role('heading', name='Controle de apontamentos', exact=True)).to_be_visible(timeout=90000)
        saved_session = context.storage_state()
        if view == 'read':
            page.get_by_role('button', name='Visão de filas', exact=True).click()
            expect(page.get_by_role('heading', name='Controle de filas.', exact=True)).to_be_visible(timeout=90000)
        start = time.perf_counter()
        if scenario == 'filter-race':
            expect(page.get_by_text('Atualizando dados…', exact=True)).to_be_visible(timeout=20000)
            page.wait_for_timeout(200)
            # Request is held in the browser, not at the provider/database.
            assert pending
            tag = baseline['analysis']['data']['equipment'][0]['tag']
            page.get_by_label('Equipamento', exact=True).select_option(tag)
            expect(page.locator('#logs tbody tr td:nth-child(2)').first).to_have_text(tag, timeout=90000)
            for route in pending:
                args = route.request.post_data_json['json']
                fulfill(route, {'requestedAttempt':args['attempt'],'refreshing':False,'lastSuccess':final_stamp,'lastAttempt':attempt,'nextAttempt':attempt+60000,'error':None})
            expect(page.get_by_text('Atualizando dados…', exact=True)).not_to_be_visible(timeout=20000)
            page.wait_for_timeout(2500)
            assert not any(r[1].get('snapshotOnly') for r in reports)
            assert page.get_by_label('Equipamento', exact=True).input_value() == tag
            assert all(v == tag for v in page.locator('#logs tbody tr td:nth-child(2)').all_text_contents())
        else:
            expect(page.get_by_text('Atualizando dados…', exact=True)).not_to_be_visible(timeout=20000)
            expect(page.locator('.sync-strip[data-fetching="true"]')).not_to_be_visible(timeout=20000)
            reloads = [r for r in reports if r[0]==view and r[1].get('snapshotOnly')]
            if scenario == 'success':
                assert len(reloads)==1, reports
                # Timestamp in the displayed strip proves the new response was applied.
                stamp = page.evaluate('(n) => new Date(n).toLocaleString("pt-BR", {timeZone:"America/Sao_Paulo"})', final_stamp)
                expect(page.locator('.period-note')).to_contain_text(stamp)
                d = baseline[view]['data']
                seconds = round(d['totalSeconds'] if view=='analysis' else d['queueSeconds'])
                expected = f'{seconds//3600:02}:{seconds%3600//60:02}:{seconds%60:02}'
                expect(page.locator('.kpi-value').first).to_have_text(expected)
            else:
                expect(page.get_by_text('Falha na sincronização', exact=True)).to_be_visible()
                text = '429' if scenario=='provider-error' else 'carregar os dados atualizados' if scenario=='reload-error' else 'confirmar o término'
                expect(page.get_by_role('alert')).to_contain_text(text)
                assert len(reloads)==(1 if scenario=='reload-error' else 0), reports
                expect(page.locator('.kpi-value').first).not_to_have_text('—')
            poll_count = len(polls)
            page.wait_for_timeout(2500)
            assert len(polls)==poll_count, 'Metadata polling continued after completion/failure'
        elapsed = round((time.perf_counter()-start)*1000)
        assert elapsed<20000, elapsed
        if scenario == 'success' and view == 'analysis':
            invalid = context.request.post(progress_url,data={'json':{'from':'2099-01-01','to':'2099-01-01','attempt':0}})
            assert invalid.status==400, (invalid.status, invalid.json())
            valid = context.request.post(progress_url,data={'json':{'from':'2026-11-01','to':'2026-11-01','attempt':0}})
            assert valid.status==200, (valid.status, valid.json())
            assert sorted(valid.json()['json'])==['error','lastAttempt','lastSuccess','nextAttempt','refreshing','requestedAttempt']
        assert not errors, errors
        page.locator('.sync-strip').screenshot(path=str(root/f'tests/sync-{view}-{scenario}.png'))
        results.append({'view':view,'scenario':scenario,'elapsedMsIncludingStopCheck':elapsed,'polls':len(polls),'snapshotReloads':sum(bool(r[1].get('snapshotOnly')) for r in reports),'jsErrors':errors})
        context.close()
    browser.close()
print(json.dumps({'browserOnlySignals':True,'realSnapshotData':True,'metadataAuthAndValidation':'passed','scenarios':results},ensure_ascii=False,indent=2))