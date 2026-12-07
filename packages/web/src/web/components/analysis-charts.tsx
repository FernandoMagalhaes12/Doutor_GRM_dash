import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  ComposedChart,
  Bar,
  ReferenceLine,
} from "recharts";
import { number, dateLabel, hms } from "../lib/format";
import type { AnalysisData } from "../../api/services/analysis";
import type { Metric } from "./charts";
import type { DistributionBucket } from "../lib/distribution";
export const groupColors: Record<string, string> = {
  Operação: "#007E7A",
  Manutenção: "#CF9323",
  "Parada Operacional": "#3CB5E5",
  "Manutenção corretiva": "#CF9323",
  "Manutenção preventiva": "#0ABB98",
  "Aguardando manutenção": "#906634",
  "Não catalogado": "#7C8F91",
  Agregado: "#7C8F91",
};
const palette = ["#CF9323", "#687BD4", "#B15E73", "#367C9D", "#639858", "#9C78B2"];
export function seriesColor(key: string, index = 0) {
  return (
    groupColors[key] ??
    (
      {
        __remaining: "#7C8F91",
        "FILA NO CARREGAMENTO": "#007E7A",
        "FILA NO BASCULAMENTO": "#0ABB98",
        "AG PARE/SIGA": "#3CB5E5",
      } as Record<string, string>
    )[key] ??
    palette[index % palette.length]
  );
}
type Aggregate = AnalysisData["categories"];
export function Trend({
  aggregate,
  metric = "seconds",
  dark = false,
  only,
}: {
  aggregate: Aggregate;
  metric?: Metric;
  dark?: boolean;
  only?: number;
}) {
  const rows = aggregate.days.map((d) =>
    Object.fromEntries([["date", d.date], ...d[metric].map((v, i) => ["v" + i, v])]),
  );
  return (
    <div className="chart-wrap">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={rows} margin={{ top: 15, right: 12, left: 0, bottom: 5 }}>
          <CartesianGrid
            stroke={dark ? "#38706B" : "#E5EEEA"}
            strokeDasharray="3 3"
            vertical={false}
          />
          <XAxis
            dataKey="date"
            tickFormatter={(d) => String(d).slice(8)}
            stroke={dark ? "#B2CECA" : "#587664"}
            fontSize={11}
            axisLine={false}
            tickLine={false}
            minTickGap={20}
          />
          <YAxis
            width={metric === "starts" ? 45 : 80}
            tickFormatter={(v) => (metric === "starts" ? number(Number(v), 0) : hms(Number(v)))}
            stroke={dark ? "#B2CECA" : "#587664"}
            fontSize={10}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            contentStyle={{
              background: "#fff",
              border: "1px solid #D9E5E1",
              borderRadius: 6,
              color: "#24433F",
              fontSize: 12,
              maxWidth: 330,
            }}
            labelFormatter={(d) => dateLabel(String(d))}
            formatter={(v) =>
              metric === "starts"
                ? number(Number(v), 0) + " apontamentos"
                : hms(Number(v)) + (metric === "calendar" ? " de calendário" : " h-eq")
            }
          />
          {aggregate.buckets.map(
            (b, i) =>
              (only === undefined || only === i) && (
                <Line
                  key={b.key}
                  type="linear"
                  name={b.name}
                  dataKey={"v" + i}
                  stroke={seriesColor(b.key, i)}
                  strokeWidth={2.4}
                  dot={aggregate.days.length === 1}
                  activeDot={{ r: 4 }}
                  isAnimationActive={false}
                />
              ),
          )}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
export function SeriesLegend({ aggregate }: { aggregate: Aggregate }) {
  return (
    <div className="chart-legend">
      {aggregate.buckets.map((b, i) => (
        <span key={b.key}>
          <i style={{ background: seriesColor(b.key, i) }} />
          {b.name}
        </span>
      ))}
    </div>
  );
}
export function Accumulated({
  aggregate,
  total,
  onSelect,
  disabled = false,
}: {
  aggregate: { buckets: DistributionBucket[] };
  total: number;
  onSelect?: (key: string) => void;
  disabled?: boolean;
}) {
  return (
    <>
      <div className="donut">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={aggregate.buckets.map((b) => ({ key: b.key, name: b.name, value: b.seconds }))}
              dataKey="value"
              innerRadius="74%"
              outerRadius="94%"
              startAngle={90}
              endAngle={-270}
              paddingAngle={1}
              stroke="none"
              isAnimationActive={false}
              onClick={onSelect && !disabled ? (entry) => onSelect(entry.key) : undefined}
              style={{ cursor: onSelect && !disabled ? "pointer" : undefined }}
            >
              {aggregate.buckets.map((b, i) => (
                <Cell key={b.key} fill={seriesColor(b.key, i)} />
              ))}
            </Pie>
            <Tooltip
              contentStyle={{ fontSize: 12, maxWidth: 300 }}
              formatter={(v) => hms(Number(v)) + " h-eq"}
            />
          </PieChart>
        </ResponsiveContainer>
        <div className="donut-center">
          <strong>{hms(total)}</strong>
          <span>horas-equipamento</span>
        </div>
      </div>
      <div className="distribution-legend">
        {aggregate.buckets.map((b, i) => (
          <div key={b.key}>
            {onSelect ? (
              <button
                type="button"
                className="distribution-choice"
                disabled={disabled}
                aria-label={`Analisar ${b.name}`}
                onClick={() => onSelect(b.key)}
              >
                <i style={{ background: seriesColor(b.key, i) }} />
                {b.name}
              </button>
            ) : (
              <span>
                <i style={{ background: seriesColor(b.key, i) }} />
                {b.name}
              </span>
            )}
            <b>{number(total ? (b.seconds / total) * 100 : 0, 1)}%</b>
            <small>{hms(b.seconds)}</small>
          </div>
        ))}
      </div>
    </>
  );
}
export function CategoryPanel({ data }: { data: AnalysisData }) {
  return (
    <section className="panel dark-panel managerial-panel">
      <h2>Horas-equipamento por categoria</h2>
      <Trend aggregate={data.categories} dark />
      <SeriesLegend aggregate={data.categories} />
    </section>
  );
}
export function ParetoPanel({ data }: { data: AnalysisData }) {
  const rows = data.pareto.map((b, i) => ({ ...b, position: i + 1 }));
  return (
    <section className="panel managerial-panel">
      <h2>Pareto dos apontamentos</h2>
      <p className="managerial-sub">Barras: h-equipamento · linha: % acumulado</p>
      {rows.length ? (
        <>
          <div className="chart-wrap">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={rows} margin={{ top: 16, right: 0, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#E5EEEA" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="position" axisLine={false} tickLine={false} fontSize={10} />
                <YAxis
                  yAxisId="hours"
                  width={80}
                  tickFormatter={(v) => hms(Number(v))}
                  fontSize={10}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  yAxisId="percent"
                  orientation="right"
                  domain={[0, 100]}
                  tickFormatter={(v) => v + "%"}
                  fontSize={10}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  labelFormatter={(_, items) => items[0]?.payload?.name ?? ""}
                  formatter={(v, name) =>
                    name === "Acumulado" ? number(Number(v)) + "%" : hms(Number(v)) + " h-eq"
                  }
                  contentStyle={{
                    fontSize: 12,
                    maxWidth: 320,
                    border: "1px solid #D9E5E1",
                    borderRadius: 6,
                  }}
                />
                <ReferenceLine yAxisId="percent" y={80} stroke="#A5B7AC" strokeDasharray="4 4" />
                <Bar
                  yAxisId="hours"
                  dataKey="seconds"
                  name="Horas-equipamento"
                  radius={[3, 3, 0, 0]}
                  isAnimationActive={false}
                >
                  {rows.map((b) => (
                    <Cell key={b.key} fill={groupColors[b.group]} />
                  ))}
                </Bar>
                <Line
                  yAxisId="percent"
                  dataKey="cumulative"
                  name="Acumulado"
                  stroke="#053E3D"
                  strokeWidth={2.4}
                  dot={{ r: 3 }}
                  isAnimationActive={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <div className="pareto-key">
            {rows.map((b) => (
              <span key={b.key}>
                <b>{b.position.toString().padStart(2, "0")}</b>
                {b.name}
              </span>
            ))}
          </div>
        </>
      ) : (
        <div className="empty-chart">Sem durações fechadas neste filtro.</div>
      )}
    </section>
  );
}
