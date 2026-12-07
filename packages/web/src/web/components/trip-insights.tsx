import { useEffect, useId, useRef, useState } from "react";
import {
  ArrowRight,
  BarChart3,
  CalendarDays,
  ChevronDown,
  Route,
  Search,
  Truck,
  Timer,
  Filter,
  Info,
  X,
  MapPin,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { colors, hms, number } from "../lib/format";
import {
  dimensions,
  knownEquipment,
  meanCycle,
  type frontStats,
  tripDimensions,
  tripFilterLabel,
  WASTE_TRIP_VOLUME_M3,
  type wasteVolume,
  type Bucket,
  type TripFilters,
  type MultiTripDimension,
  type tripRankings,
  type tripTimeline,
} from "../lib/trip-metrics";

type Rankings = ReturnType<typeof tripRankings>;

export function WasteVolumeCard({
  volume,
  total,
  active,
  toggle,
  open,
  openMethod,
}: {
  volume: ReturnType<typeof wasteVolume>;
  total: number;
  active: boolean;
  toggle: () => void;
  open: () => void;
  openMethod: () => void;
}) {
  return (
    <section className="panel trip-waste" aria-labelledby="trip-waste-heading">
      <div className="trip-waste-body">
        <div className="trip-waste-summary">
          <h2 id="trip-waste-heading">Volume estimado de estéril comum</h2>
          <strong className="trip-waste-value" data-volume-m3={volume.cubicMeters}>
            {number(volume.cubicMeters, 0)} <small>m³</small>
          </strong>
        </div>
        <dl className="trip-waste-metrics" aria-label="Detalhes do volume estimado">
          <div>
            <dt>Viagens de estéril comum</dt>
            <dd>{number(volume.trips, 0)}</dd>
          </div>
          <div>
            <dt>Total de viagens no recorte</dt>
            <dd>{number(total, 0)}</dd>
          </div>
          <div>
            <dt>Fator de estimativa</dt>
            <dd>
              {WASTE_TRIP_VOLUME_M3} <small>m³/viagem</small>
            </dd>
          </div>
        </dl>
      </div>
      <div className="trip-waste-footer">
        <button className="trip-waste-method" type="button" onClick={openMethod}>
          <Info size={16} aria-hidden="true" /> Como é calculado{" "}
          <ArrowRight size={14} aria-hidden="true" />
        </button>
        <div className="trip-waste-actions">
          <button type="button" aria-pressed={active} onClick={toggle}>
            <Filter size={15} aria-hidden="true" /> Somente estéril
          </button>
          <button className="trip-waste-primary" type="button" onClick={open}>
            Ver viagens de estéril <ArrowRight size={16} aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  );
}

export function TripOperationalFilters({
  options,
  filters,
  setFilter,
  reset,
}: {
  options: Rankings;
  filters: TripFilters;
  setFilter: <K extends keyof TripFilters>(field: K, value: TripFilters[K]) => void;
  reset: () => void;
}) {
  return (
    <section className="panel trip-refine" aria-labelledby="trip-refine-heading">
      <div className="trip-refine-head">
        <div>
          <h2 id="trip-refine-heading">
            <Filter size={16} aria-hidden="true" /> Filtros operacionais
          </h2>
        </div>
        <button
          className="trip-clear"
          type="button"
          onClick={reset}
          disabled={!Object.values(filters).some(Boolean)}
        >
          <X size={14} aria-hidden="true" /> Limpar filtros
        </button>
      </div>
      <div className="trip-select-grid">
        {dimensions.map((field) => {
          if (field === "front" || field === "destination" || field === "transportModel") {
            return (
              <TripMultiFilter
                key={field}
                field={field}
                options={options[field]}
                selected={filters[field] ?? []}
                onChange={(keys) => setFilter(field, keys.length ? keys : undefined)}
              />
            );
          }
          const selected = filters[field];
          const display = (label: string) => (field === "lithology" ? lithologyName(label) : label);
          return (
            <label key={field}>
              {tripDimensions[field]}
              <select
                aria-label={tripDimensions[field]}
                value={selected ?? ""}
                onChange={(event) => setFilter(field, event.target.value)}
              >
                <option value="">Todos</option>
                {selected && !options[field].some((item) => item.key === selected) && (
                  <option value={selected}>
                    {display(tripFilterLabel(selected))} · sem viagens no período
                  </option>
                )}
                {options[field].map((item) => (
                  <option key={item.key} value={item.key}>
                    {display(item.label)}
                  </option>
                ))}
              </select>
            </label>
          );
        })}
      </div>
      <TripCustomHours filters={filters} setFilter={setFilter} />
      {filters.wasteOnly && (
        <button type="button" className="trip-clear" onClick={() => setFilter("wasteOnly", "")}>
          <X size={14} aria-hidden="true" /> Remover filtro de estéril comum
        </button>
      )}
    </section>
  );
}

const searchableLocation = (label: string) =>
  label
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .toLocaleLowerCase("pt-BR")
    .trim();

function TripMultiFilter({
  field,
  options,
  selected,
  onChange,
}: {
  field: MultiTripDimension;
  options: Bucket[];
  selected: string[];
  onChange: (keys: string[]) => void;
}) {
  const [search, setSearch] = useState("");
  const label = tripDimensions[field];
  const labelId = useId();
  const picker = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const details = picker.current;
    if (!details) return;
    const closeOutside = (event: PointerEvent) => {
      if (details.open && event.target instanceof Node && !details.contains(event.target)) {
        details.open = false;
      }
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !details.open) return;
      event.preventDefault();
      details.open = false;
      details.querySelector("summary")?.focus();
    };
    document.addEventListener("pointerdown", closeOutside);
    details.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      details.removeEventListener("keydown", escape);
    };
  }, []);
  const all = options.concat(
    selected
      .filter((key) => !options.some((option) => option.key === key))
      .map((key) => ({ key, label: tripFilterLabel(key), count: 0 })),
  );
  const term = searchableLocation(search);
  const matches = all.filter((option) => searchableLocation(option.label).includes(term));
  const checked = new Set(selected);
  return (
    <div className="trip-location-filter">
      <span id={labelId}>{label}</span>
      <details
        ref={picker}
        onToggle={(event) => {
          if (!event.currentTarget.open) setSearch("");
        }}
      >
        <summary aria-labelledby={labelId} aria-describedby={`${labelId}-selection`}>
          <span id={`${labelId}-selection`}>
            {selected.length === 1
              ? tripFilterLabel(selected[0])
              : selected.length > 1
                ? `${selected.length} selecionados`
                : "Todos · seleção múltipla"}
          </span>
          <ChevronDown size={14} aria-hidden="true" />
        </summary>
        <fieldset className="trip-location-options" aria-labelledby={labelId}>
          <div className="trip-location-search">
            <Search size={15} aria-hidden="true" />
            <input
              type="search"
              aria-label={`Buscar: ${label}`}
              placeholder="Buscar pelo nome"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          <div className="trip-location-info">
            <span>
              {selected.length ? `${selected.length} na seleção` : "Marque uma ou mais opções"}
            </span>
            {selected.length > 0 && (
              <button type="button" onClick={() => onChange([])}>
                Limpar seleção
              </button>
            )}
          </div>
          <ul>
            {matches.map(({ key, label, count }) => (
              <li key={key}>
                <label>
                  <input
                    type="checkbox"
                    aria-label={label}
                    checked={checked.has(key)}
                    onChange={(event) =>
                      onChange(
                        event.target.checked
                          ? [...selected, key]
                          : selected.filter((item) => item !== key),
                      )
                    }
                  />
                  <span>
                    {label}
                    {count === 0 && <small>Sem viagens no período</small>}
                  </span>
                </label>
              </li>
            ))}
          </ul>
          {!matches.length && <p>Nenhuma opção encontrada.</p>}
        </fieldset>
      </details>
    </div>
  );
}

