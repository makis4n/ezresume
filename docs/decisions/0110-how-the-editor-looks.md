# 0110. How the editor looks

Date: 2026-12-27 · Status: accepted for the look, which the owner chose from mockups on 27 December
2026; how it is built is proposed, and approved with the plan's item 20 (docs/milestone-5.md).
Amends 0108

## Context

The editor has no visual design. It has no stylesheet: its screens are the browser's own buttons and
text, with some inline styles, most of them for spacing. Milestone 5 puts it in front of people who
have never seen it, and the plan the owner approved on 27 October 2026 has no item for how it looks.
The owner compared mockups of the documents list and the editor in several fonts and colours, and
chose one look in two modes, light and dark.

## Decision

- **One look, two modes.** Blue on pale blue-grey in light, blue on deep navy in dark. The font,
  layout, spacing and corners are the same in both.
- **The mode follows the device's setting**, until the person picks light, dark or the device's in a
  small switch in the header. The choice is kept in this browser alone and never sent.
- **The page stays white in both modes**, since it is the real TeX output and shows what prints. No
  style of the editor's reaches inside it.
- **The font is Instrument Sans**, under the SIL Open Font License, with the system's sans-serif
  behind it for letters it lacks. It ships with the app, since no font comes from another origin
  (decision 0101), through `@fontsource-variable/instrument-sans` at an exact version. That is one
  runtime dependency, which amends decision 0108's "none at runtime".
- **The colours** are named once, as CSS custom properties, and no component writes a colour of its
  own:

  | Name | Used for | Light | Dark |
  |---|---|---|---|
  | ground | behind the documents list | `#F3F5F9` | `#10141D` |
  | desk | behind the page | `#E4E8F0` | `#0A0D14` |
  | surface | header, panel, cards, lists | `#FFFFFF` | `#181D29` |
  | field | text boxes and menus | `#FFFFFF` | `#212838` |
  | hover | a row or quiet button pointed at | `#F1F4FA` | `#212838` |
  | track | behind a set of tabs or choices | `#E9EDF5` | `#0D1119` |
  | chosen | the tab or choice in use | `#FFFFFF` | `#2F3A52` |
  | text | text | `#111827` | `#EEF2FA` |
  | muted | second lines and notes | `#4B5567` | `#A3AEC4` |
  | line | dividers, which carry no meaning | `#DCE1EA` | `#2B3447` |
  | edge | the outline of a field or button | `#7F8AA0` | `#66738F` |
  | button | the main button, its text white | `#2450E0` | `#3562F0` |
  | accent | links and other buttons' text | `#2450E0` | `#8DAEFF` |
  | focus | the ring on what has the keyboard | `#2450E0` | `#B9CDFF` |
  | danger | errors and refusals | `#B42318` | `#FF9B8F` |
  | warning | the retype's and the import's notes | `#8A4B00` | `#F5C26B` |

  On the white page, in both modes, the field being edited is `#E5ECFF` with a `#2450E0` outline.
- **Contrast**: text at least 4.5:1 on every ground it sits on, and the outlines, the focus ring and
  the main button at least 3:1 against the ground, surface or field they are drawn on. The edge and
  the focus ring in light are darker than the mockups', which fell short. Danger and warning were
  not in the mockups. A colour never carries a meaning alone.
- **The layout** of the two screens drawn:
  - *Documents*: a header with the name and the account; the three built-in templates as pictures
    of their pages, always in view; one box for importing, with the setting for a PDF's text inside
    it; then the person's documents, each with where it is kept.
  - *Editor*: a bar with the way back, the title and where it is saved, undo, redo and the
    download; the page in the middle; and the side panel in two tabs, **Content** (sections, header,
    links) and **Style** (type, accent colour, spacing, page).
- **The other screens follow these two.** What the account asks, signing in included, opens as a
  card under the header's end, over the screen, so nothing on the screen moves; its menu is there
  too. Each card can be put away, the first save's notice (decision 0091) with "Not now", which
  sends nothing and leaves it in the menu. An import's progress, its report and the question about a
  PDF's text are cards. A PDF's review has the editor's layout: its title and its two ways out in
  the bar, what to check over the page, and a side panel in two tabs, **Your PDF** and **What was
  read**, since the PDF, the page and the panel side by side fit no common window. A problem is in
  the danger colour and carries a mark.
- **Two things on screen today go**: the engines' names in the template chooser, which mean nothing
  to a person who never sees LaTeX, and the milliseconds in the status line, which the measuring
  pages keep. The mockup leaves out each section's Role menu; the editor keeps it, inside the
  opened section.
- **Built with plain CSS**, in stylesheets beside the components, which Vite bundles. No CSS
  framework, component library, icon package or CSS-in-JS library is added; the few icons are
  inline SVG.

## Consequences

- Every screen has two modes to look at, and a new colour needs a value and a contrast check in
  each.
- The editor's stylesheet can move the text laid over the page: an inherited line height, letter
  spacing or font feature would break the overlay's match with TeX's lines (decision 0004). The
  page and its overlay are kept apart from it, and item 20 checks them.
- The policy of decision 0101 allows no inline script, so the chosen mode is applied before the
  first paint by a small script file of the app's own, or a person who picked dark on a light device
  sees a white flash at each load.
- The two modes are made with the browser's own `light-dark()`, which Chrome and Edge have from 123,
  Firefox from 120 and Safari from 17.5, all of 2024 or earlier. The build is told so: written out
  for older browsers, each colour would be picked once for the whole document, and the page, light
  in both modes, would take the dark one's text.
- The first load grows by one font file for most people, tens of kilobytes against the 30 MB
  target. The licences page names the font.
- The two screens drawn set the look. Signing in, an import's progress and report, the PDF's review,
  the retype, the dialogs and the error messages follow it, and the owner sees them as screenshots
  in item 20's pull requests.
- The mockups are on a private canvas of the owner's, so this record, not the canvas, is what the
  build follows.
