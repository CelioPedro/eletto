import { NextRequest, NextResponse } from "next/server";
import { getPayment } from "@/lib/mercadopago";
import { getPool } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const url = new URL(req.url);
    const paymentId = url.searchParams.get("paymentId");

    if (!paymentId) {
      return NextResponse.json({ error: "Parâmetro paymentId é obrigatório" }, { status: 400 });
    }

    const payment = await getPayment(paymentId);
    const isApproved = payment.status === "approved";

    if (isApproved) {
      const targetUserId = payment.external_reference || payment.metadata?.user_id;
      if (targetUserId) {
        const pool = getPool();
        await pool.query(
          `UPDATE app_user
           SET plan = 'pro', plan_status = 'active', credits = 999, updated_at = NOW()
           WHERE id = $1`,
          [Number(targetUserId)]
        );
      }
    }

    return NextResponse.json({
      ok: true,
      status: payment.status,
      statusDetail: payment.status_detail,
      approved: isApproved,
      amount: payment.transaction_amount,
    });
  } catch (err: any) {
    console.error("Erro na API /api/checkout/status:", err);
    return NextResponse.json(
      { error: err.message || "Erro ao consultar status do pagamento" },
      { status: 500 }
    );
  }
}
