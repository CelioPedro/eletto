# Frentes de trabalho

Cada arquivo aqui é a **memória de trabalho** de uma frente. É o que o Claude lê no início de uma sessão
para não precisar redescobrir o projeto (e não gastar tokens com isso).

| Arquivo | Frente |
|---|---|
| [dados.md](dados.md) | ETL Python, coletores, regras de sinal |
| [banco.md](banco.md) | Schema, ponte SQLite→Postgres |
| [web.md](web.md) | Produto web (páginas, grafo, dossiê, comparador, minutas) |
| [saas.md](saas.md) | Auth, planos, créditos, Mercado Pago |
| [infra.md](infra.md) | Deploy, servidor, segredos, backups |
| [negocio.md](negocio.md) | Produto, GTM, comercial, marketing, imprensa |
| [juridico.md](juridico.md) | LGPD, termos, disclaimers, linguagem |

## Formato de cada arquivo (manter curto, até ~80 linhas)

1. **Estado atual**: o que existe e funciona hoje.
2. **Arquivos-chave**: onde mexer.
3. **Decisões vigentes**: o que já foi decidido e não deve ser rediscutido.
4. **Próximos passos**: lista priorizada; o primeiro item é o próximo a fazer.
5. **Dúvidas em aberto**: o que precisa de resposta do Celio.
6. **Log**: últimas 10 sessões (data + 1–3 linhas). As mais antigas vão para `historico/<frente>.md`.

## Rotina

```
/abrir-frente web          # lê web.md e resume onde parou
... trabalho numa tarefa ...
/fechar-sessao             # atualiza web.md (estado, próximos passos, log)
/clear                     # antes de ir para outra tarefa ou frente
```
