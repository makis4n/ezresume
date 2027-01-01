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
- **The reading route answers and refuses.** `POST /v1/label` is the Worker's, with no store to count
  in and no model, so it refuses every request before it reads the body, and the page's rules read
  the PDF. Decision 0103 opens it. `functions/` is gone.
- **Hidden from search until launch**: every file carries `X-Robots-Tag: noindex`, since the address
  stays unlisted until the milestone is proven. The launch takes it out.
- **No other address serves the editor**: no `workers.dev`, and no preview addresses.
- **The `deploy` job** runs after the checks, on pushes to `main`. It stops when the commit is no longer
  `main`'s head, or when the engine's files are not up or are another tree's (decision 0112), and
  after it deploys it asks the site for every file of the build and its policy.
- **The first deploy takes the domain over.** `ezresume.dev` has an address record from the registrar's
  parking page. In CI, `wrangler` replaces such a record with the Worker's without asking. The
  records for `www` and `*` stay.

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
