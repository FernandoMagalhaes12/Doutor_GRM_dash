import { calculate, normalize } from '../packages/web/src/api/services/calculations';
const fixture=await Bun.file(new URL('./reference-fixture.json',import.meta.url)).json();
const logs=normalize(fixture.raw);
const result:any={};
for(const tag of ['', 'CB-342']) {
 for(const reason of ['', 'FILA NO CARREGAMENTO']) {
  const data=calculate(logs.logs,{from:'2026-10-01',to:'2026-10-30',tag,reason},Date.parse('2026-10-31T03:00:00Z'));
  result[tag+'/'+reason]={json:{data,sync:{hasData:true,stale:false,lastSuccess:Date.now(),nextAttempt:Date.now()+60000,lastAttempt:Date.now(),error:null,comparison:'QA somente no navegador: CSV de referência, não API'},audit:logs.audit,query:{begin:'2026-09-30T03:00:00Z',end:'2026-10-31T03:00:00Z'}}};
 }
}
await Bun.write(new URL('./ui-fixture.json',import.meta.url),JSON.stringify(result));
console.log('Fixture visual preparada; não importada no banco ou publicada no app.');