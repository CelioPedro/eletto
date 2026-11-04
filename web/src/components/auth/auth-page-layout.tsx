"use client";

import Link from "next/link";
import { ElettoLogo } from "@/components/eletto-logo";
import { AuthCard } from "./auth-card";
import { ShieldCheck, Scale, Lock, ArrowLeft } from "lucide-react";

export type AuthPageLayoutProps = {
  mode: "login" | "register";
};

export function AuthPageLayout({ mode }: AuthPageLayoutProps) {
  return (
    <div className="min-h-screen w-full flex flex-col justify-between bg-[var(--bg)] text-[var(--fg-1)] selection:bg-[var(--accent)]/20 selection:text-[var(--accent-2)]">
      {/* Minimal Top Header */}
      <header className="w-full px-6 py-4 border-b border-[var(--border-1)] bg-[var(--surface)]/60 backdrop-blur-md">
        <div className="max-w-4xl mx-auto flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs text-[var(--muted)] hover:text-[var(--fg-1)] transition-colors"
          >
            <ArrowLeft className="size-3.5" />
            <span>Voltar ao Início</span>
          </Link>

          <div className="flex items-center gap-3 text-xs">
            <Link
              href="/planos"
              className="text-xs text-[var(--muted)] hover:text-[var(--fg-1)] transition-colors"
            >
              Conhecer Planos
            </Link>
          </div>
        </div>
      </header>

      {/* Centered Auth Canvas */}
      <main className="flex-1 flex flex-col items-center justify-center px-4 py-10 sm:py-14">
        <div className="w-full max-w-[440px] flex flex-col items-center">
          
          {/* Central Logo & Institutional Category */}
          <div className="mb-6 flex flex-col items-center text-center">
            <div className="mb-3 hover:opacity-90 transition-opacity">
              <ElettoLogo size="lg" href="/" />
            </div>
            
            <div className="inline-flex items-center gap-2 rounded-full border border-[var(--border-2)] bg-[var(--surface)] px-3 py-1 font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[var(--muted)] shadow-xs">
              <span className="size-1.5 rounded-full bg-blue-600 animate-pulse" />
              <span>Perícia Forense & Inteligência Eleitoral</span>
            </div>
          </div>

          {/* Centered Auth Card */}
          <div className="w-full">
            <AuthCard initialMode={mode} />
          </div>

          {/* Bottom Authority Trust Bar (Monochrome & Precise) */}
          <div className="mt-8 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[11px] text-[var(--muted)] font-mono">
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="size-3.5 text-blue-600 shrink-0" />
              <span>12 Anos de Histórico TSE & RFB</span>
            </span>
            <span className="opacity-30">·</span>
            <span className="flex items-center gap-1.5">
              <Scale className="size-3.5 text-blue-600 shrink-0" />
              <span>Laudos SHA-256 para PJe</span>
            </span>
            <span className="opacity-30">·</span>
            <span className="flex items-center gap-1.5">
              <Lock className="size-3.5 text-blue-600 shrink-0" />
              <span>Conforme LAI e LGPD</span>
            </span>
          </div>

        </div>
      </main>

      {/* Minimal Bottom Bar */}
      <footer className="w-full py-4 text-center text-[11px] text-[var(--muted-2)] font-mono border-t border-[var(--border-1)] bg-[var(--surface)]/30">
        <div className="max-w-4xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>© {new Date().getFullYear()} Eletto · Inteligência Contábil & Pericial Eleitoral</span>
          <div className="flex items-center gap-4">
            <Link href="/planos" className="hover:text-[var(--fg-1)] transition-colors">
              Planos & Preços
            </Link>
            <span>·</span>
            <a
              href="https://wa.me/?text=Olá!%20Gostaria%20de%20tirar%20dúvidas%20sobre%20a%20plataforma%20Eletto."
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-[var(--fg-1)] transition-colors"
            >
              Suporte Técnico
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
