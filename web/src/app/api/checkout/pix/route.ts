import { NextRequest, NextResponse } from "next/server";
import { createPixPayment, MP_PLANS_CONFIG, PlanType } from "@/lib/mercadopago";
import { getSessionUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json(
        { error: "Faça login ou cadastre-se para gerar o PIX." },
        { status: 401 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const planType: PlanType =
      body.planType === "annual"
        ? "pro_annual"
        : body.planType === "dossier"
        ? "dossier_single"
        : "pro_monthly";

    const host = req.headers.get("host") || "eletto-pro.163.176.60.109.sslip.io";
    const proto =
      req.headers.get("x-forwarded-proto") || (host.includes("localhost") ? "http" : "https");
    const origin = `${proto}://${host}`;

    const pix = await createPixPayment({
      userId: user.id,
      userEmail: user.email,
      userName: user.name,
      planType,
      origin,
    });

    const plan = MP_PLANS_CONFIG[planType];

    return NextResponse.json({
      ok: true,
      paymentId: pix.id,
      qrCode: pix.qrCode,
      qrCodeBase64: pix.qrCodeBase64,
      amount: pix.amount,
      planTitle: plan.title,
      ticketUrl: pix.ticketUrl,
      dateOfExpiration: pix.dateOfExpiration,
    });
  } catch (err: any) {
    console.error("Erro na API /api/checkout/pix:", err);
    return NextResponse.json(
      { error: err.message || "Erro ao gerar PIX no Mercado Pago." },
      { status: 500 }
    );
  }
}
