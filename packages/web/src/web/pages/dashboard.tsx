import { lazy, Suspense, useState } from "react";
import { ClipboardList, Database, Truck } from "lucide-react";
const AnalysisDashboard = lazy(() => import("./analysis-dashboard"));
const TripsDashboard = lazy(() => import("./trips-dashboard"));
export default function Dashboard() {
  const [view, setView] = useState<"analysis" | "trips">("analysis");
  return (
    <>
      <nav className="view-switch" aria-label="Visões do painel">
        <div className="module-caption" aria-hidden="true">Central de operações</div>
        <button
          className={view === "analysis" ? "active" : ""}
          aria-pressed={view === "analysis"}
          onClick={() => setView("analysis")}
        >
          <ClipboardList size={16} aria-hidden="true" /> Todos os apontamentos
        </button>
        <button
          className={view === "trips" ? "active" : ""}
          aria-pressed={view === "trips"}
          onClick={() => setView("trips")}
        >
          <Truck size={16} aria-hidden="true" /> Relatório de Viagens
        </button>
        <span><Database size={14} aria-hidden="true" /> Fonte: GRM</span>
      </nav>
      <Suspense fallback={<div className="session-loading">Carregando painel…</div>}>
        {view === "analysis" ? <AnalysisDashboard /> : <TripsDashboard />}
      </Suspense>
    </>
  );
}
