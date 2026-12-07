import { type ReactNode } from "react";
import {
  ArrowRight,
  ChartNoAxesCombined,
  ShieldCheck,
  Cuboid,
  FileText,
  Layers3,
  LayoutDashboard,
  MapPin,
  Route,
  Truck,
} from "lucide-react";
import { number } from "../lib/format";
import { meanCycle, type Bucket, type frontStats } from "../lib/trip-metrics";
import {
  BreakdownPanel,
  cycleLabel,
  LithologyChart,
  lithologyColor,
  lithologyName,
  TimePanel,
} from "./trip-insights";

export const tripViews = [
  ["overview", "Visão geral", LayoutDashboard],
  ["fronts", "Por frente", MapPin],
  ["daily", "Dados diários", ChartNoAxesCombined],
  ["equipment", "Equipamentos", Truck],
  ["lithology", "Litologia", Layers3],
  ["volume", "Volume de estéril", Cuboid],
  ["records", "Registros", FileText],
  ["method", "Metodologia", ShieldCheck],
] as const;
export type TripView = (typeof tripViews)[number][0];
type Stats = ReturnType<typeof frontStats>;
const n = (value: number) => number(value, 0);
const tripsLabel = (count: number) => `${n(count)} ${count === 1 ? "viagem" : "viagens"}`;

function Heading({ title }: { title: string }) {
  return (
    <div className="section-title trip-results-heading">
      <h2>{title}</h2>
    </div>
  );
}

function GridTable({
  label,
  columns,
  children,
}: {
  label: string;
  columns: string[];
  children: ReactNode;
}) {
  return (
    <section
      className="table-scroll trip-table trip-detail-table"
      aria-label={label}
      // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- Allows keyboard scrolling of wide matrices.
      tabIndex={0}
    >
      <table aria-label={label}>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column} scope="col">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        {children}
      </table>
    </section>
  );
}

export function FrontView({
  stats,
  total,
  openFront,
  openRoute,
}: {
  stats: Stats;
  total: number;
  openFront: (key: string) => void;
  openRoute: (front: string, destination: string) => void;
}) {
  const featured = stats.fronts.slice(0, 6);
  const remaining = stats.fronts.slice(6);
  const cards = (fronts: Stats["fronts"]) =>
    fronts.map((front) => (
      <article className="trip-route-origin" key={front.key} data-front={front.key}>
        <header>
          <div>
            <span>Origem executada</span>
            <h3>
              <button
                className="trip-front-select"
                type="button"
                aria-label={`Filtrar frente: ${front.key === "[null]" ? "Origem não informada" : front.label}`}
                onClick={() => openFront(front.key)}
              >
                {front.key === "[null]" ? "Origem não informada" : front.label}
                <ArrowRight size={13} aria-hidden="true" />
              </button>
            </h3>
          </div>
          <strong className="trip-route-total">{tripsLabel(front.count)}</strong>
        </header>
        <div className="trip-route-cols" aria-hidden="true">
          <span>Destino executado</span>
          <span>Viagens</span>
        </div>
        <ul>
          {front.routes.map((route) => (
            <li key={route.key}>
              <button
                className="trip-route-button"
                type="button"
                onClick={() => openRoute(front.key, route.key)}
              >
                <ArrowRight size={14} aria-hidden="true" />
                <span>{route.label}</span>
                <strong aria-label={tripsLabel(route.count)}>{n(route.count)}</strong>
                <span className="trip-bar-track" aria-hidden="true">
                  <span style={{ width: `${(route.count * 100) / front.count}%` }} />
                </span>
              </button>
            </li>
          ))}
        </ul>
      </article>
    ));
  return (
    <div className="trip-view-stack">
      <section className="panel trip-routes" aria-labelledby="trip-routes-heading">
        <header className="trip-routes-heading">
          <div>
            <h2 id="trip-routes-heading">Rotas por frente</h2>
          </div>
          <span className="trip-routes-count">
            <Route size={16} aria-hidden="true" /> {tripsLabel(total)} no recorte
          </span>
        </header>
        <div className="trip-route-grid">{cards(featured)}</div>
        {remaining.length > 0 && (
          <details className="trip-route-more">
            <summary>
              Ver {n(remaining.length)} {remaining.length === 1 ? "outra frente" : "outras frentes"}
            </summary>
            <div className="trip-route-grid">{cards(remaining)}</div>
          </details>
        )}
      </section>
      <section className="panel">
        <Heading title="Desempenho por frente" />
        <GridTable
          label="Viagens, caminhões e ciclo por frente"
          columns={[
            "Frente · origem executada",
            "Viagens",
            "Caminhões distintos",
            "Ciclo médio com filas",
            "Viagens com ciclo válido",
          ]}
        >
          <tbody>
            {stats.fronts.map((front) => (
              <tr key={front.key}>
                <th scope="row">
                  <button className="trip-link" type="button" onClick={() => openFront(front.key)}>
                    {front.label}
                    <ArrowRight size={13} aria-hidden="true" />
                  </button>
                </th>
                <td>{n(front.count)}</td>
                <td>{n(front.trucks.length)}</td>
                <td className="trip-duration">{cycleLabel(meanCycle(front))}</td>
                <td>
                  {n(front.measured)} de {n(front.count)}
                </td>
              </tr>
            ))}
          </tbody>
        </GridTable>
      </section>
    </div>
  );
}

