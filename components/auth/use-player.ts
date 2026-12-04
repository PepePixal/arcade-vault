"use client";

import { useEffect, useState } from "react";
import { PLAYER_CHANGED_EVENT, getPlayerState, type PlayerState } from "@/lib/auth";
import { createClient } from "@/lib/supabase/client";

/** Current player, kept in sync with Supabase auth events. */
export function usePlayer(): PlayerState {
  const [state, setState] = useState<PlayerState>({ status: "loading" });

  useEffect(() => {
    let active = true;

    const resolve = async () => {
      try {
        const next = await getPlayerState();
        if (active) setState(next);
      } catch {
        if (active) setState({ status: "guest" });
      }
    };

    void resolve();

    // Defer the lookup: calling Supabase inside onAuthStateChange can deadlock
    // on the auth lock while the event is still being dispatched.
    const { data } = createClient().auth.onAuthStateChange(() => {
      setTimeout(() => void resolve(), 0);
    });

    // Profile created in /auth/elegir-nombre (not an auth event).
    const onPlayerChanged = () => void resolve();
    window.addEventListener(PLAYER_CHANGED_EVENT, onPlayerChanged);

    return () => {
      active = false;
      data.subscription.unsubscribe();
      window.removeEventListener(PLAYER_CHANGED_EVENT, onPlayerChanged);
    };
  }, []);

  return state;
}
