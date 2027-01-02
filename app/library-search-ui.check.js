/**
 * App Library search UI wiring: visible field, play-on-tap, analytics, browse-tag search.
 *
 *   node app/library-search-ui.check.js
 */
"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const appJs = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
const appHtml = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
const synonyms = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "shared", "search-synonyms.json"), "utf8"));

assert.match(appHtml, /library-search\.js/);
assert.match(appJs, /function appLibrarySearchHits/);
assert.match(appJs, /search_performed/);
assert.match(appJs, /search_no_results/);
assert.match(appJs, /search_result_tap/);
assert.match(appJs, /data-premade-search-play/);
assert.match(appJs, /playPremadeFromSearch/);
assert.match(appJs, /home-open-library-search/);
assert.match(appJs, /No match\? Just say it/);
assert.match(appJs, /Make your own/);
assert.match(appJs, /Included with a plan/);
assert.match(appJs, /if \(hasSearch\)/);
assert.doesNotMatch(appJs, /hasSearch && !activePremadeCategoryId && !activeBrowseTagSlug/);
assert.ok(synonyms.phrases["can't sleep"]);
assert.ok(synonyms.phrases.insomnia);
assert.deepEqual(synonyms.phrases["work stress"].tags, ["pressure-reset", "career-focus"]);

console.log("library-search-ui.check.js: ok");
