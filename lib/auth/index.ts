// Auth API, backed by Supabase Auth. Components depend only on these async
// functions, never on the Supabase client directly (same style as lib/scores).
import { createClient } from "@/lib/supabase/client";
import { normalizeName } from "@/lib/scores/names";

export { safeNextPath } from "./safe-next-path";

export interface Player {
  userId: string;
  username: string;
}

export type PlayerState =
  | { status: "loading" }
  | { status: "guest" }
  | { status: "authenticated"; player: Player };

export const PASSWORD_MIN_LENGTH = 6;
export const USERNAME_MIN_LENGTH = 3;

/** User-facing texts from SPEC 18, shared by the mapper and the auth screens. */
export const AUTH_TEXT = {
  invalidUsername: "El nombre debe tener entre 3 y 12 caracteres (A-Z, 0-9, espacio o guion).",
  usernameTaken: "Ese nombre de usuario ya está en uso.",
  emailTaken: "Ese correo ya está registrado.",
  invalidEmail: "Introduce un correo electrónico válido.",
  missingPassword: "Introduce tu contraseña.",
  emailRateLimit: "Se han enviado demasiados correos. Espera unos minutos e inténtalo de nuevo.",
  weakPassword: "La contraseña debe tener al menos 6 caracteres.",
  passwordMismatch: "Las contraseñas no coinciden.",
  invalidCredentials: "Correo o contraseña incorrectos.",
  emailNotConfirmed: "Confirma tu correo antes de entrar.",
  signUpSentTitle: "REVISA TU CORREO",
  signUpSentBody: "Te enviamos un enlace para activar tu cuenta.",
  resetSent: "Si el correo está registrado, te enviamos un enlace para cambiar la contraseña.",
  invalidLink: "El enlace no es válido o ha caducado.",
  confirmedOtherBrowser: "Tu correo está confirmado. Inicia sesión para entrar.",
  resetOtherBrowser:
    "El enlace para cambiar la contraseña solo funciona en el navegador donde lo pediste. Pide uno nuevo desde este navegador con ¿OLVIDASTE TU CONTRASEÑA?",
  network: "No se pudo conectar. Inténtalo de nuevo.",
  guestCannotSave: "Inicia sesión para guardar tu puntuación.",
} as const;

// Codes thrown by this module and by the handle_new_user trigger. They are
// mapped to user-facing text in toAuthErrorMessage.
const INVALID_USERNAME = "invalid_username";
const WEAK_PASSWORD = "weak_password";
const EMAIL_TAKEN = "email_taken";

/**
 * Where Supabase's default email links land after verifying: /auth/confirm
 * exchanges the `code` for a session and redirects to `next`. The URL must be
 * allowed in Auth → URL Configuration → Redirect URLs.
 */
function confirmUrl(next: string): string {
  return `${window.location.origin}/auth/confirm?next=${encodeURIComponent(next)}`;
}

/**
 * Returns the username in its stored form, or null when it breaks the rules.
 * Reuses normalizeName: if normalizing had to drop or cut characters (e.g. `_`
 * or more than 12 chars), the input is rejected instead of silently changed.
 */
export function parseUsername(raw: string): string | null {
  const username = normalizeName(raw);
  const unchanged = username === raw.trim().toUpperCase();
  return unchanged && username.length >= USERNAME_MIN_LENGTH ? username : null;
}

/** Basic shape check (something@domain.tld); Supabase does the real validation. */
export function isValidEmail(raw: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw.trim());
}

export async function isUsernameAvailable(raw: string): Promise<boolean> {
  const username = parseUsername(raw);
  if (!username) return false;

  const { data, error } = await createClient().rpc("is_username_available", {
    p_username: username,
  });
  if (error) throw error;
  return data;
}

/**
 * Creates the account. The profile row is created by the database trigger from
 * `username` in the metadata; if the username is invalid or taken, the trigger
 * aborts the signUp.
 */
export async function signUp(input: {
  email: string;
  password: string;
  username: string;
}): Promise<void> {
  const username = parseUsername(input.username);
  if (!username) throw new Error(INVALID_USERNAME);
  if (input.password.length < PASSWORD_MIN_LENGTH) throw new Error(WEAK_PASSWORD);

  const { data, error } = await createClient().auth.signUp({
    email: input.email,
    password: input.password,
    options: { data: { username }, emailRedirectTo: confirmUrl("/juego") },
  });
  if (error) throw error;
  // For an already confirmed email, Supabase sends nothing and returns a
  // placeholder user with no identities (anti-enumeration). SPEC 18 chose to
  // tell the user instead of showing "check your email".
  if (data.user && data.user.identities?.length === 0) throw new Error(EMAIL_TAKEN);
}

export async function signIn(email: string, password: string): Promise<void> {
  const { error } = await createClient().auth.signInWithPassword({ email, password });
  if (error) throw error;
}

export async function signOut(): Promise<void> {
  const { error } = await createClient().auth.signOut();
  if (error) throw error;
}

/** True for Supabase's "too many emails" answer (HTTP 429). */
function isEmailRateLimit(error: { status?: number; code?: string; message: string }): boolean {
  return (
    error.status === 429 ||
    error.code === "over_email_send_rate_limit" ||
    /security purposes|rate limit/i.test(error.message)
  );
}

/**
 * Supabase does not reveal whether the email exists, so callers show a neutral
 * message. Its per-account resend limit (one email per 60 s) only triggers for
 * existing accounts, so it is treated as success: reporting it would reveal
 * that the account exists, and no new email is sent either way.
 */
export async function requestPasswordReset(email: string): Promise<void> {
  const { error } = await createClient().auth.resetPasswordForEmail(email, {
    redirectTo: confirmUrl("/auth/nueva-contrasena"),
  });
  if (error && !isEmailRateLimit(error)) throw error;
}

/** Only works inside a recovery session (opened from the reset email). */
export async function updatePassword(password: string): Promise<void> {
  if (password.length < PASSWORD_MIN_LENGTH) throw new Error(WEAK_PASSWORD);

  const { error } = await createClient().auth.updateUser({ password });
  if (error) throw error;
}

/** The current account and its username, or null when nobody is signed in. */
export async function getCurrentPlayer(): Promise<Player | null> {
  const supabase = createClient();
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) return null;

  const { data, error } = await supabase
    .from("profiles")
    .select("username")
    .eq("id", userData.user.id)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;

  return { userId: userData.user.id, username: data.username };
}

const AUTH_MESSAGES: Array<[RegExp, string]> = [
  [/invalid_username/, AUTH_TEXT.invalidUsername],
  [/username_taken/, AUTH_TEXT.usernameTaken],
  [/email_taken|user already registered/i, AUTH_TEXT.emailTaken],
  [/weak_password|at least 6 characters/i, AUTH_TEXT.weakPassword],
  [/invalid login credentials/i, AUTH_TEXT.invalidCredentials],
  [/email not confirmed/i, AUTH_TEXT.emailNotConfirmed],
  [/token.*(expired|invalid)|otp.*expired|auth session missing/i, AUTH_TEXT.invalidLink],
  // Built-in SMTP sends very few emails per hour. /auth/recuperar never gets
  // here: requestPasswordReset swallows the limit to stay neutral.
  [/rate limit|security purposes/i, AUTH_TEXT.emailRateLimit],
];

/** Maps an auth or network error to the user-facing text from the spec. */
export function toAuthErrorMessage(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  const match = AUTH_MESSAGES.find(([pattern]) => pattern.test(text));
  return match ? match[1] : AUTH_TEXT.network;
}
