import { redirect } from "next/navigation";
import { safeNextPath } from "@/lib/auth/safe-next-path";
import { createClient } from "@/lib/supabase/server";
import AuthForm, { type AuthNotice } from "./auth-form";

type SearchParams = Promise<{ next?: string | string[]; error?: string | string[] }>;

// ?error=... values set by /auth/confirm and /auth/callback.
const NOTICES: Record<string, AuthNotice> = {
  "enlace-invalido": "invalid-link",
  "otro-navegador": "confirmed-other-browser",
  "otro-navegador-recuperar": "reset-other-browser",
  oauth: "oauth-failed",
};

export default async function AuthPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user) redirect("/juego");

  const next = safeNextPath(typeof params.next === "string" ? params.next : null);
  const notice = typeof params.error === "string" ? (NOTICES[params.error] ?? null) : null;

  return <AuthForm next={next} notice={notice} />;
}
