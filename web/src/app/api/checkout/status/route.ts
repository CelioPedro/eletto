import { NextRequest, NextResponse } from "next/server";
import { getPayment } from "@/lib/mercadopago";
import { applyOneOffPayment } from "@/lib/billing";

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
      await applyOneOffPayment(payment);
    }

    return NextResponse.json({
      ok: true,
      status: payment.status,
      statusDetail: payment.status_detail,
      approved: isApproved,
      amount: payment.transaction_amount,
    });
  } catch (err: unknown) {
    console.error("Erro na API /api/checkout/status:", err);
    return NextResponse.json(
      { error: (err as Error).message || "Erro ao consultar status do pagamento" },
      { status: 500 }
    );
  }
}
