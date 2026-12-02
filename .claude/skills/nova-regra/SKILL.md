---
name: nova-regra
description: Roteiro para criar ou alterar uma regra de detecção de sinais/anomalias (ex. doação circular, sócio-fornecedor, despesa desproporcional) no ETL e expô-la na web em /sinais.
argument-hint: "[nome da regra]"
---

Regra: $ARGUMENTS

Modelo: `elosys/rules/disproportionate_expense.py` (simples) ou `circular_donations.py` (grafo).
Leia só o modelo e a seção 7 de `docs/COMO_FUNCIONA.md` (a subseção da regra parecida).

Passos:
1. **Plano primeiro**: hipótese da anomalia, dados usados, parâmetros/limiares, severidade, falsos positivos esperados.
   Mostre ao usuário e espere aprovação.
2. Módulo `elosys/rules/<regra>.py` com `RULE_NAME`, `RULE_VERSION` e `run(con) -> dict`:
   grava `rule_run` (versão + parâmetros), `signal`, `signal_actor` e **sempre** `signal_evidence` apontando para as linhas brutas.
   Alterou a lógica de uma regra existente: suba `RULE_VERSION`.
3. Registre em `elosys/cli.py` (padrão `rule-<nome>`).
4. Teste `tests/test_<regra>.py`: caso positivo, caso negativo, limiar na borda, e "todo sinal tem evidência".
   Rode via subagente `test-runner`.
5. Web (se pedido): consultas novas em `web/src/lib/queries.ts` junto das outras de sinais
   (localize com Grep `getCircularDonation` ou similar, não leia o arquivo inteiro), página em `web/src/app/sinais/<regra>/`.
   Texto da UI em linguagem de indício (glossário), com explicação do método e link para a fonte.
6. Documente em `docs/COMO_FUNCIONA.md` §7 e atualize `docs/frentes/dados.md` (e `web.md` se mexeu na web).
