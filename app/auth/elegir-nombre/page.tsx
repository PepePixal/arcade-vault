import { redirect } from "next/navigation";
import { safeNextPath } from "@/lib/auth/safe-next-path";
import { createClient } from "@/lib/supabase/server";
import AuthCard from "../auth-card";
import ChooseUsernameForm from "./choose-username-form";

type SearchParams = Promise<{ next?: string | string[] }>;

// OAuth accounts land here (from /auth/callback or the proxy) until they have
// a profile. Without a session there is no account to name; with a profile the
// name is already chosen and cannot change.
export default async function ChooseUsernamePage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/auth");

  const { data: profile } = await supabase.from("profiles").select("id").eq("id", user.id).maybeSingle();
  if (profile) redirect("/juego");

  const next = safeNextPath(typeof params.next === "string" ? params.next : null);

  return (
    <AuthCard>
      <h3 className="auth-title">ELIGE TU NOMBRE DE JUGADOR</h3>
      <p className="auth-note">Así aparecerás en los rankings. No podrás cambiarlo después.</p>
      <ChooseUsernameForm next={next} />
    </AuthCard>
  );
}
