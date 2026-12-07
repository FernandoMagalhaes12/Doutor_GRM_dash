# Momento 2 — referência visual aprovada
Distribuição interativa aprovada: preservar o card/donut, tipografia e layout. Visão inicial agrega Operação, Parada operacional e Manutenção (corretiva + preventiva), com Não catalogado separado quando houver horas. Clique em fatia ou legenda usa os filtros globais existentes; dentro do grupo listar todos os apontamentos com duração positiva, sem ocultar em “Demais”. Clique em apontamento filtra o painel inteiro; caminho e botões retornam aos apontamentos do grupo ou a todos os grupos, preservando período/equipamento/turno/estado/modo. Percentuais explicitam seleção atual, e na visão do grupo o total é o daquele grupo no recorte. Sem alterar API, queries, classificação, cálculos, relógio, jornada/troca de turno, CSV técnico ou sincronização. Estados vazios, foco de teclado e rolagem de legenda longa em mobile previstos.
Correção de término da atualização aprovada: eliminar estado “Revalidando” mantido até o próximo ciclo. Usar “Atualizando dados…” apenas durante consulta/carregamento efetivo e detectar conclusão por RPC leve de metadados, sem baixar registros a cada checagem nem chamar GRM novamente. Após sucesso, carregar a base completa e mostrar “API conectada” com o horário efetivamente validado. Falhas permanecem explícitas; não alterar horário/indicadores para aparentar sucesso. Layout e regras intactos.
Agilidade aprovada: preservar layout e controles. Busca textual local com índice/memoização e atualização não bloqueante da digitação; manter paginação e universo de resultados. Reutilizar filtros recentes por até 15s, atualização normal a cada 60s. Base válida pode aparecer durante revalidação GRM em segundo plano, identificada no status existente; primeira carga continua sem indicadores parciais. Fonte, erros e última validação nunca ocultados.
Apresentação de durações aprovada em 09/11/2026: usar HH:mm:ss acumulado (sem limitar a 24 h) em cards, tabelas, auditoria, ranking e distribuição; remover duplicações decimais. Trocar rótulos de contagem “Inícios” por “Apontamentos” e médias por apontamento, preservando a definição de registros fechados iniciados no recorte. Horários de início/fim continuam com seus nomes; percentuais e contagens continuam numéricos. CSV técnico, motor de cálculo e base GRM intactos. Gráficos usam segundos exatos e formatam durações também em HH:mm:ss; prever números longos e mobile sem overflow.
Esclarecimento solicitado em 09/11/2026: acrescentar à metodologia uma nota específica sobre troca de turno, sem mudar regras ou identidade visual. Explicar correção do tempo fora de jornada, ausência de teto arbitrário dentro da jornada, diferença de TROCA DE OPERADOR/INSPECAO e denominador da distribuição. Mostrar conferência dinâmica do filtro (original, desconto, ajustado e percentual), para não congelar os números de um dia parcial.
Ajuste de jornada aprovado: preservar identidade e visão de filas; acrescentar seção compacta de comparação Original GRM / Ajustado, resumo de original/desconsiderado/ajustado e parâmetros de jornada em details. Jornadas versionadas por vigência; configuração inicial vale para todo o histórico pesquisável. Tabela de auditoria por equipamento/noite com evidência, classificação provisória/pendente e horários. Tabela/CSV mantêm duração original e acrescentam desconto e ajustado; nunca renomear silenciosamente os segundos originais. Métricas de inícios/média continuam GRM, sem criar eventos nas bordas de jornada.
Correção de consulta de 31 dias: manter layout e limite visual atual; mostrar progresso das partes durante a carga, sem publicar indicadores parciais. Explicar limite preventivo da aplicação separadamente da janela técnica enviada ao GRM e diferenciar rejeição de parâmetros de falha confirmada de token.
Correção de relógio aprovada em 06/11/2026: manter layout; identificar início/fim como horário GRM da obra (Brasília). Preservar valores brutos no CSV e explicitar decodificação do relógio local da API na metodologia. Cortes diários devem acompanhar o mesmo horário exibido no GRM.

