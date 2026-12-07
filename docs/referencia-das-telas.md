# Referência das telas e dos indicadores

Use este guia para identificar o que cada tela mostra, quais ações mudam o recorte e por que dois totais podem diferir. As seções seguem a ordem dos menus laterais. Para um roteiro de trabalho, veja o [manual de uso](uso.md).

## Acesso e seleção do módulo

| Área | Conteúdo e ação |
| --- | --- |
| Login | Conta provisionada pela administração. Não há cadastro público. |
| Central de operações | **Todos os apontamentos** abre o controle de tempo e situações. **Relatório de Viagens** abre a análise de viagens encerradas. |
| Menu lateral | Em Apontamentos, os itens levam às seções do painel e à metodologia. Em Viagens, selecionam a visão exibida. **Sair do painel** encerra a sessão. |

## Apontamentos

### Filtros, atualização e jornada

| Controle | Como ler e usar |
| --- | --- |
| Data inicial e final | Dias inclusivos em Brasília; até 31, desde janeiro de 2025 até hoje. O padrão é do primeiro dia do mês até hoje. A marca **Hoje parcial** identifica um dia ainda em andamento. |
| Categoria, situações, equipamento, turno e estado operacional API | A categoria segue o catálogo do painel; o estado é um campo recebido da API. Pode-se selecionar mais de uma situação. Os controles refinam a mesma análise; **Restaurar filtros** retoma o recorte padrão. |
| Sincronização | **Validando com o GRM** é diferente de **Carregando base validada**. **API conectada** indica validação e carregamento compatíveis. Em falha, pode permanecer a última base válida; sem base, não interprete `—` como zero. |
| Tempo dentro da jornada | **Ajustado** considera as regras de jornada; **Original GRM** mantém o tempo original dentro do filtro. A troca de modo não regrava o GRM nem muda a contagem e a média original. |
| Auditoria da jornada | Consulte por equipamento as trocas originais, descontadas e ajustadas. As linhas de evidência mostram janela, classificação, primeira evidência e versão; um desconto provisório pode ser revisto, e uma pendência pode manter tempo sem ajuste. |
| Configuração da jornada | A configuração indica vigência e horários e permite salvar uma nova versão. O histórico mostra as versões anteriores. Alterar a vigência pode recalcular períodos históricos no modo **Ajustado**; antes de salvar, valide a escala com o responsável e compare os dois modos. |

### Visão geral

| Indicador ou bloco | O que significa |
| --- | --- |
| Horas-equipamento | Soma das durações consideradas no intervalo para os equipamentos selecionados. Pode exceder o relógio quando há eventos simultâneos. |
| Tempo de calendário | União dos intervalos considerados: um minuto sobreposto entra uma vez. Não some os calendários de situações ou categorias para obter o total. |
| Apontamentos GRM no período | Conta apontamentos fechados com **início** no período. Um registro iniciado antes pode contribuir com tempo dentro do recorte sem aumentar a contagem. |
| Média original GRM / apontamento | Soma das durações originais completas dos fechados iniciados no período, dividida pela contagem desses registros. Sem denominador, aparece `—`. |
| Evolução diária | Alterne entre **h-eq**, **Calendário** e **Apontamentos**. A curva muda de métrica, mas o modo Original/Ajustado é escolhido no painel de jornada. |
| Distribuição, categorias e Pareto | A distribuição permite abrir as situações de uma categoria e filtrar o painel. Os resumos mostram a participação em horas-equipamento; o Pareto destaca até oito situações e agrupa o restante. |
| Destaques de cobertura | Pico diário em horas-equipamento, registros fechados no recorte, abertos, não catalogados e dias sem apontamentos fechados. Nenhum desses avisos, isoladamente, prova ausência de trabalho. |

**Exemplo fictício:** dois registros fechados começam às `08:00` e às `08:30`, com fim às `09:00` e às `09:30`. No modo original, se ambos estiverem integralmente no recorte, a soma é `02:00:00`, o calendário é `01:30:00`, a contagem é 2 e a média original é `01:00:00`.

### Por situação

| Conteúdo | Como usar |
| --- | --- |
| Cartões de situação | Veja tendência diária, categoria do catálogo, média original e pico de horas-equipamento. Use a paginação para outras situações e **Analisar somente este apontamento** para aplicar a seleção. |
| Resumo por situação | Compare duração, quantidade, média original, calendário e participação. O total de calendário no rodapé é uma união calculada, não a soma das linhas. |

### Dados diários

| Conteúdo | Como usar |
| --- | --- |
| Apontamentos por dia | Cada série mostra horas-equipamento e contagem por data, com um total da seleção. Tempo e contagem têm critérios diferentes para um evento que atravessa a meia-noite. |
| Tempo de calendário por dia | Compare as uniões diárias de cada série e a união selecionada. Não some séries simultâneas. Compare dias completos separadamente do dia atual. |

