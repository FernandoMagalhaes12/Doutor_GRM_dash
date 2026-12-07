# Instalação e configuração

Para quem administra o ambiente. O painel web roda em `http://localhost:4200`. Você precisa de um banco autorizado, uma conta provisionada e credenciais GRM separadas para Apontamentos e Viagens. O GitHub contém o código, não as credenciais nem os dados.

## 1. Baixe o código e instale as dependências

Tenha Git e Bun instalados. O `package.json` declara `bun@1.3.14`; use essa versão para reproduzir a instalação do projeto. Os comandos assumem um terminal compatível com Bash, por exemplo Linux, macOS ou WSL.

```bash
git clone https://github.com/FernandoMagalhaes12/Doutor_GRM_dash.git
cd Doutor_GRM_dash
bun --version
bun install --frozen-lockfile
```

Execute os passos seguintes na raiz do projeto. Para desenvolvimento web, não é necessário abrir Expo, Electron nem instalar ferramentas de build nativo.

## 2. Configure o ambiente

Em uma cópia nova, crie o `.env` local a partir do [modelo](../.env.template):

```bash
cp -n .env.template .env
```

Preencha os campos necessários em um editor local. Mantenha os valores reais no `.env` ignorado pelo Git ou no gerenciador de segredos da implantação. Nunca cole credenciais em issues, prints, logs, commits ou variáveis `VITE_*` / `EXPO_PUBLIC_*`.

| Variável | Uso e preenchimento |
| --- | --- |
| `NODE_ENV` | `development` para a instalação local; configure o ambiente de destino separadamente. |
| `WEBSITE_URL` | Origem principal do painel, incluindo protocolo e porta quando aplicável. Em desenvolvimento, `http://localhost:4200`. |
| `BETTER_AUTH_SECRET` | Segredo próprio e aleatório para a autenticação. Use o gerador do seu gerenciador de segredos ou `openssl rand -hex 32`; não reutilize o exemplo como valor. |
| `AUTH_PREVIEW_ORIGIN` | Opcional: origem HTTPS adicional autorizada para a prévia. Não use um domínio genérico nem uma URL com caminho. |
| `DATABASE_URL`, `DATABASE_AUTH_TOKEN` | URL libSQL/Turso e token autorizado do banco. Use um banco de desenvolvimento separado de produção. |
| `DOUTOR_LOGIN_PASSWORD` | Senha inicial do script de provisionamento, com pelo menos 12 caracteres. Não redefine a senha de uma conta existente. |
| `GRM_API_TOKEN` | Credencial do relatório de Apontamentos. |
| `GRM_TRIP_API_TOKEN`, `GRM_TRIP_MINE_CODE` | Credencial do relatório de Viagens e código da unidade autorizado no GRM. Sem configuração válida, o painel não usa outra unidade como substituta. |
| `APPLICATION_ID`, `RUNABLE_URL`, `S3_*`, `AI_GATEWAY_*`, `AUTUMN_SECRET_KEY`, `VITE_*` | Configurações do template/infraestrutura quando aplicáveis. Não invente valores. O que começa com `VITE_` pode chegar ao navegador. |

## 3. Prepare o banco e a conta

Para **um banco novo de desenvolvimento**, confirme que `DATABASE_URL` aponta para o ambiente correto e só então execute:

```bash
bun run db:push
bun --env-file=.env packages/web/src/api/seed-user.ts
```

O primeiro comando aplica o schema, incluindo tabelas de autenticação, sincronização e políticas de jornada. O segundo provisiona a conta permitida no código usando derivação criptográfica da senha. O cadastro público é desativado. Se a conta já existir, o script a preserva; para trocar a senha, siga o procedimento de administração aprovado. Em banco compartilhado ou de produção, revise a mudança de schema e o backup antes de qualquer aplicação; não use `db:push` por tentativa e erro.

## 4. Inicie e confira

```bash
bun run dev
# Em outro terminal, com o servidor em execução:
curl -fsS http://localhost:4200/api/health
```

Espere `{"status":"ok"}` na rota de saúde. Isso comprova que a aplicação respondeu, não que o banco, a sessão e os relatórios GRM estejam íntegros. Abra `http://localhost:4200`, entre com a conta autorizada e verifique cada módulo com um intervalo pequeno e conhecido. Use **Sair do painel** ao terminar.

## 5. Build e operação

- **Validação web:** `bun run --filter @template/web typecheck` e `bun run lint` na raiz.
- **Build:** `bun run build` executa o pipeline do monorepo. `bun run build:web` gera o pacote web; esse script chama o Vite diretamente e não substitui o typecheck web.
- **Execução em servidor próprio:** depois de gerar `packages/web/dist`, o projeto oferece `bun run start` / `bun run stop` via PM2. Configure domínio, HTTPS, banco e segredos no ambiente de destino antes de servir tráfego. No Runable, publicação e domínio são gerenciados na plataforma; um push ao GitHub não publica o site por si só.
- **Clientes opcionais:** `bun run dev:mobile` (Expo, porta 4300) e `bun run dev:desktop` (Electron, porta 4400). O cliente Expo precisa de `EXPO_PUBLIC_API_URL` com um endereço que o dispositivo consiga alcançar. Os manuais de uso cobrem o painel web, não a distribuição de apps nativos.

## Solução de problemas

| Sintoma | O que verificar |
| --- | --- |
| Porta 4200 ocupada | Feche a outra instância do painel. Não mude as portas gerenciadas para corrigir um conflito local. |
| Login não abre sessão | Confira a conta provisionada, senha, conectividade com o banco e origem autorizada. `Invalid origin` aponta para configuração de origem, não para senha inválida. |
| Painel abre, mas não tem dados | Confira as datas e credenciais do módulo, o status de sincronização e se existe base válida naquele intervalo. Não preencha o painel com dados fictícios para mascarar a falha. |
| Erro de limite, credencial ou integração | Respeite a janela de espera; não force ciclos seguidos. Revise a configuração só do módulo afetado, sem compartilhar tokens ou URLs que os contenham. |
| Build funciona, mas `/` responde com erro no servidor | Confira se o build foi gerado no ambiente em uso em `packages/web/dist` e se o serviço foi iniciado na raiz do projeto. |

Próximos passos: [manual de uso](uso.md) · [referência das telas](referencia-das-telas.md) · [arquitetura e manutenção](arquitetura-manutencao.md).
