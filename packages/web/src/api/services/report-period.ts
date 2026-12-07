export const MAX_REPORT_DAYS = 31;
export function reportDays(from: string, to: string) {
  return (Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / 86400000 + 1;
}
export function validReportPeriod(from: string, to: string, today: string) {
  const days = reportDays(from, to);
  return from >= "2025-01-01" && to <= today && days >= 1 && days <= MAX_REPORT_DAYS;
}
