// Debug probe, on every site: Alt+Shift+D saves what paints where to
// Downloads/debug-<site>.json, for working out which of a site's elements
// cover, colour or hide things. Only element names, classes, styles and
// sizes are recorded, no text or links.
//
// For a grid of points it lists the elements under each point (top first),
// plus every element whose box covers the point and paints something
// (background, image, filter, canvas, video), including ones that ignore the
// mouse, which "under the point" misses.

const name = e => e.localName + (e.id ? "#" + e.id : "") + (e.classList.length ? "." + [...e.classList].join(".") : "");

function describe(e, cs, r) {
  let parents = [];
  for (let p = e.parentElement; p && parents.length < 4; p = p.parentElement) {
    parents.push(name(p));
  }
  return {
    el: name(e),
    parents: parents.join(" < "),
    bg: cs.backgroundColor,
    img: cs.backgroundImage.slice(0, 60),
    filter: cs.filter,
    backdrop: cs.backdropFilter,
    pos: cs.position,
    z: cs.zIndex,
    opacity: cs.opacity,
    pointer: cs.pointerEvents,
    rect: [r.left, r.top, r.width, r.height].map(Math.round),
  };
}

function paints(e, cs) {
  return cs.backgroundColor != "rgba(0, 0, 0, 0)" || cs.backgroundImage != "none" ||
    cs.filter != "none" || cs.backdropFilter != "none" || ["canvas", "video", "img"].includes(e.localName);
}

document.addEventListener("keydown", event => {
  if (!(event.altKey && event.shiftKey && event.code == "KeyD")) {
    return;
  }
  let painting = [];
  for (let e of document.querySelectorAll("*")) {
    let cs = getComputedStyle(e);
    if (cs.display == "none" || cs.visibility == "hidden" || cs.opacity == "0" || !paints(e, cs)) {
      continue;
    }
    painting.push({ e, cs, r: e.getBoundingClientRect() });
  }
  let points = [];
  for (let y of [0.05, 0.2, 0.35, 0.5, 0.65, 0.8, 0.95]) {
    for (let x of [0.03, 0.2, 0.4, 0.6, 0.8]) {
      let px = Math.round(innerWidth * x), py = Math.round(innerHeight * y);
      points.push({
        at: [px, py],
        under: document.elementsFromPoint(px, py).map(e => describe(e, getComputedStyle(e), e.getBoundingClientRect())),
        covering: painting
          .filter(({ r }) => r.left <= px && px < r.right && r.top <= py && py < r.bottom)
          .map(({ e, cs, r }) => describe(e, cs, r)),
      });
    }
  }
  browser.runtime.sendMessage({
    type: "debug",
    site: location.hostname,
    data: {
      url: location.origin + location.pathname,
      viewport: [innerWidth, innerHeight, Math.round(scrollY)],
      htmlAttributes: [...document.documentElement.attributes].map(a => a.name),
      points,
    },
  });
});
