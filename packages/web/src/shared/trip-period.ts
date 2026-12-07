export const TRIP_MIN_DATE = "2025-01-01";
export const TRIP_MAX_DAYS = 32;
const TRIP_DAY_MS = 86_400_000;

export type TripDates = { from: string; to: string };

function dateMillis(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return NaN;
  const utc = Date.parse(`${date}T00:00:00Z`);
  return Number.isFinite(utc) && new Date(utc).toISOString().slice(0, 10) === date ? utc : NaN;
}

export function tripPeriodDays({ from, to }: TripDates) {
  return (dateMillis(to) - dateMillis(from)) / TRIP_DAY_MS + 1;
}

export function validTripPeriod(dates: TripDates, today: string) {
  const days = tripPeriodDays(dates);
  return dates.from >= TRIP_MIN_DATE && dates.to <= today && days >= 1 && days <= TRIP_MAX_DAYS;
}
