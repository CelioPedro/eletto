# Frente: banco (schema e ponte ETL → web)

## Estado atual
- ETL Python grava **SQLite** (`elosys/schema.sql`).
- Web lê **PostgreSQL** (`web/src/lib/db.ts`). Schema em `database/schema_pg_tables.sql` + `schema_pg_indexes.sql`.
- Os dois schemas têm as mesmas tabelas. O Postgres tem a tabela extra `pessoa_fisica_search`.
- Tabelas de usuário (`app_user`, `app_session`) são usadas pela web mas **não estão** nos scripts `.sql`.
- Scripts `web/scripts/*.js` escrevem direto no Postgres (sócio-fornecedor, revisão Gemini).
- **A ponte SQLite → Postgres não está no repositório** (busca em 2026-12-02, incluindo `dados_tmp/` e arquivos ignorados:
  nada de pgloader/pg_dump/COPY/psycopg). A carga de produção foi feita fora do repo, por processo não documentado.
- `pessoa_fisica_search`: só o DDL existe (`database/schema_pg_tables.sql:134`, índices em `schema_pg_indexes.sql`).
  Nenhum script do repo a preenche; `queries.ts` só lê, e só se a tabela existir.
- Produção: banco `elosys` = **15 GB** (2026-12-02), no container `the-pirate-db` (postgres:16), ver `infra.md`.

## Arquivos-chave
`elosys/schema.sql`, `elosys/db.py`, `database/*.sql`, `web/src/lib/db.ts`, `web/scripts/*.js`

## Decisões vigentes
- Dinheiro em centavos inteiros, datas ISO-8601, PK inteira, `provenance_id` em todo dado.
- A web não altera dados coletados. Só escreve em tabelas de usuário e pagamento.

## Próximos passos
1. Versionar o DDL de `app_user` e `app_session` (ex.: `database/schema_pg_app.sql`). Hoje um ambiente novo não sobe.
2. Documentar ou automatizar a ponte SQLite→Postgres (script em `database/` ou `elosys/`, idempotente).
3. Atualizar `database/README.md` (lista nomes antigos de tabela).
4. Médio prazo: avaliar o ETL gravar direto no Postgres e acabar com os dois schemas espelhados.

## Dúvidas em aberto
(nenhuma)

## Log
- 2026-12-01: arquivo criado na migração para o Claude Code (mapeamento inicial).
- 2026-12-02: investigadas carga e tamanho: nenhum script de carga no repo, `pessoa_fisica_search` sem população, banco com 15 GB.