### Equipamentos

| Conteúdo | Como usar |
| --- | --- |
| Ranking por horas-equipamento | Mostra até oito equipamentos, com horas e quantidade. Clique em um equipamento para aplicar o filtro. A posição indica o maior tempo no recorte, não maior produtividade ou disponibilidade. |

### Apontamentos

| Conteúdo | Como usar |
| --- | --- |
| Identificação do registro | ID GRM, equipamento, estado/apontamento, categoria, início e fim em Brasília, turno e local. A tabela indica quando o início ficou fora do recorte. |
| Colunas de tempo | **Duração original GRM** é a duração completa. **Original no filtro** é o trecho no período, antes dos descontos; **Desconsiderado** é o trecho subtraído; **Ajustado no filtro** é o que resta. **Tempo da análise** usa o modo selecionado. O critério mostra a situação do ajuste. |
| Busca e paginação | **Buscar nesta tabela** procura por ID e campos descritivos como equipamento, situação, estado, turno e local. A busca e a página (25 linhas por vez) não alteram os indicadores nem a exportação. |
| Exportar CSV | A ação no cabeçalho exporta os registros do recorte do painel, não só os visíveis. Inclui carimbos de tempo técnicos, segundos, valores originais e ajustados, descontos e revisão. Ao importar, preserve IDs como texto e durações como valores que podem ultrapassar 24 h. |

### Metodologia de Apontamentos

Explica fonte, catálogo, intervalos em Brasília, diferença entre horas-equipamento e calendário, contagem por início, média original, cobertura e jornada. Consulte também a identificação da política e os critérios de evidência antes de comparar valores publicados com mapas de turno. A regra ajustada é uma camada sobre a base GRM, não uma edição do apontamento.

- As durações usam `fim − início`, com precisão de segundos. Abertos são contabilizados à parte e não entram em duração, contagem ou média. As horas dividem-se pela meia-noite de Brasília; segundos e carimbos brutos ficam no CSV.
- O ajuste desconta trechos elegíveis de troca de turno/inspeção fora da jornada e de outras paradas operacionais no fim de semana. Operação, manutenção e aguardando manutenção mantêm as horas integrais. Para o tempo recortado, **original = ajustado + desconsiderado**.
- A participação é avaliada por equipamento na base antes dos filtros por situação, categoria, turno e estado. A escala inicial noturna é `18:00–04:20` de segunda a quinta e `18:00–03:20` na sexta, com a madrugada ligada ao dia de início. Janelas de fim de semana dependem de evidência e vigência. Turno em andamento pode gerar desconto provisório; cobertura incompleta ou classe desconhecida pode gerar pendência sem desconto definitivo.

## Viagens

### Período e filtros operacionais

| Controle | Como ler e usar |
| --- | --- |
| Data inicial e final, Últimos 7 dias | O recorte usa **encerramento** em Brasília. Aceita até 32 dias inclusivos, desde janeiro de 2025 até hoje. **Últimos 7 dias** volta ao período padrão. |
| Frente · origem executada, Destino executado, Modelo do caminhão | São multisseleções. Basta uma opção de cada campo, mas a viagem deve corresponder a todos os campos ativos. |
| Caminhão, Turno GRM, Litologia | Refinam a mesma base, junto aos demais filtros. Caminhão é a tag de transporte, não o equipamento de carga. Material aparece nos registros, mas não há seletor separado para ele. |
| Horário de encerramento | As pontas são inclusivas. Sem uma das horas, aquele lado fica aberto. Quando a hora final é menor que a inicial, a janela noturna é contínua; em uma única data histórica, avança para a manhã seguinte. Hoje não consulta o futuro. |
| Última viagem e status | Confira caminhão, encerramento e frente da última viagem no recorte quando disponíveis. Compare com o estado da consulta; uma base histórica não é um painel ao vivo. |
| Limpar filtros | Remove refinamentos operacionais, sem voltar o período ao padrão. Alguns cartões, gráficos e tabelas já preenchem filtros ao navegar. |

### Visão geral

| Indicador ou bloco | O que significa |
| --- | --- |
| Total de viagens | Quantidade de IDs GRM únicos após aplicar o recorte. Para ID repetido, conserva-se a primeira ocorrência recebida. |
| Média por dia | Total filtrado dividido pelos dias da série, inclusive dias vazios. **A série está limitada aos sete primeiros dias**: acima de sete, esse quociente não é a média do período inteiro. |
| Frentes e caminhões com viagens | Origens executadas e tags de transporte distintas, respectivamente. Um caminhão pode operar em mais de uma frente; somar as contagens de cada frente pode duplicá-lo. |
| Ciclo médio com filas | Média entre viagens com as oito etapas válidas; a cobertura acompanha o indicador. As etapas são deslocamento vazio/carregado, carga/descarga, manobras de carga/descarga e filas de carga/descarga. Zero é válido. Não se usa o tempo entre dois encerramentos. |
| Gráficos e rankings | Veja viagens por dia e por hora, distribuição por litologia, viagens por frente e ranking de caminhões. A distribuição horária agrega a mesma faixa de encerramento entre os dias; registros sem hora válida não entram nesse gráfico. |

