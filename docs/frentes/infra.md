# Frente: infra (deploy, servidor, segredos)

## Estado atual
- Produção numa VM Oracle Cloud com nginx em proxy reverso para `127.0.0.1:3000` (`deploy/nginx/eletto.conf`),
  domínio temporário `*.sslip.io` com Let's Encrypt.
- PostgreSQL acessado via `DATABASE_URL`.
- Variáveis de ambiente: ver `web/.env.example`.
- Docs `02_ARQUITETURA_TECNICA_E_INFRA.md` e `03_ROADMAP` descrevem um plano diferente (Hetzner, Docker, Cloudflare, Redis, filas) que **não** é o estado atual.

## Arquivos-chave
`deploy/nginx/eletto.conf`, `.claude/launch.json`, `web/.env.example`

## Decisões vigentes
- Segredos só em variável de ambiente, nunca no repo (o repo é público).

## Próximos passos
1. Segredos: depois da revogação do token MP (`saas.md` item 1), trocar a senha do Postgres se `keypccontra`
   (que aparece em `web/scripts/*.js`) for usada em algum banco acessível. Remover os valores padrão desses scripts.
2. Documentar o deploy real (como o Next sobe na VM: pm2, systemd, docker?) em `deploy/README.md`.
3. Backup do Postgres de produção (rotina + teste de restauração).
4. Domínio próprio.
5. Avaliar CI mínimo no GitHub Actions: `pytest` + `ruff` + `npm run lint` + `npm run build`.

## Dúvidas em aberto
- Como é feito o deploy hoje? O Postgres roda na mesma VM?

## Log
- 2026-12-01: arquivo criado na migração para o Claude Code (mapeamento inicial).
