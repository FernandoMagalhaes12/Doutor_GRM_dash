import { TRIP_MAX_DAYS } from "../../shared/trip-period";
import { WASTE_TRIP_VOLUME_M3 } from "../lib/trip-metrics";
import { Methodology, MethodTopic } from "./methodology";

export type TripMethodTopic = "cycle" | "volume";

export function TripMethod({ duplicates }: { duplicates: number | null }) {
  return (
    <Methodology id="trip-method">
      <MethodTopic title="Fonte, período e horários">
        <ul>
          <li>
            Fonte: relatório de viagens do GRM. O recorte usa a data e a hora de encerramento em
            horário de Brasília. Nos registros, a data e a hora são exibidas como recebidas.
          </li>
          <li>
            O período aceita até {TRIP_MAX_DAYS} dias corridos, com as duas datas inclusas, a partir
            de 2025 até hoje. O padrão é Últimos 7 dias.
          </li>
          <li>
            Sem hora inicial ou final, não há restrição daquele lado. Os minutos inicial e final são
            inclusos. Quando a hora final é anterior à inicial, o recorte cruza a meia-noite e é
            contínuo entre a data/hora inicial e a final. Em uma única data histórica, a janela
            avança até a manhã do dia seguinte; se a data for hoje, não consulta o futuro.
          </li>
          <li>
            Viagens sem data válida ficam fora do recorte. Viagens sem hora válida não aparecem nos
            gráficos horários nem nos recortes com filtro de hora.
          </li>
        </ul>
      </MethodTopic>
      <MethodTopic title="Contagens, média diária e gráficos">
        <ul>
          <li>
            Total de viagens = número de IDs únicos do GRM no recorte. Para IDs repetidos,
            conserva-se a primeira ocorrência recebida. Os registros são ordenados do encerramento
            mais recente ao mais antigo.
          </li>
          <li>
            Média por dia = total de viagens filtradas ÷ número de dias da série diária, incluindo
            dias sem viagens. Na versão atual, a série e a matriz diárias mostram até os sete
            primeiros dias. Acima de sete dias, a média exibida não é a média do período completo.
          </li>
          <li>
            Os gráficos por hora agrupam os encerramentos na mesma faixa horária entre as datas
            selecionadas. A participação de cada grupo é sua contagem ÷ total usado no gráfico ×
            100.
          </li>
          <li>
            Caminhões com viagens contam tags de transporte distintas e informadas; equipamentos de
            carga não entram. Frentes com viagens contam origens executadas distintas. Um caminhão
            pode aparecer em mais de uma frente.
          </li>
        </ul>
      </MethodTopic>
      <MethodTopic id="trip-method-cycle" title="Ciclo médio com filas">
        <ul>
          <li>
            Ciclo de uma viagem = soma de oito etapas do GRM: deslocamento vazio e carregado, carga
            e descarga, manobras de carga e descarga, e filas de carga e descarga.
          </li>
          <li>
            Ciclo médio = soma dos ciclos válidos ÷ número de viagens com as oito durações válidas.
            Uma etapa igual a zero é válida. Etapas ausentes ou inválidas excluem a viagem da média,
            não da contagem.
          </li>
          <li>O intervalo entre encerramentos não é usado para estimar o ciclo.</li>
        </ul>
      </MethodTopic>
      <MethodTopic id="trip-method-volume" title="Volume estimado de estéril comum">
        <ul>
          <li>
            Volume estimado (m³) = viagens únicas de estéril comum × {WASTE_TRIP_VOLUME_M3}{" "}
            m³/viagem.
          </li>
          <li>
            Inclui Material Estéril comum ou Material WASTE/Estéril com Litologia Estéril comum,
            conforme a classificação do relatório.
          </li>
          <li>
            O resultado é uma estimativa, não uma medição de carga. Os gráficos aplicam a mesma
            fórmula por data ou faixa de encerramento.
          </li>
        </ul>
      </MethodTopic>
      <MethodTopic title="Frentes, rotas, classificação e códigos GRM">
        <ul>
          <li>
            <code>executedSource</code> é a origem executada (frente); <code>executedDestiny</code>{" "}
            é o destino executado. Rotas por frente mostram pares de viagens encerradas, não a lista
            de fluxos ativos ou planejados.
          </li>
          <li>
            <code>transportTag</code> identifica o caminhão e <code>transportModel</code> identifica
            o modelo informado pelo GRM.
          </li>
          <li>
            <code>materialType</code> e <code>lithology</code> são avaliados separadamente. Se um
            campo faltar, Miguel Congo recebe Estéril comum; em Pátio 2, usa-se o nome após o hífen
            da origem. Se não houver regra aplicável, fica Não informado. A classificação não
            reescreve a origem nem os dados do GRM.
          </li>
          <li>
            Nos filtros múltiplos, basta corresponder a uma opção do mesmo campo, mas é preciso
            atender a todos os campos ativos. Indicadores, gráficos e registros partem do mesmo
            recorte.
          </li>
        </ul>
      </MethodTopic>
      <MethodTopic title="Auditoria da última base">
        <p>
          {duplicates === null
            ? "Sem relatório GRM para este período."
            : `${duplicates.toLocaleString("pt-BR")} registros com ID repetido desconsiderados na base deste período.`}
        </p>
      </MethodTopic>
    </Methodology>
  );
}
