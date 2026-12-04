"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { usePlayer } from "@/components/auth/use-player";
import { signOut } from "@/lib/auth";

export function Nav() {
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const pathname = usePathname();
  const router = useRouter();
  const playerState = usePlayer();
  // "needs-username" (OAuth account without profile) shows neither a username
  // nor the sign-in link: /auth/elegir-nombre has its own SALIR.
  const player = playerState.status === "authenticated" ? playerState.player : null;
  const isGuest = playerState.status === "guest";

  const logout = async () => {
    if (leaving) return;
    setLeaving(true);
    setOpen(false);
    try {
      await signOut();
      // Server components (e.g. /auth) read the session from cookies.
      router.refresh();
    } catch {
      // Keep the current state; the user can try again.
    } finally {
      setLeaving(false);
    }
  };

  const isActive = (name: "inicio" | "biblioteca" | "salon" | "acerca" | "auth") => {
    if (name === "inicio") {
      return pathname === "/";
    }
    if (name === "biblioteca") {
      return pathname === "/juego" || pathname.startsWith("/juego/");
    }
    if (name === "salon") {
      return pathname === "/salon-de-la-fama";
    }
    if (name === "acerca") {
      return pathname === "/acerca-de";
    }
    return pathname === "/auth";
  };

  const close = () => setOpen(false);

  return (
    <>
      <nav className="av-nav">
        <Link href="/" className="logo">
          <div className="logo-mark"></div>
          <div className="logo-text neon-cyan">
            ARCADE <span className="neon-magenta">VAULT</span>
          </div>
        </Link>
        <div className="links">
          <Link href="/" className={isActive("inicio") ? "active" : ""}>
            Inicio
          </Link>
          <Link href="/juego" className={isActive("biblioteca") ? "active" : ""}>
            Biblioteca
          </Link>
          <Link href="/salon-de-la-fama" className={isActive("salon") ? "active" : ""}>
            Salón de la Fama
          </Link>
          <Link href="/acerca-de" className={isActive("acerca") ? "active" : ""}>
            Acerca de
          </Link>
        </div>
        <div className="spacer"></div>
        <div className="coin-counter">
          <span className="coin"></span>
          <span>CRÉDITOS · 03</span>
        </div>
        {player && (
          <>
            <span className="nav-user" title={player.username}>
              {player.username}
            </span>
            <button className="btn auth-btn" type="button" onClick={logout} disabled={leaving}>
              SALIR
            </button>
          </>
        )}
        {isGuest && (
          <Link href="/auth" className="btn auth-btn">
            Iniciar Sesión
          </Link>
        )}
        <button className="btn ghost hamburger" onClick={() => setOpen(true)} aria-label="Menú">
          <span className="hamburger-glyph" aria-hidden="true">≡</span>
          <span className="hamburger-lines" aria-hidden="true"></span>
        </button>
      </nav>

      <div className={"av-mobile-backdrop" + (open ? " open" : "")} onClick={close}></div>
      <aside className={"av-mobile-panel" + (open ? " open" : "")}>
        <div className="pixel neon-cyan" style={{ fontSize: 11, marginBottom: 16 }}>
          MENÚ
        </div>
        <Link href="/" className={isActive("inicio") ? "active" : ""} onClick={close}>
          Inicio
        </Link>
        <Link href="/juego" className={isActive("biblioteca") ? "active" : ""} onClick={close}>
          Biblioteca
        </Link>
        <Link href="/salon-de-la-fama" className={isActive("salon") ? "active" : ""} onClick={close}>
          Salón de la Fama
        </Link>
        <Link href="/acerca-de" className={isActive("acerca") ? "active" : ""} onClick={close}>
          Acerca de
        </Link>
        {isGuest && (
          <Link href="/auth" className={isActive("auth") ? "active" : ""} onClick={close}>
            Iniciar Sesión
          </Link>
        )}
        {player && (
          <>
            <div className="panel-user">{player.username}</div>
            <button className="panel-action" type="button" onClick={logout} disabled={leaving}>
              SALIR
            </button>
          </>
        )}
        <div style={{ flex: 1 }}></div>
        <div className="pixel" style={{ fontSize: 9, color: "var(--ink-faint)", letterSpacing: "0.16em" }}>
          CRÉDITOS · 03
        </div>
      </aside>
    </>
  );
}
