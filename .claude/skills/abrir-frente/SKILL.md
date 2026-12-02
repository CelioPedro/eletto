---
name: abrir-frente
description: Inicia uma sessão de trabalho numa frente do projeto (dados, banco, web, saas, infra, negocio, juridico) carregando só o contexto dela.
argument-hint: "[frente] [tarefa opcional]"
disable-model-invocation: true
---

Frente: $0
Tarefa (se informada): $ARGUMENTS

1. Leia `docs/frentes/$0.md`. Se não existir, liste os arquivos de `docs/frentes/` e pergunte qual é a frente.
2. **Não** explore outros arquivos ainda. O CLAUDE.md da pasta da frente carrega sozinho quando você abrir arquivos dela.
3. Responda em até 10 linhas:
   - onde a frente parou (1–2 linhas)
   - o próximo passo da lista
   - dúvidas em aberto que bloqueiam esse passo, se houver
4. Se uma tarefa foi informada, proponha um plano curto (3–6 passos, com os arquivos que pretende tocar) e espere aprovação.
   Se não, pergunte se seguimos com o próximo passo da lista.
