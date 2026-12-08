import { NextResponse } from "next/server";
import { createMonthlySubscription, createPreference, PlanType } from "@/lib/mercadopago";
import { getSessionUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json(
        { error: "Faça login ou crie sua conta para assinar." },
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

    // Pro mensal no cartão = assinatura com renovação automática.
    if (planType === "pro_monthly") {
      const subscription = await createMonthlySubscription({
        userId: user.id,
        userEmail: user.email,
        origin,
      });
      return NextResponse.json({ ok: true, url: subscription.init_point });
    }

    const preference = await createPreference({
      userId: user.id,
      userEmail: user.email,
      userName: user.name,
      planType,
      origin,
    });

    return NextResponse.json({ ok: true, url: preference.init_point });
  } catch (err: unknown) {
    console.error("Erro ao criar sessão de checkout no Mercado Pago:", err);
    return NextResponse.json(
      { error: (err as Error).message || "Erro interno ao iniciar pagamento no Mercado Pago." },
      { status: 500 }
    );
  }
}
