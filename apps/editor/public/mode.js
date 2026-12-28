// Shows the mode the person picked, light or dark, before the first paint, so that a dark pick on a
// light device does not flash white. It is a file of its own because the hosted editor's policy
// allows no inline script (decisions 0101 and 0110). `src/look/mode.ts` keeps the pick.
try {
  const mode = localStorage.getItem("resume-tools.mode");
  if (mode === "light" || mode === "dark") document.documentElement.dataset.mode = mode;
} catch {
  // No storage: the device's mode shows.
}
