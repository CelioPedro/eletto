import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { cancelPreapproval } from "@/lib/mercadopago";
import { markSubscriptionCancelled } from "@/lib/billing";

export const dynamic = "force-dynamic";

// Cancela a renovação automática do Pro mensal. O Pro continua até plan_expires_at (mês já pago).
export async function POST() {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Faça login para gerenciar sua assinatura." }, { status: 401 });
    }
    if (!user.mpPreapprovalId) {
      return NextResponse.json({ error: "Não há assinatura recorrente ativa nesta conta." }, { status: 404 });
    }

    await cancelPreapproval(user.mpPreapprovalId);
    await markSubscriptionCancelled(user.mpPreapprovalId);

    return NextResponse.json({ ok: true, planExpiresAt: user.planExpiresAt });
  } catch (err: unknown) {
    console.error("Erro ao cancelar assinatura no Mercado Pago:", err);
    return NextResponse.json(
      { error: (err as Error).message || "Erro ao cancelar a assinatura." },
      { status: 500 }
    );
  }
}
