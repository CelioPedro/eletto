# Frente: dados (ETL + regras de sinal)

## Estado atual
- Coletores (`elosys <cmd>`): `tse-candidates`, `tse-accounts`, `tse-social`, `tse-assets`, `tse-photo-urls`,
  `receita-cnpj` (incremental), `transparencia-sanctions`, `transparencia-earmarks`, `social-x` (Apify, experimento: não roda em produção).
- Regras: `rule-circular-donations`, `rule-disproportionate-expense`, `candidate_supplier_partner`,
  `ai-review` (DeepSeek, triagem dos sinais financeiros), `social-review` (Gemini, triagem de discurso).
- `manifest`/`verify`: prova de integridade (rebaixa cada URL e confere o SHA-256).
- 11 arquivos de teste em `tests/`, um por coletor/regra.
- Saída: SQLite `elosys.db` + `manifest.json` + `<nome>_report.json`.

## Arquivos-chave
`elosys/cli.py`, `elosys/provenance.py`, `elosys/identity.py`, `elosys/tse/*`, `elosys/rules/*`, `tests/*`

## Decisões vigentes
- Rewrite-only (exceto `receita/cnpj.py` e `tse/photo_urls.py`, que são caches incrementais).
- Errar para menos na identidade: CPF ambíguo é descartado (`rejected_cpf`), não fundido.
- Fotos: guardar só a URL oficial, nunca a imagem.
- IA é triagem, não veredito.
- `social-x` (Apify) foi experimento e não roda em produção.

## Próximos passos
1. Decidir onde vivem as regras: `web/scripts/populate_supplier_partners.js` e `run_gemini_review.js` reimplementam
   no Postgres o que `rules/candidate_supplier_partner.py` e `rules/ai_review.py` fazem no SQLite. Escolher uma fonte só.
2. Junto com a frente banco, automatizar a ida dos dados do SQLite para o Postgres (ver `banco.md`).
   Hoje não há nenhum script de carga no repo: a carga de produção foi feita fora dele.
3. Organizar os relatórios: `tse_social_report.json` está duplicado na raiz e em `archive/etl_reports/`.
   O `.gitignore` diz que os reports são versionados. Definir uma pasta (ex.: `reports/`).

## Dúvidas em aberto
(nenhuma)

## Log
- 2026-12-01: arquivo criado na migração para o Claude Code (mapeamento inicial).
- 2026-12-02: respondida a dúvida sobre `social-x` (experimento, fora da produção) e à de carga no Postgres (sem script no repo).
