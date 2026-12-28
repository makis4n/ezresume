# 0111. The overlay sets text as TeX kerns, joins and spaces it

Date: 2026-12-28 · Status: proposed. Amends 0004 and 0014

## Context

Decisions 0004 and 0014 accepted that a field's letters drift within a line while it is open, and
left the fix as a later step. Milestone 5's item 20 asks for within a pixel. Measured in Chrome on
every field of twelve or more letters in the three templates' samples but their dates, 33 of the 85
had a letter further than that from the page's.

There were three causes. The web fonts built from TeX's fonts had no kerns or ligatures, though the
breaker counted them. XeTeX's own fonts were shown with their kerning and ligatures turned off, and
the breaker did not count them. And each row had one width for all its spaces, where TeX sets a wider
one after a sentence and, on a line it stretches, after a comma.

Measuring every field found three older faults, fixed here too. A character from a companion font,
such as `€` or `°`, was drawn in the browser's serif. A bullet that nearly filled its one line opened
broken in two, because the bullet's mark was taken for the line's start. And typing in a rich field
could put letters into earlier text: when a line's spacing or break changed, ProseMirror moved the
text's node, the browser took the caret out of it, and Chrome typed the next letter at that text's
start.

## Decision

- **TeX's fonts.** The web font carries the ligature and kern program of its font's TFM: the
  ligatures as a `liga` feature, in the `GSUB` table opentype.js writes, and the kerns as a `kern`
  feature in a `GPOS` table that we write (`layouttables.ts`), since opentype.js writes none and
  Chrome ignored the older `kern` table in these fonts. The kerns are by class, which keeps every
  font of the TeX tree within the table's 16-bit offsets. The program itself is run to find them, so
  the breaker and the browser cannot disagree.
- **¿ and ¡ stay out.** TeX's fonts join them from a mark and a backquote, which the generator keeps
  apart as they were typed, so the web font does too.
- **XeTeX's fonts.** The browser sets the file's own kerns and ligatures, and the breaker counts them
  as XeTeX's shaping does: `liga` and `ccmp` ligatures, then `GPOS` pair kerns of the Latin script,
  or of the default one. We read that table ourselves, because opentype.js does not read the extension
  lookups that Source Sans Pro and Lato keep theirs in. No kern follows a hyphen, where XeTeX ends the
  word it shapes. A table that makes no sense gives no kerns, never an error.
- **`Face.shape` replaces `Face.ligKern`.** A face says how its font sets a run of its codes, whatever
  kind of font it is, and the breaker no longer knows of TFMs.
- **Each space its own width.** A row still has one `word-spacing`, that of most of its spaces, and
  lists the spaces TeX sets apart from it by more than a hundredth of a point. The plain overlay puts
  each of those in an element of its own, and the rich one in a decoration of its own.

- **A field's other fonts before the browser's serif.** The overlay's font family names the web fonts
  of all the field's fonts, in the order the breaker looks for a character in them, a variant's own
  companion first. `Đ` is drawn and measured as the glyph T1's fonts name `Ð`, as LaTeX sets it.
- **Where a one-line field's line starts.** The page now says where the field's first line ends, and
  nothing on the baseline is taken for the line's start from which the line would not reach that far.
  A mark beside a shorter field is still taken for it, until the page shows a fuller or a second line.
- **The caret stays in the text.** After the rich editor draws its lines anew, a selection the browser
  left beside the text is put back in it, where the editor's own selection says.

No dependency is added.

## Measured

Against real XeTeX output, on the invented template and on Awesome-CV in its own font and in Roboto,
every glyph of a paragraph of ordinary sentences is within 0.02 pt of the page's in its row, and the
rows break where XeTeX's lines do. Before, 0014 measured up to 0.96 pt.

In Chrome, over the same fields, before and after; AltaCV's furthest letter before leaves out the
bullet that opened broken in two, whose last word was on another line:

| Template | Fields past a pixel | Furthest letter |
|---|---|---|
| Jake's Resume | 7 of 19, now 0 | 3.39 px, now 0.18 px |
| AltaCV | 12 of 27, now 0 | 1.99 px, now 0.16 px |
| Awesome-CV | 14 of 39, now 0 | 1.95 px, now 0.65 px |

Typing random sentences letter by letter into a rich field of Awesome-CV scrambled the text in 6 of 7
runs before. After, 25 runs over the three templates, 5,900 letters with deletions among them,
scrambled none.

A keystroke in a two-line Awesome-CV bullet took 4.8 ms at the median, 5.5 ms at most, against 3.7 ms
and 6.0 ms before; the target is 16 ms.

## Consequences

- A straight apostrophe or quote in a XeTeX font is still drawn as typed, where the page curls it, and
  shifts what follows it on its line by up to about 0.7 pixels. So are two hyphens, where the page has
  a dash (0014).
- A character from a companion font the field has not used yet is drawn in the serif until the next
  compile shows its font.
- A stretched or letterspaced XeTeX font still drifts, as 0014 says.
- A web font takes longer to build, by the pairs of its TFM: at most 12 ms for any font of the TeX
  tree to find and write its kerns, once a font.
