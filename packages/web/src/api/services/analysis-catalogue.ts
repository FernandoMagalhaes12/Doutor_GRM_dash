import { CATALOGUE, GROUPS, classify, type Group } from "./catalogue";

export const AWAITING_MAINTENANCE = "Aguardando manutenção";
export const ANALYSIS_GROUPS = [...GROUPS, AWAITING_MAINTENANCE] as const;
export type AnalysisGroup = Group | typeof AWAITING_MAINTENANCE;
export const MAINTENANCE_GROUPS = [
  "Manutenção corretiva",
  "Manutenção preventiva",
  AWAITING_MAINTENANCE,
] as const satisfies readonly AnalysisGroup[];

// Reporting exception only: the source catalogue and shift rules keep their own classification.
function forAnalysis(row: ReturnType<typeof classify>) {
  return row.key === "AG MANUTENCAO" ? { ...row, group: AWAITING_MAINTENANCE } : row;
}
export const ANALYSIS_CATALOGUE = CATALOGUE.map(forAnalysis);
export function classifyForAnalysis(reason: string) {
  return forAnalysis(classify(reason));
}
