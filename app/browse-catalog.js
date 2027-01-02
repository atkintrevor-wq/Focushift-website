/**
 * Browse groups for premadeAudio.browseTags.
 * Labels and home chips match iOS BrowseCatalog / shared/browse-tags.json
 * on FocuShift branch cursor/premade-first-home-651c.
 */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.fsBrowseCatalog = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var HOME_CHIP_SLUGS = [
    "anxiety",
    "big-moment",
    "morning",
    "bedtime",
    "confidence",
    "game-day",
    "burnout",
    "deep-focus",
  ];

  var LENSES = [
    {
      id: "moments",
      label: "Moments",
      tags: [
        { slug: "workout", label: "Workout, Walk & Practice" },
        { slug: "game-day", label: "Game Day & Competition" },
        { slug: "social", label: "Social Ease & Connection" },
        { slug: "bounce-back", label: "Bouncing Back & Comebacks" },
        { slug: "boundaries", label: "Boundaries & Tough Conversations" },
        { slug: "big-moment", label: "Before a Big Moment" },
        { slug: "cant-sleep", label: "Can't Sleep / Middle of the Night" },
        { slug: "commute", label: "Commute & Driving Reset" },
        { slug: "exam", label: "Before an Exam or Test" },
        { slug: "deep-focus", label: "Deep Focus / Work Sprint" },
        { slug: "parenting", label: "Parenting Patience & Stress" },
      ],
    },
    {
      id: "moods",
      label: "Moods",
      tags: [
        { slug: "self-doubt", label: "Drop Self-Doubt & Comparison" },
        { slug: "pressure-reset", label: "Reset Under Pressure" },
        { slug: "joy", label: "Joy, Gratitude & Play" },
        { slug: "anxiety", label: "Calm Anxiety & Overthinking" },
        { slug: "burnout", label: "Heavy Mood & Burnout" },
      ],
    },
    {
      id: "goals",
      label: "Goals",
      tags: [
        { slug: "identity", label: "Identity, Purpose & Values" },
        { slug: "body-health", label: "Body Respect & Daily Health" },
        { slug: "career-focus", label: "Career, Focus & Leadership" },
        { slug: "love-family", label: "Love, Partnership & Family" },
        { slug: "confidence", label: "Everyday Confidence & Self-Trust" },
        { slug: "money", label: "Money Calm & Financial Habits" },
        { slug: "fresh-start", label: "Fresh Starts & New Chapters" },
        { slug: "teamwork", label: "Teamwork & Coaching Mindset" },
      ],
    },
    {
      id: "time-of-day",
      label: "Time of Day",
      tags: [
        { slug: "morning", label: "Morning Intention" },
        { slug: "midday-reset", label: "Midday Reset & Nap" },
        { slug: "bedtime", label: "Bedtime Wind-Down" },
        { slug: "sunday-reset", label: "Sunday Reset & Weekly Focus" },
      ],
    },
  ];

  function tagMap() {
    var map = {};
    LENSES.forEach(function (lens) {
      lens.tags.forEach(function (tag) {
        map[tag.slug] = tag;
      });
    });
    return map;
  }

  var TAGS = tagMap();

  function decodeTags(raw) {
    var values = Array.isArray(raw) ? raw : [];
    var seen = {};
    var out = [];
    values.forEach(function (value) {
      var slug = String(value == null ? "" : value)
        .trim()
        .toLowerCase();
      if (!slug || !TAGS[slug] || seen[slug]) return;
      seen[slug] = true;
      out.push(slug);
    });
    return out;
  }

  function labelFor(slug) {
    return (TAGS[slug] && TAGS[slug].label) || slug;
  }

  function tracksForSlug(tracks, slug) {
    return (tracks || []).filter(function (track) {
      return (track.browseTags || []).indexOf(slug) !== -1;
    });
  }

  function sortFreeFirst(tracks) {
    return (tracks || []).slice().sort(function (a, b) {
      var af = String(a.accessTier || "").toLowerCase() === "free" ? 0 : 1;
      var bf = String(b.accessTier || "").toLowerCase() === "free" ? 0 : 1;
      if (af !== bf) return af - bf;
      return String(a.title || "").localeCompare(String(b.title || ""), undefined, { sensitivity: "base" });
    });
  }

  function tilesForLens(lens, tracks) {
    return (lens.tags || [])
      .map(function (tag) {
        var count = tracksForSlug(tracks, tag.slug).length;
        return { tag: tag, trackCount: count };
      })
      .filter(function (tile) {
        return tile.trackCount > 0;
      });
  }

  function visibleLenses(tracks) {
    return LENSES.map(function (lens) {
      return { id: lens.id, label: lens.label, tiles: tilesForLens(lens, tracks) };
    }).filter(function (lens) {
      return lens.tiles.length > 0;
    });
  }

  function homeChips(tracks) {
    return HOME_CHIP_SLUGS.map(function (slug) {
      return TAGS[slug];
    }).filter(function (tag) {
      return tag && tracksForSlug(tracks, tag.slug).length > 0;
    });
  }

  function timeOfDaySlug(date) {
    date = date || new Date();
    var hour = date.getHours();
    var sunday = date.getDay() === 0;
    if (hour >= 5 && hour < 12) return sunday ? "sunday-reset" : "morning";
    if (hour >= 12 && hour < 17) return sunday ? "sunday-reset" : "midday-reset";
    return "bedtime";
  }

  function dayOrdinal(date) {
    var start = new Date(date.getFullYear(), 0, 0);
    return Math.floor((date - start) / 86400000);
  }

  function todaysPick(tracks, date, requireFreePlayable) {
    date = date || new Date();
    var playable = (tracks || []).filter(function (track) {
      if (!track || !track.audioURL) return false;
      if (requireFreePlayable) return String(track.accessTier || "").toLowerCase() === "free";
      return true;
    });
    if (!playable.length) return null;
    var slot = timeOfDaySlug(date);
    var slotted = playable.filter(function (track) {
      return (track.browseTags || []).indexOf(slot) !== -1;
    });
    var pool = (slotted.length ? slotted : playable).slice().sort(function (a, b) {
      return String(a.id || "").localeCompare(String(b.id || ""));
    });
    return pool[Math.abs(dayOrdinal(date)) % pool.length];
  }

  return {
    HOME_CHIP_SLUGS: HOME_CHIP_SLUGS,
    LENSES: LENSES,
    decodeTags: decodeTags,
    labelFor: labelFor,
    tracksForSlug: tracksForSlug,
    sortFreeFirst: sortFreeFirst,
    visibleLenses: visibleLenses,
    homeChips: homeChips,
    timeOfDaySlug: timeOfDaySlug,
    todaysPick: todaysPick,
  };
});
