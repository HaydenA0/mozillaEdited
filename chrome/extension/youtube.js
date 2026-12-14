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
// and "Comments", sit next to like/dislike and open them over a dimmed
// backdrop; ✕, Escape, a click on the backdrop or moving to
// another video closes them.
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

// The video's title on the video itself, at the frame's top-left (styles in
// userContent.css; it shows and hides with the player's controls), followed
// by "1.2M views · 4 years ago" from the description's info line as YouTube
// shows it collapsed. Views and date are read once per video, so expanding
// the description (which switches to exact numbers) doesn't change them.
let videoTitle = null;
let navigatedAt = 0;

// The playing video's title, straight from YouTube's player, which always
// knows what it's playing. The page's title lags behind when you move to
// another video (it's still the previous one when the new one starts), so it's
// only the fallback.
function currentTitle() {
  let id = new URLSearchParams(location.search).get("v");
  try {
    let data = document.querySelector("#movie_player")?.wrappedJSObject?.getVideoData?.();
    if (data?.video_id == id && data.title) {
      return data.title;
    }
  } catch (e) {}
  return document.querySelector("ytd-watch-metadata #title h1 yt-formatted-string")?.textContent.trim();
}

function updateVideoTitle() {
  let player = document.querySelector("#movie_player");
  let title = currentTitle();
  if (!player || !title) {
    return;
  }
  if (!videoTitle) {
    videoTitle = el("div", "custom-video-title");
    videoTitle.append(el("span", "custom-video-title-text"), el("span", "custom-title-meta"));
  }
  if (videoTitle.parentElement != player) {
    player.append(videoTitle);
  }
  let [text, meta] = videoTitle.children;
  if (text.textContent != title) {
    text.textContent = title;
  }
  let info = windows.description.body.querySelector("#info");
  let video = new URLSearchParams(location.search).get("v");
  if (!info || meta.dataset.video == video) {
    return;
  }
  let line = [...info.querySelectorAll(":scope > span")]
    .map(span => span.textContent.trim())
    .filter(part => part && !part.startsWith("#"))
    .slice(0, 2).join(" · ");
  // Right after moving to another video the info line can still be the
  // previous video's: wait (up to 5 s) until it changes.
  if (!line || (line == meta.dataset.source && Date.now() - navigatedAt < 5000)) {
    return;
  }
  meta.textContent = line;
  meta.dataset.source = line;
  meta.dataset.video = video;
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
    windows.description.body.replaceChildren(description);
  }
  // The pills go in the button row, right after like/dislike (falling back
  // to where the description was).
  let row = document.querySelector("ytd-watch-metadata #actions #top-level-buttons-computed") ??
    document.querySelector("ytd-watch-metadata #actions");
  if (row) {
    if (pills.parentElement != row) {
      row.append(pills);
    }
  } else if (!pills.isConnected) {
    document.querySelector("ytd-watch-metadata #bottom-row")?.append(pills);
  }
  let comments = document.querySelector("ytd-watch-flexy #below ytd-comments#comments");
  if (comments) {
    windows.comments.body.replaceChildren(comments);
  }
  updateVideoTitle();
}
setInterval(placeWatchWindows, 1000);

document.addEventListener("yt-navigate-finish", () => {
  navigatedAt = Date.now();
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

// ---- Watch page: controls, info and title follow the video's own frame ------
// The player box is 16:9, but the picture inside isn't always (portrait,
// square, 4:3, ultra-wide). The <video> element is sized to the picture, so
// its box is the frame: its position goes into CSS variables that place the
// progress bar, time and settings, the title on the video, and the info under
// the video (userContent.css).
function followVideoFrame() {
  if (location.pathname != "/watch") {
    return;
  }
  let player = document.querySelector("#movie_player");
  let video = player?.querySelector("video.html5-main-video");
  let frame = video?.getBoundingClientRect();
  if (!frame?.width || !video.videoWidth) {
    return;
  }
  let box = player.getBoundingClientRect();
  let set = (target, name, px) => target.style.setProperty(name, Math.round(px) + "px");
  set(player, "--custom-video-left", frame.left - box.left);
  set(player, "--custom-video-top", frame.top - box.top);
  set(player, "--custom-video-width", frame.width);
  set(player, "--custom-video-height", frame.height);

  // The info under the video lines up with the frame (in theatre mode the
  // info column doesn't start where the player does).
  let info = document.querySelector("ytd-watch-metadata");
  let column = info?.parentElement?.getBoundingClientRect();
  if (column) {
    set(document.documentElement, "--custom-info-offset", Math.max(0, frame.left - column.left));
    set(document.documentElement, "--custom-info-width", Math.min(frame.width, column.width));
  }
}
setInterval(followVideoFrame, 500);
window.addEventListener("resize", followVideoFrame);
document.addEventListener("resize", followVideoFrame, true); // <video> gets a new size (quality/stream change)

// ---- Watch page: a cinematic opening title -----------------------------------
// When a video starts from the beginning and its title is short, the title
// appears in the middle of the frame like a film's opening title (styles in
// userContent.css), holds, then shrinks and glides to the title strip at the
// top-left and crossfades into it. Once per video; not when resuming partway
// or during an ad.
const INTRO_MAX_CHARS = 40;

// The opening title shows (and counts) a cleaned title: no (…) or […], only
// what's before a "|", only what's after a " - " ("Artist - Song" -> "Song"),
// and nothing from "feat."/"ft."/"featuring" on. Falls back to the full title
// if nothing is left. The title strip keeps the full title.
function cinematicTitle(raw) {
  let title = raw.replace(/\([^)]*\)|\[[^\]]*\]|【[^】]*】/g, " ");
  title = title.split(/[|｜]/)[0];
  title = title.split(/\s[-–—]\s/).pop();
  title = title.replace(/\s(feat\.?|ft\.?|featuring)\s.*$/i, "");
  title = title.replace(/\s+/g, " ").trim();
  return title || raw;
}
const INTRO_HOLD_MS = 2000;
let introDone = null; // video id the intro last played for

