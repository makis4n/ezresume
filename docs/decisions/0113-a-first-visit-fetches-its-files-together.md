# 0113. A first visit fetches its files together

Date: 2026-12-31 · Status: proposed; extends 0010 on fetching ahead, and 0112

## Context

TeX asks for its files one at a time, in the middle of a run, and the worker answers each with a
synchronous request (decision 0010). From the hosted files (decision 0112) a file costs a round trip
to wherever the nearest copy is: about 20 ms from Cloudflare's cache near by, and about half a
second when only the bucket has it, as for most of a new site's visitors. The editor fetches ahead
what a template read in earlier sessions, which on a first visit is nothing. Measured on
31 December 2026 from Stockholm, a clean browser and a cold cache took 49 s to show Jake's Resume.

## Decision

- **Each built-in template ships the list of files its first visit reads**, as
  `templates/<id>/first-visit.json`: what the dump of its format and the compile of its sample read,
  the stock format with them, and the fonts its page is drawn with. The browser fetches them all at
  once while the engine loads, and TeX then finds them in the browser's cache.
- **The list is used only until the browser has noted what the template read** (decision 0010),
  which leaves out the stock format a later visit does not need. A browser whose store fails gets
  the list each time.
- **The lists are written by a test that runs the engine**, `first-visit.test.ts`, which fails when a
  template or the engine reads other files than its list holds.
- **Nothing depends on it.** A file that is not on the list, or whose fetch fails, is read when TeX
  asks for it, as before.

## Consequences

- On a server that takes half a second for each file's first request, Jake's Resume shows in 3.1 s
  against 51.5 s before, AltaCV in 3.6 s and Awesome-CV in 3.6 s, and as much is downloaded. From
  the real address, its files in Cloudflare's cache near by, the three show in 1.4, 1.7 and 1.9 s
  against 2.6, 4.0 and 3.8 s. Not measured there with a cold cache since the change.
- The app grows by 30 KB of paths, a few kilobytes compressed.
- A document that reads files its template's sample does not, for another font size or a symbol, waits
  for each of those once.
- An imported `.tex` is not helped: which files it reads is not known before it is compiled.
