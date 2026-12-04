// Pure helper with no Supabase imports, so server code (route handlers, server
// components) can use it without pulling in the browser client.

const FALLBACK_PATH = "/juego";

// Placeholder origin used only to parse the path; never shown or navigated to.
const PARSE_BASE = "http://internal.invalid";

/**
 * Returns `raw` only when it is an internal path, otherwise /juego.
 *
 * Browsers strip tabs and newlines from URLs and treat "\" like "/", so
 * "/\t/evil.com" or "/\evil.com" would end up as "//evil.com" (an external
 * site). Those characters are rejected outright, and the result must still
 * resolve to our own origin.
 */
export function safeNextPath(raw: string | null | undefined): string {
  if (!raw || !raw.startsWith("/")) return FALLBACK_PATH;
  if (/[\u0000-\u001f\u007f\\]/.test(raw)) return FALLBACK_PATH;

  let url: URL;
  try {
    url = new URL(raw, PARSE_BASE);
  } catch {
    return FALLBACK_PATH;
  }
  if (url.origin !== PARSE_BASE) return FALLBACK_PATH;
  // Dot segments are resolved by the parser: "/.//evil.com" becomes the path
  // "//evil.com", which a browser would read as an external URL again.
  if (url.pathname.startsWith("//")) return FALLBACK_PATH;

  return url.pathname + url.search + url.hash;
}
