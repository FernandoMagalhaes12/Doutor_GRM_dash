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
} from "recharts";
import { colors, labels, number, hms } from "../lib/format";
export type Daily = {
  date: string;
  seconds: number[];
  starts: number[];
  calendar: number[];
};
export type Metric = "seconds" | "calendar" | "starts";
export function DailyChart({
  days,
  metric,
  dark = false,
  only,
}: {
  days: Daily[];
  metric: Metric;
  dark?: boolean;
  only?: number;
}) {
  const rows = days.map((d) => ({
    date: d.date.slice(8),
    full: d.date,
    v0: d[metric][0],
    v1: d[metric][1],
    v2: d[metric][2],
  }));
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
            stroke={dark ? "#B2CECA" : "#587664"}
            tickLine={false}
            axisLine={false}
            fontSize={11}
            minTickGap={20}
          />
          <YAxis
            width={metric === "starts" ? 45 : 80}
            tickFormatter={(v) => (metric === "starts" ? number(Number(v), 0) : hms(Number(v)))}
            stroke={dark ? "#B2CECA" : "#587664"}
            tickLine={false}
            axisLine={false}
            fontSize={10}
          />
          <Tooltip
            contentStyle={{
              background: "#fff",
              border: "1px solid #D9E5E1",
              borderRadius: 6,
              color: "#24433F",
              fontSize: 12,
            }}
            formatter={(v) =>
              metric === "starts"
                ? number(Number(v), 0) + " apontamentos"
                : hms(Number(v)) + " h-eq"
            }
            labelFormatter={(label, items) =>
              items[0]?.payload?.full?.split("-").reverse().join("/") ?? label
            }
          />
          {labels.map(
            (label, i) =>
              (only === undefined || only === i) && (
                <Line
                  key={label}
                  type="linear"
                  dataKey={"v" + i}
                  name={label}
                  stroke={colors[i]}
                  strokeWidth={2.4}
                  dot={false}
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
export function Distribution({
  buckets,
  total,
}: {
  buckets: { seconds: number }[];
  total: number;
}) {
  return (
    <>
      <div className="donut">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={buckets.map((b, i) => ({
                name: labels[i],
                value: b.seconds,
              }))}
              dataKey="value"
              innerRadius="74%"
              outerRadius="94%"
              startAngle={90}
              endAngle={-270}
              paddingAngle={1}
              stroke="none"
              isAnimationActive={false}
            >
              {buckets.map((_, i) => (
                <Cell key={i} fill={colors[i]} />
              ))}
            </Pie>
            <Tooltip formatter={(v) => hms(Number(v)) + " h-eq"} />
          </PieChart>
        </ResponsiveContainer>
        <div className="donut-center">
          <strong>{hms(total)}</strong>
          <span>horas-equipamento</span>
        </div>
      </div>
      <div className="distribution-legend">
        {buckets.map((b, i) => (
          <div key={i}>
            <span>
              <i style={{ background: colors[i] }} />
              {labels[i]}
            </span>
            <b>{number(total ? (100 * b.seconds) / total : 0, 1)}%</b>
            <small>{hms(b.seconds)}</small>
          </div>
        ))}
      </div>
    </>
  );
}
