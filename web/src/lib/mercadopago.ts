export const MERCADO_PAGO_ACCESS_TOKEN =
  process.env.MERCADO_PAGO_ACCESS_TOKEN ||
  "APP_USR-2862670139730107-050108-7a804406bc34582c9127007453a858c8-716762404";

export const MERCADO_PAGO_PUBLIC_KEY =
  process.env.NEXT_PUBLIC_MERCADO_PAGO_PUBLIC_KEY ||
  "APP_USR-81e528fa-a4a7-4dff-8378-0af5074227f5";

export type PlanType = "pro_monthly" | "pro_annual" | "dossier_single";

export const MP_PLANS_CONFIG: Record<
  PlanType,
  {
    id: PlanType;
    title: string;
    description: string;
    unit_price: number;
  }
> = {
  pro_monthly: {
    id: "pro_monthly",
    title: "Eletto Perito & Jurídico Pro (Mensal)",
    description: "Auditoria eleitoral completa com dossiês periciais em PDF ilimitados e análise de redes.",
    unit_price: 490.0,
  },
  pro_annual: {
    id: "pro_annual",
    title: "Eletto Perito & Jurídico Pro (Anual - 20% OFF)",
    description: "Assinatura anual completa do Eletto Pro faturada anualmente com 2 meses gratuitos.",
    unit_price: 4680.0,
  },
  dossier_single: {
    id: "dossier_single",
    title: "Dossiê Pericial Avulso Oficial",
    description: "Emissão única de laudo pericial com certificação SHA-256 e ata de custódia auditável.",
    unit_price: 79.0,
  },
};

export async function createPreference(params: {
  userId: number;
  userEmail: string;
  userName?: string;
  planType: PlanType;
  origin: string;
}): Promise<{ id: string; init_point: string; sandbox_init_point: string }> {
  const plan = MP_PLANS_CONFIG[params.planType] || MP_PLANS_CONFIG.pro_monthly;

  // Split name if available
  const nameParts = (params.userName || "Cliente Eletto").trim().split(" ");
  const firstName = nameParts[0] || "Cliente";
  const lastName = nameParts.slice(1).join(" ") || "Eletto";

  const isHttps = params.origin.startsWith("https://");

  const preferencePayload: Record<string, any> = {
    items: [
      {
        id: plan.id,
        title: plan.title,
        description: plan.description,
        quantity: 1,
        currency_id: "BRL",
        unit_price: plan.unit_price,
      },
    ],
    payer: {
      email: params.userEmail,
      name: firstName,
      surname: lastName,
    },
    back_urls: {
      success: `${params.origin}/checkout/sucesso?provider=mercadopago`,
      failure: `${params.origin}/planos?status=failure`,
      pending: `${params.origin}/checkout/sucesso?provider=mercadopago&status=pending`,
    },
    external_reference: params.userId.toString(),
    metadata: {
      user_id: params.userId.toString(),
      plan_type: params.planType,
      user_email: params.userEmail,
    },
    payment_methods: {
      installments: 12,
    },
    statement_descriptor: "ELETTO PRO",
  };

  // Only enable auto_return and notification_url on HTTPS (Mercado Pago rejects auto_return on http/localhost)
  if (isHttps) {
    preferencePayload.auto_return = "approved";
    preferencePayload.notification_url = `${params.origin}/api/webhook/mercadopago`;
  }

  const res = await fetch("https://api.mercadopago.com/checkout/preferences", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${MERCADO_PAGO_ACCESS_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(preferencePayload),
  });

  if (!res.ok) {
    const errorText = await res.text();
    console.error("Erro na API Mercado Pago Preferences:", res.status, errorText);
    throw new Error(`Falha ao criar checkout no Mercado Pago (${res.status})`);
  }

  const data = await res.json();
  return {
    id: data.id,
    init_point: data.init_point,
    sandbox_init_point: data.sandbox_init_point,
  };
}

