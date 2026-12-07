// Isolated synthetic inputs only; never writes settings or touches GRM.
import { adjustTurnChanges } from '../packages/web/src/api/services/shift-adjustment';
import { DEFAULT_POLICY } from '../packages/web/src/api/services/shift-policy';
import { midnight, type Log } from '../packages/web/src/api/services/calculations';
const day = midnight('2026-11-02');
const target: Log = { id:'AUDIT_TARGET',key:'AUDIT_TARGET',tag:'QA',reason:'TROCA DE TURNO/INSPECAO',status:'QA',shift:'QA',location:'QA',start:day+18.5*3600000,end:day+19.5*3600000 };
const evidence: Log = {...target,id:'AUDIT_EVIDENCE',key:'AUDIT_EVIDENCE',reason:'PRODUZINDO/OPERANDO',start:day+20.5*3600000,end:day+21*3600000};
const custom={...DEFAULT_POLICY,nightStart:'20:00',id:'AUDIT_NOT_PERSISTED'};
const result=adjustTurnChanges([target,evidence],'2026-11-02','2026-11-02',day+86400000,[custom],{begin:day-86400000,end:day+2*86400000,now:day+3*86400000});
const a=result.adjustments.get('AUDIT_TARGET')!;
if(a.adjustedClippedSeconds!==3600) throw new Error('Gap behavior changed');
console.log(JSON.stringify({configuredDayEnd:custom.dayEnd,configuredNightStart:custom.nightStart,target:'18:30–19:30',retainedSeconds:a.adjustedClippedSeconds,excludedSeconds:a.excludedSeconds,nightSessionStart:result.sessions.find(s=>s.kind==='Noturno')?.start,isolated:true}));
