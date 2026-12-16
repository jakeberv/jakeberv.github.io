// Use the link's accessible name as its visible hint. Without JS, native
// titles, links and the resource disclosure still work.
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
  if (!hint) return; // The descriptions are already visible.
  activeHint = hint;
  hint.className = "pub-hint";
  const bounds = hint.getBoundingClientRect();
  const shift = Math.max(8 - bounds.left, Math.min(0, window.innerWidth - 8 - bounds.right));
  hint.style.setProperty("--hint-shift", shift + "px");
  // Keep both icon rows in view and clear the fixed site navigation.
  const nearHeader = bounds.top < (masthead?.getBoundingClientRect().bottom ?? 0) + 8;
  const roomBelow = control.getBoundingClientRect().bottom + bounds.height < window.innerHeight;
  if (nearHeader || (control.closest(".pub-actions-extra") && roomBelow)) {
    hint.classList.add("pub-hint--below");
  }
}

for (const group of document.querySelectorAll(".pub-entry__actions")) {
  const info = group.querySelector(".pub-info");
  info.hidden = false;
  info.addEventListener("click", () => {
    dismiss();
    const expanded = group.classList.toggle("show-descriptions");
    info.setAttribute("aria-pressed", String(expanded));
    for (const label of group.querySelectorAll(".pub-action span, summary span:not([aria-hidden])")) {
      label.classList.toggle("sr-only", !expanded);
    }
  });

  for (const control of group.querySelectorAll(".pub-action, summary, .pub-info")) {
    control.removeAttribute("title");
    control.addEventListener("pointerenter", event => {
      if (event.pointerType !== "touch") reveal(control);
    });
    control.addEventListener("focus", () => {
      if (control.matches(":focus-visible")) reveal(control);
    });
    for (const event of ["pointerleave", "blur", "click"]) {
      control.addEventListener(event, () => {
        if (control.contains(activeHint)) dismiss();
      });
    }
  }
}

document.addEventListener("keydown", event => {
  if (event.key === "Escape") dismiss();
});
window.addEventListener("resize", dismiss);
