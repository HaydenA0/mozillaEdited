// Firefox customization — symlinked into the profile as user.js.
// Applied on every Firefox start (overrides prefs.js).

// --- Blank new tab / new window / homepage; previous tabs restored on start ---
user_pref("browser.newtabpage.enabled", false);          // new tab -> about:blank
user_pref("browser.startup.homepage", "about:blank");    // new window + home button
user_pref("browser.startup.page", 3);                    // startup -> restore last session

// --- Bookmarks toolbar: never shown (not even on new tabs) ---
user_pref("browser.toolbars.bookmarks.visibility", "never");

// --- Enable chrome/userChrome.css (for things prefs can't remove) ---
user_pref("toolkit.legacyUserProfileCustomizations.stylesheets", true);

// --- Toolbar layout (forced on every start; edit here, not via Customize) ---
// Removed: sidebar, back, forward, reload, VPN, account/profile, extensions,
// the springs around the URL bar (so it spans the toolbar) and "List all tabs".
// The extensions button can't be removed from the layout, it's hidden in userChrome.css.
// The app menu (hamburger) is not part of the layout and always stays.
user_pref("browser.uiCustomization.state", "{\"placements\":{\"widget-overflow-fixed-list\":[],\"unified-extensions-area\":[],\"nav-bar\":[\"urlbar-container\",\"downloads-button\",\"reset-pbm-toolbar-button\",\"unified-extensions-button\"],\"toolbar-menubar\":[\"menubar-items\"],\"TabsToolbar\":[\"tabbrowser-tabs\",\"new-tab-button\",\"customizableui-special-spring3\",\"smartwindow-group-tabs-button\",\"ai-window-toggle\"],\"vertical-tabs\":[],\"PersonalToolbar\":[\"import-button\",\"personal-bookmarks\"]},\"seen\":[\"reset-pbm-toolbar-button\",\"ai-window-toggle\",\"smartwindow-group-tabs-button\",\"developer-button\",\"screenshot-button\",\"ipprotection-button\",\"sidebar-button\",\"fxa-toolbar-menu-button\"],\"dirtyAreaCache\":[\"nav-bar\",\"TabsToolbar\",\"vertical-tabs\",\"PersonalToolbar\",\"toolbar-menubar\"],\"currentVersion\":28,\"newElementCount\":3}");

// --- VPN (IP protection): off ---
user_pref("browser.ipProtection.enabled", false);

// --- Sidebar: off as far as prefs allow (rest is hidden in userChrome.css) ---
user_pref("sidebar.revamp", false);           // no sidebar launcher strip
user_pref("sidebar.verticalTabs", false);     // vertical tabs live in the sidebar
user_pref("sidebar.main.tools", "");          // no sidebar tools
user_pref("browser.ml.chat.enabled", false);  // AI chatbot sidebar
user_pref("browser.ml.chat.sidebar", false);

// --- Picture-in-Picture: feature disabled entirely (URL bar button, video toggle, shortcut) ---
user_pref("media.videocontrols.picture-in-picture.enabled", false);
user_pref("media.videocontrols.picture-in-picture.video-toggle.enabled", false);
user_pref("media.videocontrols.picture-in-picture.urlbar-button.enabled", false);

// --- URL bar: no suggestions box until you type ---
// What shows on an empty/just-focused bar: top sites, recent searches, trending.
user_pref("browser.urlbar.suggest.topsites", false);
user_pref("browser.urlbar.suggest.recentsearches", false);
user_pref("browser.urlbar.suggest.trending", false);

// --- Ctrl+Tab: plain tab order, no Firefox preview panel (userChrome.js
// provides the tap/hold switcher) ---
user_pref("browser.ctrlTab.sortByRecentlyUsed", false);

// --- Dark mode: treat the system as dark (it's light GTK under sway), so
// Firefox's UI, its own pages and the glass in userChrome.css go dark too ---
user_pref("ui.systemUsesDarkTheme", 1);

// --- Downloads: don't pop open Firefox's downloads panel (its button lives in
// the hidden URL bar); userChrome.js shows a progress chip instead ---
user_pref("browser.download.alwaysOpenPanel", false);

// --- No AI selection shortcuts (Firefox's menu over selected text). Set
// explicitly: an earlier version turned this on, and Firefox kept that. ---
user_pref("browser.ml.chat.shortcuts", false);

// --- Scrollbars: overlay style — hidden until you scroll or hover the
// scrollbar edge, then a thin bar fades in over the page (colour set in
// userChrome.css / userContent.css) ---
user_pref("ui.useOverlayScrollbars", 1);
user_pref("widget.gtk.overlay-scrollbars.enabled", true);
// Start fading almost as soon as scrolling stops, but fade slowly enough to
// read as a fade, not a cut (defaults: 450 ms wait, 200 ms fade).
user_pref("ui.scrollbarFadeBeginDelay", 150);
user_pref("ui.scrollbarFadeDuration", 450);
// Slim scrollbar: a few pixels wide (0 = Firefox's default size).
user_pref("widget.non-native-theme.scrollbar.size.override", 5);

// --- Shift+click opens links in a background tab (userChrome.js turns
// Firefox's "new window" into "tab"; this keeps such tabs in the background) ---
user_pref("browser.tabs.loadInBackground", true);

// --- WebGPU: on (off by default on Linux in this Firefox). Pages that ask
// for performance get the NVIDIA card through Vulkan, low-power ones the
// Intel (when Firefox is started without launcher/firefox, which puts all of
// it on the NVIDIA card). ---
user_pref("dom.webgpu.enabled", true);

// --- Hardware video decoding: forced on (Firefox's driver check turns it off
// on the NVIDIA card). launcher/firefox picks the NVIDIA decoder when plugged
// in; on battery it's the Intel one. ---
user_pref("media.hardware-video-decoding.force-enabled", true);
