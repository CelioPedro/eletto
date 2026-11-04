"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "./auth-context";
import { ElettoLogo } from "@/components/eletto-logo";
import { Eye, EyeOff, Lock, ShieldCheck, ArrowRight, X, Loader2 } from "lucide-react";

export type AuthCardProps = {
  initialMode?: "login" | "register";
  isModal?: boolean;
  onClose?: () => void;
  onSuccess?: () => void;
  redirectTo?: string;
};

export function AuthCard({
  initialMode = "login",
  isModal = false,
  onClose,
  onSuccess,
  redirectTo,
}: AuthCardProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, login, register, closeAuthModal } = useAuth();

  const [mode, setMode] = useState<"login" | "register">(initialMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [name, setName] = useState("");
  const [organization, setOrganization] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Hidden dev trigger: only active if ?dev=true is in URL or clicked 3 times
  const [devClicks, setDevClicks] = useState(0);
  const showDevHelpers = searchParams?.get("dev") === "true" || devClicks >= 3;

  const targetRedirect = redirectTo || searchParams?.get("redirect") || "/";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      if (mode === "login") {
        const res = await login(email, password);
        if (!res.ok) {
          setError(res.error || "Credenciais inválidas. Verifique seu email e senha.");
          return;
        }
      } else {
        const res = await register({ name, email, password, organization, phone });
        if (!res.ok) {
          setError(res.error || "Não foi possível concluir o cadastro.");
          return;
        }
      }

      if (onSuccess) {
        onSuccess();
      } else if (isModal) {
        closeAuthModal();
      } else {
        router.push(targetRedirect);
        router.refresh();
      }
    } catch (err: any) {
      setError(err.message || "Erro de conexão ao autenticar.");
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemo = (demoEmail: string) => {
    setEmail(demoEmail);
    setPassword("eletto123");
    setError(null);
  };

  return (
    <div
      className={`relative w-full ${
        isModal
          ? "max-w-md rounded-2xl border-2 border-[var(--accent)] bg-[var(--card-tone)] p-6 sm:p-7 shadow-2xl shadow-[var(--accent)]/15 ring-1 ring-[var(--accent)]/30 text-left"
          : "max-w-md rounded-2xl border border-[var(--border-2)] bg-[var(--card-tone)] p-7 sm:p-8 shadow-xl text-left"
      }`}
      onClick={(e) => e.stopPropagation()}
    >
      {/* Top Header */}
      {isModal ? (
        <div className="flex items-center justify-between mb-2">
          <div
            className="flex items-center gap-2 cursor-pointer select-none"
            onClick={() => setDevClicks((prev) => prev + 1)}
            title="Eletto Inteligência Forense"
          >
            <ElettoLogo size="default" />
          </div>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="size-8 rounded-lg flex items-center justify-center text-[var(--muted-2)] hover:text-[var(--fg-1)] hover:bg-[var(--surface)] transition-colors cursor-pointer"
              aria-label="Fechar"
            >
              <X className="size-4" />
            </button>
          )}
        </div>
      ) : (
        <div className="flex items-center justify-between mb-2">
          <span
            className="cursor-pointer select-none rounded bg-[var(--accent)]/10 px-2.5 py-0.5 font-mono text-[10px] font-bold text-[var(--accent-2)] border border-[var(--accent)]/20"
            onClick={() => setDevClicks((prev) => prev + 1)}
            title="Certificação com Fé Pública (Clique 3x para atalhos de teste)"
          >
            CHANCELA COM FÉ PÚBLICA
          </span>
          <span className="font-mono text-[10.5px] text-[var(--muted-2)]">
            {mode === "login" ? "ACESSO RESTRITO" : "NOVO REGISTRO"}
          </span>
        </div>
      )}

      <div>
        <h3 className="font-sans text-xl sm:text-2xl font-bold tracking-tight text-[var(--fg-1)]">
          {mode === "login" ? "Acesse sua conta Eletto" : "Criar credencial profissional"}
        </h3>
        <p className="mt-1 text-xs text-[var(--muted)] leading-relaxed">
          {mode === "login"
            ? "Entre para acessar auditorias de contas, laudos periciais e peças contenciosas."
            : "Cadastre-se para consultar patrimônios e emitir minutas jurídicas com IA."}
        </p>
      </div>

      {/* Segmented Pill Switcher - Neutral elevated pill */}
      <div className="mt-5 rounded-xl bg-[var(--surface)] p-1 border border-[var(--border-1)] grid grid-cols-2 gap-1 text-xs font-semibold">
        <button
          type="button"
          onClick={() => {
            setMode("login");
            setError(null);
          }}
          className={`py-2 px-3 rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
            mode === "login"
              ? "bg-[var(--card-tone)] text-[var(--fg-1)] shadow-xs border border-[var(--border-2)] font-bold"
              : "text-[var(--muted)] hover:text-[var(--fg-1)]"
          }`}
        >
          <span>Entrar</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setMode("register");
            setError(null);
          }}
          className={`py-2 px-3 rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
            mode === "register"
              ? "bg-[var(--card-tone)] text-[var(--fg-1)] shadow-xs border border-[var(--border-2)] font-bold"
              : "text-[var(--muted)] hover:text-[var(--fg-1)]"
          }`}
        >
          <span>Criar Conta</span>
        </button>
      </div>

      {/* Discreet Developer Helper (Hidden by default, unlocked with 3 clicks or ?dev=true) */}
      {showDevHelpers && mode === "login" ? (
        <div className="mt-4 rounded-xl border border-dashed border-[var(--border-2)] bg-[var(--surface)] p-2.5 text-[11px] animate-in fade-in">
          <div className="font-mono text-[9.5px] uppercase font-bold text-[var(--muted-2)] mb-1.5">
            ⚡ Atalhos de Teste Interno (Admin):
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => fillDemo("demo@eletto.app")}
              className="rounded-md border border-[var(--border-1)] bg-[var(--card-tone)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--fg-1)] hover:border-[var(--accent)]"
            >
              Dr. Carlos (Admin)
            </button>
            <button
              type="button"
              onClick={() => fillDemo("pro@eletto.app")}
              className="rounded-md border border-[var(--accent)]/40 bg-[var(--accent)]/10 px-2 py-0.5 text-[10.5px] font-bold text-[var(--accent-2)] hover:bg-[var(--accent)]/20"
            >
              Dra. Mariana (Pro)
            </button>
          </div>
        </div>
      ) : null}

      {/* Error Message */}
      {error ? (
        <div className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-500 animate-in fade-in leading-snug">
          {error}
        </div>
      ) : null}

      {/* Auth Form */}
      <form onSubmit={handleSubmit} className="mt-5 space-y-3.5 text-xs">
        {mode === "register" ? (
          <>
            <div>
              <label className="block text-[11px] font-medium text-[var(--fg-1)] mb-1">
                Nome Completo *
              </label>
              <input
                required
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Dra. Mariana Silva"
                className="w-full rounded-xl border border-[var(--border-1)] bg-[var(--surface)] px-3.5 py-2.5 text-xs text-[var(--fg-1)] outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] transition-all placeholder:text-[var(--muted-2)]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-[var(--fg-1)] mb-1">
                  Banca / Escritório (opcional)
                </label>
                <input
                  type="text"
                  value={organization}
                  onChange={(e) => setOrganization(e.target.value)}
                  placeholder="Silva & Associados"
                  className="w-full rounded-xl border border-[var(--border-1)] bg-[var(--surface)] px-3.5 py-2.5 text-xs text-[var(--fg-1)] outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] transition-all placeholder:text-[var(--muted-2)]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[var(--fg-1)] mb-1">
                  WhatsApp (opcional)
                </label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="(11) 98765-4321"
                  className="w-full rounded-xl border border-[var(--border-1)] bg-[var(--surface)] px-3.5 py-2.5 text-xs text-[var(--fg-1)] outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] transition-all placeholder:text-[var(--muted-2)]"
                />
              </div>
            </div>
          </>
        ) : null}

        <div>
          <label className="block text-[11px] font-medium text-[var(--fg-1)] mb-1">
            Email Profissional *
          </label>
          <input
            required
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="advogado@escritorio.com.br"
            className="w-full rounded-xl border border-[var(--border-1)] bg-[var(--surface)] px-3.5 py-2.5 text-xs text-[var(--fg-1)] outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] transition-all placeholder:text-[var(--muted-2)]"
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-[11px] font-medium text-[var(--fg-1)]">
              Senha {mode === "register" ? "(mínimo 6 caracteres) *" : "*"}
            </label>
            {mode === "login" ? (
              <a
                href="https://wa.me/?text=Olá!%20Preciso%20de%20ajuda%20para%20redefinir%20minha%20senha%20no%20Eletto."
                target="_blank"
                rel="noopener noreferrer"
                className="text-[10.5px] text-[var(--accent-2)] hover:underline"
              >
                Esqueceu a senha?
              </a>
            ) : null}
          </div>

          <div className="relative">
            <input
              required
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full rounded-xl border border-[var(--border-1)] bg-[var(--surface)] px-3.5 py-2.5 pr-10 text-xs text-[var(--fg-1)] outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] transition-all placeholder:text-[var(--muted-2)]"
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--muted-2)] hover:text-[var(--fg-1)] cursor-pointer"
              aria-label={showPassword ? "Ocultar senha" : "Exibir senha"}
            >
              {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
        </div>

        <div className="pt-2">
          <button
            type="submit"
            disabled={submitting}
            className="btn btn--primary w-full justify-center py-2.5 font-bold text-xs cursor-pointer shadow-md shadow-blue-500/20 flex items-center gap-2"
          >
            {submitting ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                <span>Autenticando...</span>
              </>
            ) : mode === "login" ? (
              <>
                <span>Acessar Plataforma</span>
                <ArrowRight className="size-3.5" />
              </>
            ) : (
              <>
                <span>Criar Conta Gratuita</span>
                <ArrowRight className="size-3.5" />
              </>
            )}
          </button>
        </div>
      </form>

      {/* Security Footer Microcopy */}
      <div className="mt-5 border-t border-[var(--border-1)] pt-4 flex items-center justify-center gap-2 text-[10.5px] font-mono text-[var(--muted-2)] text-center">
        <Lock className="size-3 text-emerald-500 shrink-0" />
        <span>Ambiente Criptografado · Conforme LGPD e LAI</span>
      </div>
    </div>
  );
}
