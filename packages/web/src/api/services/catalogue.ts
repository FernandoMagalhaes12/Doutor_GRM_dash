import { ACTIVE_CATALOGUE } from "./active-catalogue";
export const GROUPS = [
  "Operação",
  "Parada Operacional",
  "Manutenção corretiva",
  "Manutenção preventiva",
  "Não catalogado",
] as const;
export type Group = (typeof GROUPS)[number];
// Only typography and the two explicit code annotations are normalized.
// No fuzzy matching, inferred groups, or edits to the original API log.
export function reasonKey(name: string) {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s*\(cod\.\s*(2911|7013)\)\s*$/i, "")
    .trim()
    .replace(/\s+/g, " ")
    .toUpperCase();
}
export const CATALOGUE = ACTIVE_CATALOGUE.map((row) => ({
  key: reasonKey(row.name),
  name: row.name,
  group: row.group as Group,
}));
const byKey = new Map(CATALOGUE.map((row) => [row.key, row]));
export function classify(reason: string) {
  const key = reasonKey(reason);
  return byKey.get(key) ?? { key, name: reason, group: "Não catalogado" as Group };
}
