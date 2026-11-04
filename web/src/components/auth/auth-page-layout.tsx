"use client";

import Link from "next/link";
import { ElettoLogo } from "@/components/eletto-logo";
import { AuthCard } from "./auth-card";
import { ShieldCheck, FileCheck2, ArrowLeft, Network, Building2, Scale, Lock, CheckCircle2 } from "lucide-react";

export type AuthPageLayoutProps = {
  mode: "login" | "register";
};

export function AuthPageLayout({ mode }: AuthPageLayoutProps) {
  return (
    <div className="min-h-screen w-full flex flex-col justify-between bg-[var(--bg)] text-[var(--fg-1)] selection:bg-[var(--accent)]/20 selection:text-[var(--accent-2)]">
      {/* Top Navbar */}
      <header className="w-full border-b border-[var(--border-1)] bg-[var(--surface)]/80 backdrop-blur-md px-6 py-3.5">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <ElettoLogo size="default" href="/" />

          <div className="flex items-center gap-4 text-xs">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-[var(--muted)] hover:text-[var(--fg-1)] transition-colors"
            >
              <ArrowLeft className="size-3.5" />
              <span>Voltar ao Início</span>
            </Link>
            <Link
              href="/planos"
              className="btn py-1.5 px-3 text-xs font-semibold border border-[var(--border-1)]"
            >
              Conhecer Planos
            </Link>
          </div>
        </div>
      </header>

      {/* Main Intelligent Workspace Canvas */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12 flex flex-col lg:flex-row items-center justify-between gap-10 lg:gap-14">
        
        {/* Left Column: Forensic Intelligence Showcase (Elementos Inteligentes) */}
        <div className="flex-1 w-full max-w-xl space-y-6">
          
          {/* Header Title & Tag */}
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-[var(--border-2)] bg-[var(--surface)] px-3 py-1 font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[var(--muted)] shadow-xs">
              <span className="size-1.5 rounded-full bg-blue-600 animate-pulse" />
              <span>Perícia Forense & Inteligência Eleitoral</span>
            </div>

            <h1 className="mt-3 text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight text-[var(--fg-1)] leading-tight">
              Auditoria e produção probatória com fé pública.
            </h1>

            <p className="mt-2 text-xs sm:text-sm text-[var(--muted)] leading-relaxed">
              Tecnologia pericial para escritórios de advocacia, partidos e órgãos de conformidade auditarem relações, doações e patrimônios.
            </p>
          </div>

          {/* Forensic Dossier Simulated Card (Card de Evidências Periciais Inteligentes) */}
          <div className="rounded-2xl border border-[var(--border-2)] bg-[var(--card-tone)] p-5 sm:p-6 shadow-xl relative overflow-hidden">
            
            {/* Dossier Card Header */}
            <div className="flex items-center justify-between pb-4 border-b border-[var(--border-1)] text-xs font-mono">
              <div className="flex items-center gap-2 font-bold text-[var(--fg-1)]">
                <FileCheck2 className="size-4 text-blue-600" />
                <span>DOSSIÊ DE AUDITORIA FORENSE</span>
              </div>
              <div className="flex items-center gap-1.5 text-emerald-600 text-[11px] font-semibold">
                <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse" />
                <span>SINCRONIZADO TSE & RFB</span>
              </div>
            </div>

            {/* Live Metrics Grid (3 Indicadores Chave da Plataforma) */}
            <div className="grid grid-cols-3 gap-2 py-4 border-b border-[var(--border-1)] text-center">
              <div className="rounded-xl bg-[var(--surface)] p-2.5 border border-[var(--border-1)]">
                <div className="font-sans text-base sm:text-lg font-extrabold text-[var(--fg-1)]">
                  12 Anos
                </div>
                <div className="font-mono text-[10px] text-[var(--muted-2)] uppercase">
                  Série Histórica
                </div>
              </div>

              <div className="rounded-xl bg-[var(--surface)] p-2.5 border border-[var(--border-1)]">
                <div className="font-sans text-base sm:text-lg font-extrabold text-blue-600">
                  38.9k+
                </div>
                <div className="font-mono text-[10px] text-[var(--muted-2)] uppercase">
                  Doações em Grafo
                </div>
              </div>

              <div className="rounded-xl bg-[var(--surface)] p-2.5 border border-[var(--border-1)]">
                <div className="font-sans text-base sm:text-lg font-extrabold text-emerald-600">
                  5 Órgãos
                </div>
                <div className="font-mono text-[10px] text-[var(--muted-2)] uppercase">
                  Bases Federais
                </div>
              </div>
            </div>

            {/* 3 Forensic Capabilities (Chancelas Técnicas sem Arco-íris) */}
            <div className="py-4 space-y-3 text-xs">
              
              <div className="flex items-start gap-3">
                <div className="size-6 rounded-md bg-[var(--surface)] border border-[var(--border-1)] flex items-center justify-center flex-none mt-0.5 text-[var(--muted)]">
                  <Network className="size-3.5 text-blue-600" />
                </div>
                <div>
                  <div className="font-semibold text-[var(--fg-1)] flex items-center gap-1.5">
                    <span>Detecção de Doação Circular & Laranjas</span>
                    <span className="font-mono text-[9px] px-1.5 py-0.2 rounded bg-blue-500/10 text-blue-600 font-bold border border-blue-500/20">GRAFO</span>
                  </div>
                  <p className="text-[11px] text-[var(--muted)] mt-0.5 leading-snug">
                    Rastreamento de repasses triangulados e doações dissimuladas entre comitês.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <div className="size-6 rounded-md bg-[var(--surface)] border border-[var(--border-1)] flex items-center justify-center flex-none mt-0.5 text-[var(--muted)]">
                  <Building2 className="size-3.5 text-blue-600" />
                </div>
                <div>
                  <div className="font-semibold text-[var(--fg-1)] flex items-center gap-1.5">
                    <span>Mapeamento de Sócio-Fornecedor (QSA)</span>
                    <span className="font-mono text-[9px] px-1.5 py-0.2 rounded bg-emerald-500/10 text-emerald-600 font-bold border border-emerald-500/20">RECEITA</span>
                  </div>
                  <p className="text-[11px] text-[var(--muted)] mt-0.5 leading-snug">
                    Auditoria de autocontratação e contratos com empresas de familiares ou laranjas.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <div className="size-6 rounded-md bg-[var(--surface)] border border-[var(--border-1)] flex items-center justify-center flex-none mt-0.5 text-[var(--muted)]">
                  <Scale className="size-3.5 text-blue-600" />
                </div>
                <div>
                  <div className="font-semibold text-[var(--fg-1)] flex items-center gap-1.5">
                    <span>Minutas Prontas para Instrução no PJe</span>
                    <span className="font-mono text-[9px] px-1.5 py-0.2 rounded bg-indigo-500/10 text-indigo-600 font-bold border border-indigo-500/20">IA PERICIAL</span>
                  </div>
                  <p className="text-[11px] text-[var(--muted)] mt-0.5 leading-snug">
                    Redação jurídica automática de Notícia-Crime, Art. 30-A e AIJE com fundamentação.
                  </p>
                </div>
              </div>

            </div>

            {/* Cryptographic Hash Seal Strip */}
            <div className="pt-3 border-t border-[var(--border-1)] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[10px] font-mono text-[var(--muted-2)]">
              <div className="flex items-center gap-1.5">
                <Lock className="size-3 text-emerald-500" />
                <span>HASH SHA-256 · FÉ PÚBLICA PJe</span>
              </div>
              <div className="text-[9.5px]">
                Conforme Lei 12.527/11 (LAI) e LGPD
              </div>
            </div>

          </div>

        </div>

        {/* Right Column: Auth Card */}
        <div className="w-full max-w-md flex justify-center">
          <AuthCard initialMode={mode} />
        </div>

      </main>

      {/* Minimal Footer */}
      <footer className="w-full py-4 text-center text-[11px] text-[var(--muted-2)] font-mono border-t border-[var(--border-1)] bg-[var(--surface)]/30">
        <div className="max-w-6xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-2">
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
