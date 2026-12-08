-- Assinatura do Pro, vencimento do plano e registro de compras (frente saas).
-- Idempotente: pode rodar mais de uma vez. Rodar manualmente no Postgres de produção:
--   psql "$DATABASE_URL" -f database/schema_pg_billing.sql
-- Obs.: a criação de app_user/app_session não está versionada aqui (ver docs/frentes/banco.md).

ALTER TABLE app_user ADD COLUMN IF NOT EXISTS plan_type TEXT;            -- pro_monthly | pro_annual
ALTER TABLE app_user ADD COLUMN IF NOT EXISTS plan_expires_at TIMESTAMPTZ; -- NULL = sem vencimento (concessão manual)
ALTER TABLE app_user ADD COLUMN IF NOT EXISTS mp_preapproval_id TEXT;    -- assinatura recorrente no Mercado Pago

-- Uma linha por pagamento aprovado. mp_payment_id único garante que o mesmo pagamento
-- não estende o plano duas vezes (webhook, /api/checkout/status e /checkout/sucesso processam o mesmo pagamento).
CREATE TABLE IF NOT EXISTS app_purchase (
  id                BIGSERIAL PRIMARY KEY,
  user_id           INTEGER NOT NULL,
  plan_type         TEXT NOT NULL,          -- pro_monthly | pro_annual | dossier_single
  mp_payment_id     TEXT NOT NULL UNIQUE,
  mp_preapproval_id TEXT,                   -- preenchido quando a cobrança veio da assinatura
  amount_cents      INTEGER NOT NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_app_purchase_user ON app_purchase (user_id);
CREATE INDEX IF NOT EXISTS idx_app_user_preapproval ON app_user (mp_preapproval_id);

-- Quem já era Pro antes desta migração ganha 30 dias a partir de agora (decisão de 2026-12-08).
UPDATE app_user
   SET plan_expires_at = NOW() + INTERVAL '30 days'
 WHERE plan = 'pro' AND plan_expires_at IS NULL;
