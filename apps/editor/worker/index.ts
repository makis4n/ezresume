/**
 * The hosted editor's Worker (decisions 0101 and 0114). Cloudflare serves the app's files itself and
 * runs this code for `/v1/*` alone (`run_worker_first` in `../wrangler.jsonc`), whose one route is
 * the reading service's, `POST /v1/label` (`../src/service/label.ts`).
 *
 * The route is not open yet: it has nowhere to count requests and no model, so it refuses every one,
 * before it reads the body, and the page's own rules read the PDF. The store, the bot check and
 * the models come together with decision 0103, in the milestone's item 6. It keeps nothing it is
 * sent, and its log takes fixed lines alone, which nothing stores.
 *
 * It runs on Workers, so this folder has a `tsconfig.json` with their types and no DOM or Node.
 */

import { handleLabel, LABEL_LIMITS, LABEL_ROUTE } from "../src/service/label.ts";
import type { RateStore } from "../src/service/rate.ts";

/** A store that counts nothing, which the route answers by refusing what it cannot count. */
const NOT_OPEN: RateStore = {
  get: () => Promise.reject(new Error("the route is not open yet")),
  put: () => Promise.reject(new Error("the route is not open yet")),
};

export default {
  async fetch(request: Request): Promise<Response> {
    if (new URL(request.url).pathname !== LABEL_ROUTE)
      return Response.json(
        { error: "There is nothing at this address." },
        {
          status: 404,
          headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
        },
      );
    return handleLabel(request, {
      model: undefined,
      rates: NOT_OPEN,
      address: request.headers.get("CF-Connecting-IP") ?? undefined,
      limits: LABEL_LIMITS,
      now: Date.now,
      log: (line, level) => (level === "warn" ? console.error(line) : console.log(line)),
    });
  },
};
