import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  LoaderCircle,
  LogOut,
  Activity,
  Radio,
  Truck,
} from "lucide-react";
import { authClient, clearToken } from "../lib/auth";
import { localDate, today } from "../lib/format";
import {
  cycleLabel,
  TimePanel,
  TripInsights,
  TripOperationalFilters,
  WasteVolumeCard,
} from "../components/trip-insights";
import {
  DailyView,
  EquipmentView,
  FrontView,
  LithologyView,
  tripViews,
  type TripView,
} from "../components/trip-views";
import { TripMethod, type TripMethodTopic } from "../components/trip-method";
import {
  filterTrips,
  frontStats,
  latestTrip,
  recentTripPeriod,
  tripDay,
  tripHour,
  tripLithology,
  tripMaterial,
  tripsNewestFirst,
  tripRankings,
  tripHourWindow,
  tripsInWindow,
  tripTimeline,
  uniqueTrips,
  wasteTimeline,
  wasteVolume,
  type TripFilters,
} from "../lib/trip-metrics";
import { tripRefreshDelay, useTripReport } from "../queries/trips";
import {
  TRIP_MAX_DAYS,
  TRIP_MIN_DATE,
  tripPeriodDays,
  validTripPeriod,
} from "../../shared/trip-period";
import "../trips.css";

const PAGE_SIZE = 25;
const fields = [
  "ID GRM",
  "Data de fim",
  "Hora de fim",
  "Turno",
  "Caminhão",
  "Frente · origem executada",
  "Destino executado",
  "Material",
  "Litologia",
  "Ciclo com filas",
];

