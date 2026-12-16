// Without JS, each icon retains its native title and accessible name.
let activeHint;
const masthead = document.querySelector(".masthead");

function dismiss() {
  if (!activeHint) return;
  activeHint.className = "sr-only";
  activeHint.style.removeProperty("--hint-shift");
  activeHint = null;
}

function reveal(control) {
  dismiss();
  const hint = control.querySelector(".sr-only");
  activeHint = hint;
  hint.className = "pub-hint";
  const bounds = hint.getBoundingClientRect();
  const shift = Math.max(8 - bounds.left, Math.min(0, window.innerWidth - 8 - bounds.right));
  hint.style.setProperty("--hint-shift", shift + "px");
  if (bounds.top < (masthead?.getBoundingClientRect().bottom ?? 0) + 8) {
    hint.classList.add("pub-hint--below");
  }
}

for (const link of document.querySelectorAll(".pub-entry__actions .pub-action")) {
  link.removeAttribute("title");
  link.addEventListener("pointerenter", () => reveal(link));
  link.addEventListener("focus", () => {
    if (link.matches(":focus-visible")) reveal(link);
  });
  for (const event of ["pointerleave", "pointercancel", "blur", "click"]) {
    link.addEventListener(event, () => {
      if (link.contains(activeHint)) dismiss();
    });
  }
}

document.addEventListener("keydown", event => {
  if (event.key === "Escape") dismiss();
});
window.addEventListener("resize", dismiss);
