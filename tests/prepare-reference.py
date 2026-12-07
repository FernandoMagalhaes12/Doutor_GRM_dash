import csv, json, datetime
from pathlib import Path
from zoneinfo import ZoneInfo
from playwright.sync_api import sync_playwright
root=Path('/home/user/doutor-momento2')
tz=ZoneInfo('America/Sao_Paulo')
records=[]; clipped={}; counts={}
with (root/'reference-export.csv').open(encoding='utf-8-sig',newline='') as f:
    for row in csv.DictReader(f,delimiter=';'):
        start=datetime.datetime.strptime(row['Data início']+' '+row['Hora início'],'%d/%m/%Y %H:%M:%S').replace(tzinfo=tz)
        seconds=int(row['Segundos completos'])
        records.append({'id':row['Código'],'equipmentTag':row['Equipamento'],'reasonName':row['Razão'],'statusType':{'Operando':'Operating','Parada Operacional':'Operational Downtime'}.get(row['Status'],row['Status']),'shift':row['Turno'],'startDate':int(start.timestamp()*1000),'endDate':int(start.timestamp()*1000)+seconds*1000})
        key=row['Código']+':'+str(int(start.timestamp()*1000))+':'+str(int(start.timestamp()*1000)+seconds*1000)
        clipped[key]=int(row['Segundos dentro do filtro'])
        counts[key]=row['Início dentro do filtro?']=='Sim'
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',headless=True,args=['--no-sandbox'])
    page=b.new_page();page.goto('https://doutorc-rxtgc23.runable.site',wait_until='networkidle')
    tables=page.evaluate('''() => [...document.querySelectorAll('table')].map(t=>[...t.querySelectorAll('tbody tr')].map(r=>[...r.cells].map(c=>c.innerText)))''')
    b.close()
fixture={'raw':records,'clipped':clipped,'counts':counts,'dailyReference':tables[0],'calendarReference':tables[1]}
(root/'tests/reference-fixture.json').write_text(json.dumps(fixture),encoding='utf-8')
print('Referência preparada:',len(records),'registros;',len(tables[0]),'dias. Sem escrita no Momento 1.')