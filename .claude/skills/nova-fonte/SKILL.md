---
name: nova-fonte
description: Roteiro para adicionar um novo coletor de dados públicos ao ETL elosys (nova fonte do TSE, Receita, Portal da Transparência, Câmara, Senado, diários oficiais etc.) com proveniência, testes e registro no CLI.
argument-hint: "[nome da fonte]"
---

Fonte nova: $ARGUMENTS

Use como modelo um coletor parecido (em lote: `elosys/tse/assets.py`; incremental por API: `elosys/receita/cnpj.py`).
Leia só o modelo escolhido, `elosys/provenance.py` (assinaturas) e a seção 6 de `docs/COMO_FUNCIONA.md`.

Passos:
1. **Planeje antes de codar** e mostre ao usuário: URL oficial, formato, base legal, tabelas novas, chave de identidade
   (como liga a `people`/`companies` sem criar pessoa falsa), se é em lote (rewrite-only) ou incremental.
2. Schema: crie as tabelas em `elosys/schema.sql` **e** em `database/schema_pg_tables.sql` (+ índices em `schema_pg_indexes.sql`).
   Toda tabela de dado tem `provenance_id` → `parse`; dinheiro `*_cents`; datas ISO.
3. Módulo `elosys/<grupo>/<fonte>.py` com `PARSER_NAME`, `PARSER_VERSION`, `SOURCE`, `_OWNED_TABLES` e
   `run(con, *, years=None, tmp_dir=...) -> dict`. Fluxo: `get_source` → `reset_source` (se lote) → `download` →
   `record_collection` → `record_file` → `record_parse` → inserir linhas → devolver contagens/descartes no report.
4. Use `util.py` (`brl_to_cents`, `iso_date`, `digits_only`, `cpf_is_valid`), sem reimplementar.
5. Registre o comando em `elosys/cli.py`.
6. Teste `tests/test_<fonte>.py` com fixture pequena em memória (sem rede): parse correto, centavos, proveniência
   preenchida, descarte de linhas inválidas. Rode via subagente `test-runner`.
7. Documente: 1 linha na tabela da §6 de `docs/COMO_FUNCIONA.md` e atualize `docs/frentes/dados.md`.
8. Não rode o download real sem autorização do usuário.
