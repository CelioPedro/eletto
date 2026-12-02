---
name: fechar-sessao
description: Encerra a sessão atualizando o arquivo de estado da frente (estado, próximos passos, dúvidas e log) para a próxima sessão começar sem redescobrir nada.
argument-hint: "[frente opcional]"
disable-model-invocation: true
---

1. Identifique a frente da sessão (argumento: "$ARGUMENTS"; se vazio, deduza da conversa e confirme se houver dúvida).
2. Edite `docs/frentes/<frente>.md` com Edit (não reescreva o arquivo inteiro):
   - **Estado atual**: só o que mudou de fato nesta sessão.
   - **Próximos passos**: marque/remova o que foi concluído, adicione o que surgiu, reordene por prioridade.
   - **Decisões vigentes**: acrescente decisões tomadas nesta sessão (1 linha cada).
   - **Dúvidas em aberto**: remova as respondidas, acrescente as novas.
   - **Log**: acrescente `- AAAA-MM-DD: <o que foi feito em 1–3 linhas>` (use a data de hoje).
     Se o log passar de 10 entradas, mova as mais antigas para `docs/frentes/historico/<frente>.md`.
3. Se a sessão afetou outra frente (ex.: mudança de schema afeta web), acrescente 1 linha em "Próximos passos" daquela frente.
4. Mantenha o arquivo com até ~80 linhas. Corte texto, não informação útil.
5. Mostre um resumo do diff (poucas linhas) e sugira uma mensagem de commit em português.
6. Lembre o usuário de rodar `/clear` antes da próxima tarefa.
