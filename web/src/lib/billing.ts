import { getPool } from "./db";
import {
  MP_PLANS_CONFIG,
  PlanType,
  MpAuthorizedPayment,
  searchAuthorizedPayments,
} from "./mercadopago";

// Regras de plano (decisões de 2026-12-08, docs/frentes/saas.md):
// - Pro mensal (PIX ou cartão avulso) = +1 mês; Pro anual = +1 ano. Pagar antes do vencimento soma ao prazo restante.
// - Pro mensal por assinatura (cartão): cada cobrança aprovada = +1 mês, com 1 dia de folga na primeira
//   (o MP cobra até ~1h depois da adesão). Cobrança recusada → o plano vence e volta para o free.
// - Ao virar Pro, credits = 999 (sobrescreve). Ao vencer, volta para free com credits = 0.
// - Dossiê avulso só registra a compra; não muda o plano.

const PLAN_TYPES: PlanType[] = ["pro_monthly", "pro_annual", "dossier_single"];

function asPlanType(value: unknown): PlanType | null {
  return typeof value === "string" && (PLAN_TYPES as string[]).includes(value)
    ? (value as PlanType)
    : null;
}

/** Tipo de plano de um pagamento avulso criado por nós (preference ou PIX), via metadata. */
export function planTypeFromPayment(payment: { metadata?: Record<string, unknown> } | null): PlanType | null {
  return asPlanType(payment?.metadata?.plan_type);
}

type ExpiryMode = "one_off" | "subscription";

function expirySql(planType: PlanType, mode: ExpiryMode): string | null {
  if (planType === "dossier_single") return null;
  const step = planType === "pro_annual" ? "INTERVAL '1 year'" : "INTERVAL '1 month'";
  return mode === "subscription"
    ? `GREATEST(COALESCE(plan_expires_at, NOW()), NOW() + INTERVAL '1 day') + ${step}`
    : `GREATEST(COALESCE(plan_expires_at, NOW()), NOW()) + ${step}`;
}

/**
 * Registra um pagamento aprovado e aplica o efeito no plano, uma única vez por mp_payment_id.
 * Devolve false se o pagamento já tinha sido processado.
 */
