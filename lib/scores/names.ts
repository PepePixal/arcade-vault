// Player name rules, shared by scores (player_name) and auth (username). Kept
// apart from index.ts so lib/auth can use them without a circular import.

export const NAME_MAX_LENGTH = 12;

/** Uppercases, drops disallowed characters, caps length. Does not trim. */
export function sanitizeName(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9 -]/g, "")
    .slice(0, NAME_MAX_LENGTH);
}

/** Final form used for storage and player identity. */
export function normalizeName(raw: string): string {
  return sanitizeName(raw).trim();
}