function TripCustomHours({
  filters,
  setFilter,
}: {
  filters: TripFilters;
  setFilter: (field: "hourFrom" | "hourTo", key: string) => void;
}) {
  return (
    <fieldset className="trip-hour-filter" aria-describedby="trip-hour-note">
      <legend>
        <Timer size={15} aria-hidden="true" /> Horário de encerramento (GRM)
      </legend>
      {(
        [
          ["hourFrom", "Hora inicial"],
          ["hourTo", "Hora final"],
        ] as const
      ).map(([key, label]) => (
        <label key={key}>
          {label}
          <input
            type="time"
            aria-label={label}
            value={filters[key] ?? ""}
            onChange={(event) => setFilter(key, event.target.value)}
          />
        </label>
      ))}
      <p id="trip-hour-note">Brasília · opcional</p>
    </fieldset>
  );
}

export function TimePanel({
  title,
  data,
  missing,
  hourly,
  volume,
  limited,
}: {
  title: string;
  data: Bucket[];
  missing: number;
  hourly?: boolean;
  volume?: boolean;
  limited?: boolean;
}) {
  const gradient = `trip-volume-${useId().replace(/[^a-zA-Z0-9-]/g, "")}`;
  const useBars = hourly || (volume && data.length === 1);
  const Chart = useBars ? BarChart : AreaChart;
  const measure = volume ? "Volume estimado" : "Viagens";
  return (
    <section
      className={`panel trip-chart-panel ${hourly ? "trip-hourly" : "trip-trend"}`}
      aria-label={title}
    >
      <h3>{title}</h3>
      <div className="trip-time-chart">
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <Chart data={data} margin={{ left: 0, right: 15, top: 14, bottom: 2 }}>
            <defs>
              <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={colors[1]} stopOpacity={0.32} />
                <stop offset="100%" stopColor={colors[1]} stopOpacity={0.025} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke="#d9e5e1" strokeDasharray="4 4" />
            <XAxis
              dataKey="label"
              tickLine={false}
              axisLine={false}
              interval={hourly ? 3 : 0}
              tickMargin={7}
              tick={{ fontSize: 10, fill: "#47645e" }}
            />
            <YAxis
              allowDecimals={false}
              width={volume ? 56 : 38}
              tickFormatter={volume ? (value) => `${number(Number(value), 0)} m³` : undefined}
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 10, fill: "#47645e" }}
            />
            <Tooltip
              cursor={{ fill: "#eaf5f1" }}
              formatter={(value) => `${number(Number(value), 0)}${volume ? " m³" : ""}`}
              contentStyle={{ borderRadius: 8, borderColor: "#d9e5e1", fontSize: 12 }}
            />
            {useBars ? (
              <Bar
                name={measure}
                dataKey="count"
                fill={colors[0]}
                radius={[4, 4, 0, 0]}
                maxBarSize={hourly ? 31 : 56}
                isAnimationActive={false}
              />
            ) : (
              <Area
                name={measure}
                dataKey="count"
                type="monotone"
                stroke={colors[0]}
                strokeWidth={3}
                fill={`url(#${gradient})`}
                dot={{ r: 4, stroke: colors[0], strokeWidth: 2, fill: "#fff" }}
                activeDot={{ r: 6 }}
                isAnimationActive={false}
              />
            )}
          </Chart>
        </ResponsiveContainer>
      </div>
      {missing > 0 && (
        <p className="trip-missing">
          {volume
            ? `${number(missing * WASTE_TRIP_VOLUME_M3, 0)} m³ de ${number(missing, 0)} viagem(ns)`
            : number(missing, 0)}{" "}
          fora deste gráfico:{" "}
          {hourly
            ? "sem hora válida"
            : limited
              ? "fora da série diária"
              : "sem data válida na série"}
          .
        </p>
      )}
      <details className="trip-values">
        <summary>Ver valores do gráfico</summary>
        <ul>
          {data.map((point) => (
            <li key={point.key}>
              <span>{point.label}</span>
              <b>
                {number(point.count, 0)}
                {volume ? " m³" : ""}
              </b>
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}

export function BreakdownPanel({
  title,
  buckets,
  total,
  onSelect,
  theme = "teal",
}: {
  title: string;
  buckets: Bucket[];
  total: number;
  onSelect?: (key: string) => void;
  theme?: "teal" | "blue";
}) {
  const peak = buckets[0]?.count || 1;
  const head = buckets.slice(0, 5);
  const tail = buckets.slice(5);
  const rows = (items: Bucket[]) =>
    items.map((item) => (
      <li key={item.key}>
        <div>
          <span>
            {onSelect ? (
              <button type="button" className="trip-link" onClick={() => onSelect(item.key)}>
                {item.label}
              </button>
            ) : (
              item.label
            )}
          </span>
          <b>{number(item.count, 0)}</b>
          <small>{number((item.count * 100) / total, 1)}%</small>
        </div>
        <div className="trip-bar-track" aria-hidden="true">
          <span style={{ width: `${(item.count * 100) / peak}%` }} />
        </div>
      </li>
    ));
  return (
    <section
      className="panel trip-chart-panel trip-breakdown"
      data-theme={theme}
      aria-label={title}
    >
      <h3>{title}</h3>
      <ul>{rows(head)}</ul>
      {tail.length > 0 && (
        <details className="trip-values">
          <summary>Ver mais {number(tail.length, 0)}</summary>
          <ul>{rows(tail)}</ul>
        </details>
      )}
    </section>
  );
}

const lithologyPalette = [...colors, "#d29934", "#4f78a2"];
export const visibleLithologies = lithologyPalette.length;

export function lithologyName(label: string) {
  return label === label.toLocaleUpperCase("pt-BR")
    ? label.slice(0, 1) + label.slice(1).toLocaleLowerCase("pt-BR")
    : label;
}

export function lithologyColor(key: string, index: number) {
  if (key === "[null]") return "#81938c";
  return lithologyPalette[index] ?? "#b6c8c0";
}

export function LithologyChart({
  buckets,
  total,
  open,
}: {
  buckets: Bucket[];
  total: number;
  open: (key: string) => void;
}) {
  const head = buckets.slice(0, visibleLithologies);
  const rest = buckets.slice(visibleLithologies).reduce((sum, entry) => sum + entry.count, 0);
  const data = (
    rest ? [...head, { key: "other", label: "Demais litologias", count: rest }] : head
  ).map((item) => ({ ...item, label: lithologyName(item.label) }));
  return (
    <section className="panel trip-chart-panel trip-donut" aria-label="Viagens por litologia">
      <h3>Viagens por litologia</h3>
      <div className="trip-donut-content">
        <div className="trip-donut-graphic">
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <PieChart>
              <Pie
                data={data}
                dataKey="count"
                nameKey="label"
                innerRadius="68%"
                outerRadius="93%"
                paddingAngle={data.length > 1 ? 2 : 0}
                isAnimationActive={false}
              >
                {data.map((item, index) => (
                  <Cell key={item.key} fill={lithologyColor(item.key, index)} stroke="none" />
                ))}
              </Pie>
              <Tooltip
                formatter={(value) => [number(Number(value), 0), "Viagens"]}
                contentStyle={{ borderRadius: 8, fontSize: 12 }}
              />
            </PieChart>
          </ResponsiveContainer>
          <div className="trip-donut-value">
            <strong>{number(total, 0)}</strong>
            <span>VIAGENS</span>
          </div>
        </div>
        <div className="trip-donut-legend">
          <div className="trip-legend-heading">
            <span>Litologia</span>
            <span>Viagens</span>
            <span>%</span>
          </div>
          <ul>
            {data.map((item, index) => (
              <li key={item.key}>
                <i
                  className="trip-swatch"
                  style={{ background: lithologyColor(item.key, index) }}
                  aria-hidden="true"
                />
                {item.key === "other" ? (
                  <span>{item.label}</span>
                ) : (
                  <button type="button" className="trip-link" onClick={() => open(item.key)}>
                    {item.label}
                  </button>
                )}
                <b>{number(item.count, 0)}</b>
                <small>{number((item.count * 100) / total, 1)}%</small>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

export function TripInsights({
  total,
  rankings,
  timeline,
  stats,
  openFront,
  openLithology,
  openTruck,
  openSummary,
  limited,
}: {
  total: number;
  rankings: Rankings;
  limited: boolean;
  timeline: ReturnType<typeof tripTimeline>;
  stats: ReturnType<typeof frontStats>;
  openFront: (key: string) => void;
  openLithology: (key: string) => void;
  openTruck: (key: string) => void;
  openSummary: (target: "records" | "daily" | "equipment" | "fronts" | "cycle") => void;
}) {
  const kpis = [
    ["Total de viagens", number(total, 0), null, Route, "records"],
    [
      "Média por dia",
      number(timeline.average, 1),
      limited ? "Não representa o período completo" : null,
      CalendarDays,
      "daily",
    ],
    ["Caminhões com viagens", number(knownEquipment(rankings.truck), 0), null, Truck, "equipment"],
    ["Frentes com viagens", number(knownEquipment(rankings.front), 0), null, MapPin, "fronts"],
    [
      "Ciclo médio com filas",
      cycleLabel(meanCycle(stats.total)),
      `${number(stats.total.measured, 0)} de ${number(total, 0)} viagens com ciclo válido`,
      Timer,
      "cycle",
    ],
  ] as const;
  return (
    <section className="trip-insights" aria-labelledby="trip-insights-heading">
      <div className="trip-insights-heading">
        <h2 id="trip-insights-heading">
          <BarChart3 size={20} aria-hidden="true" /> Indicadores de viagens
        </h2>
      </div>
      <div className="trip-kpis">
        {kpis.map(([label, value, note, Icon, target]) => (
          <article className="panel trip-kpi" key={label}>
            <div className="trip-kpi-top">
              <Icon size={17} aria-hidden="true" />
              <h3>
                <button type="button" onClick={() => openSummary(target)}>
                  {label}
                </button>
              </h3>
            </div>
            <strong>{value}</strong>
            {note && <p>{note}</p>}
          </article>
        ))}
      </div>
      {total > 0 && (
        <>
          <div className="trip-time-grid">
            <TimePanel
              title="Viagens por dia"
              data={timeline.days}
              missing={timeline.invalidDay}
              limited={limited}
            />
            <LithologyChart buckets={rankings.lithology} total={total} open={openLithology} />
          </div>
          <div className="trip-breakdown-grid">
            <TimePanel
              title="Viagens por hora"
              data={timeline.hours}
              missing={timeline.invalidHour}
              hourly
            />
            <BreakdownPanel
              title="Viagens por frente"
              buckets={rankings.front}
              total={total}
              onSelect={openFront}
            />
            <BreakdownPanel
              title="Ranking de caminhões"
              buckets={rankings.truck}
              total={total}
              theme="blue"
              onSelect={openTruck}
            />
          </div>
        </>
      )}
    </section>
  );
}

export function cycleLabel(seconds: number | null) {
  return seconds === null ? "—" : hms(seconds);
}