export async function recordApprovedPayment(params: {
  userId: number;
  planType: PlanType;
  mpPaymentId: string | number;
  amount: number | string;
  preapprovalId?: string | null;
}): Promise<boolean> {
  const { userId, planType } = params;
  if (!Number.isInteger(userId) || userId <= 0) return false;

  const amountCents = Math.round(Number(params.amount || 0) * 100);
  const mode: ExpiryMode = params.preapprovalId ? "subscription" : "one_off";
  const pool = getPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const inserted = await client.query(
      `INSERT INTO app_purchase (user_id, plan_type, mp_payment_id, mp_preapproval_id, amount_cents)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (mp_payment_id) DO NOTHING
       RETURNING id`,
      [userId, planType, String(params.mpPaymentId), params.preapprovalId || null, amountCents]
    );
    if (inserted.rowCount === 0) {
      await client.query("ROLLBACK");
      return false;
    }

    const expiry = expirySql(planType, mode);
    if (expiry) {
      await client.query(
        `UPDATE app_user
         SET plan = 'pro', plan_status = 'active', credits = 999, plan_type = $2,
             plan_expires_at = ${expiry}, updated_at = NOW()
         WHERE id = $1`,
        [userId, planType]
      );
    }
    await client.query("COMMIT");
    return true;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/** Aplica um pagamento avulso (preference/PIX) já reconsultado na API do MP. */
export async function applyOneOffPayment(payment: {
  id: number | string;
  status: string;
  transaction_amount?: number;
  external_reference?: string | null;
  metadata?: Record<string, unknown>;
}): Promise<{ planType: PlanType | null; applied: boolean }> {
  const planType = planTypeFromPayment(payment);
  if (payment.status !== "approved" || !planType) return { planType, applied: false };
  const userId = Number(payment.external_reference || payment.metadata?.user_id);
  const applied = await recordApprovedPayment({
    userId,
    planType,
    mpPaymentId: payment.id,
    amount: payment.transaction_amount ?? MP_PLANS_CONFIG[planType].unit_price,
  });
  return { planType, applied };
}

/**
 * Assinatura autorizada pelo cliente: vincula ao usuário e libera o Pro até a 1ª cobrança (1 dia).
 * Só age na primeira vinculação, para que avisos repetidos da mesma assinatura não deem dias extras
 * a quem foi rebaixado por cobrança recusada.
 */
export async function linkAuthorizedSubscription(userId: number, preapprovalId: string) {
  if (!Number.isInteger(userId) || userId <= 0) return;
  await getPool().query(
    `UPDATE app_user
     SET mp_preapproval_id = $2, plan = 'pro', plan_status = 'active', credits = 999,
         plan_type = 'pro_monthly',
         plan_expires_at = GREATEST(COALESCE(plan_expires_at, NOW()), NOW() + INTERVAL '1 day'),
         updated_at = NOW()
     WHERE id = $1 AND mp_preapproval_id IS DISTINCT FROM $2`,
    [userId, preapprovalId]
  );
}

/** Assinatura cancelada (pelo cliente, por nós ou pelo MP após 3 parcelas recusadas). O Pro vale até o vencimento. */
export async function markSubscriptionCancelled(preapprovalId: string) {
  await getPool().query(
    `UPDATE app_user SET plan_status = 'canceled', updated_at = NOW() WHERE mp_preapproval_id = $1`,
    [preapprovalId]
  );
}

async function userIdForPreapproval(preapprovalId: string, fallback?: unknown): Promise<number | null> {
  const res = await getPool().query(`SELECT id FROM app_user WHERE mp_preapproval_id = $1 LIMIT 1`, [
    preapprovalId,
  ]);
  if (res.rows.length > 0) return Number(res.rows[0].id);
  const n = Number(fallback);
  return Number.isInteger(n) && n > 0 ? n : null;
}

/** Cobrança mensal da assinatura: se aprovada, estende o Pro em 1 mês (uma vez por pagamento). */
export async function applyAuthorizedPayment(ap: MpAuthorizedPayment): Promise<boolean> {
  if (!ap.payment || ap.payment.status !== "approved") return false;
  const userId = await userIdForPreapproval(ap.preapproval_id, ap.external_reference);
  if (!userId) return false;
  return recordApprovedPayment({
    userId,
    planType: "pro_monthly",
    mpPaymentId: ap.payment.id,
    amount: ap.transaction_amount,
    preapprovalId: ap.preapproval_id,
  });
}

/** Consulta no MP as cobranças da assinatura e aplica as aprovadas (rede de segurança se o webhook falhar). */
export async function syncSubscriptionCharges(preapprovalId: string) {
  const charges = await searchAuthorizedPayments(preapprovalId);
  for (const ap of charges) {
    await applyAuthorizedPayment(ap);
  }
}

/**
 * Se o Pro venceu, tenta antes sincronizar a assinatura; se continuar vencido, volta para o free.
 * Devolve true se o usuário foi rebaixado.
 */
export async function expirePlanIfDue(user: {
  id: number;
  plan: string;
  planExpiresAt?: string | Date | null;
  mpPreapprovalId?: string | null;
}): Promise<boolean> {
  if (user.plan !== "pro" || !user.planExpiresAt) return false;
  if (new Date(user.planExpiresAt).getTime() > Date.now()) return false;

  if (user.mpPreapprovalId) {
    try {
      await syncSubscriptionCharges(user.mpPreapprovalId);
    } catch (err) {
      console.error("[billing] Falha ao sincronizar assinatura antes do vencimento:", err);
    }
  }

  const res = await getPool().query(
    `UPDATE app_user
     SET plan = 'free', plan_status = 'canceled', credits = 0, plan_type = NULL, updated_at = NOW()
     WHERE id = $1 AND plan = 'pro' AND plan_expires_at IS NOT NULL AND plan_expires_at <= NOW()`,
    [user.id]
  );
  return (res.rowCount ?? 0) > 0;
}
