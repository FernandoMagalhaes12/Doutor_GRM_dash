import type { decodeTrips } from "../../api/services/trips";

export type TripRow = ReturnType<typeof decodeTrips>[number];
export const tripDimensions = {
  front: "Frente · origem executada",
  destination: "Destino executado",
  transportModel: "Modelo do caminhão",
  truck: "Caminhão",
  shift: "Turno GRM",
  lithology: "Litologia",
} as const;
export type Dimension = keyof typeof tripDimensions;
export type MultiTripDimension = "front" | "destination" | "transportModel";
export type TripFilters = Partial<
  Record<Exclude<Dimension, MultiTripDimension> | "hourFrom" | "hourTo" | "wasteOnly", string> &
  Record<MultiTripDimension, string[]>
>;
export type Bucket = { key: string; label: string; count: number };
export const dimensions = Object.keys(tripDimensions) as Dimension[];
const absent = { key: "[null]", label: "Não informado" };
const collator = new Intl.Collator("pt-BR", { numeric: true });

const commonWaste = "Estéril comum";
export const WASTE_TRIP_VOLUME_M3 = 13;
const isMiguelCongo = (origin: string) => /^miguel\s+congo(?:$|[\s–—-])/i.test(origin);
const sentenceCase = (name: string) =>
  name.slice(0, 1).toLocaleUpperCase("pt-BR") + name.slice(1).toLocaleLowerCase("pt-BR");

function grmClassification(raw?: string | null) {
  const name = raw?.trim();
  if (!name || /^(?:n\s*\/\s*a|n[aã]o\s+informado|[-–—])$/i.test(name)) return null;
  if (/^est[eé]ril\s+comum$/i.test(name)) return commonWaste;
  if (/^est[eé]ril$/i.test(name)) return "Estéril";
  if (/^(?:areia|brita\s+\d+)$/i.test(name)) return sentenceCase(name.replace(/\s+/g, " "));
  return name;
}

function originClassification(raw?: string | null): string | null {
  const origin = raw?.trim() ?? "";
  if (isMiguelCongo(origin)) return commonWaste;
  const suffix = origin.match(/^p[aá]tio\s+2\s*[-–—]\s*(.+)$/i)?.[1];
  const inferred = grmClassification(suffix);
  if (!inferred) return null;
  // The suffix may be uppercase in the executed origin; use a readable label.
  return sentenceCase(inferred);
}

export function tripMaterial(row: TripRow): string | null {
  return grmClassification(row.materialType) ?? originClassification(row.executedSource);
}

export function tripLithology(row: TripRow): string | null {
  const reported = grmClassification(row.lithology);
  if (!reported) return originClassification(row.executedSource);
  // Match the chart's display casing so equivalent GRM and inferred labels share one bucket.
  return reported === reported.toLocaleUpperCase("pt-BR") ? sentenceCase(reported) : reported;
}

function isWasteTrip(row: TripRow) {
  const material = tripMaterial(row);
  return (
    material === commonWaste ||
    (/^(?:waste|estéril)$/i.test(material ?? "") && tripLithology(row) === commonWaste)
  );
}

export function wasteVolume(rows: TripRow[]) {
  const trips = uniqueTrips(rows).filter(isWasteTrip).length;
  return { trips, cubicMeters: trips * WASTE_TRIP_VOLUME_M3 };
}

export function wasteTimeline(rows: TripRow[], from: string, to: string) {
  const { days, hours, invalidDay, invalidHour } = tripTimeline(
    uniqueTrips(rows).filter(isWasteTrip),
    from,
    to,
  );
  const toVolume = (bucket: Bucket) => ({ ...bucket, count: bucket.count * WASTE_TRIP_VOLUME_M3 });
  return { days: days.map(toVolume), hours: hours.map(toVolume), invalidDay, invalidHour };
}

export function tripFilterLabel(key: string) {
  const [label] = JSON.parse(key) as [string | null];
  return label ?? absent.label;
}

function value(row: TripRow, field: Dimension): Omit<Bucket, "count"> {
  if (field === "lithology") {
    const label = tripLithology(row);
    return label ? { key: JSON.stringify([label]), label } : absent;
  }
  const raw = (
    field === "truck"
      ? row.transportTag
      : field === "front"
        ? row.executedSource
        : field === "destination"
          ? row.executedDestiny
          : row[field]
  )?.trim();
  if (!raw) return absent;
  const key = field === "truck" ? raw.toUpperCase() : raw;
  return { key: JSON.stringify([key]), label: key };
}