Referência: https://doutorc-rxtgc23.runable.site (somente leitura; Momento 1 intacto).
Dashboard web pt-BR, Arial. Barra lateral fixa 190px em #053E3D, logotipo Vale branco, navegação por âncoras. Fundo #F3F6F5, texto principal #24433F, texto secundário #587664, painéis brancos, bordas #D9E5E1, raio discreto 6px. Cabeçalho amplo, filtros em linha, quatro cartões de métricas, gráfico diário em painel verde escuro e distribuição ao lado. Mesmas seções de situações, diários, calendário, ranking, apontamentos e metodologia.
Carregamento #007E7A, basculamento #0ABB98, pare/siga #3CB5E5, alertas #EDB111. Responsivo: barra superior em mobile; painéis empilhados e tabelas com rolagem horizontal. Login na mesma linguagem, sem cadastro público. Expor claramente fonte, última sincronização, erros, validação técnica e conciliação pendente. Nenhuma amostra de 2025 será mostrada como outubro de 2026. Fontes de dados e segredos restritos ao servidor.
## Upgrade aprovado — análises de todos os apontamentos
Preservar Arial, sidebar, cores Vale, filtros, navegação, autenticação e visão de filas. Nova visão geral com os 77 nomes/grupos do CSV ativos: operação (verde), parada operacional (azul), manutenção corretiva (âmbar), preventiva (verde claro); não catalogados em cinza, sem inferir grupos pelo nome. Seleção múltipla pesquisável e filtro por grupo/estado operacional.
Reproduzir a linguagem dos gráficos aprovados: evolução diária no painel verde escuro, carga acumulada em donut; evolução gerencial por categoria e Pareto com horas e percentual acumulado. Densidade controlada: séries por situação para até seis selecionadas, por grupo para conjuntos maiores, tooltip completo e legendas explícitas. Detalhes por situação paginados e tabelas com rolagem horizontal. Remover o card de investigação, sem remover ranking.
Todas as análises usam a mesma seleção, segundos exatos, partição diária em Brasília, soma de horas-equipamento e união para calendário. Início/fim originais em cada registro e no CSV; não confundir participação das horas apontadas com disponibilidade/produtividade. CSV apenas catálogo, nunca dados de duração.

# <App Name> — Design

> Starter design brief. Replace this content with the app you're building before writing any UI.
> Keep it short and concrete — it's the single source of truth for palette, typography, pages,
> screens, and flows across web, mobile, and desktop.

One-line description of the app, the platforms it ships on, the visual direction (style, feel), and the core job it does for the user.

## Brand & Colors

One token set, consumed per platform:

- **Web & desktop**: CSS variables in `packages/web/src/web/styles.css` (desktop loads the web UI).
- **Mobile**: `Colors.light` / `Colors.dark` in `packages/mobile/constants/theme.ts`, read via `useColors()`; `userInterfaceStyle: "automatic"` follows the system light/dark setting.

| Token | Light | Dark | Use |
|-------|-------|------|-----|
| primary | #1F1F1F | #E5E5E5 | Buttons, active tab, accents |
| background | #FFFFFF | #0A0A0A | Page/screen background |
| card | #FFFFFF | #1A1A1A | Cards, surfaces |
| foreground | #171717 | #FAFAFA | Primary text |
| mutedForeground | #737373 | #A3A3A3 | Secondary text |
| border | #E5E5E5 | #262626 | Hairlines |
| destructive | #DC2626 | #EF4444 | Delete / errors |

## Typography

Name the display + body pairing here. Web: set font families in `styles.css` (self-hosted files go in `packages/web/public/fonts/`). Mobile: system font by default; load custom fonts with `useFonts` from `expo-font` and reference them via `Fonts` in `constants/theme.ts`.

## Pages & Screens

List each page/screen, its route file, and what it shows. Example:

- **Web — Home** (`packages/web/src/web/pages/index.tsx`) — what the user sees first.
- **Mobile — Home** (`packages/mobile/app/(tabs)/index.tsx`) — main tab.
- Add web pages under `src/web/pages/` (+ route in `app.tsx`); mobile tabs under `app/(tabs)/`, stack/modal screens under `app/`.

## Key User Flows

1. Describe the primary flow end to end (open → action → result).
2. ...

## Architecture

- **Auditoria de jornada:** a regra de fim de semana reutiliza o painel, etiquetas e colunas existentes. Original GRM e Ajustado continuam separados.
- **Status GRM:** manter a faixa existente; verde somente após confirmação para a seleção ativa e carga da base correspondente. Distinguir validação ativa, espera até nova tentativa, falha e última base válida.
- **API**: typed oRPC client (`lib/api.ts` in each package) → the backend in `@template/web`. Query/mutation hooks live in `queries/` (one file per feature); pages/screens call them with `@tanstack/react-query`.
- **State/sync**: TanStack Query with optimistic updates for instant-feel interactions.
- **Auth / payments / uploads**: see `skills/app/references/` when those features are needed.

- **Manutenção na análise:** o filtro e a distribuição agrupam Aguardando manutenção, Corretiva e Preventiva. O detalhamento separa as três, com cor própria para a espera; preservar nome/estado GRM e a visão de filas.

