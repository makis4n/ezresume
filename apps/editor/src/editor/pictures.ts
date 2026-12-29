/**
 * A picture of each built-in template's page, by its id, for the documents screen (decision 0110):
 * the first page of its own invented sample, as the editor's engine sets it. They are made by hand
 * when a template's look changes, from the PDFs `builtin-pdfs` writes:
 *
 *   pnpm --filter @resume-tools/editor builtin-pdfs <folder>
 *   pdftoppm -f 1 -l 1 -singlefile -scale-to-x 520 -scale-to-y -1 -png <folder>/jake--jake.pdf jake
 *   cwebp -q 82 jake.png -o src/editor/pictures/jake.webp
 */

import altacv from "./pictures/altacv.webp";
import awesome from "./pictures/awesome-cv.webp";
import jake from "./pictures/jake.webp";

export const PICTURES: Readonly<Record<string, string>> = { jake, altacv, "awesome-cv": awesome };
