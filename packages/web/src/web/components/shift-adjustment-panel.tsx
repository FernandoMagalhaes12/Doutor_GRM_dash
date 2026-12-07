import { useEffect, useState } from "react";
import { ChevronDown, SlidersHorizontal, ShieldCheck } from "lucide-react";
import type { AnalysisData } from "../../api/services/analysis";
import { DEFAULT_POLICY, policyOn, type ShiftPolicy } from "../../api/services/shift-policy";
import { useSaveShiftSettings, useShiftSettings } from "../queries/dashboard";
import { dateLabel, hms, localDate, today } from "../lib/format";

export function ShiftAdjustmentPanel({
  data,
  mode,
  onMode,
  ready,
}: {
  data?: AnalysisData;
  mode: "original" | "adjusted";
  onMode: (mode: "original" | "adjusted") => void;
  ready: boolean;
}) {
  const [tab, setTab] = useState<"daily" | "sessions">("daily"),
    [page, setPage] = useState(0),
    [equipment, setEquipment] = useState("");
  const audit = data?.shiftAudit;
  const rows = (tab === "daily" ? audit?.daily : audit?.sessions) ?? [];
  const filtered = rows.filter((row) => !equipment || row.tag === equipment);
  const pages = Math.max(1, Math.ceil(filtered.length / 20)),
    p = Math.min(page, pages - 1);
  useEffect(() => setPage(0), [tab, equipment, data?.begin, data?.finish]);
  return (
    <section className="panel shift-adjustment" id="shift-adjustment">
      <div className="section-row">
        <div>
          <h2>Tempo dentro da jornada</h2>
        </div>
        <div className="tabs" aria-label="Base de contagem">
          <button
            className={mode === "adjusted" ? "active" : ""}
            aria-pressed={mode === "adjusted"}
            onClick={() => onMode("adjusted")}
          >
            Ajustado
          </button>
          <button
            className={mode === "original" ? "active" : ""}
            aria-pressed={mode === "original"}
            onClick={() => onMode("original")}
          >
            Original GRM
          </button>
        </div>
      </div>
      <div className="shift-comparison">
        <div>
          <small>Original GRM</small>
          <b data-testid="shift-original">{ready && audit ? hms(audit.originalSeconds) : "—"}</b>
        </div>
        <div>
          <small>Desconsiderado</small>
          <b data-testid="shift-excluded">{ready && audit ? hms(audit.excludedSeconds) : "—"}</b>
        </div>
        <div>
          <small>Ajustado</small>
          <b data-testid="shift-adjusted">{ready && audit ? hms(audit.adjustedSeconds) : "—"}</b>
        </div>
      </div>
      {ready && audit && (
        <>
          {(audit.provisionalExcludedSeconds > 0 ||
            audit.sessions.some((s) => s.state === "Provisório")) && (
            <p className="shift-warning">
              Desconto provisório: {hms(audit.provisionalExcludedSeconds)}
            </p>
          )}
          {audit.pendingSeconds > 0 && (
            <p className="shift-warning">
              Cobertura ou classificação pendente: {hms(audit.pendingSeconds)} mantidos
            </p>
          )}
          <details className="shift-details">
            <summary>
              <ShieldCheck size={17} /> Conferir descontos e participação por equipamento{" "}
              <ChevronDown size={16} />
            </summary>
            {audit.sessions.some((s) => s.kind === "Domingo" && s.state === "Confirmado") && (
              <p className="shift-warning">
                Há participação confirmada em domingo. A exceção vale só para cada equipamento
                confirmado e dentro do horário configurado de sábado aplicado ao domingo.
              </p>
            )}
            <div className="shift-audit-controls">
              <div className="tabs">
                <button className={tab === "daily" ? "active" : ""} onClick={() => setTab("daily")}>
                  Descontos diários
                </button>
                <button
                  className={tab === "sessions" ? "active" : ""}
                  onClick={() => setTab("sessions")}
                >
                  Participação nos turnos
                </button>
              </div>
              <label>
                Equipamento na auditoria
                <select
                  aria-label="Equipamento na auditoria"
                  value={equipment}
                  onChange={(e) => setEquipment(e.target.value)}
                >
                  <option value="">Todos</option>
                  {[
                    ...new Set(
                      [...(audit.daily ?? []), ...(audit.sessions ?? [])].map((s) => s.tag),
                    ),
                  ]
                    .sort()
                    .map((tag) => (
                      <option key={tag}>{tag}</option>
                    ))}
                </select>
              </label>
            </div>
            <div className="table-scroll">
              <table>
                <thead>
                  {tab === "daily" ? (
                    <tr>
                      <th>Data</th>
                      <th>Equipamento</th>
                      <th>Troca original</th>
                      <th>Desconsiderado</th>
                      <th>Troca ajustada</th>
                    </tr>
                  ) : (
                    <tr>
                      <th>Data de início</th>
                      <th>Equipamento</th>
                      <th>Jornada</th>
                      <th>Janela de comprovação</th>
                      <th>Classificação</th>
                      <th>Primeira evidência</th>
                      <th>Versão</th>
                    </tr>
                  )}
                </thead>
                <tbody>
                  {tab === "daily"
                    ? audit.daily
                        .filter((r) => !equipment || r.tag === equipment)
                        .slice(p * 20, p * 20 + 20)
                        .map((r) => (
                          <tr key={r.tag + r.date}>
                            <td>{dateLabel(r.date)}</td>
                            <td>{r.tag}</td>
                            <td>{hms(r.originalSeconds)}</td>
                            <td>{hms(r.excludedSeconds)}</td>
                            <td>{hms(r.adjustedSeconds)}</td>
                          </tr>
                        ))
                    : audit.sessions
                        .filter((r) => !equipment || r.tag === equipment)
                        .slice(p * 20, p * 20 + 20)
                        .map((r) => (
                          <tr key={r.tag + r.date + r.kind}>
                            <td>{dateLabel(r.date)}</td>
                            <td>{r.tag}</td>
                            <td>{r.kind}</td>
                            <td>
                              {localDate(r.evidenceStart)}
                              <small>→ {localDate(r.end)}</small>
                            </td>
                            <td>{r.state}</td>
                            <td>
                              {r.evidenceId ? (
                                <>
                                  <b>ID {r.evidenceId}</b>
                                  <small>
                                    {r.evidenceReason} · {localDate(r.evidenceAt!)}
                                  </small>
                                </>
                              ) : (
                                "Sem evidência válida nesta base"
                              )}
                            </td>
                            <td>
                              <small>{r.policyId}</small>
                            </td>
                          </tr>
                        ))}
                </tbody>
              </table>
            </div>
            {!filtered.length && (
              <p className="managerial-sub">Sem registros de troca de turno nessa seleção.</p>
            )}
            <div className="pagination">
              <small>{filtered.length} linhas · 20 por página</small>
              <div>
                <button
                  className="icon-button"
                  aria-label="Auditoria anterior"
                  disabled={!p}
                  onClick={() => setPage(p - 1)}
                >
                  ‹
                </button>
                <span>
                  {p + 1} / {pages}
                </span>
                <button
                  className="icon-button"
                  aria-label="Próxima auditoria"
                  disabled={p >= pages - 1}
                  onClick={() => setPage(p + 1)}
                >
                  ›
                </button>
              </div>
            </div>
          </details>
        </>
      )}
      <ShiftPolicySettings />
    </section>
  );
}
function ShiftPolicySettings() {
  const settings = useShiftSettings(),
    save = useSaveShiftSettings();
  const [form, setForm] = useState<ShiftPolicy>(DEFAULT_POLICY),
    [message, setMessage] = useState("");
  useEffect(() => {
    if (settings.data) setForm(policyOn(today(), settings.data.versions));
  }, [settings.data]);
  const fields = [
    ["dayStart", "Entrada diurno seg–sex"],
    ["dayEnd", "Saída diurno seg–sex"],
    ["saturdayStart", "Entrada sábado"],
    ["saturdayEnd", "Saída sábado"],
    ["nightStart", "Entrada noturno"],
    ["nightEndMonThu", "Saída noturno seg–qui"],
    ["nightEndFri", "Saída noturno sexta"],
  ] as const;
  return (
    <details className="shift-details policy-details">
      <summary>
        <SlidersHorizontal size={17} /> Parâmetros de jornada e histórico de versões{" "}
        <ChevronDown size={16} />
      </summary>
      <p className="managerial-sub">
        A configuração inicial vale para todo o histórico pesquisável. Para uma mudança de escala,
        salve uma nova versão com a data em que ela passa a valer. Versões antigas e registros GRM
        não são apagados; nova versão na mesma vigência recalcula esse período.
      </p>
      {settings.isLoading ? (
        <p>Carregando parâmetros…</p>
      ) : settings.error ? (
        <p role="alert">Falha ao carregar parâmetros: {settings.error.message}</p>
      ) : (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setMessage("");
            if (!settings.data) return;
            try {
              await save.mutateAsync({
                policy: {
                  effectiveFrom: form.effectiveFrom,
                  dayStart: form.dayStart,
                  dayEnd: form.dayEnd,
                  saturdayStart: form.saturdayStart,
                  saturdayEnd: form.saturdayEnd,
                  saturdayEnabled: form.saturdayEnabled,
                  nightStart: form.nightStart,
                  nightEndMonThu: form.nightEndMonThu,
                  nightEndFri: form.nightEndFri,
                  nightEnabled: form.nightEnabled,
                },
                expectedRevision: settings.data.revision,
              });
              setMessage("Nova versão salva. A análise foi recalculada; o GRM permanece intacto.");
            } catch {
              /* mutation error is rendered below */
            }
          }}
        >
          <div className="policy-grid">
            <label>
              Vigência a partir de
              <input
                aria-label="Vigência da jornada"
                type="date"
                min="2025-01-01"
                required
                value={form.effectiveFrom}
                onChange={(e) => setForm({ ...form, effectiveFrom: e.target.value })}
              />
            </label>
            {fields.map(([key, label]) => (
              <label key={key}>
                {label}
                <input
                  aria-label={label}
                  type="time"
                  required
                  value={form[key]}
                  onChange={(e) => setForm({ ...form, [key]: e.target.value })}
                />
              </label>
            ))}
          </div>
          <div className="policy-options">
            <label>
              <input
                aria-label="Sábado condicionado a apontamentos"
                type="checkbox"
                checked={form.saturdayEnabled}
                onChange={(e) => setForm({ ...form, saturdayEnabled: e.target.checked })}
              />{" "}
              Sábado condicionado a apontamentos do equipamento
            </label>
            <label>
              <input
                aria-label="Escala noturna seg–sex"
                type="checkbox"
                checked={form.nightEnabled}
                onChange={(e) => setForm({ ...form, nightEnabled: e.target.checked })}
              />{" "}
              Escala noturna seg–sex
            </label>
          </div>
          <p className="managerial-sub">
            Domingo usa os horários configurados de sábado somente para a exceção por equipamento.
            Horários em Brasília; a saída noturna é sempre na madrugada seguinte.
          </p>
          <button type="submit" className="primary" disabled={save.isPending}>
            {save.isPending ? "Salvando e recalculando…" : "Salvar nova versão de jornada"}
          </button>
          {save.error && (
            <p className="shift-warning" role="alert">
              Não foi possível salvar: {save.error.message}
            </p>
          )}
          {message && <output className="policy-saved">{message}</output>}
        </form>
      )}
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Vigência</th>
              <th>Diurno</th>
              <th>Sábado</th>
              <th>Noturno seg–qui / sex</th>
              <th>Salva em</th>
              <th>Versão</th>
            </tr>
          </thead>
          <tbody>
            {settings.data?.versions.map((p) => (
              <tr key={p.id}>
                <td>{dateLabel(p.effectiveFrom)}</td>
                <td>
                  {p.dayStart}–{p.dayEnd}
                </td>
                <td>
                  {p.saturdayEnabled
                    ? `${p.saturdayStart}–${p.saturdayEnd} · por evidência`
                    : "Sem jornada"}
                </td>
                <td>
                  {p.nightEnabled
                    ? `${p.nightStart}–${p.nightEndMonThu} / ${p.nightEndFri}`
                    : "Sem noturno"}
                </td>
                <td>{p.createdAt ? localDate(p.createdAt) : "Inicial · todo histórico"}</td>
                <td>
                  <small>{p.id}</small>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
