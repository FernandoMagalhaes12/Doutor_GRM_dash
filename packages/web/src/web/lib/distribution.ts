import { MAINTENANCE_GROUPS, type AnalysisGroup } from "../../api/services/analysis-catalogue";

export type DistributionGroup = AnalysisGroup | "Manutenção" | "";
export type DistributionBucket = { key: string; name: string; seconds: number };

// Presentation only: use the analysis API's exact categories and seconds.
// Never classify by reason text or sum calendar unions across categories.
export function distributionGroups(group: DistributionGroup): AnalysisGroup[] {
  return group === "Manutenção" ? [...MAINTENANCE_GROUPS] : group ? [group] : [];
}

export function groupedDistribution(buckets: DistributionBucket[]): DistributionBucket[] {
  const totals = new Map<string, number>();
  const maintenance = new Set<string>(MAINTENANCE_GROUPS);
  for (const bucket of buckets) {
    const key = maintenance.has(bucket.key) ? "Manutenção" : bucket.key;
    totals.set(key, (totals.get(key) ?? 0) + bucket.seconds);
  }
  return [...totals]
    .map(([key, seconds]) => ({ key, name: key, seconds }))
    .filter((b) => b.seconds > 0)
    .sort((a, b) => b.seconds - a.seconds || a.name.localeCompare(b.name));
}
