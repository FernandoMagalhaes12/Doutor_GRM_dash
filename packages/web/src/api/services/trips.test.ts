import { describe, expect, test } from "bun:test";
import { validTripPeriod } from "../../shared/trip-period";
import { decodeTrips, retryAfter, tripWindow } from "./trips";

describe("trip report", () => {
  test("accepts real, ordered Brasília dates from 2025 up to today, at most 32 inclusive days", () => {
    const today = "2026-12-01";
    const allowed = (from: string, to: string) => validTripPeriod({ from, to }, today);
    expect(allowed("2025-01-01", "2025-01-01")).toBe(true);
    expect(allowed("2026-11-25", today)).toBe(true);
    expect(allowed("2026-11-01", "2026-11-30")).toBe(true);
    expect(allowed("2026-10-01", "2026-10-31")).toBe(true);
    expect(allowed("2026-10-28", "2026-11-28")).toBe(true);
    expect(allowed("2026-10-27", "2026-11-28")).toBe(false);
    expect(allowed("2026-02-30", "2026-03-02")).toBe(false);
    expect(allowed("2026-2-10", "2026-02-10")).toBe(false);
    expect(allowed("2024-12-31", "2025-01-01")).toBe(false);
    expect(allowed(today, "2026-11-30")).toBe(false);
    expect(allowed(today, "2026-12-02")).toBe(false);
  });

  test("converts Brasília dates to UTC boundaries and clips today to now", () => {
    const now = Date.parse("2026-12-01T15:30:00.347Z");
    expect(tripWindow({ from: "2026-11-22", to: "2026-11-22" }, now)).toEqual({
      begin: "2026-11-22T03:00:00.000Z",
      end: "2026-11-23T03:00:00.000Z",
    });
    expect(tripWindow({ from: "2026-10-28", to: "2026-11-28" }, now)).toEqual({
      begin: "2026-10-28T03:00:00.000Z",
      end: "2026-11-29T03:00:00.000Z",
    });
    expect(tripWindow({ from: "2025-01-01", to: "2025-01-02" }, now)).toEqual({
      begin: "2025-01-01T03:00:00.000Z",
      end: "2025-01-03T03:00:00.000Z",
    });
    expect(tripWindow({ from: "2026-11-30", to: "2026-12-01" }, now)).toEqual({
      begin: "2026-11-30T03:00:00.000Z",
      end: "2026-12-01T15:30:00.000Z",
    });
  });

  test("honors Retry-After seconds and dates above the default cooldown", () => {
    const now = Date.parse("2026-12-01T15:30:00Z");
    expect(retryAfter("120", now)).toBe(120_000);
    expect(retryAfter(new Date(now + 90_000).toUTCString(), now)).toBe(90_000);
    for (const header of [null, "oops", "10", "-1", new Date(now - 1_000).toUTCString()]) {
      expect(retryAfter(header, now)).toBe(60_000);
    }
  });

  test("keeps approved report columns and strips operators and unvalidated metrics", () => {
    const row = {
      id: 1,
      endDate: "example date",
      endHour: "example time",
      shift: null,
      transportTag: "T1",
      transportModel: "AXOR 4144 K",
      executedSource: "S1",
      executedDestiny: "D1",
      materialType: "M1",
      lithology: "R1",
    };
    expect(
      decodeTrips([
        {
          ...row,
          loadTag: "L1",
          executedLoadTag: "L2",
          transportOperator: "omitted",
          loadOperator: "omitted",
          weight: 44,
          anotherField: true,
        },
      ]),
    ).toEqual([{ ...row, cycleSeconds: null }]);
    expect(decodeTrips([])).toEqual([]);
    expect(() => decodeTrips([{ ...row, endHour: 7 }])).toThrow();
    expect(() => decodeTrips([{ endDate: "sample" }])).toThrow();
    expect(() => decodeTrips({ rows: [] })).toThrow();
  });

  test("sums the eight reported phases, including both queues, without exposing them", () => {
    const phases = {
      emptyMovementTime: "00:02:00",
      fullMovementTime: "00:03:00",
      loadTime: "00:01:30",
      tiltTime: "00:00:20",
      loadManouverTime: "00:00:14",
      tiltManouverTime: "00:00:11",
      digQueue: "00:04:00",
      tiltQueue: " 00:00:15 ",
    };
    const zeros = Object.fromEntries(Object.keys(phases).map((key) => [key, "00:00:00"]));
    expect(
      decodeTrips([
        { id: 1, ...phases, idleTime: "10:00:00", outOfCycleTime: "08:00:00" },
        { id: 2, ...zeros },
        { id: 3, ...phases, digQueue: undefined },
        { id: 4, ...phases, tiltTime: "00:00:60" },
        { id: 5, ...phases, loadTime: 0 },
      ]),
    ).toEqual([
      { id: 1, cycleSeconds: 690 },
      { id: 2, cycleSeconds: 0 },
      { id: 3, cycleSeconds: null },
      { id: 4, cycleSeconds: null },
      { id: 5, cycleSeconds: null },
    ]);
  });
});
