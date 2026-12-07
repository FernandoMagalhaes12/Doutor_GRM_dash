// Read-only clock comparison. Provider access goes through the existing global lock.
import { synchronize } from "../packages/web/src/api/services/grm";
import { localDate } from "../packages/web/src/web/lib/format";
const ids = new Set(["52972338", "52971496", "52903463"]);
const original = globalThis.fetch;
globalThis.fetch = (async (...args: Parameters<typeof fetch>) => {
  const response = await original(...args);
  if (String(args[0]).startsWith("https://dr-db.grm.valeglobal.net/api/v2/status-log-base-report") && response.ok) {
    const raw = await response.clone().json();
    for (const r of raw.filter((r: any) => ids.has(String(r.id))))
      console.log(JSON.stringify({source:"rawAPI",id:r.id,tag:r.equipmentTag,reason:r.reasonName,startDate:r.startDate,endDate:r.endDate,startISO:new Date(r.startDate).toISOString(),endISO:r.endDate?new Date(r.endDate).toISOString():null}));
  }
  return response;
}) as typeof fetch;
try {
  const result = await synchronize("2026-11-06", "2026-11-06");
  console.log(JSON.stringify({sync:result.sync}));
  console.log(JSON.stringify({clockVersion:result.snapshot?.clockVersion,sourceQuery:result.snapshot?.sourceQuery}));
  for (const r of result.snapshot?.logs.filter(r=>ids.has(r.id))??[])
    console.log(JSON.stringify({source:"decodedSnapshot",id:r.id,tag:r.tag,reason:r.reason,rawStart:r.sourceStartDate,rawEnd:r.sourceEndDate,start:localDate(r.start),end:r.end?localDate(r.end):null}));
} finally {globalThis.fetch=original;}