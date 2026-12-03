"use client";

import { useEffect, useState } from "react";
import { getCurrentPlayer, type PlayerState } from "@/lib/auth";
import { createClient } from "@/lib/supabase/client";

/** Current player, kept in sync with Supabase auth events. */
export function usePlayer(): PlayerState {
  const [state, setState] = useState<PlayerState>({ status: "loading" });

  useEffect(() => {
    let active = true;

    const resolve = async () => {
      try {
        const player = await getCurrentPlayer();
        if (!active) return;
        setState(player ? { status: "authenticated", player } : { status: "guest" });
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

    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);

  return state;
}
