/**
 * App Library search: tags, synonyms, typos, ranking, and word boundaries.
 *
 *   node app/library-search.check.js
 */
"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const search = require("./library-search.js");
const catalog = require("./browse-catalog.js");

const synonyms = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "shared", "search-synonyms.json"), "utf8"));

const tracks = [
  {
    id: "sleep-night",
    title: "Returning to Sleep in the Night",
    description: "",
    scriptText: "Settle back into rest.",
    browseTags: ["cant-sleep", "bedtime"],
    accessTier: "paid",
  },
  {
    id: "cant-sleep-shift",
    title: "Peaceful Daytime Sleep After Shifts",
    description: "Wind down after an overnight shift.",
    scriptText: "",
    browseTags: ["cant-sleep", "burnout"],
    accessTier: "paid",
  },
  {
    id: "bedtime-free",
    title: "The Day Is Done",
    description: "",
    scriptText: "The day is done.",
    browseTags: ["bedtime"],
    accessTier: "free",
  },
  {
    id: "anxiety-quiet",
    title: "Quieting Anxiety",
    description: "Calm anxious thoughts.",
    scriptText: "",
    browseTags: ["anxiety"],
    accessTier: "paid",
  },
  {
    id: "anxiety-free",
    title: "Let the Weather Pass",
    description: "",
    scriptText: "Let the weather pass.",
    browseTags: ["anxiety"],
    accessTier: "free",
  },
  {
    id: "overthinking",
    title: "Quietening an Overthinking Mind",
    description: "",
    scriptText: "",
    browseTags: ["anxiety"],
    accessTier: "paid",
  },
  {
    id: "work-pressure",
    title: "Keeping My Cool Under Pressure",
    description: "Keep your cool under pressure.",
    scriptText: "",
    browseTags: ["pressure-reset", "career-focus"],
    accessTier: "paid",
  },
  {
    id: "career",
    title: "Career Momentum",
    description: "Step up, lead, and claim professional success.",
    scriptText: "",
    browseTags: ["career-focus"],
    accessTier: "paid",
  },
  {
    id: "game-nerves",
    title: "Calm Before the Whistle",
    description: "Settle your nerves before you compete.",
    scriptText: "",
    browseTags: ["game-day"],
    accessTier: "paid",
  },
  {
    id: "game-free",
    title: "Next Play",
    description: "",
    scriptText: "",
    browseTags: ["bounce-back", "game-day"],
    accessTier: "free",
  },
  {
    id: "example-team",
    title: "Leading My Team by Example",
    description: "Lead your team by example.",
    scriptText: "Lead by example.",
    browseTags: ["teamwork", "career-focus"],
    accessTier: "paid",
  },
  {
    id: "contest-script",
    title: "Competing With Joy and Passion",
    description: "Compete with joy.",
    scriptText: "This is a contest of character and a testament to joy.",
    browseTags: ["game-day", "joy"],
    accessTier: "paid",
  },
  {
    id: "exam-track",
    title: "Steady Before the Exam",
    description: "Settle in before a test.",
    scriptText: "",
    browseTags: ["exam", "big-moment"],
    accessTier: "paid",
  },
  {
    id: "parenting",
    title: "Resting Between Rounds of Caregiving",
    description: "Recharge while caring for a child.",
    scriptText: "",
    browseTags: ["parenting", "burnout"],
    accessTier: "paid",
  },
  {
    id: "grief",
    title: "Comforting Bedtime After a Loss",
    description: "Find gentle comfort at bedtime while grieving someone you love.",
    scriptText: "",
    browseTags: ["bedtime", "bounce-back"],
    accessTier: "paid",
  },
  {
    id: "sports-comeback",
    title: "Bounce Back Strong",
    description: "Come back after a tough game.",
    scriptText: "",
    browseTags: ["bounce-back", "game-day"],
    accessTier: "paid",
  },
  {
    id: "burnout",
    title: "Lifting a Heavy Mood",
    description: "",
    scriptText: "You can contest the heavy feeling.",
    browseTags: ["burnout"],
    accessTier: "paid",
  },
  {
    id: "confidence",
    title: "Believing in My Own Abilities",
    description: "Believe in your own abilities.",
    scriptText: "",
    browseTags: ["confidence"],
    accessTier: "free",
  },
  {
    id: "self-worth",
    title: "Worthy Without Proving It",
    description: "",
    scriptText: "",
    browseTags: ["self-doubt", "identity"],
    accessTier: "paid",
  },
  {
    id: "interview",
    title: "Before I Walk In",
    description: "",
    scriptText: "",
    browseTags: ["big-moment", "confidence"],
    accessTier: "free",
  },
  {
    id: "speaking",
    title: "Speaking Up With Confidence",
    description: "Speak with a steady voice.",
    scriptText: "",
    browseTags: ["big-moment", "confidence"],
    accessTier: "paid",
  },
  {
    id: "breakup",
    title: "Healing and Moving Forward",
    description: "",
    scriptText: "",
    browseTags: ["bounce-back", "love-family", "burnout"],
    accessTier: "paid",
  },
  {
    id: "screens",
    title: "Enjoying a Break From Screens",
    description: "Step away from notifications.",
    scriptText: "",
    browseTags: ["midday-reset", "pressure-reset"],
    accessTier: "paid",
  },
  {
    id: "lonely",
    title: "Finding Connection in Lonely Moments",
    description: "Turn feelings of loneliness into connection.",
    scriptText: "",
    browseTags: ["social", "burnout"],
    accessTier: "paid",
  },
  {
    id: "focus",
    title: "Making Space for Deep Work",
    description: "",
    scriptText: "",
    browseTags: ["deep-focus", "career-focus"],
    accessTier: "paid",
  },
];

