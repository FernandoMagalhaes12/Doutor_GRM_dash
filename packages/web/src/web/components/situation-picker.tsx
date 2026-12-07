import { useState } from "react";
import { ChevronDown, Search, Check } from "lucide-react";
type Option = { key: string; name: string; group: string; observed: number };
export function SituationPicker({
  options,
  value,
  onChange,
}: {
  options: Option[];
  value: string[];
  onChange: (v: string[]) => void;
}) {
  const [search, setSearch] = useState("");
  const fold = (s: string) =>
    s
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase();
  const visible = options.filter((o) => fold(o.name + " " + o.group).includes(fold(search)));
  const chosen = new Set(value);
  function toggle(key: string) {
    onChange(chosen.has(key) ? value.filter((k) => k !== key) : [...value, key]);
  }
  return (
    <div className="situation-field">
      <span>Situação · seleção múltipla</span>
      <details className="situation-picker">
        <summary aria-label="Selecionar situações">
          <span>
            {value.length
              ? `${value.length} apontamento${value.length > 1 ? "s" : ""} selecionado${value.length > 1 ? "s" : ""}`
              : "Todos os apontamentos"}
          </span>
          <ChevronDown size={14} />
        </summary>
        <div className="picker-popover">
          <label className="picker-search">
            <Search size={15} />
            <input
              aria-label="Pesquisar situações"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar nome ou categoria"
            />
          </label>
          <div className="picker-toolbar">
            <button onClick={() => onChange([])}>Todos</button>
            <button
              onClick={() => onChange([...new Set(visible.map((o) => o.key))])}
              disabled={!visible.length}
            >
              Selecionar resultados
            </button>
            <span>{value.length ? `${value.length} selecionados` : "Todos incluídos"}</span>
          </div>
          <div className="picker-options">
            {visible.map((o) => (
              <label key={o.key} className="picker-option">
                <input
                  type="checkbox"
                  aria-label={o.name}
                  checked={chosen.has(o.key)}
                  onChange={() => toggle(o.key)}
                />
                <span>
                  <b>{o.name}</b>
                  <small>
                    {o.group}
                    {!o.observed ? " · sem registros no período" : ""}
                  </small>
                </span>
                {chosen.has(o.key) && <Check size={13} />}
              </label>
            ))}
            {!visible.length && <p>Nenhuma situação encontrada.</p>}
          </div>
          <p className="picker-hint">
            Sem seleção específica = todos. O catálogo não gera horas: apenas registros da API
            entram nos cálculos.
          </p>
        </div>
      </details>
    </div>
  );
}
