import type { AnalysisData } from "../../api/services/analysis";
import { hms, localDate, number } from "../lib/format";

export function TurnChangeMethod({ data }: { data?: AnalysisData }) {
  const records = data?.records.filter((r) => r.situationKey === "TROCA DE TURNO/INSPECAO") ?? [];
  const original = records.reduce((sum, r) => sum + r.clippedSeconds, 0);
  const adjusted = records.reduce((sum, r) => sum + r.adjustedClippedSeconds, 0);
  const excluded = original - adjusted;
  const selected = data?.shiftAudit.mode === "adjusted" ? adjusted : original;
  const share = data?.totalSeconds ? (selected / data.totalSeconds) * 100 : 0;
  return (
    <div className="turn-change-method">
      <h3>Troca de turno/inspeção — o que corrigimos</h3>
      <p>
        Um equipamento pode continuar apontado como TROCA DE TURNO/INSPECAO mesmo fora do
        expediente. Corrigimos a contabilização gerencial desse tempo fora da jornada, não o
        registro de origem. Não zeramos toda a troca e não aplicamos um limite de minutos ou um
        percentual desejado: o tempo apontado dentro da jornada continua contando integralmente. O
        ajuste não comprova quanto tempo foi efetivamente gasto em inspeção ou troca de pessoas.
      </p>
      <ul>
        <li>
          <b>1. Recorte original:</b> para cada registro fechado, usamos a interseção entre seu
          início/fim GRM e o período filtrado. Em segundos: máximo de zero e de [menor entre fim do
          registro e fim do recorte − maior entre início do registro e início do recorte]. O dia
          atual termina no horário coberto pela última base, não às 24:00 nem em um horário futuro.
        </li>
        <li>
          <b>2. Jornada por equipamento:</b> inicialmente, seg–sex 07:00–18:00; sábado trabalhado
          07:00–16:00; noturno seg–qui 18:00–04:20 do dia seguinte e sexta 18:00–03:20 de sábado.
          Usamos a versão vigente na data. Diurno seg–sex é preservado mesmo sem evidência de
          operação; sábado e noturno dependem de participação individual.
        </li>
        <li>
          <b>3. Participação:</b> qualquer intervalo positivo de operação ou parada operacional do
          mesmo equipamento dentro do noturno ou do sábado comprova participação. Consultamos a base
          completa antes de todos os filtros de exibição. Manutenção de equipamento, AG MANUTENCAO e
          TROCA DE TURNO/INSPECAO não comprovam participação; MANUT DE SUMP/CANAL segue sua
          classificação operacional no catálogo. Não é uma verificação de efetivo.
        </li>
        <li>
          <b>4. Tempo mantido e desconto:</b> cruzamos cada intervalo de troca com as janelas
          preservadas e somamos os trechos de interseção sem duplicar janelas sobrepostas. Com
          participação noturna, mantemos também o intervalo entre o fim do diurno e o início da
          noite. Sem participação, mantemos somente o diurno. Desconsiderado = original no filtro −
          ajustado no filtro. Exemplo: troca de 00:00 a 09:00 em uma segunda-feira, na escala
          inicial, tem 9 h originais, 7 h desconsideradas e 2 h mantidas (07:00–09:00).
        </li>
        <li>
          <b>5. Por que ainda há troca:</b> todos os registros de troca dentro das janelas
          preservadas continuam somando, inclusive apontamentos longos. Um percentual remanescente
          elevado pode motivar revisão dos apontamentos no GRM; não é motivo para inventar um corte
          adicional. Fora do fim de semana, esse desconto é exclusivo da troca de turno. Do fim do
          sábado até segunda às 07:00, aplica-se também às demais paradas operacionais, exceto
          aguardando manutenção. Operação e manutenções permanecem integrais.
        </li>
        <li>
          <b>6. Percentual da distribuição:</b> horas-equipamento de troca no modo selecionado ÷
          horas-equipamento de todas as situações selecionadas no mesmo modo × 100. No Ajustado,
          numerador e denominador já incorporam os descontos. Não dividimos por 24 h, por tempo de
          calendário ou somente por horas de operação. Calculamos com segundos exatos e arredondamos
          apenas a exibição (duração: HH:mm:ss; percentual do gráfico: uma casa).
        </li>
        <li>
          <b>7. Provisório e pendente:</b> noite ou sábado ainda em andamento sem evidência têm
          desconto provisório, reavaliado com novos dados. Cobertura histórica incompleta ou
          situação desconhecida mantém a janela afetada como pendente, sem desconto definitivo por
          ausência. Domingo usa somente o intervalo configurado de sábado: se houver evidência nesse
          horário, a exceção vale só para aquele equipamento, sem liberar o dia inteiro.
        </li>
        <li>
          <b>8. Rastreabilidade:</b> o painel de jornada e o CSV permitem conferir por registro e
          equipamento o original, o desconto, o ajustado, os intervalos mantidos, a evidência e a
          versão da regra. Os horários, IDs, duração completa, contagem de apontamentos e média
          original GRM não são reescritos. A regra vale também para o histórico pesquisável.
        </li>
      </ul>
      {data && (
        <div className="audit-box">
          <h3>Conferência no filtro atual</h3>
          <p>
            Recorte: {localDate(data.begin)} até {localDate(data.finish)} (limite final exclusivo).
            Modo: <b>{data.shiftAudit.mode === "adjusted" ? "Ajustado" : "Original GRM"}</b>.
          </p>
          <p>
            Somente TROCA DE TURNO/INSPECAO em HH:mm:ss: original <b>{hms(original)}</b> −
            desconsiderado <b>{hms(excluded)}</b> = ajustado <b>{hms(adjusted)}</b>.
          </p>
          <p>
            Distribuição no modo selecionado: {hms(selected)} de troca ÷ {hms(data.totalSeconds)}{" "}
            totais × 100 = <b>{number(share)}%</b> (no gráfico: {number(share, 1)}%). As durações
            estão em HH:mm:ss; a divisão usa seus segundos exatos, não a escrita com dois-pontos.
            Filtros podem alterar o denominador; selecionando apenas troca, sua participação será
            100% quando houver tempo mantido.
          </p>
          <p>
            No recorte inteiro: desconto provisório{" "}
            {hms(data.shiftAudit.provisionalExcludedSeconds)}; tempo mantido por pendência{" "}
            {hms(data.shiftAudit.pendingSeconds)}. Valores do dia parcial podem mudar com novos
            registros fechados e evidências. Compare a mesma base e os mesmos filtros para conferir
            percentuais.
          </p>
        </div>
      )}
    </div>
  );
}
