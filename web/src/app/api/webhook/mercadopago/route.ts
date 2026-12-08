import { NextRequest, NextResponse } from "next/server";
import { getAuthorizedPayment, getPayment, getPreapproval } from "@/lib/mercadopago";
import {
  applyAuthorizedPayment,
  applyOneOffPayment,
  linkAuthorizedSubscription,
  markSubscriptionCancelled,
} from "@/lib/billing";

export const dynamic = "force-dynamic";

// Todo evento é reconsultado na API do MP antes de qualquer efeito: o corpo do aviso não é confiável.
// Tópicos tratados (Webhooks e IPN):
//   payment                          → pagamento avulso (preference / PIX)
//   subscription_preapproval         → assinatura criada/atualizada (IPN: preapproval)
//   subscription_authorized_payment  → cobrança mensal da assinatura (IPN: authorized_payment)
export async function POST(req: NextRequest) {
  try {
    const url = new URL(req.url);
    const body = await req.json().catch(() => ({}));

    const topic: string =
      body?.type || url.searchParams.get("type") || url.searchParams.get("topic") || "";
    const id: string | undefined =
      url.searchParams.get("data.id") || url.searchParams.get("id") || body?.data?.id || body?.id;

    if (!id) {
      return NextResponse.json({ ok: true, message: "Evento sem ID" });
    }

    if (topic === "subscription_preapproval" || topic === "preapproval") {
      const pre = await getPreapproval(String(id));
      if (pre.status === "authorized") {
        await linkAuthorizedSubscription(Number(pre.external_reference), pre.id);
      } else if (pre.status === "cancelled" || pre.status === "canceled" || pre.status === "paused") {
        await markSubscriptionCancelled(pre.id);
      }
      return NextResponse.json({ ok: true, preapprovalId: pre.id, status: pre.status });
    }

    if (topic === "subscription_authorized_payment" || topic === "authorized_payment") {
      const ap = await getAuthorizedPayment(id);
      const applied = await applyAuthorizedPayment(ap);
      return NextResponse.json({ ok: true, authorizedPaymentId: ap.id, applied });
    }

    if (topic === "payment" || (body?.action || "").startsWith("payment.")) {
      const payment = await getPayment(id);
      const { applied } = await applyOneOffPayment(payment);
      if (applied) {
        console.log(`[Webhook Mercado Pago] Pagamento ${id} aplicado ao usuário ${payment.external_reference}`);
      }
      return NextResponse.json({ ok: true, paymentId: id, applied });
    }

    return NextResponse.json({ ok: true, message: `Ignorado (tópico ${topic || "desconhecido"})` });
  } catch (err: unknown) {
    console.error("[Webhook Mercado Pago] Erro ao processar notificação:", err);
    // Return 200 so Mercado Pago does not retry indefinitely for unparseable webhooks
    return NextResponse.json({ ok: false, error: (err as Error).message }, { status: 200 });
  }
}

export async function GET() {
  return NextResponse.json({ ok: true, service: "Mercado Pago Webhook Eletto" });
}
