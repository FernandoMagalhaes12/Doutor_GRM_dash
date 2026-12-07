import { ORPCError } from "@orpc/server";
import { db } from "../database";
import { shiftPolicies } from "../database/schema";
import { DEFAULT_POLICY, shiftPolicySchema, type ShiftPolicy } from "./shift-policy";

function decode(rows: (typeof shiftPolicies.$inferSelect)[]) {
  const saved = rows.map((row) => ({
    ...shiftPolicySchema.parse(JSON.parse(row.payload)),
    id: row.id,
    createdAt: row.createdAt,
  }));
  const versions = [DEFAULT_POLICY, ...saved].sort((a, b) => a.createdAt - b.createdAt);
  return { versions, revision: versions.at(-1)!.id };
}
export async function readShiftSettings() {
  return decode(await db.select().from(shiftPolicies));
}
export async function saveShiftSettings(
  policy: ShiftPolicy,
  expectedRevision: string,
  userId: string,
) {
  const parsed = shiftPolicySchema.parse(policy);
  return db.transaction(async (tx) => {
    const current = decode(await tx.select().from(shiftPolicies));
    if (current.revision !== expectedRevision)
      throw new ORPCError("CONFLICT", {
        message: "Os parâmetros foram alterados em outra sessão. Recarregue antes de salvar.",
      });
    const row = {
      id: crypto.randomUUID(),
      payload: JSON.stringify(parsed),
      createdAt: Math.max(Date.now(), current.versions.at(-1)!.createdAt + 1),
      createdBy: userId,
    };
    await tx.insert(shiftPolicies).values(row);
    return decode([...(await tx.select().from(shiftPolicies))]);
  });
}
