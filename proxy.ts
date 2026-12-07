import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

// Diagnostic routes that only exist in development (SPEC 20).
const DEV_ONLY_PATHS = ["/supabase-check"];

function isDevOnlyPath(pathname: string): boolean {
  return DEV_ONLY_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

export async function proxy(request: NextRequest) {
  // In production, a request to a dev-only route (or a subpath) gets a 404
  // before updateSession runs.
  if (process.env.NODE_ENV === "production" && isDevOnlyPath(request.nextUrl.pathname)) {
    return new NextResponse("Not Found", { status: 404 });
  }

  // Supabase falls back to the Site URL (/) when the emailRedirectTo of an
  // auth email is not in its Redirect URLs list. Forward those landings to
  // /auth/confirm so the code is exchanged, or the error is shown.
  const { pathname, searchParams } = request.nextUrl;
  if (pathname === "/" && (searchParams.has("code") || searchParams.has("error_code"))) {
    const url = request.nextUrl.clone();
    url.pathname = "/auth/confirm";
    return NextResponse.redirect(url);
  }

  return await updateSession(request);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
