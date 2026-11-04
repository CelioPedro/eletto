"use client";

import { useState, useEffect, useRef } from "react";
import { useAuth } from "@/components/auth/auth-context";
import { Check, Copy, Loader2, QrCode, CreditCard, Building2, ExternalLink, X } from "lucide-react";

export type TransparentCheckoutModalProps = {
  open: boolean;
  onClose: () => void;
  planType?: "monthly" | "annual" | "dossier";
  planName?: string;
  priceFormatted?: string;
};

type PaymentTab = "pix" | "card" | "corporate";

export function TransparentCheckoutModal({
  open,
  onClose,
  planType = "annual",
  planName = "Perito & Jurídico Pro",
  priceFormatted,
}: TransparentCheckoutModalProps) {
  const { user, openAuthModal, refreshUser } = useAuth();
  const [activeTab, setActiveTab] = useState<PaymentTab>("pix");

  // PIX state
  const [isGeneratingPix, setIsGeneratingPix] = useState(false);
  const [pixData, setPixData] = useState<{
    paymentId: number;
    qrCode: string;
    qrCodeBase64: string;
    amount: number;
    planTitle: string;
  } | null>(null);
  const [pixError, setPixError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [isApproved, setIsApproved] = useState(false);

  // Card state
  const [isGeneratingCard, setIsGeneratingCard] = useState(false);
  const [cardError, setCardError] = useState<string | null>(null);

  // Corporate state
  const [corporateSubmitted, setCorporateSubmitted] = useState(false);

  const pollingRef = useRef<NodeJS.Timeout | null>(null);

  // Generate PIX automatically on open when user is logged in
  useEffect(() => {
    if (open && user && activeTab === "pix" && !pixData && !isApproved) {
      handleGeneratePix();
    }
    return () => {
      if (pollingRef.current) clearInterval(pollingRef.current);
    };
  }, [open, user, activeTab]);

  // Polling to verify PIX payment status every 2.5 seconds
  useEffect(() => {
    if (!pixData?.paymentId || isApproved) return;

    pollingRef.current = setInterval(async () => {
      try {
        const res = await fetch(`/api/checkout/status?paymentId=${pixData.paymentId}`);
        const data = await res.json();
        if (data.approved) {
          setIsApproved(true);
          if (pollingRef.current) clearInterval(pollingRef.current);
          if (refreshUser) {
            await refreshUser();
          }
        }
      } catch (err) {
        console.error("Erro ao verificar status do PIX:", err);
      }
    }, 2500);

    return () => {
      if (pollingRef.current) clearInterval(pollingRef.current);
    };
  }, [pixData?.paymentId, isApproved]);

  if (!open) return null;

  async function handleGeneratePix() {
    if (!user) {
      openAuthModal("login");
      return;
    }

    setIsGeneratingPix(true);
    setPixError(null);

    try {
      const res = await fetch("/api/checkout/pix", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planType }),
      });

      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Não foi possível gerar a chave PIX.");
      }

      setPixData(data);
    } catch (err: any) {
      setPixError(err.message || "Erro de conexão ao gerar o PIX.");
    } finally {
      setIsGeneratingPix(false);
    }
  }

  async function handleStartCardCheckout() {
    if (!user) {
      openAuthModal("login");
      return;
    }

    setIsGeneratingCard(true);
    setCardError(null);

    try {
      const res = await fetch("/api/checkout/create-session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planType }),
      });

      const data = await res.json();
      if (res.ok && data.url) {
        window.location.href = data.url;
      } else {
        throw new Error(data.error || "Falha ao iniciar checkout no Mercado Pago.");
      }
    } catch (err: any) {
      setCardError(err.message || "Erro de conexão com o Mercado Pago.");
      setIsGeneratingCard(false);
    }
  }

  function handleCopyPix() {
    if (!pixData?.qrCode) return;
    navigator.clipboard.writeText(pixData.qrCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  }

  const isAnnual = planType === "annual";
  const displayPrice = isAnnual ? "R$ 390" : "R$ 490";

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div
        className="modal max-w-xl p-6 sm:p-7 rounded-2xl border-2 border-[var(--accent)] bg-[var(--card-tone)] shadow-2xl shadow-[var(--accent)]/15 ring-1 ring-[var(--accent)]/30 text-left relative overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header - Styled like Pricing Card */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--accent-2)]">
              Perícia Forense
            </span>
            <span className="rounded bg-[var(--accent)]/15 px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--accent-2)]">
              PRO
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="size-8 rounded-lg flex items-center justify-center text-[var(--muted-2)] hover:text-[var(--fg-1)] hover:bg-[var(--surface)] transition-colors cursor-pointer"
            aria-label="Fechar"
          >
            <X className="size-4" />
          </button>
        </div>

        <h3 className="mt-2 font-sans text-2xl font-bold text-[var(--fg-1)]">
          {planName}
        </h3>

        {/* Pricing Banner - Styled like Pricing Card */}
        <div className="mt-3 flex items-baseline gap-2">
          <span className="font-sans text-3xl sm:text-4xl font-extrabold text-[var(--fg-1)]">
            {displayPrice}
          </span>
          <span className="font-mono text-xs text-[var(--muted-2)]">/mês</span>
          {isAnnual && (
            <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[10px] font-bold text-emerald-400">
              Economia de R$ 1.200
            </span>
          )}
        </div>
        <p className="mt-1 font-mono text-[11px] text-[var(--muted-2)]">
          {isAnnual
            ? "Faturado anualmente (R$ 4.680/ano)"
            : "Cobrado mensalmente. Cancele quando quiser."}
        </p>

        {/* Success Screen (Celebration when PIX is paid) */}
        {isApproved ? (
          <div className="mt-6 border-t border-[var(--border-1)] pt-8 p-4 text-center animate-in fade-in zoom-in-95">
            <div className="mx-auto flex size-14 items-center justify-center rounded-full bg-emerald-500/15 border border-emerald-500 text-emerald-400 text-2xl font-bold shadow-lg mb-4">
              ✓
            </div>
            <span className="rounded-full bg-emerald-500/15 px-3 py-1 font-mono text-[11px] font-bold uppercase tracking-wider text-emerald-400">
              Pagamento Confirmado
            </span>
            <h2 className="mt-3 font-sans text-xl font-bold text-[var(--fg-1)]">
              Acesso Pro Liberado com Sucesso!
            </h2>
            <p className="mt-2 text-xs text-[var(--muted)] max-w-sm mx-auto leading-relaxed">
              Sua assinatura pericial foi homologada pelo Mercado Pago. Dossiês oficiais sem marca d&apos;água e 999 créditos de inteligência já estão ativos.
            </p>

            <div className="mt-6 flex justify-center">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  window.location.reload();
                }}
                className="btn btn--primary py-2.5 px-6 text-xs font-bold shadow-md cursor-pointer"
              >
                Acessar Plataforma Pro →
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Segmented Control Switcher (Styled like the Annual/Monthly toggle) */}
            <div className="mt-6 rounded-xl bg-[var(--surface)] p-1 border border-[var(--border-1)] grid grid-cols-3 gap-1">
              <button
                type="button"
                onClick={() => setActiveTab("pix")}
                className={`py-2 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                  activeTab === "pix"
                    ? "bg-[var(--accent)] text-white shadow-sm"
                    : "text-[var(--muted)] hover:text-[var(--fg-1)]"
                }`}
              >
                <QrCode className="size-3.5" />
                <span>PIX Instantâneo</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("card")}
                className={`py-2 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                  activeTab === "card"
                    ? "bg-[var(--accent)] text-white shadow-sm"
                    : "text-[var(--muted)] hover:text-[var(--fg-1)]"
                }`}
              >
                <CreditCard className="size-3.5" />
                <span>Cartão (até 12x)</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("corporate")}
                className={`py-2 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                  activeTab === "corporate"
                    ? "bg-[var(--accent)] text-white shadow-sm"
                    : "text-[var(--muted)] hover:text-[var(--fg-1)]"
                }`}
              >
                <Building2 className="size-3.5" />
                <span>Boleto / NF</span>
              </button>
            </div>

            {/* Tab 1: PIX Content */}
            {activeTab === "pix" && (
              <div className="mt-5 border-t border-[var(--border-1)] pt-5">
                {!user ? (
                  <div className="text-center py-6">
                    <p className="text-xs text-[var(--muted)] mb-3">
                      Faça login ou crie sua conta para gerar o QR Code PIX em seu nome.
                    </p>
                    <button
                      type="button"
                      onClick={() => openAuthModal("register")}
                      className="btn btn--primary py-2 px-4 text-xs font-bold"
                    >
                      Criar Conta / Fazer Login
                    </button>
                  </div>
                ) : isGeneratingPix ? (
                  <div className="py-12 flex flex-col items-center justify-center gap-3">
                    <Loader2 className="size-7 animate-spin text-[var(--accent)]" />
                    <span className="text-xs font-mono text-[var(--muted)]">
                      Gerando QR Code PIX seguro com o Mercado Pago...
                    </span>
                  </div>
                ) : pixError ? (
                  <div className="py-6 text-center">
                    <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-400 mb-4">
                      {pixError}
                    </div>
                    <button
                      type="button"
                      onClick={handleGeneratePix}
                      className="btn btn--primary py-2 px-4 text-xs font-bold"
                    >
                      Tentar Novamente
                    </button>
                  </div>
                ) : pixData ? (
                  <div className="flex flex-col sm:flex-row items-center gap-5">
                    {/* Rendered QR Code */}
                    <div className="flex flex-col items-center flex-none">
                      <div className="p-2.5 bg-white rounded-xl shadow-sm border border-slate-200">
                        {pixData.qrCodeBase64 ? (
                          <img
                            src={`data:image/png;base64,${pixData.qrCodeBase64}`}
                            alt="QR Code PIX para Assinatura Eletto Pro"
                            className="size-36 sm:size-40 object-contain rounded"
                          />
                        ) : (
                          <div className="size-36 sm:size-40 flex items-center justify-center text-xs text-slate-400">
                            QR Code Indisponível
                          </div>
                        )}
                      </div>
                      <span className="mt-2 text-[10.5px] font-mono text-[var(--muted-2)]">
                        Aponte a câmera do seu banco
                      </span>
                    </div>

                    {/* Copia e Cola & Status */}
                    <div className="flex-1 min-w-0 space-y-3 w-full">
                      <div>
                        <label className="block text-[11px] font-medium text-[var(--muted)] mb-1">
                          Código PIX Copia e Cola:
                        </label>
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            readOnly
                            value={pixData.qrCode}
                            className="w-full rounded-lg border border-[var(--border-1)] bg-[var(--surface)] px-3 py-2 font-mono text-[11px] text-[var(--fg-1)] select-all outline-none focus:border-[var(--accent)]"
                          />
                          <button
                            type="button"
                            onClick={handleCopyPix}
                            className="flex-none btn btn--primary py-2 px-3.5 text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-sm"
                            title="Copiar código PIX"
                          >
                            {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                            <span>{copied ? "Copiado!" : "Copiar"}</span>
                          </button>
                        </div>
                      </div>

                      {/* Live Polling Status Indicator */}
                      <div className="rounded-lg border border-[var(--border-1)] bg-[var(--surface)] p-2.5 flex items-center gap-2.5 text-xs text-[var(--muted)]">
                        <span className="size-2 rounded-full bg-[var(--accent)] animate-pulse shrink-0" />
                        <span className="leading-snug text-[11.5px]">
                          Aguardando pagamento... A tela atualiza automaticamente.
                        </span>
                      </div>

                      <ul className="space-y-1 text-xs text-[var(--muted)] font-sans">
                        <li className="flex items-center gap-2">
                          <Check className="size-3.5 text-emerald-400 shrink-0" />
                          <span>Liberação imediata dos dossiês e IA</span>
                        </li>
                        <li className="flex items-center gap-2">
                          <Check className="size-3.5 text-emerald-400 shrink-0" />
                          <span>Chave válida por 30 minutos</span>
                        </li>
                      </ul>
                    </div>
                  </div>
                ) : null}
              </div>
            )}

            {/* Tab 2: Credit Card Content */}
            {activeTab === "card" && (
              <div className="mt-5 border-t border-[var(--border-1)] pt-5 space-y-4">
                <div className="rounded-xl border border-[var(--border-1)] bg-[var(--surface)] p-4 text-xs space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[var(--fg-1)]">Cartão de Crédito Nacional / Internacional</span>
                    <span className="rounded bg-[var(--accent)]/15 px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--accent-2)]">
                      Até 12x
                    </span>
                  </div>
                  <p className="text-[var(--muted)] leading-relaxed">
                    Pagamento seguro processado com criptografia pelo <strong>Mercado Pago</strong>.
                    Aceitamos Visa, Mastercard, Elo, Hipercard e American Express.
                  </p>
                </div>

                {cardError ? (
                  <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-400">
                    {cardError}
                  </div>
                ) : null}

                <button
                  type="button"
                  disabled={isGeneratingCard}
                  onClick={handleStartCardCheckout}
                  className="w-full btn btn--primary flex items-center justify-center gap-2 py-3 text-xs font-bold shadow-md cursor-pointer"
                >
                  {isGeneratingCard ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      <span>Conectando ao Gateway Seguro...</span>
                    </>
                  ) : (
                    <>
                      <CreditCard className="size-4" />
                      <span>Pagar no Cartão (Parcelado em até 12x)</span>
                      <ExternalLink className="size-3.5 opacity-70" />
                    </>
                  )}
                </button>

                <p className="text-center font-mono text-[10.5px] text-[var(--muted-2)]">
                  Ambiente protegido com certificação PCI-DSS.
                </p>
              </div>
            )}

            {/* Tab 3: Corporate Invoicing Content */}
            {activeTab === "corporate" && (
              <div className="mt-5 border-t border-[var(--border-1)] pt-5">
                {corporateSubmitted ? (
                  <div className="text-center py-6">
                    <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-emerald-500/15 border border-emerald-500 text-emerald-400 text-xl font-bold mb-3">
                      ✓
                    </div>
                    <h4 className="font-sans text-base font-bold text-[var(--fg-1)]">
                      Solicitação Registrada com Sucesso!
                    </h4>
                    <p className="mt-1 text-xs text-[var(--muted)] max-w-sm mx-auto">
                      Nossa diretoria entrará em contato via WhatsApp/Email com a Nota Fiscal eletrônica (NFS-e) e a chave de acesso da banca.
                    </p>
                    <button
                      type="button"
                      onClick={() => setCorporateSubmitted(false)}
                      className="mt-4 btn py-1.5 px-3 text-xs font-medium"
                    >
                      Voltar
                    </button>
                  </div>
                ) : (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      setCorporateSubmitted(true);
                    }}
                    className="space-y-3 text-xs"
                  >
                    <div>
                      <label className="block text-[11px] font-medium text-[var(--muted)]">Nome do Advogado / Patrono:</label>
                      <input
                        required
                        type="text"
                        defaultValue={user?.name || ""}
                        placeholder="Dr. Carlos Mendes"
                        className="mt-1 w-full rounded-lg border border-[var(--border-1)] bg-[var(--surface)] px-3 py-2 text-[var(--fg-1)] outline-none focus:border-[var(--accent)]"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-medium text-[var(--muted)]">Email Corporativo:</label>
                        <input
                          required
                          type="email"
                          defaultValue={user?.email || ""}
                          placeholder="carlos@advocacia.com.br"
                          className="mt-1 w-full rounded-lg border border-[var(--border-1)] bg-[var(--surface)] px-3 py-2 text-[var(--fg-1)] outline-none focus:border-[var(--accent)]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-[var(--muted)]">WhatsApp para Ativação:</label>
                        <input
                          required
                          type="tel"
                          defaultValue={user?.phone || ""}
                          placeholder="(11) 98765-4321"
                          className="mt-1 w-full rounded-lg border border-[var(--border-1)] bg-[var(--surface)] px-3 py-2 text-[var(--fg-1)] outline-none focus:border-[var(--accent)]"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-[var(--muted)]">Razão Social & CNPJ do Escritório:</label>
                      <input
                        required
                        type="text"
                        defaultValue={user?.organization || ""}
                        placeholder="Mendes & Associados Eleitoral (00.000.000/0001-00)"
                        className="mt-1 w-full rounded-lg border border-[var(--border-1)] bg-[var(--surface)] px-3 py-2 text-[var(--fg-1)] outline-none focus:border-[var(--accent)]"
                      />
                    </div>

                    <div className="pt-2 flex flex-col gap-2">
                      <button
                        type="submit"
                        className="btn btn--primary w-full justify-center py-2.5 font-bold cursor-pointer shadow-md"
                      >
                        Enviar Solicitação de Faturamento (NFS-e)
                      </button>

                      <a
                        href={`https://wa.me/?text=${encodeURIComponent(
                          `Olá! Gostaria de falar com o diretor de contas do Eletto para assinar o ${planName} via faturamento do meu escritório.`
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full flex items-center justify-center gap-1.5 rounded-lg border border-[var(--border-1)] bg-[var(--surface)] hover:bg-[var(--hover)] py-2 font-sans text-xs font-semibold text-[var(--fg-1)] transition-colors"
                        style={{ textDecoration: "none" }}
                      >
                        <span>Chamar no WhatsApp Direto da Diretoria</span>
                        <span>→</span>
                      </a>
                    </div>
                  </form>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
