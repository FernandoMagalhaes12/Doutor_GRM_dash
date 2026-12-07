import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { Search, ChevronLeft, ChevronRight } from "lucide-react";
import type { AnalysisData } from "../../api/services/analysis";
import { number, hms, dateLabel, localDate } from "../lib/format";
import { groupColors } from "./analysis-charts";
type Aggregate = AnalysisData["categories"];
export function DailyTables({
  data,
  aggregate,
  today,
}: {
  data: AnalysisData;
  aggregate: Aggregate;
  today: string;
}) {
  return (
    <>
      <section className="panel table-panel" id="daily">
        <h2>Apontamentos por dia</h2>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th rowSpan={2}>Data</th>
                {aggregate.buckets.map((b) => (
                  <th key={b.key} colSpan={2} style={{ color: groupColors[b.group] }}>
                    {b.name}
                  </th>
                ))}
                <th colSpan={2}>Total selecionado</th>
              </tr>
              <tr>
                {[...aggregate.buckets, { key: "total" }].map((b) => (
                  <Columns key={b.key} />
                ))}
              </tr>
            </thead>
            <tbody>
              {aggregate.days.map((d) => (
                <tr key={d.date} className={d.date === today ? "partial" : ""}>
                  <td>
                    {dateLabel(d.date)}
                    {d.date === today && <small> parcial</small>}
                  </td>
                  {d.seconds.map((s, i) => (
                    <Cells key={i} seconds={s} starts={d.starts[i]} />
                  ))}
                  <Cells seconds={d.totalSeconds} starts={d.totalStarts} />
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td>Total do recorte</td>
                {aggregate.buckets.map((b) => (
                  <Cells key={b.key} seconds={b.seconds} starts={b.starts} />
                ))}
                <Cells seconds={data.totalSeconds} starts={data.totalStarts} />
              </tr>
            </tfoot>
          </table>
        </div>
      </section>
      <section className="panel table-panel calendar-panel">
        <h2>Tempo de calendário por dia</h2>
        <div className="calendar-totals">
          <span>
            União selecionada <b>{hms(data.totalCalendar)}</b>
          </span>
          <span>
            Soma dos equipamentos <b>{hms(data.totalSeconds)} h-eq</b>
          </span>
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Data</th>
                {aggregate.buckets.map((b) => (
                  <th key={b.key}>{b.name} (HH:mm:ss)</th>
                ))}
                <th>União selecionada (HH:mm:ss)</th>
              </tr>
            </thead>
            <tbody>
              {aggregate.days.map((d) => (
                <tr key={d.date}>
                  <td>
                    {dateLabel(d.date)}
                    {d.date === today && <small> parcial</small>}
                  </td>
                  {d.calendar.map((s, i) => (
                    <td key={i}>{hms(s)}</td>
                  ))}
                  <td>{hms(d.totalCalendar)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td>Total</td>
                {aggregate.buckets.map((b) => (
                  <td key={b.key}>{hms(b.calendar)}</td>
                ))}
                <td>{hms(data.totalCalendar)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>
    </>
  );
}
export function SituationSummary({ data }: { data: AnalysisData }) {
  const [page, setPage] = useState(0);
  const rows = [...data.situations.buckets].sort(
    (a, b) => b.seconds - a.seconds || a.name.localeCompare(b.name),
  );
  const signature = rows.map((b) => b.key).join("|");
  useEffect(() => setPage(0), [signature]);
  const pages = Math.max(1, Math.ceil(rows.length / 12)),
    p = Math.min(page, pages - 1);
  return (
    <section className="panel table-panel">
      <h2>Resumo por situação</h2>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              {[
                "Situação",
                "Categoria do catálogo",
                "Horas-equipamento (HH:mm:ss)",
                "Apontamentos",
                "Média original GRM / apontamento",
                "Calendário (HH:mm:ss)",
                "Participação",
              ].map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(p * 12, p * 12 + 12).map((b) => (
              <tr key={b.key}>
                <td>
                  <b style={{ color: groupColors[b.group] }}>{b.name}</b>
                </td>
                <td>{b.group}</td>
                <td>{hms(b.seconds)}</td>
                <td>{b.starts}</td>
                <td>{b.starts ? hms(b.fullSeconds / b.starts) : "—"}</td>
                <td>{hms(b.calendar)}</td>
                <td>{number(data.totalSeconds ? (b.seconds / data.totalSeconds) * 100 : 0, 1)}%</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td>Total selecionado</td>
              <td>Não somar uniões</td>
              <td>{hms(data.totalSeconds)}</td>
              <td>{data.totalStarts}</td>
              <td>{data.totalStarts ? hms(data.averageSeconds) : "—"}</td>
              <td>{hms(data.totalCalendar)}</td>
              <td>{data.totalSeconds ? "100,0%" : "—"}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <Pagination count={rows.length} page={p} pages={pages} setPage={setPage} size={12} />
    </section>
  );
}
export function LogTable({ data }: { data: AnalysisData }) {
  const [search, setSearch] = useState(""),
    [page, setPage] = useState(0);
  const deferredSearch = useDeferredValue(search).toLowerCase();
  const searchIndex = useMemo(
    () =>
      data.records.map((r) =>
        `${r.id} ${r.tag} ${r.reason} ${r.name} ${r.group} ${r.status} ${r.shift} ${r.location}`.toLowerCase(),
      ),
    [data.records],
  );
  const rows = useMemo(
    () =>
      deferredSearch
        ? data.records.filter((_, i) => searchIndex[i].includes(deferredSearch))
        : data.records,
    [data.records, searchIndex, deferredSearch],
  );
  useEffect(() => setPage(0), [deferredSearch, data.begin, data.finish, data.records.length]);
  const pages = Math.max(1, Math.ceil(rows.length / 25)),
    p = Math.min(page, pages - 1);
  return (
    <section className="panel table-panel" id="logs">
      <div className="section-row">
        <div>
          <h2>Registros de apontamentos</h2>
        </div>
        <label className="search">
          <Search size={16} />
          <input
            aria-label="Buscar apontamentos nesta tabela"
            placeholder="Buscar nesta tabela"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
      </div>
      <div className="table-scroll" aria-busy={search.toLowerCase() !== deferredSearch}>
        <table className="logs-table">
          <thead>
            <tr>
              {[
                "ID GRM",
                "Equipamento",
                "Estado / apontamento",
                "Categoria do catálogo",
                "Início GRM (Brasília) → fim",
                "Duração original GRM",
                "Original no filtro",
                "Desconsiderado",
                "Ajustado no filtro",
                "Tempo da análise (HH:mm:ss)",
                "Critério do ajuste",
                "Turno / local",
              ].map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(p * 25, p * 25 + 25).map((r) => (
              <tr key={r.key}>
                <td>{r.id}</td>
                <td>
                  <b>{r.tag}</b>
                </td>
                <td>
                  <strong style={{ color: groupColors[r.group] }}>{r.reason}</strong>
                  <small>{r.status}</small>
                </td>
                <td>{r.group}</td>
                <td>
                  {localDate(r.start)}
                  <small>
                    → {r.end === null ? "Aberto" : localDate(r.end)}
                    {!r.startedInPeriod ? " · início fora do recorte" : ""}
                  </small>
                </td>
                <td>{hms(r.seconds)}</td>
                <td>{hms(r.clippedSeconds)}</td>
                <td>{hms(r.excludedSeconds)}</td>
                <td>{hms(r.adjustedClippedSeconds)}</td>
                <td>{hms(r.analysisSeconds)}</td>
                <td>
                  {r.adjustmentState ?? "Não se aplica"}
                  <small>
                    {(r.provisionalExcludedSeconds ?? 0) > 0
                      ? `${hms(r.provisionalExcludedSeconds ?? 0)} de desconto provisório`
                      : ""}
                    {(r.pendingSeconds ?? 0) > 0
                      ? ` · ${hms(r.pendingSeconds ?? 0)} preservados por pendência`
                      : ""}
                  </small>
                </td>
                <td>
                  {r.shift}
                  <small>{r.location}</small>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p className="no-results">Nenhum apontamento encontrado nesta busca.</p>}
      </div>
      <Pagination count={rows.length} page={p} pages={pages} setPage={setPage} size={25} />
    </section>
  );
}
function Columns() {
  return (
    <>
      <th>h-eq (HH:mm:ss)</th>
      <th>Apontamentos</th>
    </>
  );
}
function Cells({ seconds, starts }: { seconds: number; starts: number }) {
  return (
    <>
      <td>{hms(seconds)}</td>
      <td className="count-cell">{number(starts, 0)}</td>
    </>
  );
}
function Pagination({
  count,
  page,
  pages,
  setPage,
  size,
}: {
  count: number;
  page: number;
  pages: number;
  setPage: (n: number) => void;
  size: number;
}) {
  return (
    <div className="pagination">
      <small>
        {number(count, 0)} resultados · {size} por página
      </small>
      <div>
        <button
          className="icon-button"
          aria-label="Página anterior"
          disabled={!page}
          onClick={() => setPage(page - 1)}
        >
          <ChevronLeft size={16} />
        </button>
        <span>
          {page + 1} / {pages}
        </span>
        <button
          className="icon-button"
          aria-label="Próxima página"
          disabled={page >= pages - 1}
          onClick={() => setPage(page + 1)}
        >
          <ChevronRight size={16} />
        </button>
      </div>
    </div>
  );
}
