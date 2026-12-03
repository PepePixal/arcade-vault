"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AUTH_TEXT, PASSWORD_MIN_LENGTH, toAuthErrorMessage, updatePassword } from "@/lib/auth";

export default function NewPasswordForm() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (password.length < PASSWORD_MIN_LENGTH) {
      setError(AUTH_TEXT.weakPassword);
      return;
    }
    if (password !== repeat) {
      setError(AUTH_TEXT.passwordMismatch);
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      await updatePassword(password);
      router.replace("/juego");
      router.refresh();
    } catch (err) {
      setError(toAuthErrorMessage(err));
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate>
      <div className="field">
        <label htmlFor="new-password">Nueva contraseña</label>
        <input
          id="new-password"
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="••••••••"
          required
        />
      </div>
      <div className="field">
        <label htmlFor="new-password-repeat">Repite la contraseña</label>
        <input
          id="new-password-repeat"
          type="password"
          autoComplete="new-password"
          value={repeat}
          onChange={(e) => setRepeat(e.target.value)}
          placeholder="••••••••"
          required
        />
      </div>

      {error && (
        <p className="auth-msg error" role="alert">
          {error}
        </p>
      )}

      <button className="btn lg" type="submit" disabled={submitting} style={{ width: "100%", marginTop: 8 }}>
        {submitting ? "GUARDANDO…" : "GUARDAR CONTRASEÑA"}
      </button>
    </form>
  );
}
