# Barragem Doutor — GRM

Painel de operações com dois módulos: **Apontamentos**, para análise de tempo e situações dos equipamentos, e **Viagens**, para análise de viagens encerradas, frentes, caminhões, litologia, ciclo e volume estimado de estéril.

## Manuais

| Guia | Quando usar |
| --- | --- |
| [Instalação e configuração](docs/instalacao-configuracao.md) | Preparar o ambiente, o banco, a conta, a integração GRM e iniciar a aplicação. |
| [Manual de uso](docs/uso.md) | Entrar no painel, escolher o módulo, aplicar filtros, interpretar estados e exportar apontamentos. |
| [Referência das telas e dos indicadores](docs/referencia-das-telas.md) | Entender cada visão de Apontamentos e Viagens, com fórmulas, limites e exemplos fictícios. |
| [Arquitetura e manutenção](docs/arquitetura-manutencao.md) | Localizar código, entender o fluxo dos dados, diagnosticar problemas e validar mudanças. |

## Início rápido

Instale o Bun, execute `bun install --frozen-lockfile`, prepare o `.env` a partir de [`.env.template`](.env.template) e siga os passos de [banco e conta](docs/instalacao-configuracao.md#3-prepare-o-banco-e-a-conta). Inicie com `bun run dev` e abra `http://localhost:4200`.

O repositório não contém snapshots, planilhas, exportações nem capturas com dados operacionais. Os testes de conciliação histórica em `calculations.test.ts` e `analysis.test.ts` exigem `tests/reference-fixture.json`, que deve ser obtido por um canal autorizado. Os demais testes que não dependem da referência podem ser executados localmente.

## Contrato de comandos do template

The root package commands are the external contract:

- `bun run dev` starts the web app.
- `bun run dev:desktop` and `bun run dev:mobile` start platform clients.
- `bun run build` builds every package.
- `bun run start` starts or restarts the production server.
- `bun run stop` stops the production server.
- `bun run lint` and `bun run typecheck` validate the project.
- The `db:generate`, `db:migrate`, and `db:push` commands manage the database.

Deployment tools depend on these command names. Their implementations may change, but the names must remain stable.

The web package owns the API, database, and shared web interface. The mobile package is an Expo client. The desktop package is an Electron shell around the web app. Services use the fixed ports defined in `__ports.cjs`, and the web health endpoint is `/api/health`.

Secrets belong in the root `.env` file. Browser values must use the `VITE_` prefix. Commands prefixed with `internal:` are for template maintenance.
