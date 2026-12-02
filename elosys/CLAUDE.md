# elosys/ — ETL Python (frente: dados)

Estado e pendências: `docs/frentes/dados.md`. Mecânica detalhada: `docs/COMO_FUNCIONA.md` §3–§8 (leia só a seção necessária).

## Estrutura
- `tse/`, `receita/`, `transparencia/`, `social/`: coletores. Cada um expõe `run(con, *, years=None, tmp_dir=...) -> dict` (o dict vira `<nome>_report.json`).
- `rules/`: regras de detecção. Cada uma expõe `run(con) -> dict` e grava em `rule_run`, `signal`, `signal_actor`, `signal_evidence`.
- `provenance.py`: `get_source`, `download`, `record_collection`, `record_file`, `record_parse`, `reset_source`, `write_manifest`, `verify`.
- `util.py`: `brl_to_cents`, `iso_date`, `cpf_is_valid`, `digits_only`, `normalize_name`, `clean_tse`.
- `identity.py`: `resolve_person` (título → CPF → nova pessoa; só preenche campo vazio, nunca sobrescreve).
- `cli.py`: registro dos comandos `elosys <cmd>`. Banco: SQLite via `db.py` + `schema.sql`.

## Convenções
- Cada módulo declara `PARSER_NAME`/`PARSER_VERSION` (coletor) ou `RULE_NAME`/`RULE_VERSION` (regra). Mudou a lógica: suba a versão.
- Coletor em lote é **rewrite-only**: `reset_source(con, SOURCE_NAME, _OWNED_TABLES)` apaga só as próprias tabelas e reconstrói.
  Exceções incrementais documentadas: `receita/cnpj.py` e `tse/photo_urls.py`.
- Doador/fornecedor que nunca foi candidato **não** vira linha em `people`.
- Downloads HTTP usam `curl_cffi` (o TSE bloqueia clientes Python comuns com 403).
- Chaves externas só por env: `DEEPSEEK_API_KEY`, `GEMINI_API_KEY`, `APIFY_TOKEN`, `APIFY_ACTOR`.
- Python 3.12, ruff com line-length 120.

## Testes
- `tests/test_<módulo>.py`, um por coletor/regra, com fixtures pequenas em memória (sem rede).
- Rode via subagente `test-runner`: `uv run pytest -q tests/test_<módulo>.py`.
- Toda regra nova precisa de teste cobrindo: caso positivo, caso negativo e "sinal sempre tem evidência".

## Não fazer
- Não baixar dados reais do TSE/Receita durante a sessão sem pedir (são centenas de MB).
- Não ler `elosys.db`, `dados_tmp/` nem CSVs brutos. Para entender o formato, use os testes ou peça uma amostra.
