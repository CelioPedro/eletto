# Eletto — instruções para o Claude Code

SaaS que cruza dados públicos (TSE, Receita/CNPJ, Portal da Transparência, redes declaradas)
para gerar indícios auditáveis, dossiês e minutas jurídicas. Monorepo com frentes técnicas e de negócio.

## Frentes (cada uma tem um arquivo de estado)

| Frente | Onde mora | Estado / próximos passos |
|---|---|---|
| dados (ETL + regras de sinal) | `elosys/`, `tests/`, `manifest.json` | `docs/frentes/dados.md` |
| banco (schema e ponte ETL→web) | `database/`, `elosys/schema.sql` | `docs/frentes/banco.md` |
| web (produto) | `web/src/app`, `web/src/components`, `web/src/lib/queries.ts` | `docs/frentes/web.md` |
| saas (auth, planos, pagamento) | `web/src/app/api/{auth,checkout,webhook}`, `web/src/lib/{auth,mercadopago}.ts` | `docs/frentes/saas.md` |
| infra (deploy, segredos) | `deploy/`, variáveis de ambiente | `docs/frentes/infra.md` |
| negócio (produto, GTM, comercial) | `docs/MVP.md`, `docs/MDV.md`, `docs/COMERCIAL_E_ESCALA.md`, `docs/comercial/` | `docs/frentes/negocio.md` |
| jurídico (LGPD, disclaimers, linguagem) | `docs/04_JURIDICO_LGPD_E_COMPLIANCE.md`, `docs/comercial/00_*` | `docs/frentes/juridico.md` |

Ao começar, leia **só** o arquivo de estado da frente da tarefa. Não explore o repositório inteiro sem pedido.

## Fonte da verdade (os docs antigos divergem do código)

- **Pagamento = Mercado Pago** (`web/src/lib/mercadopago.ts`). Menções a Stripe/Asaas em docs são antigas; `web/src/lib/stripe.ts` é resto.
- **Preços reais** = `unit_price` em `web/src/lib/mercadopago.ts` e `web/src/components/planos/pricing-table.tsx`. Os valores nos docs de negócio divergem.
- **Web lê PostgreSQL** (`web/src/lib/db.ts`, schema em `database/*.sql`). O ETL Python ainda grava **SQLite** (`elosys.db`). A ponte SQLite→Postgres não está no repo (ver `docs/frentes/banco.md`).
- `docs/COMO_FUNCIONA.md` está correto sobre ETL, proveniência e regras, mas §2/§9/§10 descrevem a fase SQLite da web.
- `docs/DOCUMENTACAO_FRONTEND.md` contém cópias antigas de código: **nunca use como referência de código**, leia o arquivo real.
- `archive/` é histórico. Não leia nem use como referência.
- IA: web usa Gemini (`web/src/lib/gemini.ts`); ETL `ai-review` usa DeepSeek, `social-review` usa Gemini.
- Next.js 16 tem APIs diferentes do que você conhece: ver `web/AGENTS.md`.

## Invariantes (não quebrar)

1. **Proveniência**: todo registro de dado aponta para `source → collection → collection_file → parse`.
2. **Dinheiro em centavos inteiros** (`*_cents`), nunca float.
3. **Sinal sem linha em `signal_evidence` é inválido.**
4. **Rewrite-only**: corrigir dado = corrigir o parser e rodar de novo. Nunca `UPDATE` manual em dado coletado.
5. **Sem dados pessoais protegidos**: nada de endereço, telefone ou e-mail pessoal de candidatos/doadores.
6. **Linguagem neutra e jurídica**: "indício", "anomalia estatística", "vínculo formal". Nunca "fraude", "corrupção", "esquema". Glossário em `docs/comercial/00_DIRETRIZES_GERAIS_E_COMPLIANCE.md` §3. Vale para UI, minutas IA e conteúdo comercial.
7. **Segredos só em variável de ambiente.** Nunca escreva chave, token ou senha como valor padrão no código (o repo é público).

## Comandos

```bash
# Python (raiz)
uv run pytest -q                 # testes do ETL
uv run ruff check elosys tests
uv run elosys <comando> --db elosys.db   # ver elosys/cli.py

# Web
npm --prefix web run dev         # http://localhost:3000
npm --prefix web run lint
npm --prefix web run build
```

Variáveis de ambiente: `web/.env.example`.

## Economia de contexto (siga sempre)

- `web/src/lib/queries.ts` tem ~3.300 linhas. **Nunca leia inteiro**: localize a função com Grep (`export async function nome`) e leia só o trecho com offset/limit.
- Para rodar testes, lint ou build, delegue ao subagente `test-runner`. Ele devolve só as falhas.
- Para buscas amplas no código, use o subagente `Explore` e peça só a conclusão.
- Não leia lockfiles, `manifest.json` inteiro (use Grep), `archive/`, imagens em `docs/comercial/assets/`.
- Prefira editar a reescrever arquivos grandes. Mudanças pequenas e verificáveis, uma de cada vez.
- Antes de mudanças grandes, proponha um plano curto e espere aprovação.

## Protocolo de sessão

- Início: `/abrir-frente <frente>`
- Fim: `/fechar-sessao`, que atualiza `docs/frentes/<frente>.md`
- Uma sessão = uma frente = uma tarefa. Trocou de assunto: `/clear`.

## Compact instructions

Ao compactar, preserve: frente atual, objetivo da tarefa, arquivos alterados, decisões tomadas,
comandos de teste que falharam e o próximo passo. Descarte saídas de comandos e conteúdo de arquivos já lidos.
