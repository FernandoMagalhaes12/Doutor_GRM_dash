# Arquitetura e manutenção

O painel é um monorepo Bun/Turborepo. `packages/web` contém a interface React, a API Hono/oRPC e o banco libSQL via Drizzle. Os dois módulos usam relatórios GRM independentes. Antes de investigar um número, identifique o módulo: Apontamentos mantém snapshots no banco e calcula recortes no servidor; Viagens consulta outro relatório, usa cache em memória no servidor e calcula as métricas da visualização no navegador.

## Mapa do repositório

```text
.
├── .env.template                 # Variáveis, sem credenciais reais
├── .runable/                     # Metadados e integrações da plataforma
├── __ports.cjs                   # Portas gerenciadas
├── ecosystem.config.cjs         # Execução do servidor via PM2
├── docs/                        # Manuais
├── packages/
│   ├── web/
│   │   ├── vite.config.ts        # Build web e integração da API no dev
│   │   ├── drizzle.config.ts     # Schema e conexão para ferramentas Drizzle
│   │   └── src/
│   │       ├── __server.ts       # Servidor de produção e arquivos compilados
│   │       ├── api/
│   │       │   ├── __core/       # Infraestrutura Hono/oRPC
│   │       │   ├── database/     # Conexão, schema de aplicação e auth
│   │       │   ├── middleware/   # Verificação de sessão
│   │       │   ├── routes/       # Validação de entradas e operações RPC
│   │       │   └── services/     # Integração, cache e regras de negócio
│   │       ├── shared/          # Regras de período compartilhadas
│   │       └── web/
│   │           ├── pages/       # Entrada, seletor e painéis
│   │           ├── components/  # Tabelas, gráficos, filtros e metodologia
│   │           ├── queries/     # Consultas, cache de cliente e atualização
│   │           └── lib/         # Clientes, métricas e formatação
│   ├── mobile/                 # Cliente Expo
│   └── desktop/                # Invólucro Electron
└── tests/                       # Checagens adicionais; algumas exigem ambiente ou referência
```

O seletor ativo está em [`dashboard.tsx`](../packages/web/src/web/pages/dashboard.tsx). [`queue-dashboard.tsx`](../packages/web/src/web/pages/queue-dashboard.tsx) é uma implementação anterior, não um terceiro módulo do seletor. Em desenvolvimento o Vite monta a mesma API; em produção, o servidor Bun entrega os arquivos compilados de `packages/web/dist` junto à API. Preserve o contrato dos comandos raiz e as portas gerenciadas. Evite alterar arquivos de infraestrutura `__*` para corrigir um problema de regra de negócio.

## Fluxo dos dados

```text
Navegador (React + TanStack Query)
        │ sessão Better Auth e chamadas oRPC
        ▼
Servidor Bun / Hono
        ├─ Apontamentos → GRM de apontamentos → snapshots + estado (libSQL)
        │                              └─ recorte + catálogo + políticas → indicadores e linhas
        └─ Viagens      → GRM de viagens → cache no processo → registros do relatório
                                                               └─ navegador: filtros e métricas
```

| Componente | Responsabilidade |
| --- | --- |
| Hono e oRPC | [`api/index.ts`](../packages/web/src/api/index.ts) compõe a API. `/api/health` verifica resposta do servidor; `/api/rpc/*` serve chamadas tipadas; `/api/auth/*` atende autenticação. Saúde não atesta sessão, cobertura ou sucesso no GRM. |
| Autenticação | [`auth.ts`](../packages/web/src/api/auth.ts) configura Better Auth. O [middleware](../packages/web/src/api/middleware/auth.ts) verifica a sessão para operações protegidas. O cadastro público está desabilitado; siga o [provisionamento](instalacao-configuracao.md). |
| Apontamentos | [`routes/dashboard.ts`](../packages/web/src/api/routes/dashboard.ts) reúne `analysis`, `read`, `validateSelection`, `syncProgress`, `shiftSettings` e `saveShiftSettings`. [`analysis.ts`](../packages/web/src/api/services/analysis.ts) agrega tempo, contagens e recortes do painel ativo. |
| Viagens | [`routes/trips.ts`](../packages/web/src/api/routes/trips.ts) valida o formato de entrada de `trips.report`. [`services/trips.ts`](../packages/web/src/api/services/trips.ts) verifica o intervalo, trata a fonte e o cache e soma as etapas válidas por viagem. [`trip-period.ts`](../packages/web/src/shared/trip-period.ts) delimita o período; [`trip-metrics.ts`](../packages/web/src/web/lib/trip-metrics.ts) calcula deduplicação, filtros, agrupamentos, média dos ciclos válidos e volume para o painel. |

