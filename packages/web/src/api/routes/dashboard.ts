import { z } from "zod";
import { authed } from "../middleware/auth";
import { calculate, dayOf } from "../services/calculations";
import { validReportPeriod } from "../services/report-period";
import { synchronize, readSyncProgress } from "../services/grm";
import { calculateAnalysis } from "../services/analysis";
import { ANALYSIS_GROUPS } from "../services/analysis-catalogue";
import { shiftPolicySchema } from "../services/shift-policy";
import { readShiftSettings, saveShiftSettings } from "../services/shift-settings";
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(
    (v) =>
      Number.isFinite(Date.parse(v + "T00:00:00Z")) &&
      new Date(v + "T00:00:00Z").toISOString().slice(0, 10) === v,
    "Data inválida",
  );
const filters = z
  .object({
    from: date,
    to: date,
    tag: z.string().max(100).optional(),
    reason: z.enum(["", "FILA NO CARREGAMENTO", "FILA NO BASCULAMENTO", "AG PARE/SIGA"]).optional(),
    shift: z.string().max(100).optional(),
    snapshotOnly: z.boolean().optional(),
  })
  .refine(
    (v) => validReportPeriod(v.from, v.to, dayOf(Date.now())),
    "Escolha até 31 dias, a partir de 2025 e não posteriores a hoje.",
  );
const analysisFilters = z
  .object({
    from: date,
    to: date,
    reasons: z.array(z.string().min(1).max(200)).max(300).optional(),
    groups: z.array(z.enum(ANALYSIS_GROUPS)).max(ANALYSIS_GROUPS.length).optional(),
    tag: z.string().max(100).optional(),
    shift: z.string().max(100).optional(),
    status: z.string().max(100).optional(),
    mode: z.enum(["original", "adjusted"]).optional(),
    snapshotOnly: z.boolean().optional(),
  })
  .refine(
    (v) => validReportPeriod(v.from, v.to, dayOf(Date.now())),
    "Escolha até 31 dias, a partir de 2025 e não posteriores a hoje.",
  );
export const dashboard = {
  validateSelection: authed
    .input(
      z
        .object({ from: date, to: date })
        .refine(
          (v) => validReportPeriod(v.from, v.to, dayOf(Date.now())),
          "Escolha até 31 dias, a partir de 2025 e não posteriores a hoje.",
        ),
    )
    .handler(async ({ input }) => {
      const { sync, validated } = await synchronize(input.from, input.to, { revalidate: true });
      return { ...sync, validated, retryInMs: Math.max(0, sync.nextAttempt - Date.now()) };
    }),
  syncProgress: authed
    .input(
      z
        .object({
          from: date,
          to: date,
          attempt: z.number().int().nonnegative(),
        })
        .refine(
          (v) => validReportPeriod(v.from, v.to, dayOf(Date.now())),
          "Escolha até 31 dias, a partir de 2025 e não posteriores a hoje.",
        ),
    )
    .handler(({ input }) => readSyncProgress(input.from, input.to, input.attempt)),
  shiftSettings: authed.handler(() => readShiftSettings()),
  saveShiftSettings: authed
    .input(z.object({ policy: shiftPolicySchema, expectedRevision: z.string().min(1).max(100) }))
    .handler(({ input, context }) =>
      saveShiftSettings(input.policy, input.expectedRevision, context.user.id),
    ),
  read: authed.input(filters).handler(async ({ input }) => {
    const { snapshot, sync } = await synchronize(input.from, input.to, {
      backgroundWhenCached: true,
      cacheOnly: input.snapshotOnly,
    });
    const data = calculate(
      snapshot?.logs ?? [],
      input,
      snapshot ? Date.parse(snapshot.queryEnd) : Date.now(),
    );
    return {
      data,
      management: calculateAnalysis(
        snapshot?.logs ?? [],
        {
          ...input,
          reasons: input.reason
            ? [input.reason]
            : ["FILA NO CARREGAMENTO", "FILA NO BASCULAMENTO", "AG PARE/SIGA"],
        },
        snapshot ? Date.parse(snapshot.queryEnd) : Date.now(),
      ),
      sync,
      audit: snapshot?.audit ?? null,
      query: snapshot ? { begin: snapshot.queryBegin, end: snapshot.queryEnd } : null,
    };
  }),
  analysis: authed.input(analysisFilters).handler(async ({ input }) => {
    const { snapshot, sync } = await synchronize(input.from, input.to, {
      backgroundWhenCached: true,
      cacheOnly: input.snapshotOnly,
    });
    const settings = await readShiftSettings();
    return {
      data: calculateAnalysis(
        snapshot?.logs ?? [],
        input,
        snapshot ? Date.parse(snapshot.queryEnd) : Date.now(),
        {
          versions: settings.versions,
          revision: settings.revision,
          coverage: {
            begin: snapshot ? Date.parse(snapshot.queryBegin) : Date.now(),
            end: snapshot ? Date.parse(snapshot.queryEnd) : Date.now(),
            now: Date.now(),
          },
        },
      ),
      sync,
      audit: snapshot?.audit ?? null,
      query: snapshot ? { begin: snapshot.queryBegin, end: snapshot.queryEnd } : null,
    };
  }),
};
