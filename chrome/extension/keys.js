// j scrolls down and k scrolls up, on every page, except while typing (text
// fields, search boxes, editable areas). Taken before the page sees the key,
// so sites' own j/k shortcuts (YouTube's 10-second rewind and pause, ...)
// don't fire as well.
//
// Wrapped so its names stay its own: the extension's content scripts share
// one scope, and a name declared twice stops the later script from running.

(function () {
  const SCROLL_STEP = 80;
  const pending = new WeakMap(); // scroll box -> { top it's heading to, when }

  function typing(target) {
    let e = target instanceof Element ? target : document.activeElement;
    if (!e) {
      return false;
    }
    if (e.isContentEditable || e.closest("textarea, select, [contenteditable]:not([contenteditable='false'])")) {
      return true;
    }
    return e.matches("input") &&
      !/^(button|checkbox|color|file|hidden|image|radio|range|reset|submit)$/i.test(e.type);
  }

  // What arrow keys would scroll: the nearest scrollable box around the focused
  // element, or around the middle of the window, else the page itself.
  function scrollTarget() {
    let scrollable = e => {
      let overflow = getComputedStyle(e).overflowY;
      return /auto|scroll|overlay/.test(overflow) && e.scrollHeight > e.clientHeight + 1;
    };
    let start = document.activeElement != document.body && document.activeElement != document.documentElement
      ? document.activeElement
      : document.elementFromPoint(innerWidth / 2, innerHeight / 2);
    for (let e = start; e && e != document.body && e != document.documentElement; e = e.parentElement) {
      if (scrollable(e)) {
        return e;
      }
    }
    return document.scrollingElement ?? document.documentElement;
  }

  window.addEventListener("keydown", event => {
    if ((event.key != "j" && event.key != "k") || event.ctrlKey || event.altKey || event.metaKey ||
        typing(event.composedPath()[0] ?? event.target)) {
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    let box = scrollTarget();
    // Quick presses (or a held key) add up: each starts from where the last
    // one was heading, not from wherever the smooth scroll has got to.
    let last = pending.get(box);
    let from = last && performance.now() - last.at < 400 ? last.top : box.scrollTop;
    let top = Math.max(0, Math.min(box.scrollHeight - box.clientHeight,
      from + (event.key == "j" ? SCROLL_STEP : -SCROLL_STEP)));
    pending.set(box, { top, at: performance.now() });
    box.scrollTo({ top, behavior: "smooth" });
  }, true);
})();
