"use client";

import { useAuth } from "./auth-context";
import { AuthCard } from "./auth-card";

export function AuthModal() {
  const { authModalOpen, authMode, closeAuthModal } = useAuth();

  if (!authModalOpen) return null;

  return (
    <div
      className="modal-backdrop animate-in fade-in duration-200"
      onClick={closeAuthModal}
      role="dialog"
      aria-modal="true"
    >
      <AuthCard
        initialMode={authMode}
        isModal={true}
        onClose={closeAuthModal}
        onSuccess={closeAuthModal}
      />
    </div>
  );
}
