(function (global) {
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
  var HOME_CHIPS = ["anxiety", "big-moment", "morning", "bedtime", "confidence", "game-day", "burnout", "deep-focus"];
  var KNOWN = {};
  LENSES.forEach(function (lens) {
    lens.tags.forEach(function (tag) {
      KNOWN[tag.slug] = tag;
    });
  });

  function decodeTags(raw) {
    if (!Array.isArray(raw)) return [];
    var seen = {};
    var out = [];
    raw.forEach(function (value) {
      var slug = String(value || "").trim().toLowerCase();
      if (!slug || !KNOWN[slug] || seen[slug]) return;
      seen[slug] = true;
      out.push(slug);
    });
    return out;
  }

  function intValue(raw) {
    if (typeof raw === "number" && isFinite(raw)) return Math.floor(raw);
    if (typeof raw === "string" && raw.trim()) {
      var parsed = parseInt(raw, 10);
      return isFinite(parsed) ? parsed : 0;
    }
    return 0;
  }

  function decodeDuration(durationSec, durationSeconds) {
    var primary = intValue(durationSec);
    if (primary > 0) return primary;
    return Math.max(0, intValue(durationSeconds));
  }

  function usesBrowseTags(tracks) {
    return (tracks || []).some(function (track) {
      return track.browseTags && track.browseTags.length;
    });
  }

  function untaggedTracks(tracks) {
    return (tracks || []).filter(function (track) {
      return !track.browseTags || !track.browseTags.length;
    });
  }

  function showsLengthPills(tracks) {
    return (tracks || []).some(function (track) {
      return (track.durationSeconds || 0) > 0;
    });
  }

  function tiles(lens, tracks) {
    return lens.tags
      .map(function (tag) {
        var count = (tracks || []).filter(function (track) {
          return (track.browseTags || []).indexOf(tag.slug) !== -1;
        }).length;
        return count > 0 ? { tag: tag, trackCount: count } : null;
      })
      .filter(Boolean);
  }

  function tracksForTag(slug, tracks, length) {
    return (tracks || []).filter(function (track) {
      if ((track.browseTags || []).indexOf(slug) === -1) return false;
      if (!length) return true;
      var duration = track.durationSeconds || 0;
      if (duration <= 0) return false;
      if (length === "under-2") return duration < 120;
      if (length === "2-5") return duration >= 120 && duration <= 300;
      if (length === "over-5") return duration > 300;
      return true;
    });
  }

  function homeChips(tracks) {
    return HOME_CHIPS.filter(function (slug) {
      return (tracks || []).some(function (track) {
        return (track.browseTags || []).indexOf(slug) !== -1;
      });
    }).map(function (slug) {
      return KNOWN[slug];
    });
  }

  function timeOfDaySlug(date) {
    var when = date || new Date();
    var hour = when.getHours();
    var sunday = when.getDay() === 0;
    if (hour >= 5 && hour < 12) return sunday ? "sunday-reset" : "morning";
    if (hour >= 12 && hour < 17) return sunday ? "sunday-reset" : "midday-reset";
    return "bedtime";
  }

  function dayNumber(date) {
    var when = date || new Date();
    return Math.floor(Date.UTC(when.getFullYear(), when.getMonth(), when.getDate()) / 86400000);
  }

  function todaysPick(tracks, date, requireFreePlayable) {
    var playable = (tracks || []).filter(function (track) {
      if (!track.audioURL) return false;
      if (requireFreePlayable) return String(track.accessTier || "").toLowerCase() === "free";
      return true;
    });
    if (!playable.length) return null;
    var slot = timeOfDaySlug(date);
    var slotted = playable.filter(function (track) {
      return (track.browseTags || []).indexOf(slot) !== -1;
    });
    var pool = (slotted.length ? slotted : playable).slice().sort(function (a, b) {
      return String(a.id).localeCompare(String(b.id));
    });
    return pool[Math.abs(dayNumber(date)) % pool.length];
  }

  function forYou(tracks, recentIds, limit) {
    var max = limit || 8;
    var byId = {};
    (tracks || []).forEach(function (track) {
      byId[track.id] = track;
    });
    var picked = [];
    var seen = {};
    (recentIds || []).forEach(function (id) {
      var track = byId[id];
      if (!track || seen[track.id] || picked.length >= max) return;
      seen[track.id] = true;
      picked.push(track);
    });
    var categories = {};
    picked.forEach(function (track) {
      categories[track.categoryID] = true;
    });
    if (picked.length) {
      (tracks || [])
        .slice()
        .sort(function (a, b) {
          return String(a.title).localeCompare(String(b.title));
        })
        .forEach(function (track) {
          if (picked.length >= max || seen[track.id] || !categories[track.categoryID]) return;
          seen[track.id] = true;
          picked.push(track);
        });
      return picked;
    }
    return (tracks || [])
      .slice()
      .sort(function (a, b) {
        return String(a.title).localeCompare(String(b.title));
      })
      .slice(0, max);
  }

  function label(slug) {
    return (KNOWN[slug] && KNOWN[slug].label) || slug;
  }

  global.BrowseCatalog = {
    lenses: LENSES,
    homeChipSlugs: HOME_CHIPS,
    decodeTags: decodeTags,
    decodeDuration: decodeDuration,
    usesBrowseTags: usesBrowseTags,
    untaggedTracks: untaggedTracks,
    showsLengthPills: showsLengthPills,
    tiles: tiles,
    tracksForTag: tracksForTag,
    homeChips: homeChips,
    timeOfDaySlug: timeOfDaySlug,
    todaysPick: todaysPick,
    forYou: forYou,
    label: label,
  };
})(typeof window !== "undefined" ? window : global);