let introTitle = null; // the full title the last intro was for

function playIntro(player, tries = 0) {
  updateVideoTitle();
  let title = currentTitle();
  if (!title || title == introTitle) {
    // Not known yet, or still the previous video's (the page title lags).
    let video = player.querySelector("video.html5-main-video");
    if (tries < 6 && video?.currentTime < 4) {
      setTimeout(() => playIntro(player, tries + 1), 500);
    }
    return;
  }
  introTitle = title;
  title = cinematicTitle(title);
  if (title.length > INTRO_MAX_CHARS) {
    return;
  }
  let intro = el("div", "custom-intro");
  let text = el("span", "custom-intro-text", title);
  intro.append(text);
  player.append(intro);
  player.classList.add("custom-intro-active");
  let ease = "cubic-bezier(0.4, 0, 0.2, 1)";

  text.animate(
    [{ opacity: 0, letterSpacing: "0.45em", filter: "blur(10px)" },
     { opacity: 1, letterSpacing: "0.22em", filter: "blur(0)" }],
    { duration: 1100, easing: ease, fill: "forwards" }
  );
  intro.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 600, fill: "forwards" });

  setTimeout(() => {
    // Glide onto the title strip: from the big title's box to the small one's.
    let from = text.getBoundingClientRect();
    let to = videoTitle.firstElementChild.getBoundingClientRect();
    let scale = to.height / from.height;
    let dx = to.left - from.left;
    let dy = to.top + to.height / 2 - (from.top + from.height / 2);
    text.style.transformOrigin = "left center";
    let glide = text.animate(
      [{ transform: "none", opacity: 1 },
       { transform: `translate(${dx}px, ${dy}px) scale(${scale})`, opacity: 0.6, offset: 0.8 },
       { transform: `translate(${dx}px, ${dy}px) scale(${scale})`, opacity: 0 }],
      { duration: 900, easing: ease, fill: "forwards" }
    );
    intro.animate([{ background: getComputedStyle(intro).background }, { background: "transparent" }],
      { duration: 700, fill: "forwards" });
    // The title strip shows through the end of the glide, then stays a moment.
    setTimeout(() => {
      player.classList.remove("custom-intro-active");
      player.classList.add("custom-title-flash");
      setTimeout(() => player.classList.remove("custom-title-flash"), 2500);
    }, 600);
    glide.finished.then(() => intro.remove(), () => intro.remove());
  }, 1100 + INTRO_HOLD_MS);
}

// Media events don't bubble; listen while they pass the document.
document.addEventListener("playing", event => {
  let video = event.target;
  let player = video.closest?.("#movie_player");
  let id = new URLSearchParams(location.search).get("v");
  if (location.pathname != "/watch" || !player || !video.matches("video.html5-main-video") ||
      id == introDone || video.currentTime > 1.5 || player.classList.contains("ad-showing")) {
    return;
  }
  introDone = id;
  playIntro(player);
}, true);

// ---- Fullscreen: no "more videos" grid ----------------------------------------
// The button and grid are hidden (userContent.css); this stops the two other
// ways in, before YouTube's own handlers see them: the V key, and scrolling
// over the video in fullscreen.
const typing = target => target.closest?.("input, textarea, [contenteditable='true'], [contenteditable='']");
window.addEventListener("keydown", event => {
  if (location.pathname == "/watch" && event.key.toLowerCase() == "v" && !event.ctrlKey &&
      !event.altKey && !event.metaKey && !typing(event.target)) {
    event.stopImmediatePropagation();
  }
}, true);
window.addEventListener("wheel", event => {
  if (document.fullscreenElement && event.target.closest?.("#movie_player")) {
    event.stopImmediatePropagation();
  }
}, { capture: true, passive: true });

