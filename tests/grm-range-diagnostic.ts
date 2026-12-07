// Diagnostic requests still respect synchronize's persistent global lock.
import { synchronize } from "../packages/web/src/api/services/grm";
const original = globalThis.fetch;
globalThis.fetch = (async (...args: Parameters<typeof fetch>) => {
  const response = await original(...args);
  const url = new URL(String(args[0]));
  if (url.hostname === "dr-db.grm.valeglobal.net") {
    const body = response.ok ? null : await response.clone().json().catch(() => null);
    let safeBody = JSON.stringify(body);
    const token = process.env.GRM_API_TOKEN;
    if (token) safeBody = safeBody.replaceAll(token, "[redacted]");
    console.log(JSON.stringify({status:response.status,begin:url.searchParams.get("begin"),end:url.searchParams.get("end"),body:JSON.parse(safeBody)}));
  }
  return response;
}) as typeof fetch;
try {
  const result = await synchronize(process.argv[2] ?? "2026-10-01", process.argv[3] ?? "2026-10-31");
  console.log(JSON.stringify({sync:result.sync,records:result.snapshot?.logs.length??0}));
} finally { globalThis.fetch = original; }