# database/ — schema PostgreSQL (frente: banco)

Estado e pendências: `docs/frentes/banco.md`.

- `schema_pg_tables.sql` espelha `elosys/schema.sql` (SQLite, usado pelo ETL), com a tabela extra `pessoa_fisica_search`.
  **Toda mudança de schema precisa ser feita nos dois arquivos**, a não ser que a ponte mude.
- `schema_pg_indexes.sql`: índices. Ao criar consulta nova pesada em `web/src/lib/queries.ts`, avalie índice aqui.
- `app_user` e `app_session` (auth/planos) **não estão** nestes scripts. Ver pendência em `docs/frentes/banco.md`.
- O `README.md` desta pasta lista nomes de tabela antigos (person, candidacy...). Os nomes reais estão nos `.sql`.
- Convenções: PK inteira simples, dinheiro `*_cents` inteiro, datas ISO-8601, colunas `provenance_id` → `parse`.
- Arquivos `.sql` são grandes (~20 KB). Use Grep para achar a tabela (`CREATE TABLE nome`) e leia só o trecho.