- **Relatório de Viagens:** substituir a segunda aba da navegação e retirar o selo “Momento 2 · GRM” do cabeçalho. Manter o visual e o acesso restrito. Tela com aviso de código de teste, datas, consulta manual e tabela paginada; sem nomes de operadores nem indicadores inferidos.
- **Viagens · indicadores:** faixa de filtros operacionais seguida de quatro cartões-resumo, séries por dia/hora e rankings em barras horizontais com valores e percentuais. Verde Vale, acentos água e superfícies já utilizadas. As visualizações e a tabela compartilham os mesmos filtros locais, sem novas chamadas ao GRM. Datas sem viagens aparecem com zero; lacunas de classificação ficam explícitas.
- **Viagens · visões operacionais:** navegação lateral no padrão de Apontamentos, com Visão geral, Por frente, Dados diários, Equipamentos, Litologia e Registros. Resumo com KPIs e séries, barras de viagens por origem e litologia, matrizes e tabelas conciliáveis. Frente = origem executada. Equipamentos = apenas caminhões. Duração em HH:MM:SS, com cobertura visível e metodologia explícita.

### Viagens — painel operacional ao vivo (revisão)
Referências anexadas: painéis com KPIs horizontais, gráfico principal dominante, volume e distribuição comparáveis; não copiar métricas de obras. Nova hierarquia: cabeçalho azul petróleo com última viagem informada pelo GRM; faixa de sincronização; filtros compactos; KPIs em faixa; tendência em área com distribuição em rosca ao lado; colunas horárias e barras comparativas para frentes e caminhões. Fundo gelo, navy #0c2238, teal #007e7a, azul #346acf e âmbar #db8b24. Mantém fonte e identidade Vale, contraste alto e grades responsivas. Tabelas como detalhamento, sem coordenadas externas, uploads ou imagens decorativas.

### Viagens — unidade visual e rotas por frente
Usar a fonte, o fundo, as bordas e o verde petróleo de Apontamentos; reutilizar os acentos teal, água e azul-céu. Filtros de hora de encerramento (intervalo inclusivo, aceita a virada da meia-noite) ficam junto dos operacionais. Todos os KPIs, gráficos, tabelas e última viagem usam o recorte; status GRM continua independente. Em Por frente, mostrar total da origem e barras por destino com contagens exatas e acesso aos registros; manter a tabela de ciclos e caminhões. Rosca e tabela de litologia terão marcadores comuns, números alinhados, percentuais com uma casa decimal e botões sem sublinhado persistente. Sem alterações em API, banco ou Apontamentos.

### Viagens — confiabilidade do relógio GRM
A leitura de datas e horas aceita os formatos textuais reais do relatório, sem deslocar o relógio de Brasília. A tela sinaliza quando registros não podem ser classificados por hora/data, sem atribuir horários. Rotas executadas com viagens encerradas não são a lista de fluxos ativos ou planejados do GRM. Manter API, autenticação, regras de ciclo e visual existentes.

### Viagens — material ausente
Preservar valores informados pelo GRM. Para origens executadas Miguel Congo, inclusive com complemento como Platô C, preencher Material e Litologia ausentes com Estéril comum, avaliando cada campo separadamente. Em Pátio 2 — material, preencher cada campo ausente pelo sufixo da origem, sem copiar um campo sobre o outro. Aplicar a mesma regra em filtros, indicadores e registros sem alterar a origem exibida nem os dados do GRM.

### Viagens — volume estimado de estéril
O relatório abre sem restrição de horário nem atalhos de turno. Hora inicial e final permanecem opcionais em Filtros operacionais e usam o encerramento no horário de Brasília. Com virada de meia-noite, o intervalo é contínuo da data/hora inicial à data/hora final. Indicadores, volume, gráficos e registros compartilham o recorte.
Visão própria “Volume de estéril” no menu lateral. Card em verde petróleo com m³ estimados, viagens únicas de estéril comum e fator explícito de 13 m³/viagem. Usar Material Estéril comum (inclusive fallback vigente), ou Material genérico WASTE/Estéril com Litologia Estéril comum; não sobrescrever a classificação do GRM. Curva diária e barras por horário de encerramento com os filtros globais; em múltiplos dias as barras somam por faixa horária, em um dia mostram o perfil desse dia. Explicitar volume sem dia/hora classificável. Acesso aos registros no mesmo recorte. Sem alterações na origem dos dados ou em Apontamentos.

### Viagens — seleção múltipla de origem e destino
Nos filtros operacionais, Frente · origem executada e Destino executado usam listas pesquisáveis com caixas de seleção, alinhadas aos demais controles. Preservar as variantes do GRM, com busca que ignora acentos. Combinar alternativas do mesmo campo por união e cruzar origem, destino e demais filtros por interseção. A visão Rotas por frente continua mostrando pares e abre os registros da origem e destino exatos. Sem alteração de API ou regra de contagem.

