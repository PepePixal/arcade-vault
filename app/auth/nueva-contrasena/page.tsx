import Link from "next/link";
import { AUTH_TEXT } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import AuthCard from "../auth-card";
import NewPasswordForm from "./new-password-form";

// Reached from the reset email through /auth/confirm, which opens the recovery
// session. Without a session there is nothing to update.
export default async function NewPasswordPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return (
      <AuthCard>
        <h3 className="auth-title">NUEVA CONTRASEÑA</h3>
        <p className="auth-msg error" role="alert">
          {AUTH_TEXT.invalidLink}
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
