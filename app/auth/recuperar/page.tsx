"use client";

import { useState } from "react";
import Link from "next/link";
import { AUTH_TEXT, isValidEmail, requestPasswordReset, toAuthErrorMessage } from "@/lib/auth";
import AuthCard from "../auth-card";

export default function RecoverPasswordPage() {
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!isValidEmail(email)) {
      setError(AUTH_TEXT.invalidEmail);
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      // Supabase answers the same whether or not the account exists, so the
      // success message stays neutral. Only real failures (network, rate
      // limit) reach the catch.
      await requestPasswordReset(email.trim());
      setSent(true);
    } catch (err) {
      setError(toAuthErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthCard>
      <h3 className="auth-title">RECUPERAR CONTRASEÑA</h3>

      {sent ? (
        <p className="auth-msg info" role="status">
          {AUTH_TEXT.resetSent}
        </p>
      ) : (
        <form onSubmit={submit} noValidate>
          <div className="field">
            <label htmlFor="recover-email">Correo electrónico</label>
            <input
              id="recover-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="jugador@vault.gg"
              required
            />
          </div>

          {error && (
            <p className="auth-msg error" role="alert">
              {error}
            </p>
          )}

          <button className="btn lg" type="submit" disabled={submitting} style={{ width: "100%", marginTop: 8 }}>
            {submitting ? "ENVIANDO…" : "ENVIAR ENLACE"}
          </button>
        </form>
      )}

      <Link href="/auth" className="btn ghost" style={{ width: "100%", marginTop: 10 }}>
        VOLVER A INICIAR SESIÓN
      </Link>
    </AuthCard>
  );
}
