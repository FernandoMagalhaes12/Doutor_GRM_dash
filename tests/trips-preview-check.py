"""Check authenticated trip reporting with one live lookup, plus mocked UI edge states."""
import json
import os
import subprocess
from collections import Counter, defaultdict
from math import floor
from datetime import date, datetime, timedelta
import re
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parent.parent
PASSWORD, PORT, TEST_TOKEN = json.loads(subprocess.check_output(
    ['bun', '-e', 'console.log(JSON.stringify([process.env.DOUTOR_LOGIN_PASSWORD,require("./__ports.cjs").website,process.env.GRM_TRIP_API_TOKEN]))'],
    cwd=ROOT, text=True,
))
ORIGIN = os.environ.get('TRIPS_CHECK_ORIGIN', f'http://localhost:{PORT}')
RPC = '/api/rpc/trips/report'
FIELDS = {'id', 'endDate', 'endHour', 'shift', 'transportTag', 'transportModel', 'executedSource', 'executedDestiny', 'materialType', 'lithology', 'cycleSeconds'}

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    page = browser.new_page(viewport={'width': 1440, 'height': 1000})
    page.route('**/api/rpc/dashboard/validateSelection', lambda route: route.abort())
    requests = []
    errors = []
    page.on('request', lambda request: requests.append(1) if request.url.endswith(RPC) else None)
    page.on('pageerror', lambda error: errors.append(type(error).__name__))
    page.goto(ORIGIN, wait_until='domcontentloaded')
    page.get_by_label('Senha', exact=True).fill(PASSWORD)
    with page.expect_response(lambda r: r.url.endswith('/api/auth/sign-in/email')) as signin:
        page.get_by_role('button', name='Entrar no dashboard', exact=True).click()
    assert signin.value.status == 200, f'signin status={signin.value.status}'
    expect(page.get_by_role('heading', name='Controle de apontamentos', exact=True)).to_be_visible(timeout=25_000)
    expect(page.get_by_text('MOMENTO 2 · GRM', exact=True)).to_have_count(0)
    expect(page.get_by_role('button', name='Visão de filas')).to_have_count(0)
    with page.expect_response(lambda r: r.url.endswith(RPC), timeout=45_000) as live:
        page.get_by_role('button', name='Relatório de Viagens', exact=True).click()
    expect(page.get_by_role('heading', name='Relatório de viagens', exact=True)).to_be_visible()
    expect(page.get_by_role('button', name='Consultar viagens')).to_have_count(0)
    start = page.get_by_label('Data inicial', exact=True)
    end = page.get_by_label('Data final', exact=True)
    live_end = date.fromisoformat(end.input_value())
    live_start = date.fromisoformat(start.input_value())
    assert (live_end - live_start).days == 6
    days = [(live_start + timedelta(days=n)).isoformat() for n in range(7)]
    def localized(n):
        return f'{n:,}'.replace(',', '.')
    response = live.value
    if response.status != 200:
        try:
            code = response.json().get('json', {}).get('code')
        except Exception:
            code = None
        raise AssertionError(f'live RPC status={response.status} code={code if code in {"BAD_REQUEST", "UNAUTHORIZED", "TOO_MANY_REQUESTS", "SERVICE_UNAVAILABLE", "BAD_GATEWAY", "INTERNAL_SERVER_ERROR"} else None}')
    result = response.json()['json']
    assert 'test' not in result and result['codeMine'] == 'azu'
    rows = {}
    for row in result['rows']:
        rows.setdefault(str(row['id']).strip(), row)
    count = len(rows)
    assert count > 0 and all(set(row) <= FIELDS for row in result['rows'])
    assert TEST_TOKEN and TEST_TOKEN not in response.text(), 'credential leaked'
    expect(page.get_by_text('código de teste', exact=False)).to_have_count(0)
    assert all('cycleSeconds' in row for row in rows.values())
    total = page.locator('.trip-kpi').filter(has_text='Total de viagens').locator('strong')
    expect(page.get_by_text('Equip. de carga', exact=False)).to_have_count(0)
    def day(row):
        raw = (row.get('endDate') or '').strip()
        for fmt in ('%Y-%m-%d', '%d/%m/%Y', '%d/%b/%Y'):
            try:
                return datetime.strptime(raw, fmt).date().isoformat()
            except ValueError:
                pass
        return ''
    def clock(row):
        raw = (row.get('endHour') or '').strip()
        for fmt in ('%H:%M:%S', '%H:%M', '%I:%M:%S %p', '%I:%M %p'):
            try:
                return datetime.strptime(raw, fmt).time().isoformat()
            except ValueError:
                pass
        return ''
    for preset in ('Diurnas', 'Noturnas', 'Personalizado'):
        expect(page.get_by_role('button', name=preset, exact=True)).to_have_count(0)
    expect(page.get_by_label('Hora inicial', exact=True)).to_have_value('')
    expect(page.get_by_label('Hora final', exact=True)).to_have_value('')
    expect(total).to_have_text(localized(count))
    expect(page.get_by_text(f'{localized(count)} de {localized(count)} viagens únicas', exact=False)).to_be_visible()
    valid_end = [row for row in rows.values() if day(row) and clock(row)]
    latest = max(valid_end, key=lambda row: (day(row), clock(row)))
    expect(page.locator('.trip-latest')).to_contain_text(latest['endHour'])
    expect(page.locator('.trip-hero')).to_have_css('border-left-width', '1px')
    expect(page.locator('.trip-nav button[aria-pressed="true"]')).to_have_css('border-left-width', '0px')
    expect(page.locator('.view-switch .active')).to_have_css('border-bottom-width', '1px')
    expect(page.get_by_text('Atualização automática', exact=True)).to_be_visible()
    expect(page.get_by_text('Próxima em', exact=False)).to_be_visible()
    expect(page.locator('.trip-donut .recharts-pie')).to_be_visible()
    if shot := os.environ.get('TRIPS_SCREENSHOT'):
        page.screenshot(path=shot, mask=[page.locator('.trip-latest'), page.locator('.trip-donut-legend'), page.locator('.trip-breakdown li span:first-child')], mask_color='#dce5ef')
    def label(row, key, upper=False):
        text = (row.get(key) or '').strip()
        return (text.upper() if upper else text) or 'Não informado'
    def classification(row, field):
        def known(raw):
            text = (raw or '').strip()
            if not text or re.fullmatch(r'n\s*/\s*a|n[aã]o\s+informado|[-–—]', text, re.I):
                return None
            if re.fullmatch(r'est[eé]ril\s+comum', text, re.I):
                return 'Estéril comum'
            if re.fullmatch(r'est[eé]ril', text, re.I):
                return 'Estéril'
            if re.fullmatch(r'areia|brita\s+\d+', text, re.I):
                return ' '.join(text.split()).capitalize()
            return text
        reported = known(row.get(field))
        if reported:
            return lithology_name(reported) if field == 'lithology' else reported
        front = (row.get('executedSource') or '').strip()
        if re.match(r'miguel\s+congo(?:$|[\s–—-])', front, re.I):
            return 'Estéril comum'
        yard = re.fullmatch(r'p[aá]tio\s+2\s*[-–—]\s*(.+)', front, re.I)
        if yard and (material := known(yard[1])):
            return material.capitalize()
        return 'Não informado'
    def is_waste(row):
        material = classification(row, 'materialType').casefold()
        return material == 'estéril comum' or (material in ('waste', 'estéril') and classification(row, 'lithology') == 'Estéril comum')
    def lithology_name(text):
        return text[:1] + text[1:].lower() if text == text.upper() else text
    def cycle(group):
        measured = [row['cycleSeconds'] for row in group if row['cycleSeconds'] is not None]
        if not measured:
            return '—', 0
        seconds = floor(sum(measured) / len(measured) + 0.5)
        return f'{seconds // 3600:02d}:{seconds // 60 % 60:02d}:{seconds % 60:02d}', len(measured)
    def num(text):
        return int(text.replace('.', '').strip())
    def cells(table, section='tbody'):
        return {text[0]: text[1:] for tr in table.locator(f'{section} tr').all()
                if (text := [cell.strip() for cell in tr.locator('th, td').all_text_contents()])}
    nav = page.get_by_role('navigation', name='Visões de viagens')
    def view(title):
        link = nav.get_by_role('button', name=title, exact=True)
        link.click()
        expect(link).to_have_attribute('aria-pressed', 'true')
    trucks = Counter(label(row, 'transportTag', True) for row in rows.values())
    groups = defaultdict(list)
    for row in rows.values():
        groups[label(row, 'executedSource')].append(row)
    average, covered = cycle(rows.values())
    expect(page.locator('.trip-kpi').filter(has_text='Caminhões com viagens').locator('strong')).to_have_text(str(len(trucks) - ('Não informado' in trucks)))
    expect(page.locator('.trip-kpi').filter(has_text='Ciclo médio com filas').locator('strong')).to_have_text(average)
    expect(page.get_by_text(f'{localized(covered)} de {localized(count)} viagens com ciclo válido', exact=True)).to_be_visible()
    page.get_by_role('button', name='Média por dia', exact=True).click()
    expect(nav.get_by_role('button', name='Dados diários')).to_have_attribute('aria-pressed', 'true')
    view('Visão geral')
    page.get_by_role('button', name='Ciclo médio com filas', exact=True).press('Enter')
    expect(page.locator('#trip-method-cycle summary')).to_be_focused()
    expect(page.get_by_text('Ciclo médio = soma dos ciclos válidos', exact=False)).to_be_visible()
    view('Visão geral')
    volume = page.locator('[data-volume-m3]')
    waste_toggle = page.get_by_role('button', name='Somente estéril', exact=True)
    live_waste = [row for row in rows.values() if is_waste(row)]
    live_waste_count = len(live_waste)
    expect(volume).to_have_count(0)
    view('Volume de estéril')
    def check_volume(data, dates):
        common = [row for row in data if is_waste(row)]
        expect(volume).to_have_attribute('data-volume-m3', str(len(common) * 13))
        by_day = Counter(day(row) for row in common)
        by_hour = Counter(clock(row)[:2] for row in common)
        date_buckets = [(date.fromisoformat(iso).strftime('%d/%m'), by_day[iso]) for iso in dates]
        hour_buckets = [(f'{h:02d}h', by_hour[f'{h:02d}']) for h in range(24)]
        for title, selector, buckets in [('Volume por dia', '.recharts-bar' if len(dates) == 1 else '.recharts-area', date_buckets), ('Volume por hora', '.recharts-bar', hour_buckets)]:
            region = page.get_by_role('region', name=title, exact=True)
            expect(region.locator('.recharts-surface').first).to_be_visible()
            if any(trips for label, trips in buckets):
                expect(region.locator(selector)).to_be_visible()
            region.get_by_text('Ver valores do gráfico').click()
            expect(region.locator('li span')).to_have_text([label for label, trips in buckets])
            expect(region.locator('li b')).to_have_text([f'{localized(trips * 13)} m³' for label, trips in buckets])
            missing = len(common) - sum(trips for label, trips in buckets)
            if missing:
                expect(region.locator('.trip-missing')).to_contain_text(f'{localized(missing * 13)} m³')
            else:
                expect(region.locator('.trip-missing')).to_have_count(0)
            region.get_by_text('Ver valores do gráfico').click()
    check_volume(rows.values(), days)
    card = page.get_by_role('region', name='Volume estimado de estéril comum', exact=True)
    expect(card.locator('dl dd')).to_have_text([localized(live_waste_count), localized(count), '13 m³/viagem'])
    expect(card.locator('.trip-waste-primary')).to_have_css('background-color', 'rgb(237, 177, 17)')
    method = card.get_by_role('button', name='Como é calculado', exact=True)
    expect(page.get_by_text('O resultado é uma estimativa', exact=False)).to_have_count(0)
    method.focus()
    page.keyboard.press('Enter')
    expect(nav.get_by_role('button', name='Metodologia')).to_have_attribute('aria-pressed', 'true')
    method_region = page.get_by_role('region', name='Metodologia', exact=True)
    explanation = method_region.get_by_text('O resultado é uma estimativa', exact=False)
    expect(explanation).to_be_visible()
    expect(method_region.locator('#trip-method-volume summary')).to_be_focused()
    page.keyboard.press('Enter')
    expect(explanation).not_to_be_visible()
    view('Volume de estéril')
    for width in (1440, 768, 390, 320):
        page.set_viewport_size({'width': width, 'height': 1000})
        assert card.evaluate("""el => el.scrollWidth <= el.clientWidth + 1 &&
            [...el.querySelectorAll('.trip-waste-metrics > div')].every(cell => cell.scrollWidth <= cell.clientWidth + 1)"""), f'volume card overflow at {width}px'
        expect(card.get_by_role('button', name='Ver viagens de estéril')).to_be_visible()
    page.set_viewport_size({'width': 1440, 'height': 1000})
    waste_toggle.click()
    expect(waste_toggle).to_have_attribute('aria-pressed', 'true')
    view('Visão geral')
    expect(total).to_have_text(localized(live_waste_count))
    page.get_by_role('button', name='Total de viagens', exact=True).click()
    expect(nav.get_by_role('button', name='Registros')).to_have_attribute('aria-pressed', 'true')
    expect(page.locator('tbody tr')).to_have_count(min(25, live_waste_count))
    assert {text.strip() for text in page.locator('tbody td:first-child').all_text_contents()} <= {str(row['id']).strip() for row in live_waste}
    page.get_by_role('button', name='Limpar filtros', exact=True).click()
    view('Visão geral')
    for chart_label in ['Viagens por dia', 'Viagens por hora']:
        region = page.get_by_role('region', name=chart_label, exact=True)
        expect(region.locator('.recharts-bar' if chart_label.endswith('hora') else '.recharts-area')).to_be_visible()
        region.get_by_text('Ver valores do gráfico').click()
        values = sum(int(node.text_content().replace('.', '')) for node in region.locator('li b').all())
        excluded = region.locator('.trip-missing').text_content().split()[0] if region.locator('.trip-missing').count() else '0'
        assert values + int(excluded.replace('.', '')) == count
        region.get_by_text('Ver valores do gráfico').click()
    # Click the numbers and bars, not only the linked labels.
    clear_filters = page.get_by_role('button', name='Limpar filtros', exact=True)
    for title, area, next_view in [
        ('Viagens por frente', '.trip-bar-track', 'Por frente'),
        ('Ranking de caminhões', 'b', 'Registros'),
    ]:
        row = page.get_by_role('region', name=title, exact=True).locator('li:has(.trip-link)').first
        expected_count = num(row.locator('b').inner_text())
        row.locator(area).click(force=True)
        expect(nav.get_by_role('button', name=next_view, exact=True)).to_have_attribute('aria-pressed', 'true')
        expect(page.locator('.trip-meta b')).to_have_text(f'{localized(expected_count)} de {localized(count)} viagens únicas')
        expect(clear_filters).to_be_enabled()
        clear_filters.click()
        view('Visão geral')
    row = page.locator('.trip-donut-legend li:has(.trip-link)').first
    expected_lithology = row.locator('.trip-link').inner_text().strip()
    expected_count = num(row.locator('b').inner_text())
    row.locator('small').click(force=True)
    expect(nav.get_by_role('button', name='Litologia', exact=True)).to_have_attribute('aria-pressed', 'true')
    expect(page.get_by_label('Litologia', exact=True).locator('option:checked')).to_have_text(expected_lithology)
    expect(page.locator('.trip-meta b')).to_have_text(f'{localized(expected_count)} de {localized(count)} viagens únicas')
    clear_filters.click()
    view('Por frente')
    def check_routes(data):
        expected = defaultdict(Counter)
        for row in data:
            origin = (row.get('executedSource') or '').strip() or None
            dest = (row.get('executedDestiny') or '').strip() or 'Destino não informado'
            expected[origin][dest] += 1
        cards = page.locator('.trip-route-origin')
        expect(cards).to_have_count(len(expected))
        for card in cards.all():
            origin = json.loads(card.get_attribute('data-front'))[0]
            buttons = card.locator('li button').all()
            actual = {button.locator('span').first.text_content(): num(button.locator('strong').text_content()) for button in buttons}
            assert actual == expected[origin], 'front routes do not reconcile'
            assert num(card.locator('.trip-route-total').text_content().split()[0]) == sum(actual.values())
    check_routes(rows.values())
    front_card = page.locator('.trip-route-origin:visible').first
    front_total = front_card.locator('.trip-route-total')
    expected_count = num(front_total.inner_text().split()[0])
    front_total.click(force=True)
    expect(nav.get_by_role('button', name='Equipamentos', exact=True)).to_have_attribute('aria-pressed', 'true')
    expect(page.locator('.trip-meta b')).to_have_text(f'{localized(expected_count)} de {localized(count)} viagens únicas')
    clear_filters.click()
    view('Por frente')
    front_table = page.get_by_role('table', name='Viagens, caminhões e ciclo por frente')
    expect(front_table.locator('tbody tr')).to_have_count(len(groups))
    for name, values in cells(front_table).items():
        group = groups[name]
        distinct = {label(row, 'transportTag', True) for row in group} - {'Não informado'}
        mean, measured = cycle(group)
        assert [num(values[0]), num(values[1]), values[2], values[3]] == [len(group), len(distinct), mean, f'{localized(measured)} de {localized(len(group))}']
    selected_front = max(groups, key=lambda name: len(groups[name]))
    front_table.get_by_role('button', name=selected_front, exact=True).click()
    expect(nav.get_by_role('button', name='Equipamentos')).to_have_attribute('aria-pressed', 'true')
    expect(page.get_by_role('button', name='Caminhões por frente')).to_have_attribute('aria-pressed', 'true')
    page.locator('.trip-front-equipment summary').click()
    local = Counter(label(row, 'transportTag', True) for row in groups[selected_front])
    if 'Não informado' in local:
        local['Sem tag informada'] = local.pop('Não informado')
    assert {k: num(v[0]) for k, v in cells(page.get_by_role('table', name=f'Caminhões da frente {selected_front}')).items()} == local
    page.get_by_role('button', name='Total por caminhão').click()
    assert {k: num(v[0]) for k, v in cells(page.get_by_role('table', name='Viagens totais por caminhão')).items()} == Counter(label(row, 'transportTag', True) for row in groups[selected_front])
    page.get_by_role('button', name='Limpar filtros', exact=True).click()
    view('Dados diários')
    matrix = page.get_by_role('table', name='Matriz diária de viagens por frente')
    expect(matrix.locator('tbody tr')).to_have_count(len(groups))
    def daily(group):
        days_found = Counter(day(row) for row in group)
        counts = [days_found[d] for d in days]
        return counts + ([len(group) - sum(counts)] if missing else []) + [len(group)]
    missing = any(day(row) not in days for row in rows.values())
    for name, values in cells(matrix).items():
        assert [num(n) for n in values] == daily(groups[name])
    assert [num(n) for n in cells(matrix, 'tfoot')['Total']] == daily(rows.values())
    view('Litologia')
    lithologies = Counter(classification(row, 'lithology') for row in rows.values())
    lith_table = page.get_by_role('table', name='Viagens e participação por litologia')
    expect(lith_table.locator('tbody tr')).to_have_count(len(lithologies))
    assert {k: num(v[0]) for k, v in cells(lith_table).items()} == {lithology_name(k): v for k, v in lithologies.items()}
    legend = page.locator('.trip-donut-legend li')
    assert sum(num(value) for value in legend.locator('b').all_text_contents()) == count
    assert all(re.fullmatch(r'\d+,\d%', value) for value in legend.locator('small').all_text_contents())
    chosen = max(lithologies, key=lithologies.get)
    lith_table.get_by_role('button', name=lithology_name(chosen), exact=True).click()
    expect(nav.get_by_role('button', name='Registros')).to_have_attribute('aria-pressed', 'true')
    expect(page.locator('tbody tr')).to_have_count(min(25, lithologies[chosen]))
    assert set(page.locator('tbody tr td:nth-child(9)').all_text_contents()) == {chosen if chosen != 'Não informado' else '—'}
    expect(page.get_by_role('columnheader', name='Ciclo com filas')).to_be_visible()
    expect(page.get_by_role('columnheader', name='Equip. carga')).to_have_count(0)
    page.get_by_role('button', name='Limpar filtros', exact=True).click()
    def location_list(field):
        return page.locator('.trip-location-filter').filter(has=page.get_by_text(field, exact=True))
    def set_locations(field, values):
        picker = location_list(field)
        picker.locator('summary').click()
        for value in values:
            picker.get_by_role('checkbox', name=value, exact=True).check()
        picker.locator('summary').click()

    front_field = 'Frente · origem executada'
    dest_field = 'Destino executado'
    pairs = Counter((label(row, 'executedSource'), label(row, 'executedDestiny')) for row in rows.values()
                    if row.get('executedSource') and row.get('executedDestiny'))
    pairs_sorted = sorted(pairs, key=pairs.get)
    first = pairs_sorted[0]
    second = next(pair for pair in pairs_sorted if pair[0] != first[0] and pair[1] != first[1])
    fronts, destinations = zip(first, second)
    set_locations(front_field, fronts)
    set_locations(dest_field, destinations)
    expected_ids = {row_id for row_id, row in rows.items() if label(row, 'executedSource') in fronts and label(row, 'executedDestiny') in destinations}
    expect(page.locator('.trip-meta b')).to_have_text(f'{localized(len(expected_ids))} de {localized(count)} viagens únicas')
    actual_ids = set()
    for position in range((len(expected_ids) + 24) // 25):
        if position:
            page.get_by_role('button', name='Próxima página').click()
        expect(page.locator('tbody tr')).to_have_count(min(25, len(expected_ids) - position * 25))
        actual_ids.update(page.locator('tbody td:first-child').all_text_contents())
    assert actual_ids == expected_ids
    multi_location_ids = len(actual_ids)
    view('Visão geral')
    expect(total).to_have_text(localized(len(expected_ids)))
    view('Registros')
    page.get_by_role('button', name='Limpar filtros', exact=True).click()

    photo_front = 'Miguel Congo Platô C'
    photo_rows = [row for row in rows.values() if label(row, 'executedSource') == photo_front]
    expect(page.get_by_label('Material', exact=True)).to_have_count(0)
    photo_waste = sum(classification(row, 'lithology') == 'Estéril comum' for row in photo_rows)
    if photo_waste:
        set_locations(front_field, [photo_front])
        page.get_by_label('Litologia', exact=True).select_option(label='Estéril comum')
        expect(page.locator('tbody tr')).to_have_count(min(25, photo_waste))
        assert set(page.locator('tbody tr td:nth-child(9)').all_text_contents()) == {'Estéril comum'}
        page.get_by_role('button', name='Limpar filtros', exact=True).click()
    yard_front = 'Pátio 2 — Areia'
    live_yard_count = sum(label(row, 'executedSource') == yard_front and classification(row, 'lithology') == 'Areia' for row in rows.values())
    if live_yard_count:
        set_locations(front_field, [yard_front])
        page.get_by_label('Litologia', exact=True).select_option(label='Areia')
        expect(page.locator('tbody tr')).to_have_count(min(25, live_yard_count))
        assert set(page.locator('tbody tr td:nth-child(9)').all_text_contents()) == {'Areia'}
        view('Volume de estéril')
        expect(volume).to_have_attribute('data-volume-m3', '0')
        view('Registros')
        page.get_by_role('button', name='Limpar filtros', exact=True).click()
    expect(page.locator('tbody tr')).to_have_count(min(25, count))

    # One daily hour window must reconcile KPIs, latest trip, charts, routes and records.
    view('Visão geral')
    by_hour = Counter(int(clock(row)[:2]) for row in valid_end)
    hour = min(by_hour, key=by_hour.get)
    hour_from = page.get_by_label('Hora inicial', exact=True)
    hour_to = page.get_by_label('Hora final', exact=True)
    hour_from.fill('04:59')
    hour_to.fill('10:16')
    incident_recorte = [row for row in rows.values() if '04:59' <= clock(row)[:5] <= '10:16']
    today_recorte = [row for row in incident_recorte if day(row) == live_end.isoformat()]
    expect(total).to_have_text(localized(len(incident_recorte)))
    view('Volume de estéril')
    check_volume(incident_recorte, days)
    view('Visão geral')
    daily_chart = page.get_by_role('region', name='Viagens por dia', exact=True)
    expect(daily_chart.locator('li', has_text=live_end.strftime('%d/%m')).locator('b')).to_have_text(localized(len(today_recorte)))
    hour_from.fill(f'{hour:02d}:00')
    hour_to.fill(f'{hour:02d}:59')
    recorte = [row for row in rows.values() if clock(row).startswith(f'{hour:02d}:')]
    expect(total).to_have_text(localized(len(recorte)))
    expect(page.locator('.trip-kpi').filter(has_text='Ciclo médio com filas').locator('strong')).to_have_text(cycle(recorte)[0])
    hour_latest = max((row for row in valid_end if row in recorte), key=lambda row: (day(row), clock(row)))
    expect(page.locator('.trip-latest')).to_contain_text('Última viagem no recorte')
    expect(page.locator('.trip-latest')).to_contain_text(hour_latest['endHour'])
    chart = page.get_by_role('region', name='Viagens por hora')
    expect(chart.locator('li', has_text=f'{hour:02d}h').locator('b')).to_have_text(localized(len(recorte)))
    view('Por frente')
    check_routes(recorte)
    route_card = page.locator('.trip-route-origin:visible').first
    origin = json.loads(route_card.get_attribute('data-front'))[0]
    route_button = route_card.locator('li button').first
    dest = route_button.locator('span').first.text_content()
    route_count = sum(((row.get('executedSource') or '').strip() or None) == origin and ((row.get('executedDestiny') or '').strip() or 'Destino não informado') == dest for row in recorte)
    route_button.click()
    expect(nav.get_by_role('button', name='Registros')).to_have_attribute('aria-pressed', 'true')
    expect(hour_from).to_have_value(f'{hour:02d}:00')
    expect(hour_to).to_have_value(f'{hour:02d}:59')
    expect(page.locator('.trip-meta b')).to_have_text(f'{localized(route_count)} de {localized(len(recorte))} viagens únicas')
    expect(page.locator('tbody tr')).to_have_count(min(25, route_count))
    page.get_by_role('button', name='Limpar filtros', exact=True).click()
    expect(hour_from).to_have_value('')
    expect(hour_to).to_have_value('')
    assert len(requests) == 1
    table = page.get_by_role('region', name='Tabela de viagens, com rolagem horizontal')
    for width in (320, 390):
        page.set_viewport_size({'width': width, 'height': 844})
        for mobile_view in ['Visão geral', 'Por frente', 'Dados diários', 'Equipamentos', 'Litologia', 'Volume de estéril', 'Metodologia', 'Registros']:
            view(mobile_view)
            page.wait_for_function('document.documentElement.scrollWidth <= innerWidth', timeout=6000)
    try:
        page.wait_for_function('document.documentElement.scrollWidth <= innerWidth', timeout=6000)
    except Exception:
        raise AssertionError('page overflow: ' + str(page.evaluate('''() => Array.from(document.querySelectorAll('.trips-dashboard *')).filter(e => e.getBoundingClientRect().right > innerWidth + 2 && !e.closest('.trip-table')).slice(0,12).map(e => [e.tagName,e.getAttribute('class'),Math.round(e.getBoundingClientRect().right)])'''))) from None
    table.focus()
    page.keyboard.press('End')
    page.keyboard.press('ArrowRight')
    page.wait_for_function('document.querySelector(".trip-table").scrollLeft > 0')
    picker = location_list(front_field)
    picker.locator('summary').click()
    search = picker.get_by_role('searchbox')
    search.fill('miguel congo plato')
    if photo_rows:
        expect(picker.get_by_role('checkbox', name=photo_front, exact=True)).to_be_visible()
    expect(picker.locator('.trip-location-options')).to_be_in_viewport()
    search.press('Escape')
    expect(search).not_to_be_visible()

    # Direct authenticated validation requests do not contact the GRM.
    result_status = page.evaluate('''async () => {
      const r = await fetch('/api/rpc/trips/report', {method:'POST', headers:{'Content-Type':'application/json', Authorization:'Bearer '+sessionStorage.getItem('doutor_session')}, body: JSON.stringify({json:{from:'2026-10-21',to:'2026-11-22'}})});
      return r.status;
    }''')
    assert result_status == 400, f'period rejection status={result_status}'

    # Mock zero rows, a second page, and a known sanitized failure without further GRM calls.
    url = '**' + RPC
    fake = {'rows': [], 'retrievedAt': result['retrievedAt'], 'codeMine': 'azu'}
    page.route(url, lambda route: route.fulfill(status=200, json={'json': fake}))
    start.fill('2026-10-21')
    end.fill('2026-11-22')
    expect(page.locator('#trip-date-note')).to_contain_text('Selecione um período válido')
    before = len(requests)
    page.clock.install()
    page.clock.run_for(450)
    assert len(requests) == before
    start.fill('2026-11-23')
    end.fill('2026-11-23')
    expect(page.locator('tbody tr')).to_have_count(0)
    page.clock.run_for(450)
    expect(page.get_by_text('Nenhum registro no período', exact=True)).to_be_visible()
    view('Metodologia')
    expect(page.get_by_role('heading', name='Metodologia', exact=True)).to_be_visible()
    view('Registros')
    fake['rows'] = [{'id': i, 'endDate': '22/Nov/2026', 'cycleSeconds': None, 'materialType': 'PRODUCT' if i < 25 else 'WASTE', 'transportTag': 'T1' if i < 25 else 'T2'} for i in range(26)] + [{'id': 2}]
    fake['rows'][0].update(executedSource='Miguel Congo Platô C', materialType='N/A', lithology=None, endDate='22/Nov/2026')
    fake['rows'][1].update(executedSource='Pátio 2 - AREIA', materialType=None)
    fake['rows'][2].update(executedSource='Pátio 2 - BRITA 0', materialType='Não informado')
    fake['rows'][3].update(executedSource='Pátio 2 - Brita 1')
    fake['rows'][4].update(executedDestiny='Miguel Congo', materialType='N/A', lithology='Argila')
    fake['rows'][5].update(executedSource='Pátio 2 — Brita 3', materialType=None, lithology='Granito')
    fake['rows'][25].update(lithology='Estéril comum', endDate='22/Nov/2026', endHour='06:10 PM')
    start.fill('2026-11-22')
    end.fill('2026-11-22')
    page.clock.run_for(450)
    view('Volume de estéril')
    check_volume(fake['rows'][:26], ['2026-11-22'])
    expect(page.get_by_role('region', name='Volume por hora', exact=True).locator('.trip-missing')).to_contain_text('sem hora válida')
    end.fill('2026-11-30')
    page.clock.run_for(450)
    expect(page.get_by_text('Séries diárias: somente os 7 primeiros dias.', exact=True)).to_be_visible()
    view('Visão geral')
    expect(page.get_by_text('Não representa o período completo', exact=True)).to_be_visible()
    end.fill('2026-11-23')
    page.clock.run_for(450)
    view('Registros')
    expect(page.locator('tbody tr')).to_have_count(25)
    page.get_by_role('button', name='Próxima página').click()
    expect(page.locator('tbody tr')).to_have_count(1)
    expect(page.get_by_text('Página 2 de 2')).to_be_visible()
    for material, origin, lithology in [('Areia', 'Pátio 2 - AREIA', 'Areia'), ('Brita 0', 'Pátio 2 - BRITA 0', 'Brita 0'), ('Brita 3', 'Pátio 2 — Brita 3', 'Granito'), ('Não informado', '—', 'Argila')]:
        page.get_by_label('Litologia', exact=True).select_option(label=lithology)
        expect(page.locator('tbody tr')).to_have_count(1)
        cells_row = page.locator('tbody tr td')
        expect(cells_row.nth(5)).to_have_text(origin)
        expect(cells_row.nth(7)).to_have_text(material)
        expect(cells_row.nth(8)).to_have_text(lithology)
        view('Volume de estéril')
        expect(volume).to_have_attribute('data-volume-m3', '0')
        view('Registros')
    page.get_by_label('Litologia', exact=True).select_option(value='')
    view('Volume de estéril')
    check_volume(fake['rows'][:26], ['2026-11-22', '2026-11-23'])
    page.get_by_role('button', name='Ver viagens de estéril', exact=True).click()
    expect(page.locator('tbody tr')).to_have_count(2)
    assert set(page.locator('tbody tr td:nth-child(8)').all_text_contents()) == {'Estéril comum', 'WASTE'}
    assert set(page.locator('tbody tr td:nth-child(9)').all_text_contents()) == {'Estéril comum'}
    page.get_by_role('button', name='Remover filtro de estéril comum', exact=True).click()
    view('Litologia')
    page.get_by_role('table', name='Viagens e participação por litologia').get_by_role('button', name='Estéril comum', exact=True).click()
    expect(page.locator('tbody tr')).to_have_count(2)
    expect(page.get_by_role('cell', name='Miguel Congo Platô C', exact=True)).to_be_visible()
    page.get_by_label('Litologia', exact=True).select_option(value='')
    page.get_by_label('Litologia', exact=True).select_option(label='Brita 1')
    patio_reported = page.locator('tbody tr').filter(has=page.get_by_role('cell', name='Pátio 2 - Brita 1', exact=True))
    expect(patio_reported.get_by_role('cell', name='PRODUCT', exact=True)).to_have_count(1)
    page.get_by_label('Litologia', exact=True).select_option(label='Granito')
    expect(page.locator('tbody tr')).to_have_count(1)
    view('Visão geral')
    expect(total).to_have_text('1')
    view('Registros')
    page.get_by_label('Caminhão', exact=True).select_option(label='T2')
    expect(page.get_by_text('Nenhuma viagem com estes filtros', exact=True)).to_be_visible()
    view('Visão geral')
    expect(total).to_have_text('0')
    hour_to.fill('07:00')
    expect(page.locator('.trip-latest')).to_contain_text('Nenhuma viagem no recorte')
    expect(page.locator('.trip-clock-notice')).to_contain_text('25 viagem(ns) sem hora válida')
    page.unroute(url)
    tick = [0]
    def live_mock(route):
        tick[0] += 1
        if tick[0] == 2:
            route.fulfill(status=429, json={'json': {'defined': True, 'code': 'TOO_MANY_REQUESTS', 'status': 429, 'message': 'Aguarda a próxima janela.', 'data': {'retryInMs': 3000}}})
            return
        n = 1 if tick[0] == 1 else 2
        sample = [{'id': i, 'cycleSeconds': 120, 'endDate': live_end.strftime('%d/%b/%Y'), 'endHour': f'07:00:0{i} AM', 'transportTag': f'T{i}', 'lithology':'Areia'} for i in range(1, n + 1)]
        route.fulfill(json={'json': {'rows': sample, 'retrievedAt': result['retrievedAt'], 'codeMine': 'azu'}})
    page.route(url, live_mock)
    page.get_by_role('button', name='Últimos 7 dias', exact=True).click()
    page.clock.run_for(450)
    expect(hour_to).to_have_value('07:00')
    expect(page.get_by_label('Litologia', exact=True).locator('option:checked')).to_contain_text('sem viagens no período')
    expect(total).to_have_text('0')
    page.get_by_role('button', name='Limpar filtros', exact=True).click()
    expect(total).to_have_text('1')
    hour_from.fill('07:00')
    hour_to.fill('07:00')
    expect(page.locator('.trip-clock-notice')).to_have_count(0)
    expect(page.locator('.trip-latest strong')).to_have_text('T1')
    page.clock.fast_forward(60_500)
    expect(page.get_by_role('alert')).to_contain_text('Exibindo a última base válida.')
    expect(total).to_have_text('1')
    page.clock.fast_forward(4000)
    expect(total).to_have_text('2')
    expect(page.locator('.trip-latest strong')).to_have_text('T2')
    expect(page.get_by_role('alert')).to_have_count(0)
    assert tick[0] == 3
    page.get_by_role('button', name='Todos os apontamentos', exact=True).click()
    expect(page.get_by_role('heading', name='Controle de apontamentos', exact=True)).to_be_visible()
    assert not errors, f'page errors={len(errors)}'
    today_rows = [row for row in rows.values() if day(row) == live_end.isoformat()]
    today_waste = [row for row in today_rows if is_waste(row)]
    print(json.dumps({'liveRpc': 200, 'count': count, 'cycleCoverage': covered, 'todayWithinIncidentClockWindow': len(today_recorte), 'validEndFormats': len(valid_end), 'eightViewsChecked': True, 'methodologyKeyboard': True, 'longPeriodCaveat': True, 'multiLocationIdsReconciled': multi_location_ids, 'confirmedCode': True, 'allowedFieldsOnly': True, 'autoFetchAndRefresh': True, 'keepsSnapshotAndRetries': True, 'latestTripUpdates': True, 'kpiAndChartsReconciled': True, 'localFilterAndTable': True, 'hourAndRouteReconciled': True, 'filtersPersistAcrossDates': True, 'invalidPeriod': 400, 'mobileKeyboardScroll': True, 'emptyPaginationErrorStates': True, 'analysisNavigation': True, 'livePlatoCommonWaste': photo_waste, 'liveYardSand': live_yard_count, 'liveWasteCount': live_waste_count, 'liveWasteVolume': live_waste_count * 13, 'wasteChartsAndSingleDay': True, 'today': live_end.isoformat(), 'todayTrips': len(today_rows), 'todayWasteTrips': len(today_waste), 'todayWasteVolume': len(today_waste) * 13, 'todayGenericWASTEIncluded': sum((row.get('materialType') or '').strip().upper() == 'WASTE' for row in today_waste), 'classificationDrillAndFilters': True, 'jsErrors': 0}))
    browser.close()
