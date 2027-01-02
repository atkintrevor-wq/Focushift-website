/**
 * Pure App Library search: tokenize, synonyms, typo tolerance, and ranking.
 * Browser: window.fsLibrarySearch. Node: module.exports.
 */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.fsLibrarySearch = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var FIELD_SCORE = {
    title: 100,
    tag: 80,
    synonym: 60,
    description: 40,
    script: 10,
  };

  var DEFAULT_STOP = {
    a: 1,
    an: 1,
    the: 1,
    for: 1,
    to: 1,
    of: 1,
    my: 1,
    me: 1,
    i: 1,
    im: 1,
    and: 1,
    or: 1,
    in: 1,
    on: 1,
    at: 1,
    with: 1,
    from: 1,
    this: 1,
    that: 1,
    how: 1,
    when: 1,
    feeling: 1,
    feel: 1,
    before: 1,
    affirmation: 1,
    affirmations: 1,
    positive: 1,
    daily: 1,
  };

  function foldApostrophes(text) {
    return String(text || "").replace(/[\u2018\u2019\u201B\u2032`´']/g, "");
  }

  function normalizeText(text) {
    return foldApostrophes(text)
      .toLowerCase()
      .replace(/[_/]+/g, " ")
      .replace(/-/g, " ")
      .replace(/[^a-z0-9\s]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function stopWordSet(synonyms) {
    var set = {};
    Object.keys(DEFAULT_STOP).forEach(function (word) {
      set[word] = 1;
    });
    ((synonyms && synonyms.stopWords) || []).forEach(function (word) {
      var key = normalizeText(word);
      if (key) set[key] = 1;
    });
    return set;
  }

  function tokenize(text, synonyms) {
    var stops = stopWordSet(synonyms);
    return normalizeText(text)
      .split(" ")
      .filter(function (token) {
        return token && !stops[token];
      });
  }

  function damerauLevenshtein(a, b) {
    a = String(a || "");
    b = String(b || "");
    if (a === b) return 0;
    var al = a.length;
    var bl = b.length;
    if (!al) return bl;
    if (!bl) return al;
    var prevPrev = [];
    var prev = [];
    var cur = [];
    var i;
    var j;
    for (j = 0; j <= bl; j++) prev[j] = j;
    for (i = 1; i <= al; i++) {
      cur[0] = i;
      for (j = 1; j <= bl; j++) {
        var cost = a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1;
        var next = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
        if (i > 1 && j > 1 && a.charAt(i - 1) === b.charAt(j - 2) && a.charAt(i - 2) === b.charAt(j - 1)) {
          next = Math.min(next, (prevPrev[j - 2] || 0) + 1);
        }
        cur[j] = next;
      }
      prevPrev = prev;
      prev = cur;
      cur = [];
    }
    return prev[bl];
  }

  function maxTypoDistance(token) {
    var n = String(token || "").length;
    if (n >= 8) return 2;
    if (n >= 4) return 1;
    return 0;
  }

  function tokensOf(text) {
    return normalizeText(text)
      .split(" ")
      .filter(Boolean);
  }

  function wholeWordOrPrefix(queryToken, fieldToken) {
    if (!queryToken || !fieldToken) return false;
    if (queryToken === fieldToken) return true;
    if (queryToken.length >= 5 && fieldToken.indexOf(queryToken) === 0) return true;
    return false;
  }

  function fieldHasToken(fieldTokens, queryToken) {
    var i;
    for (i = 0; i < fieldTokens.length; i++) {
      if (wholeWordOrPrefix(queryToken, fieldTokens[i])) return true;
    }
    return false;
  }

  function closestVocabToken(token, vocab, maxDist) {
    var best = "";
    var bestDist = maxDist + 1;
    (vocab || []).forEach(function (word) {
      if (!word || Math.abs(word.length - token.length) > maxDist) return;
      var dist = damerauLevenshtein(token, word);
      if (dist > 0 && dist < bestDist) {
        bestDist = dist;
        best = word;
      } else if (dist === bestDist && word.length > best.length) {
        best = word;
      }
    });
    return bestDist <= maxDist ? best : "";
  }

  function unique(list) {
    var seen = {};
    var out = [];
    (list || []).forEach(function (item) {
      var key = String(item || "");
      if (!key || seen[key]) return;
      seen[key] = true;
      out.push(key);
    });
    return out;
  }

  function labelForSlug(slug, synonyms, catalog) {
    if (catalog && typeof catalog.labelFor === "function") return catalog.labelFor(slug);
    var tag = synonyms && synonyms.tags && synonyms.tags[slug];
    return (tag && tag.label) || slug;
  }

  function phraseKey(text) {
    return normalizeText(text);
  }

  function lookupPhrase(query, synonyms) {
    var phrases = (synonyms && synonyms.phrases) || {};
    var key = phraseKey(query);
    if (phrases[key]) return phrases[key];
    var folded = phraseKey(foldApostrophes(query));
    if (phrases[folded]) return phrases[folded];
    var compact = key.replace(/\s+/g, " ");
    if (phrases[compact]) return phrases[compact];
    return null;
  }

  var tokenTagCache = typeof WeakMap === "function" ? new WeakMap() : null;

  function tokenTagIndex(synonyms) {
    if (tokenTagCache && synonyms && tokenTagCache.has(synonyms)) return tokenTagCache.get(synonyms);
    var index = {};
    function add(token, slug) {
      if (!token || !slug) return;
      if (!index[token]) index[token] = [];
      if (index[token].indexOf(slug) === -1) index[token].push(slug);
    }
    var phrases = (synonyms && synonyms.phrases) || {};
    Object.keys(phrases).forEach(function (phrase) {
      var tags = phrases[phrase].tags || [];
      var pTokens = tokenize(phrase, synonyms);
      if (pTokens.length === 1) {
        tags.forEach(function (slug) {
          add(pTokens[0], slug);
        });
      }
      add(normalizeText(phrase), null);
      tags.forEach(function (slug) {
        add(normalizeText(phrase), slug);
      });
    });
    var tagMap = (synonyms && synonyms.tags) || {};
    Object.keys(tagMap).forEach(function (slug) {
      add(slug, slug);
      add(slug.replace(/-/g, ""), slug);
      tokenize(slug.replace(/-/g, " "), synonyms).forEach(function (token) {
        add(token, slug);
      });
      (tagMap[slug].synonyms || []).forEach(function (phrase) {
        var pTokens = tokenize(phrase, synonyms);
        if (pTokens.length === 1) add(pTokens[0], slug);
        if (normalizeText(phrase) === pTokens[0] && pTokens.length === 1) add(pTokens[0], slug);
      });
    });
    if (tokenTagCache && synonyms) tokenTagCache.set(synonyms, index);
    return index;
  }

  function tagsForToken(token, synonyms) {
    var index = tokenTagIndex(synonyms);
    return (index[token] || []).slice();
  }

  function expandQuery(query, synonyms) {
    var phrase = lookupPhrase(query, synonyms);
    var tokens = tokenize(query, synonyms);
    var tags = [];
    var terms = [];
    if (phrase) {
      tags = tags.concat(phrase.tags || []);
      terms = terms.concat(phrase.terms || []);
    }
    tokens.forEach(function (token) {
      tags = tags.concat(tagsForToken(token, synonyms));
      var phraseHit = lookupPhrase(token, synonyms);
      if (phraseHit) {
        tags = tags.concat(phraseHit.tags || []);
        terms = terms.concat(phraseHit.terms || []);
      }
    });
    var joined = tokens.join(" ");
    var joinedHit = lookupPhrase(joined, synonyms);
    if (joinedHit) {
      tags = tags.concat(joinedHit.tags || []);
      terms = terms.concat(joinedHit.terms || []);
    }
    return {
      tokens: tokens,
      tags: unique(tags),
      terms: unique(terms.map(normalizeText).filter(Boolean)),
      phrase: phrase || joinedHit || null,
    };
  }

  function buildVocab(tracks, synonyms, catalog) {
    var vocab = [];
    ((synonyms && synonyms.suggestedSearches) || []).forEach(function (item) {
      vocab = vocab.concat(tokensOf(item));
    });
    Object.keys((synonyms && synonyms.phrases) || {}).forEach(function (phrase) {
      vocab = vocab.concat(tokensOf(phrase));
      ((synonyms.phrases[phrase].terms || [])).forEach(function (term) {
        vocab = vocab.concat(tokensOf(term));
      });
    });
    Object.keys((synonyms && synonyms.tags) || {}).forEach(function (slug) {
      vocab = vocab.concat(tokensOf(slug.replace(/-/g, " ")));
      vocab = vocab.concat(tokensOf(labelForSlug(slug, synonyms, catalog)));
      ((synonyms.tags[slug].synonyms || [])).forEach(function (syn) {
        vocab = vocab.concat(tokensOf(syn));
      });
    });
    (tracks || []).forEach(function (track) {
      vocab = vocab.concat(tokensOf(track.title));
      (track.browseTags || []).forEach(function (slug) {
        vocab = vocab.concat(tokensOf(String(slug).replace(/-/g, " ")));
        vocab = vocab.concat(tokensOf(labelForSlug(slug, synonyms, catalog)));
      });
    });
    return unique(vocab);
  }

  function correctTokens(tokens, vocab) {
    return (tokens || []).map(function (token) {
      if ((vocab || []).indexOf(token) !== -1) return token;
      var corrected = closestVocabToken(token, vocab, maxTypoDistance(token));
      return corrected || token;
    });
  }

  function trackTagSlugs(track) {
    return (track && track.browseTags) || [];
  }

  function trackMatchesTag(track, slug) {
    return trackTagSlugs(track).indexOf(slug) !== -1;
  }

  function scoreTrack(track, expanded, synonyms, catalog, vocab, mode) {
    var titleTokens = tokensOf(track.title);
    var descTokens = tokensOf(track.description);
    var scriptTokens = tokensOf(track.scriptText);
    var tagTokens = [];
    var labelTokens = [];
    trackTagSlugs(track).forEach(function (slug) {
      tagTokens = tagTokens.concat(tokensOf(String(slug).replace(/-/g, " ")));
      labelTokens = labelTokens.concat(tokensOf(labelForSlug(slug, synonyms, catalog)));
    });

    var queryTokens = expanded.correctedTokens || expanded.tokens;
    if (!queryTokens.length && !expanded.tags.length) return null;

    function tokenHitsField(token, fieldTokens) {
      return fieldHasToken(fieldTokens, token);
    }

    function tokenCovered(token) {
      if (tokenHitsField(token, titleTokens)) return true;
      if (tokenHitsField(token, tagTokens) || tokenHitsField(token, labelTokens)) return true;
      var mapped = tagsForToken(token, synonyms);
      if (mapped.some(function (slug) { return trackMatchesTag(track, slug); })) return true;
      if (expanded.tags.some(function (slug) { return trackMatchesTag(track, slug); }) && queryTokens.length <= 1) {
        return true;
      }
      if (tokenHitsField(token, descTokens)) return true;
      if (tokenHitsField(token, scriptTokens)) return true;
      var extra = expanded.terms || [];
      for (var i = 0; i < extra.length; i++) {
        var extraTokens = tokensOf(extra[i]);
        if (extraTokens.indexOf(token) !== -1) {
          if (mapped.some(function (slug) { return trackMatchesTag(track, slug); })) return true;
        }
      }
      return false;
    }

    var phraseTagHit = expanded.tags.some(function (slug) {
      return trackMatchesTag(track, slug);
    });

    var covered = queryTokens.filter(tokenCovered);
    var allCovered = queryTokens.length ? covered.length === queryTokens.length : phraseTagHit;
    var anyCovered = covered.length > 0 || phraseTagHit;
    if (mode === "and" && !allCovered && !(phraseTagHit && queryTokens.length <= 2)) return null;
    if (mode === "or" && !anyCovered) return null;
    if (!allCovered && !anyCovered) return null;
    if (mode === "and" && !allCovered && !phraseTagHit) return null;

    var best = 0;
    var bestField = "";
    function consider(score, field) {
      if (score > best) {
        best = score;
        bestField = field;
      }
    }

    queryTokens.forEach(function (token) {
      if (tokenHitsField(token, titleTokens)) consider(FIELD_SCORE.title, "title");
      if (tokenHitsField(token, tagTokens) || tokenHitsField(token, labelTokens)) {
        consider(FIELD_SCORE.tag, "tag");
      }
      if (tokenHitsField(token, descTokens)) consider(FIELD_SCORE.description, "description");
      if (tokenHitsField(token, scriptTokens)) consider(FIELD_SCORE.script, "script");
    });

    if (phraseTagHit) consider(FIELD_SCORE.synonym, "synonym");
    queryTokens.forEach(function (token) {
      var mapped = tagsForToken(token, synonyms);
      if (mapped.some(function (slug) { return trackMatchesTag(track, slug); })) {
        consider(FIELD_SCORE.synonym, "synonym");
      }
    });

    (expanded.terms || []).forEach(function (term) {
      var termTokens = tokensOf(term);
      termTokens.forEach(function (termToken) {
        if (termToken.length < 3) return;
        if (tokenHitsField(termToken, titleTokens)) consider(FIELD_SCORE.synonym + 8, "synonym");
        if (tokenHitsField(termToken, descTokens)) consider(FIELD_SCORE.synonym + 4, "synonym");
      });
    });

    if (!best && phraseTagHit) {
      best = FIELD_SCORE.synonym;
      bestField = "synonym";
    }
    if (!best) return null;

    var coverageBonus = covered.length * 3;
    var termBonus = 0;
    (expanded.terms || []).forEach(function (term) {
      tokensOf(term).forEach(function (termToken) {
        if (termToken.length < 3) return;
        if (tokenHitsField(termToken, titleTokens) || tokenHitsField(termToken, descTokens)) {
          termBonus += 6;
        }
      });
    });
    var primary = trackTagSlugs(track)[0];
    var primaryBonus = primary && expanded.tags.indexOf(primary) !== -1 ? 4 : 0;

    return {
      score: best + coverageBonus + termBonus + primaryBonus,
      field: bestField,
      covered: covered.length,
    };
  }

  function isFreeTrack(track) {
    return String((track && track.accessTier) || "").toLowerCase() === "free";
  }

  function searchTracks(tracks, query, options) {
    options = options || {};
    var synonyms = options.synonyms || {};
    var catalog = options.catalog || null;
    var raw = String(query || "").trim();
    if (!raw) return [];
    var expanded = expandQuery(raw, synonyms);
    var vocab = options.vocab || buildVocab(tracks, synonyms, catalog);
    expanded.correctedTokens = correctTokens(expanded.tokens, vocab);
    expanded.correctedTokens.forEach(function (token, idx) {
      if (token === expanded.tokens[idx]) return;
      var extra = lookupPhrase(token, synonyms);
      if (extra) {
        expanded.tags = unique(expanded.tags.concat(extra.tags || []));
        expanded.terms = unique(expanded.terms.concat((extra.terms || []).map(normalizeText)));
      }
      expanded.tags = unique(expanded.tags.concat(tagsForToken(token, synonyms)));
    });
    if (!expanded.correctedTokens.length && expanded.tags.length) {
      expanded.correctedTokens = expanded.tokens;
    }

    function collect(mode) {
      var hits = [];
      (tracks || []).forEach(function (track) {
        var scored = scoreTrack(track, expanded, synonyms, catalog, vocab, mode);
        if (!scored) return;
        hits.push({
          track: track,
          score: scored.score,
          field: scored.field,
          covered: scored.covered,
        });
      });
      return hits;
    }

    var hits = collect("and");
    var usedOr = false;
    if (!hits.length && expanded.correctedTokens.length > 1) {
      hits = collect("or");
      usedOr = true;
    }

    hits.sort(function (a, b) {
      if (options.freeFirst) {
        var af = isFreeTrack(a.track) ? 0 : 1;
        var bf = isFreeTrack(b.track) ? 0 : 1;
        if (af !== bf) return af - bf;
      }
      if (b.score !== a.score) return b.score - a.score;
      return String(a.track.title || "").localeCompare(String(b.track.title || ""), undefined, {
        sensitivity: "base",
      });
    });

    hits.usedOrFallback = usedOr;
    hits.expanded = expanded;
    return hits;
  }

  function suggestedTagsForQuery(query, synonyms) {
    return expandQuery(query, synonyms).tags;
  }

  return {
    FIELD_SCORE: FIELD_SCORE,
    normalizeText: normalizeText,
    tokenize: tokenize,
    damerauLevenshtein: damerauLevenshtein,
    expandQuery: expandQuery,
    searchTracks: searchTracks,
    suggestedTagsForQuery: suggestedTagsForQuery,
    buildVocab: buildVocab,
  };
});
