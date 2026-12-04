"use client";

import { useId, useState, type FormEvent, type KeyboardEvent } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { usePlayer } from "@/components/auth/use-player";
import { AUTH_TEXT } from "@/lib/auth";

type SaveState = "idle" | "saving" | "saved" | "error";

interface GameOverModalProps {
  score: number;
  /** Persists the score for the signed-in player. */
  onSave: () => Promise<void>;
  onRestart: () => void;
  onExit: () => void;
}

export default function GameOverModal({ score, onSave, onRestart, onExit }: GameOverModalProps) {
  const titleId = useId();
  const pathname = usePathname();
  const playerState = usePlayer();
  // The modal mounts fresh on every game over, so this resets per game.
  const [saveState, setSaveState] = useState<SaveState>("idle");

  const locked = saveState === "saving" || saveState === "saved";

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (locked || playerState.status !== "authenticated") return;
    setSaveState("saving");
    try {
      await onSave();
      setSaveState("saved");
    } catch {
      setSaveState("error");
    }
  };

  // Keep keystrokes inside the dialog: the game page listens on window to block
  // page scroll with Space/arrows, which would otherwise swallow typed spaces.
  const stopKeys = (e: KeyboardEvent<HTMLDivElement>) => e.stopPropagation();

  return (
    <div className="modal-bd">
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={stopKeys}
        onKeyUp={stopKeys}
      >
        <h2 id={titleId}>FIN DEL JUEGO</h2>
        <div className="final-label">PUNTUACIÓN FINAL</div>
        <div className="final">{score.toLocaleString("es-ES")}</div>

        {/* Only a full player can save; "needs-username" has no profile yet. */}
        {playerState.status === "authenticated" && (
          <form className="input-row" onSubmit={handleSubmit}>
            <button type="submit" className="btn yellow" disabled={locked} autoFocus>
              {saveState === "saving" ? "GUARDANDO…" : `GUARDAR COMO ${playerState.player.username}`}
            </button>
          </form>
        )}

        {playerState.status === "guest" && (
          <div className="guest-save">
            <p>{AUTH_TEXT.guestCannotSave}</p>
            <Link href={`/auth?next=${encodeURIComponent(pathname)}`} className="btn yellow">
              INICIAR SESIÓN
            </Link>
          </div>
        )}

        <div aria-live="polite">
          {saveState === "saved" && <div className="toast-saved">▸ PUNTUACIÓN GUARDADA_</div>}
          {saveState === "error" && (
            <p className="save-error">
              No se pudo guardar la puntuación. Comprueba tu conexión e inténtalo de nuevo.
            </p>
          )}
        </div>

        <div className="actions">
          <button type="button" className="btn" onClick={onRestart}>
            JUGAR DE NUEVO
          </button>
          <button type="button" className="btn magenta" onClick={onExit}>
            VOLVER AL VAULT
          </button>
        </div>
      </div>
    </div>
  );
}
