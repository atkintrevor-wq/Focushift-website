/**
 * Affirmation landing pages stay indexable, linked, and free of blocked claims.
 *
 *   node affirmations/affirmations.check.js
 */
"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const pages = [
  ["game-day", "c80c48a2-1c5c-4387-a14c-d92b06c63b90", "game-day"],
  ["test-anxiety", "b9ce360b-bd7d-45fe-a267-fb93924d19c6", "big-moment"],
  ["morning-confidence", "06fd5883-6491-474c-80a4-a738b0cc9ae8", "morning"],
  ["cant-sleep", "3121bd21-58d4-48ee-a3d0-59a5ac816f1d", "bedtime"],
  ["work-stress", "016c93ef-32dc-48a5-9b00-5d50a4dd50a5", "pressure-reset"],
];

const sitemap = fs.readFileSync(path.join(root, "sitemap.xml"), "utf8");
assert.doesNotMatch(sitemap, /focusshift\.app\/app\//);

const blocked = /cure|treat insomnia|anxiety disorder|promo code|free month|discount/i;

pages.forEach(function (row) {
  const slug = row[0];
  const html = fs.readFileSync(path.join(__dirname, slug, "index.html"), "utf8");
  assert.match(html, /<title>[^<]+<\/title>/);
  assert.match(html, /name="description"/);
  assert.match(html, new RegExp('rel="canonical" href="https://focusshift.app/affirmations/' + slug + '/"'));
  assert.match(html, /property="og:title"/);
  assert.match(html, /application\/ld\+json/);
  assert.doesNotMatch(html, /noindex/);
  assert.match(html, new RegExp("/app/\\?track=" + row[1] + "&utm_source=seo&utm_campaign=" + slug));
  assert.match(html, new RegExp("/app/\\?group=" + row[2] + "&utm_source=seo&utm_campaign=" + slug));
  assert.match(html, /Play a free short listen/);
  assert.match(html, /Make your own/);
  assert.doesNotMatch(html, blocked);
  assert.match(sitemap, new RegExp("https://focusshift.app/affirmations/" + slug + "/"));
  pages.forEach(function (other) {
    if (other[0] === slug) return;
    assert.match(html, new RegExp("/affirmations/" + other[0] + "/"));
  });
});

const cantSleep = fs.readFileSync(path.join(__dirname, "cant-sleep", "index.html"), "utf8");
assert.match(cantSleep, /The Day Is Done/);
assert.doesNotMatch(cantSleep, /Release the Day/);
assert.doesNotMatch(cantSleep, /db254434-7019-43cf-9089-ec69be23ec8b/);
assert.match(cantSleep, /wind down/);

const testDay = fs.readFileSync(path.join(__dirname, "test-anxiety", "index.html"), "utf8");
assert.match(testDay, /group=anxiety/);
assert.match(testDay, /nerves/);
assert.match(testDay, /Before I Walk In/);
assert.match(testDay, /More for test day/);
assert.match(testDay, /Calm and Ready for My Test/);
assert.match(testDay, /Included with a plan/);
assert.match(testDay, /\/app\/\?track=10e9045d-7384-47c0-ba49-934de76370b7&utm_source=seo&utm_campaign=test-anxiety/);
assert.match(testDay, /\/app\/\?track=b9ce360b-bd7d-45fe-a267-fb93924d19c6&utm_source=seo&utm_campaign=test-anxiety/);

const appJs = fs.readFileSync(path.join(root, "app/app.js"), "utf8");
assert.match(appJs, /function pendingBrowseGroupSlug/);
assert.match(appJs, /function maybeOpenPendingBrowseGroup/);

console.log("affirmations.check.js: ok");
