import { z } from "zod";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Horário inválido");
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const ms = Date.parse(value + "T00:00:00Z");
    return (
      Number.isFinite(ms) &&
      new Date(ms).toISOString().slice(0, 10) === value &&
      value >= "2025-01-01"
    );
  }, "Vigência inválida; use uma data a partir de 2025");
export const shiftPolicySchema = z
  .object({
    effectiveFrom: date,
    dayStart: time,
    dayEnd: time,
    saturdayStart: time,
    saturdayEnd: time,
    saturdayEnabled: z.boolean(),
    nightStart: time,
    nightEndMonThu: time,
    nightEndFri: time,
    nightEnabled: z.boolean(),
  })
  .superRefine((p, ctx) => {
    if (p.dayStart >= p.dayEnd || p.saturdayStart >= p.saturdayEnd)
      ctx.addIssue({
        code: "custom",
        message: "O diurno deve terminar após seu início no mesmo dia",
      });
    if (p.nightStart < p.dayEnd || p.nightEndMonThu >= p.dayStart || p.nightEndFri >= p.dayStart)
      ctx.addIssue({
        code: "custom",
        message: "O noturno deve iniciar após o diurno e terminar antes do próximo diurno",
      });
  });
export type ShiftPolicy = z.infer<typeof shiftPolicySchema>;
export type PolicyVersion = ShiftPolicy & { id: string; createdAt: number };
export const DEFAULT_POLICY: PolicyVersion = {
  id: "initial-all-history-v1",
  createdAt: 0,
  effectiveFrom: "2025-01-01",
  dayStart: "07:00",
  dayEnd: "18:00",
  saturdayStart: "07:00",
  saturdayEnd: "16:00",
  saturdayEnabled: true,
  nightStart: "18:00",
  nightEndMonThu: "04:20",
  nightEndFri: "03:20",
  nightEnabled: true,
};
export function policyOn(date: string, versions: PolicyVersion[]) {
  return (
    [...versions]
      .filter((p) => p.effectiveFrom <= date)
      .sort(
        (a, b) =>
          b.effectiveFrom.localeCompare(a.effectiveFrom) ||
          b.createdAt - a.createdAt ||
          b.id.localeCompare(a.id),
      )[0] ?? DEFAULT_POLICY
  );
}
