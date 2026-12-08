# Frente: saas (auth, planos, pagamento)

## Estado atual
- Auth própria: `app_user` + `app_session` (`web/src/lib/auth.ts`, `api/auth/{login,register,logout,me,toggle-plan}`).
- Planos: `free` (3 créditos) e `pro` (999 créditos). Tipos de compra: `pro_monthly`, `pro_annual`, `dossier_single`.
- Pagamento: **Mercado Pago** (PIX + checkout transparente) em `web/src/lib/mercadopago.ts`,
  `api/checkout/{create-session,pix,status}`, `api/webhook/mercadopago` (o webhook reconsulta o pagamento na API antes de ativar o plano).
- Créditos (2026-12-02): **só a minuta IA consome**, 1 crédito por geração e só no plano `free`
  (`api/ai/legal-draft/route.ts:22-24`, débito em :115-121, depois da chamada ao Gemini). Dossiê e exportação não consomem.
  Cadastro = 3 créditos; pagamento grava `credits=999` (sobrescreve, não soma) no webhook, em `checkout/status` e em `checkout/sucesso/page.tsx`.
  Não há compra de pacote de créditos. A mensagem 403 promete "minutas e dossiês ilimitados", mas o dossiê não é medido.
- `toggle-plan` restrito a admin.
- `web/src/lib/stripe.ts` e menções a Stripe na página de sucesso são restos.

## Arquivos-chave
`web/src/lib/{auth,mercadopago}.ts`, `web/src/app/api/{auth,checkout,webhook}/**`, `web/src/components/{auth,checkout,planos}/*`

## Decisões vigentes
- Gateway = Mercado Pago.
- Preços valem pelo código (`unit_price` em `mercadopago.ts`): dossiê avulso R$ 79, Pro mensal R$ 490, Pro anual R$ 4.680.
  Confirmado pelo Celio em 2026-12-02 como tabela oficial.
- Ao comprar o Pro, os créditos **viram 999** (sobrescreve, não soma). Comportamento atual mantido (2026-12-08).
- O `pro_monthly` **renova automaticamente** (assinatura recorrente no Mercado Pago) (2026-12-08).

## Próximos passos
1. Implementar renovação automática do `pro_monthly` via assinatura do Mercado Pago (preapproval):
   criação, webhook de cobrança recorrente, cancelamento e o que acontece quando a cobrança falha. Plano antes de codar.
2. Remover `stripe.ts` e as referências a Stripe (inclui o ramo Stripe em `checkout/sucesso/page.tsx:101`); atualizar docs que citam Stripe.
3. Validar a assinatura `x-signature` no webhook do MP (defesa extra além da reconsulta).
4. Recuperação de senha e verificação de e-mail.
5. Corrigir a mensagem 403 da minuta (`api/ai/legal-draft/route.ts:28`), que promete "dossiês ilimitados" embora o dossiê não seja medido.

## Dúvidas em aberto
(nenhuma)

## Log
- 2026-12-01: arquivo criado na migração para o Claude Code (mapeamento inicial).
- 2026-12-02: preços do código confirmados como oficiais (79 / 490 / 4.680); mapeado o consumo de créditos (só minuta IA no plano free).
- 2026-12-08: segredos do MP em `mercadopago.ts` adiados (repo vai ficar privado). Rever antes de abrir o repo.
- 2026-12-08: decidido: créditos viram 999 na compra; `pro_monthly` com renovação automática.
