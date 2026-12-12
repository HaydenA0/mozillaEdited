// YouTube: hover glow. Marks the hovered video card with the attribute
// custom-glow-active and hands it its thumbnail as the CSS variable
// --custom-glow; userContent.css blurs that into a coloured glow behind it.
//
// Hovering a thumbnail makes YouTube lay a separate preview player over it,
// outside the card, so the card would lose CSS :hover. While the mouse is on
// that preview, the card keeps its glow (and the thumbnail's colours).

const CARDS = "ytd-rich-item-renderer, ytd-video-renderer, ytd-compact-video-renderer, ytd-grid-video-renderer";
const PREVIEW = "ytd-video-preview, #video-preview, #inline-player-container, #inline-preview-player";

let active = null;

function activate(card) {
  if (card == active) {
    return;
  }
  active?.removeAttribute("custom-glow-active");
  active = card;
  if (!card) {
    return;
  }
  // Read the thumbnail each time: YouTube reuses card elements for
  // different videos as you browse.
  let img = card.querySelector("ytd-thumbnail img, yt-thumbnail-view-model img, img");
  let src = img?.currentSrc || img?.src;
  if (src) {
    card.style.setProperty("--custom-glow", `url("${src}")`);
  }
  card.setAttribute("custom-glow-active", "");
}

document.addEventListener("mouseover", event => {
  if (event.target.closest?.(PREVIEW)) {
    return; // on the preview playing over the active card: keep its glow
  }
  activate(event.target.closest?.(CARDS) ?? null);
}, { passive: true });

// Mouse left the page.
document.addEventListener("mouseout", event => {
  if (!event.relatedTarget) {
    activate(null);
  }
}, { passive: true });

// ---- Top bar: shown on demand, hidden again automatically -------------------
// userContent.css slides #masthead-container away and brings it back while
// hovered or marked [custom-show]. The mark is set while the search box is in
// active use (focused, typed in the last few seconds) and cleared otherwise;
// an idle search box is blurred, so focus left behind after a search can't
// keep the bar down.
const BAR_HIDE_AFTER_MS = 1500;
const BAR_TYPING_GRACE_MS = 5000;

let bar = null;
let overBar = false;
let lastBarActivity = 0;

function searchInUse() {
  let focused = document.activeElement;
  return !!(bar?.contains(focused) && focused.matches("input") &&
    Date.now() - lastBarActivity < BAR_TYPING_GRACE_MS);
}

function showBar() {
  lastBarActivity = Date.now();
  bar.setAttribute("custom-show", "");
}

function checkBar() {
  if (!bar?.hasAttribute("custom-show") || overBar || searchInUse() ||
      Date.now() - lastBarActivity < BAR_HIDE_AFTER_MS) {
    return;
  }
  bar.removeAttribute("custom-show");
  if (bar.contains(document.activeElement)) {
    document.activeElement.blur();
  }
}

function setUpBar() {
  bar = document.getElementById("masthead-container");
  if (!bar) {
    setTimeout(setUpBar, 1000);
    return;
  }
  bar.addEventListener("mouseenter", () => { overBar = true; showBar(); });
  bar.addEventListener("mouseleave", () => { overBar = false; lastBarActivity = Date.now(); });
  bar.addEventListener("focusin", showBar);
  bar.addEventListener("input", showBar);
  bar.addEventListener("keydown", showBar);
  setInterval(checkBar, 500);
}
setUpBar();
