/**
 * Listen Match preview uses the same background level as the rendered mix.
 *
 *   node app/listen-match-preview.check.js
 */
"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const appJs = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");

assert.match(appJs, /var LISTEN_MATCH_BG_VOLUME = 0\.3;/);
assert.match(appJs, /bedAudio\.volume = LISTEN_MATCH_BG_VOLUME;/);
assert.doesNotMatch(appJs, /bedAudio\.volume = 0\.4;/);

console.log("listen-match preview background volume matches the render mix");
