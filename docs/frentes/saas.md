# Frente: saas (auth, planos, pagamento)

## Estado atual
- Auth própria: `app_user` + `app_session` (`web/src/lib/auth.ts`, `api/auth/{login,register,logout,me,toggle-plan}`).
- Planos: `free` (3 créditos) e `pro` (999 créditos). Tipos de compra: `pro_monthly`, `pro_annual`, `dossier_single`.
- Pagamento: **Mercado Pago** (PIX + checkout transparente) em `web/src/lib/mercadopago.ts`,
  `api/checkout/{create-session,pix,status}`, `api/webhook/mercadopago` (o webhook reconsulta o pagamento na API antes de ativar o plano).
- `toggle-plan` restrito a admin.
- `web/src/lib/stripe.ts` e menções a Stripe na página de sucesso são restos.

## Arquivos-chave
`web/src/lib/{auth,mercadopago}.ts`, `web/src/app/api/{auth,checkout,webhook}/**`, `web/src/components/{auth,checkout,planos}/*`

## Decisões vigentes
- Gateway = Mercado Pago.
- Preços valem pelo código (`unit_price` em `mercadopago.ts`): dossiê avulso R$ 79, Pro mensal R$ 490, Pro anual R$ 4.680.

## Próximos passos
1. **URGENTE (segurança)**: o Access Token e a Public Key do Mercado Pago estão como valor padrão em `mercadopago.ts`
   num repo público. (a) Revogar/renovar no painel do MP (feito pelo Celio); (b) remover os valores padrão e
   falhar com erro claro se a env não existir; (c) conferir que a produção tem as envs antes do deploy.
2. Remover `stripe.ts` e as referências a Stripe; atualizar docs que citam Stripe.
3. Validar a assinatura `x-signature` no webhook do MP (defesa extra além da reconsulta).
4. Recuperação de senha e verificação de e-mail.
5. Definir a renovação do `pro_monthly` (assinatura recorrente ou compra avulsa por mês?).

## Dúvidas em aberto
- Os créditos são consumidos por quê exatamente (dossiê, minuta, exportação)?

## Log
- 2026-12-01: arquivo criado na migração para o Claude Code (mapeamento inicial).
