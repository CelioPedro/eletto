import { Metadata } from "next";
import { AuthPageLayout } from "@/components/auth/auth-page-layout";

export const metadata: Metadata = {
  title: "Criar Conta Gratuita | Eletto Inteligência Eleitoral",
  description: "Cadastre-se no Eletto para realizar auditorias eleitorais, consultar patrimônios públicos e testar minutas jurídicas com inteligência artificial.",
};

export default function CadastroPage() {
  return <AuthPageLayout mode="register" />;
}
