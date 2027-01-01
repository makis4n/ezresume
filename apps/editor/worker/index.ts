/**
 * The hosted editor's Worker (decisions 0101 and 0114). Cloudflare serves the build's files itself,
 * and runs this code for `/v1/*` and for an address with no file (`../wrangler.jsonc`):
 *
 * - `POST /v1/label`, the reading service's route (`../src/service/label.ts`), is not open yet. It
 *   says that there is no model to ask, before it reads the body, and the page's own rules read the
 *   PDF. The model, the count of requests and the bot check come together with decision 0103, in the
 *   milestone's item 6.
 * - A file of another build, which a page left open over a deploy may ask for, is not there. It is a
 *   404 that nothing keeps: answered with the app's page, as other addresses are, the browser would
 *   keep that page as the script for a year.
 * - Any other address is the app's, and shows its page.
 *
 * It keeps and logs nothing it is sent. It runs on Workers, so this folder has a `tsconfig.json` with
 * their types and no DOM or Node.
 */

import { LABEL_ROUTE, LABEL_SAYS } from "../src/service/label.ts";

interface Env {
  /** The build's files, with the headers of `../public/_headers`. */
  ASSETS: { fetch(request: Request): Promise<Response> };
}

const refuse = (status: number, error: string) =>
  Response.json(
    { error },
    { status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } },
  );

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === LABEL_ROUTE)
      return request.method === "POST"
        ? refuse(503, LABEL_SAYS.none)
        : refuse(405, LABEL_SAYS.method);
    const page = request.method === "GET" || request.method === "HEAD";
    if (!page || url.pathname.startsWith("/v1/") || url.pathname.startsWith("/assets/"))
      return refuse(404, "There is nothing at this address.");
    return env.ASSETS.fetch(
      new Request(new URL("/", url), { method: request.method, headers: request.headers }),
    );
  },
};
