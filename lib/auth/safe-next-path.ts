// Pure helper with no Supabase imports, so server code (route handlers, server
// components) can use it without pulling in the browser client.

/** Accepts only internal paths. Protocol-relative and backslash variants are rejected too. */
export function safeNextPath(raw: string | null | undefined): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) {
    return "/juego";
  }
  return raw;
}
