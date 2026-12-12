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

// ---- Watch page: description and comments in floating windows --------------
// YouTube's own description and comments elements are moved out of the watch
// page into floating glass windows (styles in userContent.css), so they keep
// working (expanding, replies, likes, sorting). Two small pills, "Description"
// and "Comments", take the description box's place under the video and open
// them over a dimmed backdrop; ✕, Escape, a click on the backdrop or moving to
// another video closes them. The view count and upload time are read from the
// description and shown in grey after the video title.
const windows = {}; // name -> { panel, body, button, onOpen }
let backdrop = null;
let pills = null;

function el(tag, cls, text) {
  let e = document.createElement(tag);
  e.className = cls;
  if (text) {
    e.textContent = text;
  }
  return e;
}

// Inside ytd-app, not at the end of the page: YouTube's components ask for
// data (loading comments, more replies) with events that ytd-app handles, so
// outside it the comments never load.
const app = () => document.querySelector("ytd-app") ?? document.body;

function setWindowOpen(name) {
  for (let [key, win] of Object.entries(windows)) {
    win.panel.toggleAttribute("open", key == name);
  }
  document.documentElement.toggleAttribute("custom-window-open", !!name);
  windows[name]?.onOpen?.();
}

function makeWindow(name, title, onOpen) {
  if (!backdrop) {
    backdrop = el("div", "custom-window-backdrop");
    backdrop.addEventListener("click", () => setWindowOpen(null));
    app().append(backdrop);
    pills = el("div", "custom-window-pills");
  }
  let panel = el("div", "custom-window-panel");
  let header = el("div", "custom-window-header");
  let close = el("button", "custom-window-close", "✕");
  close.addEventListener("click", () => setWindowOpen(null));
  header.append(el("span", "", title), close);
  let body = el("div", "custom-window-body");
  panel.append(header, body);
  app().append(panel);
  let button = el("button", "custom-window-button", title);
  button.addEventListener("click", () => setWindowOpen(name));
  pills.append(button);
  windows[name] = { panel, body, button, onOpen };
}

// Show the whole description when its window opens.
function expandDescription() {
  windows.description.body.querySelector("#expand")?.click();
}

// "1.2M views · 4 years ago" after the title, from the description's info
// line (as YouTube shows it collapsed). Read once per video, so expanding the
// description (which switches to exact numbers) doesn't change it.
function updateTitleMeta() {
  let h1 = document.querySelector("ytd-watch-metadata #title h1");
  let info = windows.description.body.querySelector("#info");
  let video = new URLSearchParams(location.search).get("v");
  if (!h1 || !info) {
    return;
  }
  let meta = h1.querySelector(".custom-title-meta") ?? h1.appendChild(el("span", "custom-title-meta"));
  if (meta.dataset.video == video) {
    return;
  }
  let parts = [...info.querySelectorAll(":scope > span")]
    .map(span => span.textContent.trim())
    .filter(text => text && !text.startsWith("#"));
  if (parts.length) {
    meta.textContent = parts.slice(0, 2).join(" · ");
    meta.dataset.video = video;
  }
}

// Keep both in their windows and the pills under the video; YouTube
// re-renders parts of the watch page as you navigate.
function placeWatchWindows() {
  if (location.pathname != "/watch") {
    return;
  }
  if (!backdrop) {
    makeWindow("description", "Description", expandDescription);
    makeWindow("comments", "Comments");
  }
  let description = document.querySelector("ytd-watch-metadata #description");
  if (description) {
    description.before(pills);
    windows.description.body.replaceChildren(description);
  } else if (!pills.isConnected) {
    document.querySelector("ytd-watch-metadata #bottom-row")?.append(pills);
  }
  let comments = document.querySelector("ytd-watch-flexy #below ytd-comments#comments");
  if (comments) {
    windows.comments.body.replaceChildren(comments);
  }
  updateTitleMeta();
}
setInterval(placeWatchWindows, 1000);

document.addEventListener("yt-navigate-finish", () => {
  setWindowOpen(null);
  placeWatchWindows();
});
document.addEventListener("keydown", event => {
  if (event.key == "Escape" && document.documentElement.hasAttribute("custom-window-open")) {
    event.stopPropagation();
    setWindowOpen(null);
  }
}, true);

// ---- Watch page: autoplay always off ---------------------------------------
// The autoplay switch is hidden (userContent.css); whenever it's found on,
// flip it off. YouTube remembers the setting, so this rarely has to act.
setInterval(() => {
  if (location.pathname != "/watch") {
    return;
  }
  let toggle = document.querySelector(".ytp-autonav-toggle-button[aria-checked='true']");
  (toggle?.closest("button") ?? toggle)?.click();
}, 2000);

// ---- Watch page: the playing video, blurred, as the page background --------
// Cheap on purpose (the laptop's Intel GPU): a few times a second the video
// frame is drawn into a tiny canvas (blurred and saturated there, which costs
// next to nothing at that size), and that canvas is stretched over the page
// background, where stretching alone makes it soft. Each frame is blended
// into the last, so colours drift rather than jump. userContent.css dims it
// and makes YouTube's own backgrounds see-through on the watch page.
const AMBIENT_W = 48;
const AMBIENT_H = 27;
const AMBIENT_EVERY_MS = 100;

let ambient = null;

function updateAmbient() {
  let watching = location.pathname == "/watch";
  document.documentElement.toggleAttribute("custom-ambient", watching);
  let video = watching && document.querySelector("video.html5-main-video, #movie_player video");
  if (!video || video.paused || video.readyState < 2) {
    return;
  }
  if (!ambient) {
    ambient = el("canvas", "custom-ambient");
    ambient.width = AMBIENT_W;
    ambient.height = AMBIENT_H;
    document.body.append(ambient);
  }
  let ctx = ambient.getContext("2d");
  ctx.filter = "blur(2px) saturate(1.6)";
  ctx.globalAlpha = 0.35; // blend into the previous frame
  try {
    // Drawn a little past the edges, so the blur has picture to sample there
    // instead of empty canvas (which made the borders flicker).
    ctx.drawImage(video, -4, -4, AMBIENT_W + 8, AMBIENT_H + 8);
  } catch (e) {
    // e.g. protected (DRM) videos can't be drawn; keep the last colours
  }
}
setInterval(updateAmbient, AMBIENT_EVERY_MS);


// ---- Thumbnails: the "New" badge becomes a glowing white dot ---------------
// Badges on thumbnails reading exactly "New" are marked [custom-new-dot];
// userContent.css draws them as a small glowing dot in the same spot. Matched
// by text, since YouTube renames its badge classes often (so this follows
// the page language: English).
function markNewBadges() {
  let badges = document.querySelectorAll(
    ":is(yt-thumbnail-view-model, ytd-thumbnail) [class*='adge']:not([custom-new-dot])"
  );
  for (let badge of badges) {
    if (badge.textContent.trim() == "New" && !badge.parentElement.closest("[custom-new-dot]")) {
      badge.setAttribute("custom-new-dot", "");
    }
  }
}
setInterval(markNewBadges, 1500);

