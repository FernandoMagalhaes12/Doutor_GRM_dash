import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  BarChart3,
  LayoutDashboard,
  List,
  Truck,
  ShieldCheck,
  LogOut,
  RefreshCw,
  Download,
  Clock3,
  AlertCircle,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Search,
  TrafficCone,
  ChevronDown,
} from "lucide-react";
import { authClient, clearToken } from "../lib/auth";
import { useDashboard } from "../queries/dashboard";
import {
  colors,
  labels,
  number,
  hms,
  dateLabel,
  localDate,
  today,
  safeCsv,
  reasonNames,
} from "../lib/format";
import { DailyChart, Distribution, type Metric } from "../components/charts";
import { CategoryPanel, ParetoPanel } from "../components/analysis-charts";
const nav = [
  ["overview", "Visão geral", LayoutDashboard],
  ["situations", "Por situação", Activity],
  ["daily", "Dados diários", BarChart3],
  ["equipment", "Equipamentos", Truck],
  ["logs", "Apontamentos", List],
  ["method", "Metodologia", ShieldCheck],
] as const;
function Tabs({ value, onChange }: { value: Metric; onChange: (v: Metric) => void }) {
  return (
    <div className="tabs">
      {(["seconds", "calendar", "starts"] as Metric[]).map((v, i) => (
        <button key={v} className={v === value ? "active" : ""} onClick={() => onChange(v)}>
          {["h-eq", "Calendário", "Apontamentos"][i]}
        </button>
      ))}
    </div>
  );
}
function SectionTitle({ eyebrow, title, sub }: { eyebrow: string; title: string; sub?: string }) {
  return (
    <div className="section-title">
      <span className="eyebrow">{eyebrow}</span>
      <h2>{title}</h2>
      {sub && <p>{sub}</p>}
    </div>
  );
}
export default function Dashboard() {
  const date = today();
  const [from, setFrom] = useState(date.slice(0, 7) + "-01"),
    [to, setTo] = useState(date),
    [reason, setReason] = useState(""),
    [tag, setTag] = useState(""),
    [shift, setShift] = useState("");
  const [metric, setMetric] = useState<Metric>("seconds"),
    [active, setActive] = useState("overview"),
    [search, setSearch] = useState(""),
    [page, setPage] = useState(0),
    [now, setNow] = useState(Date.now()),
    [signingOut, setSigningOut] = useState(false);
  const qc = useQueryClient();
  const query = useDashboard({ from, to, reason, tag, shift });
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
  useEffect(() => setPage(0), [search, from, to, reason, tag, shift]);
  const rows = (data?.records ?? []).filter((r) =>
    (r.id + " " + r.tag + " " + r.reason + " " + r.status + " " + r.location)
      .toLowerCase()
      .includes(search.toLowerCase()),
  );
  const pages = Math.max(1, Math.ceil(rows.length / 25));
  const safePage = Math.min(page, pages - 1);
  const peak = data?.days.reduce(
    (best, d) => (d.totalSeconds > best.totalSeconds ? d : best),
    data.days[0],
  );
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
    setReason("");
    setTag("");
    setShift("");
  }
  function exportCsv() {
    if (!hasData || !data) return;
    const headers = [
      "ID GRM",
      "Equipamento",
      "Estado operacional",
      "Razão",
      "Turno",
      "Local",
      "Início GRM (Brasília)",
      "Fim GRM (Brasília)",
      "Duração exata",
      "Duração no filtro",
      "Segundos no filtro",
      "Início no período",
      "startDate bruto API (ms)",
      "endDate bruto API (ms)",
      "Início instante UTC",
      "Fim instante UTC",
    ];
    const lines = data.records.map((r) => [
      r.id,
      r.tag,
      r.status,
      r.reason,
      r.shift,
      r.location,
      localDate(r.start),
      r.end ? localDate(r.end) : "",
      hms(r.seconds),
      hms(r.clippedSeconds),
      r.clippedSeconds,
      r.startedInPeriod ? "Sim" : "Não",
      r.sourceStartDate ?? "",
      r.sourceEndDate ?? "",
      new Date(r.start).toISOString(),
      r.end === null ? "" : new Date(r.end).toISOString(),
    ]);
    const blob = new Blob(
      ["﻿" + [headers, ...lines].map((row) => row.map(safeCsv).join(";")).join("\r\n")],
      { type: "text/csv;charset=utf-8" },
    );
    const url = URL.createObjectURL(blob),
      a = document.createElement("a");
    a.href = url;
    a.download = `doutor-momento2-grm-${from}-${to}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }
  return (
    <div className="dashboard-shell">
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
          <p>Momento 2 · API GRM</p>
        </div>
        <nav>
          {nav.map(([id, label, Icon]) => (
            <a
              key={id}
              href={"#" + id}
              className={active === id ? "selected" : ""}
              onClick={() => setActive(id)}
            >
              <Icon size={18} />
              <span>{label}</span>
            </a>
          ))}
        </nav>
        <div className="sidebar-status">
          <CheckCheck size={20} />
          <div>
            <b>{hasData ? "Base validada tecnicamente" : "Aguardando conexão"}</b>
            <small>
              Momento 1 preservado
              <br />
              Conciliação pendente
            </small>
          </div>
        </div>
        <button className="logout" onClick={logout} disabled={signingOut}>
          <LogOut size={16} />
          {signingOut ? "Saindo…" : "Sair do painel"}
        </button>
      </aside>
      <main className="main">
        <header id="overview">
          <div>
            <span className="eyebrow">GESTÃO DE OPERAÇÕES / BARRAGEM DOUTOR</span>
            <h1>
              Controle de filas<span>.</span>
            </h1>
            <p>Carregamento, basculamento e AG pare/siga. Uma leitura integrada da espera.</p>
          </div>
          <div className="header-actions">
            <span className="api-badge">
              <i />
              MOMENTO 2 · GRM
            </span>
            <button className="primary" onClick={exportCsv} disabled={!hasData || query.isFetching}>
              <Download size={16} />
              Exportar CSV
            </button>
          </div>
        </header>
        <div className="filters">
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
          <label>
            Situação
            <select
              aria-label="Situação"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            >
              <option value="">Todas as situações</option>
              {reasonNames.map((r, i) => (
                <option key={r} value={r}>
                  {i === 2 ? "AG pare/siga" : "Fila no " + labels[i].toLowerCase()}
                </option>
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
              {data?.shifts.map((t) => (
                <option key={t}>{t}</option>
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
          <span>America/Sao_Paulo · após validar, a cada 60 s</span>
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
            <span>Última base válida desta seleção · nova validação GRM ainda não concluída.</span>
          </div>
        )}
        {query.isLoading && (
          <div className="notice loading">
            <RefreshCw size={18} className="spin" />
            Consultando a última base disponível para a seleção. Nenhuma base de teste será usada.
          </div>
        )}
        {progress?.loadingPeriod && !connection.error && (
          <output className="notice loading">
            <Clock3 size={18} />
            <span>
              Carregando o período em partes: {progress.loadedParts} de {progress.totalParts}{" "}
              concluídas. A janela técnica inclui um dia anterior. Próxima parte após o intervalo de
              proteção de 60 s; mantenha o painel aberto. Indicadores do novo período só aparecem
              após a conciliação de todas as partes.
            </span>
          </output>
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
                ? " Os indicadores abaixo usam a última base válida."
                : " Sem dados reais disponíveis; indicadores não publicados."}
            </span>
          </div>
        )}
        {payload && (
          <div className="period-note">
            <AlertCircle size={15} />
            <span>
              {dateLabel(from)}–{dateLabel(to)} ·{" "}
              {to === date
                ? "Dia atual parcial; a queda não comprova melhoria."
                : "Recorte selecionado; ausência de apontamento não comprova ausência de fila."}{" "}
              {sync?.lastSuccess && <>Última validação: {localDate(sync.lastSuccess)}.</>}
            </span>
            <b>BASE DO PERÍODO</b>
          </div>
        )}
        <div className="info-box">
          <Clock3 size={18} />
          <div>
            <b>2 equipamentos × 1 hora simultânea = 2 h-equipamento, mas 1 h de calendário.</b>
            <p>
              Indicadores principais somam as durações por equipamento e podem superar 24 h/dia. Fim
              − início em segundos; repartição à meia-noite em Brasília. Registros abertos não
              entram nas durações.
            </p>
          </div>
        </div>
        <div className="kpi-grid">
          {["Total de fila", "Fila no carregamento", "Fila no basculamento", "AG pare/siga"].map(
            (label, i) => {
              const b = i > 0 ? data?.buckets[i - 1] : null;
              const seconds = i === 0 ? data?.queueSeconds : b?.seconds;
              const starts = i === 0 ? data?.queueStarts : b?.starts;
              const Icon = i === 0 ? Clock3 : i === 3 ? TrafficCone : Truck;
              return (
                <article
                  className={"kpi " + (i === 0 ? "tinted" : "")}
                  key={label}
                  style={{ borderTopColor: colors[Math.max(0, i - 1)] }}
                >
                  <div className="kpi-label">
                    <span>{label}</span>
                    <Icon size={19} color={colors[Math.max(0, i - 1)]} />
                  </div>
                  <div className="kpi-value">
                    {hasData && seconds !== undefined ? hms(seconds) : "—"}
                  </div>
                  <p>
                    <b>{hasData ? number(starts ?? 0, 0) : "—"} apontamentos</b>
                    <small>
                      {i === 0
                        ? "Carregamento + basculamento"
                        : hasData && b
                          ? `Média / apontamento: ${b.starts ? hms(b.fullSeconds / b.starts) : "—"} · HH:mm:ss`
                          : "Aguardando base validada"}
                    </small>
                  </p>
                </article>
              );
            },
          )}
        </div>
        {!hasData && !query.isLoading && (
          <div className="empty-state">
            <ShieldCheck size={30} />
            <h2>Nenhum indicador publicado ainda.</h2>
            <p>
              Aguardamos uma resposta válida da API. A amostra do ZIP é de 2025 e não será exibida
              como dado atual da Barragem Doutor.
            </p>
          </div>
        )}
        {hasData && data && (
          <>
            <div className="overview-grid">
              <section className="panel dark-panel">
                <div className="panel-heading">
                  <SectionTitle
                    eyebrow="DINÂMICA DA ESPERA"
                    title="Evolução diária"
                    sub="Horas-equipamento: soma dos equipamentos por dia"
                  />
                  <Tabs value={metric} onChange={setMetric} />
                </div>
                <DailyChart days={data.days} metric={metric} dark />
                <div className="chart-legend">
                  {labels.map((l, i) => (
                    <span key={l}>
                      <i style={{ background: colors[i] }} />
                      {l}
                    </span>
                  ))}
                </div>
                <small className="chart-footer">
                  {dateLabel(from)} a {dateLabel(to)} ·{" "}
                  {metric === "starts"
                    ? "Apontamentos iniciados no dia"
                    : metric === "calendar"
                      ? "União de intervalos por situação"
                      : "Horas-equipamento"}{" "}
                  {to === date ? "· dia atual parcial" : ""}
                </small>
              </section>
              <section className="panel">
                <SectionTitle eyebrow="CARGA ACUMULADA" title="Distribuição das horas" />
                {data.totalSeconds > 0 ? (
                  <Distribution buckets={data.buckets} total={data.totalSeconds} />
                ) : (
                  <div className="empty-chart">Sem durações fechadas neste filtro.</div>
                )}
                <small className="chart-footer">
                  {number(data.totalStarts, 0)} apontamentos · {number(data.records.length, 0)}{" "}
                  linhas com tempo no recorte
                </small>
              </section>
            </div>
            <div className="insights">
              <article>
                <span className="eyebrow">PICO DIÁRIO · HORAS-EQUIPAMENTO</span>
                <strong>
                  {peak && peak.totalSeconds > 0
                    ? `${dateLabel(peak.date).slice(0, 5)} · ${hms(peak.totalSeconds)}`
                    : "Sem pico no recorte"}
                </strong>
                <small>
                  {hms(peak?.totalCalendar ?? 0)} de calendário · não representa parada total
                </small>
              </article>
              <article>
                <span className="eyebrow">RASTREABILIDADE</span>
                <strong>{number(data.records.length, 0)} linhas no filtro</strong>
                <small>{data.open} registros abertos excluídos das durações</small>
              </article>
              <article>
                <span className="eyebrow">DIAS SEM APONTAMENTOS</span>
                <strong>
                  {data.zeroDays} de {data.days.length} dias
                </strong>
                <small>Ausência de registro não prova ausência de fila</small>
              </article>
            </div>
            <section id="situations">
              <div className="section-row">
                <SectionTitle eyebrow="ANÁLISES DISTINTAS" title="Uma situação, uma leitura" />
                <Tabs value={metric} onChange={setMetric} />
              </div>
              <div className="situation-grid">
                {data.buckets.map((b, i) => {
                  const p = data.days.reduce(
                    (best, d) => (d.seconds[i] > best.seconds[i] ? d : best),
                    data.days[0],
                  );
                  return (
                    <article
                      className="panel situation"
                      key={b.reason}
                      style={{ borderTopColor: colors[i] }}
                    >
                      <h3>{i < 2 ? "Fila no " + labels[i].toLowerCase() : labels[i]}</h3>
                      <DailyChart days={data.days} metric={metric} only={i} />
                      <div className="situation-stats">
                        <div>
                          <small>Média / apontamento</small>
                          <b>{b.starts ? hms(b.fullSeconds / b.starts) : "—"}</b>
                        </div>
                        <div>
                          <small>Pico h-equipamento</small>
                          <b>
                            {p && p.seconds[i] > 0
                              ? `${dateLabel(p.date).slice(0, 5)} · ${hms(p.seconds[i])}`
                              : "Sem registros"}
                          </b>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
            <section className="panel table-panel" id="daily">
              <SectionTitle
                eyebrow="DETALHAMENTO COMPLETO"
                title="Dia a dia, sem perder o contexto"
                sub="h-eq em HH:mm:ss = soma dos equipamentos · apontamentos = registros fechados iniciados no período"
              />
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th rowSpan={2}>Data</th>
                      {[
                        "Carregamento",
                        "Basculamento",
                        "AG pare/siga",
                        "Total de fila",
                        "Total das três",
                      ].map((s, i) => (
                        <th key={s} colSpan={2} style={{ color: colors[Math.min(i, 2)] }}>
                          {s}
                        </th>
                      ))}
                    </tr>
                    <tr>
                      {Array.from({ length: 5 }, (_, i) => (
                        <FragmentColumns key={i} />
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.days.map((d) => (
                      <tr key={d.date} className={d.date === date ? "partial" : ""}>
                        <td>
                          {dateLabel(d.date)}
                          {d.date === date && <small> parcial</small>}
                        </td>
                        {[0, 1, 2, 3, 4].map((i) => (
                          <DailyCells
                            key={i}
                            seconds={
                              i < 3 ? d.seconds[i] : i === 3 ? d.queueSeconds : d.totalSeconds
                            }
                            starts={
                              i < 3
                                ? d.starts[i]
                                : i === 3
                                  ? d.starts[0] + d.starts[1]
                                  : d.starts.reduce((a, b) => a + b, 0)
                            }
                          />
                        ))}
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td>Total do recorte</td>
                      {data.buckets.map((b) => (
                        <DailyCells key={b.reason} seconds={b.seconds} starts={b.starts} />
                      ))}
                      <DailyCells seconds={data.queueSeconds} starts={data.queueStarts} />
                      <DailyCells seconds={data.totalSeconds} starts={data.totalStarts} />
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>
            <section className="panel table-panel calendar-panel">
              <SectionTitle
                eyebrow="COMPARAÇÃO COM O RELÓGIO"
                title="Tempo de calendário, sem dupla contagem"
                sub="Tempo com algum apontamento ativo; não comprova paralisação de toda a operação. Não somar as razões."
              />
              <div className="calendar-totals">
                <span>
                  União fila <b>{hms(data.queueCalendar)}</b>
                </span>
                <span>
                  União das três <b>{hms(data.totalCalendar)}</b>
                </span>
                <span>
                  Duração principal <b>{hms(data.totalSeconds)} h-eq</b>
                </span>
              </div>
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Data</th>
                      {labels.map((l) => (
                        <th key={l}>{l} (HH:mm:ss)</th>
                      ))}
                      <th>União fila (HH:mm:ss)</th>
                      <th>União das três (HH:mm:ss)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.days.map((d) => (
                      <tr key={d.date}>
                        <td>
                          {dateLabel(d.date).slice(0, 5)}
                          {d.date === date ? " · parcial" : ""}
                        </td>
                        {d.calendar.map((s, i) => (
                          <td key={i}>{hms(s)}</td>
                        ))}
                        <td>{hms(d.queueCalendar)}</td>
                        <td>{hms(d.totalCalendar)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td>Total</td>
                      {data.buckets.map((b) => (
                        <td key={b.reason}>{hms(b.calendar)}</td>
                      ))}
                      <td>{hms(data.queueCalendar)}</td>
                      <td>{hms(data.totalCalendar)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>
            <section id="equipment">
              <SectionTitle
                eyebrow="DIRECIONAMENTO GERENCIAL"
                title="Onde as horas se concentram"
                sub="Até 8 equipamentos com maior acúmulo. Clique para filtrar. Ranking bruto, não ajustado à exposição."
              />
              <div className="equipment-grid">
                <div className="panel ranking">
                  {data.equipment.length === 0 ? (
                    <p>Sem equipamentos no recorte.</p>
                  ) : (
                    data.equipment.slice(0, 8).map((e, i) => (
                      <button
                        key={e.tag}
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
                  )}
                </div>
                {payload?.management && <CategoryPanel data={payload.management} />}
              </div>
              {payload?.management && (
                <div className="queue-pareto">
                  <ParetoPanel data={payload.management} />
                </div>
              )}
            </section>
            <section className="panel table-panel" id="logs">
              <div className="section-row">
                <SectionTitle
                  eyebrow="RASTREABILIDADE"
                  title="Consulte os apontamentos"
                  sub={`${number(data.records.length, 0)} linhas com tempo no filtro · ${number(data.totalStarts, 0)} apontamentos`}
                />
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
              <div className="table-scroll">
                <table className="logs-table">
                  <thead>
                    <tr>
                      {[
                        "ID GRM",
                        "Equipamento",
                        "Status / razão",
                        "Início GRM (Brasília) → fim",
                        "Duração exata",
                        "No filtro (HH:mm:ss)",
                        "Turno / local",
                      ].map((h) => (
                        <th key={h}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.slice(safePage * 25, safePage * 25 + 25).map((r) => (
                      <tr key={r.key ?? r.id}>
                        <td>{r.id}</td>
                        <td>
                          <b>{r.tag}</b>
                        </td>
                        <td>
                          <strong
                            style={{
                              color: colors[reasonNames.indexOf(r.reason)],
                            }}
                          >
                            {r.reason}
                          </strong>
                          <small>
                            {r.status === "Operating"
                              ? "Operando"
                              : r.status === "Operational Downtime"
                                ? "Parada Operacional"
                                : r.status}
                          </small>
                        </td>
                        <td>
                          {localDate(r.start)}
                          <small>
                            → {r.end ? localDate(r.end) : "Aberto"}
                            {!r.startedInPeriod ? " · início fora do recorte" : ""}
                          </small>
                        </td>
                        <td>{hms(r.seconds)}</td>
                        <td>{hms(r.clippedSeconds)}</td>
                        <td>
                          {r.shift}
                          <small>{r.location}</small>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {rows.length === 0 && (
                  <p className="no-results">Nenhum apontamento encontrado nesta busca.</p>
                )}
              </div>
              <div className="pagination">
                <small>{number(rows.length, 0)} resultados · 25 por página</small>
                <div>
                  <button
                    className="icon-button"
                    aria-label="Página anterior"
                    disabled={safePage === 0}
                    onClick={() => setPage((p) => Math.max(0, p - 1))}
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <span>
                    {safePage + 1} / {pages}
                  </span>
                  <button
                    className="icon-button"
                    aria-label="Próxima página"
                    disabled={safePage >= pages - 1}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>
              </div>
            </section>
          </>
        )}
        <section className="panel method" id="method">
          <details>
            <summary>
              <div>
                <ShieldCheck size={22} />
                <span>
                  <b>Metodologia e auditoria da integração</b>
                  <small>Horários, simultaneidade, fronteiras e controle de acesso</small>
                </span>
              </div>
              <span>
                Ver critérios <ChevronDown size={16} />
              </span>
            </summary>
            <div className="method-content">
              <div>
                <h3>Critérios de cálculo</h3>
                <ul>
                  <li>
                    As três razões são tratadas separadamente, junto ao estado operacional. Outros
                    motivos não entram nos indicadores.
                  </li>
                  <li>
                    Duração exata = fim − início, com precisão de 1 segundo. Não usar logDuration
                    arredondado.
                  </li>
                  <li>
                    Intervalos cortados ao recorte e divididos nas meias-noites de
                    America/Sao_Paulo. O relógio local codificado pelo relatório GRM é decodificado
                    uma única vez na integração, mantendo o mesmo horário do sistema de origem.
                    Valores numéricos brutos preservados no CSV.
                  </li>
                  <li>
                    Apontamentos contam registros fechados iniciados no período. Média usa a duração
                    completa dos registros fechados iniciados no período, não horas recortadas
                    divididas por apontamentos. Durações exibidas em HH:mm:ss acumulado, sem
                    reiniciar após 24 h.
                  </li>
                  <li>
                    Horas-equipamento somam registros. Calendário usa a união dos intervalos,
                    inclusive entre razões; até 24 h por dia.
                  </li>
                  <li>
                    Registros abertos ficam fora das durações. Duplicatas idênticas por ID e
                    intervalo entram uma vez; segmentos consecutivos do mesmo ID são preservados.
                    Divergências ou sobreposições do mesmo ID invalidam a resposta.
                  </li>
                  <li>
                    Até 31 dias inclusivos por filtro: limite preventivo da aplicação para volume e
                    processamento, não confirmação do teto oficial do GRM. A janela técnica inclui o
                    dia anterior e é dividida em partes menores quando necessário, com uma chamada
                    por intervalo global de 60 s. Indicadores publicados apenas após conciliar o
                    período completo. Bases mensais históricas revalidadas em 15 min.
                  </li>
                  <li>
                    O início da consulta inclui um dia anterior para recuperar cruzamentos.
                    Episódios maiores que esse intervalo exigem confirmar com o GRM a cobertura dos
                    apontamentos sobrepostos.
                  </li>
                  <li>
                    A API pode retornar registros extras fora da janela. Eles são excluídos com
                    contagem na auditoria; intervalos que cruzam as bordas são preservados e
                    recortados somente no cálculo. Horários futuros e datas inválidas continuam
                    bloqueados, sem deslocar timestamps.
                  </li>
                  <li>
                    Ausência de registros não comprova ausência de fila; o ranking não mede
                    produtividade ou disponibilidade.
                  </li>
                </ul>
              </div>
              <div>
                <h3>Controle da integração</h3>
                <ul>
                  <li>
                    Token exclusivo da obra confirmado pelo responsável. Não há campo site explícito
                    na amostra; a exclusividade não foi comprovada independentemente.
                  </li>
                  <li>
                    Consulta a cada 60 segundos com o painel aberto; cache e trava global no
                    servidor. Sem rotina autônoma quando o painel estiver fechado.
                  </li>
                  <li>
                    Limites publicados pelo provedor ainda não documentados. Em HTTP 429, respeitar
                    Retry-After; em falhas, recuo progressivo até 15 minutos.
                  </li>
                  <li>
                    Última base validada persistida em banco. Respostas inválidas e vazias
                    inesperadas não a substituem.
                  </li>
                  <li>
                    Login restrito, sessão de 8 horas, cadastro público desativado. Token e senha
                    fora do bundle do navegador.
                  </li>
                  <li>{sync?.comparison ?? "Conciliação com Excel/CSV do Momento 1 pendente."}</li>
                </ul>
              </div>
              <div className="audit-box">
                <h3>Auditoria da última base</h3>
                {payload?.audit ? (
                  <p>
                    {payload.sync.totalParts > 1 ? "Registros usados na conciliação" : "Recebidos"}:{" "}
                    {number(payload.audit.received, 0)} · Segmentos únicos:{" "}
                    {number(payload.audit.unique, 0)} · Duplicatas removidas:{" "}
                    {payload.audit.duplicates} · Abertos na base: {payload.audit.open}
                    {payload.audit.accepted !== undefined && (
                      <>
                        {" "}
                        · Na janela da consulta: {number(payload.audit.accepted, 0)} · Extras
                        excluídos: {number(payload.audit.outsideQuery, 0)} · Cruzam início/fim:{" "}
                        {payload.audit.crossingBegin}/{payload.audit.crossingEnd}
                      </>
                    )}
                  </p>
                ) : (
                  <p>Sem base real validada.</p>
                )}
                {payload?.query && (
                  <>
                    <p>
                      Consulta UTC: {payload.query.begin} → {payload.query.end}
                    </p>
                    <p>
                      Último início dentre as três razões:{" "}
                      {data?.lastEvent ? localDate(data.lastEvent) : "Não disponível"}
                    </p>
                  </>
                )}
                {payload && payload.sync.totalParts > 1 && (
                  <p>
                    Auditoria da consolidação de {payload.sync.totalParts} partes: registros aceitos
                    nas consultas, com extras já excluídos. Não representa a soma bruta das linhas
                    recebidas do provedor.
                  </p>
                )}
                <p>
                  Fonte: API GRM de apontamentos. Excel/CSV e dashboard do Momento 1 não foram
                  alterados.
                </p>
              </div>
            </div>
          </details>
        </section>
        <footer>
          <span>Barragem Doutor · Momento 2 · Apontamentos GRM</span>
          <span>Precisão de 1 s · America/Sao_Paulo · Acesso restrito</span>
        </footer>
      </main>
    </div>
  );
}
function FragmentColumns() {
  return (
    <>
      <th>h-eq (HH:mm:ss)</th>
      <th>Apontamentos</th>
    </>
  );
}
function DailyCells({ seconds, starts }: { seconds: number; starts: number }) {
  return (
    <>
      <td>{hms(seconds)}</td>
      <td className="count-cell">{number(starts, 0)}</td>
    </>
  );
}
