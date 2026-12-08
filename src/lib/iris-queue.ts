import "server-only";

import { after } from "next/server";
import { drainIrisDeliveries, irisUsable } from "@/lib/iris";

/**
 * Drains the outbox after the response, so an admin action returns quickly and
 * a Discord hiccup does not fail it. When the platform is not in a request
 * scope (for example during a script), nothing is scheduled and the cron route
 * or the next action drains the queue instead.
 */
export function scheduleDeliveryFlush(limit = 4): void {
  if (!irisUsable()) return;
  try {
    after(async () => {
      try {
        await drainIrisDeliveries(limit);
      } catch (error) {
        console.error("[iris] background delivery failed", error);
      }
    });
  } catch {
    // Outside a request scope: leave the rows pending for cron.
  }
}
