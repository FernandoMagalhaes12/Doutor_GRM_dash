import type { AnalysisData } from "../../api/services/analysis";
import { Accumulated } from "./analysis-charts";
import { groupedDistribution, type DistributionGroup } from "../lib/distribution";

export function DistributionDrilldown({
  data,
  group,
  reasons,
  disabled,
  onGroup,
  onReason,
  onBack,
}: {
  data: AnalysisData;
  group: DistributionGroup;
  reasons: string[];
  disabled: boolean;
  onGroup: (group: DistributionGroup) => void;
  onReason: (key: string) => void;
  onBack: () => void;
}) {
  const detailed = !!group || reasons.length > 0;
  const buckets = detailed
    ? [...data.situations.buckets]
        .filter((b) => b.seconds > 0)
        .sort((a, b) => b.seconds - a.seconds || a.name.localeCompare(b.name))
    : groupedDistribution(data.categories.buckets);
  return (
    <section
      className="panel distribution-drilldown"
      aria-label="Distribuição interativa das horas"
      data-level={detailed ? "situations" : "groups"}
    >
      <h2>Distribuição das horas</h2>
      <nav className="distribution-path" aria-label="Nível da distribuição">
        <button type="button" onClick={() => onGroup("")} disabled={disabled || !detailed}>
          Todos os grupos
        </button>
        {group && (
          <>
            <span aria-hidden="true">/</span>
            <button type="button" onClick={onBack} disabled={disabled || !reasons.length}>
              {group}
            </button>
          </>
        )}
        {reasons.length > 0 && (
          <span>
            {reasons.length === 1
              ? (data.catalogue.find((b) => b.key === reasons[0])?.name ?? reasons[0])
              : `${reasons.length} apontamentos`}
          </span>
        )}
      </nav>
      {data.totalSeconds > 0 ? (
        <div className="distribution-content">
          <Accumulated
            aggregate={{ buckets }}
            total={data.totalSeconds}
            disabled={disabled}
            onSelect={(key) => (detailed ? onReason(key) : onGroup(key as DistributionGroup))}
          />
        </div>
      ) : (
        <div className="empty-chart">
          Sem durações fechadas neste filtro. Volte aos grupos para ampliar a seleção.
        </div>
      )}
      {detailed && (
        <div className="distribution-actions">
          {group && reasons.length > 0 && (
            <button type="button" disabled={disabled} onClick={onBack}>
              Voltar aos apontamentos do grupo
            </button>
          )}
          <button type="button" disabled={disabled} onClick={() => onGroup("")}>
            Voltar aos grupos · limpar seleção
          </button>
        </div>
      )}
    </section>
  );
}
