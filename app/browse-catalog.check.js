var assert = require("assert");
require("./browse-catalog.js");
var BrowseCatalog = global.BrowseCatalog;

assert.deepStrictEqual(
  BrowseCatalog.lenses.map(function (lens) { return lens.id; }),
  ["moments", "moods", "goals", "time-of-day"]
);
assert.strictEqual(BrowseCatalog.label("workout"), "Workout, Walk & Practice");
assert.deepStrictEqual(BrowseCatalog.decodeTags(null), []);
assert.deepStrictEqual(BrowseCatalog.decodeTags(["anxiety", "nope", "morning"]), ["anxiety", "morning"]);

var tracks = [
  { id: "a", title: "A", categoryID: "confidence", browseTags: ["anxiety", "morning"], accessTier: "free", audioURL: "a.mp3", durationSeconds: 90 },
  { id: "b", title: "B", categoryID: "confidence", browseTags: ["anxiety"], accessTier: "free", audioURL: "b.mp3", durationSeconds: 0 },
  { id: "c", title: "C", categoryID: "sleep-rest", browseTags: ["bedtime"], accessTier: "paid", audioURL: "c.mp3", durationSeconds: 360 },
];
var moods = BrowseCatalog.lenses.filter(function (lens) { return lens.id === "moods"; })[0];
var tiles = BrowseCatalog.tiles(moods, tracks);
assert.deepStrictEqual(tiles.map(function (tile) { return tile.tag.slug; }), ["anxiety"]);
assert.strictEqual(tiles[0].trackCount, 2);
assert.strictEqual(BrowseCatalog.usesBrowseTags([{ browseTags: [] }]), false);
assert.strictEqual(BrowseCatalog.usesBrowseTags(tracks), true);
assert.deepStrictEqual(
  BrowseCatalog.untaggedTracks(tracks.concat([{ id: "plain", browseTags: [] }])).map(function (track) { return track.id; }),
  ["plain"]
);
assert.strictEqual(BrowseCatalog.showsLengthPills(tracks), true);
assert.deepStrictEqual(
  BrowseCatalog.tracksForTag("anxiety", tracks, "under-2").map(function (track) { return track.id; }),
  ["a"]
);

var morning = new Date(2027, 0, 4, 8, 0, 0);
var pick = BrowseCatalog.todaysPick(tracks, morning, true);
assert.ok(pick);
assert.ok(pick.browseTags.indexOf("morning") !== -1);
assert.strictEqual(pick.accessTier, "free");
assert.strictEqual(BrowseCatalog.todaysPick(tracks, morning, true).id, pick.id);
assert.strictEqual(BrowseCatalog.timeOfDaySlug(new Date(2027, 0, 3, 9, 0, 0)), "sunday-reset");
assert.strictEqual(BrowseCatalog.timeOfDaySlug(new Date(2027, 0, 4, 13, 0, 0)), "midday-reset");
assert.strictEqual(BrowseCatalog.timeOfDaySlug(new Date(2027, 0, 4, 22, 0, 0)), "bedtime");

var forYou = BrowseCatalog.forYou(tracks, ["a"], 8);
assert.strictEqual(forYou[0].id, "a");
assert.ok(forYou.some(function (track) { return track.id === "b"; }));
assert.ok(!forYou.some(function (track) { return track.id === "c"; }));

console.log("browse-catalog.check.js passed");