export function uniqueTrips(rows: TripRow[]) {
  const seen = new Set<string>();
  return rows.filter(({ id }) => {
    const key = String(id).trim();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function filterTrips(rows: TripRow[], filters: TripFilters) {
  const active = dimensions.flatMap((field) => {
    const selected = filters[field];
    if (!selected?.length) return [];
    return [{ field, keys: new Set(Array.isArray(selected) ? selected : [selected]) }];
  });
  if (active.length === 0 && !filters.wasteOnly) return rows;
  return rows.filter((row) => {
    if (filters.wasteOnly && !isWasteTrip(row)) return false;
    return active.every(({ field, keys }) => keys.has(value(row, field).key));
  });
}

export function tripHourWindow(
  { from, to }: { from: string; to: string },
  today: string,
  { hourFrom, hourTo }: Pick<TripFilters, "hourFrom" | "hourTo"> = {},
) {
  const [start, end] = [tripMinute(hourFrom), tripMinute(hourTo)];
  const overnight = start >= 0 && end >= 0 && start > end;
  const through =
    overnight && from === to && to < today && tripDay(to)
      ? new Date(Date.parse(to) + 86_400_000).toISOString().slice(0, 10)
      : to;
  return { from, through, start, end, overnight };
}

export function tripsInWindow(
  rows: TripRow[],
  { from, through, start, end, overnight }: ReturnType<typeof tripHourWindow>,
) {
  return rows.filter((row) => {
    const day = tripDay(row.endDate);
    if (!day || day < from || day > through) return false;
    if (start < 0 && end < 0) return true;
    const minute = tripMinute(row.endHour);
    if (minute < 0) return false;
    if (!overnight) return (start < 0 || minute >= start) && (end < 0 || minute <= end);
    // A custom overnight range is continuous from the initial date/time to the final date/time.
    return (day > from || minute >= start) && (day < through || from === through || minute <= end);
  });
}

function increment(map: Map<string, Bucket>, entry: Omit<Bucket, "count">) {
  const existing = map.get(entry.key);
  if (existing) existing.count++;
  else map.set(entry.key, { ...entry, count: 1 });
}

export function tripRankings(rows: TripRow[]) {
  const maps = dimensions.map(() => new Map<string, Bucket>());
  for (const row of rows) dimensions.forEach((field, i) => increment(maps[i], value(row, field)));
  return Object.fromEntries(
    dimensions.map((field, i) => [
      field,
      [...maps[i].values()].sort((a, b) => b.count - a.count || collator.compare(a.label, b.label)),
    ]),
  ) as Record<Dimension, Bucket[]>;
}

const monthNumbers = new Map([
  ["jan", "01"],
  ["feb", "02"],
  ["fev", "02"],
  ["mar", "03"],
  ["apr", "04"],
  ["abr", "04"],
  ["may", "05"],
  ["mai", "05"],
  ["jun", "06"],
  ["jul", "07"],
  ["aug", "08"],
  ["ago", "08"],
  ["sep", "09"],
  ["set", "09"],
  ["oct", "10"],
  ["out", "10"],
  ["nov", "11"],
  ["dec", "12"],
  ["dez", "12"],
]);

export function tripDay(raw: TripRow["endDate"]) {
  const text = raw?.trim() ?? "";
  // GRM can send a named month (e.g. 03/Dec/2026); never let Date guess a locale.
  const slash = /^(\d{1,2})\/(\d{1,2}|[a-z]{3}\.?)\/(\d{4})$/i.exec(text);
  const month = slash?.[2].toLowerCase().replace(/\.$/, "");
  const iso =
    slash && month
      ? `${slash[3]}-${monthNumbers.get(month) ?? month.padStart(2, "0")}-${slash[1].padStart(2, "0")}`
      : text;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "";
  const date = new Date(`${iso}T00:00:00Z`);
  return Number.isFinite(+date) && date.toISOString().startsWith(iso) ? iso : "";
}

function tripSecond(raw: TripRow["endHour"]) {
  const match = /^(\d{1,2}):([0-5]\d)(?::([0-5]\d))?(?:\s*([AP]M))?$/i.exec(raw?.trim() ?? "");
  if (!match) return -1;
  const hour = Number(match[1]);
  const meridiem = match[4]?.toUpperCase();
  if (meridiem ? hour < 1 || hour > 12 : hour > 23) return -1;
  const hour24 = meridiem ? (hour % 12) + (meridiem === "PM" ? 12 : 0) : hour;
  return hour24 * 3600 + Number(match[2]) * 60 + Number(match[3] ?? 0);
}

function tripMinute(raw: TripRow["endHour"]) {
  return Math.floor(tripSecond(raw) / 60);
}

export function tripHour(raw: TripRow["endHour"]) {
  return Math.floor(tripMinute(raw) / 60);
}

export function tripTimeline(rows: TripRow[], from: string, to: string) {
  const days = new Map<string, Bucket>();
  for (let t = Date.parse(from), end = Date.parse(to); t <= end && days.size < 7; t += 86_400_000) {
    const iso = new Date(t).toISOString().slice(0, 10);
    days.set(iso, { key: iso, label: `${iso.slice(8, 10)}/${iso.slice(5, 7)}`, count: 0 });
  }
  const hours = Array.from({ length: 24 }, (_, hour) => {
    const label = `${String(hour).padStart(2, "0")}h`;
    return { key: label, label, count: 0 };
  });
  let invalidDay = 0,
    invalidHour = 0;
  for (const row of rows) {
    const day = days.get(tripDay(row.endDate));
    if (day) day.count++;
    else invalidDay++;
    const hour = tripHour(row.endHour);
    if (hour >= 0) hours[hour].count++;
    else invalidHour++;
  }
  return {
    days: [...days.values()],
    hours,
    invalidDay,
    invalidHour,
    average: days.size ? rows.length / days.size : 0,
  };
}

export function knownEquipment(ranking: Bucket[]) {
  return ranking.filter((bucket) => bucket.key !== absent.key).length;
}

type Coverage = { seconds: number; measured: number };
function addCycle(stats: Coverage, row: TripRow) {
  if (
    typeof row.cycleSeconds === "number" &&
    Number.isFinite(row.cycleSeconds) &&
    row.cycleSeconds >= 0
  ) {
    stats.seconds += row.cycleSeconds;
    stats.measured++;
  }
}
export function meanCycle({ seconds, measured }: Coverage) {
  return measured ? seconds / measured : null;
}

export function frontStats(rows: TripRow[], days: Bucket[]) {
  type Front = Bucket &
    Coverage & {
      trucks: Map<string, Bucket>;
      routes: Map<string, Bucket>;
      missingTrucks: number;
      byDay: Map<string, number>;
      undated: number;
    };
  const groups = new Map<string, Front>();
  const range = new Set(days.map(({ key }) => key));
  const total: Coverage = { seconds: 0, measured: 0 };
  for (const row of rows) {
    const front = value(row, "front");
    let group = groups.get(front.key);
    if (!group) {
      group = {
        ...front,
        count: 0,
        seconds: 0,
        measured: 0,
        trucks: new Map(),
        routes: new Map(),
        missingTrucks: 0,
        byDay: new Map(),
        undated: 0,
      };
      groups.set(front.key, group);
    }
    group.count++;
    const destination = value(row, "destination");
    increment(group.routes, {
      ...destination,
      label: destination.key === absent.key ? "Destino não informado" : destination.label,
    });
    addCycle(group, row);
    addCycle(total, row);
    const truck = value(row, "truck");
    if (truck.key === absent.key) group.missingTrucks++;
    else increment(group.trucks, truck);
    const day = tripDay(row.endDate);
    if (range.has(day)) group.byDay.set(day, (group.byDay.get(day) ?? 0) + 1);
    else group.undated++;
  }
  return {
    total,
    fronts: [...groups.values()]
      .sort((a, b) => b.count - a.count || collator.compare(a.label, b.label))
      .map(({ trucks, routes, ...group }) => ({
        ...group,
        routes: [...routes.values()].sort(
          (a, b) => b.count - a.count || collator.compare(a.label, b.label),
        ),
        trucks: [...trucks.values()].sort(
          (a, b) => b.count - a.count || collator.compare(a.label, b.label),
        ),
      })),
  };
}

function tripEndKey(row: TripRow) {
  const day = tripDay(row.endDate);
  const second = tripSecond(row.endHour);
  return day && second >= 0 ? `${day}:${String(second).padStart(5, "0")}` : "";
}

export function tripsNewestFirst(rows: TripRow[]) {
  return rows
    .map((row) => ({ row, key: tripEndKey(row) }))
    .sort((a, b) => b.key.localeCompare(a.key))
    .map(({ row }) => row);
}

export function latestTrip(rows: TripRow[]) {
  const row = rows[0];
  return row && tripEndKey(row) ? row : undefined;
}

export function recentTripPeriod(to: string) {
  const from = new Date(Date.parse(to) - 6 * 86_400_000).toISOString().slice(0, 10);
  return { from, to };
}
