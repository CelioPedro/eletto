"use client";

import Link from "next/link";
import { ElettoLogo } from "@/components/eletto-logo";
import { AuthCard } from "./auth-card";
import { ShieldCheck, Database, Scale, CheckCircle2, Lock } from "lucide-react";

export type AuthPageLayoutProps = {
  mode: "login" | "register";
};

export function AuthPageLayout({ mode }: AuthPageLayoutProps) {
  return (
    <div className="min-h-screen w-full flex flex-col justify-between bg-[var(--bg)] text-[var(--fg-1)]">
      {/* Top Navbar */}
      <header className="w-full border-b border-[var(--border-1)] bg-[var(--surface)]/80 backdrop-blur-md px-6 py-4">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <ElettoLogo size="default" href="/" />

          <div className="flex items-center gap-3 text-xs">
            <Link
              href="/"
              className="text-[var(--muted)] hover:text-[var(--fg-1)] transition-colors hidden sm:inline"
            >
              ← Voltar ao Início
            </Link>
            <Link
              href="/planos"
              className="btn py-1.5 px-3 text-xs font-medium border border-[var(--border-1)]"
            >
              Conhecer Planos
            </Link>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-8 sm:py-12 flex flex-col lg:flex-row items-center justify-between gap-12">
        {/* Left Column: Brand & Value Authority */}
        <div className="flex-1 max-w-xl space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-[var(--accent)]/30 bg-[var(--accent)]/10 px-3 py-1 font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--accent-2)]">
            <ShieldCheck className="size-3.5 text-[#1D63FF]" />
            <span>Auditoria & Perícia Forense Eleitoral</span>
          </div>

          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-[var(--fg-1)] leading-[1.15]">
            A inteligência definitiva para o direito eleitoral e compliance.
          </h1>

          <p className="text-sm sm:text-base text-[var(--muted)] leading-relaxed">
            Consolide em segundos o que semanas de trabalho manual não conseguem: cruzamentos patrimoniais, rastreamento de doações circulares e elaboração de peças processuais com IA pericial.
          </p>

          <div className="space-y-4 pt-2">
            <div className="flex items-start gap-3">
              <div className="size-8 rounded-lg bg-[var(--surface)] border border-[var(--border-1)] flex items-center justify-center flex-none mt-0.5 text-[#1D63FF]">
                <Database className="size-4" />
              </div>
              <div>
                <h2 className="text-xs sm:text-sm font-bold text-[var(--fg-1)]">
                  12 Anos de Histórico Eleitoral Consolidado
                </h2>
                <p className="text-xs text-[var(--muted)] mt-0.5">
                  Dados primários de candidaturas, evolução de bens e contabilidade oficial do TSE e Receita Federal.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <div className="size-8 rounded-lg bg-[var(--surface)] border border-[var(--border-1)] flex items-center justify-center flex-none mt-0.5 text-emerald-500">
                <CheckCircle2 className="size-4" />
              </div>
              <div>
                <h2 className="text-xs sm:text-sm font-bold text-[var(--fg-1)]">
                  Laudos com Fé Pública para Instrução no PJe
                </h2>
                <p className="text-xs text-[var(--muted)] mt-0.5">
                  Dossiês periciais certificados com hash criptográfico SHA-256 e ata técnica de custódia documental.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <div className="size-8 rounded-lg bg-[var(--surface)] border border-[var(--border-1)] flex items-center justify-center flex-none mt-0.5 text-indigo-500">
                <Scale className="size-4" />
              </div>
              <div>
                <h2 className="text-xs sm:text-sm font-bold text-[var(--fg-1)]">
                  Redação Jurídica Contenciosa com IA
                </h2>
                <p className="text-xs text-[var(--muted)] mt-0.5">
                  Geração automática de minutas de Notícia-Crime, Representação pelo Art. 30-A e AIJE embasadas nos dados auditados.
                </p>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-[var(--border-1)] flex items-center gap-4 text-[11px] font-mono text-[var(--muted-2)]">
            <span className="flex items-center gap-1.5">
              <Lock className="size-3 text-emerald-500" />
              Conforme Lei 12.527/11 (LAI)
            </span>
            <span>·</span>
            <span>Conforme Art. 7º da LGPD</span>
          </div>
        </div>

        {/* Right Column: The AuthCard */}
        <div className="w-full max-w-md flex justify-center">
          <AuthCard initialMode={mode} />
        </div>
      </main>

      {/* Footer */}
      <footer className="w-full border-t border-[var(--border-1)] bg-[var(--surface)]/50 px-6 py-4 text-center text-xs text-[var(--muted-2)] font-mono">
        Eletto Inteligência Eleitoral &copy; {new Date().getFullYear()} · Todos os direitos reservados.
      </footer>
    </div>
  );
}
