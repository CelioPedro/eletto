# Frente: infra (deploy, servidor, segredos)

## Estado atual
- Produção numa VM Oracle Cloud com nginx em proxy reverso para `127.0.0.1:3000` (`deploy/nginx/eletto.conf`),
  domínio temporário `*.sslip.io` com Let's Encrypt.
- Deploy (verificado em 2026-12-02, VM Oracle, usuário `ubuntu`, acesso SSH por chave): o Next roda no container Docker
  `eletto-app` (`node:20-alpine`, `node server.js`, `restart=always`), com `~/eletto` montado em `/app` e porta `127.0.0.1:3000`.
  Não usa pm2 nem docker compose: foi criado com `docker run` (comando não documentado).
- PostgreSQL na **mesma VM**, no container `the-pirate-db` (postgres:16), que pertence a **outro projeto** (compose em
  `~/apps/ThePirate`), na rede `the-pirate-max_the-pirate-network`, sem porta publicada no host. Banco `elosys` = 15 GB.
  O container usa `DATABASE_URL` com host `the-pirate-db`; o `~/eletto/.env` aponta para `localhost` (divergente).
- Variáveis de ambiente: ver `web/.env.example`.
- Docs `02_ARQUITETURA_TECNICA_E_INFRA.md` e `03_ROADMAP` descrevem um plano diferente (Hetzner, Docker, Cloudflare, Redis, filas) que **não** é o estado atual.

## Arquivos-chave
`deploy/nginx/eletto.conf`, `.claude/launch.json`, `web/.env.example`

## Decisões vigentes
- Segredos só em variável de ambiente, nunca no repo.
- Repo vai ficar **privado**; limpeza de segredos expostos não é prioridade agora (2026-12-08).
- **Sem backup por enquanto** (2026-12-08).
- O Eletto continua dependendo do Postgres do ThePirate até consolidar outros pontos (2026-12-08).

## Próximos passos
1. Avaliar CI mínimo no GitHub Actions: `pytest` + `ruff` + `npm run lint` + `npm run build`.
2. Documentar o deploy real em `deploy/README.md` e versionar o `docker run` do `eletto-app`.
3. Domínio próprio.

**Adiados por decisão** (rever depois de consolidar): remover segredos padrão de `web/scripts/*.js`;
backup do Postgres; separar o Postgres do Eletto do compose do ThePirate (um `down` lá derruba o Eletto).

## Dúvidas em aberto
(nenhuma)

## Log
- 2026-12-01: arquivo criado na migração para o Claude Code (mapeamento inicial).
- 2026-12-02: verificado no servidor: Next em Docker (`eletto-app`), Postgres no container do ThePirate na mesma VM, banco com 15 GB.
- 2026-12-08: decidido: repo privado, sem backup por ora, dependência do ThePirate mantida.
