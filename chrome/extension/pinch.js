// Marks the page [custom-pinched] while it's pinch-zoomed with the touchpad
// (not Ctrl+/-, which re-lays out the page instead of magnifying it), so
// userContent.css can hide the scrollbars that zooming in adds.
//
// Wrapped so its names stay its own: the extension's content scripts share
// one scope, and a name declared twice stops the later script from running.

(function () {
  function update() {
    let pinched = (window.visualViewport?.scale ?? 1) > 1.01;
    if (document.documentElement && document.documentElement.hasAttribute("custom-pinched") != pinched) {
      document.documentElement.toggleAttribute("custom-pinched", pinched);
    }
  }
  window.visualViewport?.addEventListener("resize", update);
  document.addEventListener("DOMContentLoaded", update);
  update();
})();
