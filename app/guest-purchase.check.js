/**
 * Guest purchase, paywall stacking, and pricing copy stay wired.
 *
 *   node app/guest-purchase.check.js
 */
"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const appJs = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
const appCss = fs.readFileSync(path.join(__dirname, "app.css"), "utf8");
const appHtml = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
const homeHtml = fs.readFileSync(path.join(root, "index.html"), "utf8");

assert.match(appJs, /Create a free account to finish/);
assert.match(appJs, /Your track stays with you/);
assert.match(appJs, /linkWithPopup/);
assert.match(appJs, /linkWithCredential/);
assert.match(appJs, /account_required/);
assert.match(appJs, /fsPendingCheckout/);
assert.match(appJs, /Your guest track can't be merged into it/);
assert.match(appJs, /Continue with Apple/);
assert.match(appJs, /Continue with Google/);
assert.match(appJs, /function showGuestAccountPrompt/);
assert.match(appJs, /function resumePendingCheckoutIfReady/);
assert.match(appJs, /function isAccountRequiredError/);
assert.match(appJs, /3 extra tracks · \$9\.99/);
assert.match(appJs, /10 extra tracks · \$24\.99/);
assert.match(appJs, /Yearly billing · 7-day free trial/);
assert.match(appJs, /\$69\.99\/yr/);
assert.doesNotMatch(appJs, /z-index:50;display:flex;align-items:center;justify-content:center;padding:1rem;">' \+\s*'<div class="app-card" style="max-width:26rem/);

assert.match(appCss, /\.track-pack-paywall \{ z-index: 14000; \}/);
assert.match(appCss, /\.guest-account-prompt \{ z-index: 14050; \}/);
assert.match(appCss, /#media-picker-backdrop \{\s*z-index: 13100;/);
assert.match(appCss, /\.script-workshop-backdrop \{[\s\S]*z-index: 13000;/);

assert.match(appHtml, /app\.js\?v=306/);
assert.match(appHtml, /app\.css\?v=110/);
assert.match(appCss, /\.new-user-starter-overlay \{[\s\S]*z-index: 13300;/);
assert.match(appJs, /class="new-user-starter-overlay"/);

assert.match(homeHtml, /id="plans"/);
assert.match(homeHtml, /3 extra tracks · \$9\.99/);
assert.match(homeHtml, /10 extra tracks · \$24\.99/);
assert.match(homeHtml, /One-time purchase\. Works on any plan\. No plan change needed\./);
assert.match(homeHtml, /\$69\.99\/yr · 7-day free trial/);
assert.doesNotMatch(homeHtml, /promo code/i);
assert.doesNotMatch(homeHtml, /1-month free trial|free month/i);

console.log("guest-purchase.check.js: ok");