### Viagens — revisão dos filtros operacionais
Grade responsiva com níveis consistentes de rótulos, controles e espaçamento. Listas de múltipla escolha mais largas, com caixas de tamanho fixo e linhas que acomodam os nomes; resumo com nome ou total e busca. Incluir Modelo do caminhão (campo `transportModel` do GRM) como filtro opcional de seleção múltipla para conferência de frota, sem exclusões automáticas e sem mudar volume ou total padrão.

### Viagens — classificação nos filtros
Retirar o filtro Material e manter Litologia como único filtro de classificação. Redistribuir os seis controles na grade responsiva, sem alterar os demais filtros, o período, a coluna Material nos registros ou o cálculo de volume.

### Viagens — análise mensal
Permitir intervalos de até 32 dias corridos com as duas datas inclusas, para aceitar um mês civil inteiro e o exemplo 28/10–28/11. Manter a opção Últimos 7 dias e o período padrão, filtros e cálculos. Validação comum em tela e RPC; um único retorno integral autorizado do endpoint de viagens, sem publicar totais parciais. Nenhuma alteração em Apontamentos.

### Viagens — card gerencial de volume (aprovado)
Na aba Volume de estéril, destacar o volume estimado em m³ num card executivo verde-petróleo, com Amarelo Vale (`#EDB111`, da referência fornecida) apenas para hierarquia, ação principal e foco. Usar a fonte existente e algarismos tabulares. Separar viagens de estéril comum, total do recorte e fator de 13 m³/viagem; agrupar ações e metodologia expansível no rodapé. Em telas estreitas, empilhar o indicador e seus detalhes sem rolagem horizontal. Preservar gráficos, filtros, registros, fórmulas, consultas e horários.

## Central de operações Vale — revisão visual aprovada
- Estender a linguagem do card Volume à área de acesso, navegação, Apontamentos/Análise e sete visões de Viagens. Estrutura em petróleo, área de trabalho cinza-esverdeada e painéis claros. Amarelo Vale `#EDB111` indica seleção, foco e destaque, não estado da conexão.
- Assinatura da obra: linhas de nível abstratas e grade técnica, sem representação cartográfica real. Cabeçalho editorial, trilho lateral com hierarquia clara, filtros agrupados e indicadores em faixas contínuas. Legibilidade e contraste antes da decoração, controles adaptados ao toque e movimento apenas em interações, respeitando movimento reduzido.
- Implementação somente em CSS e JSX de apresentação no web existente. Manter login, APIs, dados, fórmulas, filtros, registros, exportações, fluxo e card de volume aprovado; sem modificação de servidor, banco ou publicação.
- Tipografia auto-hospedada: Barlow Semi Condensed nos títulos e IBM Plex Sans nos controles, com números tabulares e a fonte original no card de volume. A arte de linhas de nível é local e decorativa.

## Refinamento Vale — navegação, títulos e ações
- Apontamentos, Viagens e login compartilham superfícies mais simples em verde-petróleo, sem barras de acento, pontos decorativos nos títulos ou malha nos cabeçalhos. Navegação ativa por preenchimento e contraste; amarelo funcional (volume, status e foco em fundo escuro).
- Botões inspirados no TXT fornecido: divisão diagonal suave nas ações principais e realce em movimento pelo contorno só ao interagir, nas cores Vale. Foco visível e versão estática para movimento reduzido.
- Ampliar os alvos dos filtros que já existem, com rótulos de ação e feedback de seleção. Preservar o filtro original e o hover informativo dos gráficos; totais descritivos e agregados sem categoria não ganham filtros inventados.
- Navegação lateral de Apontamentos e Viagens: o mesmo contorno percorre os itens em verde-claro ao passar o mouse ou focar pelo teclado; no toque, acompanha a seleção. O item ativo mantém o preenchimento, sem filete lateral fixo. Sem efeito quando o sistema pede movimento reduzido.

## Leitura essencial — Apontamentos e Viagens
- Priorizar títulos, indicadores, gráficos, legendas, filtros, ações e tabelas. Mostrar no fluxo só ressalvas que afetam a leitura da base (dia parcial, cobertura, atualização e falhas), em uma linha quando possível.
- Centralizar fórmulas, regras, códigos operacionais e auditoria na entrada lateral Metodologia de cada módulo, com tópicos expansíveis. Manter acesso direto às fórmulas via os indicadores de ciclo e volume. Não mostrar credenciais nem alterar cálculos, consultas ou exportações.
- Manter paleta Vale, cabeçalhos limpos, navegação animada e estados de foco e movimento reduzido.
