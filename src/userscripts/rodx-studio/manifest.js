/** @userscript RodX Studio — X/Twitter mobile-first */
export default {
  // Temporarily disabled while features migrate to X2.
  enabled: false,
  name: "RodX Studio — X/Twitter mobile-first",
  namespace: "https://rodx.local/userscripts",
  world: "sandbox",
  matches: ["https://x.com/*", "https://twitter.com/*"],
  exclude: [],
  grants: [
    "unsafeWindow",
    "GM_getValue",
    "GM_setValue",
    "GM.getValue",
    "GM.setValue",
    "GM_addValueChangeListener",
    "GM_removeValueChangeListener",
    "GM_registerMenuCommand",
    "GM_xmlhttpRequest",
    "GM.xmlHttpRequest",
    "GM_download",
    "GM.download",
  ],
  requires: [
    "https://code.migos.club/api/cdn?package=@videojs/cdn@10.3.0/video.js%20(provider:jsdelivr)",
  ],
  connect: [
    "xtelegram-cf.migos.club",
    "xtelegram.migos.club",
    "api.twirrl.app",
    "t.co",
    "translate.googleapis.com",
    "video.twimg.com",
    "pbs.twimg.com",
    "rod.migos.club",
    "*",
  ],
};
