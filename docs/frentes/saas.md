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
- **Assinatura e vencimento (2026-12-08, falta testar no sandbox do MP)**: regras em `web/src/lib/billing.ts`.
  - `pro_monthly` no cartão = assinatura MP (`/preapproval` pendente → cliente põe o cartão no `init_point`). No PIX = +1 mês sem renovação (o MP não faz recorrência automática por PIX).
  - `app_user.plan_expires_at`: mensal +1 mês, anual +1 ano, somando ao prazo restante. Cobrança da assinatura aprovada = +1 mês. A adesão dá 1 dia de Pro até a 1ª cobrança.
  - Vencido → volta para `free` com `credits=0`, verificado ao carregar a sessão (`getSessionUser` → `expirePlanIfDue`). Antes de rebaixar, consulta `/authorized_payments/search` (caso o webhook não tenha chegado).
  - `app_purchase` registra cada pagamento aprovado; `mp_payment_id` único evita aplicar o mesmo pagamento duas vezes. Dossiê avulso só registra a compra, sem mudar o plano.
  - Webhook trata `payment`, `subscription_preapproval` e `subscription_authorized_payment`. Cancelamento: `POST /api/checkout/cancel-subscription` (o Pro vai até o vencimento).
  - Migração: `database/schema_pg_billing.sql` (deu 30 dias a quem já era Pro).
- `toggle-plan` restrito a admin.
- `web/src/lib/stripe.ts` e menções a Stripe na página de sucesso são restos.

## Arquivos-chave
`web/src/lib/{auth,mercadopago}.ts`, `web/src/app/api/{auth,checkout,webhook}/**`, `web/src/components/{auth,checkout,planos}/*`

## Decisões vigentes
- Gateway = Mercado Pago.
- Preços valem pelo código (`unit_price` em `mercadopago.ts`): dossiê avulso R$ 79, Pro mensal R$ 490, Pro anual R$ 4.680.
  Confirmado pelo Celio em 2026-12-02 como tabela oficial.
- Ao comprar o Pro, os créditos **viram 999** (sobrescreve, não soma). Comportamento atual mantido (2026-12-08).
- O `pro_monthly` **renova automaticamente** no cartão; no PIX vale 1 mês sem renovação (2026-12-08).
- Cobrança recusada → volta para o free; ao vencer, `credits=0` (2026-12-08).
- Quem já era Pro ganhou 30 dias a partir da migração (2026-12-08).
- Dossiê avulso só registra a compra, não dá Pro (2026-12-08).
- **Sem webhook de assinatura** (2026-12-08): o Eletto usa a aplicação MP "ThePirateMax", que é compartilhada com o ThePirate
  e aceita uma única URL de webhook, hoje a do backend do ThePirate. Não mexer nela.
  A assinatura é vinculada na volta para `/checkout/sucesso`, e as renovações são lidas em `/authorized_payments/search` quando o Pro vence.
  Para ter webhook, seria preciso criar uma aplicação MP só do Eletto.

## Próximos passos
1. Testar a assinatura no sandbox: criar contas de teste do MP (vendedor e comprador) e rodar com o token do vendedor de teste
   (o `payer_email` da assinatura precisa ser o e-mail da conta MP que vai pagar). Migração e deploy já feitos em 2026-12-08.
2. Botão "Cancelar assinatura" na UI (a rota já existe) e mostrar a data de vencimento do Pro (`planExpiresAt` já vem na sessão).
3. Remover `stripe.ts` e as referências restantes a Stripe (o ramo Stripe de `checkout/sucesso` já saiu); atualizar docs que citam Stripe.
4. Limite de uso do dossiê avulso: hoje a compra só fica registrada em `app_purchase`, mas o dossiê não é medido.
5. Validar a assinatura `x-signature` no webhook do MP (defesa extra além da reconsulta).
6. Recuperação de senha e verificação de e-mail.
7. Corrigir a mensagem 403 da minuta (`api/ai/legal-draft/route.ts:28`), que promete "dossiês ilimitados" embora o dossiê não seja medido.

## Dúvidas em aberto
(nenhuma)

## Log
- 2026-12-01: arquivo criado na migração para o Claude Code (mapeamento inicial).
- 2026-12-02: preços do código confirmados como oficiais (79 / 490 / 4.680); mapeado o consumo de créditos (só minuta IA no plano free).
- 2026-12-08: segredos do MP em `mercadopago.ts` adiados (repo vai ficar privado). Rever antes de abrir o repo.
- 2026-12-08: decidido: créditos viram 999 na compra; `pro_monthly` com renovação automática.
- 2026-12-08: implementados assinatura MP, vencimento do Pro, `app_purchase` e correção do dossiê que virava Pro.
  Fechada a falha em `checkout/sucesso`, que promovia a Pro o usuário da URL quando ela dizia `status=approved`. Falta testar no sandbox.
- 2026-12-08: migração rodada em produção (1 Pro passou a vencer em 2027-01-07); deploy do 653d574; decidido seguir sem webhook de assinatura.
