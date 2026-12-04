"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  AUTH_TEXT,
  createProfile,
  isUsernameAvailable,
  parseUsername,
  signOut,
  toAuthErrorMessage,
} from "@/lib/auth";

const USERNAME_MAX_LENGTH = 12;

export default function ChooseUsernameForm({ next }: { next: string }) {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [busy, setBusy] = useState<"idle" | "saving" | "leaving">("idle");
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy !== "idle") return;

    const parsed = parseUsername(username);
    if (!parsed) {
      setError(AUTH_TEXT.invalidUsername);
      return;
    }

    setError(null);
    setBusy("saving");
    try {
      if (!(await isUsernameAvailable(parsed))) {
        setError(AUTH_TEXT.usernameTaken);
        setBusy("idle");
        return;
      }
      await createProfile(parsed);
      router.replace(next);
      router.refresh();
    } catch (err) {
      setError(toAuthErrorMessage(err));
      setBusy("idle");
    }
  };

  const leave = async () => {
    if (busy !== "idle") return;
    setBusy("leaving");
    try {
      await signOut();
      router.replace("/auth");
      router.refresh();
    } catch (err) {
      setError(toAuthErrorMessage(err));
      setBusy("idle");
    }
  };

  return (
    <form onSubmit={submit} noValidate>
      <div className="field">
        <label htmlFor="choose-username">Nombre de usuario</label>
        <input
          id="choose-username"
          autoComplete="username"
          autoFocus
          maxLength={USERNAME_MAX_LENGTH}
          value={username}
          onChange={(e) => setUsername(e.target.value.toUpperCase())}
          placeholder="PX KAI"
          aria-describedby="choose-username-count"
          required
        />
        <span id="choose-username-count" className="auth-count" aria-live="polite">
          {username.length}/{USERNAME_MAX_LENGTH}
        </span>
      </div>

      {error && (
        <p className="auth-msg error" role="alert">
          {error}
        </p>
      )}

      <button className="btn lg" type="submit" disabled={busy !== "idle"} style={{ width: "100%", marginTop: 8 }}>
        {busy === "saving" ? "GUARDANDO…" : "CONFIRMAR NOMBRE"}
      </button>
      <button
        className="btn ghost"
        type="button"
        disabled={busy !== "idle"}
        style={{ width: "100%", marginTop: 10 }}
        onClick={leave}
      >
        SALIR
      </button>
    </form>
  );
}
