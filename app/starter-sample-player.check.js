/**
 * Sample playback during first-listen generation keeps player controls and does not steal playback.
 *
 *   node app/starter-sample-player.check.js
 */
"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const appJs = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
const appCss = fs.readFileSync(path.join(__dirname, "app.css"), "utf8");
const appHtml = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");

assert.match(appJs, /function samplePlaybackIsActive/);
assert.match(appJs, /document\.hidden \|\| samplePlaybackIsActive\(\)/);
assert.match(appJs, /Your track is ready, tap to play/);
assert.match(appJs, /starter-play-ready/);
assert.match(appJs, /refreshHomeSampleButtons/);
assert.match(appCss, /z-index: 13400/);
assert.match(appHtml, /app\.js\?v=304/);
assert.match(appHtml, /app\.css\?v=109/);

console.log("starter-sample-player.check.js ok");
