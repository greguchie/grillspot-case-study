// Excerpt from GrillSpot (private repo). Trimmed for this case study.
"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { createClient } from "@/lib/supabase/client";

/**
 * Reloads the page's data when a matching order changes (Supabase Realtime),
 * like a SwiftUI view redrawing when its @Published value changes. Shows
 * nothing itself. RLS applies here too, so customers only ever hear about
 * their own orders.
 *
 * `filter` picks the orders to listen to, e.g. "id=eq.123".
 */
export default function LiveRefresh({ filter }: { filter: string }) {
  const router = useRouter();

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`orders-${filter}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "orders", filter }, () => router.refresh())
      .subscribe();

    // Phones cut the connection while the screen is off or another app is
    // open, so also check whenever someone comes back to the page.
    const onReturn = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    document.addEventListener("visibilitychange", onReturn);

    return () => {
      document.removeEventListener("visibilitychange", onReturn);
      supabase.removeChannel(channel);
    };
  }, [filter, router]);

  return null;
}
