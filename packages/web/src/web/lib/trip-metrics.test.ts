import { describe, expect, test } from "bun:test";
import {
  filterTrips,
  frontStats,
  meanCycle,
  knownEquipment,
  latestTrip,
  recentTripPeriod,
  tripsNewestFirst,
  tripDay,
  tripHour,
  tripLithology,
  tripMaterial,
  tripRankings,
  tripTimeline,
  tripHourWindow,
  tripsInWindow,
  type TripFilters,
  uniqueTrips,
  wasteTimeline,
  wasteVolume,
  type TripRow,
} from "./trip-metrics";

const rows: TripRow[] = [
  {
    id: 1,
    endDate: "28/11/2026",
    endHour: "07:12:00",
    transportTag: "CB-1",
    cycleSeconds: 180,
    executedSource: "A → B",
    executedDestiny: "C",
    shift: "Turno Inativo",
    materialType: "WASTE",
    lithology: "Estéril",
  },
  { id: "1", transportTag: "duplicate", cycleSeconds: 123 },
  {
    id: 2,
    endDate: "2026-11-30",
    endHour: "07:04",
    transportTag: " cb-1 ",
    cycleSeconds: null,
    executedSource: "A",
    executedDestiny: "B → C",
    shift: "T1",
    materialType: "PRODUCT",
    lithology: "Areia",
  },
  {
    id: 3,
    cycleSeconds: 0,
    endDate: "30/02/2026",
    endHour: "24:00:00",
    executedDestiny: "C",
    materialType: "WASTE",
  },
  { id: 4, endDate: "2026-12-01", endHour: "23:59:59", transportTag: "CB-2", cycleSeconds: 420 },
];

const inCustom = (rows: TripRow[], filters: TripFilters, from = "2026-11-28", to = "2026-12-02") =>
  tripsInWindow(rows, tripHourWindow({ from, to }, "2026-12-05", filters));

