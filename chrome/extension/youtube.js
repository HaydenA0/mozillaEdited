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
