"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AUTH_TEXT,
  PASSWORD_MIN_LENGTH,
  isUsernameAvailable,
  isValidEmail,
  parseUsername,
  signIn,
  signInWithProvider,
  signUp,
  toAuthErrorMessage,
  type OAuthProvider,
} from "@/lib/auth";
import AuthCard from "./auth-card";

type Tab = "in" | "up";

/**
 * Message to show on arrival, coming from an email link (see /auth/confirm) or
 * from a failed OAuth sign-in (see /auth/callback).
 */
export type AuthNotice = "invalid-link" | "confirmed-other-browser" | "reset-other-browser" | "oauth-failed";

const NOTICE_ERRORS: Partial<Record<AuthNotice, string>> = {
  "invalid-link": AUTH_TEXT.invalidLink,
  "reset-other-browser": AUTH_TEXT.resetOtherBrowser,
  "oauth-failed": AUTH_TEXT.oauthFailed,
};

interface AuthFormProps {
  next: string;
  notice: AuthNotice | null;
}

export default function AuthForm({ next, notice }: AuthFormProps) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [username, setUsername] = useState("");
  const [error, setError] = useState<string | null>((notice && NOTICE_ERRORS[notice]) ?? null);
  const [info, setInfo] = useState<string | null>(
    notice === "confirmed-other-browser" ? AUTH_TEXT.confirmedOtherBrowser : null,
  );
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [redirecting, setRedirecting] = useState(false);

  // The browser leaves for the provider; the same button signs up or signs in.
  const continueWith = async (provider: OAuthProvider) => {
    if (redirecting || submitting) return;
    setError(null);
    setInfo(null);
    setRedirecting(true);
    try {
      await signInWithProvider(provider, next);
    } catch {
      setError(AUTH_TEXT.oauthFailed);
      setRedirecting(false);
    }
  };

  const switchTab = (value: Tab) => {
    setTab(value);
    setError(null);
    setInfo(null);
  };

  const handleSignIn = async () => {
    if (!isValidEmail(email)) {
      setError(AUTH_TEXT.invalidEmail);
      return;
    }
    if (!password) {
      setError(AUTH_TEXT.missingPassword);
      return;
    }
    await signIn(email.trim(), password);
    router.replace(next);
    router.refresh();
  };

  const handleSignUp = async () => {
    const parsed = parseUsername(username);
    if (!parsed) {
      setError(AUTH_TEXT.invalidUsername);
      return;
    }
    if (!isValidEmail(email)) {
      setError(AUTH_TEXT.invalidEmail);
      return;
    }
    if (password.length < PASSWORD_MIN_LENGTH) {
      setError(AUTH_TEXT.weakPassword);
      return;
    }
    if (!(await isUsernameAvailable(parsed))) {
      setError(AUTH_TEXT.usernameTaken);
      return;
    }
    await signUp({ email: email.trim(), password, username: parsed });
    setSent(true);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setInfo(null);
    setSubmitting(true);
    try {
      if (tab === "in") await handleSignIn();
      else await handleSignUp();
    } catch (err) {
      setError(toAuthErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthCard>
        {sent ? (
          <div className="auth-sent slide-in" role="status">
            <h3 className="neon-green">{AUTH_TEXT.signUpSentTitle}</h3>
            <p>{AUTH_TEXT.signUpSentBody}</p>
            <button
              className="btn ghost"
              type="button"
              style={{ width: "100%" }}
              onClick={() => {
                setSent(false);
                setPassword("");
                switchTab("in");
              }}
            >
              VOLVER A INICIAR SESIÓN
            </button>
          </div>
        ) : (
          <>
            <div className="auth-tabs">
              <button type="button" className={tab === "in" ? "on" : ""} onClick={() => switchTab("in")}>
                INICIAR SESIÓN
              </button>
              <button type="button" className={tab === "up" ? "on" : ""} onClick={() => switchTab("up")}>
                CREAR CUENTA
              </button>
            </div>

            <form onSubmit={submit} noValidate>
              {tab === "up" && (
                <div className="field slide-in">
                  <label htmlFor="auth-username">Nombre de usuario</label>
                  <input
                    id="auth-username"
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value.toUpperCase())}
                    placeholder="PX KAI"
                    required
                  />
                </div>
              )}
              <div className="field">
                <label htmlFor="auth-email">Correo electrónico</label>
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="jugador@vault.gg"
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="auth-password">Contraseña</label>
                <input
                  id="auth-password"
                  type="password"
                  autoComplete={tab === "in" ? "current-password" : "new-password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                />
                {tab === "in" && (
                  <Link href="/auth/recuperar" className="auth-link">
                    ¿OLVIDASTE TU CONTRASEÑA?
                  </Link>
                )}
              </div>

              {info && (
                <p className="auth-msg info" role="status">
                  {info}
                </p>
              )}
              {error && (
                <p className="auth-msg error" role="alert">
                  {error}
                </p>
              )}
              {error === AUTH_TEXT.emailTaken && (
                <button type="button" className="auth-link" onClick={() => switchTab("in")}>
                  IR A INICIAR SESIÓN
                </button>
              )}

              <button className="btn lg" type="submit" disabled={submitting} style={{ width: "100%", marginTop: 8 }}>
                {submitting ? "CONECTANDO…" : tab === "in" ? "ENTRAR AL VAULT" : "CREAR CUENTA"}
              </button>
            </form>
          </>
        )}

        <button className="btn ghost" type="button" style={{ width: "100%", marginTop: 10 }} onClick={() => router.push("/juego")}>
          JUGAR COMO INVITADO
        </button>

        <div className="auth-divider">O CONTINÚA CON</div>
        <div className="social">
          <button className="btn ghost" type="button" disabled={redirecting} onClick={() => continueWith("google")}>
            ◆  GOOGLE
          </button>
          <button className="btn ghost" type="button" disabled={redirecting} onClick={() => continueWith("github")}>
            ▣  GITHUB
          </button>
        </div>

        <div style={{ marginTop: 18, textAlign: "center", fontSize: 11, color: "var(--ink-faint)", letterSpacing: "0.1em" }}>
          AL ENTRAR ACEPTAS LOS TÉRMINOS DEL SALÓN ARCADE
        </div>
    </AuthCard>
  );
}
