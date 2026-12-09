import Link from "next/link";
import { AUTH_TEXT } from "@/lib/auth";
import { isRecentRecovery } from "@/lib/auth/recovery-session";
import { createClient } from "@/lib/supabase/server";
import AuthCard from "../auth-card";
import NewPasswordForm from "./new-password-form";

// Server component rendered per request, so reading the clock here is intended.
function nowUnixSec(): number {
  return Math.floor(Date.now() / 1000);
}

// Reached from the reset email through /auth/confirm, which opens the recovery
// session. SPEC 21: only a session opened by that link in the last 5 minutes
// may change the password; any other session (password, OAuth, an old
// recovery) gets the error, so an open session on a shared computer is not
// enough without access to the mailbox.
export default async function NewPasswordPage() {
  const supabase = await createClient();
  // getClaims() verifies the JWT, so the amr claim can be trusted.
  const { data, error } = await supabase.auth.getClaims();
  const claims = error ? null : data?.claims;
  const allowed = isRecentRecovery(claims?.amr, nowUnixSec());

  if (!allowed) {
    return (
      <AuthCard>
        <h3 className="auth-title">NUEVA CONTRASEÑA</h3>
        <p className="auth-msg error" role="alert">
          {AUTH_TEXT.recoveryRequired}
        </p>
        <Link href="/auth/recuperar" className="btn lg" style={{ width: "100%", marginTop: 8 }}>
          PEDIR OTRO ENLACE
        </Link>
      </AuthCard>
    );
  }

  return (
    <AuthCard>
      <h3 className="auth-title">NUEVA CONTRASEÑA</h3>
      <NewPasswordForm />
    </AuthCard>
  );
}