// ---- Watch page: the video takes the whole window ----------------------------
// Theatre mode gives the full-width player area that YouTube sizes the video
// in; userContent.css stretches it to the full window height and stacks the
// info and recommendations below. Switched on once per video if it's off
// (YouTube then remembers it). The theatre button itself is hidden.
let theatreTried = null;
function ensureTheatre() {
  let flexy = document.querySelector("ytd-watch-flexy");
  let id = new URLSearchParams(location.search).get("v");
  if (location.pathname != "/watch" || !flexy || flexy.hasAttribute("theater") || theatreTried == id) {
    return;
  }
  let button = document.querySelector(".ytp-size-button");
  if (button) {
    theatreTried = id;
    button.click();
  }
}
setInterval(ensureTheatre, 1000);

// ---- Cards: one design everywhere (Home, under the video, search) -----------
// Every video card gets the same line under its title: channel name on the
// left, "views (date)" on the right (styles in userContent.css, which hides
// YouTube's own lines on cards marked [custom-card]). Read from the card's
// text, not YouTube's markup, which differs between its card designs: views
// are the part with "views"/"watching", the date the part with "ago",
// "Streamed", "Premiered" or a full date, the channel the first other part.
// Verified channels (YouTube's check or music-note badge) are marked
// [custom-verified] for the check on the thumbnail.
const CARDS_ALL = "ytd-rich-item-renderer, ytd-video-renderer, #related yt-lockup-view-model, ytd-compact-video-renderer";
// Title: the old cards' #video-title, the new ones' title link (camel-case
// or hyphenated class), or a heading's link. Only links: the metadata box
// around it can carry classes like ytLockupMetadataViewModelTitleMaxLines3.
const CARD_TITLE = "#video-title, a[class*='LockupMetadataViewModelTitle'], " +
  "a[class*='lockup-metadata-view-model'][class*='title'], h3 a";
// Parts whose text isn't channel, views or date. Precise on purpose: a
// card's metadata box carries classes like ...HasMenuButton, so a loose
// "MenuButton" or "Badge" match would skip the whole box.
const CARD_SKIP = "ytd-thumbnail, yt-thumbnail-view-model, [class*='ContentImage'], #description-text, " +
  "[class*='metadata-snippet'], badge-shape, ytd-badge-supported-renderer, yt-badge-supported-renderer, " +
  ".custom-card-meta, #menu, [class*='ViewModelMenuButton'], [class*='menu-button']";
// Views: "1.2M views", "12K watching", or just a count ("334m", "91") as
// the recommendations show it next to a play icon.
const VIEWS = /\b(views?|watching)\b|^[\d.,]+\s*[kmb]?$/i;
const DATE = /\b(ago|streamed|premiered|scheduled)\b|\b[A-Z][a-z]{2} \d{1,2}, \d{4}\b/i;
const VERIFIED = "[aria-label*='Verified' i], [title*='Verified' i], [aria-label*='Official Artist' i], " +
  ".badge-style-type-verified, .badge-style-type-verified-artist";

function readCard(card, title) {
  let parts = [];
  let walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    let node = walker.currentNode;
    if (title.contains(node) || node.parentElement.closest(CARD_SKIP)) {
      continue;
    }
    for (let text of node.textContent.split(/[•·]/)) {
      // Leading symbols ("▷ 334m") aren't part of the value.
      text = text.replace(/\s+/g, " ").trim().replace(/^[^\p{L}\p{N}]+/u, "");
      if (text) {
        parts.push({ text, node });
      }
    }
  }
  let views = parts.find(p => VIEWS.test(p.text));
  let date = parts.find(p => p != views && DATE.test(p.text));
  let channel = parts.find(p => p != views && p != date);
  let verified = !!card.querySelector(VERIFIED) ||
    !!channel?.node.parentElement.closest("[class*='MetadataRow'], [class*='metadata-row'], ytd-channel-name, #channel-name")
      ?.querySelector("svg, img, yt-icon, [class*='Icon']");
  return { channel: channel?.text ?? "", views: views?.text ?? "", date: date?.text ?? "", verified };
}