export default function TripsDashboard() {
  const [now, setNow] = useState(() => Date.now());
  const nowDate = today();
  const [custom, setCustom] = useState<{ from: string; to: string }>();
  const { from, to } = custom ?? recentTripPeriod(nowDate);
  const [filters, setFilters] = useState<TripFilters>({});
  const window = useMemo(
    () =>
      tripHourWindow({ from, to }, nowDate, {
        hourFrom: filters.hourFrom,
        hourTo: filters.hourTo,
      }),
    [from, to, nowDate, filters.hourFrom, filters.hourTo],
  );
  const { through } = window;
  const [selection, setSelection] = useState(() => ({ from, to }));
  const valid = validTripPeriod({ from, to }, nowDate);
  const settled = from === selection.from && through === selection.to;
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!valid) return;
    const timer = setTimeout(() => setSelection({ from, to: through }), 350);
    return () => clearTimeout(timer);
  }, [from, through, valid]);
  const [page, setPage] = useState(0);
  const [view, setView] = useState<TripView>("overview");
  const [equipmentLayout, setEquipmentLayout] = useState<"total" | "front">("total");
  const content = useRef<HTMLDivElement>(null);
  const [signingOut, setSigningOut] = useState(false);
  const qc = useQueryClient();
  const live = through === nowDate;
  const query = useTripReport(selection, valid && settled, live);
  const report = valid && settled ? query.data : undefined;
  const error = valid && settled ? query.error : null;
  const refreshing = valid && (!settled || query.isFetching || (!report && !error));
  const refreshDelay = tripRefreshDelay(error, live);
  const nextSync =
    refreshDelay === false
      ? 0
      : Math.max(
          0,
          Math.ceil(
            ((error ? query.errorUpdatedAt : query.dataUpdatedAt) + refreshDelay - now) / 1000,
          ),
        );
  const baseRows = useMemo(() => tripsNewestFirst(uniqueTrips(report?.rows ?? [])), [report]);
  const clockCoverage = useMemo(() => {
    let invalidDay = 0;
    let invalidHour = 0;
    for (const row of baseRows) {
      const day = tripDay(row.endDate);
      if (!day || day < from || day > through) invalidDay++;
      if (tripHour(row.endHour) < 0) invalidHour++;
    }
    return { invalidDay, invalidHour };
  }, [baseRows, from, through]);
  const windowRows = useMemo(() => tripsInWindow(baseRows, window), [baseRows, window]);
  const rows = useMemo(() => filterTrips(windowRows, filters), [windowRows, filters]);
  const waste = useMemo(
    () =>
      view === "volume" && report
        ? { volume: wasteVolume(rows), timeline: wasteTimeline(rows, from, through) }
        : null,
    [view, report, rows, from, through],
  );
  const lastTrip = latestTrip(rows);
  const hasFilters = Object.values(filters).some(Boolean);
  const options = useMemo(() => tripRankings(windowRows), [windowRows]);
  const rankings = useMemo(
    () => (rows === windowRows ? options : tripRankings(rows)),
    [rows, windowRows, options],
  );
  const timeline = useMemo(() => tripTimeline(rows, from, through), [rows, from, through]);
  const limited = tripPeriodDays({ from, to: through }) > timeline.days.length;
  const stats = useMemo(() => frontStats(rows, timeline.days), [rows, timeline.days]);
  const count = rows.length;
  const pages = Math.max(1, Math.ceil(count / PAGE_SIZE));
  const currentPage = Math.min(page, pages - 1);
  function changePeriod(value?: { from: string; to: string }) {
    setCustom(value);
    setPage(0);
  }
  function setFilter<K extends keyof TripFilters>(field: K, key: TripFilters[K]) {
    setFilters((current) => ({ ...current, [field]: key }));
    setPage(0);
  }
  function openView(target: TripView) {
    if (target === "equipment") setEquipmentLayout("total");
    setView(target);
    requestAnimationFrame(() => content.current?.focus());
  }
  function openMethod(topic: TripMethodTopic) {
    setView("method");
    requestAnimationFrame(() => {
      const details = document.querySelector<HTMLDetailsElement>(`#trip-method-${topic}`);
      if (!details) return;
      details.open = true;
      details.querySelector("summary")?.focus();
    });
  }
  function drill(
    field: "front" | "lithology" | "truck" | "wasteOnly",
    key: string,
    target: TripView,
  ) {
    if (field === "front") setFilter(field, [key]);
    else setFilter(field, key);
    openView(target);
    if (target === "equipment") setEquipmentLayout("front");
  }
  async function logout() {
    setSigningOut(true);
    try {
      await authClient.signOut();
      clearToken();
      qc.clear();
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <div className="dashboard-shell trips-dashboard">
      <aside className="sidebar">
        <img className="vale-logo" src="/images/vale-logo.png" alt="Vale" />
        <span className="brand-caption">
          INTELIGÊNCIA
          <br />
          OPERACIONAL
        </span>
        <div className="sidebar-work">
          <span className="eyebrow">FONTE DE DADOS</span>
          <h3>Barragem Doutor</h3>
          <p>Viagens · API GRM</p>
        </div>
        <nav className="trip-nav" aria-label="Visões de viagens">
          {tripViews.map(([key, label, Icon]) => (
            <button
              key={key}
              type="button"
              aria-pressed={view === key}
              onClick={() => setView(key)}
            >
              <Icon size={16} aria-hidden="true" />
              {label}
            </button>
          ))}
        </nav>
        <button type="button" className="logout" onClick={logout} disabled={signingOut}>
          <LogOut size={16} aria-hidden="true" />
          {signingOut ? "Saindo…" : "Sair do painel"}
        </button>
      </aside>
      <main className="main">
        <header className="trip-hero">
          <div>
            <span className="eyebrow">
              <Activity size={14} aria-hidden="true" /> BARRAGEM DOUTOR
            </span>
            <h1>Relatório de viagens</h1>
          </div>
          {view !== "method" && (
            <div className="trip-latest">
              <span>
                <Truck size={16} aria-hidden="true" /> Última viagem{" "}
                {hasFilters ? "no recorte" : live ? "registrada" : "do período"}
              </span>
              <strong>
                {lastTrip?.transportTag?.trim().toUpperCase() ||
                  (lastTrip ? "Caminhão não informado" : "—")}
              </strong>
              <p>
                {lastTrip
                  ? `${lastTrip.endDate} · ${lastTrip.endHour}`
                  : report
                    ? count > 0
                      ? "Sem encerramento informado"
                      : "Nenhuma viagem no recorte"
                    : refreshing
                      ? "Aguardando dados do GRM"
                      : "Sem dados disponíveis"}
              </p>
              {lastTrip?.executedSource && (
                <p className="trip-latest-front">{lastTrip.executedSource}</p>
              )}
            </div>
          )}
        </header>
        <div className="operations-workspace" hidden={view === "method"}>
          <section className="trip-controls panel" aria-label="Sincronização e período de viagens">
            <div
              className="trip-sync"
              data-tone={error ? "warn" : refreshing ? "wait" : report ? "ok" : "wait"}
            >
              <b>
                {refreshing ? (
                  <LoaderCircle size={15} className="animate-spin" aria-hidden="true" />
                ) : (
                  <Radio size={15} aria-hidden="true" />
                )}
                {error
                  ? refreshDelay === false
                    ? "Sincronização indisponível"
                    : "Aguardando sincronização"
                  : refreshing
                    ? "Sincronizando com o GRM"
                    : report
                      ? live
                        ? "Atualização automática"
                        : "Período histórico"
                      : "API GRM"}
              </b>
              <div>
                {report && <span>Última sincronização: {localDate(report.retrievedAt)}</span>}
                {!refreshing && nextSync > 0 && <span>Próxima em {nextSync}s</span>}
              </div>
            </div>
            <fieldset className="trip-period" aria-label="Período do relatório de viagens">
              <label>
                Data inicial
                <input
                  type="date"
                  aria-label="Data inicial"
                  value={from}
                  min={TRIP_MIN_DATE}
                  max={nowDate}
                  onChange={(event) => changePeriod({ from: event.target.value, to })}
                  aria-describedby="trip-date-note"
                />
              </label>
              <label>
                Data final
                <input
                  type="date"
                  aria-label="Data final"
                  value={to}
                  min={TRIP_MIN_DATE}
                  max={nowDate}
                  onChange={(event) => changePeriod({ from, to: event.target.value })}
                  aria-describedby="trip-date-note"
                />
              </label>
              <button
                type="button"
                className="trip-recent"
                aria-pressed={!custom}
                onClick={() => changePeriod()}
              >
                <CalendarDays size={15} aria-hidden="true" /> Últimos 7 dias
              </button>
            </fieldset>
            <p id="trip-date-note" className={valid ? "trip-date-note" : "trip-date-note invalid"}>
              {valid
                ? `Até ${TRIP_MAX_DAYS} dias · Brasília`
                : `Selecione um período válido de até ${TRIP_MAX_DAYS} dias, entre janeiro de 2025 e hoje.`}
            </p>
          </section>
          {error && (
            <div className="notice error" role="alert">
              <AlertCircle size={18} aria-hidden="true" />
              <p>
                {error.defined ? error.message : "Não foi possível conectar ao GRM."}
                {Boolean(report) && " Exibindo a última base válida."}
                {refreshDelay !== false && " Nova tentativa automática."}
              </p>
            </div>
          )}
          {report && (
            <>
              <div className="trip-meta" aria-live="polite">
                <b>
                  {count.toLocaleString("pt-BR")} de {windowRows.length.toLocaleString("pt-BR")}{" "}
                  viagens únicas
                </b>
                {baseRows.length > windowRows.length && (
                  <span>
                    {(baseRows.length - windowRows.length).toLocaleString("pt-BR")} fora do recorte
                    de data/hora.
                  </span>
                )}
              </div>
              {(clockCoverage.invalidHour > 0 || clockCoverage.invalidDay > 0) && (
                <output className="notice trip-clock-notice">
                  <AlertCircle size={17} aria-hidden="true" />
                  <span>
                    {clockCoverage.invalidHour > 0 && (
                      <span>
                        {clockCoverage.invalidHour.toLocaleString("pt-BR")} viagem(ns) sem hora
                        válida; fora do filtro de horário.{" "}
                      </span>
                    )}
                    {clockCoverage.invalidDay > 0 && (
                      <span>
                        {clockCoverage.invalidDay.toLocaleString("pt-BR")} viagem(ns) sem data
                        válida no recorte.
                      </span>
                    )}
                  </span>
                </output>
              )}
            </>
          )}
          {valid && (
            <TripOperationalFilters
              options={options}
              filters={filters}
              setFilter={setFilter}
              reset={() => {
                setFilters({});
                setPage(0);
              }}
            />
          )}
        </div>
        <div ref={content} tabIndex={-1} className="trip-view-content">
          {view === "method" && (
            <TripMethod duplicates={report ? report.rows.length - baseRows.length : null} />
          )}
          {report && limited && (view === "overview" || view === "daily" || view === "volume") && (
            <p className="period-note">
              Séries diárias: somente os {timeline.days.length} primeiros dias.
            </p>
          )}
          {waste && (
            <>
              <WasteVolumeCard
                volume={waste.volume}
                total={count}
                active={Boolean(filters.wasteOnly)}
                toggle={() => setFilter("wasteOnly", filters.wasteOnly ? "" : "1")}
                open={() => drill("wasteOnly", "1", "records")}
                openMethod={() => openMethod("volume")}
              />
              <div className="trip-time-grid">
                <TimePanel
                  title="Volume por dia"
                  data={waste.timeline.days}
                  missing={waste.timeline.invalidDay}
                  limited={limited}
                  volume
                />
                <TimePanel
                  title="Volume por hora"
                  data={waste.timeline.hours}
                  missing={waste.timeline.invalidHour}
                  hourly
                  volume
                />
              </div>
            </>
          )}
          {report && baseRows.length > 0 && (
            <>
              {view === "overview" && (
                <>
                  <TripInsights
                    total={count}
                    rankings={rankings}
                    timeline={timeline}
                    stats={stats}
                    openFront={(key) => drill("front", key, "fronts")}
                    openLithology={(key) => drill("lithology", key, "lithology")}
                    openTruck={(key) => drill("truck", key, "records")}
                    limited={limited}
                    openSummary={(target) =>
                      target === "cycle" ? openMethod("cycle") : openView(target)
                    }
                  />
                </>
              )}
              {count > 0 && view === "fronts" && (
                <FrontView
                  stats={stats}
                  total={count}
                  openFront={(key) => drill("front", key, "equipment")}
                  openRoute={(front, destination) => {
                    setFilters((current) => ({
                      ...current,
                      front: [front],
                      destination: [destination],
                    }));
                    setPage(0);
                    openView("records");
                  }}
                />
              )}
              {count > 0 && view === "daily" && (
                <DailyView
                  stats={stats}
                  days={timeline.days}
                  missing={timeline.invalidDay}
                  limited={limited}
                />
              )}
              {view === "equipment" && (
                <EquipmentView
                  stats={stats}
                  trucks={rankings.truck}
                  layout={equipmentLayout}
                  setLayout={setEquipmentLayout}
                />
              )}
              {count > 0 && view === "lithology" && (
                <LithologyView
                  buckets={rankings.lithology}
                  total={count}
                  open={(key) => drill("lithology", key, "records")}
                />
              )}
            </>
          )}
          {view !== "method" &&
            (!report ||
              view === "records" ||
              (count === 0 &&
                view !== "volume" &&
                !(view === "equipment" && baseRows.length > 0))) && (
              <section
                className="panel trip-results"
                aria-labelledby="trip-results-heading"
                aria-busy={refreshing}
              >
                <div className="section-title trip-results-heading">
                  <h2 id="trip-results-heading">
                    {view === "records" ? "Registros de viagens" : "Consulta de viagens"}
                  </h2>
                </div>
                {count > 0 && report ? (
                  <>
                    <section
                      className="table-scroll trip-table"
                      aria-label="Tabela de viagens, com rolagem horizontal"
                      // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- Allows keyboard scrolling of the wide table.
                      tabIndex={0}
                    >
                      <table aria-labelledby="trip-results-heading">
                        <thead>
                          <tr>
                            {fields.map((field) => (
                              <th key={field} scope="col">
                                {field}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {rows
                            .slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE)
                            .map((row, index) => (
                              <tr key={`${row.id}:${index}`}>
                                {[
                                  row.id,
                                  row.endDate,
                                  row.endHour,
                                  row.shift,
                                  row.transportTag,
                                  row.executedSource,
                                  row.executedDestiny,
                                  tripMaterial(row) ?? "Não informado",
                                  tripLithology(row),
                                  cycleLabel(row.cycleSeconds),
                                ].map((value, i) => (
                                  <td key={fields[i]}>
                                    {value === null || value === undefined || value === ""
                                      ? "—"
                                      : value}
                                  </td>
                                ))}
                              </tr>
                            ))}
                        </tbody>
                      </table>
                    </section>
                    {pages > 1 && (
                      <div className="pagination">
                        <div aria-live="polite">
                          Página {currentPage + 1} de {pages}
                        </div>
                        <div>
                          <button
                            className="icon-button"
                            type="button"
                            aria-label="Página anterior"
                            onClick={() => setPage(currentPage - 1)}
                            disabled={currentPage === 0}
                          >
                            <ChevronLeft size={18} aria-hidden="true" />
                          </button>
                          <button
                            className="icon-button"
                            type="button"
                            aria-label="Próxima página"
                            onClick={() => setPage(currentPage + 1)}
                            disabled={currentPage + 1 === pages}
                          >
                            <ChevronRight size={18} aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="trip-empty" aria-live="polite">
                    <span className="trip-empty-icon">
                      {refreshing ? (
                        <LoaderCircle className="animate-spin" size={22} aria-hidden="true" />
                      ) : (
                        <Truck size={22} aria-hidden="true" />
                      )}
                    </span>
                    <b>
                      {refreshing
                        ? "Buscando registros no GRM"
                        : error
                          ? "Relatório indisponível"
                          : report
                            ? baseRows.length
                              ? windowRows.length
                                ? "Nenhuma viagem com estes filtros"
                                : "Nenhuma viagem na janela selecionada"
                              : "Nenhum registro no período"
                            : "Período ainda não disponível"}
                    </b>
                    {!refreshing && !error && (
                      <p>
                        {report
                          ? baseRows.length
                            ? clockCoverage.invalidHour > 0 &&
                              (window.start >= 0 || window.end >= 0)
                              ? "Limpe o filtro de horário para incluir registros sem hora válida."
                              : "Ajuste ou limpe os filtros."
                            : "Selecione outras datas."
                          : "Selecione um período válido."}
                      </p>
                    )}
                  </div>
                )}
              </section>
            )}
        </div>
      </main>
    </div>
  );
}
