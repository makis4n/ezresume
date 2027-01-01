/**
 * Keep zod from writing code as it runs: it tries `new Function` as the first schema is made, which
 * the hosted editor's policy refuses (decision 0101), and zod carries on without, but the browser
 * reports it on every load. Each of the page's entries imports this first, before any schema.
 */

import { config } from "zod/v4/core";

config({ jitless: true });