// Keep only what's wanted in a card (the thumbnail, the title and the details
// line): everything that is neither one of those nor a box containing one is
// marked [custom-card-hide]. Works whatever YouTube's nesting is.
function hideAllBut(card, keep) {
  for (let hidden of card.querySelectorAll("[custom-card-hide]")) {
    hidden.removeAttribute("custom-card-hide");
  }
  let onPath = new Set();
  for (let kept of keep) {
    for (let e = kept.parentElement; e && e != card; e = e.parentElement) {
      onPath.add(e);
    }
  }
  (function walk(parent) {
    for (let child of parent.children) {
      if (keep.includes(child)) {
        continue;
      }
      if (onPath.has(child)) {
        walk(child);
      } else {
        child.setAttribute("custom-card-hide", "");
      }
    }
  })(card);
}

const CARD_THUMBNAIL = "ytd-thumbnail, yt-thumbnail-view-model, [class*='ContentImage'], [class*='content-image']";

function updateCard(card) {
  let title = card.querySelector(CARD_TITLE);
  if (!title || card.querySelector("ytd-ad-slot-renderer, [class*='FeedAd']")) {
    return;
  }
  let { channel, views, date, verified } = readCard(card, title);
  if (!channel && !views) {
    return;
  }
  let stats = views && date ? `${views} (${date})` : views || date;
  let line = card.querySelector(".custom-card-meta");
  if (!line) {
    line = el("div", "custom-card-meta");
    line.append(el("span", "custom-card-channel"), el("span", "custom-card-stats"));
  }
  // Under the title's whole row (search cards put the title in a row).
  let heading = title.closest("#title-wrapper") ?? title.closest("h3") ?? title;
  if (heading.nextElementSibling != line) {
    heading.after(line);
  }
  let [channelEl, statsEl] = line.children;
  if (channelEl.textContent != channel) {
    channelEl.textContent = channel;
  }
  if (statsEl.textContent != stats) {
    statsEl.textContent = stats;
  }
  card.setAttribute("custom-card", "");
  card.toggleAttribute("custom-verified", verified);
  // Redo the hiding only when the card shows something new (YouTube reuses
  // card elements for other videos).
  let key = title.textContent + "|" + channel + "|" + stats;
  if (card.dataset.customKey != key) {
    card.dataset.customKey = key;
    let thumbnail = card.querySelector(CARD_THUMBNAIL);
    hideAllBut(card, [thumbnail, title.closest("h3") ?? title, line].filter(Boolean));
  }
}

function updateCards() {
  let errors = 0;
  for (let card of document.querySelectorAll(CARDS_ALL)) {
    // A Home card can contain a lockup; handle each card once, at its outermost.
    if (card.parentElement.closest(CARDS_ALL)) {
      continue;
    }
    try {
      updateCard(card);
    } catch (e) {
      errors++; // one odd card mustn't stop the rest; the count is for the debug probe
    }
  }
  document.documentElement.dataset.customCardErrors = errors;
}
setInterval(updateCards, 1500);
document.addEventListener("yt-navigate-finish", () => setTimeout(updateCards, 500));

// ---- No Premium promotions ---------------------------------------------------
// Sections and banners selling Premium ("Your sport highlights from anywhere
// with Premium", ...) are marked [custom-hide] by their text, whatever
// YouTube calls their element; userContent.css also hides the known banner
// types by name.
const PROMO_PLACES = "ytd-rich-section-renderer, ytd-shelf-renderer, ytd-statement-banner-renderer, " +
  "ytd-banner-promo-renderer, ytd-item-section-renderer > #contents > :not(ytd-video-renderer, yt-lockup-view-model)";
function hidePromos() {
  for (let section of document.querySelectorAll(PROMO_PLACES)) {
    if (!section.hasAttribute("custom-hide") && /\bpremium\b/i.test(section.textContent)) {
      section.setAttribute("custom-hide", "");
    }
  }
}
setInterval(hidePromos, 1500);

// ---- No members-only videos in the feed -------------------------------------
// Feed cards (Home, Subscriptions, channel pages) with a "Members only" badge
// are marked [custom-members-only]. Only badges are read, so a video titled
// "members only" stays. Checked again every pass: YouTube reuses cards.
const MEMBERS_BADGE = "badge-shape, ytd-badge-supported-renderer, [class*='badge' i]";
function hideMembersOnly() {
  for (let card of document.querySelectorAll("ytd-rich-item-renderer")) {
    let membersOnly = !!card.querySelector("[class*='members-only' i]") ||
      [...card.querySelectorAll(MEMBERS_BADGE)].some(badge => /\bmembers\s+only\b/i.test(badge.textContent));
    if (card.hasAttribute("custom-members-only") != membersOnly) {
      card.toggleAttribute("custom-members-only", membersOnly);
    }
  }
}
setInterval(hideMembersOnly, 1500);
document.addEventListener("yt-navigate-finish", () => setTimeout(hideMembersOnly, 500));
