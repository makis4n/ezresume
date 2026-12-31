# 0112. The engine's files as they are hosted

Date: 2026-12-31 · Status: proposed; completes 0101 on how the engine's files are stored and named,
and 0102 on the `files` workflow

## Context

Decision 0101 puts the engine and its 28,658 TeX Live files in an R2 bucket on `files.<domain>`,
"compressed in transit", and the plan's item 2 stores a file compressed "if Cloudflare does not
compress it on the way". A tag's files never change and are cached for a year, so how they are
stored is settled before the first upload, not after it. Cloudflare compresses a reply by its
content type, from a list that has WebAssembly and OpenType fonts and none of TeX's own types: a
font metric, a format, a style or a class would travel whole.

## Decision

- **Stored compressed.** Each file that Brotli shortens by a tenth or more is stored as Brotli, with
  `Content-Encoding: br`, and the rest as they are. Cloudflare passes a stored encoding on, and
  undoes it for a client that cannot read it. Measured on 31 December 2026: the engine is 30.4 MB
  and is stored as 8.1 MB, and the whole folder 520 MB and stored as 200 MB.
- **Named under a folder and the tag**: `https://files.<domain>/engine/<tag>/…`, the paths the dev
  server serves, so the bucket can hold other files beside the engine's.
- **`VITE_ENGINE_URL`** is that address up to the tag. Unset, a build asks `/engine/` of its own
  origin, which only the dev server answers.
- **The manifest ships with the app**, at `/engine/manifest.json`, whenever the address is set, and a
  build with the address set and no manifest stops. A copy under the tag goes up last: its being
  there says that every file of the tag is, which the `files` workflow reads before it uploads and
  the `deploy` job (decision 0102) is to read before it deploys.
- **A tag holds one tree.** A fingerprint of every file, by path and content, goes up first, as
  `<tag>/tree.sha256`. A run stopped short is finished by the next only when its tree has the same
  fingerprint, and a tag begun with another tree is refused: the changed tree needs a new `LAYOUT`,
  and so a tag of its own. The `deploy` job is to make the same comparison before it deploys, so a
  build never goes online against another tree's files. The workflow counts the files in the bucket
  before it sends the manifest, and never deletes one.
- **What is served is checked after each upload**, through the public address, as a page on the
  editor's origin asks: the engine and a sample of every kind of file, byte for byte, with their
  headers, that they come compressed, and that Cloudflare's cache keeps them. A run on a tag that is
  all there only checks it again.
- **The bucket's CORS** is `apps/editor/r2-cors.json`, the editor's origin and `vite preview`'s, set
  by the workflow. Cloudflare's cache keeps a reply for each origin, so one asked for with no
  origin does not stand in for the editor's.
- **wrangler's packages run no install script** (`pnpm-workspace.yaml`): it works without them.

## Consequences

- Laying the files out takes the runner a few minutes of compression, on the rare day the engine
  changes.
- A file read from the bucket by hand has to be decompressed by its `Content-Encoding`.
- A changed way of compressing changes nothing already up: it needs a new tag.
- The workflow can run only from the day it is on `main`, as GitHub starts by hand only what is there.
- **Measured** on 31 December 2026, the first upload from a GitHub runner and the rest from Stockholm,
  in a clean Chrome profile with a production build under `vite preview`. The upload took 43 minutes
  for 28,660 files, 4 more to compress them, and its check passed. The three built-in templates draw
  from `https://files.ezresume.dev`. A first visit downloads 12.9 MB of the engine's files for Jake's
  Resume, 14.3 MB for AltaCV and 16.6 MB for Awesome-CV, with 0.9 MB of the app's own, against the
  30 MB target. A second one downloads none of them and shows the page in about a second. How long a
  first visit takes is decision 0113's. In transit, as the check samples each kind of file, up to six
  of each, in kilobytes:

  | Kind | Files | As it is | In transit |
  |---|---|---|---|
  | `.wasm` | 1 | 30,363 | 8,145 |
  | `.fmt` | 6 | 29,591 | 13,869 |
  | `.ttf` | 5 | 2,796 | 1,020 |
  | `.otf` | 6 | 1,182 | 474 |
  | `.pfb` | 6 | 654 | 641 |
  | `.mjs` | 1 | 296 | 62 |
  | `.tfm` | 6 | 119 | 27 |
  | `.cls` | 6 | 46 | 12 |
  | `.sty` | 6 | 30 | 8 |

- The account's id is an Actions variable, `CLOUDFLARE_ACCOUNT_ID`. It is not a secret.
