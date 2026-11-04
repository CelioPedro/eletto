import { Metadata } from "next";
import { AuthPageLayout } from "@/components/auth/auth-page-layout";

export const metadata: Metadata = {
  title: "Acessar Conta | Eletto Inteligência Eleitoral",
  description: "Entre na plataforma Eletto para acessar laudos periciais, auditorias de campanha e minutas contenciosas com inteligência artificial.",
};

export default function LoginPage() {
  return <AuthPageLayout mode="login" />;
}