export function DailyView({
  stats,
  days,
  missing,
  limited,
}: {
  stats: Stats;
  days: Bucket[];
  missing: number;
  limited: boolean;
}) {
  return (
    <div className="trip-view-stack">
      <TimePanel title="Total de viagens por dia" data={days} missing={missing} limited={limited} />
      <section className="panel">
        <Heading title="Viagens por dia e por frente" />
        <GridTable
          label="Matriz diária de viagens por frente"
          columns={[
            "Frente · origem executada",
            ...days.map(({ label }) => label),
            ...(missing ? [limited ? "Fora da série diária" : "Sem data no recorte"] : []),
            "Total",
          ]}
        >
          <tbody>
            {stats.fronts.map((front) => (
              <tr key={front.key}>
                <th scope="row">{front.label}</th>
                {days.map((day) => (
                  <td key={day.key}>{n(front.byDay.get(day.key) ?? 0)}</td>
                ))}
                {missing > 0 && <td>{n(front.undated)}</td>}
                <td>
                  <b>{n(front.count)}</b>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Total</th>
              {days.map((day) => (
                <td key={day.key}>{n(day.count)}</td>
              ))}
              {missing > 0 && <td>{n(missing)}</td>}
              <td>{n(days.reduce((total, day) => total + day.count, missing))}</td>
            </tr>
          </tfoot>
        </GridTable>
      </section>
    </div>
  );
}

export function EquipmentView({
  stats,
  trucks,
  layout,
  setLayout,
}: {
  stats: Stats;
  trucks: Bucket[];
  layout: "total" | "front";
  setLayout: (layout: "total" | "front") => void;
}) {
  const missing = stats.fronts.reduce((total, front) => total + front.missingTrucks, 0);
  return (
    <section className="panel trip-equipment">
      <Heading title="Viagens por equipamento" />
      <fieldset className="trip-compare" aria-label="Modo de análise dos equipamentos">
        <button type="button" aria-pressed={layout === "total"} onClick={() => setLayout("total")}>
          Total por caminhão
        </button>
        <button type="button" aria-pressed={layout === "front"} onClick={() => setLayout("front")}>
          Caminhões por frente
        </button>
      </fieldset>
      {layout === "total" ? (
        <>
          {trucks.length === 0 && (
            <p className="trip-view-note">Nenhuma viagem de caminhão com esses filtros.</p>
          )}
          {trucks.length > 0 && (
            <BreakdownPanel
              title="Ranking de caminhões no recorte"
              buckets={trucks}
              total={trucks.reduce((sum, item) => sum + item.count, 0)}
              theme="blue"
            />
          )}
          {trucks.length > 0 && (
            <GridTable label="Viagens totais por caminhão" columns={["Caminhão", "Viagens"]}>
              <tbody>
                {trucks.map((truck) => (
                  <tr key={truck.key}>
                    <th scope="row">{truck.label}</th>
                    <td>{n(truck.count)}</td>
                  </tr>
                ))}
              </tbody>
            </GridTable>
          )}
        </>
      ) : (
        <>
          {stats.fronts.map((front) => (
            <details className="trip-front-equipment" key={front.key}>
              <summary>
                <b>{front.label}</b>
                <span>
                  {n(front.trucks.length)} caminhões · {n(front.count)} viagens
                </span>
              </summary>
              <GridTable
                label={`Caminhões da frente ${front.label}`}
                columns={["Caminhão", "Viagens na frente"]}
              >
                <tbody>
                  {front.trucks.map((truck) => (
                    <tr key={truck.key}>
                      <th scope="row">{truck.label}</th>
                      <td>{n(truck.count)}</td>
                    </tr>
                  ))}
                  {front.missingTrucks > 0 && (
                    <tr>
                      <th scope="row">Sem tag informada</th>
                      <td>{n(front.missingTrucks)}</td>
                    </tr>
                  )}
                </tbody>
              </GridTable>
            </details>
          ))}
          {!stats.fronts.length && (
            <p className="trip-view-note">Nenhuma viagem por frente com esses filtros.</p>
          )}
          {missing > 0 && (
            <p className="trip-view-note">
              {n(missing)} viagem(ns) sem tag não entram no número de caminhões.
            </p>
          )}
        </>
      )}
    </section>
  );
}

export function LithologyView({
  buckets,
  total,
  open,
}: {
  buckets: Bucket[];
  total: number;
  open: (key: string) => void;
}) {
  return (
    <div className="trip-view-stack trip-lithology-view">
      <LithologyChart buckets={buckets} total={total} open={open} />
      <section className="panel trip-lithology-detail">
        <Heading title="Detalhamento por litologia" />
        <GridTable
          label="Viagens e participação por litologia"
          columns={["Litologia", "Viagens", "Participação"]}
        >
          <tbody>
            {buckets.map((bucket, index) => (
              <tr key={bucket.key}>
                <th scope="row">
                  <button className="trip-link" type="button" onClick={() => open(bucket.key)}>
                    <i
                      className="trip-swatch"
                      style={{ background: lithologyColor(bucket.key, index) }}
                      aria-hidden="true"
                    />
                    {lithologyName(bucket.label)}
                    <ArrowRight className="trip-table-arrow" size={13} aria-hidden="true" />
                  </button>
                </th>
                <td>{n(bucket.count)}</td>
                <td>{number((bucket.count * 100) / total, 1)}%</td>
              </tr>
            ))}
          </tbody>
        </GridTable>
      </section>
    </div>
  );
}
