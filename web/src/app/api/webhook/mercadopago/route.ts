import { NextRequest, NextResponse } from "next/server";
import { getPayment } from "@/lib/mercadopago";
import { getPool } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const url = new URL(req.url);
    const topic = url.searchParams.get("topic") || url.searchParams.get("type");
    const idFromQuery = url.searchParams.get("id") || url.searchParams.get("data.id");

    const body = await req.json().catch(() => ({}));
    const id = idFromQuery || body?.data?.id || body?.id;
    const action = body?.action || body?.type || topic;

    if (!id) {
      return NextResponse.json({ ok: true, message: "Evento sem ID de pagamento" });
    }

    if (action && !action.includes("payment")) {
      return NextResponse.json({ ok: true, message: "Ignorado (não é evento de pagamento)" });
    }

    // Retrieve payment details securely from Mercado Pago
    const payment = await getPayment(id);

    if (payment && payment.status === "approved") {
      const userId = payment.external_reference || payment.metadata?.user_id;
      if (userId) {
        const pool = getPool();
        await pool.query(
          `UPDATE app_user
           SET plan = 'pro', plan_status = 'active', credits = 999, updated_at = NOW()
           WHERE id = $1`,
          [Number(userId)]
        );
        console.log(
          `[Webhook Mercado Pago] Usuário ID ${userId} promovido a PRO com sucesso via Pagamento ${id}`
        );
      }
    }

    return NextResponse.json({ ok: true, paymentId: id });
  } catch (err: any) {
    console.error("[Webhook Mercado Pago] Erro ao processar notificação:", err);
    // Return 200 so Mercado Pago does not retry indefinitely for unparseable webhooks
    return NextResponse.json({ ok: false, error: err.message }, { status: 200 });
  }
}

export async function GET() {
  return NextResponse.json({ ok: true, service: "Mercado Pago Webhook Eletto" });
}
