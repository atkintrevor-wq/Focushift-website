/**
 * Browse tag mapping, empty-group hiding, and free-first ordering.
 *
 *   node app/browse-catalog.check.js
 */
"use strict";

const assert = require("node:assert/strict");
const catalog = require("./browse-catalog.js");

assert.equal(catalog.labelFor("game-day"), "Game Day & Competition");
assert.equal(catalog.labelFor("anxiety"), "Calm Anxiety & Overthinking");
assert.equal(catalog.labelFor("confidence"), "Everyday Confidence & Self-Trust");
assert.equal(catalog.labelFor("morning"), "Morning Intention");
assert.equal(catalog.LENSES.map((lens) => lens.label).join("|"), "Moments|Moods|Goals|Time of Day");

assert.deepEqual(catalog.decodeTags(["Morning", "morning", "nope", "bedtime", ""]), ["morning", "bedtime"]);
assert.deepEqual(catalog.decodeTags(null), []);

const tracks = [
  { id: "b", title: "Paid Morning", accessTier: "paid", audioURL: "p", browseTags: ["morning"] },
  { id: "a", title: "Free Morning", accessTier: "free", audioURL: "f", browseTags: ["morning", "confidence"] },
  { id: "c", title: "Free Bedtime", accessTier: "free", audioURL: "f2", browseTags: ["bedtime"] },
];

const morning = catalog.sortFreeFirst(catalog.tracksForSlug(tracks, "morning"));
assert.deepEqual(
  morning.map((track) => track.id),
  ["a", "b"]
);

const lenses = catalog.visibleLenses(tracks);
assert.equal(lenses.some((lens) => lens.id === "moods"), false);
assert.deepEqual(
  lenses.find((lens) => lens.id === "time-of-day").tiles.map((tile) => tile.tag.slug),
  ["morning", "bedtime"]
);
assert.equal(
  lenses.find((lens) => lens.id === "goals").tiles[0].tag.slug,
  "confidence"
);

const chips = catalog.homeChips(tracks).map((tag) => tag.slug);
assert.deepEqual(chips, ["morning", "bedtime", "confidence"]);

const pick = catalog.todaysPick(tracks, new Date("2027-01-02T08:00:00"), true);
assert.equal(pick.accessTier, "free");
assert.equal(pick.browseTags.indexOf("morning") !== -1, true);

console.log("browse-catalog.check.js: ok");
