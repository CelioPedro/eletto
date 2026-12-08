# Frente: jurídico (LGPD, termos, disclaimers, linguagem)

## Estado atual
- Enquadramento: `docs/04_JURIDICO_LGPD_E_COMPLIANCE.md` (bases legais, minimização, disclaimers, requisitos de termos).
- Glossário e guardrails de comunicação: `docs/comercial/00_DIRETRIZES_GERAIS_E_COMPLIANCE.md` §2–§5.
- Aviso legal no `README.md` (indícios, não acusações; proveniência e carimbo de data/hora).
- Nenhum advogado revisou ainda os termos nem o disclaimer (em 2026-12-02).
- ETL não coleta endereço, telefone ou e-mail pessoal (decisão explícita).

## Arquivos-chave
Os acima + prompts de IA em `web/src/app/api/ai/{legal-draft,dossier-summary}/route.ts` (precisam seguir o glossário).

## Decisões vigentes
- Base: dados manifestamente públicos e interesse público (LGPD art. 7º).
- O produto entrega indícios para profissionais habilitados, não vereditos.

## Próximos passos
1. **Revisão jurídica antes de vender**: contratar advogado para revisar termos, disclaimer e linguagem do produto
   (nenhuma revisão feita até agora). Bloqueia a venda. **Depende de terceiro**, não bloqueia o trabalho técnico abaixo.
2. Páginas públicas de Termos de Uso e Política de Privacidade na web (não há rota hoje), seguindo o §4 do doc 04.
3. Revisar se CPFs aparecem completos em URLs/telas (`/cpf/[cpf]`) contra a regra de mascaramento do doc 04.
4. Revisar os prompts das rotas de IA contra o glossário (nada de "fraude"/"corrupção" nas minutas geradas).

## Dúvidas em aberto
(nenhuma)

## Log
- 2026-12-01: arquivo criado na migração para o Claude Code (mapeamento inicial).
- 2026-12-02: registrado que não houve revisão jurídica; revisão virou próximo passo nº 1.
- 2026-12-08: revisão do advogado marcada como dependência externa.