describe("trip metrics", () => {
  test("classifies missing material and lithology for Miguel Congo and its named fronts", () => {
    const sample: TripRow[] = [
      { id: 1, executedSource: "Miguel Congo Platô C", materialType: "N/A", lithology: null },
      {
        id: 2,
        executedSource: "MIGUEL CONGO — PLATÔ C",
        materialType: "Solo",
        lithology: "Não informado",
      },
      { id: 3, executedSource: "Miguel Congo", lithology: "Rocha" },
      { id: 4, executedSource: "Maciço — Existente", executedDestiny: "Miguel Congo Platô C" },
      { id: 5, executedSource: "Miguel Congonhas" },
      { id: 6, executedSource: "Pátio 2 — Brita 0", lithology: "N/A" },
      { id: 7, materialType: "ESTERIL COMUM", lithology: "ESTÉRIL COMUM" },
    ];
    expect(sample.map(tripMaterial)).toEqual([
      "Estéril comum",
      "Solo",
      "Estéril comum",
      null,
      null,
      "Brita 0",
      "Estéril comum",
    ]);
    expect(sample.map(tripLithology)).toEqual([
      "Estéril comum",
      "Estéril comum",
      "Rocha",
      null,
      null,
      "Brita 0",
      "Estéril comum",
    ]);
    const bucket = tripRankings(sample).lithology.find(({ label }) => label === "Estéril comum");
    expect(bucket?.count).toBe(3);
    expect(
      filterTrips(sample, { lithology: bucket?.key }).map(({ id }) => id),
    ).toEqual([1, 2, 7]);
  });

  test("fills Pátio 2 fields independently and requires a common-waste classification for volume", () => {
    const sample: TripRow[] = [
      { id: 1, executedSource: "Pátio 2 — Areia", materialType: "Areia" },
      { id: 2, executedSource: "Pátio 2 — Brita 0", lithology: "Litologia GRM" },
      {
        id: 3,
        executedSource: "Pátio 2 — Brita 3",
        materialType: "Material GRM",
        lithology: "N/A",
      },
      {
        id: 4,
        executedSource: "Miguel Congo Platô C",
        endDate: "2026-11-30",
        endHour: "06:05 AM",
        transportTag: "CB-1",
      },
      { id: "4", executedSource: "Miguel Congo Platô C", endHour: "06:05 AM" },
      {
        id: 5,
        materialType: "WASTE",
        lithology: "Estéril comum",
        endHour: "07:00 AM",
        transportTag: "CB-2",
      },
      {
        id: 6,
        materialType: "Areia",
        lithology: "Estéril comum",
        endHour: "06:10 AM",
        transportTag: "CB-1",
      },
      { id: 7, materialType: "Estéril especial", endHour: "06:05 AM" },
      { id: 8, materialType: "Estéril", lithology: "Estéril comum" },
      { id: 9, materialType: "WASTE", lithology: "Estéril contaminado" },
      { id: 10, materialType: "WASTE" },
      { id: 11, materialType: "Estéril", lithology: "Rocha" },
      { id: 12, materialType: "Estéril comum" },
    ];
    expect(sample.slice(0, 3).map((row) => [tripMaterial(row), tripLithology(row)])).toEqual([
      ["Areia", "Areia"],
      ["Brita 0", "Litologia GRM"],
      ["Material GRM", "Brita 3"],
    ]);
    const distinct = uniqueTrips(sample);
    expect(wasteVolume(sample)).toEqual({ trips: 4, cubicMeters: 52 });
    expect(
      wasteVolume(
        filterTrips(inCustom(distinct, { hourFrom: "06:00", hourTo: "06:59" }), {
          truck: '["CB-1"]',
        }),
      ),
    ).toEqual({ trips: 1, cubicMeters: 13 });
    expect(filterTrips(distinct, { wasteOnly: "1" }).map(({ id }) => id)).toEqual([4, 5, 8, 12]);
    expect(wasteVolume(filterTrips(distinct, { wasteOnly: "1", lithology: '["Areia"]' }))).toEqual({
      trips: 0,
      cubicMeters: 0,
    });
  });

  test("reconciles volume buckets with unique common-waste trips, including incomplete timestamps", () => {
    const sample: TripRow[] = [
      {
        id: 1,
        materialType: "WASTE",
        lithology: "Estéril comum",
        endDate: "28/Nov/2026",
        endHour: "06:05 AM",
      },
      { id: "1", materialType: "Estéril comum", endDate: "28/11/2026", endHour: "06:05 AM" },
      { id: 2, materialType: "Estéril comum", endDate: "2026-11-30", endHour: "06:05 PM" },
      { id: 3, materialType: "Estéril comum", endDate: "31/11/2026", endHour: "06:10 AM" },
      { id: 4, materialType: "Estéril comum", endDate: "30/11/2026", endHour: "24:00" },
      {
        id: 5,
        materialType: "WASTE",
        lithology: "Estéril contaminado",
        endDate: "29/11/2026",
        endHour: "07:00",
      },
    ];
    const series = wasteTimeline(sample, "2026-11-28", "2026-11-30");
    expect(series.days.map(({ count }) => count)).toEqual([13, 0, 26]);
    expect(series.hours).toHaveLength(24);
    expect(
      series.hours.filter(({ count }) => count).map(({ label, count }) => [label, count]),
    ).toEqual([
      ["06h", 26],
      ["18h", 13],
    ]);
    expect([series.invalidDay, series.invalidHour]).toEqual([1, 1]);
    for (const [points, missing] of [
      [series.days, series.invalidDay],
      [series.hours, series.invalidHour],
    ] as const) {
      expect(points.reduce((sum, { count }) => sum + count, missing * 13)).toBe(
        wasteVolume(sample).cubicMeters,
      );
    }
    const single = wasteTimeline(sample.slice(0, 2), "2026-11-28", "2026-11-28");
    expect(single.days.map(({ count }) => count)).toEqual([13]);
    expect(single.hours[6].count).toBe(13);
  });

  test("fills only missing material from the executed origin and reconciles filters", () => {
    const sample: TripRow[] = [
      { id: 1, executedSource: " miguel  CONGO ", materialType: "Não informado", lithology: "X" },
      { id: 2, executedSource: "Pátio 2 - AREIA", materialType: "n/a" },
      { id: 3, executedSource: "PATIO 2—brita 0", materialType: " " },
      { id: 4, executedSource: "Pátio 2 - Areia", materialType: "Brita 1" },
      { id: 5, executedSource: "Miguel Congo", materialType: "Solo" },
      { id: 6, executedSource: "Pátio 20 - Areia", materialType: "N/A" },
      { id: 7, executedSource: "Pátio 2 - Não informado" },
      { id: 8, executedSource: "Pátio 2 - ", executedDestiny: "Miguel Congo" },
      { id: 9, executedSource: "Pátio 2 – PÓ DE PEDRA - FINO" },
      { id: 10, executedSource: "Outra frente", materialType: "Areia" },
      { id: 11, executedSource: "Miguel Congo", materialType: null },
    ];
    expect(sample.map(tripMaterial)).toEqual([
      "Estéril comum",
      "Areia",
      "Brita 0",
      "Brita 1",
      "Solo",
      null,
      null,
      null,
      "Pó de pedra - fino",
      "Areia",
      "Estéril comum",
    ]);
    const { lithology } = tripRankings(sample);
    expect(lithology.find(({ label }) => label === "Areia")?.count).toBe(2);
    expect(lithology.reduce((total, bucket) => total + bucket.count, 0)).toBe(sample.length);
    expect(filterTrips(sample, { lithology: '["Estéril comum"]' }).map(({ id }) => id)).toEqual([
      5, 11,
    ]);
    expect(filterTrips(sample, { lithology: "[null]" }).map(({ id }) => id)).toEqual([6, 7, 8, 10]);
    expect(lithology.find(({ label }) => label === "X")?.count).toBe(1);
  });

  test("unique trips, equipment ranking and paired routes reconcile without counting missing tags as equipment", () => {
    const distinct = uniqueTrips(rows);
    expect(distinct.map((row) => row.id)).toEqual([1, 2, 3, 4]);
    const ranks = tripRankings(distinct);
    expect(ranks.truck[0]).toEqual({ key: '["CB-1"]', label: "CB-1", count: 2 });
    expect(ranks.front[0]).toEqual({ key: "[null]", label: "Não informado", count: 2 });
    expect(knownEquipment(ranks.truck)).toBe(2);
    expect(knownEquipment(ranks.front)).toBe(2);
    expect(ranks.destination).toHaveLength(3);
    expect(new Set(ranks.destination.map((row) => row.key)).size).toBe(3);
    for (const ranking of Object.values(ranks))
      expect(ranking.reduce((n, row) => n + row.count, 0)).toBe(4);
  });

  test("intersects operational filters including missing values", () => {
    const distinct = uniqueTrips(rows);
    expect(
      filterTrips(distinct, { truck: '["CB-1"]', lithology: '["Areia"]' }).map((r) => r.id),
    ).toEqual([2]);
    expect(
      filterTrips(distinct, { truck: "[null]", lithology: "[null]" }).map((r) => r.id),
    ).toEqual([3]);
    expect(filterTrips(distinct, { front: ['["A → B"]'], destination: ['["C"]'] }).map((r) => r.id)).toEqual([1]);
    expect(filterTrips(distinct, { shift: '["Turno Inativo"]' }).map((r) => r.id)).toEqual([1]);
    expect(filterTrips(distinct, { truck: '["CB-2"]', lithology: '["Areia"]' })).toEqual([]);
  });

  test("unites selected aliases within each dimension and intersects origin with destination", () => {
    const sample: TripRow[] = [
      { id: 1, executedSource: "Miguel Congo", executedDestiny: "Maciço A" },
      { id: 2, executedSource: "Miguel Congo Platô C", executedDestiny: "Maciço B" },
      { id: 3, executedSource: "Miguel Congo Platô C", executedDestiny: "Pátio" },
      { id: 4, executedSource: "Outra frente", executedDestiny: "Maciço B" },
      { id: 5, executedSource: "Maciço A", executedDestiny: "Miguel Congo" },
    ];
    const front = ['["Miguel Congo"]', '["Miguel Congo Platô C"]'];
    const destination = ['["Maciço A"]', '["Maciço B"]'];
    expect(filterTrips(sample, { front }).map(({ id }) => id)).toEqual([1, 2, 3]);
    expect(filterTrips(sample, { destination }).map(({ id }) => id)).toEqual([1, 2, 4]);
    expect(filterTrips(sample, { front, destination }).map(({ id }) => id)).toEqual([1, 2]);
    expect(filterTrips(sample, { front: [], destination: [] })).toBe(sample);
  });

  test("applies inclusive minute bounds, open ends and intervals crossing midnight", () => {
    const sample: TripRow[] = [
      ...uniqueTrips(rows),
      {
        id: 5,
        endDate: "2026-12-02",
        endHour: " 00:00 ",
        executedSource: "A → B",
        executedDestiny: "D",
      },
      {
        id: 6,
        endDate: "2026-11-30",
        endHour: "07:04:59",
        executedSource: "A",
        executedDestiny: "B → C",
      },
      {
        id: 7,
        endDate: "2026-11-30",
        endHour: "07:05:00",
        executedSource: "A",
        executedDestiny: "C",
      },
      { id: 8 },
    ];
    const ids = (filters: Parameters<typeof filterTrips>[1]) =>
      filterTrips(inCustom(sample, filters), filters).map((row) => row.id);
    expect(filterTrips(sample, {})).toBe(sample);
    expect(ids({ hourFrom: "07:04", hourTo: "07:04" })).toEqual([2, 6]);
    expect(
      inCustom(sample, { hourFrom: "23:00", hourTo: "00:00" }, "2026-12-01", "2026-12-02").map(
        ({ id }) => id,
      ),
    ).toEqual([4, 5]);
    expect(ids({ hourFrom: "07:12" })).toEqual([1, 4]);
    expect(ids({ hourTo: "07:04" })).toEqual([2, 5, 6]);
    expect(
      ids({ hourFrom: "07:04", hourTo: "07:05", front: ['["A"]'], destination: ['["B → C"]'] }),
    ).toEqual([2, 6]);
    expect(
      ids({ hourFrom: "00:00", hourTo: "00:00", front: ['["A → B"]'], destination: ['["C"]'] }),
    ).toEqual([]);
    const editions = frontStats(inCustom(sample, { hourFrom: "07:04", hourTo: "07:05" }), []);
    expect(editions.fronts[0].count).toBe(3);
    expect(editions.fronts[0].routes).toEqual([
      { key: '["B → C"]', label: "B → C", count: 2 },
      { key: '["C"]', label: "C", count: 1 },
    ]);
    const missing = frontStats(sample, []).fronts.find((origin) => origin.key === "[null]");
    expect(missing?.routes).toEqual([
      { key: "[null]", label: "Destino não informado", count: 2 },
      { key: '["C"]', label: "C", count: 1 },
    ]);
  });

  test("includes zero days, preserves clock as reported, and reconciles unclassified dates/hours", () => {
    const series = tripTimeline(uniqueTrips(rows), "2026-11-28", "2026-11-30");
    expect(series.average).toBe(4 / 3);
    expect(series.days.map((d) => d.count)).toEqual([1, 0, 1]);
    expect(series.invalidDay).toBe(2);
    expect(series.hours).toHaveLength(24);
    expect(series.hours[7].count).toBe(2);
    expect(series.hours[23].count).toBe(1);
    expect(series.invalidHour).toBe(1);
    expect(tripDay("29/02/2024")).toBe("2024-02-29");
    expect(tripDay("29/02/2026")).toBe("");
    expect(tripHour("01:60")).toBe(-1);
  });

  test("groups by executed origin and reconciles days, trucks and complete cycles", () => {
    const distinct = uniqueTrips(rows);
    const timeline = tripTimeline(distinct, "2026-11-28", "2026-11-30");
    const stats = frontStats(distinct, timeline.days);
    expect(stats.total).toEqual({ seconds: 600, measured: 3 });
    expect(meanCycle(stats.total)).toBe(200);
    const unknown = stats.fronts.find((f) => f.key === "[null]")!;
    expect([unknown.count, unknown.undated, unknown.missingTrucks, unknown.trucks.length]).toEqual([
      2, 2, 1, 1,
    ]);
    expect(meanCycle(unknown)).toBe(210);
    const north = stats.fronts.find((f) => f.label === "A → B")!;
    const south = stats.fronts.find((f) => f.label === "A")!;
    expect(north.trucks).toEqual(south.trucks);
    expect(north.byDay.get("2026-11-28")).toBe(1);
    expect(south.byDay.get("2026-11-30")).toBe(1);
    expect(meanCycle(south)).toBeNull();
    expect(filterTrips(distinct, { front: [north.key], truck: north.trucks[0].key })).toEqual([
      distinct[0],
    ]);
    expect(stats.fronts.reduce((sum, f) => sum + f.count, 0)).toBe(distinct.length);
  });
  test("uses the most recent valid reported end and rolls the seven-day window across months", () => {
    const ordered = tripsNewestFirst(uniqueTrips(rows));
    expect(ordered.map((row) => row.id)).toEqual([4, 2, 1, 3]);
    expect(latestTrip(ordered)?.id).toBe(4);
    expect(latestTrip([rows[3]])).toBeUndefined();
    expect(recentTripPeriod("2026-12-01")).toEqual({ from: "2026-11-25", to: "2026-12-01" });
  });

  test("includes all hours by default and anchors manual overnight windows to dates", () => {
    const from = "2026-12-03";
    const to = "2026-12-04";
    const events = [
      [from, "04:20"],
      [from, "06:59:59"],
      [from, "07:00"],
      [from, "18:00:59"],
      [from, "18:01"],
      [to, "03:00"],
      [to, "04:20:59"],
      [to, "04:21"],
      [to, "07:00"],
      [to, "18:01"],
      ["2026-12-02", "12:00"],
      [to, "N/A"],
      ["N/A", "12:00"],
    ].map(([endDate, endHour], id) => ({ id, endDate, endHour }));
    const pick = (filters: TripFilters, last = to, today = "2026-12-05") =>
      tripsInWindow(events, tripHourWindow({ from, to: last }, today, filters)).map(({ id }) => id);
    expect(pick({})).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 11]);
    const overnight = { hourFrom: "05:00", hourTo: "04:30" };
    expect(pick(overnight)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(pick(overnight, from)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(pick(overnight, from, from)).toEqual([1, 2, 3, 4]);
  });

  test("real GRM English-month and AM/PM strings agree across filters, series, routes and latest trip", () => {
    const grm: TripRow[] = [
      { id: 1, endDate: "03/Dec/2026", endHour: "12:24:36 AM" },
      {
        id: 2,
        endDate: "03/Dec/2026",
        endHour: "10:10:45 AM",
        executedSource: "A",
        executedDestiny: "B",
      },
      {
        id: 3,
        endDate: "03/Dec/2026",
        endHour: "10:14:23 AM",
        executedSource: "A",
        executedDestiny: "C",
      },
      { id: 4, endDate: "03/dez/2026", endHour: "12:00 PM" },
      { id: 5, endDate: "02/Dec/2026", endHour: "9:05:00 pm" },
      { id: 6, endDate: "03/12/2026", endHour: "10:14" },
    ];
    const ordered = tripsNewestFirst(grm);
    expect(ordered.map((r) => r.id)).toEqual([4, 3, 6, 2, 1, 5]);
    const filtered = inCustom(
      ordered,
      { hourFrom: "04:59", hourTo: "10:16" },
      "2026-12-02",
      "2026-12-03",
    );
    expect(filtered.map((r) => r.id)).toEqual([3, 6, 2]);
    expect(latestTrip(filtered)?.id).toBe(3);
    expect(
      inCustom(ordered, { hourFrom: "21:00", hourTo: "00:25" }, "2026-12-02", "2026-12-03").map(
        (r) => r.id,
      ),
    ).toEqual([1, 5]);
    const { days, hours, invalidDay, invalidHour } = tripTimeline(
      filtered,
      "2026-12-02",
      "2026-12-03",
    );
    expect(days.map((d) => d.count)).toEqual([0, 3]);
    expect(hours[10].count).toBe(3);
    expect([invalidDay, invalidHour]).toEqual([0, 0]);
    expect(frontStats(filtered, days).fronts[0].routes.map((r) => r.count)).toEqual([1, 1]);
    expect(tripHour("12:01 AM")).toBe(0);
    expect(tripHour("12:01 PM")).toBe(12);
    expect(tripHour("11:59:59 pm")).toBe(23);
    for (const value of [
      "00:00 AM",
      "13:00 PM",
      "11:22:60 AM",
      "24:00",
      "10:00 UTC",
      "10:00x",
      undefined,
    ]) {
      expect(tripHour(value)).toBe(-1);
    }
    expect(tripDay("29/FEB/2024")).toBe("2024-02-29");
    expect(tripDay("29/Feb/2026")).toBe("");
    expect(tripDay("31/Nov/2026")).toBe("");
    expect(tripDay("03/Xxx/2026")).toBe("");
  });
});
