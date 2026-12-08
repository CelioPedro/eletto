import Link from "next/link";
import { getPayment, getPreapproval, MP_PLANS_CONFIG, PlanType } from "@/lib/mercadopago";
import { applyOneOffPayment, linkAuthorizedSubscription } from "@/lib/billing";
import { formatBRL } from "@/lib/format";
import { PageHeader } from "@/components/shell/shell-context";

export const dynamic = "force-dynamic";

export default async function CheckoutSucessoPage({
  searchParams,
}: PageProps<"/checkout/sucesso">) {
  const sp = await searchParams;

  const mpPaymentId =
    typeof sp.payment_id === "string"
      ? sp.payment_id
      : typeof sp.collection_id === "string"
      ? sp.collection_id
      : null;
  const preapprovalId = typeof sp.preapproval_id === "string" ? sp.preapproval_id : null;

  let isPaid = false;
  let amountCents = 0;
  let customerEmail = "Cliente Eletto";
  let transactionId = "";
  let paymentMethodLabel = "Mercado Pago (PIX / Cartão)";
  let planType: PlanType | null = null;
  let isSubscription = false;

  // 1. Pagamento avulso (preference/PIX): só vale o status reconsultado na API do MP,
  //    nunca o que vem na URL.
  if (mpPaymentId) {
    try {
      const payment = await getPayment(mpPaymentId);
      if (payment && payment.status === "approved") {
        isPaid = true;
        amountCents = Math.round((payment.transaction_amount || 0) * 100);
        customerEmail = payment.payer?.email || "Cliente Eletto";
        transactionId = `MP-${payment.id}`;
        paymentMethodLabel =
          payment.payment_type_id === "bank_transfer"
            ? "Mercado Pago (PIX Instantâneo)"
            : "Mercado Pago (Cartão de Crédito)";
        ({ planType } = await applyOneOffPayment(payment));
      }
    } catch (err) {
      console.error("Erro ao verificar pagamento Mercado Pago:", err);
    }
  }

  // 2. Assinatura mensal (retorno do checkout de assinatura do MP com ?preapproval_id=).
  if (!isPaid && preapprovalId) {
    try {
      const pre = await getPreapproval(preapprovalId);
      if (pre.status === "authorized") {
        isPaid = true;
        isSubscription = true;
        planType = "pro_monthly";
        amountCents = Math.round(MP_PLANS_CONFIG.pro_monthly.unit_price * 100);
        customerEmail = pre.payer_email || "Cliente Eletto";
        transactionId = `MP-ASSINATURA-${pre.id}`;
        paymentMethodLabel = "Mercado Pago (Assinatura no Cartão)";
        await linkAuthorizedSubscription(Number(pre.external_reference), pre.id);
      }
    } catch (err) {
      console.error("Erro ao verificar assinatura Mercado Pago:", err);
    }
  }

  const isDossier = planType === "dossier_single";

  // If not yet verified or still pending
  if (!isPaid) {
    return (
      <div className="py-12 max-w-xl mx-auto text-center">
        <PageHeader group="eletto" current="Checkout" />
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-8">
          <div className="text-3xl mb-3">⏳</div>
          <h1 className="text-lg font-bold text-[var(--fg-1)]">Aguardando confirmação</h1>
          <p className="mt-2 text-xs text-[var(--muted)]">
            Se você efetuou o pagamento via PIX ou Cartão, a compensação pode levar alguns segundos.
            Assim que processado pelo Mercado Pago, sua conta será liberada automaticamente.
          </p>
          <div className="mt-6 flex items-center justify-center gap-3">
            <Link href="/" className="btn btn--primary text-xs py-2">
              Ir para o Painel
            </Link>
            <Link href="/planos" className="btn text-xs py-2">
              Voltar aos Planos
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="py-12 max-w-2xl mx-auto">
      <PageHeader group="eletto" current={isDossier ? "Compra Confirmada" : "Assinatura Confirmada"} />

      <div className="overflow-hidden rounded-2xl border-2 border-emerald-500/40 bg-[var(--card-tone)] shadow-2xl">
        {/* Celebration Header */}
        <div className="bg-gradient-to-r from-emerald-600 to-teal-700 px-8 py-8 text-center text-white">
          <div className="mx-auto flex size-14 items-center justify-center rounded-full bg-white text-emerald-600 text-2xl font-bold shadow-lg mb-3">
            ✓
          </div>
          <span className="rounded-full bg-white/20 px-3 py-1 font-mono text-[11px] font-bold uppercase tracking-wider text-white">
            {paymentMethodLabel}
          </span>
          <h1 className="mt-2 text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
            {isDossier ? "Compra do dossiê confirmada" : "Bem-vindo ao Eletto Pro!"}
          </h1>
          <p className="mt-1 text-xs text-emerald-100 max-w-md mx-auto">
            {isDossier
              ? "O pagamento do dossiê avulso foi registrado. Seu plano atual não foi alterado."
              : isSubscription
              ? "Sua assinatura mensal foi autorizada e renova automaticamente no cartão. A primeira cobrança é feita pelo Mercado Pago em até 1 hora; se uma cobrança for recusada, a conta volta ao plano gratuito."
              : "Seu plano Pro foi ativado. Você agora tem acesso irrestrito à inteligência pericial e dossiês oficiais sem marca d'água."}
          </p>
        </div>

        {/* Receipt Details */}
        <div className="p-8">
          <div className="rounded-xl border border-[var(--border-2)] bg-[var(--surface)] p-5 text-xs space-y-3 font-mono">
            <div className="flex items-center justify-between border-b border-[var(--border-1)] pb-2.5">
              <span className="text-[var(--muted)]">Status da Transação:</span>
              <span className="font-bold text-emerald-500 flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-emerald-500 animate-pulse" />
                PAGO & HOMOLOGADO
              </span>
            </div>

            <div className="flex items-center justify-between border-b border-[var(--border-1)] pb-2.5">
              <span className="text-[var(--muted)]">Forma de Pagamento:</span>
              <span className="font-bold text-[var(--fg-1)]">{paymentMethodLabel}</span>
            </div>

            <div className="flex items-center justify-between border-b border-[var(--border-1)] pb-2.5">
              <span className="text-[var(--muted)]">Valor Faturado:</span>
              <span className="font-bold text-base text-[var(--fg-1)]">
                {formatBRL(amountCents)}
              </span>
            </div>

            <div className="flex items-center justify-between border-b border-[var(--border-1)] pb-2.5">
              <span className="text-[var(--muted)]">E-mail Cadastrado:</span>
              <span className="text-[var(--fg-1)]">{customerEmail}</span>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-[var(--muted)]">Identificador da Transação:</span>
              <span className="text-[10px] text-[var(--muted-2)] truncate max-w-[240px]">
                {transactionId || "Homologado"}
              </span>
            </div>
          </div>

          {/* Unlocked Benefits */}
          <div className={isDossier ? "hidden" : "mt-6 space-y-2"}>
            <div className="font-mono text-[10.5px] uppercase font-bold tracking-wider text-[var(--muted-2)] mb-2">
              Recursos Pro Liberados na sua Conta:
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              <div className="flex items-center gap-2 text-[var(--fg-1)]">
                <span className="text-emerald-500">✓</span> Dossiês Periciais em PDF sem marca d&apos;água
              </div>
              <div className="flex items-center gap-2 text-[var(--fg-1)]">
                <span className="text-emerald-500">✓</span> Personalização de Timbre com sua OAB
              </div>
              <div className="flex items-center gap-2 text-[var(--fg-1)]">
                <span className="text-emerald-500">✓</span> Grafo profundo de correlação eleitoral
              </div>
              <div className="flex items-center gap-2 text-[var(--fg-1)]">
                <span className="text-emerald-500">✓</span> Exportação irrestrita de dados em CSV
              </div>
            </div>
          </div>

          {/* Action CTAs */}
          <div className="mt-8 flex flex-col sm:flex-row items-center gap-3">
            <Link
              href="/"
              className="btn btn--primary w-full sm:w-auto flex-1 justify-center py-2.5 text-xs font-bold shadow-md"
            >
              Começar a Explorar o Eletto Pro
            </Link>
            <Link
              href="/grafo"
              className="btn w-full sm:w-auto flex-1 justify-center py-2.5 text-xs font-medium"
            >
              Explorar Grafo de Redes
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