## Persistência e regras versionadas

| Objeto | O que guarda e o que não guarda |
| --- | --- |
| `grm_snapshots` | Bases GRM de Apontamentos reaproveitadas pelo painel. Não devem ser exportadas para o GitHub. |
| `grm_sync_state` | Estado da sincronização de Apontamentos, usado para controlar atualização e tentativas. |
| `shift_policies` | Políticas de jornada com vigência e histórico de versões. O cálculo consulta a política aplicável, sem atualizar o registro de origem. |
| Tabelas Better Auth | Contas, sessões e suporte à autenticação; o schema fica em [`auth-schema.ts`](../packages/web/src/api/database/auth-schema.ts). |
| Cache de Viagens | Em memória no processo, não nas tabelas de Apontamentos. Reiniciar o servidor não preserva esse cache; uma nova consulta pode precisar acessar o fornecedor. |

O [schema de aplicação](../packages/web/src/api/database/schema.ts) é a referência para estrutura. [`shift-policy.ts`](../packages/web/src/api/services/shift-policy.ts), [`shift-settings.ts`](../packages/web/src/api/services/shift-settings.ts) e [`shift-adjustment.ts`](../packages/web/src/api/services/shift-adjustment.ts) definem vigências, persistência e cálculo. Aplique mudanças de jornada pelo fluxo versionado. Não edite snapshots para fazer indicadores fecharem e não use a tabela de políticas para corrigir um erro da fonte.

## Sincronização: o que esperar

- **Apontamentos:** [`queries/dashboard.ts`](../packages/web/src/web/queries/dashboard.ts) separa a validação da leitura da base. Só confirma conexão quando a revisão validada corresponde à base carregada. A cadência nominal é de 60 s, sujeita ao progresso do período, à janela de espera do provedor e ao recuo entre tentativas. Em falha recuperável, a base anterior válida pode continuar visível; sem base válida, os KPIs não são publicados.
- **Viagens:** [`queries/trips.ts`](../packages/web/src/web/queries/trips.ts) usa atualização nominal de 60 s quando a data final é hoje e a consulta está habilitada, sem polling em segundo plano. Uma consulta histórica bem-sucedida não mantém atualização periódica. Em falhas recuperáveis, a próxima consulta respeita o prazo indicado quando disponível; erros de autenticação, entrada ou configuração não são repetidos por esse mecanismo.
- **Cobertura e horário:** [`grm-clock.ts`](../packages/web/src/api/services/grm-clock.ts), [`grm-window.ts`](../packages/web/src/api/services/grm-window.ts) e [`grm-cache.ts`](../packages/web/src/api/services/grm-cache.ts) ajudam a diagnosticar datas, janelas e cache de Apontamentos. Compare a revisão, o recorte em Brasília e o estado da base, não apenas o número final.

## Onde mudar, como conferir