**Exemplo fictício:** três viagens no recorte com ciclos `00:12:00`, `00:18:00` e `—` dão 3 viagens, 2 ciclos válidos e uma média de `00:15:00`.

### Por frente

| Conteúdo | Como usar |
| --- | --- |
| Rotas por frente | Agrupa pares **origem executada → destino executado** com viagens encerradas. Não representa rotas ativas ou planejadas. Clique em uma rota para abrir **Registros** com origem e destino aplicados. |
| Desempenho por frente | Compara viagens, caminhões distintos, ciclo médio com filas e viagens com ciclo válido. Clique no nome da frente para analisar seus caminhões. Antes de comparar médias, confira as coberturas. |

### Dados diários

| Conteúdo | Como usar |
| --- | --- |
| Total de viagens por dia | Conta viagens pela data de encerramento. Confira o aviso de limite de dias. |
| Viagens por dia e por frente | Matriz com frentes nas linhas, datas nas colunas e totais para os dias mostrados. Tanto a matriz quanto a série diária exibem apenas os sete primeiros dias. O total do recorte e os registros podem cobrir dias adicionais. |

### Equipamentos

| Conteúdo | Como usar |
| --- | --- |
| Total por caminhão | Ranking e tabela de viagens por tag de transporte no recorte. |
| Caminhões por frente | Abre os totais de caminhões por origem executada. Uma viagem sem tag pode aparecer como **Sem tag informada**; não invente uma tag nem a conte como equipamento distinto. |

### Litologia

| Conteúdo | Como usar |
| --- | --- |
| Distribuição e detalhamento | Compare quantidade e participação por litologia, inclusive **Não informado**. Clique na litologia para detalhar os registros. |
| Regra de classificação | Material e litologia do GRM têm prioridade de forma independente. Quando um campo falta, regras específicas por origem executada podem atribuir **Estéril comum** ou usar o texto após o hífen na origem. Veja a lista de regras na implementação vinculada abaixo. Sem regra aplicável, mostra **Não informado**. A classificação não altera o dado de origem. |

### Volume de estéril

| Conteúdo | Como usar |
| --- | --- |
| Volume estimado de estéril comum | Multiplica por **13 m³/viagem** os IDs únicos com material **Estéril comum**, ou com material genérico **WASTE/Estéril** e litologia **Estéril comum**. Não é medição física de carga nem tonelagem. |
| Volume por dia e por hora | Aplica o mesmo fator a cada agrupamento de encerramentos. O gráfico diário tem o limite dos sete primeiros dias; o horário exige hora válida. |
| Controles do cartão | Use **Somente estéril** para isolar viagens elegíveis, **Ver viagens de estéril** para abrir os registros ou **Como é calculado** para consultar o critério. |

**Exemplo fictício:** oito viagens elegíveis dão `104 m³` estimados. Duas viagens de outra classe não entram, mesmo que estejam no mesmo recorte.

### Registros

| Conteúdo | Como usar |
| --- | --- |
| Tabela de viagens | **ID GRM**, **Data de fim**, **Hora de fim**, **Turno**, **Caminhão**, **Frente · origem executada**, **Destino executado**, **Material**, **Litologia** e **Ciclo com filas**. A data e a hora são exibidas como recebidas. |
| Ordem, campos ausentes e paginação | Do encerramento mais recente ao mais antigo, 25 por página. `—` em ciclo não significa ciclo zero. Uma data inválida exclui a viagem do período; uma hora inválida exclui dos filtros e gráficos horários. Não há botão de CSV neste módulo. |

### Metodologia de Viagens

Explica janela de encerramento, contagem e duplicidade, média diária, ciclo, volume, classificação e campos GRM. A auditoria mostra os IDs repetidos desconsiderados na última base do período, antes dos refinamentos operacionais.

## Onde conferir as regras

- Apontamentos: [painel](../packages/web/src/web/pages/analysis-dashboard.tsx), [metodologia](../packages/web/src/web/components/analysis-method.tsx) e [tabelas](../packages/web/src/web/components/analysis-tables.tsx).
- Viagens: [painel](../packages/web/src/web/pages/trips-dashboard.tsx), [metodologia](../packages/web/src/web/components/trip-method.tsx) e [métricas](../packages/web/src/web/lib/trip-metrics.ts).
- Para diagnóstico técnico e manutenção, veja [Arquitetura e manutenção](arquitetura-manutencao.md).
