import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  LayoutDashboard,
  Activity,
  BarChart3,
  Truck,
  List,
  ShieldCheck,
  LogOut,
  RefreshCw,
  Download,
  Clock3,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  ArrowRight,
} from "lucide-react";
import { authClient, clearToken } from "../lib/auth";
import { useAnalysis } from "../queries/dashboard";
import { number, hms, localDate, today, dateLabel, safeCsv } from "../lib/format";
import {
  Trend,
  SeriesLegend,
  CategoryPanel,
  ParetoPanel,
  seriesColor,
  groupColors,
} from "../components/analysis-charts";
import { SituationPicker } from "../components/situation-picker";
import { DailyTables, SituationSummary, LogTable } from "../components/analysis-tables";
import { AnalysisMethod } from "../components/analysis-method";
import { ShiftAdjustmentPanel } from "../components/shift-adjustment-panel";
import type { Metric } from "../components/charts";
import { DistributionDrilldown } from "../components/distribution-drilldown";
import { distributionGroups, type DistributionGroup } from "../lib/distribution";
import { AWAITING_MAINTENANCE } from "../../api/services/analysis-catalogue";
const groups: DistributionGroup[] = [
  "Operação",
  "Parada Operacional",
  "Manutenção",
  "Manutenção corretiva",
  "Manutenção preventiva",
  AWAITING_MAINTENANCE,
  "Não catalogado",
];
const nav = [
  ["overview", "Visão geral", LayoutDashboard],
  ["situations", "Por situação", Activity],
  ["daily", "Dados diários", BarChart3],
  ["equipment", "Equipamentos", Truck],
  ["logs", "Apontamentos", List],
  ["method", "Metodologia", ShieldCheck],
] as const;
export default function AnalysisDashboard() {
  const date = today();
  const [from, setFrom] = useState(date.slice(0, 7) + "-01"),
    [to, setTo] = useState(date),
    [reasons, setReasons] = useState<string[]>([]),
    [group, setGroup] = useState<DistributionGroup>("");
  const [tag, setTag] = useState(""),
    [mode, setMode] = useState<"original" | "adjusted">("adjusted"),
    [shift, setShift] = useState(""),
    [status, setStatus] = useState(""),
    [active, setActive] = useState(() => window.location.hash.slice(1) || "overview"),
    [metric, setMetric] = useState<Metric>("seconds"),
    [now, setNow] = useState(Date.now()),
    [signingOut, setSigningOut] = useState(false),
    [cardPage, setCardPage] = useState(0);
  const qc = useQueryClient(),
    query = useAnalysis({
      from,
      to,
      reasons,
      groups: distributionGroups(group),
      tag,
      shift,
      status,
      mode,
    });
  const payload = query.data,
    sync = payload?.sync;
  const hasData = !!sync?.hasData && !query.isPlaceholderData;
  const data = hasData ? payload?.data : undefined;
  const { connection } = query;
  const refreshing = connection.phase === "validating" || connection.phase === "loading";
  const connected = connection.phase === "connected" && hasData && !query.error;
  const refreshIn = Math.max(0, Math.ceil((connection.nextAt - now) / 1000));
  const progress = connection.progress;
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => setCardPage(0), [from, to, reasons, group, tag, shift, status]);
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
  function reset() {
    setFrom(date.slice(0, 7) + "-01");
    setTo(date);
    setReasons([]);
    setGroup("");
    setTag("");
    setShift("");
    setStatus("");
  }
  function selectDistributionGroup(next: DistributionGroup) {
    setGroup(next);
    setReasons([]);
  }
  function selectDistributionReason(key: string) {
    if (!group) setGroup(data?.catalogue.find((b) => b.key === key)?.group ?? "");
    setReasons([key]);
  }
  function exportCsv() {
    if (!data || !hasData) return;
    const headers = [
      "ID GRM",
      "Equipamento",
      "Estado operacional API",
      "Apontamento API",
      "Situação catálogo",
      "Categoria catálogo",
      "Turno",
      "Local",
      "Início GRM (Brasília)",
      "Fim GRM (Brasília)",
      "Duração exata HH:mm:ss",
      "Segundos exatos",
      "Tempo no filtro HH:mm:ss",
      "Segundos no filtro",
      "h-equipamento no filtro",
      "Início no período",
      "startDate bruto API (ms)",
      "endDate bruto API (ms)",
      "Início instante UTC",
      "Fim instante UTC",
      "Segundos ajustados no filtro",
      "Segundos desconsiderados no filtro",
      "Tempo ajustado no filtro HH:mm:ss",
      "Segundos da análise selecionada",
      "Modo da análise",
      "Classificação do ajuste",
      "Segundos de desconto provisório",
      "Segundos preservados por pendência",
      "Versões de jornada aplicadas",
      "Revisão dos parâmetros",
      "Versão do motor de ajuste",
      "Intervalos mantidos UTC (troca de turno)",
    ];
    const rows = data.records.map((r) => [
      r.id,
      r.tag,
      r.status,
      r.reason,
      r.name,
      r.group,
      r.shift,
      r.location,
      localDate(r.start),
      r.end === null ? "" : localDate(r.end),
      hms(r.seconds),
      r.seconds,
      hms(r.clippedSeconds),
      r.clippedSeconds,
      r.clippedSeconds / 3600,
      r.startedInPeriod ? "Sim" : "Não",
      r.sourceStartDate ?? "",
      r.sourceEndDate ?? "",
      new Date(r.start).toISOString(),
      r.end === null ? "" : new Date(r.end).toISOString(),
      r.adjustedClippedSeconds,
      r.excludedSeconds,
      hms(r.adjustedClippedSeconds),
      r.analysisSeconds,
      data.shiftAudit.mode === "adjusted" ? "Ajustado" : "Original GRM",
      r.adjustmentState ?? "Não se aplica",
      r.provisionalExcludedSeconds ?? 0,
      r.pendingSeconds ?? 0,
      (r.policyIds ?? []).join(" | "),
      data.shiftAudit.revision,
      data.shiftAudit.version ?? "",
      (r.retainedIntervals ?? [])
        .map(([a, b]) => `${new Date(a).toISOString()} → ${new Date(b).toISOString()}`)
        .join(" | "),
    ]);
    const blob = new Blob(
      ["﻿" + [headers, ...rows].map((r) => r.map(safeCsv).join(";")).join("\r\n")],
      { type: "text/csv;charset=utf-8" },
    );
    const url = URL.createObjectURL(blob),
      a = document.createElement("a");
    a.href = url;
    a.download = `doutor-apontamentos-grm-${from}-${to}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }
  useEffect(() => {
    function syncSection() {
      setActive(window.location.hash.slice(1) || "overview");
    }
    window.addEventListener("hashchange", syncSection);
    return () => window.removeEventListener("hashchange", syncSection);
  }, []);
  useEffect(() => {
    if (active === "overview" && !window.location.hash) return;
    const target = document.getElementById(active);
    if (!target) return;
    target.scrollIntoView({ block: "start" });
    if (active === "method") target.focus({ preventScroll: true });
  }, [active]);
  const options = (data?.catalogue ?? [])
    .filter((o) => !group || distributionGroups(group).includes(o.group))
    .sort((a, b) => a.name.localeCompare(b.name));
  const buckets = [...(data?.situations.buckets ?? [])].sort(
    (a, b) => b.seconds - a.seconds || a.name.localeCompare(b.name),
  );
  const pages = Math.max(1, Math.ceil(buckets.length / 6)),
    safePage = Math.min(cardPage, pages - 1);
  const peak = data?.categories.days.reduce(
    (best, d) => (d.totalSeconds > best.totalSeconds ? d : best),
    data.categories.days[0],
  );
  const selection =
    reasons.length === 1
      ? (data?.catalogue.find((r) => r.key === reasons[0])?.name ?? reasons[0])
      : reasons.length
        ? `${reasons.length} apontamentos selecionados`
        : group || "Todos os apontamentos";
  return (
    <div className="dashboard-shell analysis-dashboard">
      <aside className="sidebar">
        <img className="vale-logo" src="/images/vale-logo.png" alt="Vale" />
        <span className="brand-caption">
          INTELIGÊNCIA
          <br />
          OPERACIONAL
        </span>
        <div className="sidebar-work">
          <span className="eyebrow">OBRA</span>
          <h3>Barragem Doutor</h3>
          <p>Apontamentos · API GRM</p>
        </div>
        <nav>
          {nav.map(([id, label, Icon]) => (
            <a
              key={id}
              href={"#" + id}
              className={active === id ? "selected" : ""}
              aria-current={active === id ? "location" : undefined}
              onClick={() => setActive(id)}
            >
              <Icon size={18} />
              <span>{label}</span>
            </a>
          ))}
        </nav>
        <button className="logout" onClick={logout} disabled={signingOut}>
          <LogOut size={16} />
          {signingOut ? "Saindo…" : "Sair do painel"}
        </button>
      </aside>
      <main className="main">
        <header id={active === "method" ? undefined : "overview"}>
          <div>
            <span className="eyebrow">BARRAGEM DOUTOR</span>
            <h1>Controle de apontamentos</h1>
          </div>
          {active !== "method" && (
            <div className="header-actions">
              <button
                className="primary"
                onClick={exportCsv}
                disabled={!hasData || query.isFetching}
              >
                <Download size={16} />
                Exportar CSV
              </button>
            </div>
          )}
        </header>
        <div className="operations-workspace" hidden={active === "method"}>
          <div className="filters analysis-filters">
            <label>
              De
              <input
                aria-label="Data inicial"
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                max={to}
                min="2025-01-01"
              />
            </label>
            <label>
              Até
              <input
                aria-label="Data final"
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                min={from}
                max={date}
              />
            </label>
            <SituationPicker options={options} value={reasons} onChange={setReasons} />
            <label>
              Categoria
              <select
                aria-label="Categoria"
                value={group}
                onChange={(e) => {
                  setGroup(e.target.value as DistributionGroup);
                  setReasons([]);
                }}
              >
                <option value="">Todas as categorias</option>
                {groups.map((g) => (
                  <option key={g}>{g}</option>
                ))}
              </select>
            </label>
            <label>
              Equipamento
              <select aria-label="Equipamento" value={tag} onChange={(e) => setTag(e.target.value)}>
                <option value="">Todos os equipamentos</option>
                {data?.tags.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <label>
              Turno
              <select aria-label="Turno" value={shift} onChange={(e) => setShift(e.target.value)}>
                <option value="">Todos os turnos</option>
                {data?.shifts.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <label>
              Estado operacional API
              <select
                aria-label="Estado operacional API"
                value={status}
                onChange={(e) => setStatus(e.target.value)}
              >
                <option value="">Todos os estados</option>
                {data?.statuses.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <button
              className="icon-button"
              aria-label="Restaurar filtros"
              title="Restaurar filtros"
              onClick={reset}
            >
              <RefreshCw size={16} />
            </button>
          </div>
          <div className="selection-strip">
            <span>ANÁLISE ATIVA</span>
            <b>{selection}</b>
            {group && reasons.length > 0 && <small>{group}</small>}
            <small>
              {tag || "Todos os equipamentos"}
              {shift ? ` · ${shift}` : ""}
              {status ? ` · ${status}` : ""}
            </small>
          </div>
          <div
            className="sync-strip"
            data-fetching={query.isFetching || undefined}
            data-updating={refreshing || undefined}
          >
            <span className={connected ? "sync-ok" : "sync-warn"}>
              <i />
              {connection.phase === "validating"
                ? "Validando com o GRM…"
                : connection.phase === "loading"
                  ? "Carregando base validada…"
                  : connected
                    ? "API conectada"
                    : query.error
                      ? "Falha na consulta · nova tentativa automática"
                      : connection.error
                        ? "Falha na sincronização · nova tentativa automática"
                        : "Aguardando próxima tentativa GRM"}
            </span>
            <button onClick={query.refreshSelection} disabled={refreshing || refreshIn > 0}>
              <RefreshCw size={13} />
              {refreshing
                ? "Consultando…"
                : refreshIn > 0
                  ? `Próxima consulta em ${refreshIn}s`
                  : "Atualizar"}
            </button>
          </div>
          {!connected && hasData && (
            <div className="period-note">
              <span>Exibindo a última base válida.</span>
            </div>
          )}
          {query.isLoading && (
            <div className="notice loading">
              <RefreshCw size={18} className="spin" />
              Carregando a base da seleção…
            </div>
          )}
          {progress?.loadingPeriod && !connection.error && (
            <output className="notice loading">
              <Clock3 size={18} />
              <span>
                Carregando período: {progress.loadedParts}/{progress.totalParts} partes. Mantenha o
                painel aberto.
              </span>
            </output>
          )}
          {query.isPlaceholderData && (
            <div className="notice loading">
              <RefreshCw size={18} className="spin" />
              Recalculando a seleção…
            </div>
          )}
          {query.error && (
            <div className="notice error" role="alert">
              <AlertCircle size={18} />
              <span>
                Não foi possível carregar o recorte. Verifique a conexão, o acesso e os filtros.{" "}
                {hasData && "Os indicadores usam a última base válida desta seleção. "}
                {query.error.message}
              </span>
            </div>
          )}
          {connection.error && (
            <div className="notice error" role="alert">
              <AlertCircle size={18} />
              <span>
                {connection.error}
                {hasData
                  ? " Os indicadores usam a última base válida."
                  : " Sem dados reais disponíveis; indicadores não publicados."}
              </span>
            </div>
          )}
          {payload && (to === date || sync?.lastSuccess) && (
            <div className="period-note">
              {to === date && <span className="period-partial">Hoje parcial</span>}
              {sync?.lastSuccess && <span>Última validação: {localDate(sync.lastSuccess)}</span>}
            </div>
          )}
          <ShiftAdjustmentPanel data={data} mode={mode} onMode={setMode} ready={hasData} />
          <div className="kpi-grid">
            {[
              {
                label: "Horas-equipamento",
                value: data ? hms(data.totalSeconds) : "—",
              },
              {
                label: "Tempo de calendário",
                value: data ? hms(data.totalCalendar) : "—",
              },
              {
                label: "Apontamentos GRM no período",
                value: data ? number(data.totalStarts, 0) : "—",
              },
              {
                label: "Média original GRM / apontamento",
                value: data?.totalStarts ? hms(data.averageSeconds) : "—",
              },
            ].map((k, i) => (
              <article className={"kpi " + (!i ? "tinted" : "")} key={k.label}>
                <div className="kpi-label">
                  <span>{k.label}</span>
                  <Clock3 size={19} color={seriesColor("", i)} />
                </div>
                <div className="kpi-value" data-testid={"kpi-" + i}>
                  {hasData ? k.value : "—"}
                </div>
              </article>
            ))}
          </div>
          {!hasData && !query.isLoading && (
            <div className="empty-state">
              <ShieldCheck size={30} />
              <h2>Nenhum indicador publicado ainda.</h2>
              <p>
                Aguardando resposta válida da API para este período. O catálogo não será usado como
                dados operacionais.
              </p>
            </div>
          )}
          {hasData && data && (
            <>
              <div className="overview-grid">
                <section className="panel dark-panel">
                  <div className="panel-heading">
                    <div>
                      <h2>Evolução diária</h2>
                    </div>
                    <Tabs metric={metric} setMetric={setMetric} />
                  </div>
                  <Trend aggregate={data.primary} metric={metric} dark />
                  <SeriesLegend aggregate={data.primary} />
                  {metric === "calendar" && (
                    <small className="chart-footer">União por série · não somar</small>
                  )}
                </section>
                <DistributionDrilldown
                  data={data}
                  group={group}
                  reasons={reasons}
                  disabled={query.isFetching || query.isPlaceholderData}
                  onGroup={selectDistributionGroup}
                  onReason={selectDistributionReason}
                  onBack={() => setReasons([])}
                />
              </div>
              <div className="insights">
                <article>
                  <span className="eyebrow">PICO DIÁRIO · HORAS-EQUIPAMENTO</span>
                  <strong>
                    {peak?.totalSeconds
                      ? `${dateLabel(peak.date).slice(0, 5)} · ${hms(peak.totalSeconds)}`
                      : "Sem pico no recorte"}
                  </strong>
                  <small>{hms(peak?.totalCalendar ?? 0)} de calendário</small>
                </article>
                <article>
                  <span className="eyebrow">REGISTROS NO RECORTE</span>
                  <strong>{data.records.length} registros fechados no filtro</strong>
                  <small>
                    {data.open} abertos · {data.unknownRecords} não catalogados
                  </small>
                </article>
                <article>
                  <span className="eyebrow">DIAS SEM APONTAMENTOS FECHADOS</span>
                  <strong>
                    {data.zeroDays} de {data.categories.days.length} dias
                  </strong>
                </article>
              </div>
              <div className="managerial-grid">
                <CategoryPanel data={data} />
                <ParetoPanel data={data} />
              </div>
              <section id="situations">
                <div className="section-row">
                  <div>
                    <h2>Apontamentos por situação</h2>
                  </div>
                  <Tabs metric={metric} setMetric={setMetric} />
                </div>
                <div className="situation-grid">
                  {buckets.slice(safePage * 6, safePage * 6 + 6).map((b) => {
                    const i = data.situations.buckets.findIndex((x) => x.key === b.key);
                    const day = data.situations.days.reduce(
                      (best, d) => (d.seconds[i] > best.seconds[i] ? d : best),
                      data.situations.days[0],
                    );
                    return (
                      <article className="panel situation" key={b.key}>
                        <span className="eyebrow" style={{ color: groupColors[b.group] }}>
                          {b.group}
                        </span>
                        <h3>{b.name}</h3>
                        <Trend aggregate={data.situations} metric={metric} only={i} />
                        <div className="situation-stats">
                          <div>
                            <small>Média original GRM / apontamento</small>
                            <b>{b.starts ? hms(b.fullSeconds / b.starts) : "—"}</b>
                          </div>
                          <div>
                            <small>Pico h-equipamento</small>
                            <b>
                              {day?.seconds[i]
                                ? `${dateLabel(day.date).slice(0, 5)} · ${hms(day.seconds[i])}`
                                : "Sem registros"}
                            </b>
                          </div>
                        </div>
                        <button
                          type="button"
                          className="situation-focus"
                          aria-label={`Analisar somente este apontamento: ${b.name}`}
                          aria-pressed={reasons.length === 1 && reasons[0] === b.key}
                          onClick={() => {
                            setReasons([b.key]);
                            document
                              .getElementById("overview")
                              ?.scrollIntoView({ behavior: "smooth" });
                          }}
                        >
                          Analisar somente este apontamento{" "}
                          <ArrowRight size={13} aria-hidden="true" />
                        </button>
                      </article>
                    );
                  })}
                </div>
                <div className="pagination">
                  <small>{buckets.length} situações</small>
                  <div>
                    <button
                      className="icon-button"
                      aria-label="Situações anteriores"
                      disabled={!safePage}
                      onClick={() => setCardPage(safePage - 1)}
                    >
                      <ChevronLeft size={16} />
                    </button>
                    <span>
                      {safePage + 1} / {pages}
                    </span>
                    <button
                      className="icon-button"
                      aria-label="Próximas situações"
                      disabled={safePage >= pages - 1}
                      onClick={() => setCardPage(safePage + 1)}
                    >
                      <ChevronRight size={16} />
                    </button>
                  </div>
                </div>
              </section>
              <SituationSummary data={data} />
              <DailyTables data={data} aggregate={data.primary} today={date} />
              <section id="equipment">
                <h2>Ranking por horas-equipamento</h2>
                <div className="panel ranking">
                  {data.equipment.length ? (
                    data.equipment.slice(0, 8).map((e, i) => (
                      <button
                        key={e.tag}
                        type="button"
                        aria-pressed={tag === e.tag}
                        onClick={() => {
                          setTag(e.tag);
                          document
                            .getElementById("overview")
                            ?.scrollIntoView({ behavior: "smooth" });
                        }}
                      >
                        <span className="rank-number">{String(i + 1).padStart(2, "0")}</span>
                        <div>
                          <b>{e.tag}</b>
                          <div className="rank-track">
                            <i
                              style={{
                                width: `${(100 * e.seconds) / (data.equipment[0].seconds || 1)}%`,
                              }}
                            />
                          </div>
                        </div>
                        <span>
                          <b>{hms(e.seconds)}</b>
                          <small>{e.starts} apontamentos</small>
                        </span>
                      </button>
                    ))
                  ) : (
                    <p>Sem equipamentos no recorte.</p>
                  )}
                </div>
              </section>
              <LogTable data={data} />
            </>
          )}
        </div>
        {active === "method" && <AnalysisMethod payload={payload} />}
      </main>
    </div>
  );
}
function Tabs({ metric, setMetric }: { metric: Metric; setMetric: (v: Metric) => void }) {
  return (
    <div className="tabs">
      {(["seconds", "calendar", "starts"] as Metric[]).map((v, i) => (
        <button key={v} className={metric === v ? "active" : ""} onClick={() => setMetric(v)}>
          {["h-eq", "Calendário", "Apontamentos"][i]}
        </button>
      ))}
    </div>
  );
}
