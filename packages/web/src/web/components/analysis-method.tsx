import type { client } from "../lib/api";
import { localDate, number } from "../lib/format";
import { Methodology, MethodTopic } from "./methodology";
import { TurnChangeMethod } from "./turn-change-method";

type Payload = Awaited<ReturnType<typeof client.dashboard.analysis>>;

export function AnalysisMethod({ payload }: { payload?: Payload }) {
  return (
    <Methodology id="method">
      <MethodTopic title="Duração, calendário e métricas GRM">
        <ul>
          <li>
            Durações exibidas em horas:minutos:segundos (HH:mm:ss), com horas acumuladas sem
            reiniciar após 24 h. Exemplo: 204:48:51 significa 204 horas, 48 minutos e 51 segundos,
            não 204 horas e 81 minutos. Médias são arredondadas ao segundo somente na exibição.
            Percentuais continuam calculados com os segundos exatos; CSV técnico conserva segundos e
            horas decimais para análise, sem alterar a base.
          </li>
          <li>
            Duração exata de cada registro = fim − início, com precisão de 1 segundo. Início e fim
            da API permanecem disponíveis na tabela e no CSV; não usar logDuration arredondado.
          </li>
          <li>
            Horas-equipamento somam a duração dos registros fechados no filtro. Intervalos são
            cortados ao recorte e divididos nas meias-noites de America/Sao_Paulo. Consultas em
            instantes UTC internamente. O relatório GRM codifica o relógio local da obra nos
            timestamps numéricos; a integração decodifica esse relógio uma única vez para exibir o
            mesmo início/fim do GRM. Valores numéricos brutos são preservados no CSV.
          </li>
          <li>
            Calendário é a união dos intervalos selecionados, inclusive entre equipamentos e
            categorias. Não somar as uniões das situações. Não representa paralisação de toda a
            obra. Exemplo: 2 equipamentos × 1 hora simultânea = 2 horas-equipamento, mas 1 hora de
            calendário.
          </li>
          <li>
            Apontamentos contam registros fechados iniciados no período. Média por apontamento usa a
            duração completa desses registros, inclusive o trecho além da borda final, quando já
            fechado. Registros abertos não entram em durações, contagem de apontamentos ou média e
            são contabilizados separadamente. Fórmula da média = soma das durações completas ÷
            número de apontamentos fechados iniciados no período.
          </li>
        </ul>
      </MethodTopic>
      <MethodTopic title="Jornada, fim de semana e participação">
        <ul>
          <li>
            O modo Ajustado desconta TROCA DE TURNO/INSPECAO fora da jornada e as demais paradas
            operacionais elegíveis no fim de semana. Original = ajustado + desconsiderado.
            Apontamentos e média continuam originais GRM; não são criados eventos nas entradas e
            saídas de jornada. Calendário ajustado é a união dos intervalos mantidos, não a
            subtração de horas-equipamento. Gráficos, ranking e tabelas de tempo seguem o modo
            selecionado. Operação permanece integral.
          </li>
          <li>
            Participação no noturno, sábado e domingo é identificada na base completa antes dos
            filtros por situação, categoria, turno e estado. Valem situações de operação e parada
            operacional, exceto manutenção, AG MANUTENCAO e a própria troca de turno. Manutenção e
            aguardando manutenção mantêm suas horas integrais. Situação não catalogada não comprova
            participação. Evidência de apontamento não comprova a quantidade de pessoas ou
            produtividade.
          </li>
          <li>
            Noite pertence ao dia em que começa: seg–qui 18:00–04:20 e sexta 18:00–03:20
            inicialmente. Com participação, preservar troca entre saída do diurno e entrada do
            noturno; excluir apenas o período fora das jornadas. Sem participação, preservar diurno
            e excluir noite. Sábado exige evidência por equipamento dentro da janela diurna
            configurada. Do fim do sábado até segunda às 07:00, as paradas operacionais elegíveis só
            são mantidas na janela de domingo (mesmos horários de sábado), com evidência nessa
            janela para o próprio equipamento, ressalvada a cobertura pendente.
          </li>
          <li>
            A ausência em turno ainda em andamento gera classificação e desconto provisórios,
            recalculados com novos dados. Ausência em janela histórica incompleta ou com situações
            não catalogadas gera pendência sem desconto definitivo dessa janela. O último noturno
            pode extrapolar o fim da consulta; essa limitação é explícita na auditoria. O desconto
            provisório pode diminuir à medida que surgem novos registros de participação.
          </li>
          <li>
            Jornadas são editáveis e versionadas por data de vigência; a regra inicial aplica-se a
            todo o histórico pesquisável. Nova versão não apaga versões anteriores nem altera
            snapshots GRM. CSV mantém segundos e timestamps originais e acrescenta ajuste, desconto,
            intervalos mantidos, classificação e versões dos parâmetros.
          </li>
        </ul>
      </MethodTopic>
      <MethodTopic title="Troca de turno e inspeção">
        <TurnChangeMethod data={payload?.data} />
      </MethodTopic>
      <MethodTopic title="Gráficos, ranking e filtros">
        <ul>
          <li>
            Mesmos filtros de data, situações, categoria, equipamento, turno e estado operacional
            são aplicados a KPIs, gráficos, tabelas, ranking e CSV. A busca textual da tabela é
            local e não altera os indicadores nem o CSV do recorte.
          </li>
          <li>
            Participação e Pareto têm como denominador as horas apontadas na seleção. Não inferir
            disponibilidade, utilização, produtividade ou causalidade sem exposição e critérios
            adicionais.
          </li>
          <li>
            A evolução diária mostra uma série por situação até seis situações; acima disso, mostra
            as cinco com mais horas e agrupa as demais. No Pareto, as barras são horas-equipamento e
            a linha é o percentual acumulado das até oito principais situações e do grupo das
            demais, quando houver.
          </li>
          <li>
            A distribuição mostra categorias; selecionar uma categoria detalha suas situações e
            filtra o painel. As fatias usam as horas da seleção exibida, não as horas do relógio. O
            ranking mostra até oito equipamentos por horas acumuladas, sem normalização pela
            exposição. Os cards mostram até seis situações por página, ordenadas por horas.
          </li>
          <li>
            O dia atual é parcial até a última cobertura da base. Queda no dia parcial não comprova
            melhoria; ausência de registro não comprova ausência de atividade.
          </li>
        </ul>
      </MethodTopic>
      <MethodTopic title="Catálogo e códigos operacionais">
        <ul>
          <li>
            77 nomes ativos fornecidos em ativos.csv: 27 operação, 46 parada operacional, 2
            manutenção corretiva e 2 preventiva. O arquivo é apenas classificação; todas as durações
            vêm da API GRM.
          </li>
          <li>
            Correspondência determinística por nome, normalizando caixa, acentos e espaços; as
            anotações de códigos 2911/7013 do catálogo são aliases explícitos. Não há classificação
            por semelhança ou por palavras como “manutenção”.
          </li>
          <li>
            Na análise, AG MANUTENCAO integra Manutenção como “Aguardando manutenção”, separada de
            preventiva e corretiva, e não entra em Parada Operacional. O nome e o estado operacional
            da API não mudam; o estado continua disponível como filtro. Situações desconhecidas
            aparecem como “Não catalogado”, sem perda silenciosa.
          </li>
        </ul>
      </MethodTopic>
      <MethodTopic title="Fonte, integração e cobertura">
        <ul>
          <li>
            Duplicatas idênticas por ID e intervalo entram uma vez; segmentos consecutivos são
            preservados. Datas inválidas, horários futuros e segmentos divergentes/sobrepostos do
            mesmo ID bloqueiam a resposta.
          </li>
          <li>
            A consulta inclui um dia anterior para cruzamentos. Extras sem interseção são excluídos
            e auditados. A cobertura de episódios mais antigos precisa de confirmação pelo provedor.
          </li>
          <li>
            O limite de 31 dias inclusivos é preventivo da aplicação, para controlar volume e tempo
            de processamento; não é uma confirmação do teto oficial do GRM. Quando o dia anterior
            torna a janela técnica maior, ela é dividida em partes menores, com uma chamada por
            intervalo global de 60 s. Os indicadores só usam o período completo reconciliado. Bases
            mensais históricas são revalidadas a cada 15 minutos enquanto o painel está aberto;
            períodos que incluem hoje mantêm atualização do trecho atual.
          </li>
          <li>
            API, token, login restrito, sessão de 8 horas, cache e trava global preservados.
            Atualização a cada 60 segundos com o painel aberto; Retry-After e recuo progressivo em
            falhas. Com uma base completa já validada, a revalidação pode terminar em segundo plano
            sem bloquear os filtros; a primeira carga continua aguardando a validação integral.
            Durante a atualização, uma checagem leve de metadados a cada 2 s detecta o término e
            carrega a base completa sem esperar o próximo ciclo de 60 s; essa checagem não consulta
            o provedor nem aumenta a frequência GRM. Consultas recentes da mesma seleção são
            reutilizadas por até 15 s. Sem rotina autônoma com o painel fechado.
          </li>
          <li>
            Última base válida é preservada em falhas ou respostas vazias inesperadas. Nenhuma
            referência de teste é publicada como dado real. Senha e token permanecem no servidor.
          </li>
        </ul>
      </MethodTopic>
      <MethodTopic title="Auditoria da última base">
        <div className="audit-box">
          {payload?.audit ? (
            <>
              <p>
                {payload.sync.totalParts > 1 ? "Registros usados na conciliação" : "Recebidos"}:{" "}
                {number(payload.audit.received, 0)} · Segmentos únicos:{" "}
                {number(payload.audit.unique, 0)} · Duplicatas removidas: {payload.audit.duplicates}{" "}
                · Abertos na base: {payload.audit.open}
              </p>
              <p>
                Na janela técnica: {number(payload.audit.accepted ?? payload.audit.unique, 0)} ·
                Extras excluídos: {number(payload.audit.outsideQuery ?? 0, 0)} · Cruzam início/fim:{" "}
                {payload.audit.crossingBegin ?? 0}/{payload.audit.crossingEnd ?? 0}
              </p>
            </>
          ) : (
            <p>Sem base real validada.</p>
          )}
          {payload?.query && (
            <p>
              Consulta UTC: {payload.query.begin} → {payload.query.end}
            </p>
          )}
          {payload && payload.sync.totalParts > 1 && (
            <p>
              Base consolidada de {payload.sync.totalParts} partes. Os números acima auditam a
              conciliação dos registros aceitos em cada parte, após excluir extras das consultas;
              não são a soma bruta de todas as linhas recebidas do provedor.
            </p>
          )}
          {payload && (
            <p>
              No filtro: {payload.data.records.length} registros fechados com tempo ·{" "}
              {payload.data.open} abertos · {payload.data.unknownRecords} registros não catalogados.
              Último início selecionado:{" "}
              {payload.data.lastEvent ? localDate(payload.data.lastEvent) : "Não disponível"}.
            </p>
          )}
          <p>
            Fonte: API GRM. Visão de filas preservada; Excel/CSV e dashboard do Momento 1 não foram
            alterados.
          </p>
          <p>{payload?.sync.comparison ?? "Comparação das fontes API/CSV pendente."}</p>
        </div>
      </MethodTopic>
    </Methodology>
  );
}
