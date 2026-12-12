// Saves what debug.js reports (Alt+Shift+D) to Downloads/debug-<site>.json.
browser.runtime.onMessage.addListener(message => {
  if (message.type != "debug") {
    return;
  }
  let blob = new Blob([JSON.stringify(message.data, null, 1)], { type: "application/json" });
  browser.downloads.download({
    url: URL.createObjectURL(blob),
    filename: `debug-${message.site || "page"}.json`,
    saveAs: false,
    conflictAction: "overwrite",
  });
});