function run(query, extra) {
  return search.searchTracks(tracks, query, Object.assign({ synonyms: synonyms, catalog: catalog }, extra || {}));
}

function ids(results) {
  return results.map(function (row) {
    return row.track.id;
  });
}

function titles(results) {
  return results.map(function (row) {
    return row.track.title;
  });
}

assert.equal(search.normalizeText("Can’t Sleep"), "cant sleep");
assert.equal(search.normalizeText("self-worth"), "self worth");
assert.deepEqual(search.tokenize("nervous before a game", synonyms), ["nervous", "game"]);
assert.equal(search.damerauLevenshtein("anixety", "anxiety"), 1);
assert.equal(search.damerauLevenshtein("sleap", "sleep"), 1);
assert.ok(search.damerauLevenshtein("confidance", "confidence") <= 2);

const cantSleep = run("can't sleep");
assert.ok(ids(cantSleep).includes("sleep-night"), "can't sleep should find cant-sleep tracks");
assert.ok(ids(cantSleep).includes("cant-sleep-shift"));

const cantSleepPlain = run("cant sleep");
assert.ok(ids(cantSleepPlain).includes("sleep-night"));

const curly = run("can’t sleep");
assert.ok(ids(curly).includes("sleep-night"));

const insomnia = run("insomnia");
assert.ok(ids(insomnia).includes("sleep-night"), "insomnia should map to cant-sleep");

const anxiety = run("anxiety");
assert.ok(ids(anxiety).includes("anxiety-quiet"));
assert.ok(ids(anxiety).includes("anxiety-free"));
assert.equal(anxiety[0].track.id, "anxiety-quiet", "title hit should rank above tag-only anxiety tracks");

const typoAnxiety = run("anixety");
assert.ok(ids(typoAnxiety).includes("anxiety-quiet"), "anixety should correct to anxiety");

const overthinking = run("overthinking");
assert.ok(ids(overthinking).includes("overthinking"));

const workStress = run("work stress");
assert.ok(ids(workStress).includes("work-pressure") || ids(workStress).includes("career"));

const nervousGame = run("nervous before game");
assert.ok(ids(nervousGame).includes("game-nerves"), "nervous before game should find game-day tracks");

const testQuery = run("test");
assert.equal(
  titles(testQuery).some(function (title) {
    return /contest|testament/i.test(title);
  }),
  false
);
assert.equal(ids(testQuery).includes("contest-script"), false, "test must not match contest/testament in script or title");
assert.ok(ids(testQuery).includes("exam-track"), "test should map to exam tracks");

const examQuery = run("exam");
assert.equal(ids(examQuery).includes("example-team"), false, "exam must not match example");
assert.ok(ids(examQuery).includes("exam-track"));

const kids = run("kids");
assert.ok(ids(kids).includes("parenting"));

const parenting = run("parenting");
assert.ok(ids(parenting).includes("parenting"));

const grief = run("grief");
assert.ok(ids(grief).includes("grief"), "grief should find the loss track");
assert.equal(grief[0].track.id, "grief", "grief should rank the loss track above sports comebacks");

const tired = run("tired");
assert.ok(ids(tired).includes("burnout") || ids(tired).includes("parenting"));

const burnout = run("burnout");
assert.ok(ids(burnout).includes("burnout"));

const confidance = run("confidance");
assert.ok(ids(confidance).includes("confidence") || ids(confidance).includes("speaking"));

const selfWorth = run("self worth");
assert.ok(ids(selfWorth).includes("confidence") || ids(selfWorth).includes("self-worth"));

const interview = run("interview");
assert.ok(ids(interview).includes("interview"));

const speaking = run("public speaking");
assert.ok(ids(speaking).includes("speaking") || ids(speaking).includes("interview"));

const breakup = run("breakup");
assert.ok(ids(breakup).includes("breakup"));
assert.equal(ids(breakup).includes("screens"), false, "breakup must not match Break From Screens");

const lonely = run("lonely");
assert.ok(ids(lonely).includes("lonely"));

const sleap = run("sleap");
assert.ok(ids(sleap).includes("sleep-night") || ids(sleap).includes("bedtime-free"));

const guestAnxiety = run("anxiety", { freeFirst: true });
assert.equal(guestAnxiety[0].track.accessTier, "free", "free and guest users should see free matches first");
assert.ok(
  guestAnxiety.some(function (row) {
    return row.track.accessTier === "paid";
  }),
  "paid matches should still appear for free users"
);

const specTags = [];
Object.keys(synonyms.tags).forEach(function (slug) {
  specTags.push(slug);
});
Object.keys(synonyms.phrases).forEach(function (phrase) {
  (synonyms.phrases[phrase].tags || []).forEach(function (slug) {
    assert.ok(specTags.indexOf(slug) !== -1, "phrase " + phrase + " maps to unknown tag " + slug);
  });
});

console.log("library-search.check.js: ok");
console.log("sample top hits:");
[
  "can't sleep",
  "insomnia",
  "anxiety",
  "anixety",
  "work stress",
  "nervous before game",
  "test",
  "exam",
  "grief",
  "breakup",
].forEach(function (query) {
  const top = run(query)
    .slice(0, 3)
    .map(function (row) {
      return row.track.title;
    });
  console.log("  " + query + " -> " + (top.join(" | ") || "(none)"));
});