| Mudança | Comece aqui | Confirme antes de integrar |
| --- | --- | --- |
| Classificação de Apontamentos | `api/services/active-catalogue.ts`, `analysis-catalogue.ts` e `catalogue.ts` | Verifique quais caminhos consomem o catálogo; cubra aliases, situações desconhecidas e participação nas categorias. |
| Contagem, horas ou calendário | `api/services/analysis.ts` e `calculations.ts` | Use casos com sobreposição, meia-noite, início anterior ao filtro e período parcial; compare Originais e Ajustados. |
| Escala ou desconto de jornada | Serviços `shift-*` e `web/components/shift-adjustment-panel.tsx` | Cubra vigência, turnos noturnos, ausência de evidência e política anterior. Revise o efeito retroativo no ajustado, inclusive no CSV. |
| Ciclo, filtros, litologia ou volume | `web/lib/trip-metrics.ts`, `api/services/trips.ts` e `web/components/trip-*.tsx` | Cubra duplicidade, hora inválida, corte noturno, etapa zero, etapa ausente e limite da série diária. Confira a coerência entre gráfico e tabela. |
| Tela, texto ou acessibilidade | `web/pages/`, `web/components/` e estilos em `web/` | Teste navegação, estados de erro/vazio, teclado, tela estreita e exportação, se afetada. Atualize a metodologia no painel e o manual correspondente. |
| Schema ou autenticação | `api/database/`, `api/auth.ts`, `drizzle.config.ts` | Revise a migração, teste em banco isolado e faça backup antes de afetar ambiente compartilhado. Não publique logs de sessão. |

## Rotina de manutenção segura

1. **Reproduza fora da produção.** Use um banco separado e dados sintéticos para testar regras de negócio. Se a divergência exigir dados reais, compare-os apenas no ambiente e canal autorizados. Não salve snapshots, CSVs, logs sensíveis ou prints no repositório.
2. **Isole o problema antes de alterar.** Confirme módulo, período, filtros, modo e versão da jornada. Confira o status de sincronização e compare os mesmos IDs nas duas fontes autorizadas: painel e GRM. Preserve o valor original, mesmo quando encontrar um erro de classificação.
3. **Valide.** Na raiz, use os comandos abaixo. São testes focados e não representam toda a suíte de conciliação histórica.

   ```bash
   bun run lint
   bun run --filter @template/web typecheck
   bun test packages/web/src/api/services/trips.test.ts \
     packages/web/src/api/services/shift-adjustment.test.ts \
     packages/web/src/web/lib
   ```

   Os testes `calculations.test.ts` e `analysis.test.ts` precisam de `tests/reference-fixture.json`. O arquivo não faz parte do clone público. Se autorizado, obtenha a referência por canal interno e mantenha-a fora do Git; não substitua o teste de conciliação por um arquivo fictício com o mesmo nome. Revise separadamente os scripts de `tests/` que apontam para ambiente, banco ou dados reais.
4. **Controle mudanças de banco.** `db:generate` gera migrações para revisão; `db:migrate` aplica migrações disponíveis; `db:push` aplica diretamente o schema ao banco apontado. Em banco compartilhado, não execute nenhum comando de aplicação sem conferir o destino, ter backup e plano de reversão. Para a primeira instalação em desenvolvimento, use o [guia de instalação](instalacao-configuracao.md).
5. **Revise e acompanhe.** Registre o comportamento afetado, testes executados e limitações. Se a mudança for implantada, valide saúde, acesso e os dois módulos com a operação autorizada. Reverter código não reverte migrações nem políticas gravadas: trate a reversão de dados separadamente.

## Diagnóstico rápido

| Sintoma | Por onde começar |
| --- | --- |
| Saúde OK, login falha | Confira origem, sessão, conta provisionada e estado do banco. Saúde não testa essas dependências. |
| Apontamentos só mostra a última base válida | Verifique erro da validação, progresso e revisão. Respeite o intervalo de nova tentativa e diferencie recorte sem base de base válida com zero ocorrências. |
| Viagens não carrega, mas Apontamentos funciona | Verifique o token e o código da unidade de Viagens, validade do período e a resposta dessa integração. Não troque os tokens entre os módulos. |
| Dia cruza meia-noite e não fecha | Compare Brasília e os critérios: Apontamentos recorta intervalos e conta por início; Viagens usa o encerramento e, com filtro horário, aplica a janela contínua. |
| Total de Viagens não fecha com o gráfico diário | Confirme se o intervalo excede sete dias; confira também hora inválida ao comparar um gráfico por hora com o total. |
| Horas mudaram depois de uma configuração | Compare a vigência e a versão da jornada e consulte as linhas provisórias/pendentes. Verifique se **Original GRM** permaneceu coerente antes de atribuir a diferença à fonte. |

Para a leitura dos indicadores, consulte a [referência das telas](referencia-das-telas.md). Volte ao [índice do repositório](../README.md).
