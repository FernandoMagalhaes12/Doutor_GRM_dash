import { expect, test } from "bun:test";
import { distributionGroups, groupedDistribution } from "./distribution";

test("maintenance maps only to all three analysis categories", () => {
  expect(distributionGroups("Manutenção")).toEqual([
    "Manutenção corretiva",
    "Manutenção preventiva",
    "Aguardando manutenção",
  ]);
  expect(distributionGroups("")).toEqual([]);
  expect(distributionGroups("Operação")).toEqual(["Operação"]);
  expect(distributionGroups("Manutenção corretiva")).toEqual(["Manutenção corretiva"]);
  expect(distributionGroups("Aguardando manutenção")).toEqual(["Aguardando manutenção"]);
  expect(distributionGroups("Não catalogado")).toEqual(["Não catalogado"]);
});
test("presentation preserves exact hours, unknowns, and source buckets", () => {
  const input = [
    { key: "Manutenção corretiva", name: "Manutenção corretiva", seconds: 3600.25 },
    { key: "Manutenção preventiva", name: "Manutenção preventiva", seconds: 59.5 },
    { key: "Aguardando manutenção", name: "Aguardando manutenção", seconds: 600 },
    { key: "Operação", name: "Operação", seconds: 7200 },
    { key: "Não catalogado", name: "Não catalogado", seconds: 0.25 },
    { key: "Parada Operacional", name: "Parada Operacional", seconds: 0 },
  ];
  const before = JSON.stringify(input);
  const output = groupedDistribution(input);
  expect(output.map((b) => b.key)).toEqual(["Operação", "Manutenção", "Não catalogado"]);
  expect(output[1].seconds).toBe(4259.75);
  expect(output.reduce((s, b) => s + b.seconds, 0)).toBe(input.reduce((s, b) => s + b.seconds, 0));
  expect(JSON.stringify(input)).toBe(before);
});
