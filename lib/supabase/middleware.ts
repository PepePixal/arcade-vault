import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const CHOOSE_USERNAME_PATH = "/auth/elegir-nombre";

// Routes an account without profile may still reach (SPEC 19): the screen that
// creates the profile and the routes that open the session.
const NO_PROFILE_ALLOWED_PATHS = new Set([CHOOSE_USERNAME_PATH, "/auth/callback", "/auth/confirm"]);

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Signed in without profile (new OAuth account): block the app until a
  // username is chosen. Only queried when there is a user.
  const { pathname, search } = request.nextUrl;
  if (user && !NO_PROFILE_ALLOWED_PATHS.has(pathname)) {
    const { data: profile, error } = await supabase
      .from("profiles")
      .select("id")
      .eq("id", user.id)
      .maybeSingle();

    // A failed lookup lets the request through instead of locking the user out.
    if (!profile && !error) {
      const url = request.nextUrl.clone();
      url.pathname = CHOOSE_USERNAME_PATH;
      url.search = `?next=${encodeURIComponent(pathname + search)}`;

      // Keep the refreshed session cookies, or the user is signed out and the
      // redirect loops.
      const redirect = NextResponse.redirect(url);
      supabaseResponse.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
      return redirect;
    }
  }

  return supabaseResponse;
}
