// Pure helper with no Supabase imports, so server code (route handlers, server
// components) can use it without pulling in the browser client.

/** How long after opening the recovery email link the password can be changed (SPEC 21). */
export const RECOVERY_MAX_AGE_SEC = 300;

/** One entry of the `amr` claim in the Supabase access token. */
export interface AmrEntry {
  method: string;
  /** Unix time in seconds. */
  timestamp: number;
}

/**
 * True when the session was opened by a recovery email link at most
 * `maxAgeSec` seconds ago. Any other session (password, OAuth, an old
 * recovery) returns false, so a shared computer with an open session cannot
 * change the password without access to the mailbox.
 */
export function isRecentRecovery(
  // Supabase types `amr` as AMREntry[] | string[]; a bare string has no
  // timestamp, so it never counts as a recent recovery.
  amr: readonly (AmrEntry | string)[] | null | undefined,
  nowSec: number,
  maxAgeSec: number = RECOVERY_MAX_AGE_SEC,
): boolean {
  if (!Array.isArray(amr)) return false;
  return amr.some(
    (entry) =>
      typeof entry === "object" &&
      entry !== null &&
      entry.method === "recovery" &&
      typeof entry.timestamp === "number" &&
      // A timestamp slightly ahead of nowSec (clock skew with Supabase) still passes.
      nowSec - entry.timestamp <= maxAgeSec,
  );
}
