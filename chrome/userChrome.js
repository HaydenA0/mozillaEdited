// Privileged per-window tweaks. Loaded into every browser window by mozilla.cfg
// (see autoconfig/). Runs with full chrome privileges: `window`/`document` are
// the browser window.

(function () {
  let keyset = document.getElementById("mainKeyset");

  // Ctrl+/ : focus the URL bar and select all of it (same command as Ctrl+L).
  // reserved="true" lets it win over web pages that bind Ctrl+/ themselves.
  let key = document.createXULElement("key");
  key.id = "custom-key-focusURLBar";
  key.setAttribute("key", "/");
  key.setAttribute("modifiers", "accel");
  key.setAttribute("command", "Browser:OpenLocation");
  key.setAttribute("reserved", "true");
  keyset.appendChild(key);

  // Ctrl+Left / Ctrl+Right : previous / next tab (wrapping around).
  // Ctrl+Shift+Left / Ctrl+Shift+Right : move the current tab left / right.
  // Not reserved: in text fields (pages and the URL bar) they still move the
  // cursor by words and select, since the field takes the key first.
  const tabKeys = [
    ["custom-key-prevTab", "VK_LEFT", "accel", () => gBrowser.tabContainer.advanceSelectedTab(-1, true)],
    ["custom-key-nextTab", "VK_RIGHT", "accel", () => gBrowser.tabContainer.advanceSelectedTab(1, true)],
    // Within its stack of the tab dots (below), then the whole stack along.
    ["custom-key-moveTabLeft", "VK_LEFT", "accel,shift", () => tabDots.moveCurrent(-1)],
    ["custom-key-moveTabRight", "VK_RIGHT", "accel,shift", () => tabDots.moveCurrent(1)],
  ];
  for (let [id, keycode, modifiers, run] of tabKeys) {
    let cmd = document.createXULElement("command");
    cmd.id = id.replace("-key-", "-cmd-");
    cmd.addEventListener("command", run);
    document.getElementById("mainCommandSet").appendChild(cmd);
    let key = document.createXULElement("key");
    key.id = id;
    key.setAttribute("keycode", keycode);
    key.setAttribute("modifiers", modifiers);
    key.setAttribute("command", cmd.id);
    keyset.appendChild(key);
  }

  // Ctrl+T : open an empty URL bar instead of a tab. Whatever is opened from
  // it goes to a new tab; leaving it (Escape, clicking away) opens nothing.
  let newTabPending = false;
  let cmd = document.createXULElement("command");
  cmd.id = "custom-cmd-newTabFromURLBar";
  cmd.addEventListener("command", () => {
    gURLBar.focus();
    gURLBar.value = "";
    newTabPending = true;
  });
  document.getElementById("mainCommandSet").appendChild(cmd);
  document.getElementById("key_newNavigatorTab").setAttribute("command", cmd.id);

  // The URL bar asks its controller where to open a result; turn "current"
  // into "tab" while a Ctrl+T is pending. Firefox already reuses the tab
  // instead when the current one is empty.
  let controller = gURLBar.controller;
  let whereToOpen = controller.whereToOpen.bind(controller);
  controller.whereToOpen = event => {
    let where = whereToOpen(event);
    if (newTabPending && where == "current" && !gBrowser.selectedTab.isEmpty) {
      where = "tab";
    }
    return where;
  };
  gURLBar.inputField.addEventListener("blur", () => {
    // Left without opening anything: put the current page's address back
    // instead of the text that was meant for the new tab.
    if (newTabPending) {
      gURLBar.handleRevert();
    }
    newTabPending = false;
  });
  document.getElementById("Browser:OpenLocation")
    .addEventListener("command", () => { newTabPending = false; });

  // ---- Tab switcher -------------------------------------------------------
  // Tap Ctrl+Tab / Ctrl+Shift+Tab: next / previous tab, as before.
  // Hold it: a switcher opens with every tab's icon in two columns at the
  // window edges and a preview of the selected tab in the middle. Then
  // Ctrl+Tab / Ctrl+Shift+Tab or the arrow keys move, the mouse selects by
  // hovering, Enter or a click switches, Escape or a click outside cancels,
  // Ctrl+W closes the selected tab and keeps the switcher open, Ctrl+Shift+T
  // reopens the last closed tab, which fades in as the selected tile. Tabs playing
  // sound (or muted) carry a speaker badge; M mutes/unmutes the selected tab.
  const HOLD_MS = 200; // shorter starts catching quick taps
  const HTML = "http://www.w3.org/1999/xhtml";
  const DEFAULT_ICON = "chrome://global/skin/icons/defaultFavicon.svg";
  // Previews: snapshots at the preview's own resolution (Firefox's thumbnail
  // helper renders at 2x, four times the pixels, which is what made stepping
  // slow), kept per tab and refreshed when older than PREVIEW_MAX_AGE_MS.
  // A tab is also snapshotted shortly after you switch to it, so most
  // previews are ready before the switcher even opens.
  const PREVIEW_MAX_AGE_MS = 20000;
  const PREVIEW_STEP_DELAY_MS = 100; // wait for stepping to pause before capturing
  const PREVIEW_WARM_DELAY_MS = 1000;
  const el = (tag, cls) => {
    let e = document.createElementNS(HTML, tag);
    e.className = cls;
    return e;
  };
  const iconImg = src => {
    let img = el("img", "");
    img.src = src;
    img.onerror = () => { img.src = DEFAULT_ICON; };
    return img;
  };

  // ---- Tab identity: title and icon, even while a tab (re)loads ------------
  // While loading, Firefox shows a tab's address as its title and no icon.
  // History already saved every visited page's last title and favicon, so
  // fall back to those (the icon through the page-icon: protocol), and to the
  // bare site name for pages history doesn't know.
  const { PlacesUtils } = ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs");
  const isWeb = url => /^(https?|file):/.test(url);
  const looksLikeAddress = label => !!label && !label.includes(" ") && /[./]/.test(label);
  // Addresses the tab is (or will be) showing, best first. A tab that hasn't
  // loaded yet (after a restart, or a new tab mid-load) is still on
  // about:blank and its label is the address it's heading to.
  function tabURLs(tab) {
    let url = tab.linkedBrowser?.currentURI?.spec;
    if (isWeb(url)) {
      return [url];
    }
    try {
      url = SessionStore.getLazyTabValue(tab, "url");
      if (isWeb(url)) {
        return [url];
      }
    } catch (e) {}
    let label = tab.label;
    if (isWeb(label)) {
      return [label];
    }
    // A label starting with another scheme (data:, about:, ...) isn't a web
    // address without its scheme; "host:port" still is.
    let otherScheme = /^[a-z][a-z0-9+.-]*:(?!\d)/i.test(label);
    return looksLikeAddress(label) && !otherScheme ? ["https://" + label, "http://" + label] : [];
  }
  function labelIsAddress(label, url) {
    let bare = s => s.replace(/^[a-z]+:\/\//i, "").replace(/^www\./, "");
    return !label || label == url || (looksLikeAddress(label) && bare(url).startsWith(bare(label)));
  }
  // Best guess right now. `lookup` means history may know a better title,
  // `iconLookup` a better icon.
  function tabIdentity(tab) {
    let urls = tabURLs(tab);
    let url = urls[0] || "";
    let image = tab.getAttribute("image");
    let title = tab.label;
    let lookup = !!url && labelIsAddress(title, url);
    if (lookup) {
      try {
        title = new URL(url).hostname.replace(/^www\./, "") || title;
      } catch (e) {}
    }
    return { urls, icon: image || DEFAULT_ICON, title, lookup, iconLookup: !image && !!url };
  }
  // What history saved for the tab's address: { title, icon }, either null.
  async function historyIdentity(id) {
    let found = { title: null, icon: null };
    if (!id.lookup && !id.iconLookup) {
      return found;
    }
    for (let url of id.urls) {
      if (id.lookup && !found.title) {
        found.title = (await PlacesUtils.history.fetch(url).catch(() => null))?.title || null;
      }
      if (id.iconLookup && !found.icon) {
        let favicon = await PlacesUtils.favicons.getFaviconForPage(Services.io.newURI(url)).catch(() => null);
        found.icon = favicon ? "page-icon:" + url : null;
      }
    }
    return found;
  }

  // ---- Site safety helpers -------------------------------------------------
  const ICON_SECURE = "chrome://global/skin/icons/security.svg";
  const ICON_INSECURE = "chrome://global/skin/icons/security-broken.svg";
  const isLocalHost = host =>
    host == "localhost" || host.endsWith(".localhost") || /^127\./.test(host) || host == "[::1]";
  // { host, secure, insecure } for a web page, null otherwise. Local addresses
  // are neither: there's nothing on the network to intercept.
  function siteInfo(tab) {
    let url;
    try {
      url = new URL(tabURLs(tab)[0]);
    } catch (e) {
      return null;
    }
    if (url.protocol != "https:" && url.protocol != "http:") {
      return null;
    }
    let host = url.hostname.replace(/^www\./, "");
    let local = isLocalHost(url.hostname);
    let broken = (tab.linkedBrowser?.securityUI?.state ?? 0) & Ci.nsIWebProgressListener.STATE_IS_BROKEN;
    let secure = url.protocol == "https:" && !broken;
    return { host, secure: secure && !local, insecure: !secure && !local };
  }

  // Shared entrance/exit for the small glass popups: fade + slight scale,
  // `from` nudges where it comes from (e.g. "translateX(-24px)").
  const POP_MS = 400;
  const POP_EASE = "cubic-bezier(0.4, 0, 0.2, 1)";
  function popIn(elem, from = "scale(0.85)") {
    elem.getAnimations().forEach(a => a.cancel());
    elem.showPopover();
    elem.animate([{ opacity: 0, transform: from }, { opacity: 1, transform: "none" }],
      { duration: POP_MS, easing: POP_EASE });
  }
  function popOut(elem, to = "scale(0.85)") {
    let anim = elem.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: to }],
      { duration: POP_MS, easing: POP_EASE, fill: "forwards" });
    anim.finished.then(() => {
      elem.hidePopover();
      elem.getAnimations().forEach(a => a.cancel());
    }, () => {});
    return anim;
  }

  // Speaker badge for a tab: playing, muted, or autoplay-blocked; else null.
  const SOUND_ICONS = {
    muted: "chrome://browser/skin/tabbrowser/tab-audio-muted-small.svg",
    "activemedia-blocked": "chrome://browser/skin/tabbrowser/tab-audio-blocked-small.svg",
    soundplaying: "chrome://browser/skin/tabbrowser/tab-audio-playing-small.svg",
  };
  function soundIcon(tab) {
    for (let [attr, icon] of Object.entries(SOUND_ICONS)) {
      if (tab.hasAttribute(attr)) {
        return icon;
      }
    }
    return null;
  }

  // We handle Ctrl+Tab ourselves; stop the tab box from doing it too.
  gBrowser.tabbox.handleCtrlTab = false;

  let switcher = {
    state: "idle", // "idle" | "pending" (Tab down, tap or hold?) | "open"
    dir: 1,
    timer: null,
    tabs: [],
    tiles: [],
    index: 0,
    previews: new WeakMap(), // tab -> { canvas, time }
    captureTimer: null,

    root: el("div", "custom-tab-switcher"),
    left: el("div", "custom-tab-switcher-column"),
    right: el("div", "custom-tab-switcher-column"),
    center: el("div", "custom-tab-switcher-center"),
    preview: el("div", "custom-tab-switcher-preview"),
    title: el("div", "custom-tab-switcher-title"),

    init() {
      this.root.popover = "manual";
      this.root.tabIndex = -1;
      this.center.append(this.preview, this.title);
      this.root.append(this.left, this.center, this.right);
      this.root.addEventListener("click", e => {
        if (e.target == this.root) {
          this.close();
        }
      });
      document.body.appendChild(this.root);
    },

    tap() {
      this.state = "idle";
      gBrowser.tabContainer.advanceSelectedTab(this.dir, true);
    },

    buildTiles() {
      this.tabs = gBrowser.visibleTabs.filter(t => !t.closing);
      let half = Math.ceil(this.tabs.length / 2);
      this.tiles = this.tabs.map((tab, i) => {
        let tile = el("div", "custom-tab-switcher-tile");
        let id = tabIdentity(tab);
        let img = iconImg(id.icon);
        tile.appendChild(img);
        this.updateSound(tile, tab);
        tile.title = id.title;
        historyIdentity(id).then(found => {
          if (found.icon) {
            img.src = found.icon;
          }
          if (found.title) {
            tile.title = found.title;
          }
        });
        tile.addEventListener("mouseenter", () => this.select(i));
        tile.addEventListener("click", () => this.commit(i));
        return tile;
      });
      this.left.replaceChildren(...this.tiles.slice(0, half));
      this.right.replaceChildren(...this.tiles.slice(half));
    },

    open() {
      this.buildTiles();
      let n = this.tabs.length;

      let { w, h } = this.previewSize();
      this.preview.style.width = w + "px";
      this.preview.style.height = h + "px";

      this.state = "open";
      this.root.showPopover();
      this.root.focus();
      let current = this.tabs.indexOf(gBrowser.selectedTab);
      this.select((current + this.dir + n) % n);
    },

    // Show, swap or drop a tile's speaker badge (and the title's, if selected).
    updateSound(tile, tab) {
      let src = soundIcon(tab);
      let badge = tile.querySelector(".custom-tab-switcher-sound");
      if (!src) {
        badge?.remove();
      } else if (badge) {
        badge.src = src;
      } else {
        badge = iconImg(src);
        badge.className = "custom-tab-switcher-sound";
        // Clicking the badge mutes/unmutes that tab instead of switching to it.
        badge.addEventListener("click", e => {
          e.stopPropagation();
          tab.toggleMuteAudio();
        });
        tile.appendChild(badge);
      }
      if (this.state == "open" && this.tabs[this.index] == tab) {
        this.title.classList.toggle("has-sound", !!src);
        this.title.style.setProperty("--sound-icon", src ? `url("${src}")` : "none");
      }
    },

    toggleMute() {
      this.tabs[this.index]?.toggleMuteAudio();
    },

    step(delta) {
      let n = this.tabs.length;
      this.select((this.index + delta + n) % n);
    },

    // Left/Right: jump to the same row in the other column.
    otherColumn() {
      let half = Math.ceil(this.tabs.length / 2);
      let i = this.index < half ? this.index + half : this.index - half;
      this.select(Math.min(i, this.tabs.length - 1));
    },

    select(i) {
      this.tiles[this.index]?.classList.remove("selected");
      this.index = i;
      let tile = this.tiles[i];
      tile.classList.add("selected");
      tile.scrollIntoView({ block: "nearest" });
      let tab = this.tabs[i];
      let id = tabIdentity(tab);
      this.title.textContent = id.title;
      this.updateSound(tile, tab);
      historyIdentity(id).then(found => {
        if (found.title && this.state == "open" && this.tabs[this.index] == tab) {
          this.title.textContent = found.title;
        }
      });
      this.showPreview(tab);
    },

    // Preview box size: like the content area, as large as fits.
    previewSize() {
      let browser = gBrowser.selectedBrowser;
      let aspect = browser.clientWidth / Math.max(browser.clientHeight, 1);
      let w = Math.min(innerWidth - 2 * 120, 1000);
      let h = w / aspect;
      if (h > innerHeight * 0.7) {
        h = innerHeight * 0.7;
        w = h * aspect;
      }
      return { w: Math.round(w), h: Math.round(h) };
    },

    // Snapshot what the tab shows, at the preview's resolution; cached.
    async capture(tab) {
      let windowGlobal = tab.linkedBrowser?.browsingContext?.currentWindowGlobal;
      let viewport = gBrowser.selectedBrowser.clientWidth;
      if (!windowGlobal || !viewport || tab.hasAttribute("pending")) {
        return null;
      }
      try {
        let scale = (this.previewSize().w * devicePixelRatio) / viewport;
        let bitmap = await windowGlobal.drawSnapshot(null, scale, "white");
        let canvas = el("canvas", "");
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        canvas.getContext("2d").drawImage(bitmap, 0, 0);
        bitmap.close();
        this.previews.set(tab, { canvas, time: Date.now() });
        return canvas;
      } catch (e) {
        return null; // tab closed or navigated mid-capture
      }
    },

    showPreview(tab) {
      let cached = this.previews.get(tab);
      // Cached snapshot right away; otherwise the tile's icon, big.
      this.preview.replaceChildren(cached?.canvas ?? iconImg(this.tiles[this.index].firstChild.src));
      clearTimeout(this.captureTimer);
      if (cached && Date.now() - cached.time < PREVIEW_MAX_AGE_MS) {
        return;
      }
      // Wait for stepping to pause, so fast Ctrl+Tab presses don't queue a
      // capture per tab.
      this.captureTimer = setTimeout(async () => {
        let canvas = await this.capture(tab);
        if (canvas && this.state == "open" && this.tabs[this.index] == tab) {
          this.preview.replaceChildren(canvas);
        }
      }, PREVIEW_STEP_DELAY_MS);
    },

    closeSelected() {
      gBrowser.removeTab(this.tabs[this.index], { animate: false });
    },

    // Reopen the last closed tab; refresh() selects it and fades its tile in.
    reopenClosed() {
      this.reopening = true;
      document.getElementById("History:UndoCloseTab").doCommand();
    },

    // Tabs opened or closed while open: rebuild, keeping the selection's place.
    refresh() {
      if (this.state != "open") {
        return;
      }
      this.buildTiles();
      if (!this.tabs.length) {
        this.close();
        return;
      }
      let reopened = this.tabs.indexOf(this.reopened);
      this.reopened = null;
      if (reopened != -1) {
        this.select(reopened);
        this.tiles[reopened].animate(
          [{ opacity: 0, transform: "scale(0.5)" }, { opacity: 1, transform: "none" }],
          { duration: 350, easing: POP_EASE }
        );
      } else {
        this.select(Math.min(this.index, this.tabs.length - 1));
      }
      this.root.focus();
    },

    commit(i = this.index) {
      let tab = this.tabs[i];
      this.close();
      gBrowser.selectedTab = tab;
    },

    close() {
      if (this.state != "open") {
        return;
      }
      this.state = "idle";
      this.root.hidePopover();
      gBrowser.selectedBrowser.focus();
    },
  };
  switcher.init();
  gBrowser.tabContainer.addEventListener("TabSelect", e => {
    let tab = e.target;
    setTimeout(() => {
      if (tab.selected && !tab.hasAttribute("busy") && switcher.state != "open") {
        switcher.capture(tab);
      }
    }, PREVIEW_WARM_DELAY_MS);
  });

  window.addEventListener("keydown", e => {
    if (e.key == "Tab" && e.ctrlKey && !e.altKey && !e.metaKey) {
      e.preventDefault();
      e.stopImmediatePropagation();
      let dir = e.shiftKey ? -1 : 1;
      if (e.repeat) {
        return; // holding Tab: the timer decides
      }
      if (switcher.state == "open") {
        switcher.step(dir);
      } else if (switcher.state == "idle") {
        switcher.state = "pending";
        switcher.dir = dir;
        switcher.timer = setTimeout(() => switcher.open(), HOLD_MS);
      }
      return;
    }
    if (switcher.state != "open") {
      return;
    }
    switch (e.key) {
      case "Escape": switcher.close(); break;
      case "w":
      case "W":
        if (!e.ctrlKey) {
          return;
        }
        switcher.closeSelected();
        break;
      case "t":
      case "T":
        if (!e.ctrlKey || !e.shiftKey) {
          return;
        }
        switcher.reopenClosed();
        break;
      case "m":
      case "M":
        if (e.ctrlKey || e.altKey) {
          return;
        }
        switcher.toggleMute();
        break;
      case "Enter": switcher.commit(); break;
      case "ArrowUp": switcher.step(-1); break;
      case "ArrowDown": switcher.step(1); break;
      case "ArrowLeft":
      case "ArrowRight": switcher.otherColumn(); break;
      default: return;
    }
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true);

  // Tab or Ctrl released before HOLD_MS: it was a tap.
  window.addEventListener("keyup", e => {
    if (switcher.state == "pending" && (e.key == "Tab" || e.key == "Control")) {
      clearTimeout(switcher.timer);
      switcher.tap();
    }
  }, true);

  // Only when the window itself loses focus (e.g. switching apps); focus
  // moving into a page, as when the current tab closes, doesn't count.
  window.addEventListener("blur", () => setTimeout(() => {
    if (!document.hasFocus()) {
      switcher.close();
    }
  }));
  // Sound starting, stopping or muting while the switcher is open.
  gBrowser.tabContainer.addEventListener("TabAttrModified", e => {
    let i = switcher.tabs.indexOf(e.target);
    if (switcher.state == "open" && i != -1 &&
        e.detail.changed.some(a => a in SOUND_ICONS)) {
      switcher.updateSound(switcher.tiles[i], e.target);
    }
  });
  // Remember the tab Ctrl+Shift+T brought back, for refresh() to pick it.
  gBrowser.tabContainer.addEventListener("TabOpen", e => {
    if (switcher.reopening) {
      switcher.reopening = false;
      switcher.reopened = e.target;
    }
  });
  // The closing tab is still listed while TabClose runs, so refresh after it.
  for (let type of ["TabClose", "TabOpen"]) {
    gBrowser.tabContainer.addEventListener(type, () => setTimeout(() => switcher.refresh()));
  }

  // Timing and size shared by the small glass popups below.
  const CHIP_SIZE = 48;
  const CHIP_FADE_MS = 400;
  const CHIP_FADE_EASE = "cubic-bezier(0.4, 0, 0.2, 1)"; // gentle at both ends
  const CHIP_COLLAPSE_MS = 300; // matches the width transitions in the CSS
  const CHIP_EASE = "cubic-bezier(0.2, 0, 0, 1)";

  // ---- Loading indicator --------------------------------------------------
  // While the current tab loads, a glass circle with a spinning arc sits in
  // the top-right corner. Loads shorter than SPINNER_DELAY_MS don't show it.
  const SPINNER_DELAY_MS = 150;
  let spinner = {
    root: el("div", "custom-load-spinner"),
    timer: null,
    fade: null,

    init() {
      this.root.popover = "manual";
      document.body.appendChild(this.root);
      gBrowser.tabContainer.addEventListener("TabSelect", () => this.update());
      gBrowser.tabContainer.addEventListener("TabAttrModified", e => {
        if (e.target.selected && e.detail.changed.includes("busy")) {
          this.update();
        }
      });
    },

    update() {
      clearTimeout(this.timer);
      let busy = gBrowser.selectedTab.hasAttribute("busy");
      let shown = this.root.matches(":popover-open") && !this.fade;
      if (busy && !shown) {
        this.timer = setTimeout(() => this.show(), SPINNER_DELAY_MS);
      } else if (!busy && this.root.matches(":popover-open")) {
        this.hide();
      }
    },

    show() {
      this.fade?.cancel();
      this.fade = null;
      this.root.showPopover();
      this.root.animate(
        [{ opacity: 0, transform: "scale(0.85)" }, { opacity: 1, transform: "scale(1)" }],
        { duration: CHIP_FADE_MS, easing: CHIP_FADE_EASE }
      );
    },

    hide() {
      if (this.fade) {
        return;
      }
      this.fade = this.root.animate(
        [{ opacity: 1, transform: "scale(1)" }, { opacity: 0, transform: "scale(0.85)" }],
        { duration: CHIP_FADE_MS, easing: CHIP_FADE_EASE, fill: "forwards" }
      );
      this.fade.finished.then(() => {
        this.fade = null;
        this.root.hidePopover();
        this.root.getAnimations().forEach(a => a.cancel());
      }, () => {});
    },
  };
  spinner.init();

  // ---- Site notice ---------------------------------------------------------
  // When you land on a page that isn't secure, or on a domain you've never
  // visited before, a glass notice shows at the top centre for a few seconds.
  // Once per domain per window, so it doesn't nag.
  const NOTICE_MS = 3500;
  const { PrivateBrowsingUtils } = ChromeUtils.importESModule("resource://gre/modules/PrivateBrowsingUtils.sys.mjs");
  let notice = {
    root: el("div", "custom-site-notice"),
    told: new Set(),
    timer: null,

    init() {
      this.root.popover = "manual";
      document.body.appendChild(this.root);
      gBrowser.addProgressListener({
        onLocationChange: (webProgress, request, location, flags) => {
          if (webProgress.isTopLevel && !(flags & Ci.nsIWebProgressListener.LOCATION_CHANGE_SAME_DOCUMENT)) {
            // Let the security state for the new page settle first.
            let tab = gBrowser.selectedTab;
            setTimeout(() => tab == gBrowser.selectedTab && this.check(tab), 500);
          }
        },
        QueryInterface: ChromeUtils.generateQI(["nsIWebProgressListener", "nsISupportsWeakReference"]),
      });
    },

    async check(tab) {
      let site = siteInfo(tab);
      if (!site || isLocalHost(site.host) || this.told.has(site.host)) {
        return;
      }
      let firstVisit = !(await this.visitedBefore(site.host));
      if ((!site.insecure && !firstVisit) || this.told.has(site.host) || tab != gBrowser.selectedTab) {
        return;
      }
      this.told.add(site.host);
      let parts = [site.insecure && "Not secure", firstVisit && "First visit", site.host].filter(Boolean);
      let label = el("span", "");
      label.textContent = parts.join(" · ");
      this.root.replaceChildren(iconImg(site.insecure ? ICON_INSECURE : site.secure ? ICON_SECURE : DEFAULT_ICON), label);
      this.root.classList.toggle("insecure", site.insecure);
      clearTimeout(this.timer);
      popIn(this.root, "translateY(-12px) scale(0.95)");
      this.timer = setTimeout(() => popOut(this.root, "translateY(-12px) scale(0.95)"), NOTICE_MS);
    },

    // Whether history has a visit to this domain from before this page load.
    // Private windows and disabled history have nothing to compare against.
    async visitedBefore(host) {
      if (PrivateBrowsingUtils.isWindowPrivate(window) || !Services.prefs.getBoolPref("places.history.enabled", true)) {
        return true;
      }
      try {
        let db = await PlacesUtils.promiseDBConnection();
        let rows = await db.executeCached(
          `SELECT 1 FROM moz_historyvisits v
             JOIN moz_places h ON h.id = v.place_id
             JOIN moz_origins o ON o.id = h.origin_id
           WHERE o.host IN (:host, :www) AND v.visit_date < :before
           LIMIT 1`,
          { host, www: "www." + host, before: (Date.now() - 10000) * 1000 }
        );
        return rows.length > 0;
      } catch (e) {
        return true; // don't cry wolf if the lookup fails
      }
    },
  };
  notice.init();

  // ---- Downloads chip --------------------------------------------------------
  // While something downloads, a glass chip at the top right shows a progress
  // ring (all downloads combined). When they finish it turns into a check
  // mark, widens to show the file name, then fades out. A failed download
  // shows a warning instead. It sits left of the loading spinner when both
  // are up (see userChrome.css).
  const SVG = "http://www.w3.org/2000/svg";
  const RING_R = 19;
  const RING_LEN = 2 * Math.PI * RING_R;
  const DONE_MS = 2500;
  const { Downloads } = ChromeUtils.importESModule("resource://gre/modules/Downloads.sys.mjs");
  let downloads = {
    root: el("div", "custom-download-chip"),
    box: el("div", "custom-download-chip-icon"),
    text: el("div", "custom-download-chip-text"),
    ring: null,
    arc: null,
    icon: null,
    active: new Set(),
    timer: null,

    init() {
      this.root.popover = "manual";
      let svg = document.createElementNS(SVG, "svg");
      svg.setAttribute("viewBox", "0 0 48 48");
      for (let cls of ["track", "arc"]) {
        let c = document.createElementNS(SVG, "circle");
        c.setAttribute("cx", 24);
        c.setAttribute("cy", 24);
        c.setAttribute("r", RING_R);
        c.setAttribute("class", cls);
        svg.appendChild(c);
      }
      this.ring = svg;
      this.arc = svg.lastChild;
      this.arc.style.strokeDasharray = RING_LEN;
      this.box.append(svg);
      this.root.append(this.box, this.text);
      document.body.appendChild(this.root);
      Downloads.getList(Downloads.ALL).then(list => list.addView(this));
    },

    // Download list view callbacks.
    onDownloadAdded(d) {
      if (!d.stopped) {
        this.active.add(d);
        this.update();
      }
    },
    onDownloadChanged(d) {
      if (!d.stopped) {
        this.active.add(d);
        this.update();
      } else if (this.active.delete(d)) {
        if (d.succeeded) {
          this.finish(d.target.path.split(/[\\/]/).pop(), "chrome://global/skin/icons/check.svg", false);
        } else if (d.error) {
          this.finish("Download failed", "chrome://global/skin/icons/warning.svg", true);
        } else {
          this.update(); // cancelled
        }
      }
    },
    onDownloadRemoved(d) {
      if (this.active.delete(d)) {
        this.update();
      }
    },

    setIcon(src) {
      if (this.icon?.getAttribute("src") == src) {
        return;
      }
      let old = this.icon;
      this.icon = iconImg(src);
      this.box.appendChild(this.icon);
      if (old) {
        let timing = { duration: 250, easing: CHIP_EASE, fill: "forwards" };
        old.animate([{ transform: "scale(1)", opacity: 1 }, { transform: "scale(0.4)", opacity: 0 }], timing)
          .finished.then(() => old.remove(), () => {});
        this.icon.animate([{ transform: "scale(1.6)", opacity: 0 }, { transform: "scale(1)", opacity: 1 }], timing);
      }
    },

    update() {
      if (!this.active.size) {
        if (this.root.matches(":popover-open") && !this.timer) {
          popOut(this.root);
        }
        return;
      }
      clearTimeout(this.timer);
      this.timer = null;
      let total = 0, done = 0, known = true;
      for (let d of this.active) {
        known &&= d.hasProgress && d.totalBytes > 0;
        total += d.totalBytes;
        done += d.currentBytes;
      }
      this.root.classList.toggle("indeterminate", !known);
      this.root.classList.remove("done", "failed");
      this.arc.style.strokeDashoffset = known ? RING_LEN * (1 - done / total) : RING_LEN * 0.75;
      this.setIcon("chrome://browser/skin/downloads/downloads.svg");
      this.text.classList.remove("shown");
      this.root.style.width = "";
      if (!this.root.matches(":popover-open")) {
        popIn(this.root);
      }
    },

    finish(label, icon, failed) {
      if (this.active.size) {
        this.update(); // others still running
        return;
      }
      if (!this.root.matches(":popover-open")) {
        popIn(this.root);
      }
      this.root.classList.remove("indeterminate");
      this.root.classList.add(failed ? "failed" : "done");
      this.arc.style.strokeDashoffset = failed ? RING_LEN : 0;
      this.setIcon(icon);
      this.text.textContent = label;
      this.root.style.width = CHIP_SIZE + this.text.offsetWidth + "px";
      this.text.classList.add("shown");
      clearTimeout(this.timer);
      this.timer = setTimeout(() => {
        this.text.classList.remove("shown");
        this.root.style.width = "";
        this.timer = setTimeout(() => {
          this.timer = null;
          popOut(this.root);
        }, CHIP_COLLAPSE_MS);
      }, DONE_MS);
    },
  };
  downloads.init();

  // ---- Back/forward arrows ---------------------------------------------------
  // Going back slides a glass arrow in from the left edge, going forward from
  // the right, like a swipe. Wraps Firefox's back/forward so keyboard, menu
  // and mouse side buttons all show it.
  let navArrow = {
    root: el("div", "custom-nav-arrow"),

    init() {
      this.root.popover = "manual";
      document.body.appendChild(this.root);
      for (let dir of ["back", "forward"]) {
        let original = BrowserCommands[dir].bind(BrowserCommands);
        BrowserCommands[dir] = (...args) => {
          let can = dir == "back" ? gBrowser.canGoBack : gBrowser.canGoForward;
          let result = original(...args);
          if (can) {
            this.show(dir);
          }
          return result;
        };
      }
    },

    show(dir) {
      let back = dir == "back";
      this.root.replaceChildren(iconImg(back ? "chrome://browser/skin/back.svg" : "chrome://browser/skin/forward.svg"));
      this.root.classList.toggle("forward", !back);
      let off = back ? "-24px" : "24px";
      this.root.getAnimations().forEach(a => a.cancel());
      this.root.showPopover();
      this.root.animate([
        { opacity: 0, transform: `translateX(${off})` },
        { opacity: 1, transform: "none", offset: 0.3 },
        { opacity: 1, transform: "none", offset: 0.65 },
        { opacity: 0, transform: `translateX(${off})` },
      ], { duration: 900, easing: POP_EASE }).finished.then(() => this.root.hidePopover(), () => {});
    },
  };
  navArrow.init();

  // ---- Prompts that point at the hidden URL bar -----------------------------
  // Permission and password prompts, the Ctrl+D bookmark panel and the site
  // info panels anchor to icons inside the URL bar. While the bar is hidden,
  // open them under the top-right corner instead (below the spinner). When
  // the bar is showing, they anchor to it as usual.
  let promptAnchor = el("div", "custom-prompt-anchor");
  document.body.appendChild(promptAnchor);
  let openPopup = XULPopupElement.prototype.openPopup;
  XULPopupElement.prototype.openPopup = function (anchor, options, ...rest) {
    let navBar = document.getElementById("nav-bar");
    if (anchor?.closest?.("#nav-bar") && !navBar.matches(":focus-within")) {
      anchor = promptAnchor;
      options = typeof options == "object" && options
        ? { ...options, position: "bottomright topright" }
        : "bottomright topright";
    }
    return openPopup.call(this, anchor, options, ...rest);
  };

  // ---- Zoom level ----------------------------------------------------------
  // Zooming (Ctrl +/-/0) shows the new level in a small glass pill in the
  // middle of the window for a moment.
  let zoomChip = {
    root: el("div", "custom-zoom-chip"),
    timer: null,

    init() {
      this.root.popover = "manual";
      document.body.appendChild(this.root);
      window.addEventListener("FullZoomChange", e => {
        if (e.target == gBrowser.selectedBrowser) {
          this.show();
        }
      }, true);
    },

    show() {
      this.root.textContent = Math.round(ZoomManager.getZoomForBrowser(gBrowser.selectedBrowser) * 100) + "%";
      clearTimeout(this.timer);
      if (!this.root.matches(":popover-open")) {
        popIn(this.root, "scale(0.9)");
      }
      this.timer = setTimeout(() => popOut(this.root, "scale(0.9)"), 900);
    },
  };
  zoomChip.init();

  // ---- Shift+click opens a background tab -----------------------------------
  // Firefox opens Shift+clicked links in a new window. Its single "where does
  // this click open" function is shared by all windows, so wrap it once:
  // a plain Shift+click becomes a background tab (browser.tabs.loadInBackground
  // in user.js). Ctrl/middle-click and their Shift variants are unchanged.
  const { BrowserUtils } = ChromeUtils.importESModule("resource://gre/modules/BrowserUtils.sys.mjs");
  if (!BrowserUtils.customShiftClickHooked) {
    BrowserUtils.customShiftClickHooked = true;
    let whereToOpenLink = BrowserUtils.whereToOpenLink.bind(BrowserUtils);
    BrowserUtils.whereToOpenLink = (e, ignoreButton, ignoreAlt) => {
      let where = whereToOpenLink(e, ignoreButton, ignoreAlt);
      let root = e && BrowserUtils.getRootEvent(e);
      if (where == "window" && root?.shiftKey && (ignoreButton || root.button != 1)) {
        return "tab";
      }
      return where;
    };
  }

  // ---- Page scripts (the extension in chrome/extension) ----------------------
  // Firefox won't run profile scripts inside web pages, but this privileged
  // script can load a small extension from the profile folder as a temporary
  // add-on: unsigned, reloaded fresh on every start, gone at shutdown. Its
  // content scripts hold the per-site behaviour (styles stay in userContent.css).
  const PAGE_SCRIPTS_ID = "page-scripts@firefoxcustomization";
  (async () => {
    let dir = Services.dirsvc.get("UChrm", Ci.nsIFile);
    dir.append("extension");
    if (!dir.exists()) {
      return;
    }
    const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
    let existing = await AddonManager.getAddonByID(PAGE_SCRIPTS_ID);
    if (!existing?.temporarilyInstalled) { // another window may have loaded it
      await AddonManager.installTemporaryAddon(dir);
    }
  })().catch(e => console.error("page scripts:", e));

  // ---- Background tabs: an "Opened in background" chip ----------------------
  // When a tab opens behind the current one (Shift+, Ctrl+ or middle-click on
  // a link), a small glass chip at the bottom centre shows the open-in-new
  // icon, widens to "Opened in background", then shrinks back and fades. More
  // within its lifetime are counted ("3 opened in background"). Tabs restored
  // by session restore (not loaded yet) and the first seconds after the
  // window opens are ignored.
  const BG_CHIP_MS = 2000;
  const windowOpenedAt = Date.now();
  let bgChip = {
    root: el("div", "custom-bg-chip"),
    text: el("span", "custom-bg-chip-text"),
    count: 0,
    timers: [],
    hiding: null,

    init() {
      this.root.popover = "manual";
      this.root.append(iconImg("chrome://global/skin/icons/open-in-new.svg"), this.text);
      document.body.appendChild(this.root);
      gBrowser.tabContainer.addEventListener("TabOpen", e => {
        let tab = e.target;
        // Whether it ends up in the background is only settled after TabOpen.
        setTimeout(() => {
          if (!tab.selected && !tab.closing && !tab.hasAttribute("pending") &&
              Date.now() - windowOpenedAt > 5000 && switcher.state != "open") {
            this.show();
          }
        });
      });
    },

    later(ms, fn) {
      this.timers.push(setTimeout(fn, ms));
    },

    show() {
      this.timers.forEach(clearTimeout);
      this.timers = [];
      let fresh = !this.root.matches(":popover-open") || this.hiding;
      if (this.hiding) {
        this.hiding.cancel();
        this.hiding = null;
      }
      this.count = fresh ? 1 : this.count + 1;
      this.text.textContent = this.count > 1 ? `${this.count} opened in background` : "Opened in background";
      if (fresh) {
        this.root.classList.remove("expanded");
        popIn(this.root, "translateY(10px) scale(0.9)");
      }
      this.later(fresh ? 150 : 0, () => this.root.classList.add("expanded"));
      this.later(150 + BG_CHIP_MS, () => this.root.classList.remove("expanded"));
      this.later(150 + BG_CHIP_MS + 300, () => {
        let done = () => { this.hiding = null; };
        this.hiding = popOut(this.root, "translateY(10px) scale(0.9)");
        this.hiding.finished.then(done, done);
      });
    },
  };
  bgChip.init();

  // ---- Tab dots: every tab as a dot, bottom left -----------------------------
  // A glass bar in the bottom-left corner with one round dot per tab holding
  // its icon, in tab order. The current tab's dot is ringed. On a tab
  // switch it unfolds for a moment to show the title, and under it the site
  // with a lock (or a warning if it's not secure), pushing the dots after it
  // along, then folds back; hovering a dot unfolds it the same way. Tabs with the same icon (the same site, mostly)
  // share one dot, drawn as a stack.
  // Hidden until wanted: it shows on every tab switch for a moment, while
  // the mouse is at the bottom-left edge of the window or on the bar, and
  // for good with Ctrl+. (again to go back to hiding).
  // Holding Alt shows it too, with a number on each of the first nine dots:
  // Alt+1 to Alt+9 go to that dot (a stack's most recently used tab), in
  // place of Firefox's Alt+number, which counted tabs the bar doesn't show.
  // The bar's glass is tinted with the main colour of the current tab's icon.
  // Clicking a dot switches to its tab (a stack's most recently used one);
  // hovering a stack fans its tabs out upwards, icon and title, nearest first,
  // to pick one. Hovering a row shows that tab already, as a preview: click
  // to stay on it; leave the stack and the tab you were on comes back.
  // Press and hold a dot (or a row in a stack) and drag it onto another to
  // swap the two; tabs are reordered to match (a dot's tabs move together,
  // so a site's tabs end up side by side). While up, the bar follows tabs
  // as they open, close and change.
  // Firefox's own tab order is kept grouped the same way, shown or not, so
  // Ctrl+Tab and Ctrl+Left/Right go through the tabs in the order the bar
  // shows: a tab that opens on a site (or gets its icon) joins the end of the
  // tabs already showing that icon.
  const DOT_HOLD_MS = 250; // press this long to pick a dot up
  const DOT_SLOP_PX = 6; // moving further before that is not a hold
  const DOTS_SWITCH_MS = 2200; // how long a tab switch shows the bar
  const DOTS_TITLE_MS = 1400; // how long the new tab's title stays unfolded
  const DOTS_UNFOLD_DELAY_MS = 220; // a bar that just appeared settles first
  const DOTS_LEAVE_MS = 500; // the mouse may be off the bar this long
  const DOTS_ALT_MS = 150; // Alt held this long (with no other key) shows the numbers
  let tabDots = {
    root: el("div", "custom-tab-dots"),
    alt: false, // Alt is held: numbers showing
    altTimer: null,
    colors: new Map(), // icon -> its main colour (or null)
    tintIcon: null,
    zone: el("div", "custom-tab-dots-zone"), // the edge that brings it up
    hiding: null,
    pinned: false, // Ctrl+.: stays up
    hideTimer: null,
    textOf: new WeakMap(), // stack's dot -> the tab its text is about
    announced: null, // the tab just switched to, while its title is unfolded
    announceTimers: [],
    shape: "", // what's drawn now, so changes that don't show skip a rebuild
    home: null, // while previewing a tab: the one to come back to
    tabsOf: new WeakMap(), // dot, stack or row -> its tabs
    drag: null,
    justDropped: false,
    icons: new WeakMap(), // tab -> { host, icon }: its last icon, for while it reloads
    regroupTimer: null,

    init() {
      this.root.popover = "manual";
      document.body.appendChild(this.root);
      let cmd = document.createXULElement("command");
      cmd.id = "custom-cmd-tabDots";
      cmd.addEventListener("command", () => this.togglePin());
      document.getElementById("mainCommandSet").appendChild(cmd);
      let key = document.createXULElement("key");
      key.id = "custom-key-tabDots";
      key.setAttribute("key", ".");
      key.setAttribute("modifiers", "accel");
      key.setAttribute("command", cmd.id);
      key.setAttribute("reserved", "true");
      keyset.appendChild(key);
      this.zone.popover = "manual";
      document.body.appendChild(this.zone);
      this.zone.showPopover();
      this.zone.addEventListener("mouseenter", () => this.reveal());
      this.zone.addEventListener("mouseleave", () => this.hideSoon());
      this.root.addEventListener("mouseenter", () => clearTimeout(this.hideTimer));
      this.root.addEventListener("mouseleave", () => this.hideSoon());
      // Holding Alt alone; Alt+Left and the like are no hold.
      window.addEventListener("keydown", e => {
        if (e.key != "Alt") {
          clearTimeout(this.altTimer);
        } else if (!e.repeat && !this.alt) {
          clearTimeout(this.altTimer);
          this.altTimer = setTimeout(() => this.showNumbers(true), DOTS_ALT_MS);
        }
      }, true);
      window.addEventListener("keyup", e => {
        if (e.key == "Alt") {
          clearTimeout(this.altTimer);
          this.showNumbers(false);
        }
      }, true);
      // Alt released in another window never comes back as a keyup.
      window.addEventListener("blur", () => setTimeout(() => {
        if (!document.hasFocus()) {
          clearTimeout(this.altTimer);
          this.showNumbers(false);
        }
      }));
      // Firefox's Alt+1..9 keys run from a listener on the keyset; catching
      // the command on its way down stops it there.
      keyset.addEventListener("command", e => {
        let m = /^key_select(?:Tab(\d)|LastTab)$/.exec(e.target.id);
        if (m) {
          e.stopPropagation();
          this.goTo(m[1] ? m[1] - 1 : 8);
        }
      }, true);
      gBrowser.tabContainer.addEventListener("TabSelect", () => {
        // Not for its own previews, nor switches under the open switcher
        // (e.g. its Ctrl+W closed the current tab).
        if (!this.home && switcher.state != "open") {
          let fresh = !this.shown();
          this.reveal(DOTS_SWITCH_MS);
          this.announce(gBrowser.selectedTab, fresh);
        }
      });
      // The closing tab is still listed while TabClose runs, so render after it.
      for (let type of ["TabOpen", "TabClose", "TabSelect", "TabMove"]) {
        gBrowser.tabContainer.addEventListener(type, () => setTimeout(() => this.render()));
      }
      gBrowser.tabContainer.addEventListener("TabAttrModified", e => {
        if (e.detail.changed.some(a => a == "label" || a == "image")) {
          this.render();
        }
        if (e.detail.changed.includes("image")) {
          this.regroupSoon();
        }
      });
      for (let type of ["TabOpen", "TabPinned", "TabUnpinned"]) {
        gBrowser.tabContainer.addEventListener(type, () => this.regroupSoon());
      }
      this.regroupSoon(); // tabs restored at startup
      this.root.addEventListener("pointerdown", e => this.press(e));
      this.root.addEventListener("pointermove", e => this.move(e));
      this.root.addEventListener("pointerup", () => this.release(true));
      this.root.addEventListener("pointercancel", () => this.release(false));
      // A hold isn't a click, whether or not it ended in a swap.
      this.root.addEventListener("click", e => {
        if (this.justDropped) {
          this.justDropped = false;
          e.preventDefault();
          e.stopPropagation();
        }
      }, true);
    },

    // ---- Hold and drag to swap ----
    press(e) {
      if (e.button != 0) {
        return;
      }
      let row = e.target.closest(".custom-tab-stack-row");
      let item = row ?? e.target.closest(".custom-tab-dots > *");
      if (!item || (!row && e.target.closest(".custom-tab-stack-list"))) {
        return;
      }
      this.drag = {
        item, row: !!row, x: e.clientX, y: e.clientY, pointer: e.pointerId, active: false, target: null,
        timer: setTimeout(() => this.pickUp(), DOT_HOLD_MS),
      };
    },

    pickUp() {
      let { item, row, pointer } = this.drag;
      this.drag.active = true;
      item.setPointerCapture(pointer);
      item.classList.add("dragging");
      // Keep the stack's list open while one of its rows is carried; hide
      // lists while a whole dot is.
      if (row) {
        item.closest(".custom-tab-stack").classList.add("holding");
      } else {
        this.root.classList.add("moving");
      }
    },

    // The dots (or rows) the carried one can swap with.
    swapCandidates() {
      let { item, row } = this.drag;
      return [...(row ? item.parentNode : this.root).children].filter(c => c != item);
    },

    move(e) {
      let drag = this.drag;
      if (!drag) {
        return;
      }
      if (!drag.active) {
        if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > DOT_SLOP_PX) {
          clearTimeout(drag.timer);
          this.drag = null;
        }
        return;
      }
      // Rows move up and down, dots sideways.
      drag.item.style.transform = drag.row
        ? `translateY(${e.clientY - drag.y}px)`
        : `translateX(${e.clientX - drag.x}px)`;
      let target = this.swapCandidates().find(c => {
        let r = c.getBoundingClientRect();
        return drag.row ? e.clientY >= r.top && e.clientY < r.bottom : e.clientX >= r.left && e.clientX < r.right;
      }) ?? null;
      if (target != drag.target) {
        drag.target?.classList.remove("drop-target");
        target?.classList.add("drop-target");
        drag.target = target;
      }
    },

    release(drop) {
      let drag = this.drag;
      this.drag = null;
      if (!drag) {
        return;
      }
      clearTimeout(drag.timer);
      if (!drag.active) {
        return;
      }
      this.justDropped = true;
      setTimeout(() => { this.justDropped = false; });
      drag.item.classList.remove("dragging");
      drag.item.style.transform = "";
      drag.target?.classList.remove("drop-target");
      drag.item.closest(".custom-tab-stack")?.classList.remove("holding");
      this.root.classList.remove("moving");
      if (drop && drag.target) {
        this.swap(drag.item, drag.target, drag.row);
      }
    },

    swap(a, b, rows) {
      let order;
      if (rows) {
        let [tabA] = this.tabsOf.get(a);
        let [tabB] = this.tabsOf.get(b);
        order = gBrowser.visibleTabs.map(t => t == tabA ? tabB : t == tabB ? tabA : t);
      } else {
        let items = [...this.root.children];
        let i = items.indexOf(a), j = items.indexOf(b);
        [items[i], items[j]] = [items[j], items[i]];
        order = items.flatMap(item => this.tabsOf.get(item));
        // Tabs that opened since the bar was drawn keep to the end.
        order.push(...gBrowser.visibleTabs.filter(t => !order.includes(t)));
      }
      this.reorder(order);
      this.render(true);
    },

    // Puts the visible tabs in this order. Pinned tabs always stay in front
    // of the others, so each kind is ordered among its own.
    reorder(order) {
      order = order.filter(t => t.isConnected && !t.closing && !t.hidden);
      for (let part of [order.filter(t => t.pinned), order.filter(t => !t.pinned)]) {
        let first = gBrowser.visibleTabs.find(t => part.includes(t));
        if (!first) {
          continue;
        }
        if (part[0] != first) {
          gBrowser.moveTabBefore(part[0], first);
        }
        for (let i = 1; i < part.length; i++) {
          gBrowser.moveTabAfter(part[i], part[i - 1]);
        }
      }
    },

    // ---- Firefox's tab order follows the bar ----
    regroupSoon() {
      clearTimeout(this.regroupTimer);
      this.regroupTimer = setTimeout(() => this.regroup());
    },

    regroup() {
      if (this.drag?.active) {
        return;
      }
      let order = this.groups().flat().map(({ tab }) => tab);
      if (order.some((tab, i) => tab != gBrowser.visibleTabs[i])) {
        this.reorder(order);
      }
    },

    // Ctrl+Shift+Left/Right: the current tab one place along its stack; from
    // the end of its stack (or as a lone dot), its whole stack past the next dot.
    moveCurrent(dir) {
      let groups = this.groups().map(g => g.map(({ tab }) => tab));
      let tab = gBrowser.selectedTab;
      let g = groups.findIndex(group => group.includes(tab));
      let group = groups[g];
      let i = group?.indexOf(tab);
      if (!group) {
        return;
      }
      if (group[i + dir]) {
        [group[i], group[i + dir]] = [group[i + dir], group[i]];
      } else if (groups[g + dir]) {
        [groups[g], groups[g + dir]] = [groups[g + dir], groups[g]];
      } else {
        return;
      }
      this.reorder(groups.flat());
    },

    shown() {
      return this.root.matches(":popover-open") && !this.hiding;
    },

    // Up, and down again after `ms` (if the mouse isn't on it by then);
    // without `ms`, until the mouse leaves.
    reveal(ms) {
      clearTimeout(this.hideTimer);
      if (!this.shown()) {
        this.hiding?.cancel();
        this.hiding = null;
        this.shape = "";
        popIn(this.root, "translateY(10px) scale(0.9)");
        this.render();
      }
      if (ms) {
        this.hideTimer = setTimeout(() => this.hide(), ms);
      }
    },

    showNumbers(on) {
      if (on) {
        this.alt = true;
        this.root.classList.add("alt");
        this.reveal();
      } else if (this.alt) {
        this.alt = false;
        this.root.classList.remove("alt");
        this.hideSoon();
      }
    },

    // Alt+number: the dot at `index`, as if clicked.
    goTo(index) {
      let tabs = this.groups()[index]?.map(({ tab }) => tab);
      if (tabs) {
        this.commit(tabs.sort((a, b) => b.lastAccessed - a.lastAccessed)[0]);
      }
    },

    // Unfold the switched-to tab's title (folding the last one), then fold it.
    announce(tab, fresh) {
      this.announceTimers.forEach(clearTimeout);
      this.announced = null;
      this.select(this.home ?? gBrowser.selectedTab);
      let later = (ms, fn) => this.announceTimers.push(setTimeout(fn, ms));
      let unfoldAt = fresh ? DOTS_UNFOLD_DELAY_MS : 60;
      later(unfoldAt, () => {
        this.announced = tab;
        this.select(this.home ?? gBrowser.selectedTab);
      });
      later(unfoldAt + DOTS_TITLE_MS, () => {
        this.announced = null;
        this.select(this.home ?? gBrowser.selectedTab);
      });
    },

    hideSoon() {
      clearTimeout(this.hideTimer);
      this.hideTimer = setTimeout(() => this.hide(), DOTS_LEAVE_MS);
    },

    // Unless it's pinned or in use; leaving it later tries again.
    hide() {
      if (!this.shown() || this.pinned || this.alt || this.drag || this.home ||
          this.root.matches(":hover") || this.zone.matches(":hover")) {
        return;
      }
      let done = () => { this.hiding = null; };
      this.hiding = popOut(this.root, "translateY(10px) scale(0.9)");
      this.hiding.finished.then(done, done);
    },

    togglePin() {
      this.pinned = !this.pinned;
      if (this.pinned) {
        this.reveal();
      } else {
        this.endPreview();
        this.hide();
      }
    },

    // Tabs grouped by icon, in tab order (each group where its first tab is).
    // Tabs without an icon of their own (Firefox's globe) stay apart: the
    // globe says nothing about the site. Except while a tab reloads on the
    // same site (Firefox drops the icon meanwhile): it keeps its last one, so
    // it doesn't leave its stack and come back. Pinned tabs group apart from
    // the others, since they can't be mixed in among them.
    groups() {
      let groups = new Map();
      for (let tab of gBrowser.visibleTabs) {
        let id = tabIdentity(tab);
        let host = "";
        try {
          host = new URL(id.urls[0]).host;
        } catch (e) {}
        let icon = id.icon;
        if (icon != DEFAULT_ICON) {
          this.icons.set(tab, { host, icon });
        } else if (host && this.icons.get(tab)?.host == host) {
          icon = this.icons.get(tab).icon;
          id = { ...id, icon, iconLookup: false }; // drawn with it too
        }
        let key = icon == DEFAULT_ICON ? tab : (tab.pinned ? "pinned " : "") + icon;
        if (!groups.has(key)) {
          groups.set(key, []);
        }
        groups.get(key).push({ tab, id });
      }
      return [...groups.values()];
    },

    preview(tab) {
      if (this.drag?.active) {
        return; // a carried row passing over the others
      }
      this.home ??= gBrowser.selectedTab;
      gBrowser.selectedTab = tab;
    },

    // Back to the tab from before the preview (unless it closed meanwhile).
    endPreview() {
      if (this.home && !this.home.closing && this.home.isConnected) {
        gBrowser.selectedTab = this.home;
      }
      this.home = null;
      this.render();
    },

    // Stay on the previewed tab.
    commit(tab) {
      gBrowser.selectedTab = tab;
      this.home = null;
      this.render();
    },

    icon(id) {
      let img = iconImg(id.icon);
      if (id.iconLookup) {
        historyIdentity(id).then(found => {
          if (found.icon && img.isConnected) {
            img.src = found.icon;
          }
        });
      }
      return img;
    },

    // Title and site line, shown while the dot is widened.
    dotText(tab, id) {
      let text = el("div", "custom-tab-dot-text");
      let title = el("div", "custom-tab-dot-title");
      let line = el("div", "custom-tab-dot-site");
      title.textContent = id.title;
      if (id.lookup) {
        historyIdentity(id).then(found => {
          if (found.title && tabIdentity(tab).lookup) {
            title.textContent = found.title;
          }
        });
      }
      let site = siteInfo(tab);
      if (site) {
        line.classList.toggle("insecure", site.insecure);
        if (site.secure || site.insecure) {
          line.append(iconImg(site.secure ? ICON_SECURE : ICON_INSECURE));
        }
        let host = el("span", "");
        host.textContent = site.insecure ? `Not secure · ${site.host}` : site.host;
        line.append(host);
      }
      text.append(title, line);
      return text;
    },

    // `force`: also during a preview or a drag (after a swap).
    render(force) {
      if (!this.shown()) {
        return;
      }
      // During a preview the bar keeps showing the tab you came from as
      // current, and rebuilding would drop the hovered list (or the carried dot).
      if ((this.home || this.drag) && !force) {
        return;
      }
      let groups = this.groups();
      let shape = JSON.stringify(groups.map(g => g.map(({ tab, id }) => {
        let site = siteInfo(tab);
        return [gBrowser.visibleTabs.indexOf(tab), id.icon, id.title, site && [site.host, site.secure, site.insecure]];
      })));
      if (shape != this.shape || force) {
        this.shape = shape;
        this.build(groups);
      }
      this.select(this.home ?? gBrowser.selectedTab);
    },

    build(groups) {
      this.root.replaceChildren(...groups.map((group, i) => {
        let dot = el("button", "custom-tab-dot");
        dot.append(this.icon(group[0].id));
        if (i < 9) {
          let number = el("span", "custom-tab-dot-number");
          number.textContent = i + 1;
          number.style.setProperty("--i", i); // they pop in one after another
          dot.append(number);
        }
        this.tabsOf.set(dot, group.map(({ tab }) => tab));
        if (group.length == 1) {
          dot.append(this.dotText(group[0].tab, group[0].id));
          dot.addEventListener("click", () => { gBrowser.selectedTab = group[0].tab; });
          return dot;
        }
        // A stack's dot shows the current tab's text when it's among them.
        dot.append(el("div", "custom-tab-dot-text"));
        let stack = el("div", "custom-tab-stack");
        let list = el("div", "custom-tab-stack-list");
        this.tabsOf.set(stack, group.map(({ tab }) => tab));
        dot.classList.add("stacked");
        dot.addEventListener("click", () => {
          this.commit(group.map(e => e.tab).sort((a, b) => b.lastAccessed - a.lastAccessed)[0]);
        });
        for (let { tab, id } of group) {
          let row = el("button", "custom-tab-stack-row");
          this.tabsOf.set(row, [tab]);
          let title = el("span", "");
          title.textContent = id.title;
          row.append(this.icon(id), title);
          row.addEventListener("mouseenter", () => this.preview(tab));
          row.addEventListener("click", () => this.commit(tab));
          list.append(row);
        }
        stack.addEventListener("mouseleave", () => this.endPreview());
        stack.append(list, dot);
        return stack;
      }));
    },

    // Ring the current tab's dot, unfolded while it's announced (and mark its
    // row in a stack).
    select(current) {
      if (!this.shown()) {
        return;
      }
      for (let item of this.root.children) {
        let dot = item.classList.contains("custom-tab-stack") ? item.querySelector(":scope > .custom-tab-dot") : item;
        let has = this.tabsOf.get(item).includes(current);
        if (has && dot != item && this.textOf.get(dot) != current) {
          this.textOf.set(dot, current);
          dot.querySelector(".custom-tab-dot-text").replaceWith(this.dotText(current, tabIdentity(current)));
        }
        dot.classList.toggle("selected", has);
        dot.classList.toggle("announce", has && current == this.announced);
        if (has) {
          this.tint(dot.querySelector("img"));
        }
        for (let row of item.querySelectorAll(".custom-tab-stack-row")) {
          row.classList.toggle("selected", this.tabsOf.get(row)[0] == current);
        }
      }
    },

    // The glass takes the main colour of this icon (none for Firefox's own).
    tint(img) {
      let src = img.getAttribute("src");
      if (src == this.tintIcon) {
        return;
      }
      this.tintIcon = src;
      this.iconColor(src).then(color => {
        if (this.tintIcon == src) {
          this.root.style.setProperty("--dots-tint", color ?? "var(--dots-glass)");
        }
      });
    },

    // Average of the icon's opaque pixels, weighted towards the colourful
    // ones so a logo's colour wins over its white or black parts.
    async iconColor(src) {
      if (!this.colors.has(src)) {
        let color = null;
        if (!src.startsWith("chrome:")) {
          try {
            let img = new Image();
            img.src = src;
            await img.decode();
            let canvas = document.createElementNS(HTML, "canvas");
            canvas.width = canvas.height = 16;
            let ctx = canvas.getContext("2d");
            ctx.drawImage(img, 0, 0, 16, 16);
            let px = ctx.getImageData(0, 0, 16, 16).data;
            let sum = [0, 0, 0], total = 0;
            for (let i = 0; i < px.length; i += 4) {
              if (px[i + 3] < 128) {
                continue;
              }
              let chroma = (Math.max(px[i], px[i + 1], px[i + 2]) - Math.min(px[i], px[i + 1], px[i + 2])) / 255;
              let weight = chroma * chroma + 0.02;
              for (let c = 0; c < 3; c++) {
                sum[c] += px[i + c] * weight;
              }
              total += weight;
            }
            if (total) {
              color = `rgb(${sum.map(v => Math.round(v / total)).join(" ")})`;
            }
          } catch (e) {}
        }
        this.colors.set(src, color);
      }
      return this.colors.get(src);
    },
  };
  tabDots.init();

  // ---- Local Markdown files: rendered too ----------------------------------
  // The extension renders .md links (chrome/extension/markdown.js), but
  // extensions can't reach local file:// pages. For those, the same renderer
  // is injected into the tab as a frame script when it lands on a .md file.
  let markdownSource = null;
  async function renderLocalMarkdown(browser) {
    markdownSource ??= await (await fetch("resource://userchrome/extension/markdown.js")).text();
    browser.messageManager.loadFrameScript(
      "data:application/javascript;charset=utf-8," + encodeURIComponent(markdownSource), false);
  }
  gBrowser.addTabsProgressListener({
    onLocationChange(browser, webProgress, request, location) {
      if (webProgress.isTopLevel && location.schemeIs("file") &&
          /\.(md|markdown|mdown|mkd)(?:[?#]|$)/i.test(location.spec)) {
        renderLocalMarkdown(browser).catch(e => console.error("markdown:", e));
      }
    },
  });

  // ---- Local dev pages get Ctrl+W first -----------------------------------
  // Ctrl+W is a "reserved" key: it closes the tab whatever the page wants.
  // Local dev apps (web terminals, editors) use it to delete a word, so on
  // pages on this machine it's unreserved: when the page handles the key the
  // tab stays open, and when it doesn't, Ctrl+W closes the tab as usual.
  // Other sites still can't keep Ctrl+W from closing their tab.
  const LOCAL_DEV_HOST = /^(localhost|.+\.localhost|.+\.test|127(\.\d{1,3}){3}|\[::1\]|0\.0\.0\.0)$/i;
  function updateCloseKey() {
    let closeKey = document.getElementById("key_close");
    let uri = gBrowser.selectedBrowser.currentURI;
    let local = /^https?$/.test(uri.scheme) && LOCAL_DEV_HOST.test(uri.hostPort.replace(/:\d+$/, ""));
    let reserved = local ? "false" : "true";
    if (closeKey && closeKey.getAttribute("reserved") != reserved) {
      closeKey.setAttribute("reserved", reserved);
      // Firefox reads a keyset's keys when it's inserted.
      closeKey.parentNode.parentNode.insertBefore(closeKey.parentNode, closeKey.parentNode.nextSibling);
    }
  }
  gBrowser.tabContainer.addEventListener("TabSelect", updateCloseKey);
  gBrowser.addTabsProgressListener({
    onLocationChange(browser, webProgress) {
      if (webProgress.isTopLevel && browser == gBrowser.selectedBrowser) {
        updateCloseKey();
      }
    },
  });

  // ---- h / l from pages: back / forward --------------------------------------
  // The extension's keys.js turns h and l into "custom-history-back/forward"
  // events in the page; this relay, put in every tab of the window, passes
  // them here, so they go through Firefox's own back/forward (and show the
  // glass arrow). Pages could send these events themselves, but they can go
  // back with history.back() anyway.
  const HISTORY_RELAY = `
    for (let type of ["custom-history-back", "custom-history-forward"]) {
      // Capture: the event is sent at the page's window and doesn't bubble.
      addEventListener(type, () => sendAsyncMessage("custom:history", type.endsWith("back") ? "back" : "forward"), true, true);
    }`;
  window.messageManager.loadFrameScript(
    "data:application/javascript;charset=utf-8," + encodeURIComponent(HISTORY_RELAY), true);
  window.messageManager.addMessageListener("custom:history", message => {
    if (message.target == gBrowser.selectedBrowser) {
      BrowserCommands[message.data == "back" ? "back" : "forward"]();
    }
  });

  // Firefox only reads a keyset when it's inserted, so re-insert it.
  keyset.parentNode.insertBefore(keyset, keyset.nextSibling);
})();
