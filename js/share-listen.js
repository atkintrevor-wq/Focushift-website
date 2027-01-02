(function () {
  "use strict";

  var APP_STORE_URL = "https://apps.apple.com/app/id6759357294";
  var PLAY_STORE_BASE = "https://play.google.com/store/apps/details?id=com.focushift.app";
  var PENDING_SHARE_TOKEN_KEY = "fs_pendingShareInviteToken";

  var audioEl = document.getElementById("share-audio");
  var playBtn = document.getElementById("share-play");
  var pauseBtn = document.getElementById("share-pause");
  var stopBtn = document.getElementById("share-stop");
  var progressEl = document.getElementById("share-progress");
  var timeCurEl = document.getElementById("share-time-cur");
  var timeDurEl = document.getElementById("share-time-dur");
  var playerWrap = document.getElementById("share-player");
  var signInWrap = document.getElementById("share-signin");
  var seeking = false;
  var publicShare = null;
  var shareToken = "";

  function readToken() {
    var parts = location.pathname.split("/").filter(Boolean);
    var fromPath = parts[0] === "s" && parts[1] ? decodeURIComponent(parts[1]) : "";
    var fromQuery = "";
    try {
      fromQuery = new URLSearchParams(location.search).get("share") || "";
    } catch (_e) {}
    return String(fromQuery || fromPath || "").trim();
  }

  function persistToken(token) {
    try {
      if (token) localStorage.setItem(PENDING_SHARE_TOKEN_KEY, token);
    } catch (_e) {}
  }

  function playStoreUrl(token) {
    if (!token) return PLAY_STORE_BASE;
    return PLAY_STORE_BASE + "&referrer=" + encodeURIComponent("share=" + token);
  }

  function loginUrl(token) {
    if (!token) return "/login/";
    return "/login/?next=" + encodeURIComponent("/app/?share=" + encodeURIComponent(token));
  }

  function appClaimUrl(token) {
    if (!token) return "/app/";
    return "/app/?share=" + encodeURIComponent(token);
  }

  function formatTime(sec) {
    var n = Math.max(0, Math.floor(Number(sec) || 0));
    var m = Math.floor(n / 60);
    var s = n % 60;
    return m + ":" + (s < 10 ? "0" : "") + s;
  }

  function setText(id, text) {
    var el = document.getElementById(id);
    if (el) el.textContent = text;
  }

  function isIOS() {
    return /iPhone|iPad|iPod/i.test(navigator.userAgent || "");
  }

  function isAndroid() {
    return /Android/i.test(navigator.userAgent || "");
  }

  function functionsClient() {
    if (typeof firebase === "undefined" || typeof firebase.functions !== "function") return null;
    try {
      return firebase.app().functions("us-central1");
    } catch (_e) {
      try {
        return firebase.functions();
      } catch (_e2) {
        return null;
      }
    }
  }

  function callShareFn(name, payload) {
    var fns = functionsClient();
    if (!fns) return Promise.reject(new Error("functions-unavailable"));
    var call = fns.httpsCallable(name)(payload).then(function (res) {
      return (res && res.data) || {};
    });
    var timeout = new Promise(function (_resolve, reject) {
      setTimeout(function () {
        reject(new Error("functions-unavailable"));
      }, 8000);
    });
    return Promise.race([call, timeout]);
  }

  function isMissingFunction(err) {
    var code = (err && err.code && String(err.code)) || "";
    var msg = (err && err.message && String(err.message).toLowerCase()) || "";
    return (
      code === "functions/not-found" ||
      code === "functions/unavailable" ||
      msg.indexOf("not-found") >= 0 ||
      msg.indexOf("functions-unavailable") >= 0
    );
  }

  function applyMeta(title) {
    var clean = String(title || "").trim();
    if (!clean) return;
    document.title = clean + " — Focus Shift";
    var desc = "Tap to listen to this Focus Shift track.";
    [
      ['meta[name="description"]', desc],
      ['meta[property="og:title"]', clean],
      ['meta[property="og:description"]', desc],
      ['meta[name="twitter:title"]', clean],
      ['meta[name="twitter:description"]', desc],
    ].forEach(function (pair) {
      var el = document.querySelector(pair[0]);
      if (el) el.setAttribute("content", pair[1]);
    });
  }

  function showPlayer(audioUrl, durationSec) {
    if (!audioUrl || !playerWrap || !audioEl) return;
    playerWrap.hidden = false;
    if (signInWrap) signInWrap.hidden = true;
    audioEl.src = audioUrl;
    if (durationSec && Number(durationSec) > 0 && timeDurEl) {
      timeDurEl.textContent = formatTime(durationSec);
    }
  }

  function showSignInPrompt(copy) {
    if (playerWrap) playerWrap.hidden = true;
    if (!signInWrap) return;
    signInWrap.hidden = false;
    var copyEl = document.getElementById("share-signin-copy");
    if (copyEl) {
      if (copy) {
        copyEl.hidden = false;
        copyEl.textContent = copy;
      } else {
        copyEl.hidden = true;
        copyEl.textContent = "";
      }
    }
    var btn = document.getElementById("share-signin-btn");
    if (btn) btn.href = loginUrl(shareToken);
  }

  function updateTransport() {
    if (!audioEl) return;
    var playing = !audioEl.paused && !audioEl.ended;
    if (playBtn) {
      playBtn.hidden = playing;
      playBtn.textContent = "Play";
      playBtn.setAttribute("aria-label", "Play");
    }
    if (pauseBtn) pauseBtn.hidden = !playing;
    if (!seeking && progressEl && audioEl.duration && isFinite(audioEl.duration) && audioEl.duration > 0) {
      progressEl.value = String(Math.round((audioEl.currentTime / audioEl.duration) * 1000));
    }
    if (timeCurEl) timeCurEl.textContent = formatTime(audioEl.currentTime || 0);
    if (timeDurEl && audioEl.duration && isFinite(audioEl.duration)) {
      timeDurEl.textContent = formatTime(audioEl.duration);
    }
  }

  function bindPlayer() {
    if (!audioEl) return;
    if (playBtn) {
      playBtn.addEventListener("click", function () {
        audioEl.play().catch(function () {});
      });
    }
    if (pauseBtn) {
      pauseBtn.addEventListener("click", function () {
        audioEl.pause();
      });
    }
    if (stopBtn) {
      stopBtn.addEventListener("click", function () {
        audioEl.pause();
        try {
          audioEl.currentTime = 0;
        } catch (_e) {}
        updateTransport();
      });
    }
    if (progressEl) {
      progressEl.addEventListener("input", function () {
        seeking = true;
        if (audioEl.duration && isFinite(audioEl.duration)) {
          var next = (Number(progressEl.value) / 1000) * audioEl.duration;
          if (timeCurEl) timeCurEl.textContent = formatTime(next);
        }
      });
      progressEl.addEventListener("change", function () {
        if (audioEl.duration && isFinite(audioEl.duration)) {
          audioEl.currentTime = (Number(progressEl.value) / 1000) * audioEl.duration;
        }
        seeking = false;
        updateTransport();
      });
    }
    ["play", "pause", "ended", "timeupdate", "loadedmetadata"].forEach(function (evt) {
      audioEl.addEventListener(evt, updateTransport);
    });
  }

  function detectOpenInApp(token) {
    var btn = document.getElementById("share-open-app");
    if (!btn || !token) return;
    var deep = "focushift://s/" + encodeURIComponent(token);
    btn.href = deep;

    function show() {
      btn.hidden = false;
    }

    if (isAndroid() && navigator.getInstalledRelatedApps) {
      navigator
        .getInstalledRelatedApps()
        .then(function (apps) {
          var found = (apps || []).some(function (app) {
            return app && (app.id === "com.focushift.app" || app.platform === "play");
          });
          if (found) show();
        })
        .catch(function () {});
      return;
    }

    // iOS has no install check like Android. If this page is showing, Universal
    // Links did not open the app, so keep Open in app hidden and use App Store.
  }

  function wireStoreLinks(token) {
    var saveBtn = document.getElementById("share-save");
    var playBtnStore = document.getElementById("share-play-store");
    var appStoreBtn = document.getElementById("share-app-store");
    if (appStoreBtn) appStoreBtn.href = APP_STORE_URL;
    if (playBtnStore) playBtnStore.href = playStoreUrl(token);
    if (!saveBtn) return;

    function setSaveHref(user) {
      var signedIn = !!(user && !user.isAnonymous);
      saveBtn.href = signedIn ? appClaimUrl(token) : loginUrl(token);
    }

    setSaveHref(null);
    var signInBtn = document.getElementById("share-signin-btn");
    if (signInBtn) signInBtn.href = loginUrl(token);
    if (typeof firebase !== "undefined" && firebase.auth) {
      firebase.auth().onAuthStateChanged(setSaveHref);
    }
  }

  function applyPublicShare(data) {
    publicShare = data || {};
    var title = String(publicShare.title || "").trim() || "A track was shared with you";
    var sender = String(publicShare.senderName || "").trim();
    setText("share-title", title);
    applyMeta(publicShare.title);
    var senderEl = document.getElementById("share-sender");
    if (senderEl) {
      if (sender) {
        senderEl.hidden = false;
        senderEl.textContent = "Shared by " + sender;
      } else {
        senderEl.hidden = true;
      }
    }
    var requireSignIn = publicShare.requireSignIn === true;
    var audioUrl = String(publicShare.audioUrl || publicShare.audioURL || "").trim();
    if (requireSignIn) {
      setText("share-lead", "Sign in to listen to this track.");
      var user = firebase.auth && firebase.auth().currentUser;
      if (user && !user.isAnonymous) {
        return callShareFn("getSharedAudioUrl", { shareId: shareToken })
          .then(function (signed) {
            var url = String((signed && (signed.audioUrl || signed.audioURL)) || "").trim();
            if (url) {
              setText("share-lead", "Tap Play to listen.");
              showPlayer(url, signed.durationSec || publicShare.durationSec);
            } else {
              showSignInPrompt("Sign in to listen to this track.");
            }
          })
          .catch(function () {
            showSignInPrompt("Sign in to listen to this track.");
          });
      }
      showSignInPrompt("Sign in to listen to this track.");
      return Promise.resolve();
    }
    if (audioUrl) {
      setText("share-lead", "Tap Play to listen. You can save it to your library if you want to keep it.");
      var note = document.getElementById("platform-note");
      if (note) {
        note.textContent =
          "Play here in the browser. Save to my library if you want this track on your account. Get the app from the App Store or Google Play if you prefer to listen there.";
      }
      var saveBtn = document.getElementById("share-save");
      if (saveBtn) {
        saveBtn.classList.remove("btn-secondary");
        saveBtn.classList.add("btn-primary", "btn-primary--glow");
      }
      showPlayer(audioUrl, publicShare.durationSec);
      return Promise.resolve();
    }
    setText("share-lead", "This track is not ready to play yet. You can still save it to your library.");
    return Promise.resolve();
  }

  function fallbackToday() {
    setText("share-title", "A track was shared with you");
    setText(
      "share-lead",
      "Sign in to listen and save this track to My Library."
    );
    var senderEl = document.getElementById("share-sender");
    if (senderEl) senderEl.hidden = true;
    showSignInPrompt("Sign in to listen and save this track.");
    var note = document.getElementById("platform-note");
    if (note) {
      note.textContent =
        "Sign in on the web to add this track to My Library. On iPhone, get the app from the App Store. On Android, Google Play keeps this link so the app can open it after install.";
    }
  }

  function bootFirebase() {
    var cfg = window.fsFirebaseConfig;
    if (!cfg || typeof firebase === "undefined") return false;
    try {
      if (!firebase.apps || !firebase.apps.length) firebase.initializeApp(cfg);
      return true;
    } catch (_e) {
      return !!(firebase.apps && firebase.apps.length);
    }
  }

  function start() {
    shareToken = readToken();
    persistToken(shareToken);
    bindPlayer();
    wireStoreLinks(shareToken);
    detectOpenInApp(shareToken);

    if (!shareToken) {
      setText("share-title", "This share link is missing");
      setText("share-lead", "Open the link from your message or email. It should look like focusshift.app/s/…");
      if (signInWrap) signInWrap.hidden = true;
      var saveBtn = document.getElementById("share-save");
      if (saveBtn) saveBtn.href = "/login/";
      return;
    }

    if (!bootFirebase()) {
      fallbackToday();
      return;
    }

    if (firebase.auth) {
      firebase.auth().onAuthStateChanged(function (user) {
        if (publicShare) return;
        var signedIn = !!(user && !user.isAnonymous);
        var btn = document.getElementById("share-signin-btn");
        if (signedIn && btn && signInWrap && !signInWrap.hidden) {
          btn.href = appClaimUrl(shareToken);
          btn.textContent = "Save to my library";
          setText("share-signin-copy", "Open the web app to save this track to My Library.");
        }
      });
    }

    callShareFn("getPublicShare", { shareId: shareToken })
      .then(function (data) {
        return applyPublicShare(data);
      })
      .catch(function (err) {
        if (isMissingFunction(err)) {
          fallbackToday();
          return;
        }
        var code = (err && err.code && String(err.code)) || "";
        if (code === "functions/permission-denied" || code === "functions/unauthenticated") {
          fallbackToday();
          return;
        }
        setText("share-title", "This share link is not available");
        setText("share-lead", "The link may have been turned off, or it is no longer active.");
        if (playerWrap) playerWrap.hidden = true;
        if (signInWrap) signInWrap.hidden = true;
      });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
