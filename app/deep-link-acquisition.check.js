/**
 * Deep-link parsing and first-landing acquisition capture.
 *
 *   node app/deep-link-acquisition.check.js
 */
"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const meta = require("../js/web-session-meta.js");

function memoryStorage(initial) {
  const data = Object.assign({}, initial || {});
  return {
    getItem: function (key) {
      return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null;
    },
    setItem: function (key, value) {
      data[key] = String(value);
    },
  };
}

assert.equal(meta.parseTrackId("?track=30c8eabf-4945-4b2b-8818-78602e6f3938"), "30c8eabf-4945-4b2b-8818-78602e6f3938");
assert.equal(
  meta.parseTrackId("track=30c8eabf-4945-4b2b-8818-78602e6f3938&utm_source=tiktok"),
  "30c8eabf-4945-4b2b-8818-78602e6f3938"
);
assert.equal(meta.parseTrackId("?utm_source=tiktok"), "");
assert.equal(meta.parseTrackId("?track="), "");
assert.equal(meta.parseTrackId("?track=../etc/passwd"), "");
assert.equal(meta.parseTrackId("?track=abc/def"), "");

function queryOf(href) {
  return new URLSearchParams(String(href).split("?")[1] || "");
}
const passed = queryOf(meta.withPassthroughParams("/app/?track=abc", "?utm_source=tiktok&utm_medium=social&internal=1"));
assert.equal(passed.get("track"), "abc");
assert.equal(passed.get("utm_source"), "tiktok");
assert.equal(passed.get("utm_medium"), "social");
assert.equal(passed.get("internal"), "1");
const passedHome = queryOf(meta.withPassthroughParams("/app/", "?track=abc&utm_source=tiktok"));
assert.equal(passedHome.get("track"), "abc");
assert.equal(passedHome.get("utm_source"), "tiktok");

const session = memoryStorage();
const local = memoryStorage();
const first = meta.captureLanding({
  search: "?utm_source=tiktok&utm_medium=paid&utm_campaign=jan&utm_content=clipA&internal=1",
  landingPath: "/?utm_source=tiktok&utm_medium=paid&utm_campaign=jan&utm_content=clipA&internal=1",
  referrer: "https://www.tiktok.com/",
  firstSeenAt: "2027-01-02T00:00:00.000Z",
  sessionStorage: session,
  localStorage: local,
});
assert.deepEqual(first, {
  utm_source: "tiktok",
  utm_medium: "paid",
  utm_campaign: "jan",
  utm_content: "clipA",
  referrer: "https://www.tiktok.com/",
  landingPath: "/?utm_source=tiktok&utm_medium=paid&utm_campaign=jan&utm_content=clipA&internal=1",
  firstSeenAt: "2027-01-02T00:00:00.000Z",
  platform: "web",
});
assert.equal(local.getItem("fsInternal"), "1");

const second = meta.captureLanding({
  search: "?utm_source= later",
  landingPath: "/app/",
  referrer: "",
  sessionStorage: session,
  localStorage: local,
});
assert.equal(second.utm_source, "tiktok");
assert.equal(second.landingPath.indexOf("tiktok") >= 0, true);

const created = meta.applyCreateFields({ email: "" }, {}, { session: session, local: local });
assert.equal(created.internal, true);
assert.equal(created.acquisition.utm_source, "tiktok");
assert.equal(created.acquisition.platform, "web");

const existing = meta.applyCreateFields({ email: "a@b.co" }, { createdAt: "already" }, { session: session, local: local });
assert.equal(existing.internal, undefined);
assert.equal(existing.acquisition, undefined);

const appJs = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
const homeHtml = fs.readFileSync(path.join(__dirname, "../index.html"), "utf8");
assert.match(appJs, /parseTrackId/);
assert.match(appJs, /preloadGuestListenAssets/);
assert.doesNotMatch(
  appJs.slice(appJs.indexOf("function renderListenFirstWelcome"), appJs.indexOf("function configReady")),
  /signInAnonymously/
);
assert.match(homeHtml, /Listen free, no sign-up/);
assert.match(homeHtml, /href="\/app\/"/);
assert.match(homeHtml, /href="\/login\/">Sign in/);

console.log("deep-link-acquisition.check.js: ok");
