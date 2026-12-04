// Target of the Supabase email links (signup confirmation and password reset).
// Opens the session on the server (cookies) and redirects to `next`.
//
// Two link formats are accepted:
// - `?code=...` (current): Supabase's default email templates verify the link
//   and redirect here with a PKCE code. It only works in the browser that
//   requested the email, because the code verifier lives in its cookies.
// - `?token_hash=...&type=...`: custom templates, which need custom SMTP.
//   Works in any browser. Kept for when SMTP is configured.
//
// An already used or expired link comes back with `?error_code=...` and no
// code, so it falls through to the invalid link message.
import type { EmailOtpType } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { safeNextPath } from "@/lib/auth/safe-next-path";
import { createClient } from "@/lib/supabase/server";

// Only the types our email templates send.
const ALLOWED_TYPES: readonly EmailOtpType[] = ["email", "recovery"];

function isAllowedType(value: string | null): value is EmailOtpType {
  return ALLOWED_TYPES.includes(value as EmailOtpType);
}

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type");
  const next = safeNextPath(searchParams.get("next"));

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) redirect(next);
    // Opened in another browser (or incognito vs normal window): Supabase has
    // already verified the link, but there is no verifier to open a session.
    if (error.code === "pkce_code_verifier_not_found") {
      const isRecovery = next === "/auth/nueva-contrasena";
      redirect(isRecovery ? "/auth?error=otro-navegador-recuperar" : "/auth?error=otro-navegador");
    }
  } else if (tokenHash && isAllowedType(type)) {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) redirect(next);
  }

  redirect("/auth?error=enlace-invalido");
}
