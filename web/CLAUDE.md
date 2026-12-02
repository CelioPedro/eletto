@AGENTS.md

# web/ — Next.js 16 (frentes: web e saas)

Estado e pendências: `docs/frentes/web.md` (produto) e `docs/frentes/saas.md` (auth, planos, pagamento).

## Mapa rápido
- `src/app/`: rotas (App Router, Server Components por padrão). Principais: `/` busca, `/politico/[id]` (+ `/dossie`, `/peca-juridica`),
  `/cpf/[cpf]`, `/cnpj/[cnpj]`, `/grafo`, `/ranking`, `/emendas`, `/comparador`, `/sinais/*`, `/planos`, `/checkout`, `/login`, `/cadastro`.
- `src/app/api/`: rotas de API (search, graph-*, finance, export, ai/*, auth/*, checkout/*, webhook/mercadopago).
- `src/lib/queries.ts`: **toda** a leitura do banco (~3.300 linhas, ~50 funções). Única camada com SQL de leitura.
- `src/lib/db.ts`: pool `pg` (PostgreSQL). `src/lib/auth.ts`: sessão. `src/lib/mercadopago.ts`: pagamento. `src/lib/gemini.ts`: IA.
- `src/components/`: por domínio (`dossie/`, `comparador/`, `graph/`, `juridico/`, `planos/`, `checkout/`, `auth/`, `shell/`, `ui/`).
- `scripts/*.js`: scripts de carga que escrevem direto no Postgres (ver `docs/frentes/banco.md`).

## Regras
- **queries.ts**: nunca leia inteiro. `Grep "export async function <nome>"` e leia só o trecho. Função nova vai junto das do mesmo domínio.
- SQL só em `queries.ts` (leitura) ou nas rotas de `api/auth|checkout|webhook` (escrita de usuário/pagamento). Nada de SQL em componentes.
- Dinheiro vem do banco em centavos. Formate com `src/lib/format.ts`.
- Todo dado exibido mantém o botão/fonte de proveniência (`source-zone.tsx`).
- Textos de UI e prompts de IA seguem o glossário neutro (CLAUDE.md da raiz, invariante 6).
- Pagamento é Mercado Pago. Não adicione código Stripe.
- Segredos só por `process.env`, **sem valor padrão** no código.
- Gerenciador: npm (`package-lock.json`). O `bun.lock` é resto, ver pendência em `docs/frentes/web.md`.

## Verificação
- Delegue ao subagente `test-runner`: `npm --prefix web run lint` e `npm --prefix web run build`.
- Não há testes automatizados na web. Para mudança visual, descreva o que verificar no navegador.
