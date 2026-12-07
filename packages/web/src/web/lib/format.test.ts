import { expect, test } from "bun:test";
import { hms } from "./format";

test("durações acumuladas usam segundos exatos, não horas decimais arredondadas", () => {
  expect(hms(204 * 3600 + 48 * 60 + 51)).toBe("204:48:51");
  expect(hms(0)).toBe("00:00:00");
  expect(hms(59)).toBe("00:00:59");
  expect(hms(60)).toBe("00:01:00");
  expect(hms(24 * 3600)).toBe("24:00:00");
  expect(hms(10617 * 3600 + 15 * 60 + 45)).toBe("10617:15:45");
  expect(hms(100000 * 3600 + 1)).toBe("100000:00:01");
});

test("médias são arredondadas apenas ao segundo para exibição", () => {
  expect(hms(59.49)).toBe("00:00:59");
  expect(hms(59.5)).toBe("00:01:00");
  expect(hms(3600.5)).toBe("01:00:01");
  expect(hms(60 * 109 + 45.6)).toBe("01:49:46");
});
