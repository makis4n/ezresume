# 0114. The app on its Worker

Date: 2027-01-01 · Status: proposed; completes 0101 on the headers and the Worker, and 0102 on the
`deploy` job

## Context

Decisions 0101 and 0102 say where the editor runs and how `main` reaches it. Building it settled what
they left open: what the page's policy has to name today, what the browser refused under it, and
what a first deploy does to a domain that already has DNS records.

## Decision

- **The policy names only what the editor reaches now**: the app and `files.ezresume.dev`, with
  `'wasm-unsafe-eval'` and `blob:` as decision 0101 says. The account service's address and
  Turnstile's are added by the items that use them, 7, 6 and 9, rather than allowed before.
- **Two things changed to keep it.** The editor of a bullet put its rules in a `<style>` element,
  which the policy refuses, and now makes the stylesheet in code. zod tries to write code as its
  first schema is made, which the browser reports on every load, and is told not to (`no-eval.ts`),
  first of everything each entry imports; the build keeps modules in that order across chunks.
- **The reading route answers and refuses.** `POST /v1/label` is the Worker's, and says that it has no
  model to ask before it reads the body. The page then says that the service is not set up, and its
  rules read the PDF. Decision 0103 opens it. `functions/` is gone.
- **The Worker answers for an address with no file**, rather than Cloudflare's single-page fallback:
  with the app's page, but with a 404 under `/assets/`. The fallback gave the page there too, with
  the year's keeping of a script, so a browser that asked for a file during a deploy, or from a page
  left open over one, kept the page as that script and stayed broken after a reload.
- **Nothing is written into the page on its way.** Cloudflare can add its analytics script to a page, and
  the page's `no-transform` refuses that, whatever the dashboard says.
- **Hidden from search until launch**: every file carries `X-Robots-Tag: noindex`, since the address
  stays unlisted until the milestone is proven. The launch takes it out.
- **No other address serves the editor**: no `workers.dev`, and no preview addresses.
- **The `deploy` job** runs after the checks, on pushes to `main` and by hand. It stops when `main` has a
  newer editor, whose own run deploys it, or when the engine's files are not up or are another tree's
  (decision 0112). A newer commit that touched nothing of the editor's does not stop it, which
  narrows decision 0102's "still `main`'s head": such a commit deploys nothing itself. After it
  deploys, it asks the site for every file of the build and its policy.
- **The first deploy takes the domain over.** `ezresume.dev` had an address record from the registrar's
  parking page. `wrangler` asks Cloudflare to replace such a record, and Cloudflare refused, so the
  record was deleted in the dashboard and the deploy run again. The records for `www` and `*` stay.

## Consequences

- From the merge of this change on, a merge to `main` that touches the editor is online within about
  half an hour.
- A path that needs another address, or an inline script or style, fails on the hosted editor and not
  under `pnpm dev`. `wrangler dev` serves a build with its policy and its Worker, as the README says.
- Walked on 1 January 2027 under `wrangler dev`, in a clean Chrome profile, with reports collected from
  the page and its workers: each built-in template made, edited, styled and downloaded, a `.tex`
  import, a retype, and a PDF import with and without the yes, its pictures shown. Nothing was
  refused, and nothing was sent anywhere but the route.
- A reader who says yes to the reading service sends a PDF's lines to a route that refuses them unread,
  until decision 0103 opens it.
- A page left open over a deploy asks for files that are gone, and a template or an import it has not
  loaded yet fails until the page is reloaded. Saying so belongs to the milestone's messages for when
  a service is down.
- Online since 1 January 2027, and walked there the same way with the same result. Each built-in
  template's first page, from the click on a card, in a clean Chrome profile in Stockholm:

  | Template | No engine file cached nearby | All cached nearby | The page again | Engine files |
  |---|---|---|---|---|
  | Jake's Resume | 4.3 s | 1.3 to 2.0 s | 0.9 s | 12.9 MB |
  | AltaCV | 5.4 to 5.9 s | 1.7 to 1.8 s | 1.1 s | 14.3 MB |
  | Awesome-CV | 4.8 s | 1.7 to 1.8 s | 1.4 s | 16.6 MB |

  The documents list shows 0.2 to 0.4 s after the address is opened, and the app itself is 0.9 MB.
  The first column asked for every engine file under an address Cloudflare had no copy of, which
  also turned the browser's own cache off, so a file asked for twice was fetched twice: a reader
  waits no longer than that. A first `.tex` import with nothing cached nearby is not measured.
- Cloudflare adds a header that asks the browser to report failed connections to it. It carries no
  resume content, and the privacy page (the milestone's item 4) says so or the zone turns it off.
