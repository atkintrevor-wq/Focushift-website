/**
 * First-landing acquisition, internal traffic flag, and /app/?track= parsing.
 * Safe to load on the homepage, login, and web app.
 */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.fsWebSessionMeta = api;
  if (typeof window !== "undefined" && window.location) {
    api.captureFromWindow(window);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var ACQ_KEY = "fsAcquisition";
  var INTERNAL_KEY = "fsInternal";
  var UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"];
  var PASSTHROUGH_KEYS = UTM_KEYS.concat(["internal", "track", "share"]);

  function clean(value) {
    return String(value == null ? "" : value).trim();
  }

  function parseSearch(search) {
    try {
      return new URLSearchParams(String(search || "").replace(/^\?/, ""));
    } catch (_e) {
      return new URLSearchParams();
    }
  }

  function parseTrackId(search) {
    var raw = clean(parseSearch(search).get("track"));
    if (!raw || raw.length > 128) return "";
    if (!/^[A-Za-z0-9._-]+$/.test(raw)) return "";
    return raw;
  }

  function isInternalFlagSet(storage) {
    try {
      return !!(storage && storage.local && storage.local.getItem(INTERNAL_KEY) === "1");
    } catch (_e) {
      return false;
    }
  }

  function readAcquisition(storage) {
    try {
      var raw = storage && storage.session && storage.session.getItem(ACQ_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : null;
    } catch (_e) {
      return null;
    }
  }

  function captureLanding(input) {
    input = input || {};
    var search = input.search || "";
    var params = parseSearch(search);
    var session = input.sessionStorage;
    var local = input.localStorage;
    if (params.get("internal") === "1") {
      try {
        if (local) local.setItem(INTERNAL_KEY, "1");
      } catch (_e) {}
    }
    var existing = readAcquisition({ session: session });
    if (existing) return existing;
    var acquisition = {
      utm_source: clean(params.get("utm_source")),
      utm_medium: clean(params.get("utm_medium")),
      utm_campaign: clean(params.get("utm_campaign")),
      utm_content: clean(params.get("utm_content")),
      referrer: clean(input.referrer),
      landingPath: clean(input.landingPath) || "/",
      firstSeenAt: input.firstSeenAt || new Date().toISOString(),
      platform: "web",
    };
    try {
      if (session) session.setItem(ACQ_KEY, JSON.stringify(acquisition));
    } catch (_e2) {}
    return acquisition;
  }

  function captureFromWindow(win) {
    if (!win || !win.location) return null;
    return captureLanding({
      search: win.location.search || "",
      landingPath: (win.location.pathname || "/") + (win.location.search || ""),
      referrer: (win.document && win.document.referrer) || "",
      sessionStorage: win.sessionStorage,
      localStorage: win.localStorage,
    });
  }

  function applyCreateFields(payload, existing, storages) {
    payload = payload || {};
    existing = existing || {};
    if (existing.createdAt) return payload;
    if (isInternalFlagSet(storages)) payload.internal = true;
    var acquisition = readAcquisition(storages);
    if (acquisition) payload.acquisition = acquisition;
    return payload;
  }

  function withPassthroughParams(href, search) {
    var target = String(href || "/app/");
    var hash = "";
    var hashAt = target.indexOf("#");
    if (hashAt >= 0) {
      hash = target.slice(hashAt);
      target = target.slice(0, hashAt);
    }
    var qAt = target.indexOf("?");
    var path = qAt >= 0 ? target.slice(0, qAt) : target;
    var out = parseSearch(qAt >= 0 ? target.slice(qAt + 1) : "");
    var incoming = parseSearch(search);
    PASSTHROUGH_KEYS.forEach(function (key) {
      var value = clean(incoming.get(key));
      if (value && !out.get(key)) out.set(key, value);
    });
    var qs = out.toString();
    return path + (qs ? "?" + qs : "") + hash;
  }

  function bindAppLinks(doc, search) {
    if (!doc || !doc.querySelectorAll) return;
    doc.querySelectorAll('a[href^="/app"]').forEach(function (link) {
      link.setAttribute("href", withPassthroughParams(link.getAttribute("href") || "/app/", search));
    });
  }

  return {
    ACQ_KEY: ACQ_KEY,
    INTERNAL_KEY: INTERNAL_KEY,
    parseTrackId: parseTrackId,
    captureLanding: captureLanding,
    captureFromWindow: captureFromWindow,
    readAcquisition: readAcquisition,
    isInternalFlagSet: isInternalFlagSet,
    applyCreateFields: applyCreateFields,
    withPassthroughParams: withPassthroughParams,
    bindAppLinks: bindAppLinks,
  };
});