export async function createPixPayment(params: {
  userId: number;
  userEmail: string;
  userName?: string;
  planType: PlanType;
  origin?: string;
}) {
  const plan = MP_PLANS_CONFIG[params.planType] || MP_PLANS_CONFIG.pro_monthly;

  const nameParts = (params.userName || "Cliente Eletto").trim().split(" ");
  const firstName = nameParts[0] || "Cliente";
  const lastName = nameParts.slice(1).join(" ") || "Eletto";

  const idempotencyKey = `pix-${params.userId}-${params.planType}-${Date.now()}`;

  const body: Record<string, any> = {
    transaction_amount: plan.unit_price,
    description: plan.title,
    payment_method_id: "pix",
    payer: {
      email: params.userEmail,
      first_name: firstName,
      last_name: lastName,
    },
    external_reference: params.userId.toString(),
    metadata: {
      user_id: params.userId.toString(),
      plan_type: params.planType,
      user_email: params.userEmail,
    },
    statement_descriptor: "ELETTO PRO",
  };

  if (params.origin && params.origin.startsWith("https://")) {
    body.notification_url = `${params.origin}/api/webhook/mercadopago`;
  }

  const res = await fetch("https://api.mercadopago.com/v1/payments", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${MERCADO_PAGO_ACCESS_TOKEN}`,
      "Content-Type": "application/json",
      "X-Idempotency-Key": idempotencyKey,
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errorText = await res.text();
    console.error("Erro na API Mercado Pago Payments (PIX):", res.status, errorText);
    throw new Error(`Falha ao gerar PIX no Mercado Pago (${res.status})`);
  }

  const data = await res.json();
  return {
    id: data.id as number,
    status: data.status as string,
    amount: data.transaction_amount as number,
    qrCode: data.point_of_interaction?.transaction_data?.qr_code as string,
    qrCodeBase64: data.point_of_interaction?.transaction_data?.qr_code_base64 as string,
    ticketUrl: data.point_of_interaction?.transaction_data?.ticket_url as string,
    dateOfExpiration: data.date_of_expiration as string,
  };
}

// ---------------------------------------------------------------------------
// Assinatura recorrente (preapproval) — usada só no pro_monthly pago com cartão.
// O PIX não tem cobrança recorrente automática no MP; no PIX o mensal vale 30 dias sem renovação.
// Os avisos de assinatura (subscription_preapproval / subscription_authorized_payment) precisam
// ser ligados no painel "Suas integrações" do MP: o /preapproval não aceita notification_url.
// ---------------------------------------------------------------------------

export type MpPreapproval = {
  id: string;
  status: string; // pending | authorized | paused | cancelled
  external_reference?: string | number | null;
  payer_email?: string;
  init_point?: string;
  next_payment_date?: string;
};

export type MpAuthorizedPayment = {
  id: number;
  preapproval_id: string;
  external_reference?: string | number | null;
  transaction_amount: number | string;
  status: string; // scheduled | processed | recycling | cancelled
  payment?: { id: number; status: string; status_detail?: string } | null;
};

async function mpFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`https://api.mercadopago.com${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${MERCADO_PAGO_ACCESS_TOKEN}`,
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
    cache: "no-store",
  });
  if (!res.ok) {
    const errorText = await res.text();
    console.error(`Erro na API Mercado Pago ${init?.method || "GET"} ${path}:`, res.status, errorText);
    throw new Error(`Falha na API do Mercado Pago (${res.status})`);
  }
  return res.json() as Promise<T>;
}

/** Cria a assinatura mensal pendente; o cliente informa o cartão na página do MP (init_point). */
export async function createMonthlySubscription(params: {
  userId: number;
  userEmail: string;
  origin: string;
}): Promise<{ id: string; init_point: string }> {
  const plan = MP_PLANS_CONFIG.pro_monthly;
  // O MP recusa back_url sem https (ex.: localhost). Em desenvolvimento, MP_BACK_URL_ORIGIN define a origem de retorno.
  const backOrigin = params.origin.startsWith("https://")
    ? params.origin
    : process.env.MP_BACK_URL_ORIGIN || params.origin;
  const data = await mpFetch<MpPreapproval>("/preapproval", {
    method: "POST",
    body: JSON.stringify({
      reason: plan.title,
      external_reference: params.userId.toString(),
      payer_email: params.userEmail,
      auto_recurring: {
        frequency: 1,
        frequency_type: "months",
        transaction_amount: plan.unit_price,
        currency_id: "BRL",
      },
      back_url: `${backOrigin}/checkout/sucesso?provider=mercadopago_assinatura`,
      status: "pending",
    }),
  });
  if (!data.init_point) throw new Error("Mercado Pago não devolveu o link da assinatura.");
  return { id: data.id, init_point: data.init_point };
}

export function getPreapproval(id: string) {
  return mpFetch<MpPreapproval>(`/preapproval/${encodeURIComponent(id)}`);
}

export function cancelPreapproval(id: string) {
  return mpFetch<MpPreapproval>(`/preapproval/${encodeURIComponent(id)}`, {
    method: "PUT",
    body: JSON.stringify({ status: "cancelled" }),
  });
}

export function getAuthorizedPayment(id: string | number) {
  return mpFetch<MpAuthorizedPayment>(`/authorized_payments/${encodeURIComponent(String(id))}`);
}

export async function searchAuthorizedPayments(preapprovalId: string) {
  const data = await mpFetch<{ results?: MpAuthorizedPayment[] }>(
    `/authorized_payments/search?preapproval_id=${encodeURIComponent(preapprovalId)}`
  );
  return data.results || [];
}

export async function getPayment(paymentId: string | number) {
  const res = await fetch(`https://api.mercadopago.com/v1/payments/${paymentId}`, {
    headers: {
      Authorization: `Bearer ${MERCADO_PAGO_ACCESS_TOKEN}`,
    },
    cache: "no-store",
  });

  if (!res.ok) {
    const errorText = await res.text();
    console.error("Erro ao consultar pagamento no Mercado Pago:", res.status, errorText);
    throw new Error(`Pagamento ${paymentId} não encontrado no Mercado Pago`);
  }

  return res.json();
}
