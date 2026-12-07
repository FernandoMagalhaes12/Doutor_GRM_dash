export const colors = ["#007E7A", "#0ABB98", "#3CB5E5"];
export const labels = ["Carregamento", "Basculamento", "AG pare/siga"];
export const reasonNames = ["FILA NO CARREGAMENTO", "FILA NO BASCULAMENTO", "AG PARE/SIGA"];
export function number(n: number, digits = 2) {
  return n.toLocaleString("pt-BR", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}
export function hms(seconds: number) {
  const s = Math.round(seconds);
  return `${String(Math.floor(s / 3600)).padStart(2, "0")}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}
export function dateLabel(date: string) {
  return date.split("-").reverse().join("/");
}
// Reuse Intl: creating two formatters per exported record freezes monthly CSVs.
const localDateFormat = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  dateStyle: "short",
  timeStyle: "medium",
});
export function localDate(ms: number) {
  return localDateFormat.format(ms);
}
export function today() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}
export function safeCsv(value: unknown) {
  let s = String(value ?? "");
  if (/^\s*[=+@\-\t\r]/.test(s)) s = "'" + s;
  return '"' + s.replaceAll('"', '""') + '"';
}
