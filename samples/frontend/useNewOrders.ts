// Excerpt from GrillSpot (private repo). Trimmed for this case study.
"use client";

// The restaurant dashboard's live engine. Keeps every dashboard screen up to
// date and raises the alarm:
//
//   - Realtime: hears about any change to this restaurant's orders and
//     re-reads the page (router.refresh), like a SwiftUI view reacting to
//     an @Published property. A payment arriving shows up as an UPDATE
//     (pending_payment → paid), which RLS lets the owner see from then on.
//   - Safety net: also refreshes every 60 s and whenever the tab comes back
//     into view, in case a flaky mobile connection dropped the live link.
//   - New paid order → highlight + chime + flashing tab title, whichever
//     dashboard screen is open.

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
// Small helpers not shown: play a short sound with the Web Audio API, and
// remember the owner's sound on/off choice in localStorage.
import { chimeBlocked, playChime, unlockChime } from "./chime";
import { saveSound, useSound } from "./soundSetting";

/** The page's own title, without what we put in front of it. */
const plainTitle = () => document.title.replace(/^(\(\d+\) |🔔 New orders?! )/, "");

export function useNewOrders(restaurantId: string, newIds: string[]) {
  const router = useRouter();

  // ---- keep the page fresh ----
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`restaurant-orders-${restaurantId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "orders", filter: `restaurant_id=eq.${restaurantId}` },
        () => router.refresh(),
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") setOffline(false);
        else if (status !== "CLOSED") setOffline(true); // an error or a time-out; it keeps retrying
      });

    const poll = setInterval(() => router.refresh(), 60_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      supabase.removeChannel(channel);
      clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [restaurantId, router]);

  // ---- sound ----
  const soundOn = useSound();
  const [blocked, setBlocked] = useState(false);
  useEffect(() => {
    if (!soundOn) return;
    // After a reload the browser blocks sound until the first tap. Unlock on
    // any tap, and show a hint until then.
    const unlock = () => unlockChime().then((ok) => setBlocked(!ok));
    setBlocked(chimeBlocked());
    document.addEventListener("pointerdown", unlock);
    return () => document.removeEventListener("pointerdown", unlock);
  }, [soundOn]);

  async function toggleSound() {
    const next = !soundOn;
    saveSound(next);
    if (next) {
      setBlocked(!(await unlockChime()));
      playChime(); // a test ring so they know the volume is up
    }
  }

  // ---- spot brand-new orders ----
  const seen = useRef<Set<string> | null>(null);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (seen.current === null) {
      // First time: everything already here is "known", so no alarm.
      seen.current = new Set(newIds);
      return;
    }
    const arrived = newIds.filter((id) => !seen.current!.has(id));
    if (arrived.length === 0) return;
    arrived.forEach((id) => seen.current!.add(id));
    setFresh((prev) => new Set([...prev, ...arrived]));
    if (soundOn) playChime();
  }, [newIds, soundOn]);

  // ---- tab title: "(2) Dashboard", flashing while the tab is hidden ----
  const waiting = newIds.length;
  useEffect(() => {
    if (waiting === 0) return;
    let flip = false;
    const show = () => {
      const title = plainTitle();
      if (!title) return; // Next.js adds the page's title a moment after we start
      flip = document.visibilityState === "hidden" && !flip;
      document.title = flip ? `🔔 New order${waiting > 1 ? "s" : ""}! ${title}` : `(${waiting}) ${title}`;
    };
    show();
    const flash = setInterval(show, 1000);
    return () => {
      clearInterval(flash);
      if (plainTitle()) document.title = plainTitle();
    };
  }, [waiting]);

  return {
    offline,
    soundOn,
    soundBlocked: !!soundOn && blocked,
    toggleSound,
    /** Orders that arrived while this page was open and haven't been noticed yet. */
    fresh,
    clearFresh: () => {
      if (fresh.size > 0) setFresh(new Set());
    },
  };
}
