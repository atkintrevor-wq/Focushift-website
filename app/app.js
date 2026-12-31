(function () {
  "use strict";

  var root = document.getElementById("root");
  var scriptsUnsubscribe = null;
  var boundScriptsLibraryMode = null;
  var incomingSharedUnsubscribe = null;
  var ownedScripts = [];
  var incomingSharedScripts = [];
  /** Bumps when a newer incoming-share snapshot or optimistic claim should win. */
  var incomingSharedApplySeq = 0;
  /** Script ids just written by this client, kept if the first roster read is stale. */
  var recentlyClaimedScriptIds = {};
  var playlistsUnsubscribe = null;
  var premadeUnsubscribe = null;
  var backgroundCatalogUnsubscribe = null;
  var catalogCategoriesUnsubscribe = null;
  var clonedVoicesUnsubscribe = null;
  var listeningUnsubscribe = null;
  var userProfileUnsubscribe = null;
  var lastAppliedProfileDefaultsAt = 0;
  /** Latest `users/{uid}/meta/listening` (plays, streaks, last played); mirrors iOS UsageManager + Firestore. */
  var webListeningStats = null;
  /** When true, Free users see beta copy and Stripe checkout is blocked. Set false for public web billing. */
  var WEB_PUBLIC_BETA_MODE = false;
  var WEB_BETA_BANNER_DISMISS_KEY = "focusshiftWebBetaBannerDismissed";

  var currentUser = null;
  var hadSignedInUser = false;
  var currentScripts = [];
  var currentPlaylists = [];
  /** Script IDs while the playlist edit modal is open (reorder draft). */
  var playlistEditOrderIds = [];
  var currentPremade = [];
  /** Raw cloud rows from Firestore `premadeAudio` before tier-split browse merge. */
  var currentPremadeCloud = [];
  /** Set after the first successful premadeAudio snapshot, including an empty catalog. */
  var premadeCloudSnapshotReceived = false;
  var premadeCloudLoadError = "";
  /** Cloud premades with `active: false` — admin-only, not shown in App Library. */
  var currentHiddenPremade = [];
  /** User-imported backgrounds synced via `users/{uid}/userBackgrounds`. */
  var currentCloudUserBackgrounds = [];
  var userBackgroundsUnsubscribe = null;
  /** Active rows from Firestore `backgroundCatalog` (stream URLs). */
  var currentBackgroundCatalog = [];
  /** Hidden cloud backgrounds. Still resolvable for scripts that already use them. */
  var currentHiddenBackgroundCatalog = [];
  var editingBackgroundId = null;
  /** Active browse categories from Firestore `catalogCategories`. */
  var currentCatalogCategories = [];
  var currentClonedVoices = [];
  var currentVoiceCloneLimits = null;
  var currentUserProfile = null;
  var isEditing = false;
  var editingScriptId = null;
  var generatingAudioByScriptId = {};
  /** My Library background audio queue (max 3: 1 active + up to 2 waiting). */
  var backgroundAudioQueue = [];
  var activeBackgroundAudioTask = null;
  var backgroundAudioBadgeTimerId = null;
  var MAX_BACKGROUND_AUDIO_TASKS = 3;
  /** Full-screen script workshop (iOS ScriptEditView parity). */
  var scriptWorkshopOpenId = null;
  var scriptWorkshopDraft = null;
  var scriptWorkshopSnapshot = null;
  var scriptWorkshopIsNewDraft = false;
  var scriptWorkshopIsPremadeEditor = false;
  var scriptWorkshopPremadeId = null;
  var listenMatchVoicePref = "Either";
  var listenMatchEnergy = "Relaxed";
  var listenMatchDidSeed = false;
  var listenMatchSheetOpen = false;
  var listenMixVoiceAudio = null;
  var listenMixBedAudio = null;
  var listenMixKey = "";
  var listenMixTimerId = null;
  /** 1s timer for bottom generation overlay (App Library premade only). */
  var generationOverlayTimerId = null;
  var generationOverlayStartedAt = 0;
  var scriptWorkOverlayTimerId = null;
  var scriptWorkOverlayStartedAt = 0;
  var scriptWorkInFlight = false;
  var scriptWorkBackgrounded = false;
  /** { kind: "script"|"audio", scriptId } shown on the top badge after background work finishes. */
  var pendingReadyWork = null;
  var activeAudio = null;
  /** Web Audio gain for paid-tier volume boost above 100%. */
  var playbackAudioContext = null;
  var activeAudioGainNode = null;
  var activeAudioSourceNode = null;
  var activeAudioScriptId = null;
  var activeAudioTitle = "";
  var activeVoicePreviewId = "";
  var activePreviewBlobURL = null;
  var activePlaylistQueue = [];
  var activePlaylistIndex = -1;
  var selectedPlaylistId = null;
  var playlistDetailVisible = false;
  var activePlaylistLoopForQueue = false;
  var playlistTimerIntervalId = null;
  var playlistTimerDeadlineMs = 0;
  var playlistTimerPlaylistId = null;
  var activeAdminTab = "home";
  var activeLibraryTab = "my-library";
  /** null = category grid; otherwise category id (or __other__) for premade detail. */
  var activePremadeCategoryId = null;
  /** After opening a category from search, scroll this premade card into view once. */
  var scrollPremadeIdIntoView = null;
  var ADMIN_TAB_STORAGE_KEY = "focusshiftWebAdminTab";
  var PREF_RESUME_ADMIN_KEY = "focusshiftWebPrefResumeAdmin";
  var PREF_LIBRARY_SUB_KEY = "focusshiftWebPrefLibrarySub";
  /** Free tier: device-local My Library scripts (no Firestore `users/{uid}/scripts`). */
  var FREE_LOCAL_SCRIPTS_KEY_PREFIX = "focusshiftWebFreeLocalScripts_";
  var PREF_AUTO_PLAY_KEY = "focusshiftWebPrefAutoPlay";
  var PREF_LISTEN_SHORTCUT_KEY = "focusshiftWebPrefListenTodayShortcut";
  /** Display name when shortcut raw is playlist:<id> (same idea as iOS ListenTodayShortcut). */
  var PREF_LISTEN_SHORTCUT_PLAYLIST_NAME_KEY = "focusshiftWebPrefListenTodayPlaylistName";
  var PREF_LISTEN_SHORTCUT_SCRIPT_TITLE_KEY = "focusshiftWebPrefListenTodayScriptTitle";
  /** Last Daily Spark sparkId we recorded a listen for (browser-local dedup). */
  var PREF_DAILY_SPARK_LISTEN_KEY = "focusshiftWebDailySparkListenRecorded";
  /** "1" = Account → Active share links expanded; "0" = collapsed. */
  var PREF_ACCOUNT_SHARE_LINKS_OPEN_KEY = "focusshiftWebAccountShareLinksOpen";
  var WEB_DEVICE_ID_KEY = "focusshiftWebDeviceId";
  /** Loaded from Firestore + Storage when Account opens (mirrors iOS usage / devices / sharing). */
  var accountInsightsSnapshot = {
    usage: null,
    devices: [],
    shareAudienceCount: null,
    storageBytes: null,
    loading: false,
    error: null,
    /** From POST /usage/refresh (Firestore config/app.freeStepUpEnabled). null = not loaded yet. */
    freeStepUpEnabled: null,
    stepUpStripeConfigured: false,
    stepUpStripePriceDisplay: null,
    /** From POST /usage/refresh — Stripe price labels for Account plan buttons. */
    stripePlanPrices: {},
    /** From POST /usage/refresh — mirrors backend unlimitedUsage for admin / manual complimentary. */
    unlimitedUsage: false,
  };
  /** Live listener for users/{uid}/meta/usage — keeps Free taste gates in sync with iOS. */
  var usageDocUnsubscribe = null;
  /** True after first usage snapshot (or error) so Free gates don't assume unused. */
  var freeUsageReady = false;
  /** Pending share invite token from ?share= or /s/ redirect. */
  var pendingShareClaimToken = null;
  /** Invite already shown in the claim dialog, used to overlap the roster reads. */
  var pendingShareClaimInvite = null;
  var shareClaimInFlight = false;
  var shareClaimRequestId = 0;
  var shareClaimLibraryScriptId = null;
  /** Creator share management rows loaded in Account. */
  var shareManagementSnapshot = {
    audience: [],
    outgoing: [],
    loading: false,
    error: null,
  };
  /** When true, open Account and scroll to usage add-on after insights load. */
  var accountOpenFocusUsageAddOn = false;
  var AUDIO_JOB_WAIT_MS = 300000;
  var STEP_UP_WORDS_BONUS = 2000;
  var STEP_UP_TTS_BONUS = 10000;
  /** Mirrors iOS @AppStorage("adminModeEnabled"); gates catalog publish/edit on web. */
  var PREF_ADMIN_MODE_KEY = "focusshiftWebAdminModeEnabled";
  var PREF_APP_THEME_KEY = "focusshiftWebAppTheme";
  var PREF_HOME_PLAYS_PERIOD_KEY = "focusshiftWebHomePlaysPeriod";
  /** 0–2 for Starter/Creator (boost above 100% via Web Audio); 0–1 on Free. */
  var PREF_PLAYBACK_VOLUME_KEY = "focusshiftWebPlaybackVolume";
  var adminModeEnabled = false;
  /** Premade Content Manager modal tab: working | premade | backgrounds | categories */
  var premadeContentManagerTab = "working";
  /** Matches iOS share / clone caps. */
  var CREATOR_OUTGOING_SHARE_CAP = 50;
  var PRO_OUTGOING_SHARE_CAP = 100;
  var CREATOR_SHARE_RECIPIENT_CAP = 15;
  var PRO_SHARE_RECIPIENT_CAP = 100;
  /** Matches iOS `SubscriptionConfig.Quotas.starterMaxClonedVoices`. */
  var STARTER_MAX_CLONED_VOICES = 2;
  /** Matches iOS `SubscriptionConfig.Quotas.creatorMaxClonedVoices`. */
  var CREATOR_MAX_CLONED_VOICES = 5;
  var PRO_MAX_CLONED_VOICES = 8;
  var PENDING_SHARE_TOKEN_KEY = "fs_pendingShareInviteToken";
  /** Universal link base for share invites (`ShareLinkConstants` on iOS). */
  var SHARE_UNIVERSAL_LINK_ORIGIN = "https://focusshift.app/s/";

  function readAppTheme() {
    try {
      var v = (localStorage.getItem(PREF_APP_THEME_KEY) || "system").toLowerCase();
      if (v === "dark" || v === "light" || v === "system") return v;
    } catch (_e) {}
    return "system";
  }

  function applyAppThemeToDocument(theme) {
    var t = theme === "dark" || theme === "light" || theme === "system" ? theme : "system";
    document.documentElement.setAttribute("data-app-theme", t);
  }

  function writeAppTheme(theme) {
    try {
      localStorage.setItem(PREF_APP_THEME_KEY, theme);
    } catch (_e) {}
    applyAppThemeToDocument(theme);
  }

  applyAppThemeToDocument(readAppTheme());

  function readPlaybackVolumeMax() {
    return isWebPaidTierForAI() ? 2 : 1;
  }

  function readPlaybackVolume() {
    try {
      var raw = localStorage.getItem(PREF_PLAYBACK_VOLUME_KEY);
      if (raw == null || raw === "") return 1;
      var n = parseFloat(raw);
      if (!isFinite(n)) return 1;
      if (n < 0) return 0;
      var max = readPlaybackVolumeMax();
      if (n > max) return max;
      return n;
    } catch (_e) {
      return 1;
    }
  }

  function writePlaybackVolume(v) {
    var n = Number(v);
    if (!isFinite(n)) return;
    if (n < 0) n = 0;
    var max = readPlaybackVolumeMax();
    if (n > max) n = max;
    try {
      localStorage.setItem(PREF_PLAYBACK_VOLUME_KEY, String(n));
    } catch (_e) {}
  }

  function teardownActiveAudioWebAudio() {
    if (activeAudioSourceNode) {
      try {
        activeAudioSourceNode.disconnect();
      } catch (_e) {}
      activeAudioSourceNode = null;
    }
    activeAudioGainNode = null;
  }


  /** Route through Web Audio only when paid tier needs volume above 100% at load time. */
  function ensureActiveAudioWebAudio(audioEl) {
    if (!audioEl || !isWebPaidTierForAI() || readPlaybackVolume() <= 1) return;
    try {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!playbackAudioContext) playbackAudioContext = new Ctx();
      if (activeAudioSourceNode && activeAudioSourceNode.mediaElement === audioEl) return;
      teardownActiveAudioWebAudio();
      activeAudioSourceNode = playbackAudioContext.createMediaElementSource(audioEl);
      activeAudioGainNode = playbackAudioContext.createGain();
      activeAudioSourceNode.connect(activeAudioGainNode);
      activeAudioGainNode.connect(playbackAudioContext.destination);
    } catch (_eWa) {
      teardownActiveAudioWebAudio();
    }
  }

  function assignActiveAudioFromUrl(url, nativeOnly) {
    teardownActiveAudioWebAudio();
    var urlStr = String(url || "").trim();
    var vol = readPlaybackVolume();
    var useBoost = !nativeOnly && isWebPaidTierForAI() && vol > 1;
    if (useBoost) {
      activeAudio = new Audio();
      try {
        activeAudio.crossOrigin = "anonymous";
      } catch (_cors) {}
      activeAudio.preload = "auto";
      activeAudio.src = urlStr;
      ensureActiveAudioWebAudio(activeAudio);
    } else {
      activeAudio = new Audio(urlStr);
    }
    applyPlaybackVolumeToActiveAudio();
    return activeAudio;
  }

  function applyPlaybackVolumeToActiveAudio() {
    if (!activeAudio) return;
    var vol = readPlaybackVolume();
    if (!isWebPaidTierForAI()) {
      activeAudio.volume = vol;
      return;
    }
    if (activeAudioGainNode) {
      if (vol > 1) {
        activeAudio.volume = 1;
        activeAudioGainNode.gain.value = vol;
      } else {
        activeAudio.volume = vol;
        activeAudioGainNode.gain.value = 1;
      }
      return;
    }
    activeAudio.volume = Math.min(vol, 1);
  }

  function playActiveAudioElement() {
    if (!activeAudio) return Promise.reject(new Error("No active audio"));
    if (activeAudioGainNode && playbackAudioContext && playbackAudioContext.state === "suspended") {
      try {
        playbackAudioContext.resume().catch(function () {});
      } catch (_e) {}
    }
    return activeAudio.play();
  }

  function playActiveAudioElementWithNativeFallback(sourceUrl, onReload) {
    return playActiveAudioElement().catch(function () {
      if (readPlaybackVolume() > 1) {
        writePlaybackVolume(1);
        syncMiniPlayerVolumeUi();
      }
      if (sourceUrl) {
        assignActiveAudioFromUrl(sourceUrl, true);
        if (typeof onReload === "function") onReload();
      }
      return playActiveAudioElement();
    });
  }
  var accountEscapeBound = false;
  var playlistPickerScript = null;
  var playlistPickerSuccessHandler = null;
  var publishCategoryId = "confidence";
  var publishTextDirty = false;
  var publishTitleDirty = false;
  var publishInFlight = false;
  var editingPremadeId = null;
  var inlineScriptEditorOpenById = {};
  /** Read-only script text expanded on listen-only library cards. */
  var scriptTextViewOpenById = {};
  /** Unsaved title/text for open inline editors (survives list re-renders). */
  var inlineScriptDraftById = {};
  var sectionSearchOpen = { library: false, playlists: false, voices: false, audio: false };
  var sectionSearchQuery = { library: "", playlists: "", voices: "", audio: "" };
  var mediaPickerSearchOpen = false;
  var mediaPickerRerender = null;
  /** Background picker accordion: categoryKey -> open (explicit overrides only). */
  var mediaPickerBgCategoryOpen = {};
  var mediaPickerBgCategoryKeys = [];
  var aiTextEditContext = null;
  var aiTextEditPreview = null;
  var aiTextEditProcessing = false;
  var appBodyScrollLockCount = 0;
  var appBodyScrollLockY = 0;
  var expandedScriptAudioControlsById = {};
  var scriptsRenderGeneration = 0;
  var CARD_AUDIO_EXPAND_STORAGE_PREFIX = "focusshiftWebCardAudioControls_";
  var GENERATED_HASH_STORAGE_PREFIX = "generatedHash_";
  /** In-memory voice/background at first load when Firestore has no audioVoiceID (iOS-generated audio). */
  var frozenAudioSettingsByScriptId = {};
  var expandedPremadeTextById = {};
  var expandedPremadeAudioControlsById = {};
  var premadeVoiceOverrideById = {};
  var premadeBackgroundOverrideById = {};
  var premadeRenderGeneration = 0;
  var GENERATED_PREMADE_HASH_PREFIX = "generatedHashPremade_";
  var PREMADE_CARD_AUDIO_EXPAND_STORAGE_PREFIX = "focusshiftWebPremadeCardAudio_";
  /** App Library categories, including I am… from the writer. */
  var PREMADE_LIBRARY_CATEGORY_ORDER = [
    { id: "confidence", name: "Confidence & Self-Worth" },
    { id: "relationships", name: "Relationships & Love" },
    { id: "success-prosperity", name: "Success & Prosperity" },
    { id: "mental-wellbeing", name: "Mental Well-Being" },
    { id: "health-fitness", name: "Health & Fitness" },
    { id: "sports-performance", name: "Sports Performance" },
    { id: "sleep-rest", name: "Sleep & Rest" },
    { id: "i-am", name: "I am…" },
  ];
  var PREMADE_CATEGORY_ICON_SVGS = {
    confidence:
      '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2l2.39 4.84L20 8.27l-4 3.9.94 5.5L12 15.9l-4.94 2.77.94-5.5-4-3.9 5.61-.43L12 2z"/></svg>',
    relationships:
      '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 21s-6.7-4.35-9.33-8.18C.87 9.36 2.16 6.4 5.07 5.5c1.95-.58 3.98.12 5.33 1.73 1.35-1.61 3.38-2.31 5.33-1.73 2.91.9 4.2 3.86 2.4 7.32C18.7 16.65 12 21 12 21z"/></svg>',
    "success-prosperity":
      '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/></svg>',
    "mental-wellbeing":
      '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/></svg>',
    "health-fitness":
      '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="14" cy="4" r="2"/><path d="M6 22l3-7 4 1 3-6 3 6 4-1 3 7"/></svg>',
    "sports-performance":
      '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="M12 4v16M2 12h20"/></svg>',
    "sleep-rest":
      '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>',
    "i-am":
      '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="8" r="3"/><path d="M5.5 19.5c1.2-3 3.4-4.5 6.5-4.5s5.3 1.5 6.5 4.5"/></svg>',
    __other__:
      '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M2 10h4M10 8h4M18 12h4"/></svg>',
  };
  var mediaPickerTarget = null;
  var editingVoiceSettingsId = null;
  var editingVoiceSettingsToken = "";
  var activeVoiceRecorder = null;
  var activeVoiceRecorderStream = null;
  var activeVoiceRecorderChunks = [];
  var activeVoiceRecordingTimer = null;
  var activeVoiceRecordingStartedAt = 0;
  var hasVoiceCloneConsent = false;
  var pendingVoiceCloneConsentAction = null;
  var voiceProcessingStatusTimer = null;
  var activeVoiceScriptParagraphIndex = -1;
  var recordedSampleFile = null;
  var recordedSampleBlobURL = null;
  var recordedSampleAudio = null;
  var recordedSampleDurationSec = 0;
  var cloneAdjustLocalVoiceId = "";
  var cloneAdjustElevenLabsVoiceId = "";
  var cloneAdjustVoiceName = "";
  var cloneAdjustToken = "";
  var voiceCloneReadScript =
    "Hello, this is my voice sample for cloning. I'm speaking naturally and clearly, just like I would in a normal conversation with a friend.\n\n" +
    "I want this recording to capture the full range of my voice - from high to low pitches, from soft to loud volumes, and from different emotional tones. I'm speaking at a comfortable pace, not too fast and not too slow.\n\n" +
    "The quick brown fox jumps over the lazy dog. This sentence contains every letter of the alphabet, which helps capture all the different sounds I can make when speaking.\n\n" +
    "I'm trying to sound natural and authentic, just like myself. This is important because I want my cloned voice to sound like the real me - with my unique tone, my way of speaking, and my personality.\n\n" +
    "I believe that affirmations work best when they sound like they're coming from within, from my own inner voice. That's why I'm taking the time to create this recording, so the voice that speaks my affirmations will truly feel like my own.\n\n" +
    "Thank you for listening. I hope this captures everything needed to create an accurate and authentic clone of my voice.";
  var activeVoicesTab = "app-voices";
  /** App Voices tab: `all` | `male` | `female` (iOS VoiceGenderFilter parity). */
  var activeVoiceGenderFilter = "all";
  var selectedVoiceId = "lnieQLGTodpbhjpZtg1k"; // Bill
  var selectedBackgroundId = "bg-none";
  /** `file` must match the filename in `website/audio/voices/` (same catalog as iOS `VoiceSamples`). */
  var availableVoices = [
    { id: "YZHSTqsq1isdXNsFLzBw", name: "Isa", description: "smooth, charming female", file: "Isa.mp3" },
    { id: "rJ9XoWu8gbUhVKZnKY8X", name: "Lori", description: "Warm, Engaging and Caring", file: "Lori.mp3" },
    { id: "l32B8XDoylOsZKiSdfhE", name: "Carla", description: "Sweet, Soft and Meditative", file: "Carla.mp3" },
    { id: "1wGbFxmAM3Fgw63G1zZJ", name: "Allison", description: "Calm, Soothing and Meditative", file: "Allison.mp3" },
    { id: "tOEwa4nCo7gciO1FbUBK", name: "Stephen", description: "Raspy Senior Narrator", file: "Stephen.mp3" },
    { id: "87tjwokZlpNU7QL3HaLP", name: "Zane", description: "Raspy and Convincing", file: "Zane.mp3" },
    { id: "7dEuJHhweR5AFXA4INkB", name: "Carol", description: "Warm, Smooth & Luxurious", file: "Carol.mp3" },
    { id: "xctasy8XvGp2cVO9HL9k", name: "Samantha", description: "Energetic, Clear and Bubbly", file: "Samantha.mp3" },
    { id: "6F5Zhi321D3Oq7v1oNT4", name: "Hank", description: "Deep and Engaging Narrator", file: "Hank.mp3" },
    { id: "FVQMzxJGPUBtfz1Azdoy", name: "Danielle", description: "Gentle and Engaging Narrator", file: "Danielle.mp3" },
    { id: "NNl6r8mD7vthiJatiJt1", name: "Bradford", description: "Expressive and Articulate", file: "Bradford.mp3" },
    { id: "gUABw7pXQjhjt0kNFBTF", name: "Andrew", description: "Smooth, Smart and Clear", file: "Andrew.mp3" },
    { id: "kqVT88a5QfII1HNAEPTJ", name: "Sage", description: "Wise and Captivating", file: "Sage.mp3" },
    { id: "EkK5I93UQWFDigLMpZcX", name: "James", description: "Husky, Engaging and Bold", file: "James.mp3" },
    { id: "NtS6nEHDYMQC9QczMQuq", name: "Katherine", description: "Calm Luxury Narrator", file: "Katherine.mp3" },
    { id: "BpjGufoPiobT79j2vtj4", name: "Priyanka", description: "Calm, Neutral and Relaxed", file: "Priyanka.mp3" },
    { id: "wAGzRVkxKEs8La0lmdrE", name: "Sully", description: "Mature, Deep and Intriguing", file: "Sully.mp3" },
    { id: "dPah2VEoifKnZT37774q", name: "Knox", description: "Serious, Deep, and Steady", file: "Knox.mp3" },
    { id: "MFZUKuGQUsGJPQjTS4wC", name: "Jon", description: "Warm & Grounded Storyteller", file: "Jon.mp3" },
    { id: "uju3wxzG5OhpWcoi3SMy", name: "Michael", description: "Confident, Expressive", file: "Michael.mp3" },
    { id: "lnieQLGTodpbhjpZtg1k", name: "Bill", description: "Clear and Articulate", file: "Bill.mp3" },
    { id: "ZthjuvLPty3kTMaNKVKb", name: "Jackson", description: "Confident and Reliable", file: "Jackson.mp3" },
    { id: "lxYfHSkYm1EzQzGhdbfc", name: "Jessica", description: "Confident. Conversational", file: "Jessica.mp3" },
    { id: "8LVfoRdkh4zgjr8v5ObE", name: "Clara", description: "Soothing, Warm and Friendly", file: "Clara.mp3" },
    { id: "EiNlNiXeDU1pqqOPrYMO", name: "Paul", description: "Deep Voice", file: "Paul.mp3" },
    { id: "YgzytRZyVmEux6PCtJYB", name: "Ivanna", description: "Sultry & Captivating", file: "Ivanna.mp3" },
    { id: "A7LE95x99tn9HChsblA6", name: "Rebecca", description: "Hypnotic Female voice", file: "Rebecca.mp3" },
    { id: "iZURAYccQtQd12U8kEcq", name: "Roland", description: "Middle-aged male voice", file: "Roland.mp3" },
    { id: "5F6a8n4ijdCrImoXgxM9", name: "Mark", description: "Very Deep, Confident, Professional", file: "Mark.mp3" },
  ];
  (function assignBuiltInVoiceGenders() {
    var genderById = {
      YZHSTqsq1isdXNsFLzBw: "female",
      rJ9XoWu8gbUhVKZnKY8X: "female",
      l32B8XDoylOsZKiSdfhE: "female",
      "1wGbFxmAM3Fgw63G1zZJ": "female",
      tOEwa4nCo7gciO1FbUBK: "male",
      "87tjwokZlpNU7QL3HaLP": "male",
      "7dEuJHhweR5AFXA4INkB": "female",
      xctasy8XvGp2cVO9HL9k: "female",
      "6F5Zhi321D3Oq7v1oNT4": "male",
      FVQMzxJGPUBtfz1Azdoy: "female",
      NNl6r8mD7vthiJatiJt1: "male",
      gUABw7pXQjhjt0kNFBTF: "male",
      kqVT88a5QfII1HNAEPTJ: "male",
      EkK5I93UQWFDigLMpZcX: "male",
      NtS6nEHDYMQC9QczMQuq: "female",
      BpjGufoPiobT79j2vtj4: "female",
      wAGzRVkxKEs8La0lmdrE: "male",
      dPah2VEoifKnZT37774q: "male",
      MFZUKuGQUsGJPQjTS4wC: "male",
      uju3wxzG5OhpWcoi3SMy: "male",
      lnieQLGTodpbhjpZtg1k: "male",
      ZthjuvLPty3kTMaNKVKb: "male",
      lxYfHSkYm1EzQzGhdbfc: "female",
      "8LVfoRdkh4zgjr8v5ObE": "female",
      EiNlNiXeDU1pqqOPrYMO: "male",
      YgzytRZyVmEux6PCtJYB: "female",
      A7LE95x99tn9HChsblA6: "female",
      iZURAYccQtQd12U8kEcq: "male",
      "5F6a8n4ijdCrImoXgxM9": "male",
    };
    availableVoices.forEach(function (v) {
      if (genderById[v.id]) v.gender = genderById[v.id];
    });
  })();
  /** No Background only. Every other bed streams from Firestore `backgroundCatalog`. */
  var availableBackgrounds = [
    { id: "bg-none", name: "No Background", categoryID: "bg-ambient", file: "" },
  ];
  var backgroundCategoryOrder = [
    "bg-nature",
    "bg-piano",
    "bg-ambient",
    "bg-chill",
    "bg-orchestral",
    "bg-upbeat",
  ];
  var backgroundCategoryOpenById = {};
  function catalogCategoriesCollection() {
    return db.collection("catalogCategories");
  }

  function parseCatalogCategoryDoc(doc) {
    var data = doc.data() || {};
    var kind = String(data.kind || "")
      .trim()
      .toLowerCase();
    if (kind !== "premade" && kind !== "background") return null;
    var name = String(data.name || "").trim();
    if (!name) return null;
    return {
      id: doc.id,
      kind: kind,
      name: name,
      subtitle: String(data.subtitle || "").trim(),
      sortOrder: typeof data.sortOrder === "number" ? data.sortOrder : 1000,
      accessTier: data.accessTier === "paid" ? "paid" : "free",
      active: data.active !== false,
    };
  }

  function allPremadeLibraryCategoriesForAdmin() {
    var out = [];
    var seen = {};
    PREMADE_LIBRARY_CATEGORY_ORDER.forEach(function (c) {
      out.push({ id: c.id, name: c.name });
      seen[c.id] = true;
    });
    currentCatalogCategories
      .filter(function (x) {
        return x.kind === "premade" && x.active !== false && !seen[x.id];
      })
      .sort(function (a, b) {
        if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
        return String(a.name).localeCompare(String(b.name), undefined, { sensitivity: "base" });
      })
      .forEach(function (x) {
        out.push({ id: x.id, name: x.name, subtitle: x.subtitle || "" });
        seen[x.id] = true;
      });
    return out;
  }

  function mergedPremadeLibraryCategories() {
    var out = [];
    var seen = {};
    PREMADE_LIBRARY_CATEGORY_ORDER.forEach(function (c) {
      var cloud = currentCatalogCategories.find(function (x) {
        return x.kind === "premade" && x.id === c.id;
      });
      if (cloud && cloud.accessTier === "paid" && !canAccessCatalogTier("paid")) return;
      out.push({ id: c.id, name: c.name });
      seen[c.id] = true;
    });
    currentCatalogCategories
      .filter(function (x) {
        return x.kind === "premade" && x.active !== false && !seen[x.id] && canAccessCatalogTier(x.accessTier);
      })
      .sort(function (a, b) {
        if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
        return String(a.name).localeCompare(String(b.name), undefined, { sensitivity: "base" });
      })
      .forEach(function (x) {
        out.push({ id: x.id, name: x.name, subtitle: x.subtitle || "" });
        seen[x.id] = true;
      });
    return out;
  }

  function allBackgroundCategoriesForAdmin() {
    var out = [];
    var seen = {};
    backgroundCategoryOrder.forEach(function (id) {
      out.push(id);
      seen[id] = true;
    });
    currentCatalogCategories
      .filter(function (x) {
        return x.kind === "background" && x.active !== false && !seen[x.id];
      })
      .sort(function (a, b) {
        if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
        return String(a.name).localeCompare(String(b.name), undefined, { sensitivity: "base" });
      })
      .forEach(function (x) {
        out.push(x.id);
        seen[x.id] = true;
      });
    return out;
  }

  function mergedBackgroundCategoryOrder() {
    if (!isWebFreeTier()) {
      return mergedPaidCloudBackgroundCategoryOrder();
    }
    var out = [];
    var seen = {};
    backgroundCategoryOrder.forEach(function (id) {
      var cloud = currentCatalogCategories.find(function (x) {
        return x.kind === "background" && x.id === id;
      });
      if (cloud && !canAccessCatalogTier(cloud.accessTier)) return;
      out.push(id);
      seen[id] = true;
    });
    currentCatalogCategories
      .filter(function (x) {
        return x.kind === "background" && x.active !== false && !seen[x.id] && canAccessCatalogTier(x.accessTier);
      })
      .sort(function (a, b) {
        if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
        return String(a.name).localeCompare(String(b.name), undefined, { sensitivity: "base" });
      })
      .forEach(function (x) {
        out.push(x.id);
        seen[x.id] = true;
      });
    return out;
  }

  function mergedPaidCloudBackgroundCategoryOrder() {
    var tracks = filterBackgroundsByCatalogAccess(currentBackgroundCatalog);
    var out = [];
    var seen = {};
    currentCatalogCategories
      .filter(function (x) {
        return x.kind === "background" && x.active !== false && canAccessCatalogTier(x.accessTier);
      })
      .sort(function (a, b) {
        if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
        return String(a.name).localeCompare(String(b.name), undefined, { sensitivity: "base" });
      })
      .forEach(function (cat) {
        var hasTracks = tracks.some(function (t) {
          return normalizedBackgroundBrowseCategoryID(t.categoryID) === cat.id;
        });
        if (hasTracks && !seen[cat.id]) {
          out.push(cat.id);
          seen[cat.id] = true;
        }
      });
    tracks.forEach(function (t) {
      var cid = normalizedBackgroundBrowseCategoryID(t.categoryID);
      if (!seen[cid]) {
        out.push(cid);
        seen[cid] = true;
      }
    });
    return out;
  }

  function isKnownBackgroundBrowseCategoryID(id) {
    var trimmed = String(id || "")
      .trim()
      .toLowerCase();
    if (!trimmed) return false;
    if (backgroundCategoryOrder.indexOf(trimmed) >= 0) return true;
    return currentCatalogCategories.some(function (x) {
      return x.kind === "background" && x.id === trimmed && x.active !== false;
    });
  }

  function slugifyCatalogCategoryID(name, kind) {
    var cleaned = String(name || "")
      .toLowerCase()
      .replace(/&/g, " and ")
      .replace(/[^a-z0-9\s-]/g, "")
      .trim()
      .replace(/\s+/g, "-")
      .replace(/-+/g, "-");
    if (!cleaned) cleaned = "category";
    if (kind === "background" && cleaned.indexOf("bg-") !== 0) cleaned = "bg-" + cleaned;
    return cleaned;
  }

  function backgroundCategoryDisplayName(id) {
    var cloud = currentCatalogCategories.find(function (x) {
      return x.kind === "background" && x.id === id;
    });
    if (cloud && cloud.name) return cloud.name;
    switch (id) {
      case "bg-nature":
        return "Nature & Rain";
      case "bg-piano":
        return "Piano & Soft Keys";
      case "bg-ambient":
        return "Ambient & Meditation";
      case "bg-chill":
        return "Chill & Lo-fi";
      case "bg-orchestral":
        return "Orchestral & Cinematic";
      case "bg-upbeat":
        return "Upbeat & Energetic";
      case "general":
      case "mental-wellbeing":
      case "sleep-rest":
        return "Ambient & Meditation";
      case "confidence":
        return "Chill & Lo-fi";
      case "relationships":
        return "Piano & Soft Keys";
      case "success-prosperity":
      case "health-fitness":
      case "sports-performance":
        return "Upbeat & Energetic";
      default:
        return id || "Other";
    }
  }
  function normalizedBackgroundBrowseCategoryID(raw) {
    var id = String(raw || "")
      .trim()
      .toLowerCase();
    if (isKnownBackgroundBrowseCategoryID(id)) return id;
    switch (id) {
      case "general":
      case "mental-wellbeing":
      case "sleep-rest":
        return "bg-ambient";
      case "confidence":
        return "bg-chill";
      case "relationships":
        return "bg-piano";
      case "success-prosperity":
      case "health-fitness":
      case "sports-performance":
        return "bg-upbeat";
      default:
        return "bg-ambient";
    }
  }

  function pickerBackgroundBrowseCategoryKey(opt) {
    if (!opt) return "bg-ambient";
    if (opt.id === "bg-none") return "__none__";
    if (opt.userUpload || opt.categoryID === "my-upload") return "my-upload";
    return normalizedBackgroundBrowseCategoryID(opt.categoryID);
  }

  function pickerBackgroundCategorySectionTitle(categoryKey) {
    if (categoryKey === "__none__") return "No background";
    if (categoryKey === "my-upload") return "Your imports";
    return backgroundCategoryDisplayName(categoryKey);
  }

  function pickerBackgroundCategoryHint(opt) {
    if (!opt || opt.id === "bg-none") return "";
    return pickerBackgroundCategorySectionTitle(pickerBackgroundBrowseCategoryKey(opt));
  }

  function mediaPickerBgCategoryIsOpen(categoryKey) {
    return mediaPickerBgCategoryOpen[categoryKey] === true;
  }

  function backgroundPickerCategorySectionsHtml(items, selectedID, renderOptionRow) {
    mediaPickerBgCategoryKeys = [];
    var grouped = {};
    (items || []).forEach(function (opt) {
      var key = pickerBackgroundBrowseCategoryKey(opt);
      if (!grouped[key]) grouped[key] = [];
      grouped[key].push(opt);
    });
    var sectionOrder = [];
    mergedBackgroundCategoryOrder().forEach(function (cid) {
      if (grouped[cid] && grouped[cid].length) sectionOrder.push(cid);
    });
    if (grouped["my-upload"] && grouped["my-upload"].length && sectionOrder.indexOf("my-upload") < 0) {
      sectionOrder.push("my-upload");
    }
    Object.keys(grouped).forEach(function (key) {
      if (key !== "__none__" && sectionOrder.indexOf(key) < 0) sectionOrder.push(key);
    });
    return sectionOrder
      .map(function (categoryKey) {
        var catItems = grouped[categoryKey];
        if (!catItems || !catItems.length) return "";
        mediaPickerBgCategoryKeys.push(categoryKey);
        var isOpen = mediaPickerBgCategoryIsOpen(categoryKey);
        return (
          '<section class="media-picker-category-block' +
          (isOpen ? " is-open" : "") +
          '">' +
          '<button type="button" class="media-picker-category-header" data-bg-picker-category-toggle="' +
          escapeHtml(categoryKey) +
          '" aria-expanded="' +
          (isOpen ? "true" : "false") +
          '">' +
          '<span class="media-picker-category-title">' +
          escapeHtml(pickerBackgroundCategorySectionTitle(categoryKey)) +
          ' <span class="app-muted">(' +
          String(catItems.length) +
          ")</span></span>" +
          '<span class="media-picker-category-chevron" aria-hidden="true">' +
          (isOpen ? "▾" : "▸") +
          "</span>" +
          "</button>" +
          (isOpen
            ? '<div class="media-picker-category-items">' +
              catItems
                .map(function (opt) {
                  return renderOptionRow(opt, opt.id === selectedID);
                })
                .join("") +
              "</div>"
            : "") +
          "</section>"
        );
      })
      .join("");
  }

  function allMediaPickerBgCategoriesExpanded() {
    if (!mediaPickerBgCategoryKeys.length) return false;
    return mediaPickerBgCategoryKeys.every(function (k) {
      return mediaPickerBgCategoryOpen[k] === true;
    });
  }

  function updateMediaPickerCategoryExpandToggleUi(isVoiceMode, hasSearchQuery) {
    var btn = document.getElementById("media-picker-category-expand-all");
    if (!btn) return;
    if (isVoiceMode) {
      btn.hidden = true;
      return;
    }
    if (hasSearchQuery || !mediaPickerBgCategoryKeys.length) {
      btn.hidden = true;
      return;
    }
    btn.hidden = false;
    var allExpanded = allMediaPickerBgCategoriesExpanded();
    btn.textContent = allExpanded ? "▲" : "▼";
    btn.setAttribute("aria-expanded", allExpanded ? "true" : "false");
    btn.setAttribute(
      "aria-label",
      allExpanded ? "Collapse all background categories" : "Expand all background categories"
    );
    btn.title = allExpanded ? "Collapse all categories" : "Expand all categories";
  }

  function toggleMediaPickerCategorySectionsExpandCollapse() {
    if (!mediaPickerBgCategoryKeys.length) return;
    var expand = !allMediaPickerBgCategoriesExpanded();
    mediaPickerBgCategoryKeys.forEach(function (k) {
      mediaPickerBgCategoryOpen[k] = expand;
    });
    if (typeof mediaPickerRerender === "function") mediaPickerRerender();
  }

  function syncMediaPickerSearchUi(focusInput) {
    var wrap = document.getElementById("media-picker-search-wrap");
    var btn = document.getElementById("media-picker-search-toggle");
    var input = document.getElementById("media-picker-search");
    if (!wrap || !btn) return;
    wrap.hidden = !mediaPickerSearchOpen;
    btn.classList.toggle("is-active", mediaPickerSearchOpen);
    btn.innerHTML = mediaPickerSearchOpen ? sectionSearchCloseSvg() : sectionSearchMagnifierSvg();
    btn.setAttribute("aria-label", mediaPickerSearchOpen ? "Hide search" : "Search");
    btn.setAttribute("title", mediaPickerSearchOpen ? "Hide search" : "Search");
    if (!mediaPickerSearchOpen && input) {
      input.value = "";
    }
    if (focusInput && mediaPickerSearchOpen && input) {
      setTimeout(function () {
        try {
          input.focus();
        } catch (_e) {}
      }, 0);
    }
  }

  /** User-imported background audio (this browser). iOS uses Documents/BackgroundSamples + UserDefaults. */
  var USER_BG_IDB_NAME = "focusshiftWebUserBackgroundBlobs";
  var USER_BG_IDB_STORE = "blobs";
  var USER_BG_META_KEY = "focusshiftWebUserBgMeta_v1";
  var SAVED_APP_BG_IDS_KEY = "focusshiftWebSavedAppBgIds_v1";
  var USER_BG_IMPORT_MAX_BYTES = 40 * 1024 * 1024;
  var userBgObjectUrlCache = {};
  /** Explicit offline copies of cloud catalog audio (Cache API). Paid only; cleared on sign-out or downgrade. */
  var OFFLINE_AUDIO_CACHE_NAME = "focusshift-app-offline-audio-v1";
  var premadeOfflineObjectUrlCache = {};
  var backgroundOfflineObjectUrlCache = {};
  var activeAudioPageTab = "my-audio";
  var PREF_AUDIO_PAGE_SUB_KEY = "focusshiftWebPrefAudioPageSub";

  try {
    var __apSaved = localStorage.getItem(PREF_AUDIO_PAGE_SUB_KEY);
    if (__apSaved === "app-audio" || __apSaved === "my-audio") activeAudioPageTab = __apSaved;
  } catch (_eAudioPref) {}

  function isUserBackgroundId(backgroundID) {
    var s = (backgroundID && String(backgroundID).trim()) || "";
    return s.indexOf("user-bg-") === 0;
  }

  function isKnownUserBackgroundId(backgroundID) {
    var bid = (backgroundID && String(backgroundID).trim()) || "";
    if (!bid) return false;
    if (isUserBackgroundId(bid)) return true;
    return currentCloudUserBackgrounds.some(function (b) {
      return b && b.id === bid;
    });
  }

  function mergedUserBackgroundMetas() {
    var byId = {};
    loadUserBackgroundMetaList().forEach(function (m) {
      if (m && m.id) byId[m.id] = m;
    });
    currentCloudUserBackgrounds.forEach(function (b) {
      if (!b || !b.id || byId[b.id]) return;
      byId[b.id] = {
        id: b.id,
        name: b.name || "Imported audio",
        audioURL: b.audioURL || "",
        cloudSynced: true,
      };
    });
    return Object.keys(byId).map(function (k) {
      return byId[k];
    });
  }

  function userBackgroundsCollection(uid) {
    return db.collection("users").doc(uid).collection("userBackgrounds");
  }

  function uploadUserBackgroundToCloud(id, name, blob) {
    if (!currentUser || !id || !blob) return Promise.resolve();
    var uid = currentUser.uid;
    var ext = "mp3";
    var type = (blob.type && String(blob.type).toLowerCase()) || "";
    if (type.indexOf("wav") >= 0) ext = "wav";
    else if (type.indexOf("mp4") >= 0 || type.indexOf("m4a") >= 0) ext = "m4a";
    else if (type.indexOf("aac") >= 0) ext = "aac";
    else if (type.indexOf("ogg") >= 0) ext = "ogg";
    var storagePath = "users/" + uid + "/backgroundSamples/" + id + "." + ext;
    var ref = firebase.storage().ref(storagePath);
    return ref
      .put(blob)
      .then(function () {
        return ref.getDownloadURL();
      })
      .then(function (url) {
        return userBackgroundsCollection(uid).doc(id).set(
          {
            name: name || "Imported audio",
            audioURL: url,
            storagePath: storagePath,
            createdAt: firebase.firestore.FieldValue.serverTimestamp(),
            updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
      });
  }

  function deleteCloudUserBackground(backgroundId) {
    if (!currentUser) return Promise.resolve();
    var bid = (backgroundId && String(backgroundId).trim()) || "";
    if (!bid) return Promise.resolve();
    var uid = currentUser.uid;
    return userBackgroundsCollection(uid)
      .doc(bid)
      .get()
      .then(function (snap) {
        var storagePath = snap.exists && snap.data() && snap.data().storagePath ? String(snap.data().storagePath).trim() : "";
        var tasks = [userBackgroundsCollection(uid).doc(bid).delete()];
        if (storagePath) {
          tasks.push(
            firebase.storage()
              .ref(storagePath)
              .delete()
              .catch(function () {})
          );
        }
        return Promise.all(tasks);
      })
      .catch(function () {
        return userBackgroundsCollection(uid).doc(bid).delete().catch(function () {});
      });
  }

  /** Mirror iOS `loadUserBackgrounds`: persist Firestore imports into this browser's meta cache. */
  function syncCloudUserBackgroundsToLocalMeta() {
    var cloudById = {};
    currentCloudUserBackgrounds.forEach(function (b) {
      if (b && b.id) cloudById[b.id] = b;
    });
    var next = [];
    var seen = {};
    loadUserBackgroundMetaList().forEach(function (m) {
      if (!m || !m.id) return;
      if (m.cloudSynced && !cloudById[m.id]) return;
      var cloud = cloudById[m.id];
      if (cloud) {
        next.push({
          id: m.id,
          name: cloud.name || m.name || "Imported audio",
          audioURL: cloud.audioURL || m.audioURL || "",
          cloudSynced: true,
        });
      } else {
        next.push(m);
      }
      seen[m.id] = true;
    });
    currentCloudUserBackgrounds.forEach(function (b) {
      if (!b || !b.id || seen[b.id]) return;
      next.push({
        id: b.id,
        name: b.name || "Imported audio",
        audioURL: b.audioURL || "",
        cloudSynced: true,
      });
    });
    saveUserBackgroundMetaList(next);
  }

  function rerenderUserBackgroundDependents() {
    if (document.getElementById("audio-my-list") || document.getElementById("audio-app-list")) {
      renderAudioPage();
    }
    rerenderMyLibraryCardsIfNeeded();
    if (activeAdminTab === "library" && activeLibraryTab === "app-library") {
      renderPremade();
    }
    syncAccountDefaultMediaLabels();
  }

  function subscribeUserBackgrounds(uid) {
    if (typeof userBackgroundsUnsubscribe === "function") {
      userBackgroundsUnsubscribe();
      userBackgroundsUnsubscribe = null;
    }
    userBackgroundsUnsubscribe = userBackgroundsCollection(uid).onSnapshot(
      function (snap) {
        currentCloudUserBackgrounds = snap.docs
          .map(function (doc) {
            var data = doc.data() || {};
            return {
              id: doc.id,
              name: data.name || "Imported audio",
              audioURL: (data.audioURL && String(data.audioURL).trim()) || "",
              storagePath: (data.storagePath && String(data.storagePath).trim()) || "",
              categoryID: "my-upload",
              file: "",
              userUpload: true,
            };
          })
          .sort(function (a, b) {
            return String(a.name || "").localeCompare(String(b.name || ""), undefined, { sensitivity: "base" });
          });
        syncCloudUserBackgroundsToLocalMeta();
        applyUserProfileDefaults({ onlyIfNewer: true });
        rerenderUserBackgroundDependents();
        backfillLocalUserBackgroundUploads().finally(function () {
          rerenderUserBackgroundDependents();
        });
      },
      function () {
        currentCloudUserBackgrounds = [];
        if (activeAdminTab === "audio") renderAudioPage();
        rerenderMyLibraryCardsIfNeeded();
      }
    );
  }

  function backfillLocalUserBackgroundUploads() {
    if (!currentUser) return Promise.resolve();
    var cloudIds = {};
    currentCloudUserBackgrounds.forEach(function (b) {
      if (b && b.id) cloudIds[b.id] = true;
    });
    var pending = loadUserBackgroundMetaList().filter(function (m) {
      return m && m.id && !cloudIds[m.id];
    });
    if (!pending.length) return Promise.resolve();
    return Promise.all(
      pending.map(function (m) {
        return getUserBackgroundBlob(m.id)
          .then(function (blob) {
            if (!blob) return;
            return uploadUserBackgroundToCloud(m.id, m.name || "Imported audio", blob);
          })
          .catch(function () {});
      })
    );
  }

  function newUserBackgroundId() {
    if (window.crypto && typeof crypto.randomUUID === "function") return "user-bg-" + crypto.randomUUID();
    return "user-bg-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
  }

  function revokeCachedUserBgObjectUrl(backgroundId) {
    var id = (backgroundId && String(backgroundId).trim()) || "";
    if (!id || !userBgObjectUrlCache[id]) return;
    try {
      URL.revokeObjectURL(userBgObjectUrlCache[id]);
    } catch (_r) {}
    delete userBgObjectUrlCache[id];
  }

  function loadUserBackgroundMetaList() {
    try {
      var raw = localStorage.getItem(USER_BG_META_KEY);
      if (!raw) return [];
      var arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr : [];
    } catch (_e) {
      return [];
    }
  }

  function saveUserBackgroundMetaList(list) {
    try {
      localStorage.setItem(USER_BG_META_KEY, JSON.stringify(list || []));
    } catch (_e2) {}
  }

  function loadSavedAppBackgroundIdSet() {
    try {
      var raw = localStorage.getItem(SAVED_APP_BG_IDS_KEY);
      if (!raw) return {};
      var arr = JSON.parse(raw);
      var m = {};
      if (Array.isArray(arr)) {
        arr.forEach(function (id) {
          var canonical = canonicalBackgroundId(id);
          if (canonical && canonical !== "bg-none") m[canonical] = true;
        });
      }
      return m;
    } catch (_e) {
      return {};
    }
  }

  function saveSavedAppBackgroundIdSet(map) {
    var ids = [];
    Object.keys(map || {}).forEach(function (k) {
      if (map[k]) ids.push(k);
    });
    try {
      localStorage.setItem(SAVED_APP_BG_IDS_KEY, JSON.stringify(ids));
    } catch (_e2) {}
  }

  function addSavedAppBackgroundId(backgroundId) {
    var bid = canonicalBackgroundId(backgroundId);
    if (!bid || bid === "bg-none") return;
    var m = loadSavedAppBackgroundIdSet();
    m[bid] = true;
    saveSavedAppBackgroundIdSet(m);
  }

  function removeSavedAppBackgroundId(backgroundId) {
    var bid = canonicalBackgroundId(backgroundId);
    if (!bid) return;
    var m = loadSavedAppBackgroundIdSet();
    delete m[bid];
    saveSavedAppBackgroundIdSet(m);
  }

  function openUserBgIdb() {
    return new Promise(function (resolve, reject) {
      var req = indexedDB.open(USER_BG_IDB_NAME, 1);
      req.onerror = function () {
        reject(req.error || new Error("IndexedDB failed"));
      };
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(USER_BG_IDB_STORE)) {
          db.createObjectStore(USER_BG_IDB_STORE);
        }
      };
      req.onsuccess = function () {
        resolve(req.result);
      };
    });
  }

  function getUserBackgroundBlob(id) {
    return openUserBgIdb()
      .then(function (db) {
        return new Promise(function (resolve, reject) {
          var tx = db.transaction(USER_BG_IDB_STORE, "readonly");
          var rq = tx.objectStore(USER_BG_IDB_STORE).get(id);
          rq.onsuccess = function () {
            resolve(rq.result != null ? rq.result : null);
          };
          rq.onerror = function () {
            reject(rq.error);
          };
        });
      })
      .then(function (blob) {
        if (blob) return blob;
        var cloud = currentCloudUserBackgrounds.find(function (b) {
          return b && b.id === id;
        });
        var remote = cloud && cloud.audioURL ? String(cloud.audioURL).trim() : "";
        if (!remote) {
          var meta = mergedUserBackgroundMetas().find(function (m) {
            return m && m.id === id;
          });
          remote = meta && meta.audioURL ? String(meta.audioURL).trim() : "";
        }
        if (!remote) return null;
        return fetch(remote)
          .then(function (r) {
            if (!r.ok) throw new Error("Could not download imported background audio.");
            return r.blob();
          })
          .then(function (fetched) {
            return putUserBackgroundBlob(id, fetched).then(function () {
              return fetched;
            });
          });
      });
  }

  function putUserBackgroundBlob(id, blob) {
    return openUserBgIdb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(USER_BG_IDB_STORE, "readwrite");
        tx.objectStore(USER_BG_IDB_STORE).put(blob, id);
        tx.oncomplete = function () {
          resolve();
        };
        tx.onerror = function () {
          reject(tx.error);
        };
      });
    });
  }

  function deleteUserBackgroundBlob(id) {
    return openUserBgIdb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(USER_BG_IDB_STORE, "readwrite");
        tx.objectStore(USER_BG_IDB_STORE).delete(id);
        tx.oncomplete = function () {
          resolve();
        };
        tx.onerror = function () {
          reject(tx.error);
        };
      });
    });
  }

  function canonicalBackgroundId(backgroundId) {
    var id = (backgroundId && String(backgroundId).trim()) || "";
    if (!id) return "";
    var api = typeof FocusShiftLegacyBackgrounds !== "undefined" ? FocusShiftLegacyBackgrounds : null;
    if (api && typeof api.canonicalBackgroundId === "function") return api.canonicalBackgroundId(id);
    return id;
  }

  function offlineMediaUrl(kind, id) {
    return new URL("/app/offline-media/" + kind + "/" + encodeURIComponent(id), window.location.origin).href;
  }

  function parseOfflineMediaUrl(url) {
    try {
      var parsed = new URL(url);
      var prefix = "/app/offline-media/";
      if (parsed.origin !== window.location.origin || parsed.pathname.indexOf(prefix) !== 0) return null;
      var rest = parsed.pathname.slice(prefix.length);
      var slash = rest.indexOf("/");
      if (slash < 1) return null;
      return {
        kind: rest.slice(0, slash),
        id: decodeURIComponent(rest.slice(slash + 1)),
      };
    } catch (_e) {
      return null;
    }
  }

  function rememberOfflineObjectUrl(kind, id, blob) {
    if (!id || !blob) return "";
    if (kind === "premade") {
      revokePremadeOfflineObjectUrl(id);
      var premadeUrl = URL.createObjectURL(blob);
      premadeOfflineObjectUrlCache[id] = premadeUrl;
      return premadeUrl;
    }
    revokeBackgroundOfflineObjectUrl(id);
    var backgroundUrl = URL.createObjectURL(blob);
    backgroundOfflineObjectUrlCache[id] = backgroundUrl;
    return backgroundUrl;
  }

  function openOfflineAudioCache() {
    if (!window.caches) return Promise.reject(new Error("Offline storage is not available in this browser."));
    return caches.open(OFFLINE_AUDIO_CACHE_NAME);
  }

  function downloadCatalogAudioForOffline(kind, id, remoteUrl, costKind) {
    var remote = (remoteUrl && String(remoteUrl).trim()) || "";
    var trackId = (id && String(id).trim()) || "";
    if (!trackId || !remote) {
      return Promise.reject(new Error("This audio is not available for offline download."));
    }
    return fetch(remote, { mode: "cors", credentials: "omit" }).then(function (response) {
      if (!response.ok) throw new Error("Could not download audio.");
      var stored = response.clone();
      return response.blob().then(function (blob) {
        reportCatalogStorageCost(remote, blob.size || 0, costKind);
        return openOfflineAudioCache().then(function (cache) {
          return cache.put(offlineMediaUrl(kind, trackId), stored).then(function () {
            return rememberOfflineObjectUrl(kind, trackId, blob);
          });
        });
      });
    });
  }

  function deleteOfflineAudio(kind, id) {
    var trackId = (id && String(id).trim()) || "";
    if (!trackId) return Promise.resolve();
    if (kind === "premade") revokePremadeOfflineObjectUrl(trackId);
    else revokeBackgroundOfflineObjectUrl(trackId);
    if (!window.caches) return Promise.resolve();
    return openOfflineAudioCache()
      .then(function (cache) {
        return cache.delete(offlineMediaUrl(kind, trackId));
      })
      .catch(function () {});
  }

  function hydrateAllOfflineAudio() {
    if (!window.caches) return Promise.resolve();
    return openOfflineAudioCache()
      .then(function (cache) {
        return cache.keys().then(function (requests) {
          return Promise.all(
            requests.map(function (request) {
              var parsed = parseOfflineMediaUrl(request.url);
              if (!parsed || !parsed.id) return Promise.resolve();
              var existing =
                parsed.kind === "premade"
                  ? premadeOfflineObjectUrlCache[parsed.id]
                  : backgroundOfflineObjectUrlCache[parsed.id];
              if (existing) return Promise.resolve();
              return cache.match(request).then(function (response) {
                if (!response) return;
                return response.blob().then(function (blob) {
                  rememberOfflineObjectUrl(parsed.kind, parsed.id, blob);
                });
              });
            })
          );
        });
      })
      .catch(function () {});
  }

  function clearOfflineAudioDownloads() {
    Object.keys(premadeOfflineObjectUrlCache).forEach(revokePremadeOfflineObjectUrl);
    Object.keys(backgroundOfflineObjectUrlCache).forEach(revokeBackgroundOfflineObjectUrl);
    if (!window.caches) return Promise.resolve();
    return caches.delete(OFFLINE_AUDIO_CACHE_NAME).catch(function () {});
  }

  function maybePurgeOfflineAudioForTier() {
    if (!currentUser || !currentUserProfile) return;
    var raw = (currentUserProfile.subscriptionTier || "").toString().trim().toLowerCase();
    if (!raw || raw === "starter" || raw === "creator" || raw === "pro" || raw === "basic" || raw === "premium") {
      return;
    }
    if (raw !== "free") return;
    clearOfflineAudioDownloads().then(function () {
      try {
        if (activeAdminTab === "library") renderPremade();
        if (activeAdminTab === "audio") renderAudioPage();
      } catch (_e) {}
    });
  }

  function revokePremadeOfflineObjectUrl(premadeId) {
    var id = (premadeId && String(premadeId).trim()) || "";
    if (!id || !premadeOfflineObjectUrlCache[id]) return;
    try {
      URL.revokeObjectURL(premadeOfflineObjectUrlCache[id]);
    } catch (_r) {}
    delete premadeOfflineObjectUrlCache[id];
  }

  function premadeOfflinePlaybackURL(premadeId, remoteUrl) {
    var id = (premadeId && String(premadeId).trim()) || "";
    if (id && premadeOfflineObjectUrlCache[id]) return premadeOfflineObjectUrlCache[id];
    return (remoteUrl && String(remoteUrl).trim()) || "";
  }

  function isStreamableCloudPremade(premade) {
    if (!premade || !premade.isCloudCatalog) return false;
    var url = (premade.audioURL && String(premade.audioURL).trim()) || "";
    return /^https?:/i.test(url);
  }

  function downloadPremadeForOffline(premade) {
    if (!premade || !isStreamableCloudPremade(premade)) {
      return Promise.reject(new Error("This premade is not available for offline download."));
    }
    return downloadCatalogAudioForOffline("premade", premade.id, premade.audioURL, "premade_download");
  }

  function removePremadeOfflineDownload(premadeId) {
    return deleteOfflineAudio("premade", premadeId);
  }

  function revokeBackgroundOfflineObjectUrl(backgroundId) {
    var id = (backgroundId && String(backgroundId).trim()) || "";
    if (!id || !backgroundOfflineObjectUrlCache[id]) return;
    try {
      URL.revokeObjectURL(backgroundOfflineObjectUrlCache[id]);
    } catch (_r) {}
    delete backgroundOfflineObjectUrlCache[id];
  }

  function backgroundOfflinePlaybackURL(backgroundId, remoteUrl) {
    var id = canonicalBackgroundId(backgroundId);
    if (id && backgroundOfflineObjectUrlCache[id]) return backgroundOfflineObjectUrlCache[id];
    return (remoteUrl && String(remoteUrl).trim()) || "";
  }

  function isStreamableCloudBackground(bg) {
    if (!bg || !bg.isCloudCatalog) return false;
    var url = (bg.audioURL && String(bg.audioURL).trim()) || "";
    return /^https?:/i.test(url);
  }

  function ensureBackgroundCachedForMixing(backgroundId) {
    var bgId = canonicalBackgroundId(backgroundId);
    if (!bgId || bgId === "bg-none") {
      return Promise.reject(new Error("No background selected for mixing."));
    }
    var entry = backgroundEntryById(bgId);
    if (!entry && !isKnownUserBackgroundId(bgId)) {
      return Promise.reject(new Error("Unknown background for mixing."));
    }
    if (entry && (entry.userUpload || isKnownUserBackgroundId(bgId))) return Promise.resolve();
    if (entry && (backgroundOfflineObjectUrlCache[bgId] || isStreamableCloudBackground(entry))) {
      return Promise.resolve();
    }
    return Promise.reject(new Error("Unknown background for mixing."));
  }

  function downloadBackgroundForOffline(bg) {
    if (!bg || !isStreamableCloudBackground(bg)) {
      return Promise.reject(new Error("This background is not available for offline download."));
    }
    var bgId = canonicalBackgroundId(bg.id);
    return downloadCatalogAudioForOffline("background", bgId, bg.audioURL, "background_download");
  }

  function removeBackgroundOfflineDownload(backgroundId) {
    return deleteOfflineAudio("background", canonicalBackgroundId(backgroundId));
  }

  function allBackgroundTracksForPicker() {
    var out = allAppBackgroundTracksIncludingCloud().slice();
    var none = availableBackgrounds.find(function (b) {
      return b.id === "bg-none";
    });
    if (none) out.unshift(none);
    mergedUserBackgroundMetas().forEach(function (m) {
      if (!m || !m.id) return;
      out.push({
        id: m.id,
        name: m.name || "Imported audio",
        categoryID: "my-upload",
        file: "",
        audioURL: m.audioURL || "",
        userUpload: true,
      });
    });
    return out;
  }

  function handleUserBackgroundImportSelected(ev) {
    if (!requireWebPaidTier(WEB_PAID_FEATURE_COPY.bgImport)) return;
    if (!canAddWebCustomBackground()) {
      setBackgroundsMessage(webCustomBackgroundLimitExceededMessage(), "error");
      return;
    }
    var input = ev && ev.target;
    var file = input && input.files && input.files[0] ? input.files[0] : null;
    if (input)
      try {
        input.value = "";
      } catch (_eClr) {}
    if (!file) return;
    if (typeof file.size === "number" && file.size > USER_BG_IMPORT_MAX_BYTES) {
      setBackgroundsMessage(
        "That file is too large. Maximum size is about " +
          Math.floor(USER_BG_IMPORT_MAX_BYTES / (1024 * 1024)) +
          " MB.",
        "error"
      );
      return;
    }
    var displayName = (file.name || "").trim() || "Imported audio";
    var id = newUserBackgroundId();
    setBackgroundsMessage('Importing "' + displayName + '"...', "");
    putUserBackgroundBlob(id, file)
      .then(function () {
        var next = loadUserBackgroundMetaList().filter(function (m) {
          return !(m && m.id === id);
        });
        next.unshift({ id: id, name: displayName });
        saveUserBackgroundMetaList(next);
        return uploadUserBackgroundToCloud(id, displayName, file);
      })
      .then(function () {
        setBackgroundsMessage('Imported "' + displayName + '". It appears under My Audio.', "success");
        renderAudioPage();
      })
      .catch(function (_eImp) {
        setBackgroundsMessage("Could not import that file.", "error");
      });
  }

  function backgroundRowCanPreview(b) {
    if (!b) return false;
    if (b.id === "bg-none") return false;
    return (
      !!(b.file && String(b.file).trim()) ||
      !!(b.audioURL && String(b.audioURL).trim()) ||
      !!b.userUpload ||
      !!isKnownUserBackgroundId(b.id) ||
      !!(b.audioURL && String(b.audioURL).trim())
    );
  }

  function voiceRowCanPreview(voice) {
    if (!voice || !voice.id) return false;
    if (!isWebVoiceAvailableForGeneration(voice.id)) return false;
    if ((voice.file && String(voice.file).trim()) || voiceSampleAssetUrl(voice.file)) return true;
    return !!currentUser;
  }

  var activeCategoryId = "confidence";
  var homeFlowStep = "landing";
  var homeDashboardBadgesExpanded = false;
  /** Active follow-up question sheet (one at a time). */
  var homeClarifyFlow = null;
  /**
   * Persists survey answers + optional follow-ups across survey ↔ clarify
   * (matches iOS Follow Up | Generate Script UX).
   */
  var homeDeepenState = null;
  /** getting-ready | in-the-moment | after — matches native ListenMode. */
  var selectedListenMode = "getting-ready";
  var listenModeForCurrentAnswers = null;
  /** full | quickStart — matches native CreatePath. */
  var selectedCreatePath = "full";
  var quickStartAnswers = ["", "", "", ""];
  var quickStartPageIndex = 0;
  var quickStartIntention = "";
  var quickStartAsksLength = false;
  var quickStartLength = "Short";
  /** More Personal length for admins: Auto | Short | Standard | Long. */
  var personalLength = "Auto";
  var quickStartBeliefs = [];
  var quickStartFeelings = [];
  var quickStartMoment = "";
  var quickStartBeliefNote = "";
  var quickStartFeelingNote = "";
  var quickStartMomentNote = "";
  var quickStartWhenChosen = false;
  var scriptBlocks = [{ work: "", feel: "", scene: "" }];
  var blockIndex = 0;
  var blockPart = "work";
  var selectedParts = [];
  var selectedFeelings = [];
  var feelingResponses = {};
  var feelingLineIndex = 0;
  var partDraft = "";
  var feelingDraft = "";
  var chipPages = {};
  /** Cached Daily Spark payload + playback blob URL (Starter/Creator). */
  var dailySparkState = {
    spark: null,
    loading: false,
    playing: false,
    error: null,
    objectUrl: null,
    lastFetchMs: 0,
  };

  /** Per-tab help copy (matches iOS `ScreenHelpSheet` on Home, Library, Playlists, Voices, Audio). */
  var SCREEN_HELP = {
    home: {
      title: "Home",
      content:
        "Create my affirmation audio — Choose a focus area, when you'll listen, then answer a few questions to generate personalized affirmation audio. Free includes one short sample; Starter and Creator unlock ongoing creation and voice cloning.\n\n" +
        "Daily Spark — Tap to play today's short curated affirmation (Starter and Creator).\n\n" +
        "Listen today — Tap to run your saved playlist or library shortcut. Set the target in Account → Preferences.\n\n" +
        "Dashboard — Streak, plays (tap plays to cycle today / week / month / year / total), plan, last played, milestones, and reminders status. Same Firestore fields as the iOS app.\n\n" +
        "Account — Open the person icon (top right) for settings, plans, library counts, preferences, and usage.",
    },
    library: {
      title: "Library",
      content:
        "This screen shows your affirmation scripts and the App Library catalog.\n\n" +
        "My Library / App Library — Use the segmented tabs at the top to switch views.\n\n" +
        "My Library — Expand a card to see voice and background. Tap Edit to change title, script, voice, and background in the workshop. Save when only the title changed; Save and Generate when text or listen settings changed.\n\n" +
        "• + New — Create a blank script, or use the menu for Import Audio (Starter/Creator).\n" +
        "• Chevron (▼) on the toolbar expands or collapses details on all cards at once.\n" +
        "• While audio generates, a spinner and timer appear in the top bar (number = jobs queued, up to 3).\n" +
        "• Scripts sync from Firebase across devices on the same account.\n" +
        "• A * after a title means it's a custom version of a premade script.\n\n" +
        "App Library — Pick a category to browse premade scripts. Paid: expand a card, tap Edit to customize in the workshop, then Save to My Library or Save and Generate. Free: play, save to My Library, or add to a playlist.",
    },
    playlists: {
      title: "Playlists",
      content:
        "Playlists let you group affirmation audio and play them in order (or on shuffle).\n\n" +
        "• Tap + New Playlist to create one.\n" +
        "• Tap a playlist card to open it: add or remove tracks, reorder them, or tap a track to play.\n" +
        "• Loop and Shuffle icons on the playlist detail screen control playback modes.\n" +
        "• Use the timer icon for a sleep timer (stops playback after the chosen time).\n" +
        "• Remove a track with the trash icon on that row.\n" +
        "• Playlist limits depend on your plan (Free: 2, Starter: 4, Creator: unlimited).",
    },
    "playlist-detail": {
      title: "Playlist & Player",
      content:
        "Here you can manage this playlist and control playback.\n\n" +
        "On this screen\n" +
        "• Add audio — Pick tracks from My Library or App Library.\n" +
        "• Edit — Change the playlist name and drag track order (up/down arrows).\n" +
        "• Loop / Shuffle — Toolbar icons toggle repeat and random order.\n" +
        "• Timer — Set a sleep timer from the clock icon.\n" +
        "• Tap a track row to play from that point (or pause if it's already playing).\n\n" +
        "Mini player\n" +
        "• The bar at the bottom shows what's playing. Use play/pause, stop, seek, and volume (Starter/Creator can boost above 100% if a track is quiet).\n" +
        "• Open expanded controls from the mini player when available on your device.",
    },
    voices: {
      title: "Voices",
      content:
        "Choose the voice that speaks your affirmations when you generate audio.\n\n" +
        "My Voices\n" +
        "• Your saved voices: cloned voices, added app voices, and uploaded custom voices (Starter/Creator).\n" +
        "• Starter includes up to 2 cloned voices; Creator includes up to 5.\n" +
        "• Clone opens a guided recording window—same flow as iOS.\n" +
        "• Upload Voice Audio adds a file from your computer (MP3, WAV, M4A).\n\n" +
        "App Voices\n" +
        "• Built-in voices included with the app. Tap Preview to hear any voice.\n" +
        "• Adding voices to My Voices and setting a default voice require Starter or Creator.\n" +
        "• Applying voices when generating audio may require Starter or Creator for some voices.",
    },
    audio: {
      title: "Background Audio",
      content:
        "Choose background audio that plays behind your affirmations when you generate audio.\n\n" +
        "Overview\n" +
        "• Set a default background for new scripts and generation.\n" +
        "• Custom imports in this browser stay local until you use them in a script.\n\n" +
        "My Audio\n" +
        "• Your saved tracks: uploaded files and app audio you've pinned (Starter/Creator for uploads).\n" +
        "• Imports sync across devices on Starter and Creator; this browser also keeps a local copy for faster mixing.\n\n" +
        "App Audio\n" +
        "• Cloud background tracks — same catalog as App Audio on iOS.\n" +
        "• Preview any track here. Pin to My Audio with Starter or Creator.\n" +
        "• Expand/collapse categories with the chevron on each section.\n" +
        "• Cards with a blue edge are from the extended cloud catalog.\n" +
        "• Starter and Creator can download a track for offline listening. Downloads stay in this browser until you sign out or the plan no longer includes offline audio.",
    },
  };

  /** Long tips for I am… questions (matches iOS `IAMSurveyHelp`). */
  var IAM_SURVEY_HELP_Q1 =
    "Add everything you want in your script—who you're becoming.\n\n" +
    "• Easiest: one idea per line\n" +
    "• If an idea is longer and has commas inside it, end that idea with a period so it stays one thought (commas won't be mistaken for a new idea)\n" +
    "• Short lists can stay simple: a few words or phrases per line are fine (e.g. honor, courage, patient with myself)\n" +
    "• You don't need to type \"I am\" before every line\n\n" +
    "Your script will weave these into smooth, spoken lines and include each idea.";
  /** Mirrors iOS `SurveyCategories.swift` + default placeholder from `SurveyQuestionCard`. */
  var surveyCategories = [
    {
      id: "confidence",
      name: "Confidence & Self-Worth",
      questions: [
        "What's one area where you'd like to feel more confident or worthy right now? (e.g., speaking up, accepting yourself, handling criticism)",
        "How do you want to feel about yourself on a great day?",
      ],
    },
    {
      id: "relationships",
      name: "Relationships & Love",
      questions: [
        "What aspect of your relationships would you most like to improve or attract? (e.g., deeper connections, self-love, healthier boundaries, or more passion)",
        "What does an ideal relationship feel like to you? Describe a moment or quality in a relationship that feels ideal to you",
      ],
    },
    {
      id: "success-prosperity",
      name: "Success & Prosperity",
      questions: [
        "What's your main goal right now in career, money, or abundance? (e.g., promotion, financial freedom, feeling deserving)",
        "What would success or prosperity look and feel like for you day-to-day?",
      ],
    },
    {
      id: "mental-wellbeing",
      name: "Mental Well-Being",
      questions: [
        "What's the biggest mental or emotional challenge you're facing lately? (e.g., anxiety, overwhelm, overthinking, low mood)",
        "How do you want to feel most of the time?",
      ],
    },
    {
      id: "health-fitness",
      name: "Health & Fitness",
      questions: [
        "What's your primary health or fitness focus right now? (e.g., habits, energy, body confidence, finding joy in movement)",
        "When your body and energy are at their best, what does that feel like?",
      ],
    },
    {
      id: "sports-performance",
      name: "Sports Performance",
      questions: [
        "What aspect of your mental game do you want to strengthen for peak performance? (e.g., building relentless focus and toughness under pressure, staying present one play at a time, or developing daily routines for consistency and resilience)",
        "When you're at your best in your sport, what do you feel, tell yourself or visualize? Describe the mindset, emotions, or self-talk that helps you perform at your peak.",
      ],
    },
    {
      id: "sleep-rest",
      name: "Sleep & Rest",
      questions: [
        "When will you listen, and what should this audio help with? Be specific. (e.g., in bed tonight but my mind won't switch off; need to relax 20 minutes before sleep; allow myself a nap without guilt; mornings I wake tired and want a gentler start)",
        "Describe the body and mind feeling you want by the end — use sensory detail. (e.g., eyelids heavy, jaw unclenched, breath slow and deep, limbs sinking into the mattress, mind quiet like still water, or waking light and unhurried instead of groggy)",
      ],
    },
    {
      id: "i-am",
      name: "I am…",
      questions: [
        "What do you most want to believe or embody about yourself right now? (e.g., I am confident, I am worthy of love, I am strong and resilient, I am successful)",
        "How would your life feel different if you fully believed and lived this 'I Am' statement every day? Describe the emotions, actions, or changes you would experience.",
      ],
    },
    {
      id: "other",
      name: "Custom Topic",
      questions: [
        "Describe the specific area or theme you'd like affirmations for (e.g. creativity, parenting, spirituality, recovery).",
        "What's one key challenge or desired feeling in this area?",
      ],
    },
  ];

  /** When the listener will use the audio. Present-tense scripts in all three — job, not grammar tense. */
  var LISTEN_MODE_IDS = ["getting-ready", "in-the-moment", "after"];
  var IAM_LISTEN_STEMS =
    "What do you most want to believe or embody about yourself right now? Add everything — one idea per line. (e.g., I am confident, I am worthy of love, I am strong and resilient)";

  function normalizeListenMode(raw) {
    var v = String(raw || "").trim();
    if (v === "getting-ready" || v === "in-the-moment" || v === "after") return v;
    return "getting-ready";
  }

  function listenModesFor(categoryId) {
    return LISTEN_MODE_IDS;
  }

  function clampSportsListenMode() {
    var cat = typeof selectedCategory === "function" ? selectedCategory() : null;
    if (!cat || listenModesFor(cat.id).indexOf(selectedListenMode) !== -1) return;
    selectedListenMode = "getting-ready";
    quickStartWhenChosen = false;
  }

  function defaultListenMode(categoryId) {
    var id = String(categoryId || "").trim();
    if (id === "sleep-rest" || id === "health-fitness") {
      return "in-the-moment";
    }
    return "getting-ready";
  }

  function listenModeTitle(mode, categoryId) {
    var m = normalizeListenMode(mode);
    if (categoryId === "sleep-rest") {
      if (m === "getting-ready") return "Before bed";
      if (m === "in-the-moment") return "While I rest";
      return "When I wake";
    }
    if (m === "getting-ready") return "Before it";
    if (m === "in-the-moment") return "During it";
    return "After it";
  }

  function listenModeRepeatTitle(mode, categoryId) {
    return listenModeTitle(mode, categoryId);
  }

  function listenModeRepeatHint(mode, categoryId) {
    var m = normalizeListenMode(mode);
    if (categoryId === "sleep-rest") {
      if (m === "getting-ready") return "Play this while the day winds down. Not one special night.";
      if (m === "in-the-moment") return "Play this while you rest. Slower, quieter, most nights.";
      return "Play this as you wake. Unhurried, no pep talk.";
    }
    return listenModeHint(mode, categoryId);
  }

  function listenModeQuickStartTitle(mode, categoryId) {
    return listenModeTitle(mode, categoryId);
  }

  function listenModeQuickStartHint(mode, categoryId) {
    return listenModeHint(mode, categoryId);
  }

  function isQuickStartPath() {
    return selectedCreatePath === "quickStart";
  }

  /**
   * More Personal questions. Same check as writer v2 when the flag is "admin":
   * users/{uid}.isAdmin === true. The Advanced tools toggle does not gate this.
   */
  function usesAdminPersonalQuestions() {
    return !isQuickStartPath()
      && userHasFirestoreAdmin()
      && typeof PersonalQuestions !== "undefined"
      && typeof PersonalQuestions.questions === "function";
  }

  function personalIntention() {
    return quickStartIntention === "repeat" ? "repeat" : "moment";
  }

  function normalizePersonalLength(value) {
    if (isWebFreeTier()) return "Short";
    if (value === "Auto" || value === "Short" || value === "Standard" || value === "Long") return value;
    return "Auto";
  }

  function personalQuestionsNow(catId) {
    if (!usesAdminPersonalQuestions()) return [];
    var id = catId || (selectedCategory() && selectedCategory().id) || "";
    return PersonalQuestions.questions(id, personalIntention(), normalizeListenMode(selectedListenMode));
  }

  function readPersonalFlatFromDom() {
    var flat = {};
    document.querySelectorAll("[data-personal-key]").forEach(function (field) {
      var key = field.getAttribute("data-personal-key");
      if (key) flat[key] = String(field.value || "");
    });
    return flat;
  }

  function readPersonalLengthFromDom() {
    if (isWebFreeTier()) return "Short";
    var checked = document.querySelector('input[name="gen-personal-length"]:checked');
    return normalizePersonalLength(checked && checked.value);
  }

  function personalAnswersComplete(flat, catId) {
    return personalQuestionsNow(catId).every(function (question) {
      if (!question.required) return true;
      return !!String((flat && flat[PersonalQuestions.answerKey(question)]) || "").trim();
    });
  }

  function savedPersonalAnswer(key) {
    var flat = homeDeepenState && homeDeepenState.personalFlat;
    return flat && flat[key] ? String(flat[key]) : "";
  }

  function resetQuickStartAnswers() {
    quickStartAnswers = ["", "", "", ""];
    quickStartPageIndex = 0;
    quickStartIntention = "";
    quickStartBeliefs = [];
    quickStartFeelings = [];
    quickStartMoment = "";
    quickStartBeliefNote = "";
    quickStartFeelingNote = "";
    quickStartMomentNote = "";
    quickStartWhenChosen = false;
    resetScriptBlocks();
  }

  function resetScriptBlocks() {
    scriptBlocks = [{ work: "", feel: "", scene: "" }];
    blockIndex = 0;
    blockPart = "work";
    selectedParts = [];
    selectedFeelings = [];
    feelingResponses = {};
    feelingLineIndex = 0;
    partDraft = "";
    feelingDraft = "";
    chipPages = {};
  }

  function selectionCap() {
    return isWebFreeTier() ? 1 : 3;
  }

  function partCap() {
    // Focus / goal chips ("What do you want to work on?") are one pick for every category.
    return 1;
  }

  function blockLimit() {
    return selectionCap();
  }

  function selectionLines() {
    return selectedFeelings.map(function (feeling) {
      return { feel: feeling, scene: String(feelingResponses[feeling] || "").trim() };
    }).filter(function (line) { return line.scene; });
  }

  function completeBlocks() {
    var lines = selectionLines();
    if (selectedParts.length && lines.length) {
      return selectedParts.slice(0, partCap()).map(function (work) {
        return { work: work, feel: lines[0].feel, scene: lines[0].scene, lines: lines };
      });
    }
    return [];
  }

  function blockPieceCount(blocks) {
    if (selectedFeelings.length) return selectedFeelings.length;
    if (blocks && blocks[0] && blocks[0].lines && blocks[0].lines.length) return blocks[0].lines.length;
    return blocks ? blocks.length : 0;
  }

  function linesReady() {
    return selectedFeelings.length > 0 && selectedFeelings.every(function (feeling) {
      return String(feelingResponses[feeling] || "").trim();
    });
  }

  function blockListenLabel(count) {
    if (count <= 1) return "About 45 seconds";
    if (count === 2) return "About a minute";
    if (count === 3) return "About a minute and a half";
    if (count === 4) return "About 2 minutes";
    if (count === 5) return "About 2 and a half minutes";
    return "About 3 minutes";
  }

  function lengthForBlockCount(count) {
    if (count >= 4) return "Long";
    if (count >= 2) return "Medium";
    return "Short";
  }

  function isRepeatListen() {
    return quickStartIntention === "repeat";
  }

  function quickStartScreens() {
    if (typeof QuickStartChips === "undefined") return ["intention"];
    return QuickStartChips.screens(quickStartIntention, quickStartAsksLength);
  }

  function phrasesWithNote(selected, note) {
    var list = (selected || []).map(function (s) { return String(s || "").trim(); }).filter(Boolean);
    var extra = String(note || "").trim();
    if (extra && !list.some(function (s) { return s.toLowerCase() === extra.toLowerCase(); })) list.push(extra);
    return list;
  }

  function quickStartMomentValue() {
    var note = String(quickStartMomentNote || "").trim();
    return note || String(quickStartMoment || "").trim();
  }

  function quickStartPhraseList() {
    var list = [];
    if (quickStartIntention === "moment") {
      var moment = quickStartMomentValue();
      if (moment) list.push(moment);
    } else {
      list = list.concat(phrasesWithNote(quickStartBeliefs, quickStartBeliefNote));
    }
    return list.concat(phrasesWithNote(quickStartFeelings, quickStartFeelingNote));
  }

  function toggleCapped(list, value, cap, note) {
    var next = (list || []).slice();
    var idx = next.findIndex(function (s) { return String(s).toLowerCase() === String(value).toLowerCase(); });
    if (idx >= 0) {
      next.splice(idx, 1);
      return next;
    }
    var extra = String(note || "").trim();
    var extraCounts = extra && !next.some(function (s) { return s.toLowerCase() === extra.toLowerCase(); });
    if (next.length + (extraCounts ? 1 : 0) >= cap) return next;
    next.push(value);
    return next;
  }

  function quickStartScreenReady(screen) {
    var chips = typeof QuickStartChips !== "undefined" ? QuickStartChips : null;
    if (!chips) return false;
    if (screen === "intention") return quickStartIntention === "repeat" || quickStartIntention === "moment";
    if (screen === "length") return true;
    if (screen === "when") return !!quickStartWhenChosen;
    if (screen === "moment") return !!quickStartMomentValue();
    if (screen === "beliefs") {
      var cap = chips.beliefPickCount(quickStartLength);
      var count = phrasesWithNote(quickStartBeliefs, quickStartBeliefNote).length;
      return count >= 1 && quickStartBeliefs.length <= cap;
    }
    if (screen === "feelings") {
      var feelCap = chips.feelingPickCount(quickStartLength);
      var feelCount = phrasesWithNote(quickStartFeelings, quickStartFeelingNote).length;
      return feelCount >= 1 && quickStartFeelings.length <= feelCap;
    }
    return false;
  }

  function listenModeHint(mode, categoryId) {
    var m = normalizeListenMode(mode);
    if (categoryId === "sleep-rest") {
      if (m === "getting-ready") return "Settle the day and get ready for rest — sofa, bath, or the start of bedtime.";
      if (m === "in-the-moment") return "Stay with you while you rest or fall asleep — quiet the mind, slow the body.";
      return "A gentle wake-up — unhurried, light, no pep talk.";
    }
    if (m === "getting-ready") return "I'll listen while I'm getting ready.";
    if (m === "in-the-moment") return "I'll listen while I'm in it.";
    return "I'll listen once it's over.";
  }

  var LISTEN_MODE_QUESTIONS = {
    confidence: {
      "getting-ready": [
        "What's coming up where you want to feel more confident walking in? (a conversation, a room, a decision)",
        "How do you want to feel in your body as you get ready — before you step in?",
      ],
      "in-the-moment": [
        "Where are you while this plays, and what are you doing? (in the meeting, on a call, walking into the room)",
        "How do you want to feel about yourself right now, in this moment?",
      ],
      after: [
        "What just happened, or what are you coming down from? (a talk, a hard moment, a long day)",
        "How do you want to feel as you settle — what do you want to keep?",
      ],
    },
    relationships: {
      "getting-ready": [
        "What interaction are you preparing for? (a conversation, a date, showing up, holding a boundary)",
        "How do you want to feel as you walk into it?",
      ],
      "in-the-moment": [
        "Who are you with (or thinking of) while this plays, and what's happening?",
        "How do you want to feel and show up right now?",
      ],
      after: [
        "What conversation or moment are you coming out of?",
        "How do you want to feel as you settle — connected, clear, at ease with yourself?",
      ],
    },
    "success-prosperity": {
      "getting-ready": [
        "What are you about to do for work, money, or a goal? (a pitch, a work block, a decision)",
        "How do you want to feel walking into that — capable, clear, already in motion?",
      ],
      "in-the-moment": [
        "What are you doing while this plays? (at the desk, on a call, making the next move)",
        "How do you want to feel in this stretch of work?",
      ],
      after: [
        "What work or goal moment are you closing out?",
        "How do you want to feel as you step away — complete, not still spinning?",
      ],
    },
    "mental-wellbeing": {
      "getting-ready": [
        "What part of the day are you heading into where you want more steadiness?",
        "How do you want to feel as you start — in your body and mind?",
      ],
      "in-the-moment": [
        "What's going on right now while this plays? (a busy stretch, a hard feeling, a regular afternoon)",
        "How do you want to feel in your body in this moment?",
      ],
      after: [
        "What are you coming down from? (a spike of worry, a long day, a hard conversation)",
        "How do you want to feel as you settle — quieter, safer, more yourself?",
      ],
    },
    "health-fitness": {
      "getting-ready": [
        "What are you about to do for your body? (a workout, a meal, the sauna, a walk, stretching)",
        "How do you want to feel walking into it?",
      ],
      "in-the-moment": [
        "What are you doing for your body while this plays? (moving, cooking, recovering, in the sauna)",
        "How do you want to feel in your body right now?",
      ],
      after: [
        "What did you just do for your body, or what are you closing out?",
        "How do you want to feel as you recover or settle?",
      ],
    },
    "sports-performance": {
      "getting-ready": [
        "What are you preparing for? (practice, a game, a race, a hard session)",
        "What mindset or self-talk do you want as you walk in?",
      ],
      "in-the-moment": [
        "What's happening while this plays? (training, competing, between plays)",
        "What do you want to feel and tell yourself in this moment — this play, this breath?",
      ],
      after: [
        "What session or competition are you coming out of?",
        "How do you want to feel as you reset — what stays, what can complete?",
      ],
    },
    "sleep-rest": {
      "getting-ready": [
        "What's still with you from the day, and what's your wind-down setup? (couch, lights, phone away — you don't need to solve the day)",
        "How do you want your body and mind to feel as you get ready for rest?",
      ],
      "in-the-moment": [
        "Where are you as you rest — in bed, on the couch, taking a nap — and what's the room like?",
        "Describe the body and mind feeling you want: heavy, slow breath, quiet, safe, drowsy.",
      ],
      after: [
        "How do mornings usually start for you, and how do you want this wake-up to feel?",
        "What does a gentle, unhurried start feel like in your body?",
      ],
    },
    "i-am": {
      "getting-ready": [
        IAM_LISTEN_STEMS,
        "You're about to step into something. How would it feel in your body to already be that person walking in?",
      ],
      "in-the-moment": [
        IAM_LISTEN_STEMS,
        "You're in it right now. Where are you, and how does living these truths feel in your body in this moment?",
      ],
      after: [
        IAM_LISTEN_STEMS,
        "The moment is done. How do you want these truths to feel as you settle — in your body and in who you are?",
      ],
    },
    other: {
      "getting-ready": [
        "Describe the theme, and what you're about to step into. (e.g. creativity, parenting, spirituality, recovery)",
        "How do you want to feel getting ready?",
      ],
      "in-the-moment": [
        "Describe the theme, and what you're doing while this plays.",
        "How do you want to feel right now?",
      ],
      after: [
        "Describe the theme, and what you're coming out of.",
        "How do you want to feel as you settle?",
      ],
    },
  };

  function questionsForListenMode(categoryId, listenMode) {
    var id = String(categoryId || "").trim() || "other";
    var mode = normalizeListenMode(listenMode);
    var byCat = LISTEN_MODE_QUESTIONS[id] || LISTEN_MODE_QUESTIONS.other;
    return (byCat[mode] || byCat["getting-ready"] || ["Question 1", "Question 2"]).slice();
  }

  function iamSurveyHelpQ2(listenMode) {
    var m = normalizeListenMode(listenMode);
    if (m === "in-the-moment") {
      return "Name how these truths feel in your body right now — not someday. Honest fragments are enough.";
    }
    if (m === "after") {
      return "Name how you want these truths to feel as you settle — after the moment, still you.";
    }
    return "Name how it feels in your body to already be that person before you walk in — chest, breath, posture, warmth.";
  }

  function sleepRestSurveyHelpDetail(questionIndex, listenMode) {
    var m = normalizeListenMode(listenMode);
    var idx = questionIndex | 0;
    if (m === "getting-ready") {
      return idx === 0
        ? "You don't need to solve the day. Name what's still with you in a few words so the script can help you set it down."
        : "Sensory detail: jaw, shoulders, breath, the room. How rest starts to feel as you get ready.";
    }
    if (m === "after") {
      return idx === 0
        ? "Mornings vary. Say how you usually wake and how you want this one to feel — unhurried, not a rally."
        : "Gentle body detail: light, breath, no rush. Waking, not winding down.";
    }
    return idx === 0
      ? "Where you are matters — bed, couch, nap. Mention light, sound, and whether your eyes are closed."
      : "Name what you want in your body and mind: heavy eyelids, unclenched jaw, slow exhale, limbs sinking, mind quiet like still water.";
  }

  function surveyQuestionHelpDetail(catId, questionIndex, listenMode) {
    if (catId === "i-am") {
      if (questionIndex === 0) return IAM_SURVEY_HELP_Q1;
      if (questionIndex === 1) return iamSurveyHelpQ2(listenMode);
      return null;
    }
    if (catId === "sleep-rest") {
      return sleepRestSurveyHelpDetail(questionIndex, listenMode);
    }
    return null;
  }

  function surveyQuestionHelpPlaceholder(catId, questionIndex, listenMode) {
    var m = normalizeListenMode(listenMode);
    if (catId === "i-am") {
      if (questionIndex === 0) {
        return "Share as much as you like—the more specific, the better your script.";
      }
      if (m === "in-the-moment") return "e.g. At my desk — warm, grounded, these words true in my body right now";
      if (m === "after") return "e.g. Quiet pride, still myself, the moment complete";
      return "e.g. Steady in my chest, shoulders back, already belonging as I walk in";
    }
    if (catId === "sleep-rest") {
      if (m === "getting-ready") {
        return questionIndex === 0
          ? "e.g. Work still looping; on the couch, lights dim, phone in the other room"
          : "e.g. Shoulders dropping, breath slower, room getting quieter";
      }
      if (m === "after") {
        return questionIndex === 0
          ? "e.g. I usually wake already rushing — I want a slower first ten minutes"
          : "e.g. Soft light, unhurried breath, body waking without a jolt";
      }
      return questionIndex === 0
        ? "e.g. In bed, lights off, fan on, eyes closed"
        : "e.g. Slow breath, shoulders dropped, legs heavy, mind finally quiet and safe";
    }
    return null;
  }

  function surveyIntakeSectionSubtitle(catId, listenMode) {
    return "Optional — what usually gets in the way (the script won’t repeat those words)";
  }

  function surveyIntakeObstacleForCategory(catId, listenMode) {
    var m = normalizeListenMode(listenMode);
    if (catId === "sleep-rest") {
      if (m === "getting-ready") {
        return "What usually gets between you and winding down? (optional — e.g., mind still on the day, body stays tense)";
      }
      if (m === "in-the-moment") {
        return "What usually keeps rest from coming? (optional — e.g., thoughts looping, jaw tight)";
      }
      return "What usually makes mornings hard? (optional — e.g., waking already rushed)";
    }
    if (m === "getting-ready") return "What usually gets in the way before you start? (optional)";
    if (m === "in-the-moment") return "What usually pulls you out of this moment? (optional)";
    return "What are you still carrying now that it's done? (optional)";
  }


  function surveyIntakeObstaclePlaceholder(catId, listenMode) {
    if (catId === "sleep-rest") {
      return normalizeListenMode(listenMode) === "after"
        ? "e.g. I wake already rushing"
        : "e.g. Thoughts keep looping — shoulders tight";
    }
    return "Optional";
  }


  function intakeContextMissingMessage(listenMode) {
    var m = normalizeListenMode(listenMode);
    if (m === "in-the-moment") {
      return "Add where you are while this plays — a concrete place or moment.";
    }
    if (m === "after") {
      return "Add where you are now that it's done — a concrete place or moment.";
    }
    return "Add where you are and what's about to happen — a concrete place or moment.";
  }

  function clearCreateAnswersForListenModeChange() {
    if (homeDeepenState) {
      homeDeepenState.q1 = "";
      homeDeepenState.q2 = "";
      homeDeepenState.intakeObstacle = "";
      homeDeepenState.intakeContext = "";
      homeDeepenState.intakeFeeling = "";
      homeDeepenState.clarifyingAnswers = {};
      homeDeepenState.followUpStep = 0;
      homeDeepenState.personalFlat = {};
      homeDeepenState.listenMode = selectedListenMode;
    }
    homeClarifyFlow = null;
  }

  function confirmListenModeAndStartSurvey(displayName) {
    if (listenModeForCurrentAnswers && listenModeForCurrentAnswers !== selectedListenMode) {
      clearCreateAnswersForListenModeChange();
    }
    listenModeForCurrentAnswers = selectedListenMode;
    quickStartWhenChosen = true;
    if (homeDeepenState) homeDeepenState.listenMode = selectedListenMode;
    if (isQuickStartPath()) {
      if (!scriptBlocks.length) resetScriptBlocks();
      setHomeFlowStep("blocks", displayName);
      return;
    }
    resetScriptBlocks();
    setHomeFlowStep("survey", displayName);
  }

  // Matches iOS SurveyViewModel / functions CLARIFY_TURN_GOALS (positive identity first).
  var CLARIFY_TURN_GOALS = [
    "Invite the positive standard or identity you want to live — not struggle labels.",
    "Next: a concrete scene for this listen — where they are and what's happening.",
    "One moment you already showed up, or how it feels in your body at your best.",
  ];
  var REPEAT_CLARIFY_TURN_GOALS = [
    "An example of where or when you want to feel that way — not a specific plan this week.",
    "What that feeling is like when it’s there.",
    "One more detail that helps the script stay with that feeling.",
  ];

  function clarifyingTurnGoal(step) {
    if (isQuickStartPath()) {
      return "One concrete detail: where you are, who is there, or the first thing you do.";
    }
    var goals = isRepeatListen() ? REPEAT_CLARIFY_TURN_GOALS : CLARIFY_TURN_GOALS;
    var idx = Math.max(0, Math.min(step, goals.length - 1));
    return goals[idx];
  }

  /** Drop the space a writer sometimes leaves before a TTS tag on later paragraphs. */
  function normalizeScriptParagraphs(text) {
    if (typeof PersonalQuestions !== "undefined" && typeof PersonalQuestions.normalizeScriptParagraphs === "function") {
      return PersonalQuestions.normalizeScriptParagraphs(text);
    }
    return String(text || "")
      .replace(/\r\n/g, "\n")
      .split("\n")
      .map(function (line) { return line.replace(/^[ \t]+/, ""); })
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  var DEFAULT_TONE_BY_CATEGORY = {
    confidence: "Motivational",
    "health-fitness": "Motivational",
    "i-am": "Motivational",
    "sports-performance": "Motivational",
    "success-prosperity": "Assertive",
    "mental-wellbeing": "Compassionate",
    relationships: "Compassionate",
    "sleep-rest": "Calming",
    other: "Calming",
  };

  var TONE_VOICE_POOLS = {
    confidence: {
      Calming: ["rJ9XoWu8gbUhVKZnKY8X", "l32B8XDoylOsZKiSdfhE", "1wGbFxmAM3Fgw63G1zZJ"],
      Motivational: ["lxYfHSkYm1EzQzGhdbfc", "rJ9XoWu8gbUhVKZnKY8X", "uju3wxzG5OhpWcoi3SMy"],
      Compassionate: ["l32B8XDoylOsZKiSdfhE", "1wGbFxmAM3Fgw63G1zZJ", "rJ9XoWu8gbUhVKZnKY8X"],
      Assertive: ["EkK5I93UQWFDigLMpZcX", "ZthjuvLPty3kTMaNKVKb", "5F6a8n4ijdCrImoXgxM9"],
    },
    "sports-performance": {
      Calming: ["dPah2VEoifKnZT37774q", "gUABw7pXQjhjt0kNFBTF", "lnieQLGTodpbhjpZtg1k"],
      Motivational: ["EkK5I93UQWFDigLMpZcX", "87tjwokZlpNU7QL3HaLP", "5F6a8n4ijdCrImoXgxM9"],
      Compassionate: ["kqVT88a5QfII1HNAEPTJ", "MFZUKuGQUsGJPQjTS4wC", "rJ9XoWu8gbUhVKZnKY8X"],
      Assertive: ["87tjwokZlpNU7QL3HaLP", "EkK5I93UQWFDigLMpZcX", "5F6a8n4ijdCrImoXgxM9"],
    },
    "sleep-rest": {
      Calming: ["8LVfoRdkh4zgjr8v5ObE", "l32B8XDoylOsZKiSdfhE", "1wGbFxmAM3Fgw63G1zZJ"],
      Motivational: ["8LVfoRdkh4zgjr8v5ObE", "1wGbFxmAM3Fgw63G1zZJ", "l32B8XDoylOsZKiSdfhE"],
      Compassionate: ["A7LE95x99tn9HChsblA6", "8LVfoRdkh4zgjr8v5ObE", "l32B8XDoylOsZKiSdfhE"],
      Assertive: ["dPah2VEoifKnZT37774q", "8LVfoRdkh4zgjr8v5ObE", "kqVT88a5QfII1HNAEPTJ"],
    },
    "success-prosperity": {
      Calming: ["gUABw7pXQjhjt0kNFBTF", "NtS6nEHDYMQC9QczMQuq", "lnieQLGTodpbhjpZtg1k"],
      Motivational: ["uju3wxzG5OhpWcoi3SMy", "lxYfHSkYm1EzQzGhdbfc", "ZthjuvLPty3kTMaNKVKb"],
      Assertive: ["ZthjuvLPty3kTMaNKVKb", "5F6a8n4ijdCrImoXgxM9", "lnieQLGTodpbhjpZtg1k"],
      Compassionate: ["FVQMzxJGPUBtfz1Azdoy", "l32B8XDoylOsZKiSdfhE", "1wGbFxmAM3Fgw63G1zZJ"],
    },
    "mental-wellbeing": {
      Calming: ["l32B8XDoylOsZKiSdfhE", "1wGbFxmAM3Fgw63G1zZJ", "8LVfoRdkh4zgjr8v5ObE"],
      Motivational: ["8LVfoRdkh4zgjr8v5ObE", "rJ9XoWu8gbUhVKZnKY8X", "MFZUKuGQUsGJPQjTS4wC"],
      Compassionate: ["8LVfoRdkh4zgjr8v5ObE", "1wGbFxmAM3Fgw63G1zZJ", "l32B8XDoylOsZKiSdfhE"],
      Assertive: ["dPah2VEoifKnZT37774q", "gUABw7pXQjhjt0kNFBTF", "lnieQLGTodpbhjpZtg1k"],
    },
    relationships: {
      Calming: ["l32B8XDoylOsZKiSdfhE", "1wGbFxmAM3Fgw63G1zZJ", "rJ9XoWu8gbUhVKZnKY8X"],
      Motivational: ["lxYfHSkYm1EzQzGhdbfc", "rJ9XoWu8gbUhVKZnKY8X", "l32B8XDoylOsZKiSdfhE"],
      Compassionate: ["l32B8XDoylOsZKiSdfhE", "1wGbFxmAM3Fgw63G1zZJ", "8LVfoRdkh4zgjr8v5ObE"],
      Assertive: ["gUABw7pXQjhjt0kNFBTF", "lxYfHSkYm1EzQzGhdbfc", "FVQMzxJGPUBtfz1Azdoy"],
    },
    "health-fitness": {
      Calming: ["1wGbFxmAM3Fgw63G1zZJ", "8LVfoRdkh4zgjr8v5ObE", "l32B8XDoylOsZKiSdfhE"],
      Motivational: ["ZthjuvLPty3kTMaNKVKb", "uju3wxzG5OhpWcoi3SMy", "87tjwokZlpNU7QL3HaLP"],
      Compassionate: ["FVQMzxJGPUBtfz1Azdoy", "8LVfoRdkh4zgjr8v5ObE", "1wGbFxmAM3Fgw63G1zZJ"],
      Assertive: ["EkK5I93UQWFDigLMpZcX", "87tjwokZlpNU7QL3HaLP", "ZthjuvLPty3kTMaNKVKb"],
    },
    other: {
      Calming: ["NtS6nEHDYMQC9QczMQuq", "MFZUKuGQUsGJPQjTS4wC", "8LVfoRdkh4zgjr8v5ObE"],
      Motivational: ["uju3wxzG5OhpWcoi3SMy", "lxYfHSkYm1EzQzGhdbfc", "lnieQLGTodpbhjpZtg1k"],
      Compassionate: ["MFZUKuGQUsGJPQjTS4wC", "l32B8XDoylOsZKiSdfhE", "1wGbFxmAM3Fgw63G1zZJ"],
      Assertive: ["ZthjuvLPty3kTMaNKVKb", "lnieQLGTodpbhjpZtg1k", "gUABw7pXQjhjt0kNFBTF"],
    },
    "i-am": {
      Calming: ["rJ9XoWu8gbUhVKZnKY8X", "l32B8XDoylOsZKiSdfhE", "8LVfoRdkh4zgjr8v5ObE"],
      Motivational: ["lxYfHSkYm1EzQzGhdbfc", "rJ9XoWu8gbUhVKZnKY8X", "uju3wxzG5OhpWcoi3SMy"],
      Compassionate: ["rJ9XoWu8gbUhVKZnKY8X", "l32B8XDoylOsZKiSdfhE", "1wGbFxmAM3Fgw63G1zZJ"],
      Assertive: ["lxYfHSkYm1EzQzGhdbfc", "lnieQLGTodpbhjpZtg1k", "ZthjuvLPty3kTMaNKVKb"],
    },
  };

  var TONE_BACKGROUND_OVERRIDES = {
    confidence: {
      Calming: "bg-calm-groove",
      Motivational: "bg-momentum-desire",
      Compassionate: "bg-warm-melody",
      Assertive: "bg-relentless-edge-surge",
    },
    "sports-performance": {
      Calming: "bg-meditation",
      Motivational: "bg-relentless-edge-surge",
      Compassionate: "bg-recovery-glow",
      Assertive: "bg-relentless-edge-surge",
    },
    "sleep-rest": {
      Calming: "bg-theta-peace-drift",
      Motivational: "bg-inner-calm",
      Compassionate: "bg-theta-peace-drift",
      Assertive: "bg-inner-calm",
    },
    "i-am": {
      Calming: "bg-kindness-melody",
      Motivational: "bg-momentum-desire",
      Compassionate: "bg-kindness-melody",
      Assertive: "bg-momentum-desire",
    },
  };

  // Published backgroundCatalog ids. Free and paid suggestions both use these cloud tracks.
  var TONE_BACKGROUND_CATALOG_IDS = {
    confidence: {
      Calming: "bg-cloud-918c480a-0cce-4bf7-8531-355ed3e4b52a",
      Motivational: "bg-cloud-4df443d6-ca88-4c67-8672-0dfdef848c82",
      Compassionate: "bg-cloud-899c1983-462f-4800-bcb9-915be96d36d7",
      Assertive: "bg-cloud-634c9bfc-de24-4747-badf-0387c3c52054",
    },
    relationships: {
      Calming: "bg-cloud-175bd932-7e91-4c78-b2c9-197884308856",
      Motivational: "bg-cloud-cbe7ea74-e9be-4c2b-99ec-4449a99434d7",
      Compassionate: "bg-cloud-e9824510-6eef-458f-89fd-b6988458761f",
      Assertive: "bg-cloud-9c815566-5d6b-4e27-8b1f-dc4bd1468d69",
    },
    "success-prosperity": {
      Calming: "bg-cloud-e79eb3a6-b979-4348-82fd-f21373b44409",
      Motivational: "bg-cloud-95a0fae1-48b4-4027-9fec-838142e0989b",
      Compassionate: "bg-cloud-899c1983-462f-4800-bcb9-915be96d36d7",
      Assertive: "bg-cloud-95a0fae1-48b4-4027-9fec-838142e0989b",
    },
    "mental-wellbeing": {
      Calming: "bg-cloud-261c461c-9e3c-4004-b278-22d88c6edab9",
      Motivational: "bg-cloud-4c06505e-d86c-4854-b739-213830f39e3c",
      Compassionate: "bg-cloud-d03fab66-badd-40c4-8b38-3de8aaaea90a",
      Assertive: "bg-cloud-ce6cdedf-1bfc-4a20-a2ab-f836b69a3c6a",
    },
    "health-fitness": {
      Calming: "bg-cloud-90fc9ceb-438a-4812-a538-77f4b357a4aa",
      Motivational: "bg-cloud-76ee2191-c291-475f-bd31-91cedcf686bc",
      Compassionate: "bg-cloud-918c480a-0cce-4bf7-8531-355ed3e4b52a",
      Assertive: "bg-cloud-4df443d6-ca88-4c67-8672-0dfdef848c82",
    },
    "sports-performance": {
      Calming: "bg-cloud-2d9d9e4f-7e96-42a4-a6ad-db1c57a84513",
      Motivational: "bg-cloud-6b54c80d-10aa-4d20-b9ac-56714330cd0b",
      Compassionate: "bg-cloud-7195ed22-f5f1-4881-887a-4dcc98c1c3e1",
      Assertive: "bg-cloud-3d975bae-f10e-4b89-84d8-a862d8ad2d83",
    },
    "i-am": {
      Calming: "bg-cloud-e9824510-6eef-458f-89fd-b6988458761f",
      Motivational: "bg-cloud-184c7b14-72ef-4c23-8844-288ed466eeed",
      Compassionate: "bg-cloud-e9824510-6eef-458f-89fd-b6988458761f",
      Assertive: "bg-cloud-634c9bfc-de24-4747-badf-0387c3c52054",
    },
    "sleep-rest": {
      Calming: "bg-cloud-21e71fad-d77b-4ab7-a10c-1a75d526b65c",
      Motivational: "bg-cloud-0198adfc-6073-4b2f-a98c-56a8d59a306a",
      Compassionate: "bg-cloud-df4c333d-fbe6-490c-a2e5-853d8341fa3a",
      Assertive: "bg-cloud-df4c333d-fbe6-490c-a2e5-853d8341fa3a",
    },
    other: {
      Calming: "bg-cloud-d03fab66-badd-40c4-8b38-3de8aaaea90a",
      Motivational: "bg-cloud-184c7b14-72ef-4c23-8844-288ed466eeed",
      Compassionate: "bg-cloud-899c1983-462f-4800-bcb9-915be96d36d7",
      Assertive: "bg-cloud-317d0d35-ce79-486b-ac15-d4e75fbe6c31",
    },
  };

  var CATEGORY_MEDIA_RECOMMENDATIONS = {
    confidence: { voiceID: "rJ9XoWu8gbUhVKZnKY8X", backgroundID: "bg-calm-groove", voiceName: "Lori", backgroundName: "Calm Groove" },
    relationships: { voiceID: "l32B8XDoylOsZKiSdfhE", backgroundID: "bg-warm-melody", voiceName: "Carla", backgroundName: "Warm Melody" },
    "success-prosperity": { voiceID: "xctasy8XvGp2cVO9HL9k", backgroundID: "bg-momentum-desire", voiceName: "Samantha", backgroundName: "Momentum Desire" },
    "mental-wellbeing": { voiceID: "l32B8XDoylOsZKiSdfhE", backgroundID: "bg-inner-calm", voiceName: "Carla", backgroundName: "Inner Calm" },
    "health-fitness": { voiceID: "l32B8XDoylOsZKiSdfhE", backgroundID: "bg-recovery-glow", voiceName: "Carla", backgroundName: "Recovery Glow" },
    "sports-performance": { voiceID: "87tjwokZlpNU7QL3HaLP", backgroundID: "bg-relentless-edge-surge", voiceName: "Zane", backgroundName: "Relentless Edge Surge" },
    "sleep-rest": { voiceID: "8LVfoRdkh4zgjr8v5ObE", backgroundID: "bg-theta-peace-drift", voiceName: "Clara", backgroundName: "Theta Peace Drift" },
    "i-am": { voiceID: "rJ9XoWu8gbUhVKZnKY8X", backgroundID: "bg-kindness-melody", voiceName: "Lori", backgroundName: "Kindness Melody" },
    other: { voiceID: "lnieQLGTodpbhjpZtg1k", backgroundID: "bg-meditation", voiceName: "Bill", backgroundName: "Meditation Background" },
  };

  function defaultToneForCategory(categoryId) {
    var id = String(categoryId || "").trim();
    return DEFAULT_TONE_BY_CATEGORY[id] || "Calming";
  }

  function recommendedMediaForCategory(categoryId, tone) {
    var id = String(categoryId || "").trim();
    if (!id) return null;
    var toneKey = tone || defaultToneForCategory(id);
    var legacy = CATEGORY_MEDIA_RECOMMENDATIONS[id];
    var pool =
      TONE_VOICE_POOLS[id] && TONE_VOICE_POOLS[id][toneKey]
        ? TONE_VOICE_POOLS[id][toneKey]
        : legacy
          ? [legacy.voiceID]
          : [];
    var voiceID = null;
    for (var vi = 0; vi < pool.length; vi++) {
      if (!isWebFreeTier() || isWebVoiceAvailableForGeneration(pool[vi])) {
        voiceID = pool[vi];
        break;
      }
    }
    if (!voiceID && pool.length) voiceID = pool[0];
    if (!voiceID && legacy) voiceID = legacy.voiceID;
    var backgroundID = "";
    if (TONE_BACKGROUND_CATALOG_IDS[id] && TONE_BACKGROUND_CATALOG_IDS[id][toneKey]) {
      backgroundID = TONE_BACKGROUND_CATALOG_IDS[id][toneKey];
    } else if (TONE_BACKGROUND_OVERRIDES[id] && TONE_BACKGROUND_OVERRIDES[id][toneKey]) {
      backgroundID = TONE_BACKGROUND_OVERRIDES[id][toneKey];
    } else if (legacy) {
      backgroundID = legacy.backgroundID;
    }
    backgroundID = canonicalBackgroundId(backgroundID);
    if (!voiceID || !backgroundID) return legacy || null;
    return {
      voiceID: voiceID,
      backgroundID: backgroundID,
      voiceName: voiceNameById(voiceID) || (legacy && legacy.voiceName) || "Voice",
      backgroundName: backgroundNameById(backgroundID) || (legacy && legacy.backgroundName) || "Background",
    };
  }

  function applyCategoryMediaRecommendations(categoryId, tone) {
    var rec = recommendedMediaForCategory(categoryId, tone);
    if (!rec) return null;
    if (!accountDefaultVoiceId() && rec.voiceID) {
      selectedVoiceId = preferredWebVoiceId(rec.voiceID);
    }
    if (!accountDefaultBackgroundId() && rec.backgroundID) {
      selectedBackgroundId = preferredWebBackgroundId(rec.backgroundID);
    }
    return rec;
  }

  var LISTEN_MATCH_NOT_FEATURED_VOICE_IDS = {
    BpjGufoPiobT79j2vtj4: true,
  };

  function listenEnergyFromTone(tone) {
    return tone === "Motivational" || tone === "Assertive" ? "Upbeat" : "Relaxed";
  }

  function primaryToneForListenEnergy(energy, categoryId) {
    var id = String(categoryId || "").trim();
    if (id === "sleep-rest") return "Calming";
    if (energy === "Upbeat") {
      return id === "success-prosperity" || id === "sports-performance" ? "Assertive" : "Motivational";
    }
    return id === "relationships" || id === "mental-wellbeing" ? "Compassionate" : "Calming";
  }

  function inferredListenVoicePreference(voiceID) {
    var voice = availableVoices.find(function (v) {
      return v.id === voiceID;
    });
    if (!voice || !voice.gender) return "Either";
    if (voice.gender === "female") return "Woman";
    if (voice.gender === "male") return "Man";
    return "Either";
  }

  function inferredListenEnergy(categoryID, toneRaw, backgroundID) {
    if (String(categoryID || "").trim() === "sleep-rest") return "Relaxed";
    if (toneRaw) return listenEnergyFromTone(toneRaw);
    var bed = backgroundTrackById(backgroundID);
    if (bed && bed.categoryID === "bg-upbeat") return "Upbeat";
    return listenEnergyFromTone(defaultToneForCategory(categoryID));
  }

  function listenMatchVoiceMatches(voice, preference) {
    if (!voice) return false;
    if (preference === "Woman") return voice.gender === "female";
    if (preference === "Man") return voice.gender === "male";
    return true;
  }

  function listenMatchCardsFromPairs(pairs) {
    return (pairs || [])
      .map(function (pair) {
        var voice = availableVoices.find(function (v) {
          return v.id === pair[0];
        });
        if (!voice) return null;
        return {
          voiceID: pair[0],
          backgroundID: canonicalBackgroundId(pair[1]),
          voiceName: voice.name,
          backgroundName: backgroundNameById(pair[1]),
          voiceDescription: voice.description || "",
          badge: pair[2],
          id: pair[0] + "|" + pair[1],
        };
      })
      .filter(Boolean);
  }

  function listenMatchFreeCards(energy, preference) {
    var bill = "lnieQLGTodpbhjpZtg1k";
    var clara = "8LVfoRdkh4zgjr8v5ObE";
    var ivanna = "YgzytRZyVmEux6PCtJYB";
    var key = preference + "|" + energy;
    var pairs;
    if (key === "Woman|Relaxed") {
      pairs = [
        [clara, "bg-meditation", "Suggested"],
        [ivanna, "bg-rain", "Also fits"],
        [clara, "bg-none", "Voice only"],
      ];
    } else if (key === "Woman|Upbeat") {
      pairs = [
        [ivanna, "bg-rain", "Suggested"],
        [clara, "bg-rain", "Also fits"],
        [ivanna, "bg-none", "Voice only"],
      ];
    } else if (key === "Man|Relaxed") {
      pairs = [
        [bill, "bg-meditation", "Suggested"],
        [bill, "bg-rain", "Also fits"],
        [bill, "bg-none", "Voice only"],
      ];
    } else if (key === "Man|Upbeat") {
      pairs = [
        [bill, "bg-rain", "Suggested"],
        [bill, "bg-none", "Voice only"],
        [bill, "bg-meditation", "Also fits"],
      ];
    } else if (key === "Either|Relaxed") {
      pairs = [
        [clara, "bg-meditation", "Suggested"],
        [bill, "bg-meditation", "Also fits"],
        [ivanna, "bg-rain", "Another match"],
      ];
    } else {
      pairs = [
        [bill, "bg-rain", "Suggested"],
        [ivanna, "bg-none", "Voice only"],
        [clara, "bg-rain", "Also fits"],
      ];
    }
    return listenMatchCardsFromPairs(pairs);
  }

  function listenMatchHeroCards(categoryID, energy, preference) {
    if (energy !== "Relaxed" || String(categoryID || "") === "sleep-rest") return null;
    var approvedTone = primaryToneForListenEnergy(energy, categoryID);
    var approved = recommendedMediaForCategory(categoryID, approvedTone);
    var approvedVoice = approved && availableVoices.find(function (v) {
      return v.id === approved.voiceID;
    });
    if (
      approvedVoice &&
      listenMatchVoiceMatches(approvedVoice, preference) &&
      isWebVoiceAvailableForGeneration(approved.voiceID) &&
      isWebBackgroundAvailableForGeneration(approved.backgroundID)
    ) {
      return null;
    }
    var carla = "l32B8XDoylOsZKiSdfhE";
    var clara = "8LVfoRdkh4zgjr8v5ObE";
    var allison = "1wGbFxmAM3Fgw63G1zZJ";
    var jon = "MFZUKuGQUsGJPQjTS4wC";
    var pairs;
    if (preference === "Woman") {
      pairs = [
        [carla, "bg-inner-calm", "Suggested"],
        [clara, "bg-meditation", "Also fits"],
        [allison, "bg-none", "Voice only"],
      ];
    } else if (preference === "Either") {
      pairs = [
        [carla, "bg-inner-calm", "Suggested"],
        [jon, "bg-meditation", "Also fits"],
        [clara, "bg-none", "Voice only"],
      ];
    } else {
      return null;
    }
    var cards = listenMatchCardsFromPairs(pairs).filter(function (card) {
      return (
        isWebVoiceAvailableForGeneration(card.voiceID) &&
        isWebBackgroundAvailableForGeneration(card.backgroundID)
      );
    });
    return cards.length >= 2 ? cards : null;
  }

  function listenMatchRankedVoices(energy, preference) {
    var ids;
    var key = preference + "|" + energy;
    if (key === "Woman|Relaxed") {
      ids = ["l32B8XDoylOsZKiSdfhE", "8LVfoRdkh4zgjr8v5ObE", "1wGbFxmAM3Fgw63G1zZJ", "rJ9XoWu8gbUhVKZnKY8X", "NtS6nEHDYMQC9QczMQuq"];
    } else if (key === "Woman|Upbeat") {
      ids = ["xctasy8XvGp2cVO9HL9k", "lxYfHSkYm1EzQzGhdbfc", "YZHSTqsq1isdXNsFLzBw", "rJ9XoWu8gbUhVKZnKY8X", "7dEuJHhweR5AFXA4INkB"];
    } else if (key === "Man|Relaxed") {
      ids = ["MFZUKuGQUsGJPQjTS4wC", "lnieQLGTodpbhjpZtg1k", "dPah2VEoifKnZT37774q", "gUABw7pXQjhjt0kNFBTF", "kqVT88a5QfII1HNAEPTJ"];
    } else if (key === "Man|Upbeat") {
      ids = ["uju3wxzG5OhpWcoi3SMy", "87tjwokZlpNU7QL3HaLP", "EkK5I93UQWFDigLMpZcX", "ZthjuvLPty3kTMaNKVKb", "5F6a8n4ijdCrImoXgxM9"];
    } else if (key === "Either|Relaxed") {
      ids = ["l32B8XDoylOsZKiSdfhE", "MFZUKuGQUsGJPQjTS4wC", "8LVfoRdkh4zgjr8v5ObE", "lnieQLGTodpbhjpZtg1k", "1wGbFxmAM3Fgw63G1zZJ"];
    } else {
      ids = ["xctasy8XvGp2cVO9HL9k", "uju3wxzG5OhpWcoi3SMy", "87tjwokZlpNU7QL3HaLP", "lxYfHSkYm1EzQzGhdbfc", "lnieQLGTodpbhjpZtg1k"];
    }
    var byId = {};
    availableVoices.forEach(function (v) {
      byId[v.id] = v;
    });
    var out = ids
      .map(function (id) {
        return byId[id];
      })
      .filter(function (voice) {
        return voice && listenMatchVoiceMatches(voice, preference) && !LISTEN_MATCH_NOT_FEATURED_VOICE_IDS[voice.id];
      });
    availableVoices.forEach(function (voice) {
      if (
        listenMatchVoiceMatches(voice, preference) &&
        !LISTEN_MATCH_NOT_FEATURED_VOICE_IDS[voice.id] &&
        !out.some(function (existing) {
          return existing.id === voice.id;
        })
      ) {
        out.push(voice);
      }
    });
    return out;
  }

  function listenMatchRankedBeds(categoryID, energy) {
    var ids;
    if (String(categoryID || "") === "sleep-rest") {
      ids = ["bg-theta-peace-drift", "bg-inner-calm", "bg-meditation", "bg-rain", "bg-none"];
    } else if (energy === "Relaxed") {
      ids = [
        "bg-meditation",
        "bg-inner-calm",
        "bg-warm-melody",
        "bg-kindness-melody",
        "bg-theta-peace-drift",
        "bg-rain",
        "bg-piano",
        "bg-calm-soft",
        "bg-none",
      ];
    } else {
      ids = [
        "bg-momentum-desire",
        "bg-purpose-pulse",
        "bg-recovery-glow",
        "bg-calm-groove",
        "bg-growth-glow",
        "bg-none",
      ];
    }
    ids = ids.map(canonicalBackgroundId);
    return ids.filter(function (id) {
      return isWebBackgroundAvailableForGeneration(id);
    });
  }

  function listenMatchPaidCards(categoryID, energy, preference) {
    var tone = primaryToneForListenEnergy(energy, categoryID);
    var rec = recommendedMediaForCategory(categoryID, tone);
    var voices = listenMatchRankedVoices(energy, preference);
    if (rec && rec.voiceID) {
      var recVoice = availableVoices.find(function (v) {
        return v.id === rec.voiceID;
      });
      if (
        recVoice &&
        listenMatchVoiceMatches(recVoice, preference) &&
        isWebVoiceAvailableForGeneration(rec.voiceID)
      ) {
        voices = voices.filter(function (v) {
          return v.id !== rec.voiceID;
        });
        voices.unshift(recVoice);
      }
    }
    var beds = listenMatchRankedBeds(categoryID, energy);
    var leadBed = beds[0] || "bg-none";
    if (rec && rec.backgroundID && isWebBackgroundAvailableForGeneration(rec.backgroundID)) {
      leadBed = rec.backgroundID;
    }
    var pairs = [];
    function append(voiceID, backgroundID, badge) {
      var key = voiceID + "|" + backgroundID;
      if (
        pairs.some(function (p) {
          return p[0] + "|" + p[1] === key;
        })
      ) {
        return;
      }
      if (!isWebVoiceAvailableForGeneration(voiceID)) return;
      if (!isWebBackgroundAvailableForGeneration(backgroundID)) return;
      pairs.push([voiceID, backgroundID, badge]);
    }
    if (voices[0]) append(voices[0].id, leadBed, "Suggested");
    if (voices[1]) append(voices[1].id, beds[1] || "bg-none", "Also fits");
    if (voices[2]) append(voices[2].id, "bg-none", "Voice only");
    if (pairs.length < 3) {
      for (var i = 0; i < voices.length && pairs.length < 3; i++) {
        var bedsPlusNone = beds.concat(["bg-none"]);
        for (var j = 0; j < bedsPlusNone.length && pairs.length < 3; j++) {
          append(voices[i].id, bedsPlusNone[j], pairs.length ? "Also fits" : "Suggested");
        }
      }
    }
    return listenMatchCardsFromPairs(pairs.slice(0, 3));
  }

  function listenMatchCards(categoryID, energy, preference) {
    if (isWebFreeTier()) return listenMatchFreeCards(energy, preference);
    var hero = listenMatchHeroCards(categoryID, energy, preference);
    if (hero) return hero;
    return listenMatchPaidCards(categoryID, energy, preference);
  }

  function currentListenMatchCategoryId(script) {
    return (
      (script && script.categoryID) ||
      (scriptWorkshopDraft && scriptWorkshopDraft.categoryID) ||
      ""
    );
  }

  function seedListenMatchFilters(script) {
    if (listenMatchDidSeed) return;
    listenMatchDidSeed = true;
    var categoryID = currentListenMatchCategoryId(script);
    var toneRaw = script && script.generationContext && script.generationContext.tone;
    var backgroundID = (scriptWorkshopDraft && scriptWorkshopDraft.backgroundID) || "";
    var voiceID = (scriptWorkshopDraft && scriptWorkshopDraft.voiceID) || "";
    listenMatchEnergy = inferredListenEnergy(categoryID, toneRaw, backgroundID);
    listenMatchVoicePref = scriptWorkshopIsNewDraft ? "Either" : inferredListenVoicePreference(voiceID);
    applyFirstListenMatchCard();
  }

  function applyFirstListenMatchCard() {
    if (!scriptWorkshopDraft) return;
    var currentVoice = String(scriptWorkshopDraft.voiceID || "").trim();
    var currentBed = String(scriptWorkshopDraft.backgroundID || "").trim();
    if (currentVoice && currentBed) return;
    var cards = listenMatchCards(
      currentListenMatchCategoryId(getScriptWorkshopContextScript()),
      listenMatchEnergy,
      listenMatchVoicePref
    );
    if (!cards.length) return;
    var card = cards[0];
    if (!currentVoice) scriptWorkshopDraft.voiceID = card.voiceID;
    if (!currentBed) {
      scriptWorkshopDraft.backgroundID = card.backgroundID === "bg-none" ? "bg-none" : card.backgroundID;
    }
  }

  function applyListenMatchCard(card, rerender) {
    if (!scriptWorkshopDraft || !card) return;
    scriptWorkshopDraft.voiceID = card.voiceID;
    scriptWorkshopDraft.backgroundID = card.backgroundID === "bg-none" ? "bg-none" : card.backgroundID;
    if (rerender) renderScriptWorkshop();
  }

  function listenMatchVoiceSampleUrl(voiceID) {
    var voice = availableVoices.find(function (v) {
      return v.id === voiceID;
    });
    var file = voice && voice.file && String(voice.file).trim();
    return file ? voiceSampleAssetUrl(file) : "";
  }

  function listenMatchBedUrl(backgroundID) {
    var bid = canonicalBackgroundId(backgroundID);
    if (!bid || bid === "bg-none") return "";
    var entry = backgroundEntryById(bid);
    if (!entry) return "";
    if (entry.audioURL && String(entry.audioURL).trim()) {
      return backgroundOfflinePlaybackURL(entry.id, String(entry.audioURL).trim());
    }
    return "";
  }

  function stopListenMixPreview() {
    if (listenMixTimerId) {
      clearTimeout(listenMixTimerId);
      listenMixTimerId = null;
    }
    [listenMixVoiceAudio, listenMixBedAudio].forEach(function (audio) {
      if (!audio) return;
      try {
        audio.pause();
        audio.removeAttribute("src");
        audio.load();
      } catch (_e) {}
    });
    listenMixVoiceAudio = null;
    listenMixBedAudio = null;
    listenMixKey = "";
    refreshListenMatchPlayingState();
  }

  function isListenMixPlaying(voiceID, backgroundID) {
    return listenMixKey === voiceID + "|" + backgroundID;
  }

  function toggleListenMixPreview(voiceID, backgroundID) {
    var key = voiceID + "|" + backgroundID;
    if (listenMixKey === key && listenMixVoiceAudio && !listenMixVoiceAudio.paused) {
      stopListenMixPreview();
      return;
    }
    var voiceUrl = listenMatchVoiceSampleUrl(voiceID);
    if (!voiceUrl) return;
    stopListenMixPreview();
    stopBackgroundPreview();
    if (typeof stopActiveAudio === "function") {
      try {
        stopActiveAudio(false);
      } catch (_e) {}
    }
    var voiceAudio = new Audio(voiceUrl);
    voiceAudio.volume = 1;
    listenMixVoiceAudio = voiceAudio;
    listenMixKey = key;
    voiceAudio.addEventListener("ended", function () {
      if (listenMixKey === key && !listenMixBedAudio) stopListenMixPreview();
    });
    function startVoice() {
      if (listenMixKey !== key || listenMixVoiceAudio !== voiceAudio) return;
      voiceAudio
        .play()
        .then(function () {
          if (listenMixKey !== key) return;
          if (listenMixTimerId) clearTimeout(listenMixTimerId);
          listenMixTimerId = setTimeout(function () {
            if (listenMixKey === key) stopListenMixPreview();
          }, 10000);
          refreshListenMatchPlayingState();
        })
        .catch(function () {
          if (listenMixKey === key) stopListenMixPreview();
        });
    }
    var bedUrl = listenMatchBedUrl(backgroundID);
    if (bedUrl) {
      var bedAudio = new Audio(bedUrl);
      var leadStarted = false;
      bedAudio.loop = true;
      bedAudio.volume = 0.6;
      listenMixBedAudio = bedAudio;
      function beginLeadIn() {
        if (leadStarted || listenMixKey !== key || listenMixBedAudio !== bedAudio) return;
        leadStarted = true;
        if (listenMixTimerId) clearTimeout(listenMixTimerId);
        listenMixTimerId = setTimeout(function () {
          if (listenMixKey !== key || listenMixBedAudio !== bedAudio) return;
          bedAudio.volume = 0.4;
          startVoice();
        }, 2000);
        refreshListenMatchPlayingState();
      }
      bedAudio.addEventListener("playing", beginLeadIn);
      var bedWaitId = setTimeout(function () {
        if (!leadStarted && listenMixKey === key) beginLeadIn();
      }, 4000);
      bedAudio.play().catch(function () {
        clearTimeout(bedWaitId);
        if (listenMixBedAudio === bedAudio) listenMixBedAudio = null;
        startVoice();
      });
      bedAudio.addEventListener("playing", function () {
        clearTimeout(bedWaitId);
      });
    } else {
      startVoice();
    }
    refreshListenMatchPlayingState();
  }

  function refreshListenMatchPlayingState() {
    document.querySelectorAll("[data-listen-mix-preview]").forEach(function (btn) {
      var voiceID = btn.getAttribute("data-voice-id") || "";
      var backgroundID = btn.getAttribute("data-background-id") || "";
      var playing = isListenMixPlaying(voiceID, backgroundID);
      btn.classList.toggle("is-playing", playing);
      btn.setAttribute("aria-label", playing ? "Stop preview" : "Preview mix");
      btn.textContent = playing ? "■" : "▶";
    });
  }

  function listenMatchSetupHtml(script) {
    seedListenMatchFilters(script);
    var categoryID = currentListenMatchCategoryId(script);
    var cards = listenMatchCards(categoryID, listenMatchEnergy, listenMatchVoicePref);
    var currentVoice = String((scriptWorkshopDraft && scriptWorkshopDraft.voiceID) || "").trim();
    var currentBed = String((scriptWorkshopDraft && scriptWorkshopDraft.backgroundID) || "").trim() || "bg-none";
    function filterBtn(group, value, selected) {
      return (
        '<button type="button" class="listen-match-filter-btn' +
        (selected ? " is-selected" : "") +
        '" data-listen-filter="' +
        escapeHtml(group) +
        '" data-listen-value="' +
        escapeHtml(value) +
        '">' +
        escapeHtml(value) +
        "</button>"
      );
    }
    var cardsHtml = cards
      .map(function (card) {
        var selected = card.voiceID === currentVoice && card.backgroundID === currentBed;
        var playing = isListenMixPlaying(card.voiceID, card.backgroundID);
        return (
          '<div class="listen-match-card' +
          (selected ? " is-selected" : "") +
          '" data-listen-card="' +
          escapeHtml(card.id) +
          '">' +
          '<button type="button" class="listen-match-card-main" data-listen-apply="' +
          escapeHtml(card.id) +
          '">' +
          '<span class="listen-match-badge">' +
          escapeHtml(card.badge) +
          "</span>" +
          '<span class="listen-match-title">' +
          escapeHtml(card.voiceName + " · " + card.backgroundName) +
          "</span>" +
          (card.voiceDescription
            ? '<span class="listen-match-desc">' + escapeHtml(card.voiceDescription) + "</span>"
            : "") +
          "</button>" +
          '<button type="button" class="listen-match-preview' +
          (playing ? " is-playing" : "") +
          '" data-listen-mix-preview data-voice-id="' +
          escapeHtml(card.voiceID) +
          '" data-background-id="' +
          escapeHtml(card.backgroundID) +
          '" aria-label="' +
          (playing ? "Stop preview" : "Preview mix") +
          '">' +
          (playing ? "■" : "▶") +
          "</button>" +
          "</div>"
        );
      })
      .join("");
    return (
      '<div class="listen-match">' +
      '<p class="listen-match-hint">Hear a 10-second mix — this doesn’t use a credit. Choosing one sets the voice and background for this script.</p>' +
      '<p class="listen-match-filter-label">Voice</p>' +
      '<div class="listen-match-filters" role="group" aria-label="Voice preference">' +
      filterBtn("voice", "Woman", listenMatchVoicePref === "Woman") +
      filterBtn("voice", "Man", listenMatchVoicePref === "Man") +
      filterBtn("voice", "Either", listenMatchVoicePref === "Either") +
      "</div>" +
      '<p class="listen-match-filter-label">Feel</p>' +
      '<div class="listen-match-filters" role="group" aria-label="Listen feel">' +
      filterBtn("feel", "Relaxed", listenMatchEnergy === "Relaxed") +
      filterBtn("feel", "Upbeat", listenMatchEnergy === "Upbeat") +
      "</div>" +
      (categoryID === "sleep-rest" && listenMatchEnergy === "Upbeat"
        ? '<p class="listen-match-hint">Sleep usually works better relaxed. Try the quieter mix if this feels too bright.</p>'
        : "") +
      '<div class="listen-match-cards">' +
      cardsHtml +
      "</div>" +
      "</div>"
    );
  }

  function syncListenMatchSheet(script) {
    var sheet = document.getElementById("listen-match-sheet");
    var sheetBody = document.getElementById("listen-match-sheet-body");
    if (!sheet || !sheetBody) return;
    sheetBody.innerHTML = listenMatchSetupHtml(script);
    var open = !!listenMatchSheetOpen;
    sheet.hidden = !open;
    sheet.setAttribute("aria-hidden", open ? "false" : "true");
  }

  function closeListenMatchSheet() {
    listenMatchSheetOpen = false;
    stopListenMixPreview();
    var script = scriptWorkshopDraft ? getScriptWorkshopContextScript() : null;
    if (script) {
      syncListenMatchSheet(script);
      bindListenMatchSetup(script);
      return;
    }
    var sheet = document.getElementById("listen-match-sheet");
    if (sheet) {
      sheet.hidden = true;
      sheet.setAttribute("aria-hidden", "true");
    }
  }

  function bindListenMatchSetup(script) {
    var cards = listenMatchCards(currentListenMatchCategoryId(script), listenMatchEnergy, listenMatchVoicePref);
    document.querySelectorAll("[data-listen-filter]").forEach(function (btn) {
      btn.onclick = function () {
        var group = btn.getAttribute("data-listen-filter");
        var value = btn.getAttribute("data-listen-value");
        if (group === "voice") listenMatchVoicePref = value;
        if (group === "feel") listenMatchEnergy = value;
        stopListenMixPreview();
        renderScriptWorkshop();
      };
    });
    document.querySelectorAll("[data-listen-apply]").forEach(function (btn) {
      btn.onclick = function () {
        var id = btn.getAttribute("data-listen-apply");
        var card = cards.find(function (c) {
          return c.id === id;
        });
        if (!card) return;
        applyListenMatchCard(card, true);
      };
    });
    document.querySelectorAll("[data-listen-mix-preview]").forEach(function (btn) {
      btn.onclick = function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        var voiceID = btn.getAttribute("data-voice-id") || "";
        var backgroundID = btn.getAttribute("data-background-id") || "";
        toggleListenMixPreview(voiceID, backgroundID);
      };
    });
    var hear = document.getElementById("script-workshop-hear-mixes");
    if (hear) {
      hear.onclick = function () {
        listenMatchSheetOpen = true;
        var sheet = document.getElementById("listen-match-sheet");
        if (!sheet) return;
        sheet.hidden = false;
        sheet.setAttribute("aria-hidden", "false");
      };
    }
    var done = document.getElementById("listen-match-sheet-done");
    if (done) done.onclick = closeListenMatchSheet;
    var sheet = document.getElementById("listen-match-sheet");
    if (sheet) {
      sheet.onclick = function (ev) {
        if (ev.target === sheet) closeListenMatchSheet();
      };
    }
  }

  function surveyAnswerPlaceholder(catId, questionIndex, listenMode) {
    return (
      surveyQuestionHelpPlaceholder(catId, questionIndex, listenMode) ||
      "Share as much as you like—the more specific, the better your script."
    );
  }

  function surveyIamHelpDetailsHtml(catId, questionIndex, listenMode) {
    var body = surveyQuestionHelpDetail(catId, questionIndex, listenMode);
    if (!body) return "";
    return (
      '<details class="gen-iam-help">' +
      '<summary>Tips for this question</summary>' +
      '<div class="gen-iam-help-body">' +
      escapeHtml(body) +
      "</div></details>"
    );
  }

  function redirectLogin() {
    renderListenFirstWelcome();
  }

  function listenFirstDeviceId() {
    var key = "fsAnonymousDeviceId";
    try {
      var existing = localStorage.getItem(key);
      if (existing) return existing;
      var created = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : String(Date.now());
      localStorage.setItem(key, created);
      return created;
    } catch (_e) {
      return "web";
    }
  }

  function logFunnel(name, params) {
    try {
      if (typeof firebase !== "undefined" && firebase.analytics) {
        firebase.analytics().logEvent(name, params || {});
      }
    } catch (_e) {}
  }

  function renderListenFirstWelcome() {
    logFunnel("welcome_view");
    root.innerHTML =
      '<div class="app-shell" style="max-width:28rem;margin:3rem auto;padding:1.5rem;text-align:center;">' +
      "<h1>Focus Shift</h1>" +
      '<p class="app-muted">Hear a sample, or make one short listen, before you create an account.</p>' +
      '<button type="button" class="app-btn app-btn-primary" id="listen-first-try">Try it free</button> ' +
      '<button type="button" class="app-btn" id="listen-first-signin">Sign in</button>' +
      '<p class="app-muted" id="listen-first-error"></p>' +
      "</div>";
    var tryBtn = document.getElementById("listen-first-try");
    var signBtn = document.getElementById("listen-first-signin");
    if (tryBtn) {
      tryBtn.addEventListener("click", function () {
        logFunnel("try_free_tap");
        auth.signInAnonymously().catch(function (err) {
          var el = document.getElementById("listen-first-error");
          if (el) el.textContent = (err && err.message) || "Could not start a free listen.";
        });
      });
    }
    if (signBtn) {
      signBtn.addEventListener("click", function () {
        var next = window.location.pathname + (window.location.search || "") + (window.location.hash || "");
        window.location.href = "/login/?next=" + encodeURIComponent(next || "/app/");
      });
    }
  }

  function configReady(cfg) {
    return (
      cfg &&
      cfg.apiKey &&
      String(cfg.apiKey).indexOf("REPLACE") === -1 &&
      cfg.projectId &&
      String(cfg.projectId).indexOf("REPLACE") === -1
    );
  }

  if (!configReady(window.fsFirebaseConfig)) {
    root.innerHTML =
      "<h1>Setup required</h1><p class=\"app-muted\">Configure <code>js/firebase-config.js</code> (see WEB_FIREBASE_SETUP.md), then reload.</p>";
    return;
  }

  firebase.initializeApp(window.fsFirebaseConfig);
  var auth = firebase.auth();
  var db = firebase.firestore();
  /** HTTPS callables (e.g. deleteOwnAccount); null if functions compat script missing */
  var cloudFunctions =
    typeof firebase.functions === "function" ? firebase.functions() : null;

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  var appBannerDismissTimer = null;
  var BANNER_AUTO_DISMISS_MS = 2800;
  var BANNER_HIDE_ANIM_MS = 320;

  function ensureAppBannerHost() {
    var host = document.getElementById("app-banner-host");
    if (host) return host;
    host = document.createElement("div");
    host.id = "app-banner-host";
    host.className = "app-banner-host";
    host.hidden = true;
    host.setAttribute("aria-live", "polite");
    document.body.insertBefore(host, document.body.firstChild);
    return host;
  }

  function hideAppBanner() {
    if (appBannerDismissTimer) {
      clearTimeout(appBannerDismissTimer);
      appBannerDismissTimer = null;
    }
    var host = document.getElementById("app-banner-host");
    if (!host) return;
    var banner = host.querySelector(".app-banner");
    if (!banner) {
      host.innerHTML = "";
      host.hidden = true;
      return;
    }
    banner.classList.remove("is-visible");
    banner.classList.add("is-hiding");
    setTimeout(function () {
      var hiding = host.querySelector(".app-banner.is-hiding");
      if (hiding) {
        host.innerHTML = "";
        host.hidden = true;
      }
    }, BANNER_HIDE_ANIM_MS);
  }

  function bannerTypeFromKind(kind) {
    var k = String(kind || "").toLowerCase();
    if (k === "error") return "error";
    if (k === "success") return "success";
    return "info";
  }

  function bannerTitleFromKind(kind) {
    var k = String(kind || "").toLowerCase();
    if (k === "error") return "Error";
    if (k === "success") return "Success";
    return "Notice";
  }

  /** Extract a readable message from backend / ElevenLabs error payloads. */
  function parseBackendErrorMessage(raw) {
    if (raw == null) return "";
    var s = String(raw).trim();
    if (!s) return "";
    try {
      var j = JSON.parse(s);
      if (j.detail) {
        if (typeof j.detail === "string") return j.detail;
        if (j.detail.message) return String(j.detail.message);
      }
      if (j.error) return parseBackendErrorMessage(j.error);
      if (j.message) return String(j.message);
    } catch (_e) {}
    return s;
  }

  function showAppBanner(title, detail, type, options) {
    options = options || {};
    var textDetail = parseBackendErrorMessage(detail) || String(detail || "").trim();
    var textTitle = String(title || "").trim();
    if (!textDetail && !textTitle) {
      hideAppBanner();
      return;
    }
    if (!textDetail) textDetail = textTitle;
    if (!textTitle) textTitle = bannerTitleFromKind(type);

    type = type || "info";
    if (appBannerDismissTimer) {
      clearTimeout(appBannerDismissTimer);
      appBannerDismissTimer = null;
    }

    var host = ensureAppBannerHost();
    var autoDismiss = options.autoDismiss !== false;
    var duration =
      typeof options.duration === "number" ? options.duration : BANNER_AUTO_DISMISS_MS;

    var iconSvg =
      type === "success"
        ? '<svg class="app-banner-icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm-1.2 13.8-3.5-3.4 1.4-1.4 2.1 2.1 5-5.1 1.4 1.4-6.4 6.5z"/></svg>'
        : type === "error"
          ? '<svg class="app-banner-icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z"/></svg>'
          : '<svg class="app-banner-icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z"/></svg>';

    var tappable = typeof options.onTap === "function";
    host.hidden = false;
    host.innerHTML =
      '<div class="app-banner app-banner--' +
      escapeHtml(type) +
      (tappable ? " app-banner--tappable" : "") +
      '" role="status">' +
      '<div class="app-banner-inner">' +
      (tappable
        ? '<button type="button" class="app-banner-body" aria-label="Open account settings">' +
            iconSvg +
            '<div class="app-banner-text">' +
            '<div class="app-banner-title">' +
            escapeHtml(textTitle) +
            "</div>" +
            '<div class="app-banner-detail">' +
            escapeHtml(textDetail) +
            "</div>" +
            "</div>" +
            '<span class="app-banner-chevron" aria-hidden="true">›</span>' +
            "</button>"
        : iconSvg +
            '<div class="app-banner-text">' +
            '<div class="app-banner-title">' +
            escapeHtml(textTitle) +
            "</div>" +
            '<div class="app-banner-detail">' +
            escapeHtml(textDetail) +
            "</div>" +
            "</div>") +
      '<button type="button" class="app-banner-dismiss" aria-label="Dismiss">&times;</button>' +
      "</div>" +
      "</div>";

    var banner = host.querySelector(".app-banner");
    var dismissBtn = host.querySelector(".app-banner-dismiss");
    if (dismissBtn) {
      dismissBtn.addEventListener("click", function (ev) {
        ev.stopPropagation();
        hideAppBanner();
      });
    }
    if (tappable) {
      var bodyBtn = host.querySelector(".app-banner-body");
      if (bodyBtn) {
        bodyBtn.addEventListener("click", function () {
          options.onTap();
        });
      }
    }

    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        if (banner) banner.classList.add("is-visible");
      });
    });

    if (autoDismiss) {
      appBannerDismissTimer = setTimeout(hideAppBanner, duration);
    }
  }

  function showLegacyAppBanner(text, kind, options) {
    var msg = String(text || "").trim();
    if (!msg) {
      hideAppBanner();
      return;
    }
    showAppBanner(bannerTitleFromKind(kind), msg, bannerTypeFromKind(kind), options);
  }

  /** Route transient feedback to the global banner; clear legacy inline slot. */
  function postScreenMessage(elementId, text, kind, options) {
    options = options || {};
    var el = elementId ? document.getElementById(elementId) : null;
    if (options.inlineOnly) {
      if (!el) return;
      el.className = "app-inline-msg" + (kind ? " " + kind : "");
      el.textContent = text || "";
      return;
    }
    if (el) {
      el.className = "app-inline-msg";
      el.textContent = "";
    }
    showLegacyAppBanner(text, kind, options);
  }

  function teardownScriptsListener() {
    if (typeof scriptsUnsubscribe === "function") {
      scriptsUnsubscribe();
      scriptsUnsubscribe = null;
    }
    if (typeof incomingSharedUnsubscribe === "function") {
      incomingSharedUnsubscribe();
      incomingSharedUnsubscribe = null;
    }
    ownedScripts = [];
    incomingSharedScripts = [];
    scriptsSnapshotReceived = false;
    inlineScriptEditorOpenById = {};
    inlineScriptDraftById = {};
  }

  function firestoreMillis(val) {
    if (!val) return 0;
    try {
      if (typeof val.toMillis === "function") return val.toMillis();
      if (val instanceof Date) return val.getTime();
    } catch (_e) {}
    return 0;
  }

  function scriptIsSharedListenOnly(script) {
    return !!(script && script.sharedFrom);
  }

  function scriptFromIncomingDocument(doc) {
    var d = doc.data() || {};
    var creatorUid = d.creatorUid;
    var title = d.title;
    if (!creatorUid || !title) return null;
    var token =
      d.shareToken && String(d.shareToken).trim() ? String(d.shareToken).trim() : doc.id;
    return {
      id: "incoming_" + token,
      title: title,
      text: d.text || "",
      audioURL: d.audioURL || "",
      voiceID: d.voiceID || "",
      backgroundID: d.backgroundID || "",
      categoryID: "",
      createdAt: d.claimedAt || null,
      updatedAt: null,
      audioCreatedAt: null,
      audioContentHash: "",
      audioVoiceID: "",
      audioBackgroundID: "",
      sharedFrom: {
        senderUid: creatorUid,
        senderDisplayName: d.creatorDisplayName || "Someone",
        shareToken: token,
        sourceScriptId: d.sourceScriptId || "",
        claimedAt: d.claimedAt || null,
      },
    };
  }

  function mergeOwnedAndIncomingScripts(owned, incoming) {
    var combined = (owned || []).concat(incoming || []);
    combined.sort(function (a, b) {
      return firestoreMillis(b.createdAt) - firestoreMillis(a.createdAt);
    });
    return combined;
  }

  function rebuildCurrentScriptsFromSources() {
    currentScripts = mergeOwnedAndIncomingScripts(ownedScripts, incomingSharedScripts);
    updateTabCounts();
    renderScripts(currentScripts);
    renderSelectedPlaylistDetail();
    renderPlaylists(currentPlaylists);
    pruneOrphanedPlaylistReferencesIfReady();
    if (activeAdminTab === "home") renderHomeFlow((currentUser && currentUser.displayName) || "");
  }

  /** Merge a script into currentScripts (Firestore snapshot may arrive before local text is applied). */
  function upsertCurrentScript(entry) {
    if (!entry || !entry.id) return;
    var ix = currentScripts.findIndex(function (s) {
      return s.id === entry.id;
    });
    if (ix >= 0) {
      currentScripts[ix] = Object.assign({}, currentScripts[ix], entry);
    } else {
      currentScripts = [entry].concat(currentScripts);
    }
    updateTabCounts();
  }

  function seedInlineScriptDraft(scriptId, title, text) {
    if (!scriptId) return;
    inlineScriptDraftById[scriptId] = {
      title: title != null ? String(title) : "",
      text: text != null ? String(text) : "",
    };
  }

  function filterEntitledIncomingScripts(uid, incomingScripts) {
    if (!incomingScripts.length) return Promise.resolve([]);
    var senderUids = [];
    incomingScripts.forEach(function (s) {
      var senderUid = s.sharedFrom && s.sharedFrom.senderUid;
      if (!senderUid || senderUids.indexOf(senderUid) >= 0) return;
      senderUids.push(senderUid);
    });
    if (!senderUids.length) return Promise.resolve(incomingScripts.slice());
    return Promise.all(
      senderUids.map(function (senderUid) {
        return db
          .collection("users")
          .doc(senderUid)
          .collection("shareAudience")
          .doc(uid)
          .get()
          .then(function (snap) {
            return { senderUid: senderUid, ok: snap.exists };
          })
          .catch(function () {
            return { senderUid: senderUid, ok: true };
          });
      })
    ).then(function (results) {
      var allowed = {};
      results.forEach(function (result) {
        allowed[result.senderUid] = result.ok;
      });
      return incomingScripts.filter(function (s) {
        if (!s.sharedFrom || !s.sharedFrom.senderUid) return true;
        return allowed[s.sharedFrom.senderUid] !== false;
      });
    });
  }

  function teardownPlaylistsListener() {
    if (typeof playlistsUnsubscribe === "function") {
      playlistsUnsubscribe();
      playlistsUnsubscribe = null;
    }
  }

  function teardownPremadeListener() {
    if (typeof premadeUnsubscribe === "function") {
      premadeUnsubscribe();
      premadeUnsubscribe = null;
    }
  }

  function teardownBackgroundCatalogListener() {
    if (typeof backgroundCatalogUnsubscribe === "function") {
      backgroundCatalogUnsubscribe();
      backgroundCatalogUnsubscribe = null;
    }
    currentBackgroundCatalog = [];
  }

  function teardownCatalogCategoriesListener() {
    if (typeof catalogCategoriesUnsubscribe === "function") {
      catalogCategoriesUnsubscribe();
      catalogCategoriesUnsubscribe = null;
    }
    currentCatalogCategories = [];
  }

  function teardownClonedVoicesListener() {
    if (typeof clonedVoicesUnsubscribe === "function") {
      clonedVoicesUnsubscribe();
      clonedVoicesUnsubscribe = null;
    }
  }

  function teardownListeningListener() {
    if (typeof listeningUnsubscribe === "function") {
      listeningUnsubscribe();
      listeningUnsubscribe = null;
    }
    webListeningStats = null;
  }

  function teardownUserProfileListener() {
    if (typeof userProfileUnsubscribe === "function") {
      userProfileUnsubscribe();
      userProfileUnsubscribe = null;
    }
    lastAppliedProfileDefaultsAt = 0;
  }

  function profileDefaultsVersion(profile) {
    if (!profile) return 0;
    var wd = profile.webDefaultsUpdatedAt;
    if (wd && typeof wd.toMillis === "function") return wd.toMillis();
    var updated = profile.updatedAt;
    if (updated && typeof updated.toMillis === "function") return updated.toMillis();
    return 0;
  }

  function isVoiceIdAvailableForDefault(voiceID) {
    var id = (voiceID && String(voiceID).trim()) || "";
    if (!id) return false;
    if (
      availableVoices.some(function (v) {
        return v.id === id;
      })
    ) {
      return true;
    }
    if (
      currentClonedVoices.some(function (v) {
        return v.id === id;
      })
    ) {
      return true;
    }
    return false;
  }

  function isBackgroundIdAvailableForDefault(backgroundID) {
    var id = canonicalBackgroundId(backgroundID);
    if (!id) return false;
    if (id === "bg-none") return true;
    if (
      currentBackgroundCatalog.some(function (b) {
        return b.id === id;
      }) ||
      currentHiddenBackgroundCatalog.some(function (b) {
        return b.id === id;
      })
    ) {
      return true;
    }
    if (isKnownUserBackgroundId(id)) return true;
    return false;
  }

  function rerenderDefaultsDependents() {
    syncAccountDefaultMediaLabels();
    if (activeAdminTab === "library") renderPremade();
    if (activeAdminTab === "voices") renderVoices();
    if (activeAdminTab === "audio") renderAudioPage();
    if (activeAdminTab === "home") renderHomeFlow((currentUser && currentUser.displayName) || "");
  }

  function applyUserProfileDefaults(options) {
    options = options || {};
    if (!currentUserProfile) return false;
    var version = profileDefaultsVersion(currentUserProfile);
    var profileVoiceID = (currentUserProfile.defaultVoiceID || "").trim();
    var profileBackgroundID = canonicalBackgroundId((currentUserProfile.defaultBackgroundID || "").trim());
    var pendingVoice =
      profileVoiceID && isVoiceIdAvailableForDefault(profileVoiceID) && selectedVoiceId !== profileVoiceID;
    var pendingBackground =
      profileBackgroundID &&
      isBackgroundIdAvailableForDefault(profileBackgroundID) &&
      selectedBackgroundId !== profileBackgroundID;
    if (options.onlyIfNewer && version <= lastAppliedProfileDefaultsAt && !pendingVoice && !pendingBackground) {
      return false;
    }

    var changed = false;
    if (pendingVoice) {
      selectedVoiceId = profileVoiceID;
      changed = true;
    }
    if (pendingBackground) {
      selectedBackgroundId = profileBackgroundID;
      changed = true;
    }

    if (changed || options.forceVersion) {
      lastAppliedProfileDefaultsAt = version;
    }
    if (changed && options.rerender !== false) {
      rerenderDefaultsDependents();
    }
    return changed;
  }

  function subscribeUserProfile(uid) {
    teardownUserProfileListener();
    userProfileUnsubscribe = db
      .collection("users")
      .doc(uid)
      .onSnapshot(
        function (snap) {
          currentUserProfile = snap.exists ? snap.data() || {} : {};
          hasVoiceCloneConsent = !!(currentUserProfile && currentUserProfile.voiceCloneConsentAcceptedAt);
          applyUserProfileDefaults({ onlyIfNewer: true });
          maybePurgeOfflineAudioForTier();
          if (!userHasFirestoreAdmin() && adminModeEnabled) {
            writeAdminModeEnabled(false);
          }
          applyAdminModeUi();
          refreshAppLibraryPremadesFromCloud();
          renderAccountInsights();
          syncAccountSubscriptionHeadline();
          syncAccountDeleteModalUi();
          refreshVoiceCloneLimits();
          if (activeAdminTab === "library") renderPremade();
          var nextLibraryMode = isWebFreeTier() ? "free" : "cloud";
          if (
            currentUser &&
            boundScriptsLibraryMode &&
            nextLibraryMode !== boundScriptsLibraryMode
          ) {
            subscribeScripts(currentUser.uid);
          }
        },
        function () {}
      );
  }

  function listeningMetaDocRef(uid) {
    return db.collection("users").doc(uid).collection("meta").doc("listening");
  }

  function intFromFirestoreListening(val) {
    if (val == null) return 0;
    var n = Number(val);
    return isFinite(n) ? Math.floor(n) : 0;
  }

  function parsePlayDateStampsFromDoc(val) {
    if (!val) return [];
    if (Array.isArray(val)) {
      return val
        .map(function (x) {
          if (typeof x === "number" && isFinite(x)) return x;
          if (x && typeof x === "object" && typeof x.toMillis === "function") return x.toMillis() / 1000;
          return NaN;
        })
        .filter(function (x) {
          return isFinite(x);
        });
    }
    return [];
  }

  function normalizeListeningDoc(data) {
    var d = data || {};
    return {
      playCount: intFromFirestoreListening(d.playCount),
      streakCount: intFromFirestoreListening(d.streakCount),
      bestStreakCount: intFromFirestoreListening(d.bestStreakCount),
      lastPlayedTitle: (d.lastPlayedTitle && String(d.lastPlayedTitle)) || "",
      lastPlayedTime: (d.lastPlayedTime && String(d.lastPlayedTime)) || "",
      lastPlayedAudioURL: (d.lastPlayedAudioURL && String(d.lastPlayedAudioURL).trim()) || "",
      lastPlayDate: d.lastPlayDate || null,
      playDateStamps: parsePlayDateStampsFromDoc(d.playDateStamps),
    };
  }

  function subscribeListeningStats(uid) {
    teardownListeningListener();
    if (!uid) return;
    listeningUnsubscribe = listeningMetaDocRef(uid).onSnapshot(
      function (snap) {
        webListeningStats = snap.exists ? normalizeListeningDoc(snap.data()) : normalizeListeningDoc({});
        if (activeAdminTab === "home") renderHomeFlow((currentUser && currentUser.displayName) || "");
      },
      function () {
        webListeningStats = null;
        if (activeAdminTab === "home") renderHomeFlow((currentUser && currentUser.displayName) || "");
      }
    );
  }

  function startOfLocalDayMs(d) {
    var x = new Date(d.getTime());
    x.setHours(0, 0, 0, 0);
    return x.getTime();
  }

  function isTodayLocal(d) {
    if (!d || isNaN(d.getTime())) return false;
    var now = new Date();
    return startOfLocalDayMs(d) === startOfLocalDayMs(now);
  }

  function isYesterdayLocal(d) {
    if (!d || isNaN(d.getTime())) return false;
    var y = new Date();
    y.setDate(y.getDate() - 1);
    return startOfLocalDayMs(d) === startOfLocalDayMs(y);
  }

  function effectiveStreakDisplayed(stats) {
    if (!stats) return 0;
    var lp = stats.lastPlayDate;
    if (!lp || typeof lp.toDate !== "function") return 0;
    try {
      var d = lp.toDate();
      if (!isTodayLocal(d) && !isYesterdayLocal(d)) return 0;
    } catch (_e) {
      return 0;
    }
    return stats.streakCount || 0;
  }

  function startOfWeekMondayMs(d) {
    var x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    var day = x.getDay();
    var diff = day === 0 ? -6 : 1 - day;
    x.setDate(x.getDate() + diff);
    x.setHours(0, 0, 0, 0);
    return x.getTime();
  }

  function countPlaysInRangeSec(stamps, startSec, endExclusiveSec) {
    if (!stamps || !stamps.length) return 0;
    var n = 0;
    stamps.forEach(function (t) {
      var ts = Number(t);
      if (isFinite(ts) && ts >= startSec && ts < endExclusiveSec) n++;
    });
    return n;
  }

  function playsCountForHomePeriod(stats, period) {
    if (!stats) return 0;
    var total = stats.playCount || 0;
    if (period === "total") return total;
    var stamps = stats.playDateStamps || [];
    var now = new Date();
    if (period === "today" || period === "day") {
      var d0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() / 1000;
      var d1 = d0 + 86400;
      return countPlaysInRangeSec(stamps, d0, d1);
    }
    if (period === "week") {
      var w0 = startOfWeekMondayMs(now) / 1000;
      var w1 = w0 + 7 * 86400;
      return countPlaysInRangeSec(stamps, w0, w1);
    }
    if (period === "month") {
      var m0 = new Date(now.getFullYear(), now.getMonth(), 1).getTime() / 1000;
      var m1 = new Date(now.getFullYear(), now.getMonth() + 1, 1).getTime() / 1000;
      return countPlaysInRangeSec(stamps, m0, m1);
    }
    if (period === "year") {
      var y0 = new Date(now.getFullYear(), 0, 1).getTime() / 1000;
      var y1 = new Date(now.getFullYear() + 1, 0, 1).getTime() / 1000;
      return countPlaysInRangeSec(stamps, y0, y1);
    }
    return total;
  }

  function readHomePlaysPeriod() {
    try {
      var v = localStorage.getItem(PREF_HOME_PLAYS_PERIOD_KEY);
      if (v === "today" || v === "day" || v === "week" || v === "month" || v === "year" || v === "total") {
        return v === "day" ? "today" : v;
      }
    } catch (_e) {}
    return "today";
  }

  function cycleHomePlaysPeriod() {
    var order = ["today", "week", "month", "year", "total"];
    var cur = readHomePlaysPeriod();
    var i = order.indexOf(cur);
    var next = order[(i < 0 ? 0 : i + 1) % order.length];
    try {
      localStorage.setItem(PREF_HOME_PLAYS_PERIOD_KEY, next);
    } catch (_e) {}
    return next;
  }

  function homePlaysPeriodParen(period) {
    if (period === "today" || period === "day") return "(D)";
    if (period === "week") return "(W)";
    if (period === "month") return "(M)";
    if (period === "year") return "(Y)";
    return "(T)";
  }

  function homePlaysStatChipInnerHtml(ls, period) {
    return (
      '<span class="home-dashboard-stat-icon">' +
      homeDashboardIconSvg("headphones") +
      "</span>" +
      "<span>" +
      escapeHtml(String(playsCountForHomePeriod(ls, period))) +
      " plays " +
      escapeHtml(homePlaysPeriodParen(period)) +
      "</span>"
    );
  }

  function homePlaysStatsRowHtml(ls) {
    var periods = ["today", "week", "month", "year", "total"];
    var period = readHomePlaysPeriod();
    var expandedItems = periods
      .map(function (p) {
        return (
          '<span class="home-dashboard-inline-stat home-dashboard-plays-stat tone-purple">' +
          homePlaysStatChipInnerHtml(ls, p) +
          "</span>"
        );
      })
      .join("");
    return (
      '<div class="home-dashboard-plays-wrap">' +
      '<div class="home-dashboard-plays-expanded" aria-label="Play counts by period">' +
      expandedItems +
      "</div>" +
      '<button type="button" class="home-dashboard-inline-stat home-dashboard-plays-btn home-dashboard-plays-compact tone-purple" id="home-plays-period" title="Tap to cycle: today → week → month → year → all time">' +
      homePlaysStatChipInnerHtml(ls, period) +
      "</button>" +
      "</div>"
    );
  }

  function readListenShortcutRaw() {
    try {
      var raw = (localStorage.getItem(PREF_LISTEN_SHORTCUT_KEY) || "playlists").trim();
      if (raw === "library" || raw === "playlists") return raw;
      if (raw.indexOf("playlist:") === 0) return raw;
      if (raw.indexOf("script:") === 0) return raw;
      return "playlists";
    } catch (_e) {
      return "playlists";
    }
  }

  function readListenShortcutPlaylistName() {
    try {
      return (localStorage.getItem(PREF_LISTEN_SHORTCUT_PLAYLIST_NAME_KEY) || "").trim();
    } catch (_eNm) {
      return "";
    }
  }

  function readListenShortcutScriptTitle() {
    try {
      return (localStorage.getItem(PREF_LISTEN_SHORTCUT_SCRIPT_TITLE_KEY) || "").trim();
    } catch (_e2) {
      return "";
    }
  }

  function writeListenShortcutPlaylist(id, name) {
    if (!id) return;
    try {
      localStorage.setItem(PREF_LISTEN_SHORTCUT_KEY, "playlist:" + String(id));
      localStorage.setItem(PREF_LISTEN_SHORTCUT_PLAYLIST_NAME_KEY, (name && String(name)) || "Playlist");
      localStorage.removeItem(PREF_LISTEN_SHORTCUT_SCRIPT_TITLE_KEY);
    } catch (_e) {}
  }

  function writeListenShortcutScript(scriptId, title) {
    var sid = (scriptId && String(scriptId).trim()) || "";
    if (!sid) return;
    try {
      localStorage.setItem(PREF_LISTEN_SHORTCUT_KEY, "script:" + sid);
      localStorage.setItem(PREF_LISTEN_SHORTCUT_SCRIPT_TITLE_KEY, (title && String(title).trim()) || "Library track");
      localStorage.removeItem(PREF_LISTEN_SHORTCUT_PLAYLIST_NAME_KEY);
    } catch (_e) {}
  }

  function writeListenShortcutTab(tab) {
    var t = tab === "library" ? "library" : "playlists";
    try {
      localStorage.setItem(PREF_LISTEN_SHORTCUT_KEY, t);
      localStorage.removeItem(PREF_LISTEN_SHORTCUT_PLAYLIST_NAME_KEY);
      localStorage.removeItem(PREF_LISTEN_SHORTCUT_SCRIPT_TITLE_KEY);
    } catch (_e) {}
  }

  function populatePrefListenPlaylistSelect(sel) {
    if (!sel) return;
    var raw = readListenShortcutRaw();
    var curPid = raw.indexOf("playlist:") === 0 ? raw.slice("playlist:".length) : "";
    sel.innerHTML =
      '<option value="">Select a playlist\u2026</option>' +
      currentPlaylists
        .map(function (p) {
          return (
            '<option value="' +
            escapeHtml(p.id) +
            '">' +
            escapeHtml(p.name || "Playlist") +
            "</option>"
          );
        })
        .join("");
    if (
      curPid &&
      currentPlaylists.some(function (p) {
        return p.id === curPid;
      })
    ) {
      sel.value = curPid;
    } else {
      sel.value = "";
    }
  }

  function populatePrefListenScriptSelect(sel) {
    if (!sel) return;
    var raw = readListenShortcutRaw();
    var curSid = raw.indexOf("script:") === 0 ? raw.slice("script:".length) : "";
    var playable = currentScripts.filter(function (s) {
      return !!(s.audioURL && String(s.audioURL).trim());
    });
    sel.innerHTML =
      '<option value="">Select a library track\u2026</option>' +
      playable
        .map(function (s) {
          return (
            '<option value="' +
            escapeHtml(s.id) +
            '">' +
            escapeHtml(s.title || "Script") +
            "</option>"
          );
        })
        .join("");
    if (
      curSid &&
      playable.some(function (s) {
        return s.id === curSid;
      })
    ) {
      sel.value = curSid;
    } else {
      sel.value = "";
    }
  }

  function syncListenShortcutPreferenceUi() {
    var modeEl = document.getElementById("pref-listen-shortcut-mode");
    var plWrap = document.getElementById("pref-listen-shortcut-playlist-wrap");
    var scWrap = document.getElementById("pref-listen-shortcut-script-wrap");
    var plSel = document.getElementById("pref-listen-shortcut-playlist-id");
    var scSel = document.getElementById("pref-listen-shortcut-script-id");
    if (!modeEl) return;
    var raw = readListenShortcutRaw();
    var mode = "playlists";
    if (raw === "library") mode = "library";
    else if (raw.indexOf("playlist:") === 0) mode = "playlist-target";
    else if (raw.indexOf("script:") === 0) mode = "script-target";
    else if (raw === "playlists") mode = "playlists";
    modeEl.value = mode;
    populatePrefListenPlaylistSelect(plSel);
    populatePrefListenScriptSelect(scSel);
    if (plWrap) plWrap.hidden = mode !== "playlist-target";
    if (scWrap) scWrap.hidden = mode !== "script-target";
  }

  function onPrefListenShortcutModeChange(mode) {
    if (mode === "playlists" || mode === "library") {
      writeListenShortcutTab(mode);
      syncListenShortcutPreferenceUi();
      setAccountMessage("Listen today shortcut updated.", "success");
      if (activeAdminTab === "home") renderHomeFlow((currentUser && currentUser.displayName) || "");
      return;
    }
    if (mode === "playlist-target") {
      if (!currentPlaylists.length) {
        setAccountMessage("Create a playlist in the Playlists tab first.", "error");
        writeListenShortcutTab("playlists");
        syncListenShortcutPreferenceUi();
        return;
      }
      var pick = currentPlaylists[0];
      writeListenShortcutPlaylist(pick.id, pick.name || "Playlist");
      syncListenShortcutPreferenceUi();
      setAccountMessage(
        'Shortcut will play "' +
          (pick.name || "Playlist") +
          '". Pick another playlist below if you prefer.',
        "success"
      );
      if (activeAdminTab === "home") renderHomeFlow((currentUser && currentUser.displayName) || "");
      return;
    }
    if (mode === "script-target") {
      var playable = currentScripts.filter(function (s) {
        return !!(s.audioURL && String(s.audioURL).trim());
      });
      if (!playable.length) {
        setAccountMessage("Generate audio for a script in Library first.", "error");
        writeListenShortcutTab("library");
        syncListenShortcutPreferenceUi();
        return;
      }
      var spick = playable[0];
      writeListenShortcutScript(spick.id, spick.title || "Script");
      syncListenShortcutPreferenceUi();
      setAccountMessage(
        'Shortcut will play "' +
          (spick.title || "Script") +
          '". Pick another track below if you prefer.',
        "success"
      );
      if (activeAdminTab === "home") renderHomeFlow((currentUser && currentUser.displayName) || "");
    }
  }

  function readAccountShareLinksSectionOpen() {
    try {
      return localStorage.getItem(PREF_ACCOUNT_SHARE_LINKS_OPEN_KEY) === "1";
    } catch (_e) {
      return false;
    }
  }

  function writeAccountShareLinksSectionOpen(open) {
    try {
      localStorage.setItem(PREF_ACCOUNT_SHARE_LINKS_OPEN_KEY, open ? "1" : "0");
    } catch (_e) {}
  }

  function hasPlayedTodayWeb(stats) {
    var stamps = stats && stats.playDateStamps ? stats.playDateStamps : [];
    if (!stamps.length) return false;
    var day0 = startOfLocalDayMs(new Date()) / 1000;
    var tmr = new Date();
    tmr.setDate(tmr.getDate() + 1);
    var day1 = startOfLocalDayMs(tmr) / 1000;
    return stamps.some(function (x) {
      var ts = Number(x);
      return isFinite(ts) && ts >= day0 && ts < day1;
    });
  }

  function listenTodaySubtitleWeb(stats) {
    var raw = readListenShortcutRaw();
    var plName = readListenShortcutPlaylistName();
    if (raw.indexOf("playlist:") === 0 && plName) {
      return 'Tap to play "' + plName + '"';
    }
    if (raw.indexOf("script:") === 0) {
      var st = readListenShortcutScriptTitle();
      if (st) return 'Tap to play "' + st + '"';
      return "Tap to play your library track";
    }
    var eff = stats ? effectiveStreakDisplayed(stats) : 0;
    if (eff > 0) {
      return "Keep your " + eff + "-day streak going.";
    }
    return "A few minutes can shift your focus.";
  }

  function performListenTodayPrimaryAction() {
    var raw = readListenShortcutRaw();
    if (raw.indexOf("playlist:") === 0) {
      var pid = raw.slice("playlist:".length);
      var pl = currentPlaylists.find(function (p) {
        return p.id === pid;
      });
      if (pl) {
        setAdminTab("playlists");
        openPlaylistDetailView(pl.id);
        startPlaylistPlayback(pl, null);
        return;
      }
      setAdminTab("playlists");
      generationMessage(
        "That playlist is no longer in your account. Pick another in Account → Preferences or Listen today.",
        "error"
      );
      return;
    }
    if (raw.indexOf("script:") === 0) {
      var sid = raw.slice("script:".length);
      var scr = currentScripts.find(function (s) {
        return s.id === sid;
      });
      if (scr && scr.audioURL && String(scr.audioURL).trim()) {
        setAdminTab("library");
        activeLibraryTab = "my-library";
        renderLibrarySubtab();
        togglePlayScriptAudio(scr);
        return;
      }
      setAdminTab("library");
      activeLibraryTab = "my-library";
      renderLibrarySubtab();
      generationMessage(
        "That library track is unavailable. Pick another in Account → Preferences or Listen today.",
        "error"
      );
      return;
    }
    if (raw === "library") {
      setAdminTab("library");
      activeLibraryTab = "my-library";
      renderLibrarySubtab();
      return;
    }
    setAdminTab("playlists");
  }

  function revokeDailySparkObjectUrl() {
    if (dailySparkState.objectUrl) {
      try {
        URL.revokeObjectURL(dailySparkState.objectUrl);
      } catch (_rev) {}
      dailySparkState.objectUrl = null;
    }
  }

  function readDailySparkListenRecorded() {
    try {
      return localStorage.getItem(PREF_DAILY_SPARK_LISTEN_KEY) || "";
    } catch (_e) {
      return "";
    }
  }

  function writeDailySparkListenRecorded(sparkId) {
    try {
      localStorage.setItem(PREF_DAILY_SPARK_LISTEN_KEY, sparkId);
    } catch (_e2) {}
  }

  function isDailySparkActiveAudio() {
    var id = (activeAudioScriptId && String(activeAudioScriptId)) || "";
    return !!activeAudio && id.indexOf("daily_spark_") === 0;
  }

  function isDailySparkTransportPlaying() {
    return isDailySparkActiveAudio() && !activeAudio.paused;
  }

  function refreshHomeDailySparkTransportIfVisible() {
    if (activeAdminTab === "home" && homeFlowStep === "landing" && currentUser) {
      renderHomeFlow((currentUser && currentUser.displayName) || "");
    }
  }

  function homeDailySparkTransportIconHtml(isPlaying) {
    if (isPlaying) {
      return (
        '<span class="home-daily-spark-play" aria-hidden="true">' +
        '<svg width="28" height="28" viewBox="0 0 24 24" fill="#60a5fa">' +
        '<path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/>' +
        "</svg></span>"
      );
    }
    return (
      '<span class="home-daily-spark-play" aria-hidden="true">' +
      '<svg width="28" height="28" viewBox="0 0 24 24" fill="#60a5fa">' +
      '<path d="M8 5v14l11-7z"/>' +
      "</svg></span>"
    );
  }

  function dailySparkSubtitleWeb() {
    var spark = dailySparkState.spark;
    if (spark) {
      var media = [];
      if (spark.voiceName) media.push(spark.voiceName);
      if (spark.backgroundName) media.push(spark.backgroundName);
      if (media.length) return media.join(" · ");
      if (spark.scriptText) {
        var line = String(spark.scriptText).trim().split("\n")[0];
        if (line) return line.length > 80 ? line.slice(0, 77) + "\u2026" : line;
      }
    }
    if (dailySparkState.loading) return "Loading today's spark\u2026";
    if (dailySparkState.error) return dailySparkState.error;
    var ls = webListeningStats || normalizeListeningDoc({});
    var eff = effectiveStreakDisplayed(ls);
    if (eff > 0) return "Keep your " + eff + "-day streak going.";
    return "A short affirmation to start your day.";
  }

  function dailySparkFromFirestoreDoc(data) {
    if (!data || data.status !== "ready" || !data.sparkId) return null;
    return {
      sparkId: data.sparkId,
      title: data.title || "Daily Spark",
      scriptText: data.scriptText || "",
      wordCount: data.wordCount || 0,
      voiceID: data.voiceID || null,
      voiceName: data.voiceName || null,
      backgroundID: data.backgroundID || null,
      backgroundName: data.backgroundName || null,
      ttsDownloadURL: data.ttsDownloadURL || null,
      listenCount: data.listenCount || 0,
    };
  }

  function dailySparkStatusMessageFromDoc(data) {
    if (!data) return "Daily Spark is being prepared. Check back in a moment.";
    if (data.status === "generating") return "Today's Daily Spark is being prepared.";
    if (data.status === "failed") {
      return (data.error && String(data.error).trim()) || "Daily Spark generation failed.";
    }
    if (data.status === "ready") return null;
    return "Daily Spark is being prepared. Check back in a moment.";
  }

  function bootstrapDailySparkViaApi() {
    if (!currentUser) return;
    currentUser
      .getIdToken(false)
      .then(function (token) {
        return backendGet("/daily-spark/current", token);
      })
      .catch(function () {});
  }

  function fetchDailySparkCurrentViaApi() {
    return currentUser
      .getIdToken(false)
      .then(function (token) {
        return backendGet("/daily-spark/current", token);
      })
      .then(function (json) {
        dailySparkState.spark = (json && json.spark) || null;
        dailySparkState.lastFetchMs = Date.now();
        if (!dailySparkState.spark && json && json.message) {
          dailySparkState.error = json.message;
        }
        return dailySparkState.spark;
      });
  }

  function fetchDailySparkTtsBufferFromUrl(url) {
    return fetch(url).then(function (r) {
      if (!r.ok) throw new Error("Could not download Daily Spark audio.");
      return r.arrayBuffer();
    });
  }

  function fetchDailySparkTtsBuffer(spark) {
    if (!currentUser || !spark || !spark.sparkId) {
      return Promise.reject(new Error("Sign in to play Daily Spark."));
    }
    var directUrl = (spark.ttsDownloadURL && String(spark.ttsDownloadURL).trim()) || "";
    return currentUser.getIdToken(false).then(function (token) {
      var proxyUrl =
        backendBaseURL() +
        "/daily-spark/audio?sparkId=" +
        encodeURIComponent(spark.sparkId);
      return fetch(proxyUrl, {
        method: "GET",
        headers: { Authorization: "Bearer " + token },
      })
        .then(function (r) {
          if (r.ok) return r.arrayBuffer();
          if (r.status === 404 && directUrl) {
            return fetchDailySparkTtsBufferFromUrl(directUrl);
          }
          return r.text().then(function (text) {
            var json = null;
            try {
              json = JSON.parse(text);
            } catch (_e) {}
            throw new Error(
              (json && json.error) || text || "Could not download Daily Spark audio."
            );
          });
        })
        .catch(function (e) {
          if (directUrl && isNetworkFetchFailure(e)) {
            return fetchDailySparkTtsBufferFromUrl(directUrl);
          }
          if (isNetworkFetchFailure(e)) {
            throw new Error(
              "Could not download Daily Spark audio. Check your connection and try disabling ad blockers for focushift.app."
            );
          }
          throw e;
        });
    });
  }

  function prepareDailySparkPlayback(spark) {
    revokeDailySparkObjectUrl();
    if (!spark || !spark.sparkId) {
      return Promise.reject(new Error("Daily Spark audio is not ready yet."));
    }
    return fetchDailySparkTtsBuffer(spark).then(function (ttsAb) {
      var bg = (spark.backgroundID && String(spark.backgroundID).trim()) || "";
      if (!bg || bg === "bg-none") {
        dailySparkState.objectUrl = URL.createObjectURL(new Blob([ttsAb], { type: "audio/mpeg" }));
        return dailySparkState.objectUrl;
      }
      return ensureBackgroundCachedForMixing(bg)
        .then(function () {
          return mixTtsWithBackgroundToWavBlob(ttsAb, bg);
        })
        .then(function (wavBlob) {
          dailySparkState.objectUrl = URL.createObjectURL(wavBlob);
          return dailySparkState.objectUrl;
        })
        .catch(function () {
          dailySparkState.objectUrl = URL.createObjectURL(new Blob([ttsAb], { type: "audio/mpeg" }));
          return dailySparkState.objectUrl;
        });
    });
  }

  function fetchDailySparkCurrent(force) {
    if (!currentUser || !isWebPaidTierForAI()) {
      dailySparkState.spark = null;
      return Promise.resolve(null);
    }
    if (dailySparkState.loading) return Promise.resolve(dailySparkState.spark);
    if (
      !force &&
      dailySparkState.lastFetchMs &&
      Date.now() - dailySparkState.lastFetchMs < 120000 &&
      dailySparkState.spark
    ) {
      return Promise.resolve(dailySparkState.spark);
    }
    dailySparkState.loading = true;
    dailySparkState.error = null;
    return db
      .collection("config")
      .doc("dailySpark")
      .get()
      .then(function (snap) {
        var data = snap.exists ? snap.data() : null;
        var spark = dailySparkFromFirestoreDoc(data);
        dailySparkState.lastFetchMs = Date.now();
        if (spark) {
          dailySparkState.spark = spark;
          dailySparkState.error = null;
          return spark;
        }
        dailySparkState.spark = null;
        var statusMsg = dailySparkStatusMessageFromDoc(data);
        if (statusMsg) dailySparkState.error = statusMsg;
        bootstrapDailySparkViaApi();
        return null;
      })
      .catch(function () {
        return fetchDailySparkCurrentViaApi().catch(function (e) {
          dailySparkState.error = e.message || "Could not load Daily Spark.";
          dailySparkState.spark = null;
          return null;
        });
      })
      .finally(function () {
        dailySparkState.loading = false;
        if (activeAdminTab === "home" && homeFlowStep === "landing") {
          renderHomeFlow((currentUser && currentUser.displayName) || "");
        }
      });
  }

  function recordDailySparkListen(sparkId) {
    if (!currentUser || !sparkId || readDailySparkListenRecorded() === sparkId) {
      return Promise.resolve();
    }
    return currentUser
      .getIdToken(false)
      .then(function (token) {
        return backendRequest("/daily-spark/listen", token, { sparkId: sparkId });
      })
      .then(function () {
        writeDailySparkListenRecorded(sparkId);
      })
      .catch(function () {});
  }

  function playDailySparkWeb() {
    if (!isWebPaidTierForAI()) {
      setMessage("Daily Spark requires Starter or Creator.", "info");
      openAccountModal();
      return;
    }
    if (isDailySparkActiveAudio()) {
      if (activeAudio.paused) {
        playActiveAudioElement().catch(function () {
          setMessage("Could not play Daily Spark.", "error");
        });
      } else {
        activeAudio.pause();
      }
      updateMiniPlayer();
      refreshHomeDailySparkTransportIfVisible();
      return;
    }
    if (dailySparkState.loading || dailySparkState.playing) return;
    dailySparkState.playing = true;
    refreshHomeDailySparkTransportIfVisible();
    fetchDailySparkCurrent(true)
      .then(function (spark) {
        if (!spark) {
          throw new Error(dailySparkState.error || "Daily Spark is not ready yet.");
        }
        return prepareDailySparkPlayback(spark).then(function (url) {
          var script = {
            id: "daily_spark_" + spark.sparkId,
            title: spark.title || "Daily Spark",
            text: spark.scriptText || "",
            audioURL: url,
            voiceID: spark.voiceID,
            backgroundID: spark.backgroundID,
          };
          togglePlayScriptAudio(script);
          recordDailySparkListen(spark.sparkId);
        });
      })
      .catch(function (e) {
        setMessage(e.message || "Could not play Daily Spark.", "error");
      })
      .finally(function () {
        dailySparkState.playing = false;
        if (activeAdminTab === "home" && homeFlowStep === "landing") {
          renderHomeFlow((currentUser && currentUser.displayName) || "");
        }
      });
  }

  function closeListenTodayModal() {
    var bd = document.getElementById("listen-today-backdrop");
    if (bd) bd.hidden = true;
  }

  function openListenTodayModal() {
    var bd = document.getElementById("listen-today-backdrop");
    var host = document.getElementById("listen-today-modal-body");
    if (!bd || !host) return;
    var ls = webListeningStats || normalizeListeningDoc({});
    var hasLast = !!(ls.lastPlayedAudioURL && String(ls.lastPlayedAudioURL).trim());
    var scriptsPlayable = currentScripts.filter(function (s) {
      return !!(s.audioURL && String(s.audioURL).trim());
    });
    var parts = [];
    parts.push(
      '<p class="app-muted" style="margin:0 0 0.65rem;font-size:0.86rem;">Manage your Listen Today shortcut (Account → Preferences). On iOS, this shortcut is used when a daily reminder fires; on web you can run it from here.</p>'
    );
    parts.push(
      '<button type="button" class="app-btn app-btn-primary listen-today-block-btn" id="listen-today-run-shortcut">Run Listen Today shortcut now</button>'
    );
    parts.push('<div class="listen-today-modal-section"><strong>Replay</strong>');
    parts.push(
      '<button type="button" class="app-btn app-btn-secondary listen-today-block-btn" id="listen-today-replay-last"' +
        (hasLast ? "" : " disabled") +
        ">Last played session</button></div>"
    );
    parts.push('<div class="listen-today-modal-section"><strong>Play a library track now</strong>');
    if (!scriptsPlayable.length) {
      parts.push('<p class="app-muted" style="margin:0.35rem 0 0;font-size:0.82rem;">No scripts with audio yet — generate audio in Library.</p>');
    } else {
      parts.push(
        '<div class="listen-today-script-actions">' +
          scriptsPlayable
            .map(function (s) {
              return (
                '<div class="listen-today-script-actions-row">' +
                '<span class="listen-today-script-actions-title">' +
                escapeHtml(s.title || "Script") +
                "</span>" +
                '<span class="listen-today-script-actions-btns">' +
                '<button type="button" class="app-btn app-btn-secondary listen-today-script-pick" data-listen-script-id="' +
                escapeHtml(s.id) +
                '">Play</button>' +
                '<button type="button" class="app-btn app-btn-ghost listen-today-script-shortcut" data-listen-script-id="' +
                escapeHtml(s.id) +
                '">Set shortcut</button>' +
                "</span></div>"
              );
            })
            .join("") +
          "</div>"
      );
    }
    parts.push("</div>");
    parts.push('<div class="listen-today-modal-section"><strong>Listen Today shortcut target</strong>');
    parts.push(
      '<p class="app-muted" style="margin:0.25rem 0 0.45rem;font-size:0.8rem;">Saved in this browser. Fine-tune in <strong>Account → Preferences</strong> (playlist or library track).</p>'
    );
    parts.push(
      '<div style="display:flex;flex-direction:column;gap:0.35rem;">' +
        '<button type="button" class="app-btn app-btn-secondary listen-today-block-btn" id="listen-today-shortcut-library">Open <strong>Library</strong> tab</button>' +
        '<button type="button" class="app-btn app-btn-secondary listen-today-block-btn" id="listen-today-shortcut-playlists">Open <strong>Playlists</strong> tab</button>' +
        "</div>"
    );
    if (currentPlaylists.length) {
      parts.push('<p class="app-muted" style="margin:0.55rem 0 0.35rem;font-size:0.8rem;">Or quick-start a playlist:</p>');
      parts.push(
        '<div class="app-modal-list listen-today-playlist-scroll">' +
          currentPlaylists
            .map(function (p) {
              return (
                '<button type="button" class="app-modal-list-item listen-today-set-playlist" data-playlist-id="' +
                escapeHtml(p.id) +
                '" data-playlist-name="' +
                escapeHtml(p.name || "Playlist") +
                '">' +
                escapeHtml(p.name || "Playlist") +
                "</button>"
              );
            })
            .join("") +
          "</div>"
      );
    } else {
      parts.push('<p class="app-muted" style="margin:0.55rem 0 0;font-size:0.8rem;">Create a playlist first to use a playlist shortcut.</p>');
    }
    parts.push("</div>");
    host.innerHTML = parts.join("");
    var runShortcut = document.getElementById("listen-today-run-shortcut");
    if (runShortcut) {
      runShortcut.addEventListener("click", function () {
        closeListenTodayModal();
        performListenTodayPrimaryAction();
      });
    }
    var replay = document.getElementById("listen-today-replay-last");
    if (replay) {
      replay.addEventListener("click", function () {
        closeListenTodayModal();
        playLastListenedAgain();
      });
    }
    host.querySelectorAll(".listen-today-script-pick").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var sid = btn.getAttribute("data-listen-script-id");
        var script = currentScripts.find(function (s) {
          return s.id === sid;
        });
        closeListenTodayModal();
        if (script) {
          setAdminTab("library");
          activeLibraryTab = "my-library";
          renderLibrarySubtab();
          togglePlayScriptAudio(script);
        }
      });
    });
    host.querySelectorAll(".listen-today-script-shortcut").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var sid = btn.getAttribute("data-listen-script-id");
        var script = currentScripts.find(function (s) {
          return s.id === sid;
        });
        if (!script) return;
        writeListenShortcutScript(sid, script.title || "Script");
        closeListenTodayModal();
        syncListenShortcutPreferenceUi();
        if (activeAdminTab === "home") renderHomeFlow((currentUser && currentUser.displayName) || "");
        generationMessage(
          'Shortcut will play "' + (script.title || "Script") + '". Use Preferences to switch targets.',
          "success"
        );
      });
    });
    document.getElementById("listen-today-shortcut-library").addEventListener("click", function () {
      writeListenShortcutTab("library");
      syncListenShortcutPreferenceUi();
      closeListenTodayModal();
      if (activeAdminTab === "home") renderHomeFlow((currentUser && currentUser.displayName) || "");
      generationMessage("Shortcut will open your Library tab.", "success");
    });
    document.getElementById("listen-today-shortcut-playlists").addEventListener("click", function () {
      writeListenShortcutTab("playlists");
      syncListenShortcutPreferenceUi();
      closeListenTodayModal();
      if (activeAdminTab === "home") renderHomeFlow((currentUser && currentUser.displayName) || "");
      generationMessage("Shortcut will open your Playlists tab.", "success");
    });
    host.querySelectorAll(".listen-today-set-playlist").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var id = btn.getAttribute("data-playlist-id");
        var nm = btn.getAttribute("data-playlist-name") || "Playlist";
        writeListenShortcutPlaylist(id, nm);
        closeListenTodayModal();
        syncListenShortcutPreferenceUi();
        if (activeAdminTab === "home") renderHomeFlow((currentUser && currentUser.displayName) || "");
        generationMessage('Shortcut set — use Manage Listen Today shortcut to play "' + nm + '".', "success");
      });
    });
    bd.hidden = false;
  }

  function recomputeStreakFromStamps(stamps) {
    if (!stamps || !stamps.length) {
      return { streak: 0, lastPlayDateMs: null };
    }
    var daysWithPlay = {};
    stamps.forEach(function (t) {
      var sec = Number(t);
      if (!isFinite(sec)) return;
      var key = startOfLocalDayMs(new Date(sec * 1000));
      daysWithPlay[key] = true;
    });
    var lastTs = Math.max.apply(
      null,
      stamps.map(function (x) {
        return Number(x);
      })
    );
    var lastPlayDateMs = Math.floor(lastTs * 1000);
    var today = new Date();
    var todayStart = startOfLocalDayMs(today);
    var yest = new Date(today);
    yest.setDate(yest.getDate() - 1);
    var yesterdayStart = startOfLocalDayMs(yest);
    var anchorStart = null;
    if (daysWithPlay[todayStart]) anchorStart = todayStart;
    else if (daysWithPlay[yesterdayStart]) anchorStart = yesterdayStart;
    else return { streak: 0, lastPlayDateMs: lastPlayDateMs };
    var streak = 0;
    var d = anchorStart;
    while (true) {
      if (!daysWithPlay[d]) break;
      streak++;
      var prev = new Date(d);
      prev.setDate(prev.getDate() - 1);
      d = startOfLocalDayMs(prev);
    }
    return { streak: streak, lastPlayDateMs: lastPlayDateMs };
  }

  function highestPlayMilestone(playCount) {
    var n = Math.max(0, intFromFirestoreListening(playCount));
    if (n >= 250) {
      return { title: "Legend", subtitle: "250 plays", category: "Total listens", tone: "indigo", icon: "crown" };
    }
    if (n >= 100) {
      return { title: "Centurion", subtitle: "100 plays", category: "Total listens", tone: "gold", icon: "star" };
    }
    if (n >= 50) {
      return { title: "Committed", subtitle: "50 plays", category: "Total listens", tone: "teal", icon: "seal" };
    }
    if (n >= 25) {
      return { title: "Devotee", subtitle: "25 plays", category: "Total listens", tone: "pink", icon: "heart" };
    }
    if (n >= 10) {
      return { title: "Listener", subtitle: "10 plays", category: "Total listens", tone: "purple", icon: "headphones" };
    }
    if (n >= 3) {
      return {
        title: "Getting Started",
        subtitle: "3 plays",
        category: "Total listens",
        tone: "green",
        icon: "sparkles",
      };
    }
    if (n >= 1) {
      return { title: "First Step", subtitle: "1 play", category: "Total listens", tone: "blue", icon: "play" };
    }
    return null;
  }

  function highestStreakMilestone(streak) {
    var s = Math.max(0, intFromFirestoreListening(streak));
    if (s >= 60) {
      return {
        title: "60-Day Streak",
        subtitle: "60 days in a row",
        category: "Consecutive days",
        tone: "purple",
        icon: "flame",
      };
    }
    if (s >= 30) {
      return {
        title: "30-Day Streak",
        subtitle: "30 days in a row",
        category: "Consecutive days",
        tone: "red",
        icon: "flame",
      };
    }
    if (s >= 14) {
      return {
        title: "2-Week Streak",
        subtitle: "14 days in a row",
        category: "Consecutive days",
        tone: "red",
        icon: "flame",
      };
    }
    if (s >= 7) {
      return {
        title: "7-Day Streak",
        subtitle: "7 days in a row",
        category: "Consecutive days",
        tone: "orange",
        icon: "flame",
      };
    }
    if (s >= 3) {
      return {
        title: "3-Day Streak",
        subtitle: "3 days in a row",
        category: "Consecutive days",
        tone: "orange",
        icon: "flame",
      };
    }
    return null;
  }

  function homeDashboardIconSvg(kind) {
    var common =
      ' xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" aria-hidden="true"';
    switch (kind) {
      case "flame":
        return (
          "<svg" + common + ' fill="currentColor"><path d="M12 2c1 4 4 6.5 4 10a4 4 0 1 1-8 0c0-3.5 3-6 4-10z"/></svg>'
        );
      case "headphones":
        return (
          "<svg" +
          common +
          ' fill="none" stroke="currentColor" stroke-width="2"><path d="M3 14v3a2 2 0 0 0 2 2h1"/><path d="M21 14v3a2 2 0 0 1-2 2h-1"/><path d="M3 14a8 8 0 0 1 16 0"/></svg>'
        );
      case "crown":
        return (
          "<svg" +
          common +
          ' fill="currentColor"><path d="M3 8l3 4 3-6 3 6 3-4 3 6v4H3V8z"/></svg>'
        );
      case "seal":
        return (
          "<svg" +
          common +
          ' fill="currentColor"><path d="M12 2l2.2 2.2L17 3.5l.7 2.8L20.5 7l-.7 2.8L22 12l-2.2 2.2.7 2.8-2.8.7-.7 2.8-2.8-.7L12 22l-2.2-2.2-2.8.7-.7-2.8-2.8-.7.7-2.8L2 12l2.2-2.2L3.5 7l2.8-.7L7 3.5l2.8.7L12 2zm-1.2 12.6l5.3-5.3-1.4-1.4-3.9 3.9-1.9-1.9-1.4 1.4 3.3 3.3z"/></svg>'
        );
      case "play":
        return (
          "<svg" + common + ' fill="currentColor"><path d="M8 5v14l11-7z"/></svg>'
        );
      case "star":
        return (
          "<svg" +
          common +
          ' fill="currentColor"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>'
        );
      case "heart":
        return (
          "<svg" +
          common +
          ' fill="currentColor"><path d="M12 21s-7-4.5-9.5-9C1 8 3 5 6.5 5 9 5 12 8 12 8s3-3 5.5-3C21 5 23 8 21.5 12 19 16.5 12 21 12 21z"/></svg>'
        );
      case "sparkles":
        return (
          "<svg" +
          common +
          ' fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3l1.2 3.6L17 8l-3.8 1.2L12 13l-1.2-3.8L7 8l3.8-1.2L12 3z"/><path d="M5 16l.6 1.8L7.4 19l-1.8.6L5 21.4l-.6-1.8L2.6 19l1.8-.6L5 16z"/></svg>'
        );
      case "bell-off":
        return (
          "<svg" +
          common +
          ' fill="none" stroke="currentColor" stroke-width="2"><path d="M13 17H5"/><path d="M18 17h-1"/><path d="M6 10a6 6 0 0 1 11.3-2.8"/><path d="M3 3l18 18"/></svg>'
        );
      case "chev-right":
        return (
          "<svg" +
          common +
          ' fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6"/></svg>'
        );
      case "chev-down":
        return (
          "<svg" +
          common +
          ' fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"/></svg>'
        );
      case "chev-up":
        return (
          "<svg" +
          common +
          ' fill="none" stroke="currentColor" stroke-width="2"><polyline points="18 15 12 9 6 15"/></svg>'
        );
      case "dashed":
        return (
          "<svg" +
          common +
          ' fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="3 3"><circle cx="12" cy="12" r="8"/></svg>'
        );
      default:
        return (
          "<svg" + common + ' fill="currentColor"><circle cx="12" cy="12" r="4"/></svg>'
        );
    }
  }

  function homeDashboardMilestoneRowHtml(badge, placeholderHint) {
    if (!badge) {
      return (
        '<div class="home-dashboard-milestone-row is-placeholder">' +
        '<span class="home-dashboard-milestone-icon">' +
        homeDashboardIconSvg("dashed") +
        "</span>" +
        '<div class="home-dashboard-milestone-copy">' +
        '<span class="home-dashboard-milestone-cat">' +
        escapeHtml(placeholderHint.category) +
        "</span>" +
        '<span class="home-dashboard-milestone-title">No milestone yet</span>' +
        '<span class="home-dashboard-milestone-sub">' +
        escapeHtml(placeholderHint.hint) +
        "</span>" +
        "</div></div>"
      );
    }
    return (
      '<div class="home-dashboard-milestone-row tone-' +
      escapeHtml(badge.tone) +
      '">' +
      '<span class="home-dashboard-milestone-icon">' +
      homeDashboardIconSvg(badge.icon) +
      "</span>" +
      '<div class="home-dashboard-milestone-copy">' +
      '<span class="home-dashboard-milestone-cat">' +
      escapeHtml(badge.category) +
      "</span>" +
      '<span class="home-dashboard-milestone-title">' +
      escapeHtml(badge.title) +
      "</span>" +
      '<span class="home-dashboard-milestone-sub">' +
      escapeHtml(badge.subtitle) +
      "</span>" +
      "</div></div>"
    );
  }

  function buildHomeDashboardCardHtml(ls) {
    var effStreak = effectiveStreakDisplayed(ls);
    var bestStreak = intFromFirestoreListening(ls.bestStreakCount);
    var bestStreakInline =
      bestStreak > 0
        ? ' <span class="home-dashboard-best">(best: ' + escapeHtml(String(bestStreak)) + ")</span>"
        : "";
    var tier = resolvedSubscriptionTier();
    var tierClass =
      tier === "pro"
        ? "is-pro"
        : tier === "creator"
          ? "is-creator"
          : tier === "starter"
            ? "is-starter"
            : "is-free";
    var upgradeHtml =
      tier !== "pro"
        ? ' <button type="button" class="home-dashboard-upgrade-btn" id="home-dashboard-upgrade">' +
          (isWebPublicBetaActive() ? "Beta" : "Upgrade") +
          "</button>"
        : "";
    var lastTitle = (ls.lastPlayedTitle && String(ls.lastPlayedTitle).trim()) || "";
    var lastTime = (ls.lastPlayedTime && String(ls.lastPlayedTime).trim()) || "";
    var hasLastPlayUrl = !!(ls.lastPlayedAudioURL && String(ls.lastPlayedAudioURL).trim());
    var lastPlayedHtml = "";
    if (lastTitle || lastTime) {
      lastPlayedHtml =
        '<div class="home-dashboard-divider"></div>' +
        '<button type="button" class="home-dashboard-row-btn" id="home-last-played"' +
        (hasLastPlayUrl ? "" : " disabled") +
        ' title="' +
        (hasLastPlayUrl ? "Play last listened track" : "Last played track unavailable in this browser") +
        '">' +
        '<span class="home-dashboard-row-icon is-play">' +
        homeDashboardIconSvg("play") +
        "</span>" +
        '<span class="home-dashboard-row-main">Last: ' +
        escapeHtml(lastTitle || "Untitled") +
        "</span>" +
        '<span class="home-dashboard-row-meta">' +
        escapeHtml(lastTime) +
        "</span>" +
        "</button>";
    }
    var pm = highestPlayMilestone(ls.playCount);
    var sm = highestStreakMilestone(effStreak);
    var milestonesHtml = "";
    if (pm || sm) {
      var badgeIcons = "";
      if (pm) {
        badgeIcons +=
          '<span class="home-dashboard-badge-chip tone-' +
          escapeHtml(pm.tone) +
          '">' +
          homeDashboardIconSvg(pm.icon) +
          "</span>";
      }
      if (sm) {
        badgeIcons +=
          '<span class="home-dashboard-badge-chip tone-' +
          escapeHtml(sm.tone) +
          '">' +
          homeDashboardIconSvg(sm.icon) +
          "</span>";
      }
      milestonesHtml =
        '<div class="home-dashboard-divider"></div>' +
        '<div class="home-dashboard-milestones-wrap">' +
        '<button type="button" class="home-dashboard-milestones-toggle" id="home-milestones-toggle" aria-expanded="' +
        (homeDashboardBadgesExpanded ? "true" : "false") +
        '">' +
        '<span class="home-dashboard-milestones-label">Listening milestones</span>' +
        '<span class="home-dashboard-badge-chips">' +
        badgeIcons +
        "</span>" +
        '<span class="home-dashboard-milestones-chev">' +
        homeDashboardIconSvg(homeDashboardBadgesExpanded ? "chev-up" : "chev-down") +
        "</span>" +
        "</button>" +
        (homeDashboardBadgesExpanded
          ? '<div class="home-dashboard-milestones-panel">' +
            '<p class="home-dashboard-milestones-hint">Your highest milestone in each category.</p>' +
            homeDashboardMilestoneRowHtml(pm, {
              category: "Total listens",
              hint: "1 play to earn First Step",
            }) +
            homeDashboardMilestoneRowHtml(sm, {
              category: "Consecutive days",
              hint: "3 days in a row to earn first streak badge",
            }) +
            "</div>"
          : "") +
        "</div>";
    }
    return (
      '<div class="app-glass-card home-dashboard-card">' +
      '<div class="home-dashboard-body">' +
      '<div class="home-dashboard-stats-row">' +
      '<span class="home-dashboard-inline-stat tone-orange">' +
      '<span class="home-dashboard-stat-icon">' +
      homeDashboardIconSvg("flame") +
      "</span>" +
      "<span>" +
      escapeHtml(String(effStreak)) +
      "-day streak" +
      bestStreakInline +
      "</span></span>" +
      homePlaysStatsRowHtml(ls) +
      "</div>" +
      '<div class="home-dashboard-plan-row">' +
      '<span class="home-dashboard-plan-pill ' +
      tierClass +
      '">' +
      '<span class="home-dashboard-stat-icon">' +
      homeDashboardIconSvg("crown") +
      "</span>" +
      escapeHtml(subscriptionTierDisplayName()) +
      "</span>" +
      upgradeHtml +
      "</div>" +
      lastPlayedHtml +
      milestonesHtml +
      '<div class="home-dashboard-divider"></div>' +
      '<button type="button" class="home-dashboard-row-btn" id="home-reminders-row" title="Daily reminders are set up in the iOS app">' +
      '<span class="home-dashboard-row-icon">' +
      homeDashboardIconSvg("bell-off") +
      "</span>" +
      '<span class="home-dashboard-row-main">Daily reminders off</span>' +
      '<span class="home-dashboard-row-chev">' +
      homeDashboardIconSvg("chev-right") +
      "</span>" +
      "</button>" +
      "</div></div>"
    );
  }

  function formatLastPlayedNow() {
    try {
      return new Date().toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
    } catch (_e) {
      return String(new Date());
    }
  }

  function recordWebListen(title, audioUrl) {
    if (!currentUser || !currentUser.uid) return Promise.resolve();
    var uid = currentUser.uid;
    var ref = listeningMetaDocRef(uid);
    var titleStr = (title && String(title).trim()) || "Listening";
    var urlStr = (audioUrl && String(audioUrl).trim()) || "";
    var timeStr = formatLastPlayedNow();
    return db
      .runTransaction(function (tx) {
        return tx.get(ref).then(function (snap) {
          var data = snap.exists ? snap.data() || {} : {};
          var stamps = parsePlayDateStampsFromDoc(data.playDateStamps);
          stamps.push(Date.now() / 1000);
          if (stamps.length > 500) stamps = stamps.slice(-500);
          var rec = recomputeStreakFromStamps(stamps);
          var bestPrev = intFromFirestoreListening(data.bestStreakCount);
          var best = Math.max(bestPrev, rec.streak);
          var upd = {
            playCount: firebase.firestore.FieldValue.increment(1),
            playDateStamps: stamps,
            streakCount: rec.streak,
            bestStreakCount: best,
            lastPlayedTitle: titleStr,
            lastPlayedTime: timeStr,
            lastPlayedAudioURL: urlStr,
          };
          if (rec.lastPlayDateMs != null) {
            upd.lastPlayDate = firebase.firestore.Timestamp.fromMillis(rec.lastPlayDateMs);
          }
          tx.set(ref, upd, { merge: true });
        });
      })
      .catch(function (_e) {});
  }

  function playLastListenedAgain() {
    var s = webListeningStats;
    var url = s && s.lastPlayedAudioURL ? String(s.lastPlayedAudioURL).trim() : "";
    if (!url) return;
    stopActiveAudio();
    assignActiveAudioFromUrl(url);
    activeAudioScriptId = null;
    activeAudioTitle = (s.lastPlayedTitle && String(s.lastPlayedTitle).trim()) || "Listen again";
    bindAudioLifecycle();
    playActiveAudioElementWithNativeFallback(url, bindAudioLifecycle)
      .then(function () {
        updateMiniPlayer();
        renderScripts(currentScripts);
        renderSelectedPlaylistDetail();
        refreshHomeDailySparkTransportIfVisible();
        var t = (s.lastPlayedTitle && String(s.lastPlayedTitle).trim()) || "Listen again";
        recordWebListen(t, url);
      })
      .catch(function () {
        stopActiveAudio();
        generationMessage("Could not play last listened track in browser.", "error");
      });
  }

  function formatDate(ts) {
    if (!ts || typeof ts.toDate !== "function") return "No date";
    try {
      return ts.toDate().toLocaleString();
    } catch (_e) {
      return "No date";
    }
  }

  function formatDateString(dateLike) {
    if (!dateLike) return "Unknown";
    var d = new Date(dateLike);
    if (isNaN(d.getTime())) return "Unknown";
    try {
      return d.toLocaleString();
    } catch (_e) {
      return "Unknown";
    }
  }

  function scriptCollection(uid) {
    return db.collection("users").doc(uid).collection("scripts");
  }

  function freeLocalScriptsStorageKey(uid) {
    return FREE_LOCAL_SCRIPTS_KEY_PREFIX + uid;
  }

  function loadFreeLocalScripts(uid) {
    try {
      var raw = localStorage.getItem(freeLocalScriptsStorageKey(uid));
      if (!raw) return [];
      var parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (_e) {
      return [];
    }
  }

  function saveFreeLocalScripts(uid, scripts) {
    try {
      localStorage.setItem(freeLocalScriptsStorageKey(uid), JSON.stringify(scripts || []));
    } catch (_e) {}
  }

  function upsertFreeLocalScript(uid, entry) {
    if (!uid || !entry || !entry.id) return;
    var scripts = loadFreeLocalScripts(uid);
    var ix = scripts.findIndex(function (s) {
      return s.id === entry.id;
    });
    if (ix >= 0) {
      scripts[ix] = Object.assign({}, scripts[ix], entry);
    } else {
      scripts.unshift(entry);
    }
    saveFreeLocalScripts(uid, scripts);
    if (isWebFreeTier() && currentUser && currentUser.uid === uid) {
      ownedScripts = scripts;
      rebuildCurrentScriptsFromSources();
    }
  }

  function deleteFreeLocalScript(uid, scriptId) {
    if (!uid || !scriptId) return;
    var scripts = loadFreeLocalScripts(uid).filter(function (s) {
      return s.id !== scriptId;
    });
    saveFreeLocalScripts(uid, scripts);
    if (!currentUser || currentUser.uid !== uid) return;
    if (isWebFreeTier()) {
      ownedScripts = scripts;
    } else {
      ownedScripts = (ownedScripts || []).filter(function (s) {
        return s.id !== scriptId;
      });
    }
    rebuildCurrentScriptsFromSources();
  }

  function timestampFromLocalScript(value) {
    if (value && typeof value.toDate === "function") return value;
    if (value && typeof value.seconds === "number") {
      return new firebase.firestore.Timestamp(value.seconds, value.nanoseconds || 0);
    }
    if (typeof value === "string" || typeof value === "number") {
      var ms = typeof value === "number" ? value : Date.parse(value);
      if (isFinite(ms)) return firebase.firestore.Timestamp.fromMillis(ms);
    }
    return firebase.firestore.Timestamp.now();
  }

  function migrateFreeLocalScriptsToCloud(uid) {
    var local = loadFreeLocalScripts(uid);
    if (!uid || !local.length) return Promise.resolve();
    var pending = local.filter(function (s) {
      return s && s.id;
    });
    return Promise.all(
      pending.map(function (s) {
        var ref = scriptCollection(uid).doc(String(s.id));
        return ref
          .get()
          .then(function (snap) {
            if (snap.exists) {
              var data = snap.data() || {};
              var cloudText = (data.text && String(data.text).trim()) || "";
              var localText = (s.text && String(s.text).trim()) || "";
              if (cloudText || !localText) return s.id;
              return ref
                .set(
                  {
                    title: data.title || s.title || "",
                    text: localText,
                    updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
                  },
                  { merge: true }
                )
                .then(function () {
                  return s.id;
                });
            }
            var stillLocal = loadFreeLocalScripts(uid).some(function (row) {
              return row && row.id === s.id;
            });
            if (!stillLocal) return s.id;
            return ref
              .set({
                title: s.title || "",
                text: s.text || "",
                createdAt: timestampFromLocalScript(s.createdAt),
                updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
                audioURL: s.audioURL || "",
                voiceID: s.voiceID || "",
                backgroundID: s.backgroundID || "",
                categoryID: s.categoryID || "",
                audioContentHash: s.audioContentHash || "",
              })
              .then(function () {
                return s.id;
              });
          })
          .catch(function () {
            return null;
          });
      })
    ).then(function (ids) {
      var migrated = {};
      ids.forEach(function (id) {
        if (id) migrated[id] = true;
      });
      var remain = loadFreeLocalScripts(uid).filter(function (s) {
        return !s || !s.id || !migrated[s.id];
      });
      saveFreeLocalScripts(uid, remain);
    });
  }

  function playlistCollection(uid) {
    return db.collection("users").doc(uid).collection("playlists");
  }

  function premadeCollection() {
    return db.collection("premadeAudio");
  }

  function backgroundCatalogCollection() {
    return db.collection("backgroundCatalog");
  }

  function clonedVoicesCollection(uid) {
    return db.collection("users").doc(uid).collection("clonedVoices");
  }

  function backendBaseURL() {
    if (window.fsFirebaseConfig && window.fsFirebaseConfig.backendURL) {
      return String(window.fsFirebaseConfig.backendURL).replace(/\/+$/, "");
    }
    return "https://us-central1-focushift-eeb60.cloudfunctions.net/api";
  }

  var clientErrorReportingInstalled = false;
  function reportClientError(message, feature, extra) {
    if (!currentUser) return;
    var text = message ? String(message).slice(0, 500) : "client error";
    currentUser
      .getIdToken(false)
      .then(function (token) {
        return fetch(backendBaseURL() + "/telemetry/client-error", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + token,
          },
          body: JSON.stringify({
            message: text,
            platform: "web",
            feature: feature || "general",
            page: window.location.pathname + window.location.search,
            extra: extra || null,
          }),
        });
      })
      .catch(function () {});
  }

  var catalogCostDebounceByKey = {};
  var CATALOG_COST_DEBOUNCE_MS = 120000;

  function isFirebaseStorageUrl(urlString) {
    if (!urlString) return false;
    try {
      var host = new URL(String(urlString)).hostname.toLowerCase();
      return host.indexOf("firebasestorage") >= 0 || host.indexOf("storage.googleapis.com") >= 0;
    } catch (_e) {
      return false;
    }
  }

  function inferCatalogCostKind(urlString, fallbackKind) {
    var raw = String(urlString || "").toLowerCase();
    if (raw.indexOf("premadeaudio") >= 0) {
      return fallbackKind === "premade_download" ? "premade_download" : "premade_play";
    }
    if (raw.indexOf("backgroundcatalog") >= 0) {
      return fallbackKind === "background_mix" ? "background_mix" : "background_preview";
    }
    if (raw.indexOf("/audios/") >= 0) {
      return fallbackKind === "user_audio_download" ? "user_audio_download" : "user_audio_play";
    }
    return fallbackKind;
  }

  function estimateFirebaseStorageBytes(urlString) {
    if (!isFirebaseStorageUrl(urlString)) return Promise.resolve(0);
    return fetch(String(urlString).trim(), { method: "HEAD" })
      .then(function (r) {
        var cl = r.headers.get("content-length");
        var n = cl ? parseInt(cl, 10) : 0;
        return Number.isFinite(n) && n > 0 ? n : 0;
      })
      .catch(function () {
        return 0;
      });
  }

  function reportCatalogStorageCost(urlString, bytes, kind) {
    if (!currentUser || !urlString || !bytes || bytes <= 0) return;
    if (!isFirebaseStorageUrl(urlString)) return;
    var resolvedKind = inferCatalogCostKind(urlString, kind || "user_audio_play");
    var key = resolvedKind + "|" + String(urlString);
    var now = Date.now();
    if (catalogCostDebounceByKey[key] && now - catalogCostDebounceByKey[key] < CATALOG_COST_DEBOUNCE_MS) {
      return;
    }
    catalogCostDebounceByKey[key] = now;
    currentUser
      .getIdToken(false)
      .then(function (token) {
        return fetch(backendBaseURL() + "/usage/catalog-cost", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + token,
          },
          body: JSON.stringify({
            events: [{ kind: resolvedKind, bytes: Math.min(Math.floor(bytes), 80 * 1024 * 1024), url: urlString }],
          }),
        });
      })
      .catch(function () {});
  }

  function reportCatalogStorageCostFromUrl(urlString, kind) {
    return estimateFirebaseStorageBytes(urlString).then(function (bytes) {
      if (bytes > 0) reportCatalogStorageCost(urlString, bytes, kind);
    });
  }

  function installClientErrorReporting() {
    if (clientErrorReportingInstalled) return;
    clientErrorReportingInstalled = true;
    window.addEventListener("error", function (ev) {
      reportClientError(ev.message || "window error", "general", {
        source: ev.filename || "",
      });
    });
    window.addEventListener("unhandledrejection", function (ev) {
      var msg =
        ev.reason && ev.reason.message
          ? ev.reason.message
          : String(ev.reason || "unhandled rejection");
      reportClientError(msg, "general");
    });
  }
  installClientErrorReporting();

  function userHasFirestoreAdmin() {
    return !!(currentUserProfile && currentUserProfile.isAdmin === true);
  }

  function readAdminModeEnabled() {
    try {
      return localStorage.getItem(PREF_ADMIN_MODE_KEY) === "1";
    } catch (_e) {
      return false;
    }
  }

  function writeAdminModeEnabled(on) {
    if (on && !userHasFirestoreAdmin()) {
      adminModeEnabled = false;
      applyAdminModeUi();
      return;
    }
    adminModeEnabled = !!on;
    try {
      if (adminModeEnabled) {
        localStorage.setItem(PREF_ADMIN_MODE_KEY, "1");
      } else {
        localStorage.removeItem(PREF_ADMIN_MODE_KEY);
      }
    } catch (_e) {}
    applyAdminModeUi();
  }

  function applyAdminModeUi() {
    var adminSection = document.getElementById("account-admin-tools-section");
    if (adminSection) {
      adminSection.hidden = !userHasFirestoreAdmin();
    }
    var banner = document.getElementById("admin-mode-banner");
    if (banner) {
      banner.hidden = !adminModeEnabled;
    }
    var pub = document.getElementById("btn-open-publish-premade");
    if (pub) {
      pub.style.display = adminModeEnabled ? "" : "none";
    }
    var chk = document.getElementById("pref-admin-mode");
    if (chk) {
      chk.checked = adminModeEnabled;
    }
    var pcmNav = document.getElementById("account-open-premade-manager");
    if (pcmNav) {
      pcmNav.hidden = !adminModeEnabled;
    }
    if (!adminModeEnabled) {
      closePublishPremadeModal();
      closeEditPremadeModal();
      closeBackgroundPublishModal();
      closePremadeContentManager();
    }
    if (document.getElementById("premade-list")) {
      renderPremade();
    }
    if (document.getElementById("scripts-list")) {
      renderScripts(currentScripts);
    }
    if (document.getElementById("audio-app-list")) {
      renderAudioPage();
    }
    if (document.getElementById("voices-list")) {
      renderVoices();
    }
  }

  function renderSignedOut() {
    hasVoiceCloneConsent = false;
    stopVoiceRecording();
    stopVoiceRecorderStream();
    setVoiceRecordingGuideVisible(false);
    closeVoiceProcessingModal();
    closeVoiceAdjustModal();
    closeVoiceCompleteModal();
    closeVoiceMicHelpModal();
    stopUsageDocListener();
    teardownScriptsListener();
    teardownPlaylistsListener();
    teardownPremadeListener();
    teardownBackgroundCatalogListener();
    teardownCatalogCategoriesListener();
    teardownClonedVoicesListener();
    teardownListeningListener();
    teardownUserProfileListener();
    if (typeof userBackgroundsUnsubscribe === "function") {
      userBackgroundsUnsubscribe();
      userBackgroundsUnsubscribe = null;
    }
    currentCloudUserBackgrounds = [];
    redirectLogin();
  }


  function screenHelpIconSvg() {
    return (
      '<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' +
      '<path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 17h-2v-2h2v2zm2.07-7.75l-.9.92C13.45 12.9 13 13.5 13 15h-2v-.5c0-1.1.45-2.1 1.17-2.83l1.24-1.26c.37-.36.59-.86.59-1.41 0-1.1-.9-2-2-2s-2 .9-2 2H8c0-2.21 1.79-4 4-4s4 1.79 4 4c0 .88-.36 1.68-.93 2.25z"/>' +
      "</svg>"
    );
  }

  function accountGearIconSvg() {
    return (
      '<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' +
      '<path d="M19.14 12.94c.04-.31.06-.63.06-.94 0-.31-.02-.63-.06-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.488.488 0 0 0-.59-.22l-2.39.96c-.52-.4-1.08-.73-1.69-.98l-.36-2.54a.484.484 0 0 0-.48-.41h-3.8c-.24 0-.43.17-.47.41l-.36 2.54c-.61.25-1.17.59-1.69.98l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.04.31-.06.63-.06.94s.02.63.06.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.52.4 1.08.73 1.69.98l.36 2.54c.05.24.24.41.48.41h3.8c.24 0 .44-.17.48-.41l.36-2.54c.61-.25 1.17-.59 1.69-.98l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.03-1.58zM12 15.6A3.6 3.6 0 1 1 15.6 12 3.6 3.6 0 0 1 12 15.6z"/>' +
      "</svg>"
    );
  }

  function sectionSearchMagnifierSvg() {
    return (
      '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>' +
      "</svg>"
    );
  }

  function sectionSearchCloseSvg() {
    return (
      '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<circle cx="12" cy="12" r="10"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/>' +
      "</svg>"
    );
  }

  function sectionSearchWrapHtml(section, placeholder) {
    return (
      '<div id="section-search-wrap-' +
      section +
      '" class="section-search-wrap" hidden>' +
      '  <div class="section-search-field">' +
      '    <span class="section-search-field-icon" aria-hidden="true">' +
      sectionSearchMagnifierSvg() +
      "</span>" +
      '    <input type="search" id="section-search-input-' +
      section +
      '" class="section-search-input" placeholder="' +
      escapeHtml(placeholder) +
      '" autocomplete="off" />' +
      '    <button type="button" class="section-search-clear" id="section-search-clear-' +
      section +
      '" aria-label="Clear search" hidden>×</button>' +
      "  </div>" +
      "</div>"
    );
  }

  function normalizeSectionSearchQuery(q) {
    return String(q || "").trim().toLowerCase();
  }

  function textMatchesSectionSearch(text, query) {
    if (!query) return true;
    return String(text || "").toLowerCase().indexOf(query) >= 0;
  }

  function filteredScriptsForDisplay(scripts) {
    var q = normalizeSectionSearchQuery(sectionSearchQuery.library);
    if (!q || activeLibraryTab !== "my-library") return scripts;
    return scripts.filter(function (s) {
      return textMatchesSectionSearch(s.title, q) || textMatchesSectionSearch(s.text, q);
    });
  }


  function filteredPlaylistsForDisplay(playlists) {
    var q = normalizeSectionSearchQuery(sectionSearchQuery.playlists);
    if (!q) return playlists;
    return playlists.filter(function (p) {
      return textMatchesSectionSearch(p.name, q);
    });
  }

  function voiceMatchesGenderFilter(voice, filter) {
    if (!filter || filter === "all") return true;
    return voice && voice.gender === filter;
  }

  function voiceMatchesSearchQuery(voice, rawQuery) {
    var query = normalizeSectionSearchQuery(rawQuery);
    if (!query) return true;
    if (query === "male" || query === "man" || query === "men" || query === "masculine" || query === "m") {
      return voice.gender === "male";
    }
    if (query === "female" || query === "woman" || query === "women" || query === "feminine" || query === "f") {
      return voice.gender === "female";
    }
    return textMatchesSectionSearch(voice.name, query) || textMatchesSectionSearch(voice.description, query);
  }

  function filteredVoicesForDisplay(voices) {
    return voices.filter(function (v) {
      if (!voiceMatchesGenderFilter(v, activeVoiceGenderFilter)) return false;
      return voiceMatchesSearchQuery(v, sectionSearchQuery.voices);
    });
  }

  function voiceGenderFilterBarHtml() {
    return (
      '<div class="app-tabs voice-segmented-tabs voice-gender-filter-tabs" id="voice-gender-filter-tabs" role="group" aria-label="Voice gender filter">' +
      ["all", "male", "female"]
        .map(function (filter) {
          var label = filter === "all" ? "All" : filter === "male" ? "Male" : "Female";
          return (
            '<button type="button" class="app-tab-btn' +
            (activeVoiceGenderFilter === filter ? " is-active" : "") +
            '" data-voice-gender-filter="' +
            filter +
            '">' +
            label +
            "</button>"
          );
        })
        .join("") +
      "</div>"
    );
  }


  function syncSectionSearchUi(section) {
    var wrap = document.getElementById("section-search-wrap-" + section);
    var btn = document.getElementById("section-search-toggle-" + section);
    var input = document.getElementById("section-search-input-" + section);
    var clearBtn = document.getElementById("section-search-clear-" + section);
    var open = sectionSearchOpen[section] === true;
    if (wrap) {
      wrap.hidden = !open;
      wrap.classList.toggle("is-open", open);
    }
    if (btn) {
      btn.classList.toggle("is-active", open);
      btn.innerHTML = open ? sectionSearchCloseSvg() : sectionSearchMagnifierSvg();
      btn.setAttribute("aria-label", open ? "Hide search" : "Show search");
      btn.setAttribute("title", open ? "Hide search" : "Search");
    }
    if (clearBtn && input) {
      clearBtn.hidden = !String(input.value || "").length;
    }
    if (input && open) {
      requestAnimationFrame(function () {
        try {
          input.focus();
        } catch (_e) {}
      });
    }
  }

  function rerenderForSectionSearch(section) {
    if (section === "library") {
      if (activeLibraryTab === "my-library") renderScripts(currentScripts);
      else renderPremade();
    } else if (section === "playlists") {
      renderPlaylists(currentPlaylists);
    } else if (section === "voices") {
      renderVoices();
    } else if (section === "audio") {
      renderAudioPage();
    }
  }

  function toggleSectionSearch(section) {
    sectionSearchOpen[section] = !sectionSearchOpen[section];
    if (!sectionSearchOpen[section]) sectionSearchQuery[section] = "";
    var input = document.getElementById("section-search-input-" + section);
    if (input) input.value = "";
    syncSectionSearchUi(section);
    rerenderForSectionSearch(section);
  }

  function bindSectionSearchControls() {
    ["library", "playlists", "voices", "audio"].forEach(function (section) {
      var btn = document.getElementById("section-search-toggle-" + section);
      var input = document.getElementById("section-search-input-" + section);
      var clearBtn = document.getElementById("section-search-clear-" + section);
      if (btn) {
        btn.addEventListener("click", function () {
          toggleSectionSearch(section);
        });
      }
      if (input) {
        input.addEventListener("input", function () {
          sectionSearchQuery[section] = input.value || "";
          if (clearBtn) clearBtn.hidden = !String(input.value || "").length;
          rerenderForSectionSearch(section);
        });
      }
      if (clearBtn) {
        clearBtn.addEventListener("click", function () {
          sectionSearchQuery[section] = "";
          if (input) input.value = "";
          clearBtn.hidden = true;
          rerenderForSectionSearch(section);
          if (input) {
            try {
              input.focus();
            } catch (_e) {}
          }
        });
      }
      syncSectionSearchUi(section);
    });
  }

  function helpIconForSectionTitle(title) {
    var t = (title || "").toLowerCase();
    if (t.indexOf("script") >= 0 || t.indexOf("affirmation") >= 0 || t.indexOf("library") >= 0) return "📝";
    if (t.indexOf("listen") >= 0 || t.indexOf("play") >= 0 || t.indexOf("mini") >= 0) return "▶️";
    if (t.indexOf("dashboard") >= 0 || t.indexOf("listening") >= 0 || t.indexOf("activity") >= 0) return "📊";
    if (t.indexOf("account") >= 0) return "⚙️";
    if (t.indexOf("playlist") >= 0) return "📚";
    if (t.indexOf("voice") >= 0) return "🎙";
    if (t.indexOf("audio") >= 0 || t.indexOf("background") >= 0) return "🔊";
    if (t.indexOf("my ") === 0 || t.indexOf("app ") === 0) return "•";
    if (t.indexOf("on this") >= 0) return "📋";
    return "ℹ️";
  }

  function parseScreenHelpSections(content) {
    return String(content || "")
      .split(/\n\n+/)
      .map(function (block) {
        block = block.trim();
        if (!block) return null;
        var firstLine = block.split("\n")[0] || "";
        var title = firstLine.trim();
        var dash = title.indexOf(" — ");
        if (dash < 0) dash = title.indexOf(" - ");
        if (dash >= 0) title = title.slice(0, dash).trim();
        return {
          title: title,
          body: block,
          icon: helpIconForSectionTitle(title),
        };
      })
      .filter(Boolean);
  }

  function resolveScreenHelpKey() {
    if (activeAdminTab === "playlists" && playlistDetailVisible && selectedPlaylistId) {
      return "playlist-detail";
    }
    if (SCREEN_HELP[activeAdminTab]) return activeAdminTab;
    return "home";
  }

  function renderScreenHelpBody(title, content) {
    var titleEl = document.getElementById("screen-help-title");
    var sectionsEl = document.getElementById("screen-help-sections");
    if (titleEl) titleEl.textContent = title || "Help";
    if (!sectionsEl) return;
    var sections = parseScreenHelpSections(content);
    sectionsEl.innerHTML = sections
      .map(function (sec) {
        return (
          '<section class="screen-help-section">' +
          '<div class="screen-help-section-head">' +
          '<span class="screen-help-section-icon" aria-hidden="true">' +
          escapeHtml(sec.icon) +
          "</span>" +
          "<h4>" +
          escapeHtml(sec.title) +
          "</h4>" +
          "</div>" +
          '<div class="screen-help-section-body">' +
          escapeHtml(sec.body) +
          "</div>" +
          "</section>"
        );
      })
      .join("");
  }

  function openScreenHelp() {
    var key = resolveScreenHelpKey();
    var entry = SCREEN_HELP[key] || SCREEN_HELP.home;
    var backdrop = document.getElementById("screen-help-backdrop");
    if (!backdrop) return;
    renderScreenHelpBody(entry.title, entry.content);
    backdrop.hidden = false;
    var doneBtn = document.getElementById("screen-help-done");
    if (doneBtn) doneBtn.focus();
  }

  function closeScreenHelp() {
    var backdrop = document.getElementById("screen-help-backdrop");
    if (backdrop) backdrop.hidden = true;
  }

  function accountInfoIconSvg() {
    return (
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" xmlns="http://www.w3.org/2000/svg">' +
      '<circle cx="12" cy="12" r="9"/>' +
      '<path d="M12 10v6M12 7h.01" stroke-linecap="round"/>' +
      "</svg>"
    );
  }

  function accountInfoButtonHtml(id, ariaLabel) {
    return (
      '<button type="button" class="account-info-btn" id="' +
      id +
      '" aria-label="' +
      escapeHtml(ariaLabel) +
      '">' +
      accountInfoIconSvg() +
      "</button>"
    );
  }

  function showAccountInfoModal(title, body) {
    var backdrop = document.getElementById("account-info-backdrop");
    var titleEl = document.getElementById("account-info-title");
    var bodyEl = document.getElementById("account-info-body");
    if (!backdrop || !titleEl || !bodyEl) return;
    titleEl.textContent = title || "Info";
    bodyEl.textContent = body || "";
    backdrop.hidden = false;
    var doneBtn = document.getElementById("account-info-done");
    if (doneBtn) doneBtn.focus();
  }

  function closeAccountInfoModal() {
    var backdrop = document.getElementById("account-info-backdrop");
    if (backdrop) backdrop.hidden = true;
  }

  function subscriptionManageInfoBodyWeb() {
    var tier = resolvedSubscriptionTier();
    if (tier === "free") {
      return "On Free, paid features like creating new AI scripts, cloud sync, and voice cloning are not available. If you came from a paid plan, your library was removed from our servers; copies already on this device can stay until you remove them.";
    }
    if (profileUsesComplimentaryBilling()) {
      return "Complimentary access (not tied to App Store or Stripe billing). Your plan tier and features are set in Firebase. Unlimited AI words and TTS apply while you are on a complimentary or admin account.";
    }
    if (profileUsesStripeBilling()) {
      return "Your plan is billed on the web (Stripe). Use Manage billing to cancel, update your card, or view invoices. Use View plans & upgrade to change tier. Changes sync to the iOS app when you sign in with the same account.";
    }
    return "App Store billing is managed on iPhone or iPad: open the app → Account → Manage Account → Subscription & Billing. When your plan becomes Free, your scripts, playlists, cloned voices, and cloud audio are removed from our servers. Content already on this device can remain. That is different from Delete Account, which removes your sign-in and data from our services entirely.";
  }

  function subscriptionPlansInfoBodyWeb() {
    if (isWebPublicBetaActive()) {
      return "Web subscriptions open at launch. During beta, new accounts are Free-tier testers — browse and listen in the App Library. iOS subscriptions use the App Store when the app is available.";
    }
    return "iOS uses the App Store for mobile subscriptions. Web upgrades here use Stripe Checkout with the same Firebase account. In Stripe test mode you can use card 4242 4242 4242 4242. Live checkout needs STRIPE_PRICE_* env vars on your API function (including Pro).";
  }

  function devicesSharingInfoBodyWeb() {
    var tier = resolvedSubscriptionTier();
    var limit = webTierDeviceLimit(tier);
    var extra =
      tier === "creator" || tier === "pro"
        ? " Creator/Pro: open Shared listeners to remove listeners or deactivate share links."
        : "";
    return (
      "Your plan allows up to " +
      String(limit) +
      " registered devices. Remove extra devices in the iOS app if you are over your limit. Counts sync from your Firebase account across iPhone, iPad, and web." +
      extra
    );
  }

  function aiScriptUsageInfoBodyWeb() {
    if (hasUnlimitedUsage()) {
      return "Unlimited AI words and voice (TTS) for this complimentary or admin account. Usage is still tracked for cost visibility. Paying customers can buy usage add-ons when they need more.";
    }
    return "Monthly AI words, scripts, and voice (TTS) usage. For paid plans, usage resets each billing period. When you need more, use the usage add-on above (complimentary during beta when enabled, or via in-app purchase).";
  }

  function accountIosGroupHeader(title, infoBtnId, infoAriaLabel) {
    var info =
      infoBtnId && infoAriaLabel
        ? '<span class="account-ios-group__info">' + accountInfoButtonHtml(infoBtnId, infoAriaLabel) + "</span>"
        : "";
    return (
      '<div class="account-ios-group__header">' +
      '<span class="account-ios-group__title">' +
      escapeHtml(title) +
      "</span>" +
      info +
      "</div>"
    );
  }

  function usageProgressTint(progress) {
    if (progress >= 0.9) return "#ef4444";
    if (progress >= 0.75) return "#f59e0b";
    return "#3b82f6";
  }

  function accountUsageMeterHtml(label, used, limit, remainSuffix) {
    remainSuffix = remainSuffix || "remaining";
    var head =
      '<div class="account-ios-meter__head"><span class="account-ios-meter__label">' +
      escapeHtml(label) +
      "</span>";
    if (limit === null || typeof limit === "undefined") {
      return (
        '<div class="account-ios-meter">' +
        head +
        '<span class="account-ios-meter__ratio">' +
        escapeHtml(formatInsightsInt(used) + " / Unlimited") +
        "</span></div></div>"
      );
    }
    var lim = Number(limit);
    if (!isFinite(lim) || lim <= 0) {
      return (
        '<div class="account-ios-meter">' +
        head +
        '<span class="account-ios-meter__ratio">' +
        escapeHtml(formatInsightsInt(used)) +
        "</span></div></div>"
      );
    }
    var progress = Math.min(1, used / lim);
    var remaining = Math.max(0, lim - used);
    var tint = usageProgressTint(progress);
    return (
      '<div class="account-ios-meter">' +
      head +
      '<span class="account-ios-meter__ratio">' +
      escapeHtml(formatUsageRatio(used, lim)) +
      "</span></div>" +
      '<div class="account-ios-meter__track" role="progressbar" aria-valuenow="' +
      String(Math.round(progress * 100)) +
      '" aria-valuemin="0" aria-valuemax="100">' +
      '<div class="account-ios-meter__fill" style="width:' +
      String(Math.round(progress * 1000) / 10) +
      "%;background:" +
      tint +
      ';"></div></div>' +
      '<div class="account-ios-meter__remain">' +
      escapeHtml(formatInsightsInt(remaining) + " " + remainSuffix) +
      "</div></div>"
    );
  }

  function accountIosKvRow(label, value) {
    return (
      '<div class="account-ios-row account-ios-row--kv">' +
      '<span class="account-ios-row__label">' +
      escapeHtml(label) +
      "</span>" +
      '<span class="account-ios-row__value">' +
      escapeHtml(value) +
      "</span></div>"
    );
  }

  function accountIosStatRow(label, value) {
    return (
      '<div class="account-ios-row account-ios-row--stat">' +
      '<span class="account-ios-row__label">' +
      escapeHtml(label) +
      "</span>" +
      '<span class="account-ios-row__value">' +
      escapeHtml(value) +
      "</span></div>"
    );
  }

  function wireAccountInfoButtons() {
    var host = document.getElementById("account-tab-settings");
    if (!host || host._accountInfoDelegated) return;
    host._accountInfoDelegated = true;
    host.addEventListener("click", function (ev) {
      var btn = ev.target && ev.target.closest ? ev.target.closest(".account-info-btn") : null;
      if (!btn || !btn.id) return;
      ev.preventDefault();
      ev.stopPropagation();
      if (btn.id === "account-subscription-info") {
        showAccountInfoModal("Subscriptions & billing", subscriptionPlansInfoBodyWeb());
      } else if (btn.id === "account-manage-billing-info") {
        showAccountInfoModal("Manage billing", subscriptionManageInfoBodyWeb());
      } else if (
        btn.id === "account-devices-section-info" ||
        btn.id === "account-manage-subscriptions-info"
      ) {
        showAccountInfoModal(
          btn.id === "account-manage-subscriptions-info" ? "Manage subscriptions" : "Devices & sharing",
          btn.id === "account-manage-subscriptions-info"
            ? subscriptionManageInfoBodyWeb()
            : devicesSharingInfoBodyWeb()
        );
      } else if (btn.id === "account-ai-usage-info") {
        showAccountInfoModal("AI Usage", aiScriptUsageInfoBodyWeb());
      }
    });
  }

  function syncScreenHelpButtonLabel() {
    var btn = document.getElementById("btn-screen-help");
    if (!btn) return;
    var key = resolveScreenHelpKey();
    var entry = SCREEN_HELP[key] || SCREEN_HELP.home;
    btn.setAttribute("aria-label", "Show help for " + (entry.title || "this screen"));
  }

  function renderAdminShell(email, displayName) {
    var welcomeName = resolvedWelcomeNickname(email);
    root.innerHTML =
      '<div class="app-admin-sticky-head">' +
      '<div id="admin-mode-banner" class="admin-mode-banner" role="status" hidden>' +
      "<strong>Admin mode is on.</strong> You can publish to the App Library catalog and edit premade entries in Firestore. Turn this off in Account → Advanced when you are done." +
      "</div>" +
      '<div id="web-beta-banner" class="web-beta-banner" role="status" hidden>' +
      '<div class="web-beta-banner-inner">' +
      "<strong>Web beta.</strong> You are using Focus Shift as a beta tester on the Free plan — browse the App Library and listen to premade audio. Paid subscriptions will open at launch. " +
      '<a class="web-beta-banner-link" href="/support/">Contact support</a> if you need help.' +
      '<button type="button" class="web-beta-banner-dismiss" id="web-beta-banner-dismiss" aria-label="Dismiss beta banner">Dismiss</button>' +
      "</div>" +
      "</div>" +
      '<nav class="site-top app-site-top-in-shell" aria-label="Focus Shift site">' +
      '  <a class="site-top-skip" href="#admin-main-tabs">Skip to content</a>' +
      '  <div class="site-top-inner app-site-top-inner-split">' +
      '    <div class="app-admin-header-leading">' +
      '      <button type="button" class="app-header-account-btn" id="btn-account-menu" aria-label="Account &amp; Settings" aria-haspopup="dialog" aria-expanded="false">' +
      accountGearIconSvg() +
      "</button>" +
      "    </div>" +
      '    <a class="site-top-home app-site-top-brand-center" href="/" aria-label="Focus Shift — marketing site home">' +
      '      <img class="site-top-app-brand site-top-app-brand-shell" src="../images/focus-shift-app-brand.png?v=7" alt="Focus Shift" width="1174" height="417" decoding="async" />' +
      "    </a>" +
      '    <div class="app-admin-header-actions">' +
      '      <div id="app-playlist-timer-wrap" class="app-playlist-timer-wrap" hidden title="Playlist sleep timer">' +
      '        <span class="app-playlist-timer-icon" aria-hidden="true">⏱</span>' +
      '        <span id="app-playlist-timer-label" class="app-playlist-timer-label"></span>' +
      '        <button type="button" class="app-playlist-timer-clear" id="btn-app-playlist-timer-clear" aria-label="Clear playlist timer">×</button>' +
      "      </div>" +
      '      <div id="app-generation-badge-wrap" class="app-generation-badge-wrap" hidden title="Background audio work">' +
      '        <span class="app-generation-badge-spinner" aria-hidden="true"></span>' +
      '        <span id="app-generation-badge-label" class="app-generation-badge-label">Generating</span>' +
      '        <span id="app-generation-badge-elapsed" class="app-generation-badge-elapsed">0:00</span>' +
      '        <span id="app-generation-badge-queue" class="app-generation-badge-queue" hidden></span>' +
      "      </div>" +
      '      <button type="button" class="app-header-help-btn" id="btn-screen-help" aria-label="Show help for this screen">' +
      screenHelpIconSvg() +
      "</button>" +
      "    </div>" +
      "  </div>" +
      "</nav>" +
      '<header class="app-admin-header app-admin-header-welcome-only">' +
      '  <div class="app-admin-header-main">' +
      '    <p class="app-welcome-line">' +
      (welcomeName ? "Welcome, <strong>" + escapeHtml(welcomeName) + "</strong>" : "Welcome") +
      "</p>" +
      '    <p class="app-welcome-tagline">Where Focus Becomes Power!</p>' +
      "  </div>" +
      "</header>" +
      '<div class="app-admin-tab-box">' +
      '  <nav id="admin-main-tabs" class="app-tabs app-admin-tab-box-nav" aria-label="Admin sections">' +
      '    <div class="app-admin-tab-lead">' +
      '      <button type="button" class="playlist-back-arrow-btn" id="btn-playlist-back" hidden aria-label="Back to playlists">←</button>' +
      '      <button type="button" class="app-tab-btn" data-admin-tab="home">Home</button>' +
      "    </div>" +
      '    <button type="button" class="app-tab-btn" data-admin-tab="library">Library <span class="app-tab-count" id="count-library">0</span></button>' +
      '    <button type="button" class="app-tab-btn" data-admin-tab="playlists">Playlists <span class="app-tab-count" id="count-playlists">0</span></button>' +
      '    <button type="button" class="app-tab-btn" data-admin-tab="voices">Voices</button>' +
      '    <button type="button" class="app-tab-btn" data-admin-tab="audio">Sounds</button>' +
      "  </nav>" +
      "</div>" +
      "</div>" +
      '<section id="section-home" class="app-section" aria-label="Home">' +
      '<section class="app-card" aria-label="Focus Shift home">' +
      '  <div id="home-section-header" class="home-section-header">' +
      '    <h2 id="home-section-title" class="home-section-title">Home</h2>' +
      "  </div>" +
      '  <div id="home-flow"></div>' +
      '  <div id="generation-message" class="app-inline-msg" role="status" aria-live="polite"></div>' +
      "</section>" +
      "</section>" +
      '<section id="section-library" class="app-section">' +
      '  <div class="library-toolbar-sticky">' +
      '    <div class="library-toolbar-row">' +
      '      <div class="app-tabs voice-segmented-tabs" id="library-segmented-tabs" style="margin-top:0.1rem;">' +
      '        <button type="button" class="app-tab-btn" id="library-tab-my" data-library-tab="my-library">My Library</button>' +
      '        <button type="button" class="app-tab-btn" id="library-tab-app" data-library-tab="app-library">App Library <span class="app-tab-count" id="count-premade">0</span></button>' +
      "      </div>" +
      '      <div class="library-toolbar-actions" id="library-my-only-toolbar">' +
      '        <div class="library-dual-btn" role="group" aria-label="Create or import script">' +
      '          <button type="button" class="library-dual-btn-main" id="btn-create-script" title="New script">+ New</button>' +
      '          <button type="button" class="library-dual-btn-menu" id="btn-library-create-menu" aria-expanded="false" aria-haspopup="true" title="More options">▾</button>' +
      "        </div>" +
      '        <div id="library-create-dropdown" class="library-create-dropdown" hidden>' +
      '          <button type="button" class="library-dropdown-item" id="library-dropdown-create">Create Script</button>' +
      '          <button type="button" class="library-dropdown-item" id="library-dropdown-import">Import Audio</button>' +
      "        </div>" +
      '        <button type="button" class="library-chevron-btn" id="library-expand-all-toggle" aria-label="Expand or collapse audio controls on all cards">▼</button>' +
      "      </div>" +
      '      <div class="library-toolbar-actions" id="library-app-only-toolbar" style="display:none">' +
      '        <button type="button" class="library-chevron-btn" id="premade-expand-all-audio" aria-label="Expand or collapse audio controls on all premade cards">▼</button>' +
      "      </div>" +
      '      <div class="library-toolbar-actions library-search-toolbar">' +
      '        <button type="button" class="library-chevron-btn section-search-toggle" id="section-search-toggle-library" aria-label="Show search" title="Search">' +
      sectionSearchMagnifierSvg() +
      "        </button>" +
      "      </div>" +
      "    </div>" +
      '    <div id="premade-category-nav" class="premade-category-nav" hidden>' +
      '      <button type="button" class="app-btn app-btn-ghost premade-category-back-btn" id="premade-category-back-toolbar" data-premade-category-back="1">← Categories</button>' +
      '      <span id="premade-category-nav-title" class="premade-category-toolbar-title"></span>' +
      "    </div>" +
      "  </div>" +
      sectionSearchWrapHtml("library", "Search my library…") +
      '  <input id="script-import-audio-input" type="file" accept="audio/*" style="display:none" />' +
      '  <div id="library-sub-my">' +
      '<div id="scripts-message" class="app-inline-msg" role="status" aria-live="polite"></div>' +
      '<div id="audio-generation-overlay" class="audio-generation-overlay" hidden aria-hidden="true">' +
      '  <div class="audio-generation-overlay-card" role="status">' +
      '    <div class="audio-generation-overlay-header">' +
      '      <span class="audio-generation-overlay-title">Generating audio</span>' +
      '      <button type="button" class="audio-generation-overlay-dismiss" id="audio-generation-overlay-dismiss" aria-label="Hide panel (generation continues)">\u00d7</button>' +
      "    </div>" +
      '    <p class="audio-generation-overlay-detail">Longer scripts can take up to 5 minutes. You can keep using the app while we work.</p>' +
      '    <p id="audio-generation-overlay-script" class="audio-generation-overlay-script"></p>' +
      '    <p id="audio-generation-overlay-elapsed" class="audio-generation-overlay-elapsed">Elapsed: 0:00</p>' +
      "  </div>" +
      "</div>" +
      '<div id="premade-message" class="app-inline-msg" role="status" aria-live="polite"></div>' +
      '<div id="script-editor"></div>' +
      '<section aria-label="My Library scripts">' +
      '  <div class="app-section-title-row"><h2>My Library Scripts</h2></div>' +
      '  <div id="scripts-list"><p class="app-muted">Loading scripts...</p></div>' +
      "</section>" +
      "  </div>" +
      '  <div id="library-sub-app" hidden>' +
      '<section aria-label="App Library (Premade)" style="margin-top:1rem;">' +
      '  <div class="app-section-title-row premade-app-toolbar" id="premade-app-toolbar">' +
      "    <h2>App Library</h2>" +
      '    <div class="premade-app-toolbar-actions">' +
      '      <button type="button" class="app-btn" id="btn-open-publish-premade">Publish from My Library</button>' +
      "    </div>" +
      "  </div>" +
      '  <div id="premade-list"><p class="app-muted">Loading premade scripts...</p></div>' +
      "</section>" +
      "  </div>" +
      '<div id="script-workshop-backdrop" class="script-workshop-backdrop" hidden aria-hidden="true">' +
      '  <div class="script-workshop-panel app-card" role="dialog" aria-labelledby="script-workshop-heading">' +
      '    <div class="script-workshop-header">' +
      '      <button type="button" class="app-btn app-btn-secondary script-workshop-back" id="script-workshop-close">← Back</button>' +
      '      <h2 id="script-workshop-heading" class="script-workshop-heading">Edit Script</h2>' +
      "    </div>" +
      '    <div id="script-workshop-body" class="script-workshop-body"></div>' +
      '    <div id="script-workshop-footer" class="script-workshop-footer"></div>' +
      "  </div>" +
      "</div>" +
      '<div id="listen-match-sheet" class="app-modal-backdrop" hidden aria-hidden="true">' +
      '  <div class="app-modal listen-match-sheet-panel" role="dialog" aria-modal="true" aria-labelledby="listen-match-sheet-title">' +
      '    <div class="listen-match-sheet-head">' +
      '      <h3 id="listen-match-sheet-title">Suggested mixes</h3>' +
      '      <button type="button" class="app-btn" id="listen-match-sheet-done">Done</button>' +
      "    </div>" +
      '    <div id="listen-match-sheet-body"></div>' +
      "  </div>" +
      "</div>" +
      '<div id="script-save-as-backdrop" class="app-modal-backdrop" hidden aria-hidden="true">' +
      '  <div class="app-modal" role="dialog" aria-modal="true" aria-labelledby="script-save-as-title">' +
      "    <h3 id=\"script-save-as-title\">Save as…</h3>" +
      '    <label for="script-save-as-title-input">Script title</label>' +
      '    <input id="script-save-as-title-input" type="text" maxlength="120" class="script-workshop-title-input" style="margin-bottom:0.75rem;" />' +
      '    <div class="app-modal-actions">' +
      '      <button type="button" class="app-btn" id="script-save-as-cancel">Cancel</button>' +
      '      <button type="button" class="app-btn app-btn-primary" id="script-save-as-confirm">Save</button>' +
      "    </div>" +
      "  </div>" +
      "</div>" +
      "</section>" +
      '<section id="section-playlists" class="app-section">' +
      '  <div id="playlists-message" class="app-inline-msg" role="status" aria-live="polite"></div>' +
      '  <section aria-label="Playlists" style="margin-top:0.5rem;">' +
      '  <div id="playlists-list-view">' +
      '    <div class="app-section-title-row playlist-list-title-row">' +
      "      <h2>Playlists</h2>" +
      '      <div class="library-toolbar-actions playlist-list-toolbar-actions">' +
      '        <button type="button" class="library-chevron-btn section-search-toggle" id="section-search-toggle-playlists" aria-label="Show search" title="Search">' +
      sectionSearchMagnifierSvg() +
      "</button>" +
      '      <div class="library-dual-btn playlist-add-dual playlist-list-new-dual" role="group" aria-label="Create playlist">' +
      '        <button type="button" class="library-dual-btn-main" id="btn-create-playlist">+ New Playlist</button>' +
      "      </div>" +
      "      </div>" +
      "    </div>" +
      sectionSearchWrapHtml("playlists", "Search playlists…") +
      '    <div id="playlists-list"><p class="app-muted">Loading playlists...</p></div>' +
      "  </div>" +
      '  <div id="playlists-detail-view" hidden>' +
      '    <div class="playlist-detail-nav">' +
      '      <div class="playlist-detail-head-row">' +
      '        <h2 id="playlist-detail-heading" class="playlist-detail-heading">Playlist</h2>' +
      '        <div id="playlist-detail-head-toolbar" class="playlist-detail-head-toolbar"></div>' +
      '        <div id="playlist-detail-head-actions" class="playlist-detail-head-actions"></div>' +
      "      </div>" +
      "    </div>" +
      '    <div id="playlist-detail" class="playlist-detail-body"></div>' +
      "  </div>" +
      "  </section>" +
      "</section>" +
      '<section id="section-voices" class="app-section">' +
      '<section class="app-card" aria-label="Voice settings">' +
      '  <div class="voices-toolbar-row library-toolbar-row">' +
      '    <div class="app-tabs voice-segmented-tabs" id="voices-segmented-tabs">' +
      '      <button type="button" class="app-tab-btn" id="voices-tab-my" data-voices-tab="my-voices">My Voices</button>' +
      '      <button type="button" class="app-tab-btn" id="voices-tab-app" data-voices-tab="app-voices">App Voices</button>' +
      "    </div>" +
      '    <div class="library-toolbar-actions voices-toolbar-actions">' +
      '      <button type="button" class="app-btn app-btn-secondary voices-toolbar-btn" id="btn-voice-clone">Upload Voice Audio</button>' +
      '      <button type="button" class="app-btn app-btn-primary voices-toolbar-btn" id="btn-voice-record">Clone Voice</button>' +
      "    </div>" +
      '    <div class="library-toolbar-actions library-search-toolbar">' +
      '      <button type="button" class="library-chevron-btn section-search-toggle" id="section-search-toggle-voices" aria-label="Show search" title="Search">' +
      sectionSearchMagnifierSvg() +
      "</button>" +
      "    </div>" +
      "  </div>" +
      sectionSearchWrapHtml("voices", "Search voices…") +
      '  <div id="voice-gender-filter-wrap" hidden style="margin:0.35rem 0 0.55rem;"></div>' +
      '  <div id="voices-list"></div>' +
      '  <div id="voices-message" class="app-inline-msg" role="status" aria-live="polite"></div>' +
      '  <input id="voice-upload-input" type="file" accept="audio/*" style="display:none;" />' +
      "</section>" +
      "</section>" +
      '<section id="section-audio" class="app-section">' +
      '<section class="app-card" aria-label="Background audio">' +
      '  <div class="library-toolbar-row audio-toolbar-row">' +
      '    <div class="app-tabs voice-segmented-tabs" id="audio-segmented-tabs">' +
      '      <button type="button" class="app-tab-btn" id="audio-tab-my" data-audio-page-tab="my-audio">My Audio</button>' +
      '      <button type="button" class="app-tab-btn" id="audio-tab-app" data-audio-page-tab="app-audio">App Audio</button>' +
      "    </div>" +
      '    <div class="library-toolbar-actions" id="audio-my-only-toolbar">' +
      '      <button type="button" class="app-btn app-btn-secondary" id="btn-audio-import">Import audio</button>' +
      "    </div>" +
      '    <div class="library-toolbar-actions library-search-toolbar">' +
      '      <button type="button" class="library-chevron-btn section-search-toggle" id="section-search-toggle-audio" aria-label="Show search" title="Search">' +
      sectionSearchMagnifierSvg() +
      "</button>" +
      "    </div>" +
      "  </div>" +
      sectionSearchWrapHtml("audio", "Search background audio…") +
      '  <input id="audio-import-input" type="file" accept="audio/*" style="display:none" />' +
      '  <div id="audio-sub-my">' +
      '    <div id="audio-my-list"></div>' +
      "  </div>" +
      '  <div id="audio-sub-app" hidden>' +
      '    <div id="audio-app-list"></div>' +
      "  </div>" +
      '  <div id="backgrounds-message" class="app-inline-msg" role="status" aria-live="polite"></div>' +
      "</section>" +
      "</section>" +
      '<div id="screen-help-backdrop" class="app-modal-backdrop" hidden>' +
      '  <div class="app-modal screen-help-modal" role="dialog" aria-modal="true" aria-labelledby="screen-help-title">' +
      '    <div class="screen-help-modal-hero" aria-hidden="true"><span class="screen-help-modal-hero-icon">' +
      screenHelpIconSvg() +
      "</span></div>" +
      '    <div class="screen-help-modal-head">' +
      '      <h3 id="screen-help-title">Help</h3>' +
      '      <button type="button" class="app-btn app-btn-primary" id="screen-help-done">Done</button>' +
      "    </div>" +
      '    <div id="screen-help-sections" class="screen-help-sections"></div>' +
      "  </div>" +
      "</div>" +
      '<div id="account-devices-backdrop" class="app-modal-backdrop account-sheet-backdrop" hidden>' +
      '  <div class="app-modal account-sheet-modal" role="dialog" aria-modal="true" aria-labelledby="account-devices-title">' +
      '    <div class="account-sheet-head">' +
      '      <h3 id="account-devices-title">Manage devices</h3>' +
      '      <button type="button" class="app-btn app-btn-primary" id="account-devices-close">Done</button>' +
      "    </div>" +
      '    <p class="app-muted account-sheet-lede" id="account-devices-lede"></p>' +
      '    <div id="account-devices-modal-body" class="account-sheet-body"></div>' +
      "  </div>" +
      "</div>" +
      '<div id="account-sharing-backdrop" class="app-modal-backdrop account-sheet-backdrop" hidden>' +
      '  <div class="app-modal account-sheet-modal" role="dialog" aria-modal="true" aria-labelledby="account-sharing-title">' +
      '    <div class="account-sheet-head">' +
      '      <h3 id="account-sharing-title">Shared listeners</h3>' +
      '      <button type="button" class="app-btn app-btn-primary" id="account-sharing-close">Done</button>' +
      "    </div>" +
      '    <p class="app-muted account-sheet-lede">Creator or Pro: manage who can listen to your shared audio and deactivate old share links.</p>' +
      '    <div id="account-sharing-modal-body" class="account-sheet-body account-sharing-management-panel"></div>' +
      "  </div>" +
      "</div>" +
      '<div id="account-info-backdrop" class="app-modal-backdrop" hidden>' +
      '  <div class="app-modal account-info-modal" role="dialog" aria-modal="true" aria-labelledby="account-info-title">' +
      '    <h3 id="account-info-title">Info</h3>' +
      '    <p id="account-info-body" class="app-muted account-info-modal__body"></p>' +
      '    <div class="app-modal-actions">' +
      '      <button type="button" class="app-btn app-btn-primary" id="account-info-done">Done</button>' +
      "    </div>" +
      "  </div>" +
      "</div>" +
      '<div id="account-modal-backdrop" class="app-modal-backdrop" hidden>' +
      '  <div class="app-modal app-modal-account" role="dialog" aria-modal="true" aria-labelledby="account-modal-title">' +
      '    <div class="account-modal-chrome">' +
      '      <div class="account-modal-head">' +
      '        <h3 id="account-modal-title">Account & Settings</h3>' +
      '        <button type="button" class="app-btn app-btn-ghost account-modal-close-x" id="account-modal-close" aria-label="Close">×</button>' +
      "      </div>" +
      "    </div>" +
      '    <div class="account-modal-body">' +
      '      <nav class="app-tabs account-modal-tabs" aria-label="Account sections">' +
      '        <button type="button" class="app-tab-btn is-active" data-account-tab="settings">Account</button>' +
      '        <button type="button" class="app-tab-btn" data-account-tab="preferences">Preferences</button>' +
      '        <button type="button" class="app-tab-btn" data-account-tab="privacy">Privacy & Support</button>' +
      "      </nav>" +
      '    <div id="account-tab-settings" class="account-tab-panel account-ios-stack">' +
      '      <section class="account-ios-group" aria-labelledby="account-card-heading-identity">' +
      accountIosGroupHeader("Account", null, null) +
      '        <div class="account-ios-list account-ios-list--identity">' +
      '          <div class="account-identity-row">' +
      '            <div class="account-identity-avatar" aria-hidden="true">' +
      '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="8" r="4"/><path d="M5 20c0-3.3 3.1-6 7-6s7 2.7 7 6"/></svg>' +
      "            </div>" +
      '            <div class="account-identity-meta">' +
      '              <form id="account-form" class="account-identity-form">' +
      '                <label class="account-ios-field-label" for="account-display-name">Display name</label>' +
      '                <input id="account-display-name" class="account-ios-field-input" type="text" maxlength="80" value="' +
      escapeHtml(displayName || "") +
      '">' +
      '                <button type="submit" class="app-btn app-btn-primary account-ios-save-name">Save display name</button>' +
      "              </form>" +
      '              <p class="account-identity-email">' +
      escapeHtml(email || "") +
      "</p>" +
      '              <p class="account-identity-meta-line">Last login: <span id="account-last-login">' +
      escapeHtml(formatDateString(currentUser && currentUser.metadata && currentUser.metadata.lastSignInTime)) +
      "</span></p>" +
      "            </div>" +
      "          </div>" +
      "        </div>" +
      "      </section>" +
      '      <div class="account-manage-account-block">' +
      '      <section class="account-ios-group account-ios-group--manage-label" aria-labelledby="account-manage-account-heading">' +
      accountIosGroupHeader("Manage Account", null, null) +
      "      </section>" +
      '      <section class="account-ios-group account-subscription-section" id="account-subscription-group">' +
      accountIosGroupHeader("Subscription & Billing", "account-subscription-info", "About subscriptions and billing") +
      '        <div class="account-ios-list account-ios-list--subscription">' +
      '          <p class="account-subscription-plan-line tier-free" id="account-subscription-headline">Your plan: Free</p>' +
      '          <p class="app-muted account-subscription-desc" id="account-subscription-description">Limited features on the Free tier.</p>' +
      '          <div id="account-subscription-billing-rows" class="account-ios-billing-rows" hidden></div>' +
      "        </div>" +
      '        <div class="account-ios-actions account-ios-actions--subscription">' +
      '          <button type="button" class="app-btn app-btn-primary account-view-plans-btn account-view-plans-btn--hero" id="account-btn-view-plans" aria-expanded="false" aria-controls="account-plans-panel">View plans &amp; upgrade</button>' +
      '          <div class="account-ios-manage-row" id="account-ios-manage-row">' +
      '            <div class="account-ios-manage-cell" id="account-manage-billing-row" hidden>' +
      '              <button type="button" class="app-btn app-btn-secondary account-manage-billing-btn account-ios-manage-cell__btn" id="account-btn-manage-billing">Manage billing</button>' +
      accountInfoButtonHtml("account-manage-billing-info", "Manage billing help") +
      "            </div>" +
      '            <div class="account-ios-manage-cell" id="account-manage-subscriptions-row" hidden>' +
      '              <button type="button" class="app-btn app-btn-secondary account-ios-manage-cell__btn" disabled>Manage subscriptions (iOS)</button>' +
      accountInfoButtonHtml("account-manage-subscriptions-info", "Manage subscriptions help") +
      "            </div>" +
      "          </div>" +
      "        </div>" +
        '        <div id="account-plans-panel" class="account-plans-panel" hidden>' +
      '          <div id="account-plans-beta-wrap" hidden>' +
      '            <p class="app-muted account-plans-panel-note">Focus Shift on the web is in <strong>beta</strong>. You are on the Free plan as a beta tester — explore the App Library and listen to premade audio. Web subscriptions are not available yet; paid plans will open at launch (App Store and web).</p>' +
      '            <p class="app-muted account-plans-panel-note">Need full access for testing? Reach us via <a href="/support/">Support</a>.</p>' +
      "          </div>" +
      '          <div id="account-plans-stripe-wrap">' +
      '            <p class="app-muted account-plans-panel-note">Choose a billing period. You will be redirected to Stripe Checkout.</p>' +
      '            <div id="account-promo-box" class="account-plans-panel-note" style="margin:0.75rem 0;padding:0.75rem;border:1px solid rgba(255,255,255,0.12);border-radius:12px;">' +
      '              <p style="margin:0 0 0.45rem;font-weight:600;">Have a creator code?</p>' +
      '              <p id="account-promo-applied" hidden style="margin:0;"></p>' +
      '              <div id="account-promo-form" style="display:flex;gap:0.5rem;flex-wrap:wrap;align-items:center;">' +
      '                <input id="account-promo-input" type="text" maxlength="20" autocomplete="off" placeholder="Code" style="flex:1;min-width:8rem;padding:0.45rem 0.6rem;border-radius:8px;border:1px solid rgba(255,255,255,0.2);background:transparent;color:inherit;" />' +
      '                <button type="button" class="app-btn app-btn-secondary" id="account-promo-apply">Apply</button>' +
      "              </div>" +
      "            </div>" +
      '            <div class="account-plans-grid">' +
      '              <button type="button" class="app-btn app-btn-primary account-plan-option" data-stripe-plan="starter-month">' +
      '                <span class="account-plan-option__tier">Starter</span>' +
      '                <span class="account-plan-option__price" data-stripe-plan-price="starter-month">—</span>' +
      '                <span class="account-plan-option__period">Monthly billing</span>' +
      "              </button>" +
      '              <button type="button" class="app-btn app-btn-primary account-plan-option" data-stripe-plan="starter-year">' +
      '                <span class="account-plan-option__tier">Starter</span>' +
      '                <span class="account-plan-option__price" data-stripe-plan-price="starter-year">—</span>' +
      '                <span class="account-plan-option__period">Yearly billing</span>' +
      "              </button>" +
      '              <button type="button" class="app-btn app-btn-primary account-plan-option" data-stripe-plan="creator-month">' +
      '                <span class="account-plan-option__tier">Creator</span>' +
      '                <span class="account-plan-option__price" data-stripe-plan-price="creator-month">—</span>' +
      '                <span class="account-plan-option__period">Monthly billing</span>' +
      "              </button>" +
      '              <button type="button" class="app-btn app-btn-primary account-plan-option" data-stripe-plan="creator-year">' +
      '                <span class="account-plan-option__tier">Creator</span>' +
      '                <span class="account-plan-option__price" data-stripe-plan-price="creator-year">—</span>' +
      '                <span class="account-plan-option__period">Yearly billing</span>' +
      "              </button>" +
      '              <button type="button" class="app-btn app-btn-primary account-plan-option" data-stripe-plan="pro-month">' +
      '                <span class="account-plan-option__tier">Pro</span>' +
      '                <span class="account-plan-option__price" data-stripe-plan-price="pro-month">—</span>' +
      '                <span class="account-plan-option__period">Monthly billing</span>' +
      "              </button>" +
      '              <button type="button" class="app-btn app-btn-primary account-plan-option" data-stripe-plan="pro-year">' +
      '                <span class="account-plan-option__tier">Pro</span>' +
      '                <span class="account-plan-option__price" data-stripe-plan-price="pro-year">—</span>' +
      '                <span class="account-plan-option__period">Yearly billing</span>' +
      "              </button>" +
      "            </div>" +
      '            <p class="app-muted account-plans-panel-note" style="margin-top:0.75rem;">' +
      "              <strong>Corporate</strong> — schools, clubs, and organizations. " +
      '              <a href="mailto:support@focusshift.app?subject=Focus%20Shift%20Corporate%20Plan">Contact us for pricing</a>.' +
      "            </p>" +
      "          </div>" +
      '          <div id="account-plans-appstore-wrap" hidden>' +
      '            <p class="app-muted account-plans-panel-note">Your subscription is managed through the <strong>App Store</strong>. Upgrades, downgrades, and cancellations must be done on iPhone or iPad — not through Stripe on the web.</p>' +
      '            <ul class="account-plans-readonly">' +
      "              <li><strong>Starter</strong> — Cloud sync, AI usage, and voice cloning (up to 2 voices).</li>" +
      "              <li><strong>Creator</strong> — Higher limits, up to 5 cloned voices, and share with 15 listeners.</li>" +
      "              <li><strong>Pro</strong> — Double creation room, up to 8 clones, share with 100 listeners.</li>" +
      "            </ul>" +
      '            <p class="app-muted account-plans-panel-note" style="margin-top:0.55rem;">Open <strong>Focus Shift</strong> on your iPhone or iPad → <strong>Account</strong> → <strong>Manage Account</strong> → <strong>Subscription &amp; Billing</strong>.</p>' +
      "          </div>" +
      "        </div>" +
      "      </section>" +
      '      <section class="account-ios-group" id="account-ai-usage-group" hidden>' +
      accountIosGroupHeader("AI Usage", null, null) +
      '        <div id="account-ai-usage-panel" class="account-ios-list account-ios-list--usage"></div>' +
      '        <div id="account-ai-usage-addon-host" class="account-ios-addon-host"></div>' +
      "      </section>" +
      '      <section class="account-ios-group" id="account-devices-group">' +
      accountIosGroupHeader("Devices & Sharing", "account-devices-section-info", "Devices and sharing help") +
      '        <div class="account-ios-list">' +
      '          <button type="button" class="account-ios-row account-ios-row--nav" id="account-manage-devices">' +
      '            <span class="account-ios-row__label">Manage devices</span>' +
      '            <span class="account-ios-row__value" id="account-device-count-label">—</span>' +
      "          </button>" +
      '          <button type="button" class="account-ios-row account-ios-row--nav" id="account-scroll-sharing" hidden>' +
      '            <span class="account-ios-row__label">Shared listeners</span>' +
      '            <span class="account-ios-row__value" id="account-shared-listeners-value">—</span>' +
      '            <span class="account-ios-row__chev" aria-hidden="true">›</span>' +
      "          </button>" +
      "        </div>" +
      "      </section>" +
      '      <section class="account-ios-group" id="account-library-group">' +
      accountIosGroupHeader("Library & Storage", null, null) +
      '        <div id="account-library-panel" class="account-ios-list account-ios-list--stats"></div>' +
      '        <div class="account-ios-actions account-ios-actions--stack">' +
      '          <button type="button" class="app-btn app-btn-primary" id="account-sync-cloud" hidden>Sync to Cloud</button>' +
      '          <button type="button" class="app-btn app-btn-secondary" id="account-refresh-library-stats">Refresh Library Stats</button>' +
      "        </div>" +
      "      </section>" +
      '      <section class="account-ios-group" id="account-security-group">' +
      accountIosGroupHeader("Security", null, null) +
      '        <p class="app-muted account-ios-group__lede">Web sign-in uses email/password or Google. Sign in with Apple on the iOS app. Biometric unlock is iOS-only today.</p>' +
      '        <p id="account-apple-link-status" class="app-muted account-ios-group__lede">Apple Sign In on the web is unavailable while iOS and web share one Firebase Apple Services ID (bundle ID). Use the iOS app for Apple login.</p>' +
      '        <div class="account-ios-actions account-ios-actions--stack">' +
      '          <button type="button" class="app-btn app-btn-secondary" id="account-privacy-password-reset">Send password reset email</button>' +
      '          <button type="button" class="app-btn app-btn-secondary" id="account-privacy-refresh-session">Refresh session</button>' +
      "        </div>" +
      "      </section>" +
      '      <section id="account-admin-tools-section" class="account-ios-group">' +
      accountIosGroupHeader("Advanced", null, null) +
      '        <p class="app-muted account-ios-group__lede">Optional tools for approved admin accounts. Turn on Admin mode to publish premades and cloud backgrounds.</p>' +
      '        <div class="account-ios-list">' +
      '          <label class="account-ios-row account-ios-row--toggle account-pref-row"><input type="checkbox" id="pref-admin-mode" /> Admin mode (catalog publish &amp; edit)</label>' +
      '          <button type="button" class="account-ios-row account-ios-row--nav" id="account-open-premade-manager" hidden>' +
      '            <span class="account-ios-row__label">Premade Content Manager</span>' +
      '            <span class="account-ios-row__chev" aria-hidden="true">›</span>' +
      "          </button>" +
      '          <button type="button" class="account-ios-row account-ios-row--nav" id="account-open-focus-training">' +
      '            <span class="account-ios-row__label">Focus Training</span>' +
      '            <span class="account-ios-row__chev" aria-hidden="true">›</span>' +
      "          </button>" +
      "        </div>" +
      "      </section>" +
      "      </div>" +
      '      <section class="account-ios-group" id="account-delete-group">' +
      accountIosGroupHeader("Delete Account", null, null) +
      '        <p class="app-muted account-ios-group__lede">Permanently removes your Focus Shift sign-in and deletes your cloud data. Export a copy first under Privacy &amp; Support if needed.</p>' +
      '        <div class="account-ios-list">' +
      '          <button type="button" class="account-ios-row account-ios-row--danger" id="account-delete-account">Delete Account</button>' +
      "        </div>" +
      '        <p class="app-muted account-ios-group__lede account-ios-group__lede--footer">Stripe subscriptions cancel automatically. Cancel an App Store subscription on iPhone or iPad before deleting.</p>' +
      "      </section>" +
      '      <section class="account-ios-group account-ios-group--signout">' +
      '        <div class="account-ios-list">' +
      '          <button type="button" class="account-ios-row account-ios-row--danger" id="account-signout">Sign Out</button>' +
      "        </div>" +
      "      </section>" +
      '      <div id="account-message" class="app-inline-msg" role="status" aria-live="polite"></div>' +
      "    </div>" +
      '    <div id="account-tab-preferences" class="account-tab-panel account-tab-stack" hidden>' +
      '      <section class="account-section-card">' +
      '        <h4 class="account-section-card__title">Listening defaults</h4>' +
      '        <p class="app-muted account-section-card__text">Used for new scripts and when a script has no voice or background selected. Saved to your account (same idea as iOS). Changing defaults requires Starter or Creator.</p>' +
      '        <div class="account-default-picker-row">' +
      '          <div class="account-default-picker-meta">' +
      '            <div class="account-default-picker-label">Default voice</div>' +
      '            <div id="account-pref-default-voice-display" class="account-default-picker-value">\u2014</div>' +
      "          </div>" +
      '          <button type="button" class="app-btn app-btn-secondary" id="account-pref-pick-default-voice">Choose\u2026</button>' +
      "        </div>" +
      '        <div class="account-default-picker-row">' +
      '          <div class="account-default-picker-meta">' +
      '            <div class="account-default-picker-label">Default background audio</div>' +
      '            <div id="account-pref-default-background-display" class="account-default-picker-value">\u2014</div>' +
      "          </div>" +
      '          <button type="button" class="app-btn app-btn-secondary" id="account-pref-pick-default-background">Choose\u2026</button>' +
      "        </div>" +
      "      </section>" +
      '      <section class="account-section-card">' +
      '        <h4 class="account-section-card__title">App preferences</h4>' +
      '        <p class="app-muted account-section-card__text">These options apply in this browser only.</p>' +
      '        <label class="account-pref-row"><input type="checkbox" id="pref-auto-play-next" /> Auto-Play Next</label>' +
      '        <label class="account-pref-row" for="pref-listen-shortcut-mode">Listen today shortcut</label>' +
      '        <p class="app-muted account-section-card__text" style="margin-top:0.12rem;">Choose a tab, playlist, or library track for your Listen Today shortcut (saved in this browser). Daily reminders are iOS-only; use Manage shortcut below to test it on web.</p>' +
      '        <select id="pref-listen-shortcut-mode" class="app-btn" style="width:100%;text-align:left;margin-top:0.35rem;">' +
      '          <option value="playlists">Open Playlists tab</option>' +
      '          <option value="library">Open Library tab</option>' +
      '          <option value="playlist-target">Play a playlist</option>' +
      '          <option value="script-target">Play a library track</option>' +
      "        </select>" +
      '        <div id="pref-listen-shortcut-playlist-wrap" hidden style="margin-top:0.45rem;">' +
      '          <label class="account-pref-row" for="pref-listen-shortcut-playlist-id">Playlist</label>' +
      '          <select id="pref-listen-shortcut-playlist-id" class="app-btn" style="width:100%;text-align:left;margin-top:0.15rem;"></select>' +
      "        </div>" +
      '        <div id="pref-listen-shortcut-script-wrap" hidden style="margin-top:0.45rem;">' +
      '          <label class="account-pref-row" for="pref-listen-shortcut-script-id">Library track</label>' +
      '          <select id="pref-listen-shortcut-script-id" class="app-btn" style="width:100%;text-align:left;margin-top:0.15rem;"></select>' +
      "        </div>" +
      '        <button type="button" class="app-btn app-btn-secondary" id="account-pref-open-listen-today" style="margin-top:0.55rem;width:100%;">Manage Listen Today shortcut\u2026</button>' +
      "      </section>" +
      '      <section class="account-section-card">' +
      '        <h4 class="account-section-card__title">Appearance</h4>' +
      '        <p class="app-muted account-section-card__text">Match this workspace to your device, or choose a fixed light or dark look (saved in this browser).</p>' +
      '        <fieldset class="account-pref-fieldset account-pref-fieldset--in-card">' +
      '          <legend class="account-pref-legend">Theme</legend>' +
      '          <label class="account-pref-row"><input type="radio" name="pref-app-theme" id="pref-theme-system" value="system" /> System</label>' +
      '          <label class="account-pref-row"><input type="radio" name="pref-app-theme" id="pref-theme-dark" value="dark" /> Dark</label>' +
      '          <label class="account-pref-row"><input type="radio" name="pref-app-theme" id="pref-theme-light" value="light" /> Light</label>' +
      "        </fieldset>" +
      "      </section>" +
      '      <section class="account-section-card">' +
      '        <h4 class="account-section-card__title">Workspace</h4>' +
      '        <label class="account-pref-row"><input type="checkbox" id="pref-resume-last-screen" /> Remember my last workspace screen after sign-in</label>' +
      '        <fieldset class="account-pref-fieldset account-pref-fieldset--in-card">' +
      '          <legend class="account-pref-legend">When you open Library, show</legend>' +
      '          <label class="account-pref-row"><input type="radio" name="pref-library-sub" id="pref-library-sub-my" value="my-library" /> My Library</label>' +
      '          <label class="account-pref-row"><input type="radio" name="pref-library-sub" id="pref-library-sub-app" value="app-library" /> App Library</label>' +
      "        </fieldset>" +
      "      </section>" +
      "    </div>" +
      '    <div id="account-tab-privacy" class="account-tab-panel account-tab-stack" hidden>' +
      '      <div id="account-privacy-message" class="app-inline-msg" role="status" aria-live="polite"></div>' +
      '      <section class="account-section-card">' +
      '        <h4 class="account-section-card__title">Privacy &amp; data</h4>' +
      '        <p class="app-muted account-section-card__text">Your scripts, playlists, and generated audio live in your Firebase account. This browser may also store lightweight UI preferences locally.</p>' +
      '        <div class="account-section-card__btn-row">' +
      '          <button type="button" class="app-btn app-btn-secondary" id="account-privacy-export-json">Export my data (JSON)</button>' +
      "        </div>" +
      '        <p class="app-muted account-section-card__text" style="margin-top:0.55rem;">To permanently delete your account, open the <strong>Account</strong> tab → <strong>Delete Account</strong>.</p>' +
      '        <div class="account-section-card__btn-row">' +
      '          <a class="app-btn app-btn-secondary" href="https://focusshift.app/privacy" target="_blank" rel="noopener noreferrer">Privacy Policy</a>' +
      '          <a class="app-btn app-btn-secondary" href="https://focusshift.app/terms" target="_blank" rel="noopener noreferrer">Terms of Service</a>' +
      "        </div>" +
      "      </section>" +
      '      <section class="account-section-card">' +
      '        <h4 class="account-section-card__title">About &amp; support</h4>' +
      '        <p class="app-muted account-section-card__text">Web workspace build. For device-specific help (subscriptions, biometrics, Apple sign-in), use the iOS app.</p>' +
      '        <p class="app-muted account-section-card__text"><strong>Firebase JS:</strong> <span id="account-privacy-firebase-sdk">-</span></p>' +
      '        <div class="account-section-card__btn-row">' +
      '          <a class="app-btn app-btn-secondary" href="/support/">Support</a>' +
      '          <a class="app-btn app-btn-secondary" href="mailto:support@focusshift.app">Contact support</a>' +
      "        </div>" +
      "      </section>" +
      "    </div>" +
      "    </div>" +
      "  </div>" +
      "</div>" +
      '<div id="account-delete-backdrop" class="app-modal-backdrop" hidden>' +
      '  <div class="app-modal" role="dialog" aria-modal="true" aria-labelledby="account-delete-title">' +
      '    <h3 id="account-delete-title">Delete Account</h3>' +
      '    <p id="account-delete-notice" class="app-muted" style="margin:0 0 0.55rem;line-height:1.45;">This removes your sign-in and deletes your cloud library (scripts, playlists, cloned voices, and hosted audio). Export first if you need a copy.</p>' +
      '    <p id="account-delete-appstore-block" class="app-inline-msg is-error" role="alert" hidden style="margin:0 0 0.55rem;">Cancel your App Store subscription before deleting. On iPhone or iPad: Settings → Apple ID → Subscriptions → Focus Shift.</p>' +
      '    <label class="account-pref-row" for="account-delete-phrase">Type <strong>DELETE</strong> to confirm</label>' +
      '    <input id="account-delete-phrase" type="text" autocomplete="off" placeholder="DELETE" style="width:100%;box-sizing:border-box;margin-bottom:0.45rem;padding:0.55rem;border-radius:10px;">' +
      '    <div id="account-delete-error" class="app-inline-msg" style="display:none;margin-bottom:0.35rem;"></div>' +
      '    <div class="app-modal-actions">' +
      '      <button type="button" class="app-btn" id="account-delete-cancel">Cancel</button>' +
      '      <button type="button" class="app-btn app-btn-danger" id="account-delete-confirm" disabled>Delete permanently</button>' +
      "    </div>" +
      "  </div>" +
      "</div>" +
      '<div id="mini-player" class="mini-player mini-player-is-idle" role="region" aria-label="Now playing">' +
      '  <div class="mini-player-inner">' +
      '    <div id="mini-player-title" class="mini-player-title">Nothing playing</div>' +
      '    <div class="mini-player-controls">' +
      '      <button type="button" id="mini-player-toggle" class="mini-player-icon-btn" disabled aria-label="Play">' +
      '<span class="mini-player-toggle-icon">' +
      '<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>' +
      "</span></button>" +
      '      <button type="button" id="mini-player-stop" class="mini-player-icon-btn mini-player-stop-btn" disabled aria-label="Stop">' +
      '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="1"/></svg>' +
      "</button>" +
      "    </div>" +
      '    <div class="mini-player-volume-cluster" role="group" aria-label="Volume">' +
      '      <button type="button" id="mini-player-vol-down" class="mini-player-step-btn" aria-label="Volume down">−</button>' +
      '      <input type="range" id="mini-player-volume" min="0" max="1" step="0.02" value="1" aria-label="Volume" title="Volume (Starter/Creator can go above 100%)" />' +
      '      <button type="button" id="mini-player-vol-up" class="mini-player-step-btn" aria-label="Volume up">+</button>' +
      "    </div>" +
      '    <div id="mini-player-time" class="mini-player-time">—</div>' +
      "  </div>" +
      "</div>" +
      '<div id="listen-today-backdrop" class="app-modal-backdrop" hidden>' +
      '  <div class="app-modal app-modal-listen-today" role="dialog" aria-modal="true" aria-labelledby="listen-today-title">' +
      '    <h3 id="listen-today-title">Listen today</h3>' +
      '    <div id="listen-today-modal-body"></div>' +
      '    <div class="app-modal-actions">' +
      '      <button type="button" class="app-btn" id="listen-today-close">Close</button>' +
      "    </div>" +
      "  </div>" +
      "</div>" +
      '<div id="playlist-picker-backdrop" class="app-modal-backdrop" hidden>' +
      '  <div class="app-modal" role="dialog" aria-modal="true" aria-label="Select playlist">' +
      "    <h3>Select playlist</h3>" +
      '    <p class="app-muted" style="margin:0 0 0.45rem;">Choose a playlist for this script, or create a new one.</p>' +
      '    <div class="app-modal-row">' +
      '      <input id="playlist-new-name" type="text" placeholder="New playlist name" style="flex:1;min-width:0;">' +
      '      <button type="button" class="app-btn" id="playlist-create-btn">Create</button>' +
      "    </div>" +
      '    <div id="playlist-picker-list" class="app-modal-list"></div>' +
      '    <div class="app-modal-actions">' +
      '      <button type="button" class="app-btn" id="playlist-picker-close">Close</button>' +
      "    </div>" +
      "  </div>" +
      "</div>" +
      '<div id="playlist-add-audio-backdrop" class="app-modal-backdrop" hidden>' +
      '  <div class="app-modal" role="dialog" aria-modal="true" aria-label="Add audio to playlist">' +
      "    <h3>Add audio from My Library</h3>" +
      '    <p class="app-muted" style="margin:0 0 0.45rem;">Pick scripts that already have generated audio. New tracks are added to the end of the playlist.</p>' +
      '    <div id="playlist-add-audio-list" class="app-modal-list"></div>' +
      '    <div class="app-modal-actions">' +
      '      <button type="button" class="app-btn" id="playlist-add-audio-close">Close</button>' +
      "    </div>" +
      "  </div>" +
      "</div>" +
      '<div id="playlist-edit-backdrop" class="app-modal-backdrop" hidden>' +
      '  <div class="app-modal" role="dialog" aria-modal="true" aria-labelledby="playlist-edit-title">' +
      '    <h3 id="playlist-edit-title">Edit playlist</h3>' +
      '    <label for="playlist-edit-name-input">Playlist name</label>' +
      '    <input id="playlist-edit-name-input" type="text" maxlength="120" style="width:100%;box-sizing:border-box;margin-bottom:0.55rem;padding:0.55rem;border-radius:10px;">' +
      '    <p class="app-muted" style="margin:0 0 0.4rem;font-size:0.82rem;">Reorder tracks with the arrows. Tap Save to update the name and order in your library (syncs with iOS).</p>' +
      '    <div id="playlist-edit-order-list" class="playlist-edit-order-list"></div>' +
      '    <div id="playlist-edit-message" class="app-inline-msg" role="status" aria-live="polite"></div>' +
      '    <div class="app-modal-actions">' +
      '      <button type="button" class="app-btn" id="playlist-edit-cancel">Cancel</button>' +
      '      <button type="button" class="app-btn app-btn-primary" id="playlist-edit-save">Save</button>' +
      "    </div>" +
      "  </div>" +
      "</div>" +
      '<div id="playlist-timer-backdrop" class="app-modal-backdrop" hidden>' +
      '  <div class="app-modal" role="dialog" aria-modal="true" aria-label="Playlist timer">' +
      "    <h3>Playlist timer</h3>" +
      '    <p class="app-muted" style="margin:0 0 0.45rem;">When time is up, playback stops (same idea as the iOS playlist timer).</p>' +
      '    <label for="playlist-timer-hours">Hours</label>' +
      '    <select id="playlist-timer-hours" style="width:100%;box-sizing:border-box;margin-bottom:0.6rem;padding:0.55rem;border-radius:10px;"></select>' +
      '    <label for="playlist-timer-minutes">Minutes</label>' +
      '    <select id="playlist-timer-minutes" style="width:100%;box-sizing:border-box;margin-bottom:0.6rem;padding:0.55rem;border-radius:10px;"></select>' +
      '    <div id="playlist-timer-modal-msg" class="app-inline-msg" style="margin-top:0.25rem;"></div>' +
      '    <div class="app-modal-actions">' +
      '      <button type="button" class="app-btn" id="playlist-timer-clear">Clear timer</button>' +
      '      <button type="button" class="app-btn" id="playlist-timer-cancel">Cancel</button>' +
      '      <button type="button" class="app-btn app-btn-primary" id="playlist-timer-save">Set timer</button>' +
      "    </div>" +
      "  </div>" +
      "</div>" +
      '<div id="premade-publish-backdrop" class="app-modal-backdrop" hidden>' +
      '  <div class="app-modal" role="dialog" aria-modal="true" aria-label="Publish premade">' +
      "    <h3>Publish to App Library</h3>" +
      '    <p class="app-muted" style="margin:0 0 0.45rem;">Select one of your scripts and publish it to Firestore <code>premadeAudio</code> so it appears in App Library on web and iOS cloud feeds.</p>' +
      '    <label for="publish-script-id">Script</label>' +
      '    <select id="publish-script-id"></select>' +
      '    <label for="publish-title">Title</label>' +
      '    <input id="publish-title" type="text" maxlength="120" placeholder="Premade title">' +
      '    <div id="publish-title-dirty" class="app-inline-msg" style="display:none;margin-top:-0.35rem;margin-bottom:0.4rem;">Title edited from selected script.</div>' +
      '    <label for="publish-category">Category</label>' +
      '    <select id="publish-category"></select>' +
      '    <label for="publish-access-tier">Who can access</label>' +
      '    <select id="publish-access-tier">' +
      '      <option value="paid" selected>Paid (Starter, Creator &amp; Pro)</option>' +
      '      <option value="free">Free (all users)</option>' +
      "    </select>" +
      '    <label for="publish-description">Description (optional)</label>' +
      '    <input id="publish-description" type="text" maxlength="180" placeholder="Short description">' +
      '    <label for="publish-script-text">Script text (optional, defaults from selected script)</label>' +
      '    <textarea id="publish-script-text" rows="5" placeholder="If left empty, selected script text is used"></textarea>' +
      '    <div id="publish-text-dirty" class="app-inline-msg" style="display:none;margin-top:-0.35rem;">Script text edited from selected script.</div>' +
      '    <div id="publish-premade-message" class="app-inline-msg" role="status" aria-live="polite"></div>' +
      '    <div class="app-modal-actions">' +
      '      <button type="button" class="app-btn" id="premade-publish-cancel">Cancel</button>' +
      '      <button type="button" class="app-btn" id="premade-publish-submit">Publish</button>' +
      "    </div>" +
      "  </div>" +
      "</div>" +
      '<div id="background-publish-backdrop" class="app-modal-backdrop" hidden>' +
      '  <div class="app-modal" role="dialog" aria-modal="true" aria-label="Publish background">' +
      "    <h3>Publish Background to Cloud</h3>" +
      '    <p class="app-muted" style="margin:0 0 0.55rem;">Uploads to Firebase Storage <code>backgroundCatalog/</code> and Firestore <code>backgroundCatalog</code>. Tracks stream during preview and generation.</p>' +
      '    <label for="bg-publish-name">Display name</label>' +
      '    <input id="bg-publish-name" type="text" maxlength="120" placeholder="Background name">' +
      '    <label for="bg-publish-category">Category</label>' +
      '    <select id="bg-publish-category"></select>' +
      '    <label for="bg-publish-access-tier">Who can access</label>' +
      '    <select id="bg-publish-access-tier">' +
      '      <option value="paid" selected>Paid (Starter, Creator &amp; Pro)</option>' +
      '      <option value="free">Free (all users)</option>' +
      "    </select>" +
      '    <label for="bg-publish-source">Audio source</label>' +
      '    <select id="bg-publish-source">' +
      '      <option value="computer" selected>From this computer</option>' +
      '      <option value="my-audio">From My Audio</option>' +
      "    </select>" +
      '    <div id="bg-publish-file-wrap">' +
      '      <label for="bg-publish-file">Audio file (MP3, M4A, WAV)</label>' +
      '      <input id="bg-publish-file" type="file" accept="audio/*,.mp3,.m4a,.wav">' +
      "    </div>" +
      '    <div id="bg-publish-library-wrap" hidden>' +
      '      <label for="bg-publish-library">My Audio</label>' +
      '      <select id="bg-publish-library"></select>' +
      '      <p class="app-muted" style="margin:0.35rem 0 0;font-size:0.82rem;">Uses a track you already uploaded. It is copied into the shared library.</p>' +
      "    </div>" +
      '    <div id="bg-publish-message" class="app-inline-msg" role="status" aria-live="polite"></div>' +
      '    <div class="app-modal-actions">' +
      '      <button type="button" class="app-btn" id="bg-publish-cancel">Cancel</button>' +
      '      <button type="button" class="app-btn app-btn-primary" id="bg-publish-submit">Publish to Cloud</button>' +
      "    </div>" +
      "  </div>" +
      "</div>" +
      '<div id="premade-content-manager-backdrop" class="app-modal-backdrop" hidden>' +
      '  <div class="app-modal app-modal--wide" role="dialog" aria-modal="true" aria-labelledby="pcm-title">' +
      '    <div style="display:flex;align-items:center;justify-content:space-between;gap:0.5rem;flex-wrap:wrap;margin-bottom:0.35rem;">' +
      '      <h3 id="pcm-title" style="margin:0;">Premade Content Manager</h3>' +
      '      <button type="button" class="app-btn" id="pcm-close">Close</button>' +
      "    </div>" +
      '    <p class="app-muted" style="margin:0 0 0.65rem;font-size:0.88rem;">Publish scripts to the App Library, manage cloud premades, and upload background tracks — same tools as iOS Admin.</p>' +
      '    <div class="gen-pill-row" role="tablist" aria-label="Premade content manager" style="margin-bottom:0.75rem;">' +
      '      <span class="gen-pill-item"><button type="button" class="gen-pill-label pcm-tab-btn" data-pcm-tab="working" role="tab">Working</button></span>' +
      '      <span class="gen-pill-item"><button type="button" class="gen-pill-label pcm-tab-btn" data-pcm-tab="premade" role="tab">Premade</button></span>' +
      '      <span class="gen-pill-item"><button type="button" class="gen-pill-label pcm-tab-btn" data-pcm-tab="backgrounds" role="tab">Backgrounds</button></span>' +
      '      <span class="gen-pill-item"><button type="button" class="gen-pill-label pcm-tab-btn" data-pcm-tab="categories" role="tab">Categories</button></span>' +
      "    </div>" +
      '    <div id="pcm-body"></div>' +
      "  </div>" +
      "</div>" +
      '<div id="premade-edit-backdrop" class="app-modal-backdrop" hidden>' +
      '  <div class="app-modal" role="dialog" aria-modal="true" aria-label="Edit premade">' +
      "    <h3>Edit premade</h3>" +
      '    <div class="app-empty-hint" style="margin-bottom:0.7rem;padding:0.7rem;">' +
      '      <div><strong>Created:</strong> <span id="premade-edit-created-at">-</span></div>' +
      '      <div><strong>Source Script ID:</strong> <code id="premade-edit-source-script-id">-</code></div>' +
      '      <div><strong>Publisher:</strong> <span id="premade-edit-publisher">-</span></div>' +
      "    </div>" +
      '    <label for="premade-edit-title">Title</label>' +
      '    <input id="premade-edit-title" type="text" maxlength="120">' +
      '    <label for="premade-edit-category">Category</label>' +
      '    <select id="premade-edit-category"></select>' +
      '    <label for="premade-edit-access-tier">Who can access</label>' +
      '    <select id="premade-edit-access-tier">' +
      '      <option value="paid">Paid (Starter, Creator &amp; Pro)</option>' +
      '      <option value="free">Free (all users)</option>' +
      "    </select>" +
      '    <label for="premade-edit-description">Description</label>' +
      '    <input id="premade-edit-description" type="text" maxlength="180">' +
      '    <label for="premade-edit-text">Script text</label>' +
      '    <textarea id="premade-edit-text" rows="6"></textarea>' +
      '    <div id="premade-edit-message" class="app-inline-msg" role="status" aria-live="polite"></div>' +
      '    <div class="app-modal-actions">' +
      '      <button type="button" class="app-btn app-btn-danger" id="premade-edit-delete">Hide from catalog</button>' +
      '      <button type="button" class="app-btn" id="premade-edit-cancel">Cancel</button>' +
      '      <button type="button" class="app-btn" id="premade-edit-save">Save changes</button>' +
      "    </div>" +
      "  </div>" +
      "</div>" +
      '<div id="background-edit-backdrop" class="app-modal-backdrop" hidden>' +
      '  <div class="app-modal" role="dialog" aria-modal="true" aria-label="Edit background">' +
      "    <h3>Edit background</h3>" +
      '    <label for="background-edit-name">Name</label>' +
      '    <input id="background-edit-name" type="text" maxlength="120">' +
      '    <label for="background-edit-category">Category</label>' +
      '    <select id="background-edit-category"></select>' +
      '    <label for="background-edit-access-tier">Who can access</label>' +
      '    <select id="background-edit-access-tier">' +
      '      <option value="paid">Paid (Starter, Creator &amp; Pro)</option>' +
      '      <option value="free">Free (all users)</option>' +
      "    </select>" +
      '    <div id="background-edit-message" class="app-inline-msg" role="status" aria-live="polite"></div>' +
      '    <div class="app-modal-actions">' +
      '      <button type="button" class="app-btn app-btn-danger" id="background-edit-hide">Hide from catalog</button>' +
      '      <button type="button" class="app-btn" id="background-edit-cancel">Cancel</button>' +
      '      <button type="button" class="app-btn" id="background-edit-save">Save changes</button>' +
      "    </div>" +
      "  </div>" +
      "</div>" +
      '<div id="media-picker-backdrop" class="app-modal-backdrop" hidden>' +
      '  <div class="app-modal media-picker-modal" id="media-picker-modal" role="dialog" aria-modal="true" aria-label="Media picker">' +
      '    <h3 id="media-picker-title">Select option</h3>' +
      '    <p id="media-picker-subtitle" class="app-muted" style="margin:0 0 0.45rem;"></p>' +
      '    <div class="media-picker-toolbar">' +
      '      <div id="media-picker-search-wrap" class="media-picker-search-wrap" hidden>' +
      '        <input id="media-picker-search" type="search" placeholder="Search...">' +
      "      </div>" +
      '      <div class="media-picker-toolbar-actions">' +
      '        <button type="button" class="library-chevron-btn section-search-toggle" id="media-picker-search-toggle" aria-label="Search" title="Search">' +
      sectionSearchMagnifierSvg() +
      "</button>" +
      '        <button type="button" class="library-chevron-btn media-picker-expand-all" id="media-picker-category-expand-all" hidden aria-label="Expand all background categories" title="Expand all categories">▼</button>' +
      "      </div>" +
      "    </div>" +
      '    <div id="media-picker-list" class="app-modal-list"></div>' +
      '    <div id="media-picker-message" class="app-inline-msg" role="status" aria-live="polite"></div>' +
      '    <div class="app-modal-actions">' +
      '      <button type="button" class="app-btn" id="media-picker-cancel">Cancel</button>' +
      "    </div>" +
      "  </div>" +
      "</div>" +
      '<div id="voice-settings-backdrop" class="app-modal-backdrop" hidden>' +
      '  <div class="app-modal" role="dialog" aria-modal="true" aria-label="Voice settings editor">' +
      "    <h3>Voice settings</h3>" +
      '    <p id="voice-settings-subtitle" class="app-muted" style="margin:0 0 0.55rem;">Tune cloned voice behavior to match iOS controls.</p>' +
      '    <label for="voice-setting-speed">Speed <span id="voice-setting-speed-value" class="app-muted">1.10</span></label>' +
      '    <input id="voice-setting-speed" type="range" min="0.7" max="1.2" step="0.05" value="1.1">' +
      '    <p class="app-muted" style="margin:-0.35rem 0 0.55rem;font-size:0.82rem;">Read slowly when cloning? Use ~1.05–1.15 so scripts sound a bit faster.</p>' +
      '    <label for="voice-setting-stability">Stability <span id="voice-setting-stability-value" class="app-muted">0.50</span></label>' +
      '    <input id="voice-setting-stability" type="range" min="0" max="1" step="0.01" value="0.5">' +
      '    <label for="voice-setting-similarity">Similarity boost <span id="voice-setting-similarity-value" class="app-muted">0.80</span></label>' +
      '    <input id="voice-setting-similarity" type="range" min="0" max="1" step="0.01" value="0.8">' +
      '    <label for="voice-setting-style">Style <span id="voice-setting-style-value" class="app-muted">0.30</span></label>' +
      '    <input id="voice-setting-style" type="range" min="0" max="1" step="0.01" value="0.3">' +
      '    <label for="voice-setting-speaker-boost" style="display:flex;align-items:center;gap:0.45rem;cursor:pointer;">' +
      '      <input id="voice-setting-speaker-boost" type="checkbox" checked style="width:auto;margin:0;">' +
      "      Use speaker boost" +
      "    </label>" +
      '    <div id="voice-settings-message" class="app-inline-msg" role="status" aria-live="polite"></div>' +
      '    <div class="app-modal-actions">' +
      '      <button type="button" class="app-btn" id="voice-settings-cancel">Cancel</button>' +
      '      <button type="button" class="app-btn" id="voice-settings-save">Save settings</button>' +
      "    </div>" +
      "  </div>" +
      "</div>" +
      '<div id="voice-consent-backdrop" class="app-modal-backdrop" hidden>' +
      '  <div class="app-modal voice-consent-modal" role="dialog" aria-modal="true" aria-label="Voice cloning consent">' +
      '    <div class="voice-modal-hero">' +
      '      <div class="voice-modal-icon-wrap voice-modal-icon-consent"><span class="voice-modal-icon" aria-hidden="true">🎤</span></div>' +
      "      <h3>Voice Cloning Consent</h3>" +
      '      <p class="app-muted" style="margin:0;">Review and accept before creating your cloned voice.</p>' +
      "    </div>" +
      '    <div style="max-height:50vh;overflow:auto;display:flex;flex-direction:column;gap:0.55rem;margin-bottom:0.6rem;padding-right:0.1rem;">' +
      '      <div class="app-empty-hint" style="border-style:solid;background:rgba(59,130,246,0.08);padding:0.65rem;">' +
      '        <div style="font-weight:700;margin-bottom:0.22rem;">What is Voice Cloning?</div>' +
      "        <div>Voice cloning creates a digital copy of your voice using AI technology. This allows the app to generate audio using your unique voice characteristics.</div>" +
      "      </div>" +
      '      <div class="app-empty-hint" style="border-style:solid;padding:0.65rem;">' +
      '        <div style="font-weight:700;margin-bottom:0.22rem;">How Your Data is Used</div>' +
      "        <div>Your voice sample is sent to ElevenLabs, a third-party AI service, to create the cloned voice. The voice data is stored securely and used only to generate audio content within this app.</div>" +
      "      </div>" +
      '      <div class="app-empty-hint" style="border-style:solid;padding:0.65rem;">' +
      '        <div style="font-weight:700;margin-bottom:0.22rem;">Your Rights</div>' +
      "        <div>You can delete your cloned voice at any time, which will remove it from both our system and ElevenLabs. You maintain full control over your voice data.</div>" +
      "      </div>" +
      '      <div class="app-empty-hint" style="border-style:solid;padding:0.65rem;">' +
      '        <div style="font-weight:700;margin-bottom:0.22rem;">Important Notes</div>' +
      "        <div>- Voice cloning requires at least 30 seconds of clear audio</div>" +
      "        <div>- Best results come from 1-2 minutes of natural speech</div>" +
      "        <div>- Speak clearly and naturally for optimal quality</div>" +
      "      </div>" +
      '      <div class="app-empty-hint" style="border-style:solid;padding:0.65rem;">' +
      '        <div style="font-weight:700;margin-bottom:0.22rem;">Legal</div>' +
      "        <div>It is illegal to clone the voice of another person without their express consent. Only clone your own voice or ensure you have proper permission.</div>" +
      "      </div>" +
      "    </div>" +
      '    <label for="voice-consent-check" style="display:flex;align-items:flex-start;gap:0.55rem;cursor:pointer;">' +
      '      <input id="voice-consent-check" type="checkbox" style="width:auto;margin-top:0.15rem;">' +
      '      <span>I understand and consent to the use of my voice for cloning. I acknowledge that my voice data will be processed by ElevenLabs and can be deleted at any time.</span>' +
      "    </label>" +
      '    <div id="voice-consent-message" class="app-inline-msg" role="status" aria-live="polite"></div>' +
      '    <div class="app-modal-actions">' +
      '      <button type="button" class="app-btn" id="voice-consent-cancel">Cancel</button>' +
      '      <button type="button" class="app-btn" id="voice-consent-continue" disabled>Continue</button>' +
      "    </div>" +
      "  </div>" +
      "</div>" +
      '<div id="voice-clone-recording-backdrop" class="app-modal-backdrop" hidden>' +
      '  <div class="app-modal voice-clone-recording-modal app-modal--wide" role="dialog" aria-modal="true" aria-labelledby="voice-clone-recording-title">' +
      '    <div class="voice-clone-recording-head">' +
      "      <div>" +
      '        <h3 id="voice-clone-recording-title">Clone your voice</h3>' +
      '        <p class="app-muted voice-clone-recording-lede">Read the script while recording. Aim for 1–2 minutes of clear speech.</p>' +
      "      </div>" +
      '      <button type="button" class="app-btn app-btn-ghost voice-clone-recording-close" id="voice-clone-recording-close" aria-label="Close clone voice">×</button>' +
      "    </div>" +
      '    <div id="voice-recording-status" class="app-inline-msg voice-recording-status" role="status" aria-live="polite"></div>' +
      '    <div id="voice-recording-guide" class="voice-recording-guide">' +
      '      <div class="voice-recording-guide-head">' +
      '        <strong>Read this script while recording</strong>' +
      '        <div class="voice-recording-guide-controls">' +
      '          <span id="voice-recording-guide-time" class="voice-recording-guide-time">0:00</span>' +
      '          <button type="button" class="app-btn app-btn-secondary" id="voice-recording-toggle">Start Recording</button>' +
      '          <button type="button" class="app-btn app-btn-ghost" id="voice-recording-cancel">Cancel</button>' +
      "        </div>" +
      "      </div>" +
      '      <div class="voice-recording-guide-sub">Speak clearly in a quiet place. Aim for 30s minimum, 1-2 minutes best.</div>' +
      '      <div class="app-empty-hint voice-recording-tips">' +
      '        <div class="voice-recording-tips-title"><strong>Recording tips</strong></div>' +
      '        <ul class="voice-recording-tips-list">' +
      "          <li>Record 1-2 minutes of clear speech</li>" +
      "          <li>Speak naturally at a consistent volume</li>" +
      "          <li>Minimize background noise</li>" +
      "          <li>Supported upload formats: MP3, WAV, M4A</li>" +
      "        </ul>" +
      "      </div>" +
      '      <div id="voice-recording-script" class="voice-recording-script"></div>' +
      '      <div id="voice-recording-review" class="voice-recording-review" hidden>' +
      '        <div class="app-empty-hint voice-recording-review-card">' +
      '          <div class="voice-recording-review-row">' +
      '            <div><strong>Review your recording</strong><div id="voice-recording-review-duration" class="app-muted">0:00</div></div>' +
      '            <div class="voice-recording-review-actions">' +
      '              <button type="button" class="app-btn app-btn-secondary" id="voice-recording-play">Play</button>' +
      '              <button type="button" class="app-btn app-btn-ghost" id="voice-recording-again">Record Again</button>' +
      '              <button type="button" class="app-btn app-btn-primary" id="voice-recording-use">Use Recording</button>' +
      "            </div>" +
      "          </div>" +
      "        </div>" +
      "      </div>" +
      "    </div>" +
      "  </div>" +
      "</div>" +
      '<div id="voice-processing-backdrop" class="app-modal-backdrop" hidden>' +
      '  <div class="app-modal voice-processing-modal" role="dialog" aria-modal="true" aria-label="Voice cloning processing">' +
      '    <div class="voice-modal-hero">' +
      '      <div class="voice-modal-icon-wrap voice-modal-icon-processing"><span class="voice-modal-spinner" aria-hidden="true">◌</span></div>' +
      "      <h3>Creating Your Cloned Voice</h3>" +
      '      <p id="voice-processing-status" class="app-muted" style="margin:0;">Preparing your voice sample...</p>' +
      "    </div>" +
      '    <div style="display:flex;align-items:center;justify-content:center;gap:0.6rem;margin-bottom:0.6rem;">' +
      '      <span class="app-muted">Please wait, this may take 30-60 seconds.</span>' +
      "    </div>" +
      '    <div class="app-empty-hint" style="border-style:solid;padding:0.7rem;">' +
      '      <div style="font-weight:700;margin-bottom:0.2rem;">What\'s happening?</div>' +
      "      <div>We're uploading your voice sample to ElevenLabs and creating your unique voice clone. This captures key voice characteristics for playback and generation.</div>" +
      "    </div>" +
      "  </div>" +
      "</div>" +
      '<div id="voice-complete-backdrop" class="app-modal-backdrop" hidden>' +
      '  <div class="app-modal voice-complete-modal" role="dialog" aria-modal="true" aria-label="Voice cloning complete">' +
      '    <div class="voice-complete-hero">' +
      '      <div class="voice-complete-icon-wrap"><span class="voice-complete-icon">✓</span></div>' +
      "      <h3>Voice Cloned Successfully!</h3>" +
      '      <p id="voice-complete-subtitle" class="app-muted" style="margin:0;">Your cloned voice is ready.</p>' +
      "    </div>" +
      '    <div class="app-empty-hint voice-complete-info">' +
      '      <div class="voice-complete-row"><span aria-hidden="true">🎙️</span><span>Your cloned voice is available in My Voices</span></div>' +
      '      <div class="voice-complete-row"><span aria-hidden="true">🎛️</span><span>You can adjust settings anytime</span></div>' +
      '      <div class="voice-complete-row"><span aria-hidden="true">🗑️</span><span>Delete it anytime from voice settings</span></div>' +
      "    </div>" +
      '    <div class="app-modal-actions">' +
      '      <button type="button" class="app-btn app-btn-primary" id="voice-complete-done">Done</button>' +
      "    </div>" +
      "  </div>" +
      "</div>" +
      '<div id="voice-adjust-backdrop" class="app-modal-backdrop" hidden>' +
      '  <div class="app-modal voice-adjust-modal" role="dialog" aria-modal="true" aria-label="Adjust your inner voice">' +
      "    <h3>Adjust Your Inner Voice</h3>" +
      '    <p id="voice-adjust-subtitle" class="app-muted" style="margin:0 0 0.55rem;">Fine-tune how your cloned voice sounds.</p>' +
      '    <div class="voice-adjust-presets">' +
      '      <button type="button" class="app-btn app-btn-ghost" data-voice-adjust-preset="inner">Inner voice</button>' +
      '      <button type="button" class="app-btn app-btn-ghost" data-voice-adjust-preset="natural">Natural</button>' +
      '      <button type="button" class="app-btn app-btn-ghost" data-voice-adjust-preset="energetic">Energetic</button>' +
      '      <button type="button" class="app-btn app-btn-ghost" data-voice-adjust-preset="calm">Calm</button>' +
      '      <button type="button" class="app-btn app-btn-ghost" data-voice-adjust-preset="clear">Clear</button>' +
      "    </div>" +
      '    <label for="voice-adjust-speed">Speed <span id="voice-adjust-speed-value" class="app-muted">1.10</span></label>' +
      '    <input id="voice-adjust-speed" type="range" min="0.7" max="1.2" step="0.05" value="1.1">' +
      '    <p class="app-muted" style="margin:-0.35rem 0 0.55rem;font-size:0.82rem;">If your clone sample was read slowly, nudge speed up so affirmations feel quicker.</p>' +
      '    <label for="voice-adjust-stability">Consistency <span id="voice-adjust-stability-value" class="app-muted">0.50</span></label>' +
      '    <input id="voice-adjust-stability" type="range" min="0" max="1" step="0.01" value="0.5">' +
      '    <label for="voice-adjust-similarity">Clarity <span id="voice-adjust-similarity-value" class="app-muted">0.80</span></label>' +
      '    <input id="voice-adjust-similarity" type="range" min="0" max="1" step="0.01" value="0.8">' +
      '    <label for="voice-adjust-style">Expressiveness <span id="voice-adjust-style-value" class="app-muted">0.30</span></label>' +
      '    <input id="voice-adjust-style" type="range" min="0" max="1" step="0.01" value="0.3">' +
      '    <label for="voice-adjust-speaker-boost" style="display:flex;align-items:center;gap:0.45rem;cursor:pointer;">' +
      '      <input id="voice-adjust-speaker-boost" type="checkbox" checked style="width:auto;margin:0;">' +
      "      Speaker boost" +
      "    </label>" +
      '    <div id="voice-adjust-message" class="app-inline-msg" role="status" aria-live="polite"></div>' +
      '    <div class="app-modal-actions">' +
      '      <button type="button" class="app-btn app-btn-ghost" id="voice-adjust-skip">Skip</button>' +
      '      <button type="button" class="app-btn app-btn-secondary" id="voice-adjust-preview">Play Preview</button>' +
      '      <button type="button" class="app-btn app-btn-primary" id="voice-adjust-save">Save Settings</button>' +
      "    </div>" +
      "  </div>" +
      "</div>" +
      '<div id="voice-mic-help-backdrop" class="app-modal-backdrop" hidden>' +
      '  <div class="app-modal voice-consent-modal" role="dialog" aria-modal="true" aria-label="Microphone help">' +
      '    <div class="voice-modal-hero">' +
      '      <div class="voice-modal-icon-wrap voice-modal-icon-consent"><span class="voice-modal-icon" aria-hidden="true">🎙️</span></div>' +
      "      <h3>Microphone Access Needed</h3>" +
      '      <p id="voice-mic-help-subtitle" class="app-muted" style="margin:0;">Enable microphone access to record your voice sample.</p>' +
      "    </div>" +
      '    <div class="app-empty-hint" style="border-style:solid;padding:0.7rem;">' +
      "      <div><strong>Try this:</strong></div>" +
      "      <div>- Click the lock icon in your browser address bar</div>" +
      "      <div>- Set Microphone permission to Allow</div>" +
      "      <div>- Close this dialog and tap Start Recording again</div>" +
      "    </div>" +
      '    <div id="voice-mic-help-message" class="app-inline-msg" role="status" aria-live="polite"></div>' +
      '    <div class="app-modal-actions">' +
      '      <button type="button" class="app-btn" id="voice-mic-help-close">Close</button>' +
      '      <button type="button" class="app-btn app-btn-primary" id="voice-mic-help-retry">Try Again</button>' +
      "    </div>" +
      "  </div>" +
      "</div>" +
      '<div id="ai-text-edit-backdrop" class="app-modal-backdrop" hidden>' +
      '  <div class="app-modal ai-text-edit-modal" role="dialog" aria-modal="true" aria-labelledby="ai-text-edit-title">' +
      '    <div class="ai-text-edit-modal-scroll">' +
      '    <div id="ai-text-edit-setup-panel" class="ai-text-edit-setup-panel">' +
      '    <div class="ai-text-edit-hero">' +
      '      <span class="ai-text-edit-hero-icon" aria-hidden="true">✨</span>' +
      '      <h3 id="ai-text-edit-title">AI Text Editor</h3>' +
      '      <p class="app-muted" style="margin:0;">Tell AI how to improve or modify your text</p>' +
      "    </div>" +
      '    <label for="ai-text-edit-instructions">What would you like AI to do?</label>' +
      '    <textarea id="ai-text-edit-instructions" rows="4" placeholder="Describe how to edit your script…"></textarea>' +
      '    <div class="ai-text-edit-quick-actions" aria-label="Quick edit suggestions">' +
      '      <button type="button" class="app-btn app-btn-ghost ai-text-edit-quick" data-ai-instructions="Make this text shorter and more concise">Make shorter</button>' +
      '      <button type="button" class="app-btn app-btn-ghost ai-text-edit-quick" data-ai-instructions="Expand and elaborate on this text">Make longer</button>' +
      '      <button type="button" class="app-btn app-btn-ghost ai-text-edit-quick" data-ai-instructions="Make this text more positive and uplifting">More positive</button>' +
      '      <button type="button" class="app-btn app-btn-ghost ai-text-edit-quick" data-ai-instructions="Fix any grammar or spelling errors">Fix grammar</button>' +
      '      <button type="button" class="app-btn app-btn-ghost ai-text-edit-quick" data-ai-instructions="Improve the flow and readability of this text">Improve flow</button>' +
      "    </div>" +
      "    </div>" +
      '    <div id="ai-text-edit-busy" class="ai-text-edit-busy" hidden role="status">' +
      '      <div class="ai-text-edit-spinner" aria-hidden="true"></div>' +
      "      <span>AI is editing your text…</span>" +
      "    </div>" +
      '    <div id="ai-text-edit-error" class="app-inline-msg" role="alert" aria-live="polite"></div>' +
      '    <div id="ai-text-edit-result-wrap" class="ai-text-edit-result-wrap" hidden>' +
      '      <label for="ai-text-edit-result">Edited script</label>' +
      '      <p class="app-muted ai-text-edit-result-hint">Review and edit the text below. Save when you are ready, or discard to keep your original.</p>' +
      '      <textarea id="ai-text-edit-result" class="ai-text-edit-result" rows="14" maxlength="50000"></textarea>' +
      "    </div>" +
      "    </div>" +
      '    <div class="app-modal-actions ai-text-edit-actions">' +
      '      <button type="button" class="app-btn" id="ai-text-edit-cancel">Cancel</button>' +
      '      <button type="button" class="app-btn app-btn-secondary" id="ai-text-edit-try-again" hidden>Try Again</button>' +
      '      <button type="button" class="app-btn app-btn-primary" id="ai-text-edit-primary">Edit with AI</button>' +
      "    </div>" +
      "  </div>" +
      "</div>" +
      '<div id="share-claim-backdrop" class="app-modal-backdrop" hidden>' +
      '  <div class="app-modal share-claim-modal" role="dialog" aria-modal="true" aria-labelledby="share-claim-title">' +
      '    <h3 id="share-claim-title">Shared audio</h3>' +
      '    <p id="share-claim-lede" class="app-muted" style="margin-top:0;">Someone shared Focus Shift audio with you.</p>' +
      '    <div id="share-claim-meta" class="share-claim-meta"></div>' +
      '    <p id="share-claim-status" class="app-inline-msg success" role="status" hidden></p>' +
      '    <p id="share-claim-error" class="app-inline-msg error" role="alert" hidden></p>' +
      '    <div class="app-modal-actions">' +
      '      <button type="button" class="app-btn" id="share-claim-dismiss">Not now</button>' +
      '      <button type="button" class="app-btn app-btn-primary" id="share-claim-accept" aria-live="polite">Add to My Library</button>' +
      '      <button type="button" class="app-btn app-btn-primary" id="share-claim-retry" hidden>Retry</button>' +
      '      <button type="button" class="app-btn app-btn-primary" id="share-claim-open" hidden>Open in library</button>' +
      "    </div>" +
      "  </div>" +
      "</div>";

    document.getElementById("btn-create-script").addEventListener("click", function () {
      createBlankScriptAndOpenEditor();
    });
    document.getElementById("btn-library-create-menu").addEventListener("click", function (ev) {
      ev.stopPropagation();
      toggleLibraryCreateMenu();
    });
    document.getElementById("library-dropdown-create").addEventListener("click", function () {
      closeLibraryCreateMenu();
      createBlankScriptAndOpenEditor();
    });
    document.getElementById("library-dropdown-import").addEventListener("click", function () {
      closeLibraryCreateMenu();
      if (!requireWebPaidTier(WEB_PAID_FEATURE_COPY.libraryImport)) return;
      var inp = document.getElementById("script-import-audio-input");
      if (inp) inp.click();
    });
    document.getElementById("script-import-audio-input").addEventListener("change", function (ev) {
      var f = ev.target.files && ev.target.files[0];
      ev.target.value = "";
      if (f) importScriptAudioFromFile(f);
    });
    var workshopClose = document.getElementById("script-workshop-close");
    if (workshopClose) {
      workshopClose.addEventListener("click", closeScriptWorkshop);
    }
    var workshopBackdrop = document.getElementById("script-workshop-backdrop");
    if (workshopBackdrop) {
      workshopBackdrop.addEventListener("click", function (ev) {
        if (ev.target === workshopBackdrop) closeScriptWorkshop();
      });
    }
    var saveAsCancel = document.getElementById("script-save-as-cancel");
    if (saveAsCancel) {
      saveAsCancel.addEventListener("click", closeScriptWorkshopSaveAsModal);
    }
    var saveAsConfirm = document.getElementById("script-save-as-confirm");
    if (saveAsConfirm) {
      saveAsConfirm.addEventListener("click", confirmScriptWorkshopSaveAs);
    }
    var saveAsBackdrop = document.getElementById("script-save-as-backdrop");
    if (saveAsBackdrop) {
      saveAsBackdrop.addEventListener("click", function (ev) {
        if (ev.target === saveAsBackdrop) closeScriptWorkshopSaveAsModal();
      });
    }
    var saveAsTitleInput = document.getElementById("script-save-as-title-input");
    if (saveAsTitleInput) {
      saveAsTitleInput.addEventListener("keydown", function (ev) {
        if (ev.key === "Enter") {
          ev.preventDefault();
          confirmScriptWorkshopSaveAs();
        }
      });
    }
    var generationBadge = document.getElementById("app-generation-badge-wrap");
    if (generationBadge) {
      generationBadge.style.cursor = "pointer";
      generationBadge.addEventListener("click", function () {
        if (activeBackgroundAudioTask) return;
        if (scriptWorkInFlight && scriptWorkBackgrounded) return;
        if (!pendingReadyWork) return;
        var work = pendingReadyWork;
        pendingReadyWork = null;
        updateBackgroundAudioBadge();
        if (work.kind === "script") {
          openInlineScriptEditorForScript(work.scriptId, true);
        } else {
          activeLibraryTab = "my-library";
          setAdminTab("library");
          setScriptControlsExpanded(work.scriptId, true);
          renderScripts(currentScripts);
        }
      });
    }
    var genOverlayDismiss = document.getElementById("audio-generation-overlay-dismiss");
    if (genOverlayDismiss) {
      genOverlayDismiss.addEventListener("click", function () {
        var overlay = document.getElementById("audio-generation-overlay");
        if (overlay) {
          overlay.hidden = true;
          overlay.setAttribute("aria-hidden", "true");
        }
      });
    }
    document.getElementById("library-expand-all-toggle").addEventListener("click", function () {
      if (activeLibraryTab !== "my-library") return;
      toggleExpandAllLibraryAudioControls();
    });
    document.addEventListener("click", function (ev) {
      var wrap = document.getElementById("library-my-only-toolbar");
      if (!wrap || wrap.style.display === "none") return;
      var dd = document.getElementById("library-create-dropdown");
      var trig = document.getElementById("btn-library-create-menu");
      if (!dd || dd.hidden) return;
      var t = ev.target;
      if (trig && (trig === t || trig.contains(t))) return;
      if (dd === t || dd.contains(t)) return;
      closeLibraryCreateMenu();
    });
    document.getElementById("btn-create-playlist").addEventListener("click", function () {
      createPlaylist();
    });
    document.getElementById("btn-playlist-back").addEventListener("click", function () {
      closePlaylistDetailView();
      renderPlaylists(currentPlaylists);
    });
    document.getElementById("playlist-add-audio-close").addEventListener("click", function () {
      closePlaylistAddAudioModal();
    });
    document.getElementById("playlist-edit-cancel").addEventListener("click", function () {
      closePlaylistEditModal();
    });
    document.getElementById("playlist-edit-save").addEventListener("click", function () {
      savePlaylistEditFromModal();
    });
    document.getElementById("playlist-edit-backdrop").addEventListener("click", function (ev) {
      if (ev.target && ev.target.id === "playlist-edit-backdrop") {
        closePlaylistEditModal();
      }
    });
    document.getElementById("playlist-timer-cancel").addEventListener("click", function () {
      closePlaylistTimerModal();
    });
    document.getElementById("playlist-timer-clear").addEventListener("click", function () {
      clearPlaylistTimer();
      closePlaylistTimerModal();
      setPlaylistsMessage("Playlist timer cleared.", "success");
      renderSelectedPlaylistDetail();
    });
    document.getElementById("playlist-timer-save").addEventListener("click", function () {
      var hEl = document.getElementById("playlist-timer-hours");
      var mEl = document.getElementById("playlist-timer-minutes");
      if (!hEl || !mEl || !selectedPlaylistId) return;
      var h = parseInt(hEl.value, 10) || 0;
      var m = parseInt(mEl.value, 10) || 0;
      var total = h * 3600 + m * 60;
      if (total <= 0) {
        setPlaylistTimerModalMessage("Choose a duration greater than zero.", "error");
        return;
      }
      beginPlaylistTimer(selectedPlaylistId, total);
      closePlaylistTimerModal();
      setPlaylistsMessage("Playlist timer set.", "success");
      renderSelectedPlaylistDetail();
    });
    populatePlaylistTimerSelectsInit();
    document.getElementById("account-form").addEventListener("submit", function (ev) {
      ev.preventDefault();
      saveAccountDisplayName();
    });
    var accountScrollSharingBtn = document.getElementById("account-scroll-sharing");
    if (accountScrollSharingBtn) {
      accountScrollSharingBtn.addEventListener("click", function () {
        openAccountSharingModal();
      });
    }
    (function bindAccountSheetModals() {
      var devicesClose = document.getElementById("account-devices-close");
      var devicesBd = document.getElementById("account-devices-backdrop");
      if (devicesClose) devicesClose.addEventListener("click", closeAccountDevicesModal);
      if (devicesBd) {
        devicesBd.addEventListener("click", function (ev) {
          if (ev.target && ev.target.id === "account-devices-backdrop") closeAccountDevicesModal();
        });
      }
      var sharingClose = document.getElementById("account-sharing-close");
      var sharingBd = document.getElementById("account-sharing-backdrop");
      if (sharingClose) sharingClose.addEventListener("click", closeAccountSharingModal);
      if (sharingBd) {
        sharingBd.addEventListener("click", function (ev) {
          if (ev.target && ev.target.id === "account-sharing-backdrop") closeAccountSharingModal();
        });
      }
    })();
    (function bindStripePlanButtons() {
      var planMap = {
        "starter-month": ["starter", "month"],
        "starter-year": ["starter", "year"],
        "creator-month": ["creator", "month"],
        "creator-year": ["creator", "year"],
        "pro-month": ["pro", "month"],
        "pro-year": ["pro", "year"],
      };
      var accountBackdrop = document.getElementById("account-modal-backdrop");
      if (accountBackdrop) {
        accountBackdrop.addEventListener("click", function (ev) {
          var stepBtn =
            ev.target && ev.target.closest && ev.target.closest("#account-usage-addon-action");
          if (stepBtn && accountBackdrop.contains(stepBtn)) {
            ev.preventDefault();
            var stepMode = stepBtn.getAttribute("data-stepup-mode") || "complimentary";
            if (stepMode === "stripe") {
              postStripeStepUpCheckout();
            } else if (stepMode === "appstore") {
              openAppStoreStepUpInstructions();
            } else {
              applyComplimentaryStepUp().catch(function (e) {
                setAccountMessage((e && e.message) || "Could not apply usage add-on.", "error");
              });
            }
            return;
          }
          var promoBtn = ev.target && ev.target.closest && ev.target.closest("#account-promo-apply");
          if (promoBtn && accountBackdrop.contains(promoBtn)) {
            ev.preventDefault();
            ev.stopPropagation();
            redeemAccountPromoCode();
            return;
          }
          var btn = ev.target && ev.target.closest && ev.target.closest("button[data-stripe-plan]");
          if (!btn || !accountBackdrop.contains(btn)) return;
          var key = (btn.getAttribute("data-stripe-plan") || "").trim();
          var pair = planMap[key];
          if (!pair) return;
          ev.preventDefault();
          ev.stopPropagation();
          if (profileUsesAppStoreBilling() && resolvedSubscriptionTier() !== "free") {
            showAppBanner(
              "Manage in the iOS app",
              "App Store subscriptions cannot be changed with Stripe on the web. Open Focus Shift on iPhone or iPad → Account → Subscription.",
              "info",
              { duration: 9000 }
            );
            return;
          }
          if (guardWebBetaStripeCheckout()) return;
          if (appliedPromoFromProfile() && pair[0] === "starter" && pair[1] !== "month") {
            setAccountMessage("This code is a 1-month free trial of Starter. Choose monthly billing to redeem it.", "error");
            return;
          }
          postStripeCheckoutTier(pair[0], pair[1]);
        });
      }
    })();
    var webBetaDismissBtn = document.getElementById("web-beta-banner-dismiss");
    if (webBetaDismissBtn) {
      webBetaDismissBtn.addEventListener("click", dismissWebBetaBanner);
    }
    document.getElementById("account-btn-view-plans").addEventListener("click", function () {
      var panel = document.getElementById("account-plans-panel");
      if (!panel) return;
      syncAccountPlansPanelForBilling();
      var willShow = !!panel.hidden;
      panel.hidden = !willShow;
      this.setAttribute("aria-expanded", willShow ? "true" : "false");
      this.textContent = willShow ? "Hide plans" : viewPlansButtonLabelCollapsed();
    });
    var accountManageBillingBtn = document.getElementById("account-btn-manage-billing");
    if (accountManageBillingBtn) {
      accountManageBillingBtn.addEventListener("click", function () {
        postStripeBillingPortal();
      });
    }
    document.getElementById("account-manage-devices").addEventListener("click", function () {
      openAccountDevicesModal();
    });
    bindShareClaimModal();
    document.getElementById("account-refresh-library-stats").addEventListener("click", function () {
      refreshAccountInsightsFromCloud().then(function () {
        setAccountMessage("Usage and library statistics refreshed.", "success");
      });
    });
    var accountSyncCloudBtn = document.getElementById("account-sync-cloud");
    if (accountSyncCloudBtn) {
      accountSyncCloudBtn.addEventListener("click", function () {
        setAccountMessage(
          "Cloud sync is account-linked. New scripts and playlists should appear across devices after refresh.",
          ""
        );
      });
    }
    document.getElementById("account-signout").addEventListener("click", function () {
      closeAccountModal();
      auth.signOut().then(redirectLogin);
    });
    document.getElementById("account-privacy-password-reset").addEventListener("click", function () {
      sendPasswordResetFromAccount();
      setAccountMessage("If you requested a reset, check your email inbox.", "success");
    });
    var linkAppleBtn = document.getElementById("account-btn-link-apple");
    if (linkAppleBtn) {
      linkAppleBtn.addEventListener("click", function () {
        setPrivacyMessage("Opening Apple…", "");
        linkAppleToCurrentAccount().catch(function (err) {
          var msg = friendlyAppleLinkError(err);
          if (msg) setPrivacyMessage(msg, "error");
        });
      });
    }
    document.getElementById("account-privacy-refresh-session").addEventListener("click", function () {
      refreshSessionToken();
      setAccountMessage("Session refreshed.", "success");
    });
    document.getElementById("account-privacy-export-json").addEventListener("click", function () {
      exportWebAccountDataJson();
    });
    document.getElementById("account-delete-account").addEventListener("click", function () {
      openAccountDeleteModal();
    });
    (function bindAccountDeleteModal() {
      var phraseEl = document.getElementById("account-delete-phrase");
      var confirmBtn = document.getElementById("account-delete-confirm");
      var errEl = document.getElementById("account-delete-error");
      function syncDeletePhrase() {
        syncAccountDeleteModalUi();
      }
      if (phraseEl) {
        phraseEl.addEventListener("input", syncDeletePhrase);
        phraseEl.addEventListener("keyup", syncDeletePhrase);
      }
      document.getElementById("account-delete-cancel").addEventListener("click", function () {
        closeAccountDeleteModal();
      });
      document.getElementById("account-delete-backdrop").addEventListener("click", function (ev) {
        if (ev.target === ev.currentTarget) closeAccountDeleteModal();
      });
      document.getElementById("account-delete-confirm").addEventListener("click", function () {
        runDeleteAccountWeb();
      });
    })();
    document.getElementById("btn-screen-help").addEventListener("click", function () {
      openScreenHelp();
    });
    document.getElementById("screen-help-done").addEventListener("click", function () {
      closeScreenHelp();
    });
    wireAccountInfoButtons();
    var accountInfoDone = document.getElementById("account-info-done");
    if (accountInfoDone) accountInfoDone.addEventListener("click", closeAccountInfoModal);
    var accountInfoBackdrop = document.getElementById("account-info-backdrop");
    if (accountInfoBackdrop) {
      accountInfoBackdrop.addEventListener("click", function (ev) {
        if (ev.target && ev.target.id === "account-info-backdrop") closeAccountInfoModal();
      });
    }
    document.getElementById("screen-help-backdrop").addEventListener("click", function (ev) {
      if (ev.target === ev.currentTarget) closeScreenHelp();
    });
    document.getElementById("btn-account-menu").addEventListener("click", function () {
      openAccountModal();
    });
    document.getElementById("account-modal-close").addEventListener("click", function () {
      closeAccountModal();
    });
    document.getElementById("account-modal-backdrop").addEventListener("click", function (ev) {
      if (ev.target === ev.currentTarget) closeAccountModal();
    });
    document.querySelectorAll("[data-account-tab]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        setAccountModalTab(btn.getAttribute("data-account-tab") || "settings");
      });
    });
    document.getElementById("pref-resume-last-screen").addEventListener("change", function () {
      try {
        localStorage.setItem(PREF_RESUME_ADMIN_KEY, this.checked ? "1" : "0");
      } catch (_e) {}
    });
    document.getElementById("pref-auto-play-next").addEventListener("change", function () {
      try {
        localStorage.setItem(PREF_AUTO_PLAY_KEY, this.checked ? "1" : "0");
      } catch (_e) {}
      setAccountMessage("Auto-Play preference saved for this browser.", "success");
    });
    document.getElementById("pref-listen-shortcut-mode").addEventListener("change", function () {
      onPrefListenShortcutModeChange(this.value || "playlists");
    });
    document.getElementById("pref-listen-shortcut-playlist-id").addEventListener("change", function () {
      var id = this.value;
      if (!id) return;
      var opt = this.options[this.selectedIndex];
      var nm = opt ? opt.textContent.trim() : "Playlist";
      writeListenShortcutPlaylist(id, nm);
      syncListenShortcutPreferenceUi();
      setAccountMessage('Shortcut will play playlist "' + nm + '".', "success");
      if (activeAdminTab === "home") renderHomeFlow((currentUser && currentUser.displayName) || "");
    });
    document.getElementById("pref-listen-shortcut-script-id").addEventListener("change", function () {
      var id = this.value;
      if (!id) return;
      var opt = this.options[this.selectedIndex];
      var t = opt ? opt.textContent.trim() : "Library track";
      writeListenShortcutScript(id, t);
      syncListenShortcutPreferenceUi();
      setAccountMessage('Shortcut will play "' + t + '".', "success");
      if (activeAdminTab === "home") renderHomeFlow((currentUser && currentUser.displayName) || "");
    });
    var openListenTodayPrefBtn = document.getElementById("account-pref-open-listen-today");
    if (openListenTodayPrefBtn) {
      openListenTodayPrefBtn.addEventListener("click", function () {
        closeAccountModal();
        openListenTodayModal();
      });
    }
    ["pref-theme-system", "pref-theme-dark", "pref-theme-light"].forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      el.addEventListener("change", function () {
        if (!this.checked) return;
        writeAppTheme(this.value);
        setAccountMessage("Theme updated for this browser.", "success");
      });
    });
    document.getElementById("pref-library-sub-my").addEventListener("change", function () {
      if (!this.checked) return;
      try {
        localStorage.setItem(PREF_LIBRARY_SUB_KEY, "my-library");
      } catch (_e) {}
      if (activeAdminTab === "library") {
        activeLibraryTab = "my-library";
        renderLibrarySubtab();
      }
    });
    document.getElementById("pref-library-sub-app").addEventListener("change", function () {
      if (!this.checked) return;
      try {
        localStorage.setItem(PREF_LIBRARY_SUB_KEY, "app-library");
      } catch (_e) {}
      if (activeAdminTab === "library") {
        activeLibraryTab = "app-library";
        renderLibrarySubtab();
      }
    });
    document.getElementById("account-pref-pick-default-voice").addEventListener("click", function () {
      if (!requireWebPaidTier(WEB_PAID_FEATURE_COPY.setDefault)) return;
      openMediaPicker({ kind: "account-default", field: "voice" });
    });
    document.getElementById("account-pref-pick-default-background").addEventListener("click", function () {
      if (!requireWebPaidTier(WEB_PAID_FEATURE_COPY.setDefault)) return;
      openMediaPicker({ kind: "account-default", field: "background" });
    });
    var prefAdminMode = document.getElementById("pref-admin-mode");
    if (prefAdminMode) {
      prefAdminMode.addEventListener("change", function () {
        writeAdminModeEnabled(!!prefAdminMode.checked);
      });
    }
    var pcmOpen = document.getElementById("account-open-premade-manager");
    if (pcmOpen) {
      pcmOpen.addEventListener("click", function () {
        if (!adminModeEnabled) return;
        openPremadeContentManager("working");
      });
    }
    var focusTrainingOpen = document.getElementById("account-open-focus-training");
    if (focusTrainingOpen) {
      focusTrainingOpen.addEventListener("click", function () {
        window.location.href = "/focus-training/";
      });
    }
    var pcmClose = document.getElementById("pcm-close");
    if (pcmClose) {
      pcmClose.addEventListener("click", closePremadeContentManager);
    }
    document.querySelectorAll(".pcm-tab-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var tab = btn.getAttribute("data-pcm-tab");
        if (!tab || !adminModeEnabled) return;
        premadeContentManagerTab = tab;
        renderPremadeContentManager();
      });
    });
    document.getElementById("btn-app-playlist-timer-clear").addEventListener("click", function () {
      clearPlaylistTimer();
      setPlaylistsMessage("Playlist timer cleared.", "success");
      renderSelectedPlaylistDetail();
      renderPlaylists(currentPlaylists);
    });
    if (!accountEscapeBound) {
      accountEscapeBound = true;
      document.addEventListener("keydown", function (ev) {
        if (ev.key !== "Escape") return;
        var bd = document.getElementById("account-modal-backdrop");
        if (bd && !bd.hidden) closeAccountModal();
      });
    }
    root.querySelectorAll("[data-admin-tab]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var tab = btn.getAttribute("data-admin-tab");
        if (tab !== "playlists" && playlistDetailVisible) {
          closePlaylistDetailView();
        }
        if (tab === "home") {
          setHomeFlowStep("landing", displayName || "");
        }
        setAdminTab(tab);
      });
    });
    root.querySelectorAll("[data-library-tab]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var nextTab = btn.getAttribute("data-library-tab") || "my-library";
        if (nextTab !== "app-library") activePremadeCategoryId = null;
        activeLibraryTab = nextTab;
        renderLibrarySubtab();
        if (activeLibraryTab === "my-library") renderScripts(currentScripts);
        else renderPremade();
      });
    });
    document.getElementById("mini-player-toggle").addEventListener("click", function () {
      if (!activeAudio) return;
      if (activeAudio.paused) {
        playActiveAudioElement().catch(function () {});
      } else {
        activeAudio.pause();
      }
      updateMiniPlayer();
    });
    var miniPlayerStopBtn = document.getElementById("mini-player-stop");
    if (miniPlayerStopBtn) {
      miniPlayerStopBtn.addEventListener("click", function () {
        stopActiveAudio();
        rerenderMyLibraryCardsIfNeeded();
        renderSelectedPlaylistDetail();
        refreshHomeDailySparkTransportIfVisible();
      });
    }
    (function bindMiniPlayerVolume() {
      var vol = document.getElementById("mini-player-volume");
      var step = 0.07;
      function bump(delta) {
        var cur = readPlaybackVolume();
        var next = Math.min(readPlaybackVolumeMax(), Math.max(0, cur + delta));
        writePlaybackVolume(next);
        applyPlaybackVolumeToActiveAudio();
        syncMiniPlayerVolumeUi();
      }
      if (vol) {
        vol.addEventListener("input", function () {
          var v = parseFloat(vol.value);
          if (!isFinite(v)) return;
          writePlaybackVolume(v);
          applyPlaybackVolumeToActiveAudio();
          syncMiniPlayerVolumeUi();
        });
      }
      var down = document.getElementById("mini-player-vol-down");
      if (down) {
        down.addEventListener("click", function () {
          bump(-step);
        });
      }
      var up = document.getElementById("mini-player-vol-up");
      if (up) {
        up.addEventListener("click", function () {
          bump(step);
        });
      }
    })();
    document.getElementById("playlist-picker-close").addEventListener("click", function () {
      closePlaylistPicker();
    });
    document.getElementById("listen-today-close").addEventListener("click", function () {
      closeListenTodayModal();
    });
    document.getElementById("listen-today-backdrop").addEventListener("click", function (ev) {
      if (ev.target === ev.currentTarget) closeListenTodayModal();
    });
    document.getElementById("playlist-create-btn").addEventListener("click", function () {
      var input = document.getElementById("playlist-new-name");
      var name = ((input && input.value) || "").trim();
      if (!name) return;
      createPlaylistNamed(name)
        .then(function (playlist) {
          if (input) input.value = "";
          if (!playlist) return;
          renderPlaylistPickerOptions();
        })
        .catch(function () {});
    });
    document.getElementById("btn-open-publish-premade").addEventListener("click", function () {
      openPublishPremadeModal();
    });
    document.getElementById("premade-expand-all-audio").addEventListener("click", function () {
      if (activeLibraryTab !== "app-library") return;
      toggleExpandAllPremadeAudioControls();
    });
    document.getElementById("premade-publish-cancel").addEventListener("click", function () {
      closePublishPremadeModal();
    });
    document.getElementById("premade-publish-submit").addEventListener("click", function () {
      publishPremadeFromModal();
    });
    document.getElementById("bg-publish-cancel").addEventListener("click", function () {
      closeBackgroundPublishModal();
    });
    document.getElementById("bg-publish-submit").addEventListener("click", function () {
      publishBackgroundFromModal();
    });
    var bgPublishSource = document.getElementById("bg-publish-source");
    if (bgPublishSource) {
      bgPublishSource.addEventListener("change", syncBgPublishSourceUi);
    }
    var bgPublishLibrary = document.getElementById("bg-publish-library");
    if (bgPublishLibrary) {
      bgPublishLibrary.addEventListener("change", function () {
        var nameInput = document.getElementById("bg-publish-name");
        if (!nameInput || (nameInput.value || "").trim()) return;
        var picked = userBackgroundForPublish(bgPublishLibrary.value);
        if (picked && picked.name) nameInput.value = picked.name;
      });
    }
    document.getElementById("publish-script-id").addEventListener("change", function () {
      syncPublishFormFromSelectedScript();
    });
    document.getElementById("publish-title").addEventListener("input", function () {
      updatePublishDirtyState();
    });
    document.getElementById("publish-script-text").addEventListener("input", function () {
      updatePublishDirtyState();
    });
    document.getElementById("premade-edit-cancel").addEventListener("click", function () {
      closeEditPremadeModal();
    });
    document.getElementById("premade-edit-save").addEventListener("click", function () {
      savePremadeEdits();
    });
    document.getElementById("premade-edit-delete").addEventListener("click", function () {
      unpublishPremade();
    });
    var backgroundEditCancel = document.getElementById("background-edit-cancel");
    var backgroundEditSave = document.getElementById("background-edit-save");
    var backgroundEditHide = document.getElementById("background-edit-hide");
    if (backgroundEditCancel) {
      backgroundEditCancel.addEventListener("click", function () {
        closeEditBackgroundModal();
      });
    }
    if (backgroundEditSave) {
      backgroundEditSave.addEventListener("click", function () {
        saveBackgroundEdits();
      });
    }
    if (backgroundEditHide) {
      backgroundEditHide.addEventListener("click", function () {
        var track = findCloudBackground(editingBackgroundId);
        if (!track) return;
        if (window.confirm('Hide "' + (track.name || "this track") + '" from the libraries?')) {
          setBackgroundActive(track.id, false);
          closeEditBackgroundModal();
        }
      });
    }
    root.querySelectorAll("[data-voices-tab]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var tab = btn.getAttribute("data-voices-tab") || "app-voices";
        if (tab === "my-voices" && !isWebPaidTierForAI()) {
          promptWebPaidUpgrade(WEB_PAID_FEATURE_COPY.myVoices);
          return;
        }
        activeVoicesTab = tab;
        renderVoices();
      });
    });
    root.querySelectorAll("[data-audio-page-tab]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var tab = btn.getAttribute("data-audio-page-tab") || "my-audio";
        if (tab === "my-audio" && !isWebPaidTierForAI()) {
          promptWebPaidUpgrade(WEB_PAID_FEATURE_COPY.myAudio);
          return;
        }
        activeAudioPageTab = tab;
        renderAudioPage();
      });
    });
    var audioImportBtn = document.getElementById("btn-audio-import");
    var audioImportInput = document.getElementById("audio-import-input");
    if (audioImportBtn && audioImportInput) {
      audioImportBtn.addEventListener("click", function () {
        if (!requireWebPaidTier(WEB_PAID_FEATURE_COPY.bgImport)) return;
        if (!canAddWebCustomBackground()) {
          setBackgroundsMessage(webCustomBackgroundLimitExceededMessage(), "error");
          return;
        }
        setBackgroundsMessage("Choose an audio file (MP3, M4A, WAV, …). Stored only in this browser.", "");
        audioImportInput.click();
      });
      audioImportInput.addEventListener("change", handleUserBackgroundImportSelected);
    }
    if (window.ResizeObserver) {
      var adminHead = document.querySelector(".app-admin-sticky-head");
      if (adminHead) {
        var headRo = new ResizeObserver(function () {
          syncSubnavStickyOffset();
        });
        headRo.observe(adminHead);
      }
    }
    window.onresize = function () {
      syncVoiceSegmentedPill();
      syncLibrarySegmentedPill();
      syncAudioPageSegmentedPill();
      updatePremadeExpandAllToggleUi();
      syncSubnavStickyOffset();
    };
    requestAnimationFrame(function () {
      requestAnimationFrame(syncSubnavStickyOffset);
    });
    document.getElementById("btn-voice-clone").addEventListener("click", function () {
      if (!requireWebPaidTier(WEB_PAID_FEATURE_COPY.voiceUpload)) return;
      if (!requireCanCreateVoiceClone()) return;
      ensureVoiceCloneConsentThen(function () {
        setVoicesMessage("Choose a clear voice audio file to upload.", "");
        beginVoiceUploadFlow("clone");
      });
    });
    document.getElementById("btn-voice-record").addEventListener("click", function () {
      if (!requireWebPaidTier(WEB_PAID_FEATURE_COPY.voiceClone)) return;
      if (!requireCanCreateVoiceClone()) return;
      openCloneVoiceGuide();
    });
    document.getElementById("voice-upload-input").addEventListener("change", function (ev) {
      handleVoiceFileSelected(ev);
    });
    document.getElementById("voice-recording-toggle").addEventListener("click", function () {
      toggleVoiceRecording();
    });
    document.getElementById("voice-recording-cancel").addEventListener("click", function () {
      cancelCloneVoiceGuide();
    });
    document.getElementById("voice-clone-recording-close").addEventListener("click", function () {
      cancelCloneVoiceGuide();
    });
    document.getElementById("voice-clone-recording-backdrop").addEventListener("click", function (ev) {
      if (ev.target && ev.target.id === "voice-clone-recording-backdrop") {
        cancelCloneVoiceGuide();
      }
    });
    document.getElementById("voice-recording-play").addEventListener("click", function () {
      togglePlayRecordedSample();
    });
    document.getElementById("voice-recording-again").addEventListener("click", function () {
      clearRecordedSample();
      setVoicesMessage("Ready to record again.", "");
    });
    document.getElementById("voice-recording-use").addEventListener("click", function () {
      useRecordedSampleForClone();
    });
    renderVoiceRecordingScript(-1);
    document.getElementById("voice-consent-cancel").addEventListener("click", function () {
      pendingVoiceCloneConsentAction = null;
      closeVoiceConsentModal();
    });
    document.getElementById("voice-consent-backdrop").addEventListener("click", function (ev) {
      if (ev.target && ev.target.id === "voice-consent-backdrop") {
        pendingVoiceCloneConsentAction = null;
        closeVoiceConsentModal();
      }
    });
    document.getElementById("voice-consent-check").addEventListener("change", function () {
      var checked = !!document.getElementById("voice-consent-check").checked;
      var btn = document.getElementById("voice-consent-continue");
      if (btn) btn.disabled = !checked;
    });
    document.getElementById("voice-consent-continue").addEventListener("click", function () {
      acceptVoiceCloneConsentAndContinue();
    });
    document.getElementById("voice-complete-done").addEventListener("click", function () {
      closeVoiceCompleteModal();
    });
    document.getElementById("voice-adjust-backdrop").addEventListener("click", function (ev) {
      if (ev.target && ev.target.id === "voice-adjust-backdrop") {
        closeVoiceAdjustModal();
      }
    });
    document.getElementById("voice-adjust-preview").addEventListener("click", function () {
      previewVoiceAdjust();
    });
    document.getElementById("voice-adjust-skip").addEventListener("click", function () {
      skipVoiceAdjust();
    });
    document.getElementById("voice-adjust-save").addEventListener("click", function () {
      saveVoiceAdjust();
    });
    document.getElementById("voice-mic-help-close").addEventListener("click", function () {
      closeVoiceMicHelpModal();
    });
    document.getElementById("voice-mic-help-retry").addEventListener("click", function () {
      closeVoiceMicHelpModal();
      startVoiceRecording();
    });
    document.getElementById("voice-mic-help-backdrop").addEventListener("click", function (ev) {
      if (ev.target && ev.target.id === "voice-mic-help-backdrop") {
        closeVoiceMicHelpModal();
      }
    });
    bindSectionSearchControls();
    bindAITextEditModal();
    ["speed", "stability", "similarity", "style"].forEach(function (k) {
      var el = document.getElementById("voice-adjust-" + k);
      if (!el) return;
      el.addEventListener("input", function () {
        updateVoiceAdjustReadout(k);
      });
    });
    document.querySelectorAll("[data-voice-adjust-preset]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        applyVoiceAdjustPreset(btn.getAttribute("data-voice-adjust-preset"));
      });
    });
    document.getElementById("media-picker-cancel").addEventListener("click", function () {
      closeMediaPicker();
    });
    document.getElementById("media-picker-search-toggle").addEventListener("click", function () {
      mediaPickerSearchOpen = !mediaPickerSearchOpen;
      syncMediaPickerSearchUi(true);
      if (typeof mediaPickerRerender === "function" && !mediaPickerSearchOpen) {
        mediaPickerRerender();
      }
    });
    document.getElementById("media-picker-category-expand-all").addEventListener("click", function () {
      toggleMediaPickerCategorySectionsExpandCollapse();
    });
    document.getElementById("media-picker-backdrop").addEventListener("click", function (ev) {
      if (ev.target && ev.target.id === "media-picker-backdrop") {
        closeMediaPicker();
      }
    });
    document.getElementById("voice-settings-cancel").addEventListener("click", function () {
      closeVoiceSettingsModal();
    });
    document.getElementById("voice-settings-save").addEventListener("click", function () {
      saveVoiceSettingsFromModal();
    });
    document.getElementById("voice-settings-backdrop").addEventListener("click", function (ev) {
      if (ev.target && ev.target.id === "voice-settings-backdrop") {
        closeVoiceSettingsModal();
      }
    });
    ["speed", "stability", "similarity", "style"].forEach(function (k) {
      var el = document.getElementById("voice-setting-" + k);
      if (!el) return;
      el.addEventListener("input", function () {
        updateVoiceSettingsReadout(k);
      });
    });
    renderHomeFlow(displayName || "");
    renderLibrarySubtab();
    renderVoices();
    renderBackgrounds();
    setAdminTab(activeAdminTab);
    updateMiniPlayer();
    updateTabCounts();
    updateAccountLastLoginLabel();
    updatePlaylistTimerBadge();
    var sdkEl = document.getElementById("account-privacy-firebase-sdk");
    if (sdkEl) sdkEl.textContent = (firebase && firebase.SDK_VERSION) || "-";
    applyAdminModeUi();
    syncPaidFeatureControls();
    syncWebBetaUi();
  }

  function openPlaylistPicker(script, onSuccess) {
    playlistPickerScript = script;
    playlistPickerSuccessHandler = typeof onSuccess === "function" ? onSuccess : null;
    var backdrop = document.getElementById("playlist-picker-backdrop");
    if (!backdrop) return;
    backdrop.hidden = false;
    renderPlaylistPickerOptions();
  }

  function closePlaylistPicker() {
    var backdrop = document.getElementById("playlist-picker-backdrop");
    if (backdrop) backdrop.hidden = true;
    playlistPickerScript = null;
    playlistPickerSuccessHandler = null;
  }

  function setPublishPremadeMessage(text, kind) {
    postScreenMessage("publish-premade-message", text, kind);
  }

  function openPublishPremadeModal(preselectedScriptId) {
    if (!adminModeEnabled) return;
    var backdrop = document.getElementById("premade-publish-backdrop");
    if (!backdrop) return;
    populatePublishScriptOptions();
    var sel = document.getElementById("publish-script-id");
    if (sel && preselectedScriptId) {
      var hasOption = Array.prototype.some.call(sel.options, function (opt) {
        return opt.value === preselectedScriptId;
      });
      if (hasOption) sel.value = preselectedScriptId;
    }
    populatePublishCategoryOptions();
    setPublishPremadeMessage("", "");
    syncPublishFormFromSelectedScript();
    publishTextDirty = false;
    publishTitleDirty = false;
    updatePublishDirtyUI();
    setStackedAdminModal(backdrop, isPremadeContentManagerOpen());
    backdrop.hidden = false;
  }

  function closePublishPremadeModal() {
    if (publishInFlight) return;
    var backdrop = document.getElementById("premade-publish-backdrop");
    if (backdrop) {
      backdrop.hidden = true;
      setStackedAdminModal(backdrop, false);
    }
    publishTextDirty = false;
    publishTitleDirty = false;
    updatePublishDirtyUI();
    setPublishPremadeMessage("", "");
    setPublishFormLocked(false);
  }

  function publishFormControlIds() {
    return [
      "publish-script-id",
      "publish-title",
      "publish-category",
      "publish-access-tier",
      "publish-description",
      "publish-script-text",
      "premade-publish-cancel",
      "premade-publish-submit",
    ];
  }

  function setPublishFormLocked(locked) {
    publishFormControlIds().forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      if (id === "premade-publish-submit") {
        var already = selectedScriptPublishStatus() === "published";
        el.disabled = locked || already;
        el.classList.toggle("is-busy", !!locked);
        el.setAttribute("aria-busy", locked ? "true" : "false");
        el.textContent = locked ? "Publishing…" : "Publish";
        return;
      }
      el.disabled = !!locked;
    });
  }

  function populatePublishScriptOptions() {
    var sel = document.getElementById("publish-script-id");
    if (!sel) return;
    var withAudio = currentScripts.filter(function (s) {
      return !!(s.audioURL && String(s.audioURL).trim());
    });
    if (!withAudio.length) {
      sel.innerHTML = '<option value="">No scripts with audio available</option>';
      return;
    }
    sel.innerHTML = withAudio
      .map(function (s) {
        var status = premadeSourceScriptStatus(s.id);
        var label = s.title || "Untitled Script";
        if (status === "published") label += " (Published)";
        else if (status === "hidden") label += " (Hidden)";
        return (
          '<option value="' +
          escapeHtml(s.id) +
          '"' +
          (status === "published" ? " disabled" : "") +
          ">" +
          escapeHtml(label) +
          "</option>"
        );
      })
      .join("");
  }

  function selectedScriptPublishStatus() {
    var s = selectedPublishScript();
    if (!s) return "draft";
    return premadeSourceScriptStatus(s.id);
  }

  function populatePublishCategoryOptions() {
    var sel = document.getElementById("publish-category");
    if (!sel) return;
    sel.innerHTML = allPremadeLibraryCategoriesForAdmin()
      .map(function (c) {
        var selected = c.id === publishCategoryId ? " selected" : "";
        return '<option value="' + escapeHtml(c.id) + '"' + selected + ">" + escapeHtml(c.name) + "</option>";
      })
      .join("");
    sel.onchange = function (ev) {
      publishCategoryId = ev.target.value;
    };
  }

  function selectedPublishScript() {
    var sel = document.getElementById("publish-script-id");
    var id = sel && sel.value ? sel.value : "";
    return (
      currentScripts.find(function (s) {
        return s.id === id;
      }) || null
    );
  }

  function syncPublishFormFromSelectedScript() {
    var s = selectedPublishScript();
    var titleInput = document.getElementById("publish-title");
    var textInput = document.getElementById("publish-script-text");
    if (!s) return;
    // When the selected source script changes, always sync fields to that script
    // so the modal reflects what will actually be published.
    if (titleInput) titleInput.value = s.title || "";
    if (textInput) textInput.value = s.text || "";
    publishCategoryId = s.categoryID || publishCategoryId || "confidence";
    var catSel = document.getElementById("publish-category");
    if (catSel && publishCategoryId) {
      var hasCategory = Array.prototype.some.call(catSel.options, function (opt) {
        return opt.value === publishCategoryId;
      });
      if (hasCategory) catSel.value = publishCategoryId;
    }
    publishTextDirty = false;
    publishTitleDirty = false;
    updatePublishDirtyUI();
    if (publishInFlight) return;
    if (selectedScriptPublishStatus() === "published") {
      setPublishPremadeMessage("Already published. This script is in the App Library.", "");
    } else {
      setPublishPremadeMessage("", "");
    }
    setPublishFormLocked(false);
  }

  function updatePublishDirtyState() {
    var s = selectedPublishScript();
    if (!s) return;
    var titleInput = document.getElementById("publish-title");
    var textInput = document.getElementById("publish-script-text");
    var title = ((titleInput && titleInput.value) || "").trim();
    var text = ((textInput && textInput.value) || "").trim();
    publishTitleDirty = title !== String(s.title || "").trim();
    publishTextDirty = text !== String(s.text || "").trim();
    updatePublishDirtyUI();
  }

  function updatePublishDirtyUI() {
    var titleBadge = document.getElementById("publish-title-dirty");
    var textBadge = document.getElementById("publish-text-dirty");
    if (titleBadge) titleBadge.style.display = publishTitleDirty ? "block" : "none";
    if (textBadge) textBadge.style.display = publishTextDirty ? "block" : "none";
  }

  function makeSafePremadeFilename(title) {
    var cleaned = (title || "premade-audio")
      .replace(/[^\w\s\-]/g, "")
      .trim()
      .replace(/\s+/g, "-")
      .toLowerCase();
    return cleaned || "premade-audio";
  }

  function makeSafeBackgroundFilename(title) {
    var cleaned = makeSafePremadeFilename(title || "background");
    return cleaned === "premade-audio" ? "background" : cleaned;
  }

  function setBackgroundPublishMessage(text, kind) {
    postScreenMessage("bg-publish-message", text, kind);
  }

  function populateBgPublishCategorySelect() {
    var select = document.getElementById("bg-publish-category");
    if (!select) return;
    select.innerHTML = allBackgroundCategoriesForAdmin()
      .map(function (cid) {
        return (
          '<option value="' +
          escapeHtml(cid) +
          '">' +
          escapeHtml(backgroundCategoryDisplayName(cid)) +
          "</option>"
        );
      })
      .join("");
    if (!select.value) select.value = "general";
  }

  function isPremadeContentManagerOpen() {
    var pcm = document.getElementById("premade-content-manager-backdrop");
    return !!(pcm && !pcm.hidden);
  }

  function setStackedAdminModal(backdrop, stacked) {
    if (!backdrop) return;
    if (stacked) {
      backdrop.classList.add("app-modal-backdrop--stacked");
    } else {
      backdrop.classList.remove("app-modal-backdrop--stacked");
    }
  }

  function syncBgPublishSourceUi() {
    var source = document.getElementById("bg-publish-source");
    var fileWrap = document.getElementById("bg-publish-file-wrap");
    var libWrap = document.getElementById("bg-publish-library-wrap");
    var fromLibrary = !!(source && source.value === "my-audio");
    if (fileWrap) fileWrap.hidden = fromLibrary;
    if (libWrap) libWrap.hidden = !fromLibrary;
  }

  function userBackgroundForPublish(id) {
    var bid = (id && String(id).trim()) || "";
    if (!bid) return null;
    var cloud = currentCloudUserBackgrounds.find(function (b) {
      return b && b.id === bid;
    });
    var meta = mergedUserBackgroundMetas().find(function (m) {
      return m && m.id === bid;
    });
    if (!cloud && !meta) return null;
    return {
      id: bid,
      name: (cloud && cloud.name) || (meta && meta.name) || "Imported audio",
      audioURL: (cloud && cloud.audioURL) || (meta && meta.audioURL) || "",
      storagePath: (cloud && cloud.storagePath) || "",
    };
  }

  function populateBgPublishLibrarySelect() {
    var select = document.getElementById("bg-publish-library");
    if (!select) return;
    var items = mergedUserBackgroundMetas().filter(function (m) {
      return m && m.id;
    });
    if (!items.length) {
      select.innerHTML = '<option value="">No audio in My Audio yet</option>';
      return;
    }
    select.innerHTML = items
      .map(function (m) {
        return (
          '<option value="' +
          escapeHtml(m.id) +
          '">' +
          escapeHtml(m.name || "Imported audio") +
          "</option>"
        );
      })
      .join("");
  }

  function openBackgroundPublishModal() {
    if (!adminModeEnabled) return;
    var backdrop = document.getElementById("background-publish-backdrop");
    if (!backdrop) return;
    populateBgPublishCategorySelect();
    populateBgPublishLibrarySelect();
    var name = document.getElementById("bg-publish-name");
    var file = document.getElementById("bg-publish-file");
    var tier = document.getElementById("bg-publish-access-tier");
    var source = document.getElementById("bg-publish-source");
    if (name) name.value = "";
    if (file) file.value = "";
    if (tier) tier.value = "paid";
    if (source) source.value = "computer";
    syncBgPublishSourceUi();
    setBackgroundPublishMessage("", "");
    setStackedAdminModal(backdrop, isPremadeContentManagerOpen());
    backdrop.hidden = false;
  }

  function closeBackgroundPublishModal() {
    var backdrop = document.getElementById("background-publish-backdrop");
    if (backdrop) {
      backdrop.hidden = true;
      setStackedAdminModal(backdrop, false);
    }
    setBackgroundPublishMessage("", "");
  }

  function newBgCloudDocId() {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return "bg-cloud-" + crypto.randomUUID().toLowerCase();
    }
    return "bg-cloud-" + Math.random().toString(36).slice(2) + Date.now().toString(36);
  }

  function extensionForBackgroundUpload(fileOrBlob, filename) {
    var name = filename || (fileOrBlob && fileOrBlob.name) || "";
    var ext = (String(name).split(".").pop() || "").toLowerCase();
    var type = (fileOrBlob && fileOrBlob.type && String(fileOrBlob.type).toLowerCase()) || "";
    if (ext !== "mp3" && ext !== "m4a" && ext !== "wav") {
      if (type.indexOf("wav") >= 0) ext = "wav";
      else if (type.indexOf("mp4") >= 0 || type.indexOf("m4a") >= 0) ext = "m4a";
      else ext = "mp3";
    }
    return ext;
  }

  function uploadBackgroundCatalogFile(fileOrBlob, displayName, categoryID, accessTier, filename) {
    var docId = newBgCloudDocId();
    var ext = extensionForBackgroundUpload(fileOrBlob, filename);
    var storagePath =
      "backgroundCatalog/" + makeSafeBackgroundFilename(displayName) + "-" + docId.slice(-8) + "." + ext;
    var contentType = ext === "wav" ? "audio/wav" : ext === "m4a" ? "audio/mp4" : "audio/mpeg";
    var storageRef = firebase.storage().ref(storagePath);
    return storageRef
      .put(fileOrBlob, { contentType: contentType })
      .then(function (snap) {
        return snap.ref.getDownloadURL();
      })
      .then(function (downloadURL) {
        return backgroundCatalogCollection().doc(docId).set({
          name: displayName,
          categoryID: categoryID,
          accessTier: accessTier,
          audioURL: downloadURL,
          storagePath: storagePath,
          active: true,
          sortOrder: 0,
          createdAt: firebase.firestore.FieldValue.serverTimestamp(),
          createdBy: currentUser.uid,
        });
      });
  }

  function finishBackgroundPublish(displayName) {
    setBackgroundPublishMessage("Published to cloud catalog.", "success");
    setBackgroundsMessage('Published "' + displayName + '" to App Audio cloud catalog.', "success");
    if (document.getElementById("premade-content-manager-backdrop") && !document.getElementById("premade-content-manager-backdrop").hidden) {
      renderPremadeContentManager();
    }
    setTimeout(function () {
      closeBackgroundPublishModal();
    }, 600);
  }

  function publishBackgroundFromModal() {
    if (!adminModeEnabled) return;
    if (!currentUser) return;
    if (typeof firebase.storage !== "function") {
      setBackgroundPublishMessage("Firebase Storage is not loaded. Refresh and try again.", "error");
      return;
    }
    var displayName = ((document.getElementById("bg-publish-name").value || "").trim());
    var categoryID = (document.getElementById("bg-publish-category").value || "").trim() || "bg-ambient";
    var accessTierEl = document.getElementById("bg-publish-access-tier");
    var accessTier = accessTierEl && accessTierEl.value === "free" ? "free" : "paid";
    var sourceEl = document.getElementById("bg-publish-source");
    var fromLibrary = !!(sourceEl && sourceEl.value === "my-audio");
    if (!displayName) {
      setBackgroundPublishMessage("Display name is required.", "error");
      return;
    }
    if (!fromLibrary) {
      var fileInput = document.getElementById("bg-publish-file");
      var file = fileInput && fileInput.files && fileInput.files[0] ? fileInput.files[0] : null;
      if (!file) {
        setBackgroundPublishMessage("Choose an audio file to upload.", "error");
        return;
      }
      setBackgroundPublishMessage("Publishing (uploading to catalog storage)...", "");
      uploadBackgroundCatalogFile(file, displayName, categoryID, accessTier, file.name)
        .then(function () {
          finishBackgroundPublish(displayName);
        })
        .catch(function (e) {
          setBackgroundPublishMessage(e.message || "Could not publish background.", "error");
        });
      return;
    }
    var libraryEl = document.getElementById("bg-publish-library");
    var sourceId = libraryEl && libraryEl.value ? String(libraryEl.value).trim() : "";
    var picked = userBackgroundForPublish(sourceId);
    if (!picked) {
      setBackgroundPublishMessage("Choose a track from My Audio.", "error");
      return;
    }
    setBackgroundPublishMessage("Publishing from My Audio...", "");
    getUserBackgroundBlob(picked.id)
      .catch(function () {
        return null;
      })
      .then(function (blob) {
        if (blob) {
          return uploadBackgroundCatalogFile(blob, displayName, categoryID, accessTier, "");
        }
        return currentUser.getIdToken(true).then(function (token) {
          return backendRequest("/admin/publish-background", token, {
            name: displayName,
            categoryID: categoryID,
            accessTier: accessTier,
            sourceBackgroundId: picked.id,
          });
        });
      })
      .then(function () {
        finishBackgroundPublish(displayName);
      })
      .catch(function (e) {
        setBackgroundPublishMessage(e.message || "Could not publish background.", "error");
      });
  }

  function renderAdminCloudBackgroundsSection() {
    if (!adminModeEnabled) return "";
    var count = currentBackgroundCatalog.length;
    var intro =
      '<p class="app-muted" style="margin:0.5rem 0 0.65rem;font-size:0.88rem;line-height:1.45;">Cloud tracks in Firestore <code>backgroundCatalog</code>, grouped by category. Tap a category to expand.</p>';
    var header =
      '<div style="display:flex;align-items:center;justify-content:space-between;gap:0.5rem;flex-wrap:wrap;margin:0.5rem 0 0.65rem;">' +
      '<span class="app-muted" style="font-size:0.88rem;">Admin: cloud background catalog</span>' +
      '<button type="button" class="app-btn app-btn-secondary" id="btn-open-publish-background">Publish Background</button>' +
      "</div>";
    var cloudBody = "";
    if (!count) {
      cloudBody = '<p class="app-muted" style="margin:0.35rem 0 0;">No cloud backgrounds yet.</p>';
    } else {
      var groups = groupBackgroundsByCategory(currentBackgroundCatalog);
      cloudBody = renderPcmCategoryGroupedBackgrounds(groups, function (b) {
        return (
          '<div class="admin-cloud-bg-row" style="display:flex;align-items:center;gap:0.5rem;padding:0.45rem 0;border-bottom:1px solid var(--border-subtle,#e5e7eb);">' +
          '<div style="flex:1;min-width:0;"><strong>' +
          escapeHtml(b.name || "Background") +
          '</strong><br><span class="app-muted" style="font-size:0.82rem;">' +
          escapeHtml((b.accessTier || "free") === "paid" ? "Paid (Starter, Creator & Pro)" : "Free (all users)") +
          "</span></div>" +
          '<button type="button" class="app-btn app-btn-secondary" data-bg-action="edit" data-bg-id="' +
          escapeHtml(b.id) +
          '">Edit</button>' +
          '<button type="button" class="app-btn app-btn-secondary" data-bg-action="hide" data-bg-id="' +
          escapeHtml(b.id) +
          '">Hide</button>' +
          '<button type="button" class="app-btn app-btn-secondary" data-bg-action="delete" data-bg-id="' +
          escapeHtml(b.id) +
          '">Delete</button></div>'
        );
      });
    }
    var hiddenBody = "";
    if (currentHiddenBackgroundCatalog.length) {
      hiddenBody =
        '<details style="margin-top:0.75rem;"><summary style="cursor:pointer;">Hidden (' +
        currentHiddenBackgroundCatalog.length +
        ")</summary>" +
        currentHiddenBackgroundCatalog
          .map(function (b) {
            return (
              '<div class="admin-cloud-bg-row" style="display:flex;align-items:center;gap:0.5rem;padding:0.45rem 0;">' +
              '<div style="flex:1;min-width:0;"><strong>' +
              escapeHtml(b.name || "Background") +
              '</strong></div>' +
              '<button type="button" class="app-btn app-btn-secondary" data-bg-action="restore" data-bg-id="' +
              escapeHtml(b.id) +
              '">Restore</button>' +
              '<button type="button" class="app-btn app-btn-secondary" data-bg-action="delete" data-bg-id="' +
              escapeHtml(b.id) +
              '">Delete</button></div>'
            );
          })
          .join("") +
        "</details>";
    }
    return (
      '<details class="admin-cloud-bg-panel" style="margin:0 0 1rem;padding:0.75rem;border:1px solid var(--border-subtle,#e5e7eb);border-radius:0.6rem;">' +
      '<summary style="cursor:pointer;font-weight:600;">Cloud backgrounds (' +
      count +
      ")</summary>" +
      intro +
      header +
      cloudBody +
      hiddenBody +
      "</details>"
    );
  }

  function findCloudBackground(backgroundId) {
    var id = canonicalBackgroundId(backgroundId);
    return (
      currentBackgroundCatalog.find(function (b) {
        return b.id === id;
      }) ||
      currentHiddenBackgroundCatalog.find(function (b) {
        return b.id === id;
      }) ||
      null
    );
  }

  function setBackgroundEditMessage(text, kind) {
    postScreenMessage("background-edit-message", text, kind);
  }

  function openEditBackgroundModal(track) {
    if (!adminModeEnabled || !track) return;
    editingBackgroundId = track.id;
    var backdrop = document.getElementById("background-edit-backdrop");
    var nameEl = document.getElementById("background-edit-name");
    var categoryEl = document.getElementById("background-edit-category");
    var accessEl = document.getElementById("background-edit-access-tier");
    if (!backdrop || !nameEl || !categoryEl || !accessEl) return;
    categoryEl.innerHTML = allBackgroundCategoriesForAdmin()
      .map(function (id) {
        var selected = id === (track.categoryID || "") ? " selected" : "";
        return (
          '<option value="' +
          escapeHtml(id) +
          '"' +
          selected +
          ">" +
          escapeHtml(backgroundCategoryDisplayName(id)) +
          "</option>"
        );
      })
      .join("");
    nameEl.value = track.name || "";
    categoryEl.value = track.categoryID || "bg-ambient";
    accessEl.value = track.accessTier === "free" ? "free" : "paid";
    setBackgroundEditMessage("", "");
    backdrop.hidden = false;
  }

  function closeEditBackgroundModal() {
    var backdrop = document.getElementById("background-edit-backdrop");
    if (backdrop) backdrop.hidden = true;
    editingBackgroundId = null;
    setBackgroundEditMessage("", "");
  }

  function saveBackgroundEdits() {
    if (!adminModeEnabled || !editingBackgroundId || !currentUser) return;
    var name = ((document.getElementById("background-edit-name").value || "").trim());
    var categoryID =
      ((document.getElementById("background-edit-category").value || "").trim()) || "bg-ambient";
    var accessEl = document.getElementById("background-edit-access-tier");
    var accessTier = accessEl && accessEl.value === "free" ? "free" : "paid";
    if (!name) {
      setBackgroundEditMessage("Name is required.", "error");
      return;
    }
    setBackgroundEditMessage("Saving...", "");
    backgroundCatalogCollection()
      .doc(editingBackgroundId)
      .set(
        {
          name: name,
          categoryID: categoryID,
          accessTier: accessTier,
          updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      )
      .then(function () {
        closeEditBackgroundModal();
        setBackgroundsMessage('Updated "' + name + '".', "success");
      })
      .catch(function (e) {
        setBackgroundEditMessage((e && e.message) || "Could not save that background.", "error");
      });
  }

  function setBackgroundActive(backgroundId, active) {
    if (!adminModeEnabled || !backgroundId) return;
    backgroundCatalogCollection()
      .doc(backgroundId)
      .set(
        {
          active: active,
          updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      )
      .catch(function (e) {
        setBackgroundsMessage((e && e.message) || "Could not update that background.", "error");
      });
  }

  function deleteCloudBackground(track) {
    if (!adminModeEnabled || !track) return;
    var removal = backgroundCatalogCollection().doc(track.id).delete();
    if (track.storagePath) {
      removal = firebase
        .storage()
        .ref(track.storagePath)
        .delete()
        .catch(function () {})
        .then(function () {
          return backgroundCatalogCollection().doc(track.id).delete();
        });
    }
    removal.catch(function (e) {
      setBackgroundsMessage((e && e.message) || "Could not delete that background.", "error");
    });
  }

  function bindAdminCloudBackgroundActions(scopeRoot) {
    if (!scopeRoot) return;
    var btn = scopeRoot.querySelector("#btn-open-publish-background");
    if (btn) {
      btn.addEventListener("click", function () {
        if (!adminModeEnabled) return;
        openBackgroundPublishModal();
      });
    }
    scopeRoot.querySelectorAll("[data-bg-action]").forEach(function (el) {
      el.addEventListener("click", function () {
        if (!adminModeEnabled) return;
        var action = el.getAttribute("data-bg-action");
        var track = findCloudBackground(el.getAttribute("data-bg-id"));
        if (!track) return;
        if (action === "edit") {
          openEditBackgroundModal(track);
          return;
        }
        if (action === "hide") {
          if (window.confirm('Hide "' + (track.name || "this track") + '" from the libraries?')) {
            setBackgroundActive(track.id, false);
          }
          return;
        }
        if (action === "restore") {
          setBackgroundActive(track.id, true);
          return;
        }
        if (action === "delete") {
          if (
            window.confirm(
              'Delete "' + (track.name || "this track") + '"? This removes it for everyone.'
            )
          ) {
            deleteCloudBackground(track);
          }
        }
      });
    });
  }

  function premadeSourceScriptStatus(scriptId) {
    var sid = (scriptId && String(scriptId).trim()) || "";
    if (!sid) return "draft";
    if (
      currentHiddenPremade.some(function (p) {
        return (p.sourceScriptID || "") === sid;
      })
    ) {
      return "hidden";
    }
    if (
      currentPremade.some(function (p) {
        return (p.sourceScriptID || "") === sid && p.active !== false;
      })
    ) {
      return "published";
    }
    return "draft";
  }

  function formatFirestoreDateLabel(ts) {
    if (!ts) return "";
    try {
      var d = typeof ts.toDate === "function" ? ts.toDate() : ts.seconds ? new Date(ts.seconds * 1000) : null;
      return d ? d.toLocaleString() : "";
    } catch (_e) {
      return "";
    }
  }

  function premadeCategorySortIndex(categoryId) {
    var cid = (categoryId && String(categoryId).trim()) || "__other__";
    var idx = PREMADE_LIBRARY_CATEGORY_ORDER.findIndex(function (c) {
      return c.id === cid;
    });
    return idx >= 0 ? idx : 9999;
  }

  function groupPremadesByCategory(items, getCategoryId) {
    var buckets = {};
    (items || []).forEach(function (item) {
      var cid = (getCategoryId(item) || "").trim() || "__other__";
      if (!buckets[cid]) buckets[cid] = [];
      buckets[cid].push(item);
    });
    var keys = Object.keys(buckets).sort(function (a, b) {
      var da = premadeCategorySortIndex(a);
      var db = premadeCategorySortIndex(b);
      if (da !== db) return da - db;
      return premadeLibraryCategoryDisplayName(a).localeCompare(premadeLibraryCategoryDisplayName(b));
    });
    return keys.map(function (cid) {
      return {
        categoryId: cid,
        categoryName: premadeLibraryCategoryDisplayName(cid),
        items: buckets[cid].slice().sort(function (a, b) {
          var at = (a && a.title) || "";
          var bt = (b && b.title) || "";
          return at.localeCompare(bt, undefined, { sensitivity: "base" });
        }),
      };
    });
  }

  function pcmPremadeRowHtml(title, metaHtml, actionsHtml) {
    return (
      '<div class="pcm-row" style="display:flex;align-items:center;gap:0.5rem;padding:0.55rem 0;border-bottom:1px solid var(--border-subtle,#e5e7eb);">' +
      '<div style="flex:1;min-width:0;"><strong>' +
      escapeHtml(title || "Untitled") +
      '</strong><br><span class="app-muted" style="font-size:0.82rem;">' +
      metaHtml +
      "</span></div>" +
      (actionsHtml || "") +
      "</div>"
    );
  }

  function renderPcmCategoryGroupedPremades(groups, rowBuilder) {
    if (!groups.length) {
      return '<p class="app-muted" style="margin:0;">None.</p>';
    }
    return groups
      .map(function (g) {
        return (
          '<details class="pcm-category-collapse" style="margin:0 0 0.55rem;border:1px solid var(--border-subtle,#e5e7eb);border-radius:0.5rem;padding:0.35rem 0.65rem;">' +
          '<summary style="cursor:pointer;font-weight:600;padding:0.2rem 0;">' +
          escapeHtml(g.categoryName) +
          ' <span class="app-muted" style="font-size:0.82rem;font-weight:400;">(' +
          g.items.length +
          ")</span></summary>" +
          '<div style="margin-top:0.35rem;">' +
          g.items.map(rowBuilder).join("") +
          "</div></details>"
        );
      })
      .join("");
  }

  function backgroundCategorySortIndex(categoryId) {
    var cid = (categoryId && String(categoryId).trim()) || "__other__";
    var idx = backgroundCategoryOrder.indexOf(cid);
    return idx >= 0 ? idx : 9999;
  }

  function groupBackgroundsByCategory(items) {
    var buckets = {};
    (items || []).forEach(function (item) {
      var cid = normalizedBackgroundBrowseCategoryID(item.categoryID) || "__other__";
      if (!buckets[cid]) buckets[cid] = [];
      buckets[cid].push(item);
    });
    var keys = Object.keys(buckets).sort(function (a, b) {
      var da = backgroundCategorySortIndex(a);
      var db = backgroundCategorySortIndex(b);
      if (da !== db) return da - db;
      return backgroundCategoryDisplayName(a).localeCompare(backgroundCategoryDisplayName(b));
    });
    return keys.map(function (cid) {
      return {
        categoryId: cid,
        categoryName: backgroundCategoryDisplayName(cid),
        items: buckets[cid].slice().sort(function (a, b) {
          return String(a.name || "").localeCompare(String(b.name || ""), undefined, { sensitivity: "base" });
        }),
      };
    });
  }

  function renderPcmCategoryGroupedBackgrounds(groups, rowBuilder) {
    return renderPcmCategoryGroupedPremades(groups, rowBuilder);
  }

  function renderPremadeContentManagerPremadeTab(body) {
    var live = sortPremadeByCreatedAtDesc(currentPremade);
    var liveGroups = groupPremadesByCategory(live, function (p) {
      return p.categoryID;
    });
    var liveRows = renderPcmCategoryGroupedPremades(liveGroups, function (p) {
      return pcmPremadeRowHtml(
        p.title,
        escapeHtml((p.accessTier || "paid") === "free" ? "Free (all users)" : "Paid (Starter, Creator & Pro)"),
        '<button type="button" class="app-btn app-btn-secondary" data-pcm-download-premade="' +
          escapeHtml(p.id) +
          '" title="Download audio file to this computer"' +
          (p.audioURL && String(p.audioURL).trim() ? "" : " disabled") +
          ">Download</button>" +
          '<button type="button" class="app-btn app-btn-secondary" data-pcm-hide-premade="' +
          escapeHtml(p.id) +
          '">Hide</button>'
      );
    });
    var hiddenBlock = renderHiddenPremadesAdminSection();
    var publishedBlock = live.length
      ? '<details class="admin-published-premades-panel" style="margin:0 0 1rem;padding:0.75rem;border:1px solid var(--border-subtle,#e5e7eb);border-radius:0.6rem;">' +
        '<summary style="cursor:pointer;font-weight:600;">Published (Cloud) (' +
        live.length +
        ")</summary>" +
        '<p class="app-muted" style="margin:0.5rem 0 0.65rem;font-size:0.88rem;">Tap a category to expand. Hide removes from App Library.</p>' +
        liveRows +
        "</details>"
      : '<p class="app-muted" style="margin:0 0 0.85rem;">No published cloud premades yet.</p>';
    body.innerHTML = publishedBlock + hiddenBlock;
    bindHiddenPremadeAdminActions(body);
    bindPremadeContentManagerBodyActions();
  }

  function renderPremadeContentManager() {
    var body = document.getElementById("pcm-body");
    if (!body) return;
    document.querySelectorAll(".pcm-tab-btn").forEach(function (btn) {
      var tab = btn.getAttribute("data-pcm-tab");
      var active = tab === premadeContentManagerTab;
      btn.setAttribute("aria-selected", active ? "true" : "false");
      btn.classList.toggle("is-active", active);
    });
    if (premadeContentManagerTab === "working") {
      var withAudio = currentScripts
        .filter(function (s) {
          return !!(s.audioURL && String(s.audioURL).trim());
        })
        .slice()
        .sort(function (a, b) {
          var at = a.createdAt && typeof a.createdAt.toMillis === "function" ? a.createdAt.toMillis() : 0;
          var bt = b.createdAt && typeof b.createdAt.toMillis === "function" ? b.createdAt.toMillis() : 0;
          return bt - at;
        });
      if (!withAudio.length) {
        body.innerHTML =
          '<p class="app-muted">No scripts with generated audio yet. Create and generate audio in My Library, then publish here.</p>';
      } else {
        body.innerHTML =
          '<p class="app-muted" style="margin:0 0 0.65rem;">Scripts with audio from your library. Publish to add them to the cloud App Library.</p>' +
          withAudio
            .map(function (s) {
              var status = premadeSourceScriptStatus(s.id);
              var statusHtml =
                status === "published"
                  ? '<span class="app-muted" style="color:#15803d;">Published</span>'
                  : status === "hidden"
                    ? '<span class="app-muted" style="color:#c2410c;">Hidden</span>'
                    : "";
              var publishBtn =
                status === "draft"
                  ? '<button type="button" class="app-btn app-btn-primary" data-pcm-publish-script="' +
                    escapeHtml(s.id) +
                    '">Publish</button>'
                  : "";
              var downloadBtn =
                '<button type="button" class="app-btn app-btn-secondary" data-pcm-download-script="' +
                escapeHtml(s.id) +
                '" title="Download audio file to this computer">Download</button>';
              return (
                '<div class="pcm-row" style="display:flex;align-items:center;gap:0.5rem;padding:0.55rem 0;border-bottom:1px solid var(--border-subtle,#e5e7eb);">' +
                '<div style="flex:1;min-width:0;"><strong>' +
                escapeHtml(s.title || "Untitled") +
                '</strong><br><span class="app-muted" style="font-size:0.82rem;">' +
                escapeHtml(formatFirestoreDateLabel(s.createdAt)) +
                "</span></div>" +
                statusHtml +
                downloadBtn +
                publishBtn +
                "</div>"
              );
            })
            .join("");
      }
    } else if (premadeContentManagerTab === "premade") {
      renderPremadeContentManagerPremadeTab(body);
      return;
    } else if (premadeContentManagerTab === "backgrounds") {
      body.innerHTML =
        '<div class="pcm-bg-publish-row" style="margin:0 0 0.75rem;">' +
        '<button type="button" class="app-btn app-btn-primary" data-pcm-open-bg-publish>Publish Background</button>' +
        "</div>" +
        renderAdminCloudBackgroundsSection();
      bindAdminCloudBackgroundActions(body);
    } else {
      body.innerHTML = renderCatalogCategoriesAdminSection();
      bindCatalogCategoriesAdminActions(body);
    }
    bindPremadeContentManagerBodyActions();
  }

  function renderCatalogCategoriesAdminSection() {
    var builtInPremade = PREMADE_LIBRARY_CATEGORY_ORDER.map(function (c) {
      return (
        '<li class="app-muted" style="margin:0.25rem 0;">' +
        escapeHtml(c.name) +
        ' <code style="font-size:0.78rem;">' +
        escapeHtml(c.id) +
        "</code> (built-in)</li>"
      );
    }).join("");
    var builtInBg = backgroundCategoryOrder
      .map(function (id) {
        return (
          '<li class="app-muted" style="margin:0.25rem 0;">' +
          escapeHtml(backgroundCategoryDisplayName(id)) +
          ' <code style="font-size:0.78rem;">' +
          escapeHtml(id) +
          "</code> (built-in)</li>"
        );
      })
      .join("");
    var cloudRows = currentCatalogCategories
      .map(function (c) {
        return (
          '<div class="pcm-row" style="display:flex;align-items:center;gap:0.5rem;padding:0.55rem 0;border-bottom:1px solid var(--border-subtle,#e5e7eb);">' +
          '<div style="flex:1;min-width:0;"><strong>' +
          escapeHtml(c.name) +
          '</strong><br><span class="app-muted" style="font-size:0.82rem;">' +
          escapeHtml(c.kind === "background" ? "App Audio" : "App Library") +
          " · " +
          escapeHtml(c.id) +
          " · " +
          escapeHtml(c.accessTier === "paid" ? "Paid" : "Free") +
          "</span></div>" +
          '<button type="button" class="app-btn app-btn-secondary" data-pcm-deactivate-category="' +
          escapeHtml(c.id) +
          '">Deactivate</button>' +
          "</div>"
        );
      })
      .join("");
    return (
      '<p class="app-muted" style="margin:0 0 0.65rem;">Create browse categories in Firestore <code>catalogCategories</code> — no app update required. Paid categories are visible to Starter, Creator, and Pro subscribers.</p>' +
      '<div class="app-empty-hint" style="margin:0 0 0.85rem;padding:0.75rem;">' +
      '<div style="font-weight:700;margin-bottom:0.35rem;">New category</div>' +
      '<label for="pcm-cat-kind">Type</label>' +
      '<select id="pcm-cat-kind"><option value="premade">Premade (App Library)</option><option value="background">Background (App Audio)</option></select>' +
      '<label for="pcm-cat-name">Display name</label>' +
      '<input id="pcm-cat-name" type="text" maxlength="80" placeholder="e.g. Sleep Sounds">' +
      '<label for="pcm-cat-id">Category ID</label>' +
      '<input id="pcm-cat-id" type="text" maxlength="64" placeholder="auto-generated from name">' +
      '<label for="pcm-cat-access">Who can browse</label>' +
      '<select id="pcm-cat-access"><option value="paid" selected>Paid (Starter, Creator &amp; Pro)</option><option value="free">Free (all users)</option></select>' +
      '<label for="pcm-cat-sort">Sort order</label>' +
      '<input id="pcm-cat-sort" type="number" min="0" max="9999" value="1000" style="max-width:8rem;">' +
      '<div id="pcm-cat-message" class="app-inline-msg" role="status" aria-live="polite" style="margin-top:0.45rem;"></div>' +
      '<button type="button" class="app-btn app-btn-primary" id="pcm-cat-create" style="margin-top:0.45rem;">Create Category</button>' +
      "</div>" +
      '<details style="margin:0 0 0.75rem;"><summary class="app-muted" style="cursor:pointer;">Built-in categories (read-only)</summary>' +
      '<div style="margin-top:0.45rem;"><div style="font-weight:600;margin-bottom:0.2rem;">Premade</div><ul style="margin:0 0 0.55rem 1.1rem;padding:0;">' +
      builtInPremade +
      '</ul><div style="font-weight:600;margin-bottom:0.2rem;">Backgrounds</div><ul style="margin:0 0 0 1.1rem;padding:0;">' +
      builtInBg +
      "</ul></div></details>" +
      (cloudRows
        ? '<div style="font-weight:600;margin:0.35rem 0 0.25rem;">Cloud categories</div>' + cloudRows
        : '<p class="app-muted">No cloud categories yet.</p>')
    );
  }

  function bindCatalogCategoriesAdminActions(body) {
    if (!body) return;
    var nameInput = document.getElementById("pcm-cat-name");
    var idInput = document.getElementById("pcm-cat-id");
    var idTouched = false;
    if (nameInput && idInput) {
      nameInput.addEventListener("input", function () {
        if (idTouched) return;
        var kindEl = document.getElementById("pcm-cat-kind");
        var kind = kindEl && kindEl.value === "background" ? "background" : "premade";
        idInput.value = slugifyCatalogCategoryID(nameInput.value, kind);
      });
      idInput.addEventListener("input", function () {
        idTouched = true;
      });
      var kindEl = document.getElementById("pcm-cat-kind");
      if (kindEl) {
        kindEl.addEventListener("change", function () {
          if (!idTouched) {
            idInput.value = slugifyCatalogCategoryID(nameInput.value, kindEl.value === "background" ? "background" : "premade");
          }
        });
      }
    }
    var createBtn = document.getElementById("pcm-cat-create");
    if (createBtn) {
      createBtn.addEventListener("click", function () {
        if (!adminModeEnabled || !currentUser) return;
        var kindEl = document.getElementById("pcm-cat-kind");
        var accessEl = document.getElementById("pcm-cat-access");
        var sortEl = document.getElementById("pcm-cat-sort");
        var kind = kindEl && kindEl.value === "background" ? "background" : "premade";
        var name = nameInput ? String(nameInput.value || "").trim() : "";
        var id = idInput ? String(idInput.value || "").trim().toLowerCase() : "";
        if (!name) {
          postScreenMessage("pcm-cat-message", "Enter a display name.", "error");
          return;
        }
        if (!id || id.length < 2) {
          postScreenMessage("pcm-cat-message", "Category ID is too short.", "error");
          return;
        }
        if (kind === "premade" && PREMADE_LIBRARY_CATEGORY_ORDER.some(function (c) { return c.id === id; })) {
          postScreenMessage("pcm-cat-message", "That ID matches a built-in premade category.", "error");
          return;
        }
        if (kind === "background" && backgroundCategoryOrder.indexOf(id) >= 0) {
          postScreenMessage("pcm-cat-message", "That ID matches a built-in background category.", "error");
          return;
        }
        createBtn.disabled = true;
        var payload = {
          kind: kind,
          name: name,
          sortOrder: sortEl ? Number(sortEl.value) || 1000 : 1000,
          accessTier: accessEl && accessEl.value === "free" ? "free" : "paid",
          active: true,
          createdAt: firebase.firestore.FieldValue.serverTimestamp(),
          createdBy: currentUser.uid,
        };
        catalogCategoriesCollection()
          .doc(id)
          .set(payload, { merge: true })
          .then(function () {
            postScreenMessage("pcm-cat-message", "Category created.", "success");
            showAppBanner("Category created", '"' + name + '" is live in the catalog.', "success", { duration: 5000 });
            if (nameInput) nameInput.value = "";
            if (idInput) {
              idInput.value = "";
              idTouched = false;
            }
            renderPremadeContentManager();
          })
          .catch(function (e) {
            postScreenMessage("pcm-cat-message", e.message || "Could not create category.", "error");
          })
          .finally(function () {
            createBtn.disabled = false;
          });
      });
    }
    body.querySelectorAll("[data-pcm-deactivate-category]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (!adminModeEnabled) return;
        var cid = btn.getAttribute("data-pcm-deactivate-category");
        if (!cid) return;
        if (!window.confirm('Deactivate category "' + cid + '"?\n\nIt will disappear from browse lists. Existing published items keep their category ID.')) {
          return;
        }
        btn.disabled = true;
        catalogCategoriesCollection()
          .doc(cid)
          .set({ active: false }, { merge: true })
          .then(function () {
            showAppBanner("Category deactivated", cid + " hidden from browse.", "success", { duration: 5000 });
            renderPremadeContentManager();
          })
          .catch(function (e) {
            showAppBanner("Deactivate failed", e.message || "Could not deactivate.", "error", { duration: 7000 });
          })
          .finally(function () {
            btn.disabled = false;
          });
      });
    });
  }

  function bindPremadeContentManagerBodyActions() {
    var body = document.getElementById("pcm-body");
    if (!body) return;
    body.querySelectorAll("[data-pcm-open-bg-publish]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (!adminModeEnabled) return;
        openBackgroundPublishModal();
      });
    });
    body.querySelectorAll("[data-pcm-publish-script]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (!adminModeEnabled) return;
        openPublishPremadeModal(btn.getAttribute("data-pcm-publish-script"));
      });
    });
    body.querySelectorAll("[data-pcm-download-script]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (!adminModeEnabled) return;
        var sid = btn.getAttribute("data-pcm-download-script");
        var script = currentScripts.find(function (s) {
          return s.id === sid;
        });
        if (!script) return;
        runAdminAudioFileDownload(btn, script.audioURL, script.title);
      });
    });
    body.querySelectorAll("[data-pcm-download-premade]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (!adminModeEnabled) return;
        var pid = btn.getAttribute("data-pcm-download-premade");
        var premade = currentPremade.find(function (x) {
          return x.id === pid;
        });
        if (!premade) return;
        runAdminAudioFileDownload(btn, premade.audioURL, premade.title);
      });
    });
    body.querySelectorAll("[data-pcm-hide-premade]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (!adminModeEnabled) return;
        var pid = btn.getAttribute("data-pcm-hide-premade");
        var premade = currentPremade.find(function (x) {
          return x.id === pid;
        });
        var title = (premade && premade.title) || "this premade";
        if (
          !window.confirm(
            'Hide "' + title + '" from the App Library?\n\nYou can restore it later from Hidden premades.'
          )
        ) {
          return;
        }
        btn.disabled = true;
        hidePremadeById(pid)
          .then(function () {
            showAppBanner("Premade hidden", '"' + title + '" removed from App Library.', "success", { duration: 5000 });
            renderPremadeContentManager();
            if (activeAdminTab === "library") renderPremade();
          })
          .catch(function (e) {
            showAppBanner("Hide failed", e.message || "Could not hide premade.", "error", { duration: 7000 });
          })
          .finally(function () {
            btn.disabled = false;
          });
      });
    });
  }

  function openPremadeContentManager(tab) {
    if (!adminModeEnabled) return;
    premadeContentManagerTab = tab || premadeContentManagerTab || "working";
    var backdrop = document.getElementById("premade-content-manager-backdrop");
    if (!backdrop) return;
    closeAccountModal();
    backdrop.hidden = false;
    renderPremadeContentManager();
  }

  function closePremadeContentManager() {
    var backdrop = document.getElementById("premade-content-manager-backdrop");
    if (backdrop) backdrop.hidden = true;
  }

  function publishPremadeFromModal() {
    if (publishInFlight) return;
    if (!adminModeEnabled) return;
    if (!currentUser) return;
    if (typeof firebase.storage !== "function") {
      setPublishPremadeMessage("Firebase Storage is not loaded. Refresh and try again.", "error");
      return;
    }
    var s = selectedPublishScript();
    if (!s) {
      setPublishPremadeMessage("Choose a script with audio first.", "error");
      return;
    }
    if (premadeSourceScriptStatus(s.id) === "published") {
      setPublishPremadeMessage("Already published. This script is in the App Library.", "error");
      setPublishFormLocked(false);
      return;
    }
    var title = ((document.getElementById("publish-title").value || "").trim() || s.title || "Premade Script");
    var description = (document.getElementById("publish-description").value || "").trim();
    var categoryID = (document.getElementById("publish-category").value || "").trim() || "confidence";
    var scriptText = (document.getElementById("publish-script-text").value || "").trim() || s.text || "";
    var accessTierEl = document.getElementById("publish-access-tier");
    var accessTier = accessTierEl && accessTierEl.value === "free" ? "free" : "paid";
    var audioURL = (s.audioURL || "").trim();
    if (!audioURL) {
      setPublishPremadeMessage("Selected script has no audio URL.", "error");
      return;
    }
    publishInFlight = true;
    setPublishFormLocked(true);
    setPublishPremadeMessage("Publishing to App Library…", "");
    currentUser
      .getIdToken(true)
      .then(function (token) {
        return backendRequest("/admin/publish-premade", token, {
          sourceScriptID: s.id,
          title: title,
          categoryID: categoryID,
          description: description,
          scriptText: scriptText,
          accessTier: accessTier,
          includeScriptText: true,
          voiceID: (s.voiceID && String(s.voiceID).trim()) || "",
          backgroundID: (s.backgroundID && String(s.backgroundID).trim()) || "",
          audioURL: audioURL,
        });
      })
      .then(function (result) {
        if (!result || result.ok !== true) {
          throw new Error((result && result.error) || "Could not publish premade.");
        }
        var publishedTitle = (result.title && String(result.title).trim()) || title;
        var already = result.alreadyPublished === true;
        publishInFlight = false;
        setPublishFormLocked(false);
        closePublishPremadeModal();
        showAppBanner(
          already ? "Already published" : "Published",
          '"' + publishedTitle + '" is in the App Library.',
          "success",
          { duration: 5000 }
        );
        setPremadeMessage(
          (already ? "Already published" : "Published") + ' "' + publishedTitle + '" to App Library.',
          "success"
        );
        var pcmOpen = document.getElementById("premade-content-manager-backdrop");
        if (pcmOpen && !pcmOpen.hidden) renderPremadeContentManager();
      })
      .catch(function (e) {
        publishInFlight = false;
        setPublishFormLocked(false);
        var msg = e && e.message ? e.message : "Could not publish premade.";
        if (isNetworkFetchFailure(e)) {
          msg = networkFetchErrorMessage("publish request");
        }
        setPublishPremadeMessage(msg, "error");
      });
  }

  function setEditPremadeMessage(text, kind) {
    postScreenMessage("premade-edit-message", text, kind);
  }

  function openEditPremadeModal(premade) {
    if (!premade) return;
    if (!adminModeEnabled) return;
    editingPremadeId = premade.id;
    var backdrop = document.getElementById("premade-edit-backdrop");
    var title = document.getElementById("premade-edit-title");
    var category = document.getElementById("premade-edit-category");
    var accessTier = document.getElementById("premade-edit-access-tier");
    var desc = document.getElementById("premade-edit-description");
    var text = document.getElementById("premade-edit-text");
    var createdAtEl = document.getElementById("premade-edit-created-at");
    var sourceScriptEl = document.getElementById("premade-edit-source-script-id");
    var publisherEl = document.getElementById("premade-edit-publisher");
    if (!backdrop || !title || !category || !desc || !text) return;
    category.innerHTML = allPremadeLibraryCategoriesForAdmin()
      .map(function (c) {
        var selected = c.id === (premade.categoryID || "") ? " selected" : "";
        return '<option value="' + escapeHtml(c.id) + '"' + selected + ">" + escapeHtml(c.name) + "</option>";
      })
      .join("");
    title.value = premade.title || "";
    category.value = premade.categoryID || "confidence";
    if (accessTier) accessTier.value = premade.accessTier === "paid" ? "paid" : "free";
    desc.value = premade.description || "";
    text.value = resolvePremadeScriptText(premade);
    if (createdAtEl) createdAtEl.textContent = formatDate(premade.createdAt);
    if (sourceScriptEl) sourceScriptEl.textContent = premade.sourceScriptID || "-";
    if (publisherEl) {
      var publisherText =
        premade.createdByName ||
        premade.createdByEmail ||
        premade.createdByUID ||
        "Unknown";
      publisherEl.textContent = publisherText;
    }
    setEditPremadeMessage("", "");
    backdrop.hidden = false;
  }

  function closeEditPremadeModal() {
    var backdrop = document.getElementById("premade-edit-backdrop");
    if (backdrop) backdrop.hidden = true;
    editingPremadeId = null;
    setEditPremadeMessage("", "");
  }

  function savePremadeEdits() {
    if (!adminModeEnabled) return;
    if (!editingPremadeId) return;
    var title = ((document.getElementById("premade-edit-title").value || "").trim());
    var categoryID = ((document.getElementById("premade-edit-category").value || "").trim() || "confidence");
    var accessTierEl = document.getElementById("premade-edit-access-tier");
    var accessTier = accessTierEl && accessTierEl.value === "free" ? "free" : "paid";
    var description = ((document.getElementById("premade-edit-description").value || "").trim());
    var scriptText = ((document.getElementById("premade-edit-text").value || "").trim());
    if (!title) {
      setEditPremadeMessage("Title is required.", "error");
      return;
    }
    setEditPremadeMessage("Saving...", "");
    premadeCollection()
      .doc(editingPremadeId)
      .set(
        {
          title: title,
          categoryID: categoryID,
          accessTier: accessTier,
          description: description,
          scriptText: scriptText,
          updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      )
      .then(function () {
        setPremadeMessage("Premade updated.", "success");
        closeEditPremadeModal();
      })
      .catch(function (e) {
        setEditPremadeMessage(e.message || "Could not save changes.", "error");
      });
  }

  function storagePathFromPremadeDownloadURL(urlString) {
    if (!urlString) return "";
    try {
      var path = new URL(urlString).pathname || "";
      var marker = "/o/";
      var idx = path.indexOf(marker);
      if (idx < 0) return "";
      return decodeURIComponent(path.slice(idx + marker.length));
    } catch (_e) {
      return "";
    }
  }

  function hidePremadeById(premadeId) {
    return premadeCollection()
      .doc(premadeId)
      .set(
        {
          active: false,
          hiddenAt: firebase.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
  }

  function restorePremadeById(premadeId) {
    return premadeCollection()
      .doc(premadeId)
      .set(
        {
          active: true,
          hiddenAt: firebase.firestore.FieldValue.delete(),
        },
        { merge: true }
      );
  }

  function deletePremadeStorageIfPresent(premade) {
    if (!premade) return Promise.resolve();
    var path =
      (premade.storagePath && String(premade.storagePath).trim()) ||
      storagePathFromPremadeDownloadURL(premade.audioURL);
    if (!path || typeof firebase.storage !== "function") return Promise.resolve();
    return firebase.storage().ref(path).delete().catch(function () {
      return null;
    });
  }

  function deletePremadePermanentlyById(premadeId) {
    var premade = currentHiddenPremade.find(function (x) {
      return x.id === premadeId;
    });
    return deletePremadeStorageIfPresent(premade).then(function () {
      return premadeCollection().doc(premadeId).delete();
    });
  }

  function unpublishPremade() {
    if (!adminModeEnabled) return;
    if (!editingPremadeId) return;
    var premade = currentPremade.find(function (x) {
      return x.id === editingPremadeId;
    });
    if (
      !window.confirm(
        'Hide "' +
          ((premade && premade.title) || "this premade") +
          '" from the App Library?\n\nYou can restore it later from Hidden premades.'
      )
    ) {
      return;
    }
    setEditPremadeMessage("Hiding...", "");
    hidePremadeById(editingPremadeId)
      .then(function () {
        setPremadeMessage("Premade hidden from App Library.", "success");
        closeEditPremadeModal();
      })
      .catch(function (e) {
        setEditPremadeMessage(e.message || "Could not hide premade.", "error");
      });
  }

  function readPrefResumeAdmin() {
    try {
      return localStorage.getItem(PREF_RESUME_ADMIN_KEY) !== "0";
    } catch (_e) {
      return true;
    }
  }

  function syncAccountPreferencesForm() {
    var resumeCb = document.getElementById("pref-resume-last-screen");
    if (resumeCb) resumeCb.checked = readPrefResumeAdmin();
    var autoPlayCb = document.getElementById("pref-auto-play-next");
    if (autoPlayCb) autoPlayCb.checked = readPrefAutoPlay();
    syncListenShortcutPreferenceUi();
    var libMy = document.getElementById("pref-library-sub-my");
    var libApp = document.getElementById("pref-library-sub-app");
    if (libMy && libApp) {
      try {
        var sub = localStorage.getItem(PREF_LIBRARY_SUB_KEY) || "my-library";
        libMy.checked = sub !== "app-library";
        libApp.checked = sub === "app-library";
      } catch (_e2) {
        libMy.checked = true;
        libApp.checked = false;
      }
    }
    var adminModeCb = document.getElementById("pref-admin-mode");
    if (adminModeCb) {
      adminModeCb.checked = adminModeEnabled;
    }
    var theme = readAppTheme();
    var thSys = document.getElementById("pref-theme-system");
    var thDark = document.getElementById("pref-theme-dark");
    var thLight = document.getElementById("pref-theme-light");
    if (thSys && thDark && thLight) {
      thSys.checked = theme === "system";
      thDark.checked = theme === "dark";
      thLight.checked = theme === "light";
    }
    syncAccountDefaultMediaLabels();
  }

  function syncAccountDefaultMediaLabels() {
    var vEl = document.getElementById("account-pref-default-voice-display");
    var bEl = document.getElementById("account-pref-default-background-display");
    if (vEl) vEl.textContent = voiceNameById(selectedVoiceId);
    if (bEl) bEl.textContent = backgroundNameById(selectedBackgroundId);
    var paid = isWebPaidTierForAI();
    ["account-pref-pick-default-voice", "account-pref-pick-default-background"].forEach(function (id) {
      var btn = document.getElementById(id);
      if (!btn) return;
      btn.hidden = !paid;
      btn.disabled = !paid;
      btn.title = paid ? "" : "Starter or Creator required";
    });
  }

  function setAccountModalTab(tab) {
    var ids = ["settings", "preferences", "privacy"];
    var chosen = ids.indexOf(tab) >= 0 ? tab : "settings";
    ids.forEach(function (id) {
      var panel = document.getElementById("account-tab-" + id);
      if (panel) panel.hidden = id !== chosen;
    });
    document.querySelectorAll("[data-account-tab]").forEach(function (b) {
      b.classList.toggle("is-active", b.getAttribute("data-account-tab") === chosen);
    });
    if (chosen === "preferences") {
      syncAccountDefaultMediaLabels();
      syncListenShortcutPreferenceUi();
    }
  }

  function readPrefAutoPlay() {
    try {
      return localStorage.getItem(PREF_AUTO_PLAY_KEY) === "1";
    } catch (_e) {
      return false;
    }
  }

  function openAccountModal(options) {
    options = options || {};
    if (options.focusUsageAddOn) accountOpenFocusUsageAddOn = true;
    var bd = document.getElementById("account-modal-backdrop");
    if (!bd) return;
    resetAccountPlansPanel();
    syncAccountPreferencesForm();
    applyAdminModeUi();
    syncAccountAppleLinkUI();
    renderAccountInsights();
    renderUsageAddOnSection();
    syncAccountSharedListenersRow();
    refreshAccountInsightsFromCloud().then(function () {
      if (accountOpenFocusUsageAddOn) {
        accountOpenFocusUsageAddOn = false;
        scrollToUsageAddOnSection();
      }
    });
    refreshShareManagementPanel();
    setAccountModalTab("settings");
    bd.hidden = false;
    var btn = document.getElementById("btn-account-menu");
    if (btn) btn.setAttribute("aria-expanded", "true");
  }

  function closeAccountModal() {
    var bd = document.getElementById("account-modal-backdrop");
    if (!bd) return;
    resetAccountPlansPanel();
    bd.hidden = true;
    var b = document.getElementById("btn-account-menu");
    if (b) b.setAttribute("aria-expanded", "false");
  }

  function setAdminTab(tabId) {
    var normalized = tabId || "home";
    if (normalized === "backgrounds") normalized = "audio";
    if (normalized === "create") normalized = "home";
    if (normalized === "account") normalized = "home";
    if (normalized === "app-library") {
      normalized = "library";
      activeLibraryTab = "app-library";
    }
    activeAdminTab = normalized;
    var sectionMap = {
      home: "section-home",
      library: "section-library",
      playlists: "section-playlists",
      voices: "section-voices",
      audio: "section-audio",
    };
    Object.keys(sectionMap).forEach(function (key) {
      var section = document.getElementById(sectionMap[key]);
      if (!section) return;
      section.hidden = key !== activeAdminTab;
    });
    root.querySelectorAll("[data-admin-tab]").forEach(function (btn) {
      var isActive = btn.getAttribute("data-admin-tab") === activeAdminTab;
      btn.classList.toggle("is-active", isActive);
    });
    try {
      localStorage.setItem(ADMIN_TAB_STORAGE_KEY, activeAdminTab);
    } catch (_e) {}
    if (activeAdminTab === "playlists") {
      updatePlaylistSectionVisibility();
    }
    syncScreenHelpButtonLabel();
    if (activeAdminTab === "library") {
      renderLibrarySubtab();
      if (activeLibraryTab === "my-library") renderScripts(currentScripts);
      else renderPremade();
    }
    if (activeAdminTab === "audio") {
      renderAudioPage();
    }
    if (activeAdminTab === "library" || activeAdminTab === "voices" || activeAdminTab === "audio") {
      requestAnimationFrame(function () {
        syncSubnavStickyOffset();
        if (activeAdminTab === "audio") syncAudioPageSegmentedPill();
      });
    }
  }

  function closeLibraryCreateMenu() {
    var dd = document.getElementById("library-create-dropdown");
    var trig = document.getElementById("btn-library-create-menu");
    if (dd) dd.hidden = true;
    if (trig) trig.setAttribute("aria-expanded", "false");
  }

  function toggleLibraryCreateMenu() {
    var dd = document.getElementById("library-create-dropdown");
    var trig = document.getElementById("btn-library-create-menu");
    if (!dd || !trig) return;
    var willOpen = !!dd.hidden;
    dd.hidden = !willOpen;
    trig.setAttribute("aria-expanded", willOpen ? "true" : "false");
  }

  function syncSubnavStickyOffset() {
    var head = document.querySelector(".app-admin-sticky-head");
    if (!head) return;
    var h = head.getBoundingClientRect().height;
    if (!isFinite(h) || h <= 0) return;
    document.documentElement.style.setProperty("--app-subnav-sticky-top", Math.ceil(h) + "px");
  }

  function renderLibrarySubtab() {
    var myBtn = document.getElementById("library-tab-my");
    var appBtn = document.getElementById("library-tab-app");
    var mySection = document.getElementById("library-sub-my");
    var appSection = document.getElementById("library-sub-app");
    var myTools = document.getElementById("library-my-only-toolbar");
    var appTools = document.getElementById("library-app-only-toolbar");
    if (myBtn) myBtn.classList.toggle("is-active", activeLibraryTab === "my-library");
    if (appBtn) appBtn.classList.toggle("is-active", activeLibraryTab === "app-library");
    if (mySection) mySection.hidden = activeLibraryTab !== "my-library";
    if (appSection) appSection.hidden = activeLibraryTab !== "app-library";
    if (myTools) myTools.style.display = activeLibraryTab === "my-library" ? "" : "none";
    if (appTools) appTools.style.display = activeLibraryTab === "app-library" ? "" : "none";
    if (activeLibraryTab !== "my-library") closeLibraryCreateMenu();
    syncLibrarySegmentedPill();
    if (activeLibraryTab === "my-library") updateLibraryExpandAllToggleUi();
    if (activeLibraryTab === "app-library") {
      updatePremadeExpandAllToggleUi();
      syncPremadeCategoryNavUi();
    }
    var librarySearchInput = document.getElementById("section-search-input-library");
    if (librarySearchInput) {
      librarySearchInput.placeholder =
        activeLibraryTab === "app-library" ? "Search app library…" : "Search my library…";
    }
    if (sectionSearchOpen.library && normalizeSectionSearchQuery(sectionSearchQuery.library)) {
      rerenderForSectionSearch("library");
    }
    requestAnimationFrame(function () {
      syncSubnavStickyOffset();
    });
  }

  function syncLibrarySegmentedPill() {
    var wrap = document.getElementById("library-segmented-tabs");
    if (!wrap) return;
    var activeBtn = wrap.querySelector(".app-tab-btn.is-active");
    if (!activeBtn) return;
    wrap.style.setProperty("--voice-pill-x", activeBtn.offsetLeft + "px");
    wrap.style.setProperty("--voice-pill-w", activeBtn.offsetWidth + "px");
    wrap.classList.add("is-ready");
    wrap.classList.remove("is-pulsing");
    void wrap.offsetWidth;
    wrap.classList.add("is-pulsing");
  }

  function generationMessage(text, kind) {
    postScreenMessage("generation-message", text, kind);
  }

  function setMediaPickerMessage(text, kind) {
    postScreenMessage("media-picker-message", text, kind);
  }

  function voiceNameById(voiceID) {
    var id = (voiceID && String(voiceID).trim()) || "";
    if (!id) return "Voice";
    var found = voiceOptionById(id, allVoiceOptionsForSelection());
    return (found && found.name) || "Voice";
  }

  /** Cloud catalog (including hidden) + user imports. Legacy bundled IDs resolve to the cloud track. */
  function allBackgroundTracksForNameLookup() {
    var out = availableBackgrounds.slice();
    var seen = {};
    availableBackgrounds.forEach(function (b) {
      if (b && b.id) seen[b.id] = true;
    });
    currentBackgroundCatalog.concat(currentHiddenBackgroundCatalog).forEach(function (b) {
      if (!b || !b.id || seen[b.id]) return;
      seen[b.id] = true;
      out.push(b);
    });
    mergedUserBackgroundMetas().forEach(function (m) {
      if (!m || !m.id || seen[m.id]) return;
      seen[m.id] = true;
      out.push({
        id: m.id,
        name: m.name || "Imported audio",
        categoryID: "my-upload",
        file: "",
        audioURL: m.audioURL || "",
        userUpload: true,
      });
    });
    return out;
  }

  function backgroundTrackById(backgroundID) {
    var bid = canonicalBackgroundId(backgroundID);
    if (!bid) return null;
    var fromLookup = allBackgroundTracksForNameLookup().find(function (b) {
      return b && b.id === bid;
    });
    if (fromLookup) return fromLookup;
    return backgroundEntryById(bid);
  }

  function backgroundNameById(backgroundID) {
    var bid = canonicalBackgroundId(backgroundID);
    if (!bid) return "Background";
    if (bid === "bg-none") return "No Background";
    var found = backgroundTrackById(bid);
    return (found && found.name) || (isKnownUserBackgroundId(bid) ? "My audio" : "Background");
  }

  /** Same timing as iOS `AudioMixingService` (lead-in / tail / bed level). */
  var BG_MIX_LEAD_IN_SEC = 2;
  var BG_MIX_TAIL_SEC = 2.5;
  var BG_MIX_BACKGROUND_GAIN = 0.3;
  var BG_MIX_OUTPUT_SAMPLE_RATE = 48000;

  function backgroundEntryById(backgroundId) {
    var bid = canonicalBackgroundId(backgroundId);
    if (!bid) return null;
    if (bid === "bg-none") {
      return {
        id: "bg-none",
        name: "No Background",
        categoryID: "bg-ambient",
        file: "",
        accessTier: "free",
        isCloudCatalog: false,
      };
    }
    var cloud = currentBackgroundCatalog.find(function (b) {
      return b.id === bid;
    });
    if (cloud) return cloud;
    var hiddenCloud = currentHiddenBackgroundCatalog.find(function (b) {
      return b.id === bid;
    });
    if (hiddenCloud) return hiddenCloud;
    var meta = mergedUserBackgroundMetas().find(function (m) {
      return m && m.id === bid;
    });
    var cloudUser = currentCloudUserBackgrounds.find(function (b) {
      return b && b.id === bid;
    });
    if (!meta && !cloudUser) return null;
    return {
      id: bid,
      name: (meta && meta.name) || (cloudUser && cloudUser.name) || "Imported audio",
      categoryID: "my-upload",
      file: "",
      audioURL: (meta && meta.audioURL) || (cloudUser && cloudUser.audioURL) || "",
      userUpload: true,
    };
  }

  function voiceSampleAssetUrl(filename) {
    var fn = (filename && String(filename).trim()) || "";
    if (!fn) return "";
    return new URL("../audio/voices/" + encodeURIComponent(fn), window.location.href).href;
  }

  function normalizePremadeTitleKey(title) {
    return ((title && String(title).trim()) || "").toLowerCase();
  }

  /** App Library browse shows active cloud premades only. Hidden docs stay resolvable for old playlists. */
  function premadesForAppLibraryBrowse(cloudPremade) {
    if (!premadeCloudSnapshotReceived) return [];
    return filterPremadesByCatalogAccess(cloudPremade || []);
  }

  function refreshAppLibraryPremadesFromCloud() {
    currentPremade = premadesForAppLibraryBrowse(currentPremadeCloud);
  }

  var backgroundPreviewAudio = null;
  var backgroundPreviewId = "";
  function stopBackgroundPreview() {
    if (backgroundPreviewAudio) {
      try {
        backgroundPreviewAudio.pause();
      } catch (_e) {}
      try {
        backgroundPreviewAudio.removeAttribute("src");
        backgroundPreviewAudio.load();
      } catch (_e2) {}
      backgroundPreviewAudio = null;
    }
    backgroundPreviewId = "";
  }

  function isBackgroundPreviewing(backgroundId) {
    return !!(
      backgroundPreviewAudio &&
      backgroundPreviewId === ((backgroundId && String(backgroundId).trim()) || "") &&
      !backgroundPreviewAudio.paused
    );
  }

  /** Same triangle / bars SVG pair as library script cards (`script-card-play-btn`). */
  function libraryTransportPlayPauseIconSvg(isPlaying) {
    if (!isPlaying) {
      return (
        '<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>'
      );
    }
    return (
      '<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/></svg>'
    );
  }

  function libraryPlaylistIconSvg() {
    return (
      '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 15V6"/><path d="M18.5 18a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z"/><path d="M12 12H3"/><path d="M16 6H3"/><path d="M12 18H3"/></svg>'
    );
  }

  function scriptCardEditIconSvg() {
    return (
      '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>'
    );
  }

  function scriptCardViewIconSvg() {
    return (
      '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>'
    );
  }

  function scriptCardPlaylistOnlyBtnHtml(scriptId, disabled) {
    return (
      '<button type="button" class="script-card-dual-btn script-card-dual-btn--solo"' +
      ' data-action="add-to-playlist" data-script-id="' +
      escapeHtml(scriptId) +
      '" title="Add to playlist" aria-label="Add to playlist"' +
      (disabled ? " disabled" : "") +
      ">" +
      libraryPlaylistIconSvg() +
      "</button>"
    );
  }

  function scriptCardEditPlaylistDualHtml(scriptId, options) {
    var opts = options || {};
    var editAction = opts.editAction || "open-workshop";
    var editLabel = opts.editLabel || (opts.viewOnly ? "View script" : "Edit script");
    var editIcon = opts.viewOnly ? scriptCardViewIconSvg() : scriptCardEditIconSvg();
    var playlistDisabled = !!opts.playlistDisabled || !currentPlaylists.length;
    return (
      '<div class="script-card-dual-btn" role="group" aria-label="Script actions">' +
      '<button type="button" class="script-card-dual-btn-seg"' +
      ' data-action="' +
      escapeHtml(editAction) +
      '" data-script-id="' +
      escapeHtml(scriptId) +
      '" title="' +
      escapeHtml(editLabel) +
      '" aria-label="' +
      escapeHtml(editLabel) +
      '"' +
      (opts.editDisabled ? " disabled" : "") +
      ">" +
      editIcon +
      "</button>" +
      '<button type="button" class="script-card-dual-btn-seg"' +
      ' data-action="add-to-playlist" data-script-id="' +
      escapeHtml(scriptId) +
      '" title="Add to playlist" aria-label="Add to playlist"' +
      (playlistDisabled ? " disabled" : "") +
      ">" +
      libraryPlaylistIconSvg() +
      "</button>" +
      "</div>"
    );
  }

  function premadeCardEditPlaylistDualHtml(premadeId) {
    return (
      '<div class="script-card-dual-btn" role="group" aria-label="Premade actions">' +
      '<button type="button" class="script-card-dual-btn-seg" data-premade-action="open-workshop" data-premade-id="' +
      escapeHtml(premadeId) +
      '" title="Edit script" aria-label="Edit script">' +
      scriptCardEditIconSvg() +
      "</button>" +
      '<button type="button" class="script-card-dual-btn-seg" data-premade-action="add-playlist" data-premade-id="' +
      escapeHtml(premadeId) +
      '" title="Save and add to playlist" aria-label="Save and add to playlist"' +
      (!currentPlaylists.length ? " disabled" : "") +
      ">" +
      libraryPlaylistIconSvg() +
      "</button>" +
      "</div>"
    );
  }

  function scriptCardToolbarRowHtml(statusHtml, actionsHtml, trailingHtml) {
    if (!statusHtml && !actionsHtml && !trailingHtml) return "";
    return (
      '<div class="script-card-toolbar-row">' +
      (statusHtml ? '<div class="script-card-toolbar-status">' + statusHtml + "</div>" : "") +
      '<div class="script-card-toolbar-actions">' +
      (actionsHtml || "") +
      (trailingHtml || "") +
      "</div>" +
      "</div>"
    );
  }

  function mediaCardPlusIconSvg() {
    return (
      '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>'
    );
  }

  function mediaCardSavedIconSvg() {
    return (
      '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M20 6L9 17l-5-5"/></svg>'
    );
  }

  function mediaCardVoiceSettingsIconSvg() {
    return (
      '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">' +
      '<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/>' +
      '<line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/>' +
      '<line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/>' +
      '<line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/>' +
      "</svg>"
    );
  }

  function mediaCardTrashIconSvg() {
    return (
      '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">' +
      '<polyline points="3 6 5 6 21 6"/>' +
      '<path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>' +
      '<line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/>' +
      "</svg>"
    );
  }

  function mediaCardDefaultStarIconSvg(isDefault) {
    if (isDefault) {
      return (
        '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>'
      );
    }
    return (
      '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>'
    );
  }

  function mediaCardPlayBtnHtml(dataAttr, dataValue, isPlaying, title) {
    var label = title || (isPlaying ? "Pause" : "Play");
    return (
      '<button type="button" class="script-card-play-btn" ' +
      dataAttr +
      '="' +
      escapeHtml(dataValue) +
      '" title="' +
      escapeHtml(label) +
      '" aria-label="' +
      escapeHtml(label) +
      '">' +
      libraryTransportPlayPauseIconSvg(isPlaying) +
      "</button>"
    );
  }

  function pickerBackgroundPreviewBtnHtml(backgroundId, isPlaying) {
    var label = isPlaying ? "Pause background audio" : "Play background audio";
    return (
      '<button type="button" class="script-card-play-btn app-picker-preview-btn" data-preview-background="' +
      escapeHtml(backgroundId) +
      '" title="' +
      escapeHtml(label) +
      '" aria-label="' +
      escapeHtml(label) +
      '">' +
      libraryTransportPlayPauseIconSvg(isPlaying) +
      "</button>"
    );
  }

  function pickerVoicePreviewBtnHtml(voiceId, isPlaying) {
    var label = isPlaying ? "Pause voice sample" : "Play voice sample";
    return (
      '<button type="button" class="script-card-play-btn app-picker-preview-btn" data-preview-voice="' +
      escapeHtml(voiceId) +
      '" title="' +
      escapeHtml(label) +
      '" aria-label="' +
      escapeHtml(label) +
      '">' +
      libraryTransportPlayPauseIconSvg(isPlaying) +
      "</button>"
    );
  }

  function mediaCardIconActionBtnHtml(dataAttr, dataValue, title, iconSvg, isActive, extraClass) {
    return (
      '<button type="button" class="app-btn app-btn-secondary library-script-share-btn media-card-icon-btn' +
      (isActive ? " is-active" : "") +
      (extraClass ? " " + extraClass : "") +
      '" ' +
      dataAttr +
      '="' +
      escapeHtml(dataValue) +
      '" title="' +
      escapeHtml(title) +
      '" aria-label="' +
      escapeHtml(title) +
      '">' +
      iconSvg +
      "</button>"
    );
  }

  function isVoicePreviewing(voiceId) {
    var vid = (voiceId && String(voiceId).trim()) || "";
    return !!(
      activeAudio &&
      !activeAudioScriptId &&
      activeVoicePreviewId === vid &&
      !activeAudio.paused
    );
  }

  function voiceIdsMatch(storedId, voice) {
    if (!storedId || !voice) return false;
    var sid = String(storedId).trim();
    if (!sid) return false;
    if (voice.id === sid) return true;
    var el = voice.elevenLabsVoiceID && String(voice.elevenLabsVoiceID).trim();
    return !!el && el === sid;
  }

  function voiceOptionById(voiceId, fallbackList) {
    var id = (voiceId && String(voiceId).trim()) || "";
    if (!id) return null;
    if (Array.isArray(fallbackList) && fallbackList.length) {
      var fromList = fallbackList.find(function (v) {
        return voiceIdsMatch(id, v);
      });
      if (fromList) return fromList;
    }
    var builtIn = availableVoices.find(function (v) {
      return voiceIdsMatch(id, v);
    });
    if (builtIn) return builtIn;
    return (
      currentClonedVoices.find(function (v) {
        return voiceIdsMatch(id, v);
      }) || null
    );
  }

  function previewBackgroundById(backgroundId, onError) {
    var entry = backgroundEntryById(backgroundId);
    if (!entry || entry.id === "bg-none") return Promise.resolve(false);
    if (activeVoicePreviewId && activeAudio && !activeAudioScriptId) {
      stopActiveAudio(false);
    }
    var canPrev =
      !!(entry.audioURL && String(entry.audioURL).trim()) ||
      !!entry.userUpload ||
      isKnownUserBackgroundId(entry.id);
    if (!canPrev) return Promise.resolve(false);

    if (backgroundPreviewAudio && backgroundPreviewId === entry.id) {
      if (backgroundPreviewAudio.paused) {
        return backgroundPreviewAudio
          .play()
          .then(function () {
            return true;
          })
          .catch(function () {
            stopBackgroundPreview();
            var msg =
              "Could not play preview. Check your connection, or re-import your custom track.";
            if (typeof onError === "function") onError(msg);
            return false;
          });
      }
      backgroundPreviewAudio.pause();
      return Promise.resolve(true);
    }

    stopBackgroundPreview();
    function playFromUrl(url) {
      var a = new Audio(url);
      a.loop = true;
      backgroundPreviewId = entry.id;
      backgroundPreviewAudio = a;
      return a
        .play()
        .then(function () {
          return true;
        })
        .catch(function () {
          stopBackgroundPreview();
          var msg =
            "Could not play preview. Check your connection, or re-import your custom track.";
          if (typeof onError === "function") onError(msg);
          return false;
        });
    }
    if (entry.userUpload || isKnownUserBackgroundId(entry.id)) {
      if (entry.audioURL && String(entry.audioURL).trim()) {
        return playFromUrl(String(entry.audioURL).trim());
      }
      revokeCachedUserBgObjectUrl(entry.id);
      return getUserBackgroundBlob(entry.id).then(function (blob) {
        if (!blob) {
          stopBackgroundPreview();
          if (typeof onError === "function") onError("Imported background could not be loaded.");
          return false;
        }
        var objUrl = URL.createObjectURL(blob);
        userBgObjectUrlCache[entry.id] = objUrl;
        return playFromUrl(objUrl);
      });
    }
    if (entry.audioURL && String(entry.audioURL).trim()) {
      var cloudBgUrl = backgroundOfflinePlaybackURL(entry.id, String(entry.audioURL).trim());
      if (!backgroundOfflineObjectUrlCache[entry.id]) {
        reportCatalogStorageCostFromUrl(cloudBgUrl, "background_preview");
      }
      return playFromUrl(cloudBgUrl);
    }
    stopBackgroundPreview();
    if (typeof onError === "function") onError("This background has no audio to preview.");
    return Promise.resolve(false);
  }

  function resampleFloat32Linear(src, srcRate, dstRate, dstLen) {
    var out = new Float32Array(dstLen);
    if (dstLen === 0) return out;
    var ratio = srcRate / dstRate;
    var srcLen = src.length;
    for (var i = 0; i < dstLen; i++) {
      var srcPos = i * ratio;
      var i0 = Math.floor(srcPos);
      var i1 = Math.min(i0 + 1, srcLen - 1);
      var f = srcPos - i0;
      out[i] = src[i0] * (1 - f) + src[i1] * f;
    }
    return out;
  }

  function encodeWaveFileFromAudioBuffer(audioBuffer) {
    var numCh = audioBuffer.numberOfChannels;
    var length = audioBuffer.length;
    var sampleRate = audioBuffer.sampleRate;
    var blockAlign = numCh * 2;
    var byteRate = sampleRate * blockAlign;
    var dataSize = length * blockAlign;
    var ab = new ArrayBuffer(44 + dataSize);
    var v = new DataView(ab);
    function writeStr(o, s) {
      for (var i = 0; i < s.length; i++) {
        v.setUint8(o + i, s.charCodeAt(i));
      }
    }
    writeStr(0, "RIFF");
    v.setUint32(4, 36 + dataSize, true);
    writeStr(8, "WAVE");
    writeStr(12, "fmt ");
    v.setUint32(16, 16, true);
    v.setUint16(20, 1, true);
    v.setUint16(22, numCh, true);
    v.setUint32(24, sampleRate, true);
    v.setUint32(28, byteRate, true);
    v.setUint16(32, blockAlign, true);
    v.setUint16(34, 16, true);
    writeStr(36, "data");
    v.setUint32(40, dataSize, true);
    var offset = 44;
    var chData = [];
    for (var c = 0; c < numCh; c++) {
      chData.push(audioBuffer.getChannelData(c));
    }
    for (var i = 0; i < length; i++) {
      for (var c = 0; c < numCh; c++) {
        var s = Math.max(-1, Math.min(1, chData[c][i]));
        var int16 = (s < 0 ? s * 0x8000 : s * 0x7fff) | 0;
        v.setInt16(offset, int16, true);
        offset += 2;
      }
    }
    return new Blob([ab], { type: "audio/wav" });
  }

  function mixTtsWithBackgroundToWavBlob(ttsArrayBuffer, backgroundId) {
    return new Promise(function (resolve, reject) {
      var bgIdRaw = canonicalBackgroundId(backgroundId);
      if (!bgIdRaw || bgIdRaw === "bg-none") {
        reject(new Error("Unknown background for mixing."));
        return;
      }
      var entry = backgroundEntryById(bgIdRaw);
      if (!entry && !isKnownUserBackgroundId(bgIdRaw)) {
        reject(new Error("Unknown background for mixing."));
        return;
      }
      if (
        !entry ||
        (!(entry.audioURL && String(entry.audioURL).trim()) &&
          !(entry.userUpload || isKnownUserBackgroundId(bgIdRaw)))
      ) {
        reject(new Error("Unknown background for mixing."));
        return;
      }
      var ACtx = window.AudioContext || window.webkitAudioContext;
      if (!ACtx) {
        reject(new Error("Web Audio is not available in this browser."));
        return;
      }
      var ctx = new ACtx();
      var decodeBgPromise;
      if (entry.userUpload || isKnownUserBackgroundId(bgIdRaw)) {
        decodeBgPromise = getUserBackgroundBlob(bgIdRaw).then(function (blob) {
          if (!blob) {
            throw new Error("Imported background audio could not be loaded. Open My Audio on a device where it was imported.");
          }
          return blob.arrayBuffer().then(function (buf) {
            return ctx.decodeAudioData(buf.slice(0));
          });
        });
      } else if (entry.audioURL && String(entry.audioURL).trim()) {
        var cloudMixBgUrl = backgroundOfflinePlaybackURL(entry.id, String(entry.audioURL).trim());
        var offlineCached = !!backgroundOfflineObjectUrlCache[entry.id];
        decodeBgPromise = fetch(cloudMixBgUrl).then(function (r) {
          if (!r.ok) {
            throw new Error("Cloud background audio could not be loaded (" + r.status + ").");
          }
          return r.arrayBuffer().then(function (bgAb) {
            if (!offlineCached) {
              reportCatalogStorageCost(String(entry.audioURL).trim(), bgAb.byteLength || 0, "background_mix");
            }
            return bgAb;
          });
        }).then(function (bgAb) {
          return ctx.decodeAudioData(bgAb.slice(0));
        });
      } else {
        reject(new Error("This background has no cloud audio to mix."));
        return;
      }
      Promise.all([ctx.decodeAudioData(ttsArrayBuffer.slice(0)), decodeBgPromise])
        .then(function (buffers) {
          var voiceBuf = buffers[0];
          var bgBuf = buffers[1];
          var srOut = BG_MIX_OUTPUT_SAMPLE_RATE;
          var leadIn = BG_MIX_LEAD_IN_SEC;
          var tail = BG_MIX_TAIL_SEC;
          var bgVol = BG_MIX_BACKGROUND_GAIN;
          var voiceDur = voiceBuf.duration;
          var totalDur = leadIn + voiceDur + tail;
          var outLen = Math.max(1, Math.ceil(totalDur * srOut));
          var outCh = Math.min(2, Math.max(1, Math.max(voiceBuf.numberOfChannels, bgBuf.numberOfChannels)));
          var outBuf = ctx.createBuffer(outCh, outLen, srOut);
          var nVoice = Math.max(1, Math.round(voiceDur * srOut));
          var nBgLoop = Math.max(1, Math.round(bgBuf.duration * srOut));
          for (var c = 0; c < outCh; c++) {
            var vCh = Math.min(c, voiceBuf.numberOfChannels - 1);
            var bCh = Math.min(c, bgBuf.numberOfChannels - 1);
            var vSrc = voiceBuf.getChannelData(vCh);
            var bgSrc = bgBuf.getChannelData(bCh);
            var voiceRS = resampleFloat32Linear(vSrc, voiceBuf.sampleRate, srOut, nVoice);
            var bgLoop = resampleFloat32Linear(bgSrc, bgBuf.sampleRate, srOut, nBgLoop);
            var outData = outBuf.getChannelData(c);
            for (var i = 0; i < outLen; i++) {
              var t = i / srOut;
              var gain = 0;
              if (t < leadIn) {
                gain = bgVol * (t / leadIn);
              } else if (t < leadIn + voiceDur) {
                gain = bgVol;
              } else if (t < totalDur) {
                gain = bgVol * (1 - (t - leadIn - voiceDur) / tail);
              } else {
                gain = 0;
              }
              var bIdx = i % nBgLoop;
              var voiceSample = 0;
              if (t >= leadIn && t < leadIn + voiceDur) {
                var vi = Math.floor((t - leadIn) * srOut);
                if (vi >= 0 && vi < nVoice) {
                  voiceSample = voiceRS[vi];
                }
              }
              var m = voiceSample + bgLoop[bIdx] * gain;
              outData[i] = Math.max(-1, Math.min(1, m));
            }
          }
          try {
            ctx.close();
          } catch (_ce) {}
          resolve(encodeWaveFileFromAudioBuffer(outBuf));
        })
        .catch(function (e) {
          try {
            ctx.close();
          } catch (_ce2) {}
          reject(e instanceof Error ? e : new Error(String(e)));
        });
    });
  }

  function uploadFinalMixedWav(uid, scriptId, wavBlob) {
    if (typeof firebase.storage !== "function") {
      return Promise.reject(new Error("Firebase Storage is not loaded."));
    }
    var path = "users/" + uid + "/audios/" + scriptId + "_audio.wav";
    var ref = firebase.storage().ref(path);
    return ref.put(wavBlob, { contentType: "audio/wav" }).then(function (snap) {
      return snap.ref.getDownloadURL();
    });
  }

  function isNetworkFetchFailure(err) {
    if (!err) return false;
    var msg = String(err.message || err).toLowerCase();
    return (
      msg === "failed to fetch" ||
      msg.indexOf("networkerror") >= 0 ||
      msg.indexOf("load failed") >= 0 ||
      msg.indexOf("network request failed") >= 0
    );
  }

  function networkFetchErrorMessage(context) {
    return (
      "Could not download " +
      (context || "audio") +
      ". Check your internet connection and try disabling ad blockers for focushift.app. " +
      "If it keeps failing, set Background to None and generate again, or use the iOS app."
    );
  }

  function fetchAudioJobStagingTts(jobId, token) {
    if (!jobId || !token) {
      return Promise.reject(new Error("Missing audio job credentials."));
    }
    return fetch(
      backendBaseURL() + "/audio-jobs/" + encodeURIComponent(jobId) + "/staging-tts",
      {
        method: "GET",
        headers: { Authorization: "Bearer " + token },
      }
    )
      .then(function (resp) {
        return resp.arrayBuffer().then(function (ab) {
          if (!resp.ok) {
            var errMsg = "Could not download speech audio (" + resp.status + ").";
            if (resp.status === 404) {
              errMsg = "Speech audio is not ready yet. Wait a moment and try Generate again.";
            }
            throw new Error(errMsg);
          }
          if (!ab || !ab.byteLength) {
            throw new Error("Speech audio download was empty.");
          }
          return ab;
        });
      })
      .catch(function (err) {
        if (isNetworkFetchFailure(err)) {
          throw new Error(networkFetchErrorMessage("speech audio"));
        }
        throw err;
      });
  }

  function storagePathFromFirebaseDownloadUrl(url) {
    try {
      var u = new URL(url);
      if (u.hostname !== "firebasestorage.googleapis.com") return "";
      var parts = u.pathname.split("/o/");
      if (parts.length < 2) return "";
      return decodeURIComponent(parts[1].split("?")[0]);
    } catch (_e) {
      return "";
    }
  }

  function scriptAudioStoragePathCandidates(audioURL, script) {
    var paths = [];
    var fromUrl = storagePathFromFirebaseDownloadUrl(audioURL);
    if (fromUrl) paths.push(fromUrl);
    if (currentUser && script && script.id) {
      ["m4a", "mp3", "wav"].forEach(function (ext) {
        var candidate = "users/" + currentUser.uid + "/audios/" + script.id + "_audio." + ext;
        if (paths.indexOf(candidate) < 0) paths.push(candidate);
      });
    }
    return paths;
  }

  function extensionFromStoragePath(path, fallbackURL) {
    var p = String(path || "").toLowerCase();
    if (/\.wav$/.test(p) || /\.wav(\?|$)/i.test(fallbackURL || "")) return "wav";
    if (/\.m4a$/.test(p) || /\.m4a(\?|$)/i.test(fallbackURL || "")) return "m4a";
    if (/\.mp3$/.test(p) || /\.mp3(\?|$)/i.test(fallbackURL || "")) return "mp3";
    return "mp3";
  }

  function mimeTypeForAudioExtension(ext) {
    if (ext === "m4a") return "audio/mp4";
    if (ext === "wav") return "audio/wav";
    return "audio/mpeg";
  }

  function audioFileDownloadName(title, audioURL) {
    var raw = String(title || "focus-shift-audio").trim() || "focus-shift-audio";
    var base = raw.replace(/[\\/:*?"<>|]+/g, "").replace(/\s+/g, " ").trim().slice(0, 80);
    if (!base) base = "focus-shift-audio";
    var ext = extensionFromStoragePath(storagePathFromFirebaseDownloadUrl(audioURL), audioURL);
    if (new RegExp("\\." + ext + "$", "i").test(base)) return base;
    return base + "." + ext;
  }

  function saveBlobAsFile(blob, filename) {
    var objectUrl = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = objectUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () {
      URL.revokeObjectURL(objectUrl);
    }, 2000);
  }

  function saveDownloadFromHiddenFrame(url) {
    var iframe = document.createElement("iframe");
    iframe.hidden = true;
    iframe.setAttribute("aria-hidden", "true");
    iframe.src = url;
    document.body.appendChild(iframe);
    setTimeout(function () {
      iframe.remove();
    }, 60000);
  }

  function downloadAudioFileToComputer(audioURL, title) {
    var url = audioURL && String(audioURL).trim();
    if (!url) return Promise.reject(new Error("This item has no audio file."));
    var filename = audioFileDownloadName(title, url);
    var ext = extensionFromStoragePath(storagePathFromFirebaseDownloadUrl(url), url);
    // blob: URLs are already local. Remote files go through our API: a direct
    // fetch of Firebase Storage is blocked by the browser (CORS).
    if (url.indexOf("blob:") === 0) {
      return fetch(url)
        .then(function (r) {
          if (!r.ok) throw new Error("Could not read audio file.");
          return r.arrayBuffer();
        })
        .then(function (ab) {
          if (!ab || !ab.byteLength) throw new Error("Audio file was empty.");
          saveBlobAsFile(new Blob([ab], { type: mimeTypeForAudioExtension(ext) }), filename);
        });
    }
    if (!currentUser) return Promise.reject(new Error("Sign in to download audio."));
    return currentUser.getIdToken(true).then(function (token) {
      return fetch(backendBaseURL() + "/admin/audio-download", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + token,
        },
        body: JSON.stringify({ audioURL: url, filename: filename }),
      });
    }).then(function (resp) {
      var type = (resp.headers.get("Content-Type") || "").toLowerCase();
      if (type.indexOf("application/json") !== -1) {
        return resp.json().then(function (json) {
          if (!resp.ok || !json || json.ok === false || !json.url) {
            throw new Error((json && json.error) || "Could not prepare the download.");
          }
          saveDownloadFromHiddenFrame(json.url);
        });
      }
      if (!resp.ok) {
        return resp.text().then(function (text) {
          throw new Error(text || "Could not download audio (" + resp.status + ").");
        });
      }
      return resp.arrayBuffer().then(function (ab) {
        if (!ab || !ab.byteLength) throw new Error("Audio file was empty.");
        var mime = type.indexOf("audio/") === 0 ? type.split(";")[0] : mimeTypeForAudioExtension(ext);
        saveBlobAsFile(new Blob([ab], { type: mime }), filename);
      });
    });
  }

  function runAdminAudioFileDownload(btn, audioURL, title) {
    if (!adminModeEnabled) return;
    if (btn) btn.disabled = true;
    downloadAudioFileToComputer(audioURL, title)
      .then(function () {
        showAppBanner("Download started", "Check your downloads folder for the audio file.", "success", {
          duration: 4000,
        });
      })
      .catch(function (e) {
        showAppBanner("Download failed", (e && e.message) || "Could not download audio.", "error", {
          duration: 7000,
        });
      })
      .finally(function () {
        if (btn && btn.isConnected) btn.disabled = false;
      });
  }


  function fetchArrayBufferFromUrl(url, contextLabel) {
    function viaHttp() {
      return fetch(url).then(function (r) {
        if (!r.ok) {
          throw new Error(
            "Could not download " + (contextLabel || "file") + " (" + r.status + ")."
          );
        }
        return r.arrayBuffer();
      });
    }
    return viaHttp().catch(function (err) {
      if (!isNetworkFetchFailure(err)) throw err;
      var path = storagePathFromFirebaseDownloadUrl(url);
      if (!path || typeof firebase.storage !== "function" || !currentUser) {
        throw new Error(networkFetchErrorMessage(contextLabel));
      }
      var ref = firebase.storage().ref(path);
      if (!ref || typeof ref.getDownloadURL !== "function") {
        throw new Error(networkFetchErrorMessage(contextLabel));
      }
      return ref
        .getDownloadURL()
        .then(function (signedUrl) {
          return fetch(signedUrl).then(function (r) {
            if (!r.ok) {
              throw new Error(
                "Could not download " + (contextLabel || "file") + " (" + r.status + ")."
              );
            }
            return r.arrayBuffer();
          });
        })
        .catch(function (storageErr) {
          if (storageErr && storageErr.message && storageErr.message.indexOf("Could not download") === 0) {
            throw storageErr;
          }
          var detail = storageErr && storageErr.message ? " " + storageErr.message : "";
          throw new Error(networkFetchErrorMessage(contextLabel) + detail);
        });
    });
  }

  function validateScriptForAudioGeneration(script) {
    if (!script) return "Script not found.";
    var voiceId = effectiveVoiceIdForScript(script);
    if (!voiceId) return "Pick a voice before generating audio.";
    if (!isWebVoiceAvailableForGeneration(voiceId)) {
      return webGenerationGateMessage("voice");
    }
    var bgId = effectiveBackgroundIdForScript(script);
    if (!isWebBackgroundAvailableForGeneration(bgId)) {
      return webGenerationGateMessage("background");
    }
    if (voiceId.indexOf("-") >= 0 || clonedVoiceById(voiceId)) {
      var cloned = clonedVoiceById(voiceId);
      if (!cloned || !(cloned.elevenLabsVoiceID && String(cloned.elevenLabsVoiceID).trim())) {
        return "This cloned voice is not ready on the server. Refresh the page or recreate the voice under Voices.";
      }
    }
    if (typeof firebase.storage !== "function") {
      return "Firebase Storage is not loaded. Refresh the page and try again.";
    }
    return "";
  }

  function finalizeAwaitingClientMix(uid, scriptId, jobId, backgroundId, token) {
    return fetchAudioJobStagingTts(jobId, token)
      .then(function (ttsAb) {
        return ensureBackgroundCachedForMixing(backgroundId).then(function () {
          return mixTtsWithBackgroundToWavBlob(ttsAb, backgroundId);
        });
      })
      .then(function (wavBlob) {
        return uploadFinalMixedWav(uid, scriptId, wavBlob);
      });
  }

  function setVoicesMessage(text, kind) {
    postScreenMessage("voices-message", text, kind);
  }

  function setBackgroundsMessage(text, kind) {
    postScreenMessage("backgrounds-message", text, kind);
  }

  function saveUserDefaults(partial) {
    if (!currentUser) return Promise.resolve();
    return db
      .collection("users")
      .doc(currentUser.uid)
      .set(
        {
          updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
          defaultVoiceID: selectedVoiceId,
          defaultBackgroundID: selectedBackgroundId,
          webDefaultsUpdatedAt: firebase.firestore.FieldValue.serverTimestamp(),
          webDefaults: {
            voiceID: selectedVoiceId,
            backgroundID: selectedBackgroundId,
          },
          ...(partial || {}),
        },
        { merge: true }
      )
      .then(function () {
        currentUserProfile = Object.assign({}, currentUserProfile || {}, partial || {}, {
          defaultVoiceID: selectedVoiceId,
          defaultBackgroundID: selectedBackgroundId,
        });
      });
  }

  function bindVoiceGenderFilterActions() {
    var wrap = document.getElementById("voice-gender-filter-wrap");
    if (!wrap) return;
    wrap.querySelectorAll("[data-voice-gender-filter]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var filter = btn.getAttribute("data-voice-gender-filter") || "all";
        if (filter === activeVoiceGenderFilter) return;
        activeVoiceGenderFilter = filter;
        renderVoices();
      });
    });
  }

  function renderVoices() {
    var list = document.getElementById("voices-list");
    if (!list) return;
    updateVoiceCloneToolbar();
    var tabMy = document.getElementById("voices-tab-my");
    var tabApp = document.getElementById("voices-tab-app");
    var genderWrap = document.getElementById("voice-gender-filter-wrap");
    if (tabMy) tabMy.classList.toggle("is-active", activeVoicesTab === "my-voices");
    if (tabApp) tabApp.classList.toggle("is-active", activeVoicesTab === "app-voices");
    if (tabMy) tabMy.classList.toggle("is-tier-locked", !isWebPaidTierForAI());
    if (genderWrap) {
      genderWrap.hidden = activeVoicesTab !== "app-voices";
      genderWrap.innerHTML = activeVoicesTab === "app-voices" ? voiceGenderFilterBarHtml() : "";
      bindVoiceGenderFilterActions();
    }
    syncVoiceSegmentedPill();

    var savedAppVoiceIDs = Array.isArray((currentUserProfile || {}).savedAppVoiceIDs)
      ? (currentUserProfile || {}).savedAppVoiceIDs
      : [];
    var savedSet = {};
    savedAppVoiceIDs.forEach(function (id) {
      savedSet[id] = true;
    });

    var myVoices = []
      .concat(currentClonedVoices)
      .concat(
        availableVoices.filter(function (v) {
          return savedSet[v.id] === true;
        })
      );
    var sourceVoices = activeVoicesTab === "my-voices" ? myVoices : availableVoices;
    sourceVoices = filteredVoicesForDisplay(sourceVoices);
    if (!sourceVoices.length) {
      list.innerHTML =
        normalizeSectionSearchQuery(sectionSearchQuery.voices) || activeVoiceGenderFilter !== "all"
          ? '<div class="app-empty-hint">No voices match your search or filter.</div>'
          : '<div class="app-empty-hint">No voices here yet. Save from App Voices or create a cloned voice.</div>';
      return;
    }

    list.innerHTML = sourceVoices
      .map(function (v) {
        var isSelected = v.id === selectedVoiceId;
        var inMyVoices = !!savedSet[v.id] || currentClonedVoices.some(function (cv) { return cv.id === v.id; });
        var supportsSaveToggle = activeVoicesTab === "app-voices" && isWebPaidTierForAI();
        var isCloned = isClonedVoiceOption(v);
        var supportsCloneActions = activeVoicesTab === "my-voices" && isCloned;
        var isAudible = isVoicePreviewing(v.id);
        return (
          '<div class="app-modal-row media-card-row">' +
          '  <div class="media-card-row-main">' +
          '    <div class="app-modal-row-name">' +
          escapeHtml(v.name) +
          (v.description ? '<div class="app-muted" style="font-size:0.75rem;">' + escapeHtml(v.description) + "</div>" : "") +
          "    </div>" +
          "  </div>" +
          '<div class="media-card-actions">' +
          mediaCardPlayBtnHtml("data-voice-preview-id", v.id, isAudible) +
          (supportsSaveToggle
            ? mediaCardIconActionBtnHtml(
                "data-voice-save-id",
                v.id,
                inMyVoices ? "Remove from My Voices" : "Add to My Voices",
                inMyVoices ? mediaCardSavedIconSvg() : mediaCardPlusIconSvg(),
                inMyVoices
              )
            : "") +
          (supportsCloneActions
            ? mediaCardIconActionBtnHtml(
                "data-voice-settings-id",
                v.id,
                "Voice settings",
                mediaCardVoiceSettingsIconSvg(),
                false,
                "media-card-icon-btn-settings"
              ) +
              mediaCardIconActionBtnHtml(
                "data-voice-delete-id",
                v.id,
                "Delete cloned voice",
                mediaCardTrashIconSvg(),
                false,
                "media-card-icon-btn-delete"
              )
            : "") +
          (isWebPaidTierForAI()
            ? mediaCardIconActionBtnHtml(
                "data-voice-id",
                v.id,
                isSelected ? "Default voice" : "Set as default voice",
                mediaCardDefaultStarIconSvg(isSelected),
                isSelected
              )
            : "") +
          "</div>" +
          "</div>"
        );
      })
      .join("");
    list.querySelectorAll("[data-voice-id]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (!requireWebPaidTier(WEB_PAID_FEATURE_COPY.setDefault)) return;
        var voiceID = btn.getAttribute("data-voice-id");
        if (!voiceID || voiceID === selectedVoiceId) return;
        if (!isWebVoiceAvailableForGeneration(voiceID)) {
          promptWebPaidUpgrade(webGenerationGateMessage("voice"));
          return;
        }
        selectedVoiceId = voiceID;
        setVoicesMessage("Saving default voice...", "");
        saveUserDefaults()
          .then(function () {
            renderVoices();
            setVoicesMessage("Default voice saved.", "success");
          })
          .catch(function (e) {
            setVoicesMessage(e.message || "Could not save default voice.", "error");
          });
      });
    });
    list.querySelectorAll("[data-voice-save-id]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (!requireWebPaidTier(WEB_PAID_FEATURE_COPY.myVoices)) return;
        var voiceID = btn.getAttribute("data-voice-save-id");
        if (!voiceID) return;
        var currentIDs = Array.isArray((currentUserProfile || {}).savedAppVoiceIDs)
          ? (currentUserProfile || {}).savedAppVoiceIDs.slice()
          : [];
        var has = currentIDs.indexOf(voiceID) >= 0;
        var nextIDs = has
          ? currentIDs.filter(function (id) { return id !== voiceID; })
          : currentIDs.concat([voiceID]);
        setVoicesMessage(has ? "Removing from My Voices..." : "Adding to My Voices...", "");
        saveUserDefaults({ savedAppVoiceIDs: nextIDs })
          .then(function () {
            setVoicesMessage(has ? "Removed from My Voices." : "Added to My Voices.", "success");
            renderVoices();
          })
          .catch(function (e) {
            setVoicesMessage(e.message || "Could not update My Voices.", "error");
          });
      });
    });
    list.querySelectorAll("[data-voice-preview-id]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var voiceID = btn.getAttribute("data-voice-preview-id");
        previewVoiceById(voiceID, function (msg) {
          setVoicesMessage(msg, "error");
        }).then(function () {
          renderVoices();
        });
      });
    });
    list.querySelectorAll("[data-voice-settings-id]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var voiceID = btn.getAttribute("data-voice-settings-id");
        if (!voiceID) return;
        editClonedVoiceSettings(voiceID);
      });
    });
    list.querySelectorAll("[data-voice-delete-id]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var voiceID = btn.getAttribute("data-voice-delete-id");
        if (!voiceID) return;
        deleteClonedVoice(voiceID);
      });
    });
  }

  function syncVoiceSegmentedPill() {
    var wrap = document.getElementById("voices-segmented-tabs");
    if (!wrap) return;
    var activeBtn = wrap.querySelector(".app-tab-btn.is-active");
    if (!activeBtn) return;
    wrap.style.setProperty("--voice-pill-x", activeBtn.offsetLeft + "px");
    wrap.style.setProperty("--voice-pill-w", activeBtn.offsetWidth + "px");
    wrap.classList.add("is-ready");
    wrap.classList.remove("is-pulsing");
    void wrap.offsetWidth;
    wrap.classList.add("is-pulsing");
  }

  function allVoiceOptionsForSelection() {
    var map = {};
    var out = [];
    function pushVoice(v) {
      if (!v || !v.id || map[v.id]) return;
      map[v.id] = true;
      out.push(v);
    }
    currentClonedVoices.forEach(pushVoice);
    availableVoices.forEach(pushVoice);
    return out;
  }

  function isClonedVoiceOption(voice) {
    if (!voice || !voice.id) return false;
    return currentClonedVoices.some(function (cv) {
      return cv.id === voice.id;
    });
  }

  function clonedVoiceById(voiceID) {
    return (
      currentClonedVoices.find(function (cv) {
        return cv.id === voiceID;
      }) || null
    );
  }

  function maxClonedVoicesForTier(tier) {
    if (tier === "pro") return PRO_MAX_CLONED_VOICES;
    if (tier === "creator") return CREATOR_MAX_CLONED_VOICES;
    if (tier === "starter") return STARTER_MAX_CLONED_VOICES;
    return 0;
  }

  function computeCanCreateVoiceClone(limits) {
    if (!limits) return false;
    return (
      limits.userCloneMax > 0 &&
      limits.userCloneCount < limits.userCloneMax &&
      limits.globalCloneCount < limits.globalCloneMax
    );
  }

  function voiceCloneLimitBlockedReason(limits) {
    if (!limits) return "Voice cloning is unavailable right now.";
    if (limits.canCreate) return "";
    if (limits.userCloneMax <= 0) {
      return "Voice cloning requires a Starter or Creator subscription.";
    }
    if (limits.userCloneCount >= limits.userCloneMax) {
      if (limits.userCloneMax < CREATOR_MAX_CLONED_VOICES) {
        return (
          "Starter includes up to " +
          limits.userCloneMax +
          " cloned voices. Upgrade to Creator for up to " +
          CREATOR_MAX_CLONED_VOICES +
          ", or delete an existing clone first."
        );
      }
      return "Creator includes up to " + limits.userCloneMax + " cloned voices. Delete an existing clone to add another.";
    }
    if (limits.globalCloneCount >= limits.globalCloneMax) {
      return "Voice cloning is temporarily at capacity. Please try again later or contact support.";
    }
    return "You cannot create another cloned voice right now.";
  }

  function fetchVoiceCloneLimits() {
    if (!currentUser) return Promise.resolve(null);
    return currentUser
      .getIdToken(true)
      .then(function (token) {
        return fetch(backendBaseURL() + "/elevenlabs/voice-clone-limits", {
          method: "GET",
          headers: {
            Authorization: "Bearer " + token,
          },
        }).then(function (resp) {
          return resp.json().then(function (json) {
            if (!resp.ok || !json || json.ok === false) {
              throw new Error(parseBackendErrorMessage(json && json.error) || "Could not load clone limits.");
            }
            var limits = {
              userCloneCount: Number(json.userCloneCount) || 0,
              userCloneMax: Number(json.userCloneMax) || 0,
              globalCloneCount: Number(json.globalCloneCount) || 0,
              globalCloneMax: Number(json.globalCloneMax) || 30,
            };
            limits.canCreate = computeCanCreateVoiceClone(limits);
            return limits;
          });
        });
      })
      .catch(function () {
        var limits = {
          userCloneCount: currentClonedVoices.length,
          userCloneMax: maxClonedVoicesForTier(resolvedSubscriptionTier()),
          globalCloneCount: currentVoiceCloneLimits ? currentVoiceCloneLimits.globalCloneCount : 0,
          globalCloneMax: currentVoiceCloneLimits ? currentVoiceCloneLimits.globalCloneMax : 30,
        };
        limits.canCreate = computeCanCreateVoiceClone(limits);
        return limits;
      });
  }

  function refreshVoiceCloneLimits() {
    return fetchVoiceCloneLimits().then(function (limits) {
      currentVoiceCloneLimits = limits;
      updateVoiceCloneToolbar();
      return limits;
    });
  }

  function updateVoiceCloneToolbar() {
    var uploadBtn = document.getElementById("btn-voice-clone");
    var recordBtn = document.getElementById("btn-voice-record");
    if (!uploadBtn || !recordBtn) return;
    var paid = isWebPaidTierForAI();
    var blocked = paid && currentVoiceCloneLimits && !currentVoiceCloneLimits.canCreate;
    uploadBtn.classList.toggle("is-tier-locked", !paid || !!blocked);
    recordBtn.classList.toggle("is-tier-locked", !paid || !!blocked);
    var reason = blocked ? voiceCloneLimitBlockedReason(currentVoiceCloneLimits) : "";
    uploadBtn.title = reason || "Upload a voice audio file to clone";
    recordBtn.title = reason || "Record and clone your voice";
  }

  function requireCanCreateVoiceClone() {
    if (!requireWebPaidTier(WEB_PAID_FEATURE_COPY.voiceClone)) return false;
    if (currentVoiceCloneLimits && !currentVoiceCloneLimits.canCreate) {
      var reason = voiceCloneLimitBlockedReason(currentVoiceCloneLimits);
      setVoicesMessage(reason, "error");
      if (reason.indexOf("Upgrade to Creator") >= 0) {
        promptWebPaidUpgrade("Upgrade to Creator for up to 5 cloned voices.");
      }
      return false;
    }
    return true;
  }

  function handleVoiceCloneBackendError(json, fallbackMessage) {
    var msg = parseBackendErrorMessage(json && json.error) || fallbackMessage || "Voice cloning failed.";
    if (json && json.code === "clone_limit_user" && resolvedSubscriptionTier() === "starter") {
      promptWebPaidUpgrade("Upgrade to Creator for up to 5 cloned voices.");
    }
    return msg;
  }

  function clampVoiceSpeed(n, fallback) {
    var x = Number(n);
    if (!isFinite(x)) x = fallback;
    return Math.max(0.7, Math.min(1.2, x));
  }

  function normalizeVoiceSettingsPayload(raw) {
    function clamp01(n, fallback) {
      var x = Number(n);
      if (!isFinite(x)) return fallback;
      return Math.max(0, Math.min(1, x));
    }
    var s = raw || {};
    return {
      speed: clampVoiceSpeed(s.speed, 1.0),
      stability: clamp01(s.stability, 0.5),
      similarity_boost: clamp01(s.similarity_boost != null ? s.similarity_boost : s.similarityBoost, 0.75),
      style: clamp01(s.style, 0),
      use_speaker_boost: s.use_speaker_boost !== false && s.useSpeakerBoost !== false,
    };
  }

  function persistClonedVoiceSettingsDoc(localVoiceId, settingsPayload) {
    if (!currentUser || !localVoiceId) return Promise.resolve();
    return clonedVoicesCollection(currentUser.uid)
      .doc(localVoiceId)
      .set(
        {
          settings: settingsPayload,
          updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
  }

  function voiceSettingsForAudioJob(localVoiceId) {
    var cloned = clonedVoiceById(localVoiceId);
    if (!cloned || !cloned.settings) return null;
    return normalizeVoiceSettingsPayload(cloned.settings);
  }

  function beginVoiceUploadFlow(mode) {
    if (!requireWebPaidTier(WEB_PAID_FEATURE_COPY.voiceUpload)) return;
    var input = document.getElementById("voice-upload-input");
    if (!input) return;
    input.value = "";
    input.setAttribute("data-voice-upload-mode", mode || "upload");
    input.click();
  }

  function readFileAsBase64(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () {
        var result = String(reader.result || "");
        var parts = result.split(",");
        if (parts.length < 2) {
          reject(new Error("Could not read audio file."));
          return;
        }
        resolve(parts[1]);
      };
      reader.onerror = function () {
        reject(new Error("Could not read audio file."));
      };
      reader.readAsDataURL(file);
    });
  }

  function stopVoiceRecorderStream() {
    if (!activeVoiceRecorderStream) return;
    try {
      activeVoiceRecorderStream.getTracks().forEach(function (t) {
        try { t.stop(); } catch (_e) {}
      });
    } catch (_err) {}
    activeVoiceRecorderStream = null;
  }

  function setVoiceRecordingStatus(text, kind) {
    postScreenMessage("voice-recording-status", text, kind, { inlineOnly: true });
  }

  function formatDurationShort(seconds) {
    var sec = Math.max(0, Math.floor(Number(seconds) || 0));
    var m = Math.floor(sec / 60);
    var s = sec % 60;
    return m + ":" + (s < 10 ? "0" : "") + s;
  }

  function clearRecordedSample() {
    if (recordedSampleAudio) {
      try { recordedSampleAudio.pause(); } catch (_e) {}
      recordedSampleAudio = null;
    }
    if (recordedSampleBlobURL) {
      try { URL.revokeObjectURL(recordedSampleBlobURL); } catch (_e2) {}
      recordedSampleBlobURL = null;
    }
    recordedSampleFile = null;
    recordedSampleDurationSec = 0;
    var review = document.getElementById("voice-recording-review");
    if (review) review.hidden = true;
    var play = document.getElementById("voice-recording-play");
    if (play) play.textContent = "Play";
    var dur = document.getElementById("voice-recording-review-duration");
    if (dur) dur.textContent = "0:00";
  }

  function showRecordedSampleReview() {
    var review = document.getElementById("voice-recording-review");
    if (review) review.hidden = false;
    var dur = document.getElementById("voice-recording-review-duration");
    if (dur) dur.textContent = formatDurationShort(recordedSampleDurationSec);
    var play = document.getElementById("voice-recording-play");
    if (play) play.textContent = "Play";
  }

  function togglePlayRecordedSample() {
    if (!recordedSampleBlobURL) return;
    var play = document.getElementById("voice-recording-play");
    if (recordedSampleAudio && !recordedSampleAudio.paused) {
      try { recordedSampleAudio.pause(); } catch (_e) {}
      if (play) play.textContent = "Play";
      return;
    }
    if (!recordedSampleAudio) {
      recordedSampleAudio = new Audio(recordedSampleBlobURL);
      recordedSampleAudio.onended = function () {
        if (play) play.textContent = "Play";
      };
    }
    recordedSampleAudio.currentTime = 0;
    recordedSampleAudio.play().then(function () {
      if (play) play.textContent = "Stop";
    }).catch(function () {});
  }

  function useRecordedSampleForClone() {
    if (!recordedSampleFile) {
      setVoicesMessage("Record a sample first.", "error");
      return;
    }
    uploadVoiceSample(recordedSampleFile, "clone");
  }

  function setVoiceConsentMessage(text, kind) {
    postScreenMessage("voice-consent-message", text, kind);
  }

  function setVoiceMicHelpMessage(text, kind) {
    postScreenMessage("voice-mic-help-message", text, kind);
  }

  function openVoiceMicHelpModal(reasonText) {
    var backdrop = document.getElementById("voice-mic-help-backdrop");
    var subtitle = document.getElementById("voice-mic-help-subtitle");
    if (!backdrop || !subtitle) return;
    subtitle.textContent = reasonText || "Enable microphone access to record your voice sample.";
    setVoiceMicHelpMessage("", "");
    backdrop.hidden = false;
  }

  function closeVoiceMicHelpModal() {
    var backdrop = document.getElementById("voice-mic-help-backdrop");
    if (backdrop) backdrop.hidden = true;
    setVoiceMicHelpMessage("", "");
  }

  function clearVoiceProcessingStatusTicker() {
    if (voiceProcessingStatusTimer) {
      clearInterval(voiceProcessingStatusTimer);
      voiceProcessingStatusTimer = null;
    }
  }

  function openVoiceProcessingModal() {
    var backdrop = document.getElementById("voice-processing-backdrop");
    var status = document.getElementById("voice-processing-status");
    if (!backdrop || !status) return;
    var statuses = [
      "Preparing your voice sample...",
      "Uploading to ElevenLabs...",
      "Analyzing voice characteristics...",
      "Creating your voice clone...",
      "Almost done...",
    ];
    var idx = 0;
    status.textContent = statuses[idx];
    clearVoiceProcessingStatusTicker();
    voiceProcessingStatusTimer = setInterval(function () {
      idx = Math.min(idx + 1, statuses.length - 1);
      status.textContent = statuses[idx];
      if (idx >= statuses.length - 1) clearVoiceProcessingStatusTicker();
    }, 8000);
    backdrop.hidden = false;
  }

  function closeVoiceProcessingModal() {
    var backdrop = document.getElementById("voice-processing-backdrop");
    if (backdrop) backdrop.hidden = true;
    clearVoiceProcessingStatusTicker();
  }

  function openVoiceCompleteModal(voiceName) {
    var backdrop = document.getElementById("voice-complete-backdrop");
    var subtitle = document.getElementById("voice-complete-subtitle");
    if (!backdrop || !subtitle) return;
    subtitle.textContent = '"' + (voiceName || "My Cloned Voice") + '" is now ready to use.';
    backdrop.hidden = false;
  }

  function closeVoiceCompleteModal() {
    var backdrop = document.getElementById("voice-complete-backdrop");
    if (backdrop) backdrop.hidden = true;
  }

  function setVoiceAdjustMessage(text, kind) {
    postScreenMessage("voice-adjust-message", text, kind);
  }

  function updateVoiceAdjustReadout(kind) {
    var input = document.getElementById("voice-adjust-" + kind);
    var out = document.getElementById("voice-adjust-" + kind + "-value");
    if (!input || !out) return;
    var val = Number(input.value || 0);
    if (!isFinite(val)) val = 0;
    out.textContent = kind === "speed" ? val.toFixed(2) : val.toFixed(2);
  }

  function currentVoiceAdjustPayload() {
    var speed = document.getElementById("voice-adjust-speed");
    var stability = document.getElementById("voice-adjust-stability");
    var similarity = document.getElementById("voice-adjust-similarity");
    var style = document.getElementById("voice-adjust-style");
    var speaker = document.getElementById("voice-adjust-speaker-boost");
    return normalizeVoiceSettingsPayload({
      speed: speed && speed.value,
      stability: stability && stability.value,
      similarity_boost: similarity && similarity.value,
      style: style && style.value,
      use_speaker_boost: !!(speaker && speaker.checked),
    });
  }

  function applyVoiceAdjustPreset(preset) {
    var sp = document.getElementById("voice-adjust-speed");
    var s = document.getElementById("voice-adjust-stability");
    var m = document.getElementById("voice-adjust-similarity");
    var y = document.getElementById("voice-adjust-style");
    var b = document.getElementById("voice-adjust-speaker-boost");
    if (!sp || !s || !m || !y || !b) return;
    if (preset === "inner") {
      sp.value = "1.10"; s.value = "0.60"; m.value = "0.80"; y.value = "0.30"; b.checked = true;
    } else if (preset === "energetic") {
      sp.value = "1.10"; s.value = "0.60"; m.value = "0.80"; y.value = "0.50"; b.checked = true;
    } else if (preset === "calm") {
      sp.value = "0.90"; s.value = "0.70"; m.value = "0.70"; y.value = "0.00"; b.checked = true;
    } else if (preset === "clear") {
      sp.value = "1.00"; s.value = "0.60"; m.value = "0.90"; y.value = "0.20"; b.checked = true;
    } else {
      sp.value = "1.00"; s.value = "0.50"; m.value = "0.75"; y.value = "0.00"; b.checked = true;
    }
    updateVoiceAdjustReadout("speed");
    updateVoiceAdjustReadout("stability");
    updateVoiceAdjustReadout("similarity");
    updateVoiceAdjustReadout("style");
  }

  function openVoiceAdjustModal(localVoiceId, elevenLabsVoiceId, voiceName) {
    if (!localVoiceId || !elevenLabsVoiceId || !currentUser) {
      openVoiceCompleteModal(voiceName || "Voice");
      return;
    }
    cloneAdjustLocalVoiceId = localVoiceId;
    cloneAdjustElevenLabsVoiceId = elevenLabsVoiceId;
    cloneAdjustVoiceName = voiceName || "Voice";
    var subtitle = document.getElementById("voice-adjust-subtitle");
    if (subtitle) subtitle.textContent = 'Fine-tune "' + cloneAdjustVoiceName + '" to match your inner voice.';
    setVoiceAdjustMessage("Loading current settings...", "");
    currentUser
      .getIdToken(true)
      .then(function (token) {
        cloneAdjustToken = token || "";
        return fetch(backendBaseURL() + "/elevenlabs/voices/" + encodeURIComponent(cloneAdjustElevenLabsVoiceId) + "/settings", {
          method: "GET",
          headers: { Authorization: "Bearer " + token },
        });
      })
      .then(function (resp) {
        return resp.json().then(function (json) {
          if (!resp.ok) throw new Error((json && json.error) || "Could not load voice settings.");
          return json || {};
        });
      })
      .then(function (settings) {
        var sp = document.getElementById("voice-adjust-speed");
        var s = document.getElementById("voice-adjust-stability");
        var m = document.getElementById("voice-adjust-similarity");
        var y = document.getElementById("voice-adjust-style");
        var b = document.getElementById("voice-adjust-speaker-boost");
        if (sp) sp.value = String(clampVoiceSpeed(settings.speed, 1.1));
        if (s) s.value = String(typeof settings.stability === "number" ? settings.stability : 0.5);
        if (m) m.value = String(typeof settings.similarity_boost === "number" ? settings.similarity_boost : 0.75);
        if (y) y.value = String(typeof settings.style === "number" ? settings.style : 0.0);
        if (b) b.checked = settings.use_speaker_boost !== false;
        updateVoiceAdjustReadout("speed");
        updateVoiceAdjustReadout("stability");
        updateVoiceAdjustReadout("similarity");
        updateVoiceAdjustReadout("style");
        var backdrop = document.getElementById("voice-adjust-backdrop");
        if (backdrop) backdrop.hidden = false;
        setVoiceAdjustMessage("", "");
      })
      .catch(function (e) {
        setVoicesMessage(parseBackendErrorMessage(e.message) || "Could not open adjustment step.", "error");
      });
  }

  function closeVoiceAdjustModal() {
    var backdrop = document.getElementById("voice-adjust-backdrop");
    if (backdrop) backdrop.hidden = true;
    setVoiceAdjustMessage("", "");
  }

  function fetchClonedVoiceTtsPreview(text, localVoiceId, voiceSettings, onError) {
    if (!currentUser || !localVoiceId) {
      var signInMsg = "Sign in to preview this voice.";
      if (typeof onError === "function") onError(signInMsg);
      return Promise.reject(new Error(signInMsg));
    }
    return currentUser.getIdToken(true).then(function (token) {
      var body = {
        text: text || "Hello, this is a preview of how I sound.",
        voiceID: localVoiceId,
      };
      if (voiceSettings) body.voice_settings = voiceSettings;
      return fetch(backendBaseURL() + "/text-to-speech", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + token,
        },
        body: JSON.stringify(body),
      });
    }).then(function (resp) {
      if (!resp.ok) {
        return resp.json().then(function (json) {
          throw new Error(parseBackendErrorMessage(json && json.error) || "Could not preview voice.");
        }).catch(function (e) {
          if (e && e.message) throw e;
          throw new Error("Could not preview voice.");
        });
      }
      return resp.blob();
    });
  }

  function previewVoiceAdjust() {
    if (!cloneAdjustLocalVoiceId || !currentUser) return;
    setVoiceAdjustMessage("Generating preview...", "");
    fetchClonedVoiceTtsPreview(
      "Hello, this is a preview of how I sound.",
      cloneAdjustLocalVoiceId,
      currentVoiceAdjustPayload(),
      function (msg) {
        setVoiceAdjustMessage(msg, "error");
      }
    )
      .then(function (blob) {
        if (!blob) throw new Error("Could not generate preview.");
        return blob;
      })
      .then(function (blob) {
        if (activePreviewBlobURL) {
          try { URL.revokeObjectURL(activePreviewBlobURL); } catch (_e) {}
          activePreviewBlobURL = null;
        }
        var blobURL = URL.createObjectURL(blob);
        activePreviewBlobURL = blobURL;
        stopActiveAudio(false);
        activeAudio = new Audio(blobURL);
        applyPlaybackVolumeToActiveAudio();
        activeAudioScriptId = null;
        activeAudioTitle = "Adjustment preview — " + (cloneAdjustVoiceName || "Voice");
        bindAudioLifecycle(function () {
          if (activePreviewBlobURL) {
            try { URL.revokeObjectURL(activePreviewBlobURL); } catch (_e2) {}
            activePreviewBlobURL = null;
          }
          activeAudioScriptId = null;
          activeAudioTitle = "";
          activeAudio = null;
          updateMiniPlayer();
        });
        return activeAudio.play();
      })
      .then(function () {
        setVoiceAdjustMessage("Playing preview.", "success");
        updateMiniPlayer();
      })
      .catch(function (e) {
        setVoiceAdjustMessage(e.message || "Preview failed.", "error");
      });
  }

  function skipVoiceAdjust() {
    closeVoiceAdjustModal();
    openVoiceCompleteModal(cloneAdjustVoiceName || "Voice");
  }

  function saveVoiceAdjust() {
    if (!cloneAdjustElevenLabsVoiceId || !cloneAdjustToken) {
      setVoiceAdjustMessage("Missing voice settings session. Please try again.", "error");
      return;
    }
    setVoiceAdjustMessage("Saving settings...", "");
    fetch(backendBaseURL() + "/elevenlabs/voices/" + encodeURIComponent(cloneAdjustElevenLabsVoiceId) + "/settings/edit", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + cloneAdjustToken,
      },
      body: JSON.stringify(currentVoiceAdjustPayload()),
    })
      .then(function (resp) {
        return resp.json().then(function (json) {
          if (!resp.ok) throw new Error((json && json.error) || "Could not save settings.");
          return true;
        }).catch(function () {
          if (!resp.ok) throw new Error("Could not save settings.");
          return true;
        });
      })
      .then(function () {
        var payload = currentVoiceAdjustPayload();
        return persistClonedVoiceSettingsDoc(cloneAdjustLocalVoiceId, payload);
      })
      .then(function () {
        closeVoiceAdjustModal();
        openVoiceCompleteModal(cloneAdjustVoiceName || "Voice");
      })
      .catch(function (e) {
        setVoiceAdjustMessage(e.message || "Could not save settings.", "error");
      });
  }

  function closeVoiceConsentModal() {
    var backdrop = document.getElementById("voice-consent-backdrop");
    if (backdrop) backdrop.hidden = true;
    setVoiceConsentMessage("", "");
  }

  function openVoiceConsentModal() {
    var backdrop = document.getElementById("voice-consent-backdrop");
    var check = document.getElementById("voice-consent-check");
    var btn = document.getElementById("voice-consent-continue");
    if (!backdrop || !check || !btn) return;
    check.checked = false;
    btn.disabled = true;
    setVoiceConsentMessage("", "");
    backdrop.hidden = false;
  }

  function openCloneVoiceGuideInternal() {
    if (!isWebPaidTierForAI()) {
      promptWebPaidUpgrade(WEB_PAID_FEATURE_COPY.voiceClone);
      return;
    }
    if (!requireCanCreateVoiceClone()) return;
    setVoiceRecordingGuideVisible(true);
    setVoiceRecordButtonState(false);
    setVoicesMessage("Review the script, then tap Start Recording when ready.", "");
  }

  function ensureVoiceCloneConsentThen(action) {
    if (hasVoiceCloneConsent) {
      if (typeof action === "function") action();
      return;
    }
    pendingVoiceCloneConsentAction = typeof action === "function" ? action : null;
    openVoiceConsentModal();
  }

  function openCloneVoiceGuide() {
    if (!requireWebPaidTier(WEB_PAID_FEATURE_COPY.voiceClone)) return;
    ensureVoiceCloneConsentThen(openCloneVoiceGuideInternal);
  }

  function acceptVoiceCloneConsentAndContinue() {
    if (!currentUser) return;
    var check = document.getElementById("voice-consent-check");
    if (!check || !check.checked) {
      setVoiceConsentMessage("Please check consent to continue.", "error");
      return;
    }
    setVoiceConsentMessage("Saving consent...", "");
    db
      .collection("users")
      .doc(currentUser.uid)
      .set(
        {
          voiceCloneConsentAcceptedAt: firebase.firestore.FieldValue.serverTimestamp(),
          updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      )
      .then(function () {
        hasVoiceCloneConsent = true;
        currentUserProfile = Object.assign({}, currentUserProfile || {}, {
          voiceCloneConsentAcceptedAt: new Date().toISOString(),
        });
        var nextAction = pendingVoiceCloneConsentAction;
        pendingVoiceCloneConsentAction = null;
        closeVoiceConsentModal();
        if (typeof nextAction === "function") {
          nextAction();
        } else {
          openCloneVoiceGuideInternal();
        }
      })
      .catch(function (e) {
        setVoiceConsentMessage(e.message || "Could not save consent.", "error");
      });
  }

  function voiceScriptParagraphs() {
    return String(voiceCloneReadScript || "")
      .split(/\n\s*\n/)
      .map(function (p) {
        return (p || "").trim();
      })
      .filter(function (p) {
        return !!p;
      });
  }

  function renderVoiceRecordingScript(activeIndex) {
    var container = document.getElementById("voice-recording-script");
    if (!container) return;
    var paragraphs = voiceScriptParagraphs();
    container.innerHTML = paragraphs
      .map(function (p, idx) {
        return (
          '<p class="voice-script-paragraph' +
          (idx === activeIndex ? " is-active" : "") +
          '" data-voice-script-idx="' +
          idx +
          '">' +
          escapeHtml(p) +
          "</p>"
        );
      })
      .join("");
  }

  function updateVoiceRecordingScriptProgress(elapsedSec) {
    var container = document.getElementById("voice-recording-script");
    if (!container) return;
    var paragraphs = voiceScriptParagraphs();
    if (!paragraphs.length) return;
    var wordsPerMinute = 145;
    var wordsPerSecond = wordsPerMinute / 60;
    var cumulative = 0;
    var nextIndex = paragraphs.length - 1;
    for (var i = 0; i < paragraphs.length; i++) {
      var words = paragraphs[i].split(/\s+/).filter(function (w) { return !!w; }).length;
      var segmentSeconds = Math.max(7, Math.round(words / wordsPerSecond));
      cumulative += segmentSeconds;
      if (elapsedSec <= cumulative) {
        nextIndex = i;
        break;
      }
    }
    if (nextIndex === activeVoiceScriptParagraphIndex) return;
    activeVoiceScriptParagraphIndex = nextIndex;
    renderVoiceRecordingScript(nextIndex);
    var activeEl = container.querySelector('[data-voice-script-idx="' + nextIndex + '"]');
    if (activeEl && typeof activeEl.scrollIntoView === "function") {
      try {
        activeEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
      } catch (_e) {}
    }
  }

  function setVoiceRecordingGuideVisible(visible) {
    var backdrop = document.getElementById("voice-clone-recording-backdrop");
    var box = document.getElementById("voice-recording-guide");
    if (visible) {
      if (backdrop) backdrop.hidden = false;
      lockAppBodyScroll();
    } else {
      if (backdrop) backdrop.hidden = true;
      unlockAppBodyScroll();
    }
    if (box) box.classList.toggle("is-recording", !!visible);
    if (!visible) {
      var timeEl = document.getElementById("voice-recording-guide-time");
      if (timeEl) timeEl.textContent = "0:00";
      activeVoiceScriptParagraphIndex = -1;
      renderVoiceRecordingScript(-1);
      setVoiceRecordButtonState(false);
      clearRecordedSample();
      setVoiceRecordingStatus("", "");
    }
  }

  function recordingDurationText() {
    if (!activeVoiceRecordingStartedAt) return "0:00";
    var elapsedSec = Math.max(0, Math.floor((Date.now() - activeVoiceRecordingStartedAt) / 1000));
    var mins = Math.floor(elapsedSec / 60);
    var secs = elapsedSec % 60;
    return mins + ":" + (secs < 10 ? "0" : "") + secs;
  }

  function beginVoiceRecordingTicker() {
    endVoiceRecordingTicker();
    activeVoiceRecordingStartedAt = Date.now();
    setVoiceRecordingStatus("Recording... " + recordingDurationText(), "error");
    var timeEl = document.getElementById("voice-recording-guide-time");
    if (timeEl) timeEl.textContent = recordingDurationText();
    updateVoiceRecordingScriptProgress(0);
    activeVoiceRecordingTimer = setInterval(function () {
      var elapsed = Math.max(0, Math.floor((Date.now() - activeVoiceRecordingStartedAt) / 1000));
      if (elapsed < 30) {
        setVoiceRecordingStatus("Recording... " + recordingDurationText() + " (Aim for at least 30s)", "error");
      } else if (elapsed < 60) {
        setVoiceRecordingStatus("Great. Keep going to 1-2 minutes for best results.", "");
      } else {
        setVoiceRecordingStatus("Perfect. You can stop anytime.", "success");
      }
      var t = document.getElementById("voice-recording-guide-time");
      if (t) t.textContent = recordingDurationText();
      updateVoiceRecordingScriptProgress(elapsed);
    }, 500);
  }

  function endVoiceRecordingTicker() {
    if (activeVoiceRecordingTimer) {
      clearInterval(activeVoiceRecordingTimer);
      activeVoiceRecordingTimer = null;
    }
    activeVoiceRecordingStartedAt = 0;
  }

  function setVoiceRecordButtonState(isRecording) {
    var btn = document.getElementById("voice-recording-toggle");
    if (!btn) return;
    btn.textContent = isRecording ? "Stop Recording" : "Start Recording";
    btn.classList.toggle("app-btn-danger", !!isRecording);
    btn.classList.toggle("app-btn-secondary", !isRecording);
  }

  function startVoiceRecording() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === "undefined") {
      setVoicesMessage("Microphone recording is not supported in this browser.", "error");
      openVoiceMicHelpModal("This browser does not support in-app microphone recording. Use Upload Voice Audio or try Safari/Chrome.");
      return;
    }
    if (activeVoiceRecorder) return;
    navigator.mediaDevices
      .getUserMedia({ audio: true })
      .then(function (stream) {
        activeVoiceRecorderStream = stream;
        activeVoiceRecorderChunks = [];
        var recorder = new MediaRecorder(stream);
        activeVoiceRecorder = recorder;
        recorder.ondataavailable = function (ev) {
          if (ev && ev.data && ev.data.size > 0) {
            activeVoiceRecorderChunks.push(ev.data);
          }
        };
        recorder.onstop = function () {
          var mimeType = recorder.mimeType || "audio/webm";
          var blob = new Blob(activeVoiceRecorderChunks, { type: mimeType });
          var elapsedCapturedSec = Math.max(1, Math.floor((Date.now() - activeVoiceRecordingStartedAt) / 1000));
          activeVoiceRecorder = null;
          activeVoiceRecorderChunks = [];
          stopVoiceRecorderStream();
          endVoiceRecordingTicker();
          setVoiceRecordButtonState(false);
          if (!blob || !blob.size) {
            setVoicesMessage("No audio captured. Please try again.", "error");
            setVoiceRecordingStatus("", "");
            return;
          }
          var extension = (mimeType || "").indexOf("ogg") >= 0 ? "ogg" : "webm";
          clearRecordedSample();
          recordedSampleBlobURL = URL.createObjectURL(blob);
          recordedSampleFile = new File([blob], "recorded-voice-sample." + extension, {
            type: mimeType || "audio/webm",
          });
          recordedSampleDurationSec = elapsedCapturedSec;
          showRecordedSampleReview();
          setVoiceRecordingStatus("Recording captured. Review it, then tap Use Recording.", "success");
        };
        recorder.onerror = function () {
          activeVoiceRecorder = null;
          activeVoiceRecorderChunks = [];
          stopVoiceRecorderStream();
          endVoiceRecordingTicker();
          setVoiceRecordButtonState(false);
          setVoicesMessage("Recording failed. Please try again.", "error");
          setVoiceRecordingStatus("", "");
        };
        recorder.start();
        setVoiceRecordButtonState(true);
        setVoiceRecordingGuideVisible(true);
        clearRecordedSample();
        beginVoiceRecordingTicker();
        setVoicesMessage("Read the script while recording, then tap Stop Recording.", "");
      })
      .catch(function (e) {
        setVoicesMessage((e && e.message) || "Microphone access was denied.", "error");
        setVoiceRecordingStatus("", "");
        openVoiceMicHelpModal("Microphone permission was denied. Please allow microphone access and try again.");
      });
  }

  function stopVoiceRecording() {
    if (!activeVoiceRecorder) return;
    try {
      activeVoiceRecorder.stop();
    } catch (_e) {
      activeVoiceRecorder = null;
      activeVoiceRecorderChunks = [];
      stopVoiceRecorderStream();
      endVoiceRecordingTicker();
      setVoiceRecordButtonState(false);
      setVoiceRecordingStatus("", "");
    }
  }

  function cancelCloneVoiceGuide() {
    if (activeVoiceRecorder) {
      stopVoiceRecording();
    }
    setVoiceRecordingStatus("", "");
    setVoicesMessage("Clone voice cancelled.", "");
    setVoiceRecordingGuideVisible(false);
  }

  function toggleVoiceRecording() {
    if (activeVoiceRecorder) {
      stopVoiceRecording();
    } else {
      startVoiceRecording();
    }
  }

  function uploadVoiceSample(file, mode) {
    if (!currentUser) return;
    if (!file) return;
    if (!requireWebPaidTier(WEB_PAID_FEATURE_COPY.voiceClone)) return;
    if (mode === "clone" && !requireCanCreateVoiceClone()) return;
    if (!file.type || file.type.indexOf("audio/") !== 0) {
      setVoicesMessage("Please choose an audio file.", "error");
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setVoicesMessage("Audio file is too large (max 20MB).", "error");
      return;
    }

    var suggested = mode === "clone" ? "My Cloned Voice" : "My Uploaded Voice";
    var name = window.prompt("Voice name:", suggested);
    if (!name || !name.trim()) {
      setVoicesMessage("Voice creation cancelled.", "");
      return;
    }
    var description = window.prompt("Short description (optional):", "") || "";

    setVoicesMessage("Uploading voice sample...", "");
    openVoiceProcessingModal();
    currentUser
      .getIdToken(true)
      .then(function (token) {
        return readFileAsBase64(file).then(function (audioBase64) {
          return fetch(backendBaseURL() + "/elevenlabs/voices/add", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: "Bearer " + token,
            },
            body: JSON.stringify({
              name: name.trim(),
              description: description.trim(),
              audioBase64: audioBase64,
              filename: file.name || "voice-sample",
              mimeType: file.type || "audio/mpeg",
            }),
          });
        });
      })
      .then(function (resp) {
        return resp.json().then(function (json) {
          if (!resp.ok || !json || !json.voice_id) {
            throw new Error(handleVoiceCloneBackendError(json, "Voice cloning failed."));
          }
          return json.voice_id;
        });
      })
      .then(function (elevenLabsVoiceID) {
        var docRef = clonedVoicesCollection(currentUser.uid).doc();
        return clonedVoicesCollection(currentUser.uid)
          .doc(docRef.id)
          .set({
            name: name.trim(),
            description: (description || "").trim(),
            elevenLabsVoiceID: elevenLabsVoiceID,
            sampleFilename: file.name || "",
            createdAt: firebase.firestore.FieldValue.serverTimestamp(),
            updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
          })
          .then(function () {
            activeVoicesTab = "my-voices";
            selectedVoiceId = docRef.id;
            return saveUserDefaults();
          })
          .then(function () {
            setVoicesMessage("Voice created and added to My Voices.", "success");
            setVoiceRecordingStatus("", "");
            setVoiceRecordingGuideVisible(false);
            renderVoices();
            closeVoiceProcessingModal();
            refreshVoiceCloneLimits();
            openVoiceAdjustModal(docRef.id, elevenLabsVoiceID, name.trim());
          });
      })
      .catch(function (e) {
        closeVoiceProcessingModal();
        setVoicesMessage(e.message || "Could not create voice.", "error");
      });
  }


  function handleVoiceFileSelected(ev) {
    var input = ev && ev.target;
    var file = input && input.files && input.files[0] ? input.files[0] : null;
    if (!file) return;
    var mode = (input && input.getAttribute("data-voice-upload-mode")) || "upload";
    uploadVoiceSample(file, mode);
  }

  function startVoicePreviewPlayback(audioUrl, voice, isBlobURL) {
    stopListenMixPreview();
    if (activePreviewBlobURL) {
      try { URL.revokeObjectURL(activePreviewBlobURL); } catch (_e) {}
      activePreviewBlobURL = null;
    }
    stopBackgroundPreview();
    stopActiveAudio(false);
    activeAudio = new Audio(audioUrl);
    if (isBlobURL) activePreviewBlobURL = audioUrl;
    applyPlaybackVolumeToActiveAudio();
    activeAudioScriptId = null;
    activeVoicePreviewId = voice.id || "";
    activeAudioTitle = "Voice preview — " + (voice.name || "Voice");
    bindAudioLifecycle(function () {
      if (activePreviewBlobURL) {
        try { URL.revokeObjectURL(activePreviewBlobURL); } catch (_e) {}
        activePreviewBlobURL = null;
      }
      activeAudioScriptId = null;
      activeVoicePreviewId = "";
      activeAudioTitle = "";
      activeAudio = null;
      updateMiniPlayer();
      if (activeAdminTab === "voices") renderVoices();
    });
    return activeAudio.play();
  }

  function isClonedVoiceForPreview(voice) {
    if (!voice || !voice.id) return false;
    if (isClonedVoiceOption(voice)) return true;
    return !!(voice.elevenLabsVoiceID && String(voice.elevenLabsVoiceID).trim());
  }

  function clonedVoiceSettingsForPreview(voice) {
    var cloned = clonedVoiceById(voice.id);
    if (cloned && cloned.settings) return normalizeVoiceSettingsPayload(cloned.settings);
    return null;
  }

  function previewVoiceSample(voice, onError) {
    if (!voice || !voice.id) return Promise.resolve(false);
    if (isClonedVoiceForPreview(voice)) {
      setVoicesMessage('Generating preview for "' + (voice.name || "voice") + '"...', "");
      return fetchClonedVoiceTtsPreview(
        "Hello, this is a preview of how I sound.",
        voice.id,
        clonedVoiceSettingsForPreview(voice),
        onError
      )
        .then(function (blob) {
          var blobURL = URL.createObjectURL(blob);
          return startVoicePreviewPlayback(blobURL, voice, true);
        })
        .then(function () {
          updateMiniPlayer();
          setVoicesMessage("Playing preview.", "success");
          return true;
        })
        .catch(function (e) {
          var errMsg = e.message || "Could not preview voice.";
          if (typeof onError === "function") onError(errMsg);
          else setVoicesMessage(errMsg, "error");
          return false;
        });
    }
    var sampleFile = (voice.file && String(voice.file).trim()) || "";
    if (sampleFile) {
      var sampleUrl = voiceSampleAssetUrl(sampleFile);
      if (!sampleUrl) {
        var missingMsg = "Could not preview voice.";
        if (typeof onError === "function") onError(missingMsg);
        else setVoicesMessage(missingMsg, "error");
        return Promise.resolve(false);
      }
      setVoicesMessage('Playing preview for "' + (voice.name || "voice") + '"...', "");
      return startVoicePreviewPlayback(sampleUrl, voice, false)
        .then(function () {
          updateMiniPlayer();
          setVoicesMessage("Playing preview.", "success");
          return true;
        })
        .catch(function () {
          var playMsg = "Could not play preview. Check the file exists under audio/voices/.";
          if (typeof onError === "function") onError(playMsg);
          else setVoicesMessage(playMsg, "error");
          return false;
        });
    }
    if (!currentUser) {
      var signInMsg = "Sign in to preview this voice.";
      if (typeof onError === "function") onError(signInMsg);
      else setVoicesMessage(signInMsg, "error");
      return Promise.resolve(false);
    }
    setVoicesMessage('Generating preview for "' + (voice.name || "voice") + '"...', "");
    return currentUser
      .getIdToken(true)
      .then(function (token) {
        return fetch(backendBaseURL() + "/text-to-speech", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + token,
          },
          body: JSON.stringify({
            text: "I am focused. I am calm. I am ready for a great day.",
            voiceID: voice.id,
          }),
        });
      })
      .then(function (resp) {
        if (!resp.ok) {
          return resp.json().then(function (json) {
            throw new Error((json && json.error) || "Could not preview voice.");
          }).catch(function () {
            throw new Error("Could not preview voice.");
          });
        }
        return resp.blob();
      })
      .then(function (blob) {
        var blobURL = URL.createObjectURL(blob);
        return startVoicePreviewPlayback(blobURL, voice, true);
      })
      .then(function () {
        updateMiniPlayer();
        setVoicesMessage("Playing preview.", "success");
        return true;
      })
      .catch(function (e) {
        var errMsg = e.message || "Could not preview voice.";
        if (typeof onError === "function") onError(errMsg);
        else setVoicesMessage(errMsg, "error");
        return false;
      });
  }

  function previewVoiceById(voiceId, onError) {
    var voice = voiceOptionById(voiceId);
    if (!voice) return Promise.resolve(false);
    if (activeVoicePreviewId === voice.id && activeAudio && !activeAudioScriptId) {
      if (activeAudio.paused) {
        return activeAudio
          .play()
          .then(function () {
            updateMiniPlayer();
            return true;
          })
          .catch(function () {
            if (typeof onError === "function") {
              onError("Could not play preview.");
            }
            return false;
          });
      }
      activeAudio.pause();
      updateMiniPlayer();
      return Promise.resolve(true);
    }
    return previewVoiceSample(voice, onError);
  }

  function setVoiceSettingsMessage(text, kind) {
    postScreenMessage("voice-settings-message", text, kind);
  }

  function updateVoiceSettingsReadout(kind) {
    var input = document.getElementById("voice-setting-" + kind);
    var out = document.getElementById("voice-setting-" + kind + "-value");
    if (!input || !out) return;
    var val = Number(input.value || 0);
    if (!isFinite(val)) val = 0;
    out.textContent = val.toFixed(2);
  }

  function closeVoiceSettingsModal() {
    var backdrop = document.getElementById("voice-settings-backdrop");
    if (backdrop) backdrop.hidden = true;
    editingVoiceSettingsId = null;
    editingVoiceSettingsToken = "";
    setVoiceSettingsMessage("", "");
  }

  function openVoiceSettingsModal(voice, token, settings) {
    var backdrop = document.getElementById("voice-settings-backdrop");
    if (!backdrop || !voice || !voice.id) return;
    editingVoiceSettingsId = voice.id;
    editingVoiceSettingsToken = token || "";

    var subtitle = document.getElementById("voice-settings-subtitle");
    var speed = document.getElementById("voice-setting-speed");
    var stability = document.getElementById("voice-setting-stability");
    var similarity = document.getElementById("voice-setting-similarity");
    var style = document.getElementById("voice-setting-style");
    var speaker = document.getElementById("voice-setting-speaker-boost");
    if (!speed || !stability || !similarity || !style || !speaker) return;

    var s = settings || {};
    speed.value = String(clampVoiceSpeed(s.speed, 1.1));
    stability.value = String(typeof s.stability === "number" ? s.stability : 0.5);
    similarity.value = String(typeof s.similarity_boost === "number" ? s.similarity_boost : 0.8);
    style.value = String(typeof s.style === "number" ? s.style : 0.3);
    speaker.checked = s.use_speaker_boost !== false;

    updateVoiceSettingsReadout("speed");
    updateVoiceSettingsReadout("stability");
    updateVoiceSettingsReadout("similarity");
    updateVoiceSettingsReadout("style");
    if (subtitle) subtitle.textContent = 'Editing "' + (voice.name || "Cloned voice") + '"';
    setVoiceSettingsMessage("", "");

    backdrop.hidden = false;
  }

  function saveVoiceSettingsFromModal() {
    var cloned = clonedVoiceById(editingVoiceSettingsId);
    if (!currentUser || !cloned || !cloned.elevenLabsVoiceID || !editingVoiceSettingsToken) {
      setVoiceSettingsMessage("Voice settings session expired. Reopen settings and try again.", "error");
      return;
    }

    var speed = document.getElementById("voice-setting-speed");
    var stability = document.getElementById("voice-setting-stability");
    var similarity = document.getElementById("voice-setting-similarity");
    var style = document.getElementById("voice-setting-style");
    var speaker = document.getElementById("voice-setting-speaker-boost");
    if (!speed || !stability || !similarity || !style || !speaker) return;

    var payload = normalizeVoiceSettingsPayload({
      speed: speed.value,
      stability: stability.value,
      similarity_boost: similarity.value,
      style: style.value,
      use_speaker_boost: !!speaker.checked,
    });

    setVoiceSettingsMessage("Saving voice settings...", "");
    fetch(backendBaseURL() + "/elevenlabs/voices/" + encodeURIComponent(cloned.elevenLabsVoiceID) + "/settings/edit", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + editingVoiceSettingsToken,
      },
      body: JSON.stringify(payload),
    })
      .then(function (resp) {
        return resp.json().then(function (json) {
          if (!resp.ok) throw new Error((json && json.error) || "Could not save settings.");
          return true;
        }).catch(function () {
          if (!resp.ok) throw new Error("Could not save settings.");
          return true;
        });
      })
      .then(function () {
        return persistClonedVoiceSettingsDoc(editingVoiceSettingsId, payload);
      })
      .then(function () {
        closeVoiceSettingsModal();
        setVoicesMessage("Voice settings updated.", "success");
      })
      .catch(function (e) {
        setVoiceSettingsMessage(e.message || "Could not update voice settings.", "error");
      });
  }

  function editClonedVoiceSettings(voiceID) {
    var cloned = clonedVoiceById(voiceID);
    if (!currentUser || !cloned || !cloned.elevenLabsVoiceID) {
      setVoicesMessage("Could not find cloned voice settings target.", "error");
      return;
    }
    setVoicesMessage("Loading current settings...", "");
    currentUser
      .getIdToken(true)
      .then(function (token) {
        return fetch(backendBaseURL() + "/elevenlabs/voices/" + encodeURIComponent(cloned.elevenLabsVoiceID) + "/settings", {
          method: "GET",
          headers: {
            Authorization: "Bearer " + token,
          },
        }).then(function (resp) {
          return resp.json().then(function (json) {
            if (!resp.ok) throw new Error((json && json.error) || "Could not load voice settings.");
            return { token: token, settings: json || {}, voice: cloned };
          });
        });
      })
      .then(function (ctx) {
        openVoiceSettingsModal(ctx.voice, ctx.token, ctx.settings);
      })
      .catch(function (e) {
        setVoicesMessage(e.message || "Could not update voice settings.", "error");
      });
  }

  function deleteClonedVoice(voiceID) {
    var cloned = clonedVoiceById(voiceID);
    if (!currentUser || !cloned || !cloned.elevenLabsVoiceID) {
      setVoicesMessage("Could not find cloned voice to delete.", "error");
      return;
    }
    if (!window.confirm('Delete cloned voice "' + (cloned.name || "voice") + '"?')) return;
    setVoicesMessage("Deleting cloned voice...", "");
    currentUser
      .getIdToken(true)
      .then(function (token) {
        return fetch(backendBaseURL() + "/elevenlabs/voices/" + encodeURIComponent(cloned.elevenLabsVoiceID), {
          method: "DELETE",
          headers: {
            Authorization: "Bearer " + token,
          },
        }).then(function (resp) {
          if (!resp.ok) {
            return resp.text().then(function (t) {
              throw new Error(t || "Could not delete cloned voice from provider.");
            });
          }
          return true;
        });
      })
      .then(function () {
        return clonedVoicesCollection(currentUser.uid).doc(cloned.id).delete();
      })
      .then(function () {
        if (selectedVoiceId === cloned.id) {
          selectedVoiceId = availableVoices.length ? availableVoices[0].id : selectedVoiceId;
          return saveUserDefaults();
        }
        return null;
      })
      .then(function () {
        setVoicesMessage("Cloned voice deleted.", "success");
        refreshVoiceCloneLimits();
      })
      .catch(function (e) {
        setVoicesMessage(e.message || "Could not delete cloned voice.", "error");
      });
  }

  function bindAudioTrackRowHandlers(scopeRoot) {
    if (!scopeRoot) return;
    scopeRoot.querySelectorAll("[data-background-preview]").forEach(function (pbtn) {
      pbtn.addEventListener("click", function () {
        var pid = pbtn.getAttribute("data-background-preview");
        previewBackgroundById(pid, function (msg) {
          setBackgroundsMessage(msg, "error");
        }).then(function () {
          renderAudioPage();
        });
      });
    });
    scopeRoot.querySelectorAll("[data-background-offline-action]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var action = btn.getAttribute("data-background-offline-action");
        var bid = btn.getAttribute("data-background-id");
        if (!action || !bid) return;
        var bg = backgroundEntryById(bid);
        if (!bg || !isStreamableCloudBackground(bg)) return;
        if (action === "download") {
          if (!requireWebPaidTier(WEB_PAID_FEATURE_COPY.offlineDownload)) return;
          btn.disabled = true;
          downloadBackgroundForOffline(bg)
            .then(function () {
              showAppBanner("Downloaded", "You can preview and mix this background offline in this browser.", "success", {
                duration: 5000,
              });
              renderAudioPage();
            })
            .catch(function (e) {
              showAppBanner("Download failed", e.message || "Could not download background.", "error", {
                duration: 7000,
              });
            })
            .finally(function () {
              btn.disabled = false;
            });
        } else if (action === "remove") {
          removeBackgroundOfflineDownload(bid)
            .then(function () {
              renderAudioPage();
            })
            .catch(function () {
              showAppBanner("Could not remove download", "Try again.", "error", { duration: 5000 });
            });
        }
      });
    });
    scopeRoot.querySelectorAll("[data-background-id]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (!requireWebPaidTier(WEB_PAID_FEATURE_COPY.setDefault)) return;
        var backgroundID = btn.getAttribute("data-background-id");
        if (!backgroundID || backgroundID === selectedBackgroundId) return;
        if (!isWebBackgroundAvailableForGeneration(backgroundID)) {
          promptWebPaidUpgrade(webGenerationGateMessage("background"));
          return;
        }
        selectedBackgroundId = backgroundID;
        setBackgroundsMessage("Saving default background...", "");
        saveUserDefaults()
          .then(function () {
            renderAudioPage();
            setBackgroundsMessage("Default background saved.", "success");
          })
          .catch(function (e) {
            setBackgroundsMessage(e.message || "Could not save default background.", "error");
          });
      });
    });
    scopeRoot.querySelectorAll("[data-bg-category]").forEach(function (sec) {
      sec.addEventListener("toggle", function () {
        var cid = sec.getAttribute("data-bg-category");
        if (!cid) return;
        backgroundCategoryOpenById[cid] = !!sec.open;
      });
    });
    scopeRoot.querySelectorAll("[data-user-bg-delete]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var bid = btn.getAttribute("data-user-bg-delete");
        if (!bid) return;
        deleteUserBackgroundEntry(bid).then(function () {
          if (selectedBackgroundId === bid) {
            selectedBackgroundId = "bg-none";
            saveUserDefaults()
              .then(function () {
                renderAudioPage();
                setBackgroundsMessage("Imported track removed. Default reset to No Background.", "success");
              })
              .catch(function (_e2) {
                renderAudioPage();
              });
          } else {
            renderAudioPage();
            setBackgroundsMessage("Imported track removed.", "success");
          }
        });
      });
    });
    scopeRoot.querySelectorAll("[data-remove-saved-bg]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var bid = btn.getAttribute("data-remove-saved-bg");
        if (!bid) return;
        removeSavedAppBackgroundId(bid);
        if (selectedBackgroundId === bid) {
          selectedBackgroundId = "bg-none";
          saveUserDefaults()
            .finally(function () {
              renderAudioPage();
              setBackgroundsMessage("Removed from My Audio shortcuts.", "");
            });
        } else {
          renderAudioPage();
          setBackgroundsMessage("Removed from My Audio shortcuts.", "");
        }
      });
    });
    scopeRoot.querySelectorAll("[data-add-saved-bg]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (!requireWebPaidTier(WEB_PAID_FEATURE_COPY.myAudio)) return;
        var bid = btn.getAttribute("data-add-saved-bg");
        if (!bid) return;
        addSavedAppBackgroundId(bid);
        renderAudioPage();
        setBackgroundsMessage("Added to My Audio.", "success");
      });
    });
  }

  function deleteUserBackgroundEntry(backgroundId) {
    var bid = (backgroundId && String(backgroundId).trim()) || "";
    if (!bid || !isKnownUserBackgroundId(bid)) return Promise.resolve();
    revokeCachedUserBgObjectUrl(bid);
    var next = loadUserBackgroundMetaList().filter(function (m) {
      return !m || m.id !== bid;
    });
    saveUserBackgroundMetaList(next);
    return Promise.all([deleteUserBackgroundBlob(bid).catch(function () {}), deleteCloudUserBackground(bid)]).then(
      function () {}
    );
  }

  function audioBuiltinRowMarkup(b, options) {
    options = options || {};
    var isSelected = canonicalBackgroundId(b.id) === canonicalBackgroundId(selectedBackgroundId);
    var isAudible = isBackgroundPreviewing(b.id);
    var canPrev = backgroundRowCanPreview(b);
    var badges = "";
    if (!canPrev) {
      badges += ' <span class="app-chip">Silent</span>';
    } else if (isWebPaidTierForAI() && isStreamableCloudBackground(b)) {
      badges += backgroundCloudStatusBadgeHtml(b);
    }
    var trailing = "";
    if (isWebPaidTierForAI() && isStreamableCloudBackground(b)) {
      if (backgroundOfflineObjectUrlCache[b.id]) {
        trailing +=
          '<button type="button" class="premade-offline-icon-btn" data-background-offline-action="remove" data-background-id="' +
          escapeHtml(b.id) +
          '" title="Remove offline download" aria-label="Remove offline download">✓☁️</button>';
      } else {
        trailing +=
          '<button type="button" class="premade-offline-icon-btn" data-background-offline-action="download" data-background-id="' +
          escapeHtml(b.id) +
          '" title="Download for offline" aria-label="Download for offline">☁️↓</button>';
      }
    }
    if (options.showPinToMy) {
      var savedNow = !!loadSavedAppBackgroundIdSet()[b.id];
      if (!savedNow) {
        trailing += mediaCardIconActionBtnHtml(
          "data-add-saved-bg",
          b.id,
          "Add to My Audio",
          mediaCardPlusIconSvg(),
          false
        );
      }
    }
    var transportHtml = canPrev ? mediaCardPlayBtnHtml("data-background-preview", b.id, isAudible) : "";
    var catalogClass = b.isCloudCatalog ? " catalog-card--extended" : " catalog-card--included";
    return (
      '<div class="app-modal-row media-card-row' +
      catalogClass +
      '">' +
      '  <div class="media-card-row-main">' +
      '    <div class="app-modal-row-name">' +
      escapeHtml(b.name) +
      badges +
      "</div>" +
      "  </div>" +
      '<div class="media-card-actions">' +
      transportHtml +
      trailing +
      (isWebPaidTierForAI()
        ? mediaCardIconActionBtnHtml(
            "data-background-id",
            b.id,
            isSelected ? "Default background" : "Set as default background",
            mediaCardDefaultStarIconSvg(isSelected),
            isSelected
          )
        : "") +
      "</div>" +
      "</div>"
    );
  }

  function backgroundCloudStatusBadgeHtml(b) {
    if (!isWebPaidTierForAI() || !isStreamableCloudBackground(b)) return "";
    if (backgroundOfflineObjectUrlCache[b.id]) {
      return ' <span class="app-chip app-chip-success">☁️✓ On device</span>';
    }
    return ' <span class="app-chip">☁️ Cloud</span>';
  }

  function audioSavedShortcutRowMarkup(builtinEntry) {
    var b = builtinEntry;
    var isSelected = canonicalBackgroundId(b.id) === canonicalBackgroundId(selectedBackgroundId);
    var isAudible = isBackgroundPreviewing(b.id);
    var canPrev = backgroundRowCanPreview(b);
    var cloudBadge = backgroundCloudStatusBadgeHtml(b);
    var catalogClass = b.isCloudCatalog ? " catalog-card--extended" : "";
    var offlineActions = "";
    if (isWebPaidTierForAI() && isStreamableCloudBackground(b)) {
      if (backgroundOfflineObjectUrlCache[b.id]) {
        offlineActions +=
          '<button type="button" class="premade-offline-icon-btn" data-background-offline-action="remove" data-background-id="' +
          escapeHtml(b.id) +
          '" title="Remove offline download" aria-label="Remove offline download">✓☁️</button>';
      } else {
        offlineActions +=
          '<button type="button" class="premade-offline-icon-btn" data-background-offline-action="download" data-background-id="' +
          escapeHtml(b.id) +
          '" title="Download for offline" aria-label="Download for offline">☁️↓</button>';
      }
    }
    return (
      '<div class="app-modal-row media-card-row' +
      catalogClass +
      '">' +
      '  <div class="media-card-row-main">' +
      '    <div class="app-modal-row-name">' +
      escapeHtml(b.name) +
      cloudBadge +
      "</div>" +
      "  </div>" +
      '<div class="media-card-actions">' +
      offlineActions +
      (canPrev ? mediaCardPlayBtnHtml("data-background-preview", b.id, isAudible) : "") +
      '<button type="button" class="app-btn app-btn-ghost" style="padding:0.32rem 0.55rem;font-size:0.78rem;" data-remove-saved-bg="' +
      escapeHtml(b.id) +
      '">Remove from My</button>' +
      (isWebPaidTierForAI()
        ? mediaCardIconActionBtnHtml(
            "data-background-id",
            b.id,
            isSelected ? "Default background" : "Set as default background",
            mediaCardDefaultStarIconSvg(isSelected),
            isSelected
          )
        : "") +
      "</div>" +
      "</div>"
    );
  }

  function audioUserImportRowMarkup(meta) {
    var b = {
      id: meta.id,
      name: meta.name || "Imported audio",
      file: "",
      audioURL: meta.audioURL || "",
      userUpload: true,
    };
    var isSelected = canonicalBackgroundId(b.id) === canonicalBackgroundId(selectedBackgroundId);
    var isAudible = isBackgroundPreviewing(b.id);
    return (
      '<div class="app-modal-row media-card-row">' +
      '  <div class="media-card-row-main">' +
      '    <div class="app-modal-row-name">' +
      escapeHtml(b.name) +
      "</div>" +
      "  </div>" +
      '<div class="media-card-actions">' +
      mediaCardPlayBtnHtml("data-background-preview", b.id, isAudible) +
      '<button type="button" class="app-btn app-btn-ghost" style="padding:0.32rem 0.55rem;font-size:0.78rem;color:#fca5a5;" data-user-bg-delete="' +
      escapeHtml(b.id) +
      '">Delete</button>' +
      (isWebPaidTierForAI()
        ? mediaCardIconActionBtnHtml(
            "data-background-id",
            b.id,
            isSelected ? "Default background" : "Set as default background",
            mediaCardDefaultStarIconSvg(isSelected),
            isSelected
          )
        : "") +
      "</div>" +
      "</div>"
    );
  }

  function renderAudioAppList() {
    var list = document.getElementById("audio-app-list");
    if (!list) return;
    var audioSearchQuery = normalizeSectionSearchQuery(sectionSearchQuery.audio);
    var grouped = {};
    mergedBackgroundCategoryOrder().forEach(function (cid) {
      grouped[cid] = [];
    });
    allAppBackgroundTracksIncludingCloud().forEach(function (b) {
      if (b.id === "bg-none") return;
      if (audioSearchQuery && !textMatchesSectionSearch(b.name, audioSearchQuery)) return;
      var cid = normalizedBackgroundBrowseCategoryID(b.categoryID);
      if (!grouped[cid]) grouped[cid] = [];
      grouped[cid].push(b);
    });
    var categoryOrder = mergedBackgroundCategoryOrder().slice();
    Object.keys(grouped).forEach(function (cid) {
      if (categoryOrder.indexOf(cid) < 0 && grouped[cid].length) categoryOrder.push(cid);
    });
    var sections = categoryOrder
      .map(function (cid) {
        var items = grouped[cid] || [];
        if (!items.length) return "";
        if (backgroundCategoryOpenById[cid] == null) {
          backgroundCategoryOpenById[cid] = false;
        }
        var open = backgroundCategoryOpenById[cid] === true;
        return (
          '<details class="app-bg-category" data-bg-category="' +
          escapeHtml(cid) +
          '" ' +
          (open ? "open" : "") +
          ">" +
          '<summary class="app-bg-category-summary">' +
          escapeHtml(backgroundCategoryDisplayName(cid)) +
          ' <span class="app-muted">(' +
          String(items.length) +
          ")</span></summary>" +
          '<div class="app-bg-category-list">' +
          items
            .map(function (b) {
              return audioBuiltinRowMarkup(b, {
                showPinToMy: isWebPaidTierForAI(),
              });
            })
            .join("") +
          "</div>" +
          "</details>"
        );
      })
      .join("");
    if (audioSearchQuery && !sections.replace(/\s/g, "")) {
      list.innerHTML =
        '<p class="app-muted audio-app-lede">No background audio matches your search.</p>';
      return;
    }
    list.innerHTML = renderAdminCloudBackgroundsSection() + sections;
    bindAdminCloudBackgroundActions(list);
    bindAudioTrackRowHandlers(list);
  }

  function renderAudioMyList() {
    var list = document.getElementById("audio-my-list");
    if (!list) return;
    var audioSearchQuery = normalizeSectionSearchQuery(sectionSearchQuery.audio);
    var none = availableBackgrounds.find(function (b) {
      return b.id === "bg-none";
    });
    if (none && audioSearchQuery && !textMatchesSectionSearch(none.name, audioSearchQuery)) {
      none = null;
    }
    var users = mergedUserBackgroundMetas().filter(function (m) {
      if (!m || !m.id) return false;
      return !audioSearchQuery || textMatchesSectionSearch(m.name, audioSearchQuery);
    });
    var savedMap = loadSavedAppBackgroundIdSet();
    var pinned = allAppBackgroundTracksIncludingCloud().filter(function (b) {
      if (b.id === "bg-none" || !savedMap[b.id]) return false;
      return !audioSearchQuery || textMatchesSectionSearch(b.name, audioSearchQuery);
    });
    var parts = [];
    parts.push("<p class=\"app-muted audio-my-lede\">");
    parts.push(
      "Your imports sync across devices on Starter and Creator. This browser also keeps a local copy for faster mixing."
    );
    var quotaLine = webCustomBackgroundQuotaLineHtml();
    if (quotaLine) parts.push(" " + quotaLine);
    parts.push("</p>");
    if (none) {
      parts.push('<div class="app-bg-none-row">' + audioBuiltinRowMarkup(none, { showPinToMy: false }) + "</div>");
    }
    if (users.length) {
      parts.push('<p class="app-muted audio-my-subhdr" style="margin:0.65rem 0 0.35rem;font-weight:600;">Your imports</p>');
      users.forEach(function (m) {
        if (!m || !m.id) return;
        parts.push(audioUserImportRowMarkup(m));
      });
    }
    if (pinned.length) {
      parts.push(
        '<p class="app-muted audio-my-subhdr" style="margin:0.75rem 0 0.35rem;font-weight:600;">Shortcuts from App Audio</p>'
      );
      pinned.forEach(function (b) {
        parts.push(audioSavedShortcutRowMarkup(b));
      });
    }
    if (!users.length && !pinned.length) {
      parts.push(
        audioSearchQuery
          ? '<div class="app-empty-hint" style="margin-top:0.5rem;">No background audio matches your search.</div>'
          : '<div class="app-empty-hint" style="margin-top:0.5rem;">Use <strong>Import audio</strong> above, or open <strong>App Audio</strong> and tap <strong>Add to My Audio</strong> on a track.</div>'
      );
    }
    list.innerHTML = parts.join("");
    bindAudioTrackRowHandlers(list);
  }

  function syncAudioPageSegmentedPill() {
    var wrap = document.getElementById("audio-segmented-tabs");
    if (!wrap) return;
    var activeBtn =
      wrap.querySelector('.app-tab-btn[data-audio-page-tab="' + activeAudioPageTab + '"]') ||
      wrap.querySelector(".app-tab-btn.is-active");
    if (!activeBtn) return;
    wrap.style.setProperty("--voice-pill-x", activeBtn.offsetLeft + "px");
    wrap.style.setProperty("--voice-pill-w", activeBtn.offsetWidth + "px");
    wrap.classList.add("is-ready");
    wrap.classList.remove("is-pulsing");
    void wrap.offsetWidth;
    wrap.classList.add("is-pulsing");
  }

  function renderAudioPageSubtab() {
    var myBtn = document.getElementById("audio-tab-my");
    var appBtn = document.getElementById("audio-tab-app");
    var myPanel = document.getElementById("audio-sub-my");
    var appPanel = document.getElementById("audio-sub-app");
    if (myBtn) myBtn.classList.toggle("is-active", activeAudioPageTab === "my-audio");
    if (appBtn) appBtn.classList.toggle("is-active", activeAudioPageTab === "app-audio");
    if (myBtn) myBtn.classList.toggle("is-tier-locked", !isWebPaidTierForAI());
    if (myPanel) myPanel.hidden = activeAudioPageTab !== "my-audio";
    if (appPanel) appPanel.hidden = activeAudioPageTab !== "app-audio";
    var myTools = document.getElementById("audio-my-only-toolbar");
    if (myTools) myTools.style.display = activeAudioPageTab === "my-audio" ? "" : "none";
    try {
      localStorage.setItem(PREF_AUDIO_PAGE_SUB_KEY, activeAudioPageTab);
    } catch (_e) {}
    syncAudioPageSegmentedPill();
    requestAnimationFrame(function () {
      syncSubnavStickyOffset();
    });
  }

  function renderAudioPage() {
    renderAudioMyList();
    renderAudioAppList();
    renderAudioPageSubtab();
    syncAudioImportQuotaUi();
  }

  function renderBackgrounds() {
    renderAudioPage();
  }

  function setAccountMessage(text, kind) {
    postScreenMessage("account-message", text, kind);
  }

  function setPrivacyMessage(text, kind) {
    postScreenMessage("account-privacy-message", text, kind);
  }

  function userHasAppleProvider() {
    if (!currentUser || !currentUser.providerData) return false;
    return currentUser.providerData.some(function (p) {
      return p && p.providerId === "apple.com";
    });
  }

  function syncAccountAppleLinkUI() {
    var statusEl = document.getElementById("account-apple-link-status");
    if (!statusEl) return;
    var linked = userHasAppleProvider();
    statusEl.textContent = linked
      ? "Apple ID is linked to this account (Sign in with Apple works on the iOS app)."
      : "Apple Sign In on the web is unavailable while iOS and web share one Firebase Apple Services ID. Use the iOS app to sign in with Apple.";
  }

  function friendlyAppleLinkError(err) {
    if (!err) return "Could not link Apple ID.";
    if (err.code === "auth/credential-already-in-use") {
      return (
        "This Apple ID is already linked to another Focus Shift account. " +
        "Sign in with Apple only if that is your main account, or remove the duplicate relay user in Firebase Authentication."
      );
    }
    if (err.code === "auth/popup-closed-by-user") return "";
    if (err.code === "auth/provider-already-linked") {
      syncAccountAppleLinkUI();
      return "Apple ID is already linked to this account.";
    }
    return err.message || "Could not link Apple ID.";
  }

  function linkAppleToCurrentAccount() {
    if (!currentUser) {
      return Promise.reject(new Error("You must be signed in."));
    }
    if (userHasAppleProvider()) {
      syncAccountAppleLinkUI();
      return Promise.resolve();
    }
    var provider = new firebase.auth.OAuthProvider("apple.com");
    provider.addScope("email");
    provider.addScope("name");
    return currentUser
      .linkWithPopup(provider)
      .then(function () {
        return currentUser.reload();
      })
      .then(function () {
        syncAccountAppleLinkUI();
        return syncUserProfileDocFromAuthUser(currentUser);
      })
      .then(function () {
        setPrivacyMessage("Apple ID linked. You can now sign in with Apple on the login page.", "success");
      });
  }

  function ensureSignedInUserProfile(user, existing, fillMissingNames) {
    if (!user) return Promise.resolve();
    if (!window.fsUserProfileDoc) {
      return Promise.reject(new Error("Profile helper failed to load."));
    }
    var payload = window.fsUserProfileDoc.buildMergePayload(user, existing || {}, null, {
      fillMissingNames: !!fillMissingNames,
    });
    payload.updatedAt = firebase.firestore.FieldValue.serverTimestamp();
    payload.authType = user.isAnonymous
      ? "anonymous"
      : ((user.providerData && user.providerData[0] && user.providerData[0].providerId) || "password");
    if (!existing || !existing.createdAt) {
      payload.createdAt = firebase.firestore.FieldValue.serverTimestamp();
    }
    var commit = function () {
      return db.collection("users").doc(user.uid).set(payload, { merge: true });
    };
    if (typeof user.getIdToken !== "function") return commit();
    return user.getIdToken().then(commit);
  }

  function syncUserProfileDocFromAuthUser(user) {
    return ensureSignedInUserProfile(user, currentUserProfile || {}, false);
  }

  function jsonReplacer(_key, value) {
    if (value && typeof value.toDate === "function") {
      try {
        return value.toDate().toISOString();
      } catch (_e) {
        return null;
      }
    }
    if (value && typeof value.path === "string" && typeof value.id === "string" && value.parent) {
      try {
        return value.path;
      } catch (_e2) {
        return null;
      }
    }
    return value;
  }

  function exportWebAccountDataJson() {
    if (!currentUser) {
      setPrivacyMessage("You must be signed in to export data.", "error");
      return;
    }
    setPrivacyMessage("Preparing export…", "");
    var uid = currentUser.uid;
    var profileRef = db.collection("users").doc(uid);
    Promise.all([
      profileRef.get(),
      profileRef.collection("scripts").get(),
      profileRef.collection("playlists").get(),
      profileRef.collection("clonedVoices").get().catch(function () {
        return { docs: [] };
      }),
    ])
      .then(function (results) {
        var profileSnap = results[0];
        var scriptsSnap = results[1];
        var playlistsSnap = results[2];
        var clonedSnap = results[3];
        var payload = {
          exportedAt: new Date().toISOString(),
          user: {
            uid: uid,
            email: currentUser.email || "",
            displayName: currentUser.displayName || "",
          },
          profile: profileSnap.exists ? profileSnap.data() || {} : {},
          scripts: scriptsSnap.docs.map(function (d) {
            return { id: d.id, data: d.data() || {} };
          }),
          playlists: playlistsSnap.docs.map(function (d) {
            return { id: d.id, data: d.data() || {} };
          }),
          clonedVoices: clonedSnap.docs
            ? clonedSnap.docs.map(function (d) {
                return { id: d.id, data: d.data() || {} };
              })
            : [],
        };
        var json = JSON.stringify(payload, jsonReplacer, 2);
        var blob = new Blob([json], { type: "application/json;charset=utf-8" });
        var url = URL.createObjectURL(blob);
        var a = document.createElement("a");
        a.href = url;
        a.download = "focushift-web-export-" + uid + "-" + Date.now() + ".json";
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        setPrivacyMessage("Export downloaded.", "success");
      })
      .catch(function (e) {
        setPrivacyMessage(e.message || "Could not export data.", "error");
      });
  }

  function hasActiveAppStoreSubscriptionWeb() {
    return profileUsesAppStoreBilling() && isWebPaidTierForAI();
  }

  function accountDeleteBillingNoticeWeb() {
    if (hasActiveAppStoreSubscriptionWeb()) {
      return (
        "Cancel your App Store subscription before you can delete this account. On iPhone or iPad: Settings → Apple ID → Subscriptions → Focus Shift. " +
        "App Store and web billing are separate — deleting here does not cancel Apple billing."
      );
    }
    if (profileUsesStripeBilling() && isWebPaidTierForAI()) {
      return (
        "Your Stripe subscription will be canceled immediately when you delete this account. You will not be charged again. " +
        "This also removes your sign-in and deletes your cloud library (scripts, playlists, cloned voices, and hosted audio). Export first if you need a copy."
      );
    }
    return (
      "This removes your sign-in and deletes your cloud library (scripts, playlists, cloned voices, and hosted audio). Export first if you need a copy. " +
      "Other devices signed into this account will lose access."
    );
  }

  function syncAccountDeleteModalUi() {
    var noticeEl = document.getElementById("account-delete-notice");
    var blockEl = document.getElementById("account-delete-appstore-block");
    var confirmBtn = document.getElementById("account-delete-confirm");
    var phraseEl = document.getElementById("account-delete-phrase");
    if (noticeEl) noticeEl.textContent = accountDeleteBillingNoticeWeb();
    var blocked = hasActiveAppStoreSubscriptionWeb();
    if (blockEl) blockEl.hidden = !blocked;
    if (confirmBtn && phraseEl) {
      var phraseOk = phraseEl.value.trim().toUpperCase() === "DELETE";
      confirmBtn.disabled = !phraseOk || blocked;
    }
  }

  function openAccountDeleteModal() {
    var bd = document.getElementById("account-delete-backdrop");
    var phraseEl = document.getElementById("account-delete-phrase");
    var errEl = document.getElementById("account-delete-error");
    var confirmBtn = document.getElementById("account-delete-confirm");
    if (!bd || !phraseEl) return;
    phraseEl.value = "";
    if (confirmBtn) confirmBtn.disabled = true;
    syncAccountDeleteModalUi();
    if (errEl) {
      errEl.style.display = "none";
      errEl.textContent = "";
    }
    if (!cloudFunctions && errEl) {
      errEl.style.display = "block";
      errEl.textContent =
        "Firebase Functions client did not load. Ensure firebase-functions-compat.js is on the page, then reload.";
    }
    bd.hidden = false;
    setTimeout(function () {
      try {
        phraseEl.focus();
      } catch (_e) {}
    }, 80);
  }

  function closeAccountDeleteModal() {
    var bd = document.getElementById("account-delete-backdrop");
    if (bd) bd.hidden = true;
    var phraseEl = document.getElementById("account-delete-phrase");
    if (phraseEl) phraseEl.value = "";
    var errEl = document.getElementById("account-delete-error");
    if (errEl) {
      errEl.style.display = "none";
      errEl.textContent = "";
    }
    var confirmBtn = document.getElementById("account-delete-confirm");
    if (confirmBtn) confirmBtn.disabled = true;
  }

  function runDeleteAccountWeb() {
    if (!currentUser) {
      setPrivacyMessage("You are not signed in.", "error");
      return;
    }
    if (hasActiveAppStoreSubscriptionWeb()) {
      setPrivacyMessage(
        "Cancel your App Store subscription on iPhone or iPad first (Settings → Apple ID → Subscriptions), then delete your account.",
        "error"
      );
      syncAccountDeleteModalUi();
      return;
    }
    if (!cloudFunctions) {
      setPrivacyMessage(
        "Firebase Functions client is not available. Reload after deploy, or contact support.",
        "error"
      );
      return;
    }
    var phraseEl = document.getElementById("account-delete-phrase");
    var errEl = document.getElementById("account-delete-error");
    var confirmBtn = document.getElementById("account-delete-confirm");
    var phrase = (phraseEl && phraseEl.value.trim()) || "";
    if (phrase.toUpperCase() !== "DELETE") {
      if (errEl) {
        errEl.style.display = "block";
        errEl.textContent = "Type DELETE to confirm.";
      }
      return;
    }
    if (errEl) {
      errEl.style.display = "none";
      errEl.textContent = "";
    }
    if (confirmBtn) confirmBtn.disabled = true;
    var fn = cloudFunctions.httpsCallable("deleteOwnAccount");
    fn({ confirmationPhrase: phrase })
      .then(function () {
        closeAccountDeleteModal();
        closeAccountModal();
        return auth.signOut();
      })
      .then(function () {
        redirectLogin();
      })
      .catch(function (e) {
        if (confirmBtn) confirmBtn.disabled = false;
        var code = (e && e.code) || "";
        var msg = (e && e.message) || code || "Account deletion failed.";
        if (code === "functions/not-found") {
          msg =
            "Server step not found. Deploy the deleteOwnAccount Cloud Function (see functions/index.js), then try again.";
        } else if (
          code === "functions/failed-precondition" ||
          String(msg).toLowerCase().indexOf("app store subscription") >= 0
        ) {
          msg =
            "Cancel your App Store subscription on iPhone or iPad first (Settings → Apple ID → Subscriptions), then try again.";
        } else if (
          String(msg).toLowerCase().indexOf("stripe subscription") >= 0 ||
          String(msg).toLowerCase().indexOf("manage billing") >= 0
        ) {
          // keep server message for Stripe cancel failures
        } else if (
          code === "auth/requires-recent-login" ||
          String(msg).toLowerCase().indexOf("recent login") >= 0
        ) {
          msg =
            "For security, sign out and sign back in, then try deleting again within a few minutes.";
        }
        if (errEl) {
          errEl.style.display = "block";
          errEl.textContent = msg;
        }
        setPrivacyMessage(msg, "error");
      });
  }

  function updateAccountLastLoginLabel() {
    var el = document.getElementById("account-last-login");
    if (!el) return;
    var lastLogin =
      currentUser &&
      currentUser.metadata &&
      currentUser.metadata.lastSignInTime;
    el.textContent = formatDateString(lastLogin);
  }

  function saveAccountDisplayName() {
    if (!currentUser) return;
    var input = document.getElementById("account-display-name");
    var name = ((input && input.value) || "").trim();
    if (!name) {
      setAccountMessage("Display name cannot be empty.", "error");
      return;
    }
    setAccountMessage("Saving...", "");
    currentUser
      .updateProfile({ displayName: name })
      .then(function () {
        return db
          .collection("users")
          .doc(currentUser.uid)
          .set(
            {
              displayName: name,
              updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
            },
            { merge: true }
          );
      })
      .then(function () {
        setAccountMessage("Display name saved successfully.", "success");
      })
      .catch(function (e) {
        setAccountMessage(e.message || "Could not save display name. Please try again.", "error");
      });
  }

  function sendPasswordResetFromAccount() {
    if (!currentUser || !currentUser.email) {
      setAccountMessage("No email found for this account.", "error");
      return;
    }
    auth
      .sendPasswordResetEmail(currentUser.email)
      .then(function () {
        setAccountMessage("Password reset email sent. Check your inbox.", "success");
      })
      .catch(function (e) {
        setAccountMessage(e.message || "Could not send reset email. Please try again.", "error");
      });
  }

  function refreshSessionToken() {
    if (!currentUser) return;
    setAccountMessage("Refreshing session...", "");
    currentUser
      .getIdToken(true)
      .then(function () {
        return currentUser.reload();
      })
      .then(function () {
        currentUser = auth.currentUser || currentUser;
        updateAccountLastLoginLabel();
        db.collection("users")
          .doc(currentUser.uid)
          .get()
          .then(function (snap) {
            currentUserProfile = snap.exists ? snap.data() || {} : currentUserProfile;
            renderAccountInsights();
          })
          .catch(function () {});
        setAccountMessage("Session refreshed. Account details are up to date.", "success");
      })
      .catch(function (e) {
        setAccountMessage(e.message || "Could not refresh session. Please try again.", "error");
      });
  }

  function selectedCategory() {
    return (
      surveyCategories.find(function (c) {
        return c.id === activeCategoryId;
      }) || surveyCategories[0]
    );
  }

  function scriptsWithAudioCount() {
    return currentScripts.filter(function (s) {
      return !!(s.audioURL && String(s.audioURL).trim());
    }).length;
  }


  function formatCount(v) {
    var n = Number(v);
    if (!isFinite(n) || n < 0) return "-";
    if (Math.floor(n) !== n) return String(n.toFixed(1));
    return String(n);
  }

  function formatBytesHuman(v) {
    var n = Number(v);
    if (!isFinite(n) || n <= 0) return "-";
    var units = ["B", "KB", "MB", "GB", "TB"];
    var i = 0;
    while (n >= 1024 && i < units.length - 1) {
      n = n / 1024;
      i += 1;
    }
    var precision = n >= 100 ? 0 : n >= 10 ? 1 : 2;
    return n.toFixed(precision) + " " + units[i];
  }


  function importedAudioCount() {
    return currentScripts.filter(function (s) {
      var hasAudio = !!(s.audioURL && String(s.audioURL).trim());
      var noText = !((s.text || "").trim());
      return hasAudio && noText;
    }).length;
  }

  function getWebDeviceId() {
    try {
      var existing = localStorage.getItem(WEB_DEVICE_ID_KEY);
      if (existing && String(existing).trim()) return String(existing).trim();
      var id = "web-" + (window.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36));
      localStorage.setItem(WEB_DEVICE_ID_KEY, id);
      return id;
    } catch (_e) {
      return "web-" + Date.now().toString(36);
    }
  }

  function webDeviceDisplayName() {
    var label = "Web browser";
    try {
      if (navigator.userAgentData && navigator.userAgentData.platform) {
        label = "Web (" + navigator.userAgentData.platform + ")";
      } else if (/iPhone|iPad|iPod/i.test(navigator.userAgent)) {
        label = "Web (iOS)";
      } else if (/Android/i.test(navigator.userAgent)) {
        label = "Web (Android)";
      } else if (/Mac/i.test(navigator.userAgent)) {
        label = "Web (Mac)";
      } else if (/Windows/i.test(navigator.userAgent)) {
        label = "Web (Windows)";
      }
    } catch (_e2) {}
    return label;
  }

  function registerWebDeviceRecord(uid) {
    if (!uid) return Promise.resolve();
    var deviceId = getWebDeviceId();
    return db
      .collection("users")
      .doc(uid)
      .collection("devices")
      .doc(deviceId)
      .set(
        {
          name: webDeviceDisplayName(),
          lastActiveAt: firebase.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
  }

  function estimateCloudStorageBytes(uid) {
    if (!uid || typeof firebase.storage !== "function") return Promise.resolve(null);
    var rootRef = firebase.storage().ref("users/" + uid + "/audios");
    return rootRef
      .listAll()
      .then(function (list) {
        if (!list.items.length) return 0;
        return Promise.all(
          list.items.map(function (itemRef) {
            return itemRef
              .getMetadata()
              .then(function (meta) {
                return meta && meta.size ? Number(meta.size) : 0;
              })
              .catch(function () {
                return 0;
              });
          })
        ).then(function (sizes) {
          return sizes.reduce(function (sum, n) {
            return sum + (isFinite(n) ? n : 0);
          }, 0);
        });
      })
      .catch(function () {
        return null;
      });
  }

  function webTierDeviceLimit(tier) {
    if (tier === "pro") return 8;
    if (tier === "starter") return 3;
    if (tier === "creator") return 5;
    return 2;
  }

  /** Mirrors iOS `SubscriptionGating.maxCustomBackgrounds` — null = unlimited. */
  function webTierMaxCustomBackgrounds(tier) {
    if (tier === "starter") return 5;
    if (tier === "creator" || tier === "pro") return null;
    return 0;
  }

  function webCustomBackgroundCount() {
    return mergedUserBackgroundMetas().length;
  }

  function canAddWebCustomBackground() {
    if (!isWebPaidTierForAI()) return false;
    var limit = webTierMaxCustomBackgrounds(resolvedSubscriptionTier());
    if (limit === null) return true;
    return webCustomBackgroundCount() < limit;
  }

  function webCustomBackgroundLimitExceededMessage() {
    var tier = resolvedSubscriptionTier();
    var limit = webTierMaxCustomBackgrounds(tier);
    var count = webCustomBackgroundCount();
    var tierName =
      tier === "pro" ? "Pro" : tier === "creator" ? "Creator" : tier === "starter" ? "Starter" : "Free";
    if (limit === null) return "";
    return (
      "Your " +
      tierName +
      " plan allows " +
      String(limit) +
      " custom background" +
      (limit === 1 ? "" : "s") +
      ". You have " +
      String(count) +
      ". Delete an import or upgrade to Creator/Pro for unlimited."
    );
  }

  function webCustomBackgroundQuotaLineHtml() {
    if (!isWebPaidTierForAI()) return "";
    var limit = webTierMaxCustomBackgrounds(resolvedSubscriptionTier());
    if (limit === null) return "";
    return (
      '<span class="audio-import-quota">Imports: ' +
      String(webCustomBackgroundCount()) +
      " / " +
      String(limit) +
      ".</span>"
    );
  }

  function syncAudioImportQuotaUi() {
    var btn = document.getElementById("btn-audio-import");
    if (!btn) return;
    var atLimit = isWebPaidTierForAI() && !canAddWebCustomBackground();
    btn.disabled = atLimit;
    btn.setAttribute("aria-disabled", atLimit ? "true" : "false");
    btn.title = atLimit ? webCustomBackgroundLimitExceededMessage() : "";
  }

  function webTierUsageLimits(tier) {
    if (tier === "starter") {
      return { scriptsLimit: 50, wordsLimit: 3000, ttsLimit: 15000 };
    }
    if (tier === "creator") {
      return { scriptsLimit: null, wordsLimit: 8000, ttsLimit: 40000 };
    }
    if (tier === "pro") {
      return { scriptsLimit: null, wordsLimit: 16000, ttsLimit: 80000 };
    }
    // Free lifetime taste (matches Cloud Functions TIER_RULES.free; counters never reset).
    return { scriptsLimit: 1, wordsLimit: 400, ttsLimit: 2000 };
  }

  function usageDocInt(usage, key) {
    if (!usage || usage[key] == null) return 0;
    var n = Number(usage[key]);
    return isFinite(n) ? Math.max(0, Math.floor(n)) : 0;
  }

  function formatInsightsLimit(n) {
    if (n === null || typeof n === "undefined") return "Unlimited";
    var num = Number(n);
    if (!isFinite(num)) return "-";
    if (num >= 999999) return "Unlimited";
    return num.toLocaleString();
  }

  function formatUsageRatio(used, limit) {
    if (limit === null) return formatInsightsInt(used) + " (unlimited)";
    return formatInsightsInt(used) + " / " + formatInsightsLimit(limit);
  }

  function formatSubscriptionTierSourceLabel(profile) {
    if (!profile) return "Not set";
    var src = String(profile.subscriptionTierSource || profile.subscriptionSource || "")
      .trim()
      .toLowerCase();
    if (src === "stripe") return "Web (Stripe)";
    if (src === "store") return "App Store";
    if (src === "manual") return "Complimentary";
    if (src) return src.charAt(0).toUpperCase() + src.slice(1);
    return "Not set";
  }

  function formatBillingIntervalLabel(profile) {
    if (!profile) return "";
    var raw = String(profile.subscriptionBillingInterval || "")
      .trim()
      .toLowerCase();
    if (raw === "monthly" || raw === "month") return "Monthly";
    if (raw === "yearly" || raw === "year" || raw === "annual") return "Yearly";
    return "";
  }

  function isQuotaLimitError(error) {
    var msg = String((error && error.message) || error || "").toLowerCase();
    return (
      msg.indexOf("word limit") >= 0 ||
      msg.indexOf("tts limit") >= 0 ||
      msg.indexOf("monthly script quota") >= 0 ||
      msg.indexOf("step-up") >= 0 ||
      msg.indexOf("usage add-on") >= 0 ||
      msg.indexOf("usage pack") >= 0 ||
      msg.indexOf("quota reached") >= 0
    );
  }

  function handleQuotaLimitError(message) {
    if (!isQuotaLimitError(message)) return false;
    showAppBanner(
      "Usage limit reached",
      "Add a usage pack in Account Settings to keep creating scripts and voice audio this billing period. Tap here to open Account.",
      "info",
      {
        autoDismiss: false,
        onTap: function () {
          openAccountModal({ focusUsageAddOn: true });
        },
      }
    );
    return true;
  }

  function scrollToUsageAddOnSection() {
    var section = document.getElementById("account-ai-usage-group");
    if (!section || section.hidden) return;
    setAccountModalTab("settings");
    setTimeout(function () {
      section.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }, 120);
  }

  function renderUsageAddOnSection() {
    var host = document.getElementById("account-ai-usage-addon-host");
    if (!host) return;

    if (hasUnlimitedUsage()) {
      host.innerHTML = "";
      return;
    }

    var tier = resolvedSubscriptionTier();
    if (tier !== "starter" && tier !== "creator" && tier !== "pro") {
      host.innerHTML = "";
      return;
    }

    var wordsLabel = STEP_UP_WORDS_BONUS.toLocaleString();
    var ttsLabel = STEP_UP_TTS_BONUS.toLocaleString();
    var freeStepUpKnown = accountInsightsSnapshot.freeStepUpEnabled !== null;
    var freeStepUp = accountInsightsSnapshot.freeStepUpEnabled === true;
    var billingChannel = resolveSubscriptionBillingChannel();

    var ledeText =
      "Adds +" + wordsLabel + " AI words and +" + ttsLabel + " voice (TTS) characters for this billing period. You can purchase more than once.";
    var actionText = "Buy usage add-on";
    var actionHidden = true;
    var actionMode = "";
    var noteText = "Loading usage add-on options…";

    if (!freeStepUpKnown && accountInsightsSnapshot.loading) {
      /* defaults above */
    } else if (freeStepUp) {
      actionText = "Add " + wordsLabel + " words & " + ttsLabel + " TTS";
      actionHidden = false;
      actionMode = "complimentary";
      noteText = "Complimentary while beta top-ups are enabled (same as iOS).";
    } else if (billingChannel === "stripe" && accountInsightsSnapshot.stepUpStripeConfigured) {
      var priceLabel = accountInsightsSnapshot.stepUpStripePriceDisplay;
      actionText = priceLabel ? "Buy usage pack (" + priceLabel + ")" : "Buy usage pack";
      actionHidden = false;
      actionMode = "stripe";
      noteText =
        "One-time purchase via Stripe Checkout (your subscription is billed on the web). Limits update after payment.";
    } else if (billingChannel === "store") {
      actionText = "Buy usage add-on (App Store)";
      actionHidden = false;
      actionMode = "appstore";
      noteText =
        "Your plan is billed through the App Store. Purchase the usage pack in the Focus Shift iOS app (Sandbox works for TestFlight testing).";
    } else if (billingChannel === "stripe" && !accountInsightsSnapshot.stepUpStripeConfigured) {
      noteText =
        "Stripe usage add-on checkout is not configured yet (set STRIPE_PRICE_STEPUP on the API function).";
    } else {
      actionText = "Buy usage add-on";
      actionHidden = false;
      actionMode = "appstore";
      noteText =
        "If you subscribed on iPhone or iPad, buy the pack in the iOS app. If you subscribed on the web with Stripe, contact support if checkout is missing.";
    }

    host.innerHTML =
      '<div class="account-ios-addon">' +
      accountIosGroupHeader("Usage add-on", null, null) +
      '<p class="account-ios-addon__lede">' +
      escapeHtml(ledeText) +
      "</p>" +
      '<button type="button" class="app-btn app-btn-primary account-ios-addon__action" id="account-usage-addon-action"' +
      (actionHidden ? " hidden" : "") +
      (actionMode ? ' data-stepup-mode="' + escapeHtml(actionMode) + '"' : "") +
      ">" +
      escapeHtml(actionText) +
      "</button>" +
      '<p class="account-ios-addon__note app-muted">' +
      escapeHtml(noteText) +
      "</p>" +
      "</div>";
  }

  function applyComplimentaryStepUp() {
    if (!currentUser) return Promise.reject(new Error("Sign in required."));
    var tier = resolvedSubscriptionTier();
    if (tier !== "starter" && tier !== "creator" && tier !== "pro") {
      return Promise.reject(new Error("Usage add-ons require a paid plan."));
    }
    if (accountInsightsSnapshot.freeStepUpEnabled === false) {
      return Promise.reject(new Error("Complimentary top-ups are disabled. Use the iOS app to buy a usage add-on."));
    }
    var btn = document.getElementById("account-usage-addon-action");
    if (btn) btn.disabled = true;
    return currentUser
      .getIdToken(true)
      .then(function (token) {
        return fetch(backendBaseURL() + "/usage/stepup", {
          method: "POST",
          headers: {
            Authorization: "Bearer " + token,
            "Content-Type": "application/json",
          },
          body: "{}",
        }).then(function (resp) {
          return resp.json().then(function (json) {
            if (!resp.ok) {
              throw new Error((json && json.error) || "Could not apply usage add-on.");
            }
            return json;
          });
        });
      })
      .then(function () {
        setAccountMessage("Usage add-on applied for this billing period.", "success");
        showAppBanner("Usage add-on applied", "Your word and TTS limits were increased for this period.", "success");
        return refreshAccountInsightsFromCloud();
      })
      .finally(function () {
        if (btn) btn.disabled = false;
        renderUsageAddOnSection();
      });
  }

  function formatInsightsInt(n) {
    var num = Number(n);
    if (!isFinite(num)) return "-";
    return Math.floor(num).toLocaleString();
  }

  function firestoreDateLabel(val) {
    if (!val) return "";
    try {
      if (val.toDate) return formatDate(val);
      if (val instanceof Date) return formatDate(val);
    } catch (_e) {}
    return "";
  }

  function refreshAccountInsightsFromCloud() {
    if (!currentUser) return Promise.resolve();
    var uid = currentUser.uid;
    accountInsightsSnapshot.loading = true;
    accountInsightsSnapshot.error = null;
    renderAccountInsights();

    return currentUser
      .getIdToken(true)
      .then(function (token) {
        return fetch(backendBaseURL() + "/usage/refresh", {
          method: "POST",
          headers: {
            Authorization: "Bearer " + token,
            "Content-Type": "application/json",
          },
          body: "{}",
        })
          .then(function (resp) {
            if (!resp || !resp.ok) return null;
            return resp.json().catch(function () {
              return null;
            });
          })
          .then(function (json) {
            if (json && typeof json.unlimitedUsage === "boolean") {
              accountInsightsSnapshot.unlimitedUsage = json.unlimitedUsage;
            }
            if (json && typeof json.freeStepUpEnabled === "boolean") {
              accountInsightsSnapshot.freeStepUpEnabled = json.freeStepUpEnabled;
            }
            if (json && typeof json.stepUpStripeConfigured === "boolean") {
              accountInsightsSnapshot.stepUpStripeConfigured = json.stepUpStripeConfigured;
            }
            if (json && json.stepUpStripePriceDisplay) {
              accountInsightsSnapshot.stepUpStripePriceDisplay = String(json.stepUpStripePriceDisplay);
            } else if (json && json.stepUpStripeConfigured === false) {
              accountInsightsSnapshot.stepUpStripePriceDisplay = null;
            }
            if (json && json.stripePlanPrices && typeof json.stripePlanPrices === "object") {
              accountInsightsSnapshot.stripePlanPrices = json.stripePlanPrices;
            }
          })
          .catch(function () {
            return null;
          });
      })
      .then(function () {
        return registerWebDeviceRecord(uid);
      })
      .then(function () {
        return Promise.all([
          db.collection("users").doc(uid).collection("meta").doc("usage").get(),
          db.collection("users").doc(uid).collection("devices").get(),
          db.collection("users").doc(uid).collection("shareAudience").get(),
          estimateCloudStorageBytes(uid),
        ]);
      })
      .then(function (results) {
        var usageSnap = results[0];
        var devicesSnap = results[1];
        var audienceSnap = results[2];
        accountInsightsSnapshot.usage = usageSnap.exists ? usageSnap.data() || {} : {};
        accountInsightsSnapshot.devices = devicesSnap.docs.map(function (doc) {
          var data = doc.data() || {};
          return {
            id: doc.id,
            name: (data.name && String(data.name)) || "Device",
            lastActiveAt: data.lastActiveAt || null,
            isCurrent: doc.id === getWebDeviceId(),
          };
        });
        accountInsightsSnapshot.shareAudienceCount = audienceSnap.size;
        accountInsightsSnapshot.storageBytes = results[3];
        accountInsightsSnapshot.loading = false;
        accountInsightsSnapshot.error = null;
        renderAccountInsights();
        renderUsageAddOnSection();
        syncAccountPlanPriceLabels();
      })
      .catch(function (e) {
        accountInsightsSnapshot.loading = false;
        accountInsightsSnapshot.error = (e && e.message) || "Could not load account usage.";
        renderAccountInsights();
      });
  }

  function renderAccountSubscriptionBillingRows() {
    var el = document.getElementById("account-subscription-billing-rows");
    if (!el) return;
    var tier = resolvedSubscriptionTier();
    if (tier === "free") {
      el.hidden = true;
      el.innerHTML = "";
      return;
    }
    el.hidden = false;
    var interval = formatBillingIntervalLabel(currentUserProfile) || "—";
    var billedVia = formatSubscriptionTierSourceLabel(currentUserProfile);
    var rows =
      accountIosKvRow("Billing period", interval) + accountIosKvRow("Billed via", billedVia);
    if (profileUsesComplimentaryBilling()) {
      rows +=
        '<p class="app-muted account-subscription-desc" style="margin:0.35rem 0 0;">Complimentary access (not tied to App Store or Stripe billing).</p>';
    }
    el.innerHTML = rows;
  }

  function profileIsComplimentaryManual() {
    if (!currentUserProfile) return false;
    var tier = resolvedSubscriptionTier();
    if (tier !== "starter" && tier !== "creator" && tier !== "pro") return false;
    var src = String(
      currentUserProfile.subscriptionTierSource || currentUserProfile.subscriptionSource || ""
    )
      .trim()
      .toLowerCase();
    return src === "manual";
  }

  function hasUnlimitedUsage() {
    if (currentUserProfile && currentUserProfile.isAdmin === true) return true;
    if (accountInsightsSnapshot.unlimitedUsage === true) return true;
    return profileIsComplimentaryManual();
  }

  function profileUsesComplimentaryBilling() {
    return resolveSubscriptionBillingChannel() === "manual";
  }

  function webBetaBannerDismissed() {
    try {
      return localStorage.getItem(WEB_BETA_BANNER_DISMISS_KEY) === "1";
    } catch (_e) {
      return false;
    }
  }

  function dismissWebBetaBanner() {
    try {
      localStorage.setItem(WEB_BETA_BANNER_DISMISS_KEY, "1");
    } catch (_e) {}
    syncWebBetaUi();
  }

  function isWebPublicBetaActive() {
    if (!WEB_PUBLIC_BETA_MODE || !currentUser) return false;
    if (profileUsesComplimentaryBilling()) return false;
    return resolvedSubscriptionTier() === "free";
  }

  function webBetaCheckoutBlockedMessage() {
    return "Web subscriptions open at launch. During beta you can browse the App Library and listen on the Free plan. Invited testers receive complimentary access from the team.";
  }

  function guardWebBetaStripeCheckout() {
    if (!isWebPublicBetaActive()) return false;
    setAccountMessage(webBetaCheckoutBlockedMessage(), "info");
    showAppBanner("Beta — subscriptions coming soon", webBetaCheckoutBlockedMessage(), "info", {
      duration: 9000,
    });
    return true;
  }

  function syncWebBetaUi() {
    var banner = document.getElementById("web-beta-banner");
    if (banner) {
      banner.hidden = !isWebPublicBetaActive() || webBetaBannerDismissed();
    }
    syncAccountPlansPanelForBilling();
    var viewPlansBtn = document.getElementById("account-btn-view-plans");
    if (viewPlansBtn && viewPlansBtn.getAttribute("aria-expanded") !== "true") {
      viewPlansBtn.textContent = viewPlansButtonLabelCollapsed();
    }
  }

  function renderAccountAiUsagePanel() {
    var group = document.getElementById("account-ai-usage-group");
    var el = document.getElementById("account-ai-usage-panel");
    if (!group || !el) return;

    var tier = resolvedSubscriptionTier();
    if (tier !== "starter" && tier !== "creator" && tier !== "pro") {
      group.hidden = true;
      el.innerHTML = "";
      return;
    }
    group.hidden = false;

    if (accountInsightsSnapshot.loading) {
      el.innerHTML = '<p class="account-ios-loading">Loading usage…</p>';
      return;
    }

    if (accountInsightsSnapshot.error) {
      el.innerHTML =
        '<p class="app-inline-msg error" style="margin:0 0 0.5rem;">' +
        escapeHtml(accountInsightsSnapshot.error) +
        '</p><button type="button" class="app-btn app-btn-secondary" id="account-insights-retry">Try again</button>';
      var retryBtn = document.getElementById("account-insights-retry");
      if (retryBtn) {
        retryBtn.addEventListener("click", function () {
          refreshAccountInsightsFromCloud().then(function () {
            setAccountMessage("Usage statistics updated.", "success");
          });
        });
      }
      return;
    }

    var limits = webTierUsageLimits(tier);
    var usage = accountInsightsSnapshot.usage || {};
    var scriptsUsed = usageDocInt(usage, "scriptsThisMonth");
    var wordsUsed = usageDocInt(usage, "wordsThisMonth");
    var ttsUsed = usageDocInt(usage, "ttsCharactersThisMonth");
    var unlimited = hasUnlimitedUsage();
    var stepUpWords = usageDocInt(usage, "stepUpWordsThisMonth");
    var stepUpTts = usageDocInt(usage, "stepUpTtsCharactersThisMonth");
    var effectiveWordsLimit = unlimited
      ? null
      : limits.wordsLimit > 0
        ? limits.wordsLimit + stepUpWords
        : limits.wordsLimit;
    var effectiveTtsLimit = unlimited
      ? null
      : limits.ttsLimit > 0
        ? limits.ttsLimit + stepUpTts
        : limits.ttsLimit;

    var usageResetLabel = "";
    if (usage.usagePeriodEnd) {
      usageResetLabel = firestoreDateLabel(usage.usagePeriodEnd);
    } else if (usage.monthStart) {
      usageResetLabel = firestoreDateLabel(usage.monthStart);
    }

    var meters =
      accountUsageMeterHtml("Scripts", scriptsUsed, unlimited ? null : limits.scriptsLimit) +
      accountUsageMeterHtml("Words", wordsUsed, effectiveWordsLimit) +
      accountUsageMeterHtml(
        "Voice audio (TTS)",
        ttsUsed,
        effectiveTtsLimit,
        unlimited ? "tracked for visibility" : "characters remaining"
      );

    var unlimitedNote = unlimited
      ? '<p class="app-muted account-ios-unlimited-note" style="margin:0 0 0.5rem;">Unlimited AI words and voice (TTS) on this account.</p>'
      : "";

    var resetRow = usageResetLabel
      ? '<p class="account-ios-reset-line"><span aria-hidden="true">↻</span> Resets: ' +
        escapeHtml(usageResetLabel) +
        "</p>"
      : "";

    el.innerHTML =
      unlimitedNote +
      '<div class="account-ios-usage-meters">' +
      meters +
      "</div>" +
      resetRow +
      '<div class="account-ios-action-row account-ios-action-row--refresh">' +
      '<button type="button" class="app-btn app-btn-secondary account-ios-action-row__btn" id="account-refresh-ai-usage">Refresh AI Usage</button>' +
      accountInfoButtonHtml("account-ai-usage-info", "AI script usage help") +
      "</div>";

    var refreshAiBtn = document.getElementById("account-refresh-ai-usage");
    if (refreshAiBtn && !refreshAiBtn._bound) {
      refreshAiBtn._bound = true;
      refreshAiBtn.addEventListener("click", function () {
        refreshAccountInsightsFromCloud().then(function () {
          setAccountMessage("AI usage refreshed.", "success");
        });
      });
    }
  }

  function renderAccountLibraryPanel() {
    var el = document.getElementById("account-library-panel");
    if (!el) return;

    if (accountInsightsSnapshot.loading) {
      el.innerHTML = '<p class="account-ios-loading">Loading statistics…</p>';
      return;
    }

    var storageDisplay = "—";
    if (accountInsightsSnapshot.storageBytes !== null) {
      storageDisplay = formatBytesHuman(accountInsightsSnapshot.storageBytes);
    } else if (accountInsightsSnapshot.storageBytes === 0) {
      storageDisplay = "0 B";
    }

    el.innerHTML =
      accountIosStatRow("Scripts", formatCount(currentScripts.length)) +
      accountIosStatRow("Scripts with audio", formatCount(scriptsWithAudioCount())) +
      accountIosStatRow("Imported audio", formatCount(importedAudioCount())) +
      accountIosStatRow("Storage used", storageDisplay);
  }

  function renderAccountDevicesSummary() {
    var label = document.getElementById("account-device-count-label");
    var sharingBtn = document.getElementById("account-scroll-sharing");
    if (!label) return;

    var tier = resolvedSubscriptionTier();
    var deviceLimit = webTierDeviceLimit(tier);
    var deviceCount = (accountInsightsSnapshot.devices || []).length;
    if (accountInsightsSnapshot.loading) {
      label.textContent = "—";
    } else {
      label.textContent = String(deviceCount) + " of " + String(deviceLimit);
    }

    var sharingVal = document.getElementById("account-shared-listeners-value");
    var canShareListeners = tier === "creator" || tier === "pro";
    if (sharingBtn) sharingBtn.hidden = !canShareListeners;
    if (sharingVal) {
      if (!canShareListeners) sharingVal.textContent = "—";
      else if (accountInsightsSnapshot.loading || accountInsightsSnapshot.shareAudienceCount == null) {
        sharingVal.textContent = "—";
      } else {
        sharingVal.textContent = formatUsageRatio(
          accountInsightsSnapshot.shareAudienceCount || 0,
          webShareRecipientCap(tier) || CREATOR_SHARE_RECIPIENT_CAP
        );
      }
    }
  }

  function renderAccountInsights() {
    renderAccountSubscriptionBillingRows();
    renderAccountAiUsagePanel();
    renderAccountLibraryPanel();
    renderAccountDevicesSummary();
    syncAccountSubscriptionHeadline();
    renderUsageAddOnSection();
  }

  function subscriptionTierDisplayName() {
    var t = resolvedSubscriptionTier();
    if (t === "starter") return "Starter";
    if (t === "creator") return "Creator";
    if (t === "pro") return "Pro";
    return "Free";
  }

  function subscriptionTierDescriptionWeb() {
    var t = resolvedSubscriptionTier();
    if (profileUsesComplimentaryBilling()) {
      return "Complimentary access with paid-tier features.";
    }
    if (t === "starter") {
      return "Create personalized affirmation audio from your goals — optionally in your own voice.";
    }
    if (t === "creator") {
      return "Higher creation limits, plus share your audio with others.";
    }
    if (t === "pro") {
      return "For coaches and teams — share with up to 100 listeners, with double the creation room.";
    }
    if (isWebPublicBetaActive()) {
      return "Beta tester on the Free plan — browse sample audio in the App Library. Upgrade later to create personalized audio.";
    }
    return "Try one free personalized script + audio on Free. Upgrade to create more — optionally in your own voice.";
  }

  function subscriptionPlanHeadlineWeb() {
    var name = subscriptionTierDisplayName();
    var tier = resolvedSubscriptionTier();
    if (tier === "free") return "Your plan: " + name;
    if (profileUsesComplimentaryBilling()) {
      return "Your plan: " + name + " (Complimentary)";
    }
    var interval = formatBillingIntervalLabel(currentUserProfile);
    if (interval) return "Your plan: " + name + " (" + interval + ")";
    return "Your plan: " + name;
  }

  function resolveSubscriptionBillingChannel() {
    if (!currentUserProfile) return "unknown";
    var tier = resolvedSubscriptionTier();
    if (tier === "free") return "unknown";
    var src = String(
      currentUserProfile.subscriptionTierSource || currentUserProfile.subscriptionSource || ""
    )
      .trim()
      .toLowerCase();
    if (src === "manual") return "manual";
    if (src === "store") return "store";
    if (src === "stripe") return "stripe";
    if (currentUserProfile.stripeSubscriptionId) return "stripe";
    if (currentUserProfile.stripeCustomerId) return "stripe";
    return "store";
  }

  function profileUsesStripeBilling() {
    return resolveSubscriptionBillingChannel() === "stripe";
  }

  function profileUsesAppStoreBilling() {
    return resolveSubscriptionBillingChannel() === "store";
  }

  function openAppStoreStepUpInstructions() {
    setAccountMessage(
      "Usage add-ons on App Store plans are purchased in the Focus Shift iOS app. Open the app on iPhone or iPad → Account → Manage Account → AI Usage. In TestFlight/Sandbox, sign in with your Sandbox Apple ID when prompted.",
      "info"
    );
    showAppBanner(
      "Purchase in the iOS app",
      "Web checkout is for Stripe-billed plans only. App Store subscribers buy usage packs inside the iPhone/iPad app (Sandbox works for testing).",
      "info",
      { duration: 9000 }
    );
  }

  function syncAccountBillingButtons() {
    var stripe = profileUsesStripeBilling();
    var complimentary = profileUsesComplimentaryBilling();
    var tier = resolvedSubscriptionTier();
    var manageBillingRow = document.getElementById("account-manage-billing-row");
    var manageSubsRow = document.getElementById("account-manage-subscriptions-row");
    var manageRow = document.getElementById("account-ios-manage-row");
    var syncCloudBtn = document.getElementById("account-sync-cloud");
    var viewPlansBtn = document.getElementById("account-btn-view-plans");
    var hideBilling = !stripe || complimentary;
    var hideSubs = tier === "free" || stripe || complimentary;
    if (manageBillingRow) manageBillingRow.hidden = hideBilling;
    if (manageSubsRow) manageSubsRow.hidden = hideSubs;
    if (manageRow) manageRow.hidden = hideBilling && hideSubs;
    if (viewPlansBtn) viewPlansBtn.hidden = complimentary;
    if (syncCloudBtn) syncCloudBtn.hidden = !isWebPaidTier();
  }

  function viewPlansButtonLabelCollapsed() {
    if (isWebPublicBetaActive()) {
      return "About beta access";
    }
    if (profileUsesAppStoreBilling() && resolvedSubscriptionTier() !== "free") {
      return "View plans";
    }
    return "View plans & upgrade";
  }

  function syncAccountPlanPriceLabels() {
    var prices = accountInsightsSnapshot.stripePlanPrices || {};
    var fallbacks = {
      "starter-month": "$6.99/mo",
      "starter-year": null,
      "creator-month": "$14.99/mo",
      "creator-year": null,
      "pro-month": "$29.99/mo",
      "pro-year": "$299.99/yr",
    };
    document.querySelectorAll("[data-stripe-plan-price]").forEach(function (el) {
      var key = (el.getAttribute("data-stripe-plan-price") || "").trim();
      var label = prices[key] || fallbacks[key] || "—";
      if (key === "starter-month" && appliedPromoFromProfile()) {
        el.textContent = "1 month free, then " + label;
      } else {
        el.textContent = label;
      }
    });
  }

  function appliedPromoFromProfile() {
    var profile = currentUserProfile || {};
    if (profile.promoConvertedAt) return "";
    return String(profile.promoCode || "").trim().toUpperCase();
  }

  function syncAccountPromoCodeUI() {
    var appliedEl = document.getElementById("account-promo-applied");
    var formEl = document.getElementById("account-promo-form");
    var code = appliedPromoFromProfile();
    var label = String((currentUserProfile && currentUserProfile.promoOfferLabel) || "1 month free of Starter");
    if (appliedEl) {
      appliedEl.hidden = !code;
      appliedEl.textContent = code ? code + " applied. " + label + "." : "";
    }
    if (formEl) formEl.hidden = !!code;
  }

  function redeemAccountPromoCode() {
    if (!currentUser) return;
    var input = document.getElementById("account-promo-input");
    var code = input ? String(input.value || "").trim() : "";
    if (!code) {
      setAccountMessage("Enter a code.", "error");
      return;
    }
    setAccountMessage("Applying code…", "");
    currentUser
      .getIdToken(true)
      .then(function (token) {
        return backendRequest("/promo/redeem", token, { code: code, platform: "web" });
      })
      .then(function (json) {
        if (!json || !json.ok) {
          throw new Error((json && json.error) || "Could not apply that code.");
        }
        currentUserProfile = Object.assign({}, currentUserProfile || {}, {
          promoCode: json.code,
          promoOfferLabel: json.offerLabel || "1 month free of Starter",
          promoConvertedAt: null,
        });
        if (input) input.value = "";
        syncAccountPromoCodeUI();
        syncAccountPlanPriceLabels();
        setAccountMessage(
          (json.already ? json.code + " is already applied. " : json.code + " applied. ") +
            (json.offerLabel || "1 month free of Starter"),
          "success"
        );
      })
      .catch(function (err) {
        setAccountMessage(err.message || "Could not apply that code.", "error");
      });
  }

  function syncAccountPlansPanelForBilling() {
    var stripeWrap = document.getElementById("account-plans-stripe-wrap");
    var appStoreWrap = document.getElementById("account-plans-appstore-wrap");
    var betaWrap = document.getElementById("account-plans-beta-wrap");
    var manualPaid = profileUsesComplimentaryBilling();
    var storePaid = !manualPaid && profileUsesAppStoreBilling() && resolvedSubscriptionTier() !== "free";
    var betaActive = isWebPublicBetaActive();
    if (betaWrap) betaWrap.hidden = !betaActive;
    if (stripeWrap) stripeWrap.hidden = manualPaid || storePaid || betaActive;
    if (appStoreWrap) appStoreWrap.hidden = manualPaid || !storePaid;
    var btn = document.getElementById("account-btn-view-plans");
    if (btn && btn.getAttribute("aria-expanded") !== "true") {
      btn.textContent = viewPlansButtonLabelCollapsed();
    }
    syncAccountPlanPriceLabels();
    syncAccountPromoCodeUI();
  }

  function syncAccountSubscriptionHeadline() {
    var headlineEl = document.getElementById("account-subscription-headline");
    var descEl = document.getElementById("account-subscription-description");
    if (!headlineEl || !descEl) return;
    headlineEl.textContent = subscriptionPlanHeadlineWeb();
    descEl.textContent = subscriptionTierDescriptionWeb();
    var tier = resolvedSubscriptionTier();
    headlineEl.classList.remove("tier-free", "tier-starter", "tier-creator", "tier-pro");
    headlineEl.classList.add("tier-" + tier);
    syncAccountBillingButtons();
    syncAccountPlansPanelForBilling();
    syncPaidFeatureControls();
    syncWebBetaUi();
    syncMiniPlayerVolumeUi();
  }

  function resetAccountPlansPanel() {
    var panel = document.getElementById("account-plans-panel");
    var btn = document.getElementById("account-btn-view-plans");
    if (panel) panel.hidden = true;
    if (btn) {
      btn.setAttribute("aria-expanded", "false");
      btn.textContent = viewPlansButtonLabelCollapsed();
    }
    syncAccountPlansPanelForBilling();
  }

  function openAccountDevicesModal() {
    var bd = document.getElementById("account-devices-backdrop");
    if (!bd || !currentUser) return;
    var lede = document.getElementById("account-devices-lede");
    var limit = webTierDeviceLimit(resolvedSubscriptionTier());
    if (lede) {
      lede.textContent =
        "You can use up to " +
        String(limit) +
        " device" +
        (limit === 1 ? "" : "s") +
        " on your plan. Remove a device to sign in on another.";
    }
    renderAccountDevicesModalContent(true);
    bd.hidden = false;
    refreshAccountInsightsFromCloud().then(function () {
      renderAccountDevicesModalContent(false);
      renderAccountDevicesSummary();
    });
  }

  function closeAccountDevicesModal() {
    var bd = document.getElementById("account-devices-backdrop");
    if (bd) bd.hidden = true;
  }

  function renderAccountDevicesModalContent(loading) {
    var body = document.getElementById("account-devices-modal-body");
    if (!body) return;
    if (loading || accountInsightsSnapshot.loading) {
      body.innerHTML = '<p class="app-muted" style="margin:0;">Loading devices…</p>';
      return;
    }
    if (accountInsightsSnapshot.error) {
      body.innerHTML =
        '<p class="app-inline-msg error" style="margin:0;">' + escapeHtml(accountInsightsSnapshot.error) + "</p>";
      return;
    }
    var devices = accountInsightsSnapshot.devices || [];
    var currentId = getWebDeviceId();
    if (!devices.length) {
      body.innerHTML = '<p class="app-muted" style="margin:0;">No registered devices yet.</p>';
      return;
    }
    body.innerHTML =
      '<ul class="account-sheet-list">' +
      devices
        .map(function (d) {
          var isCurrent = d.id === currentId || d.isCurrent;
          var lastLine = isCurrent
            ? '<span class="account-sheet-item__meta account-sheet-item__meta--current">This browser</span>'
            : '<span class="account-sheet-item__meta">Last active on this device</span>';
          var removeBtn = isCurrent
            ? ""
            : '<button type="button" class="app-btn app-btn-secondary account-device-remove" data-device-id="' +
              escapeHtml(d.id) +
              '">Remove</button>';
          return (
            '<li class="account-sheet-list-item">' +
            '<div class="account-sheet-item__main">' +
            '<div class="account-sheet-item__title">' +
            escapeHtml(d.name || "Device") +
            "</div>" +
            lastLine +
            "</div>" +
            removeBtn +
            "</li>"
          );
        })
        .join("") +
      "</ul>";
    body.querySelectorAll(".account-device-remove").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var deviceId = btn.getAttribute("data-device-id");
        if (!deviceId || !currentUser) return;
        if (!window.confirm("Remove this device? It will need to sign in again.")) return;
        btn.disabled = true;
        db.collection("users")
          .doc(currentUser.uid)
          .collection("devices")
          .doc(deviceId)
          .delete()
          .then(function () {
            setAccountMessage("Device removed.", "success");
            return refreshAccountInsightsFromCloud();
          })
          .then(function () {
            renderAccountDevicesModalContent(false);
            renderAccountDevicesSummary();
          })
          .catch(function (e) {
            setAccountMessage((e && e.message) || "Could not remove device.", "error");
          })
          .finally(function () {
            btn.disabled = false;
          });
      });
    });
  }

  function openAccountSharingModal() {
    if (!isWebCreatorTier()) {
      setAccountMessage("Shared listeners require the Creator or Pro plan.", "info");
      return;
    }
    var bd = document.getElementById("account-sharing-backdrop");
    if (!bd) return;
    bd.hidden = false;
    refreshShareManagementPanel();
  }

  function closeAccountSharingModal() {
    var bd = document.getElementById("account-sharing-backdrop");
    if (bd) bd.hidden = true;
  }

  function syncAccountSharedListenersRow() {
    var sharingBtn = document.getElementById("account-scroll-sharing");
    if (sharingBtn) sharingBtn.hidden = !isWebCreatorTier();
  }

  function setHomeFlowStep(step, displayName) {
    homeFlowStep = step;
    renderHomeFlow(displayName || "");
  }

  function restoreSurveyFormFromClarifySnapshot(snap) {
    if (!snap) return;
    if (snap.listenMode) selectedListenMode = normalizeListenMode(snap.listenMode);
    homeDeepenState = {
      displayName: snap.displayName || "",
      cat: snap.cat,
      q1: snap.q1 || "",
      q2: snap.q2 || "",
      intakeObstacle: snap.intakeObstacle || "",
      intakeContext: snap.intakeContext || "",
      intakeFeeling: snap.intakeFeeling || "",
      tone: snap.tone || "Calming",
      length: snap.length || "Medium",
      perspective: snap.perspective || "First person",
      useNameInScript: !!snap.useNameInScript,
      listenMode: selectedListenMode,
      clarifyingAnswers: snap.answers || snap.clarifyingAnswers || {},
      followUpStep: snap.followUpStep || snap.currentIndex || 0,
      personalFlat: snap.personalFlat || null,
    };
    setTimeout(function () {
      fillSurveyFormFromDeepen();
    }, 0);
  }

  function abandonClarifyAndReturnToSurvey(displayName) {
    var snap = homeClarifyFlow;
    homeClarifyFlow = null;
    generationMessage("", "");
    setHomeFlowStep("survey", displayName);
    restoreSurveyFormFromClarifySnapshot(snap);
  }

  function syncHomeSectionHeader(displayName) {
    var header = document.getElementById("home-section-header");
    var titleEl = document.getElementById("home-section-title");
    if (!header || !titleEl) return;

    var oldBack = document.getElementById("home-flow-back");
    if (oldBack) oldBack.remove();

    if (homeFlowStep === "landing") {
      titleEl.hidden = false;
      titleEl.textContent = "Home";
      return;
    }

    var back = document.createElement("button");
    back.type = "button";
    back.id = "home-flow-back";
    back.className = "playlist-back-arrow-btn home-flow-back-btn";
    back.textContent = "←";

    if (homeFlowStep === "path") {
      back.setAttribute("aria-label", "Back to home");
      titleEl.hidden = false;
      titleEl.textContent = "Create";
      back.addEventListener("click", function () {
        setHomeFlowStep("landing", displayName);
      });
    } else if (homeFlowStep === "category") {
      back.setAttribute("aria-label", "Back to create options");
      titleEl.hidden = false;
      titleEl.textContent = "Choose a category";
      back.addEventListener("click", function () {
        setHomeFlowStep("path", displayName);
      });
    } else if (homeFlowStep === "intention") {
      back.setAttribute("aria-label", "Back to categories");
      titleEl.hidden = false;
      titleEl.textContent = "Create";
      back.addEventListener("click", function () {
        setHomeFlowStep("category", displayName);
      });
    } else if (homeFlowStep === "listen") {
      back.setAttribute("aria-label", "Back");
      titleEl.hidden = false;
      titleEl.textContent = isRepeatListen() ? "When you'll press play" : "When you'll listen";
      back.addEventListener("click", function () {
        setHomeFlowStep("intention", displayName);
      });
    } else if (homeFlowStep === "blocks") {
      back.setAttribute("aria-label", "Back");
      titleEl.hidden = true;
      back.addEventListener("click", function () {
        backFromBlocks(displayName);
      });
    } else if (homeFlowStep === "length") {
      back.setAttribute("aria-label", "Back to when you'll listen");
      titleEl.hidden = false;
      titleEl.textContent = "Length";
      back.addEventListener("click", function () {
        setHomeFlowStep("listen", displayName);
      });
    } else if (homeFlowStep === "quickstart") {
      back.setAttribute("aria-label", quickStartPageIndex > 0 ? "Previous question" : "Back to categories");
      titleEl.hidden = false;
      titleEl.textContent = "Quick start";
      back.addEventListener("click", function () {
        if (quickStartPageIndex > 0) {
          quickStartPageIndex -= 1;
          renderHomeFlow(displayName);
          return;
        }
        setHomeFlowStep("category", displayName);
      });
    } else if (homeFlowStep === "survey") {
      back.setAttribute("aria-label", "Back");
      titleEl.hidden = true;
      back.addEventListener("click", function () {
        if (isQuickStartPath() && (completeBlocks().length || selectedParts.length)) {
          blockPart = selectedFeelings.length ? "scene" : "feel";
          setHomeFlowStep("blocks", displayName);
          return;
        }
        if (isQuickStartPath()) {
          setHomeFlowStep("quickstart", displayName);
          return;
        }
        syncHomeDeepenFromForm(displayName);
        setHomeFlowStep("listen", displayName);
      });
    } else if (homeFlowStep === "clarify") {
      back.setAttribute("aria-label", "Back to questions");
      titleEl.hidden = false;
      titleEl.textContent = "Clarifying";
      back.addEventListener("click", function () {
        abandonClarifyAndReturnToSurvey(displayName);
      });
    } else {
      titleEl.hidden = false;
      titleEl.textContent = "Home";
      return;
    }

    header.insertBefore(back, titleEl);
  }

  function resolvedSubscriptionTier() {
    if (!currentUserProfile) return "free";
    var raw = (currentUserProfile.subscriptionTier || "").toString().trim().toLowerCase();
    if (raw === "basic") return "starter";
    if (raw === "premium") return "creator";
    if (raw === "starter" || raw === "creator" || raw === "pro" || raw === "free") return raw;
    return "free";
  }

  function isWebPaidTier() {
    var t = resolvedSubscriptionTier();
    return t === "starter" || t === "creator" || t === "pro";
  }

  /** Creator or Pro — can mint listen-only share links. */
  function isWebCreatorTier() {
    var t = resolvedSubscriptionTier();
    return t === "creator" || t === "pro";
  }

  function webOutgoingShareCap(tier) {
    if (tier === "pro") return PRO_OUTGOING_SHARE_CAP;
    if (tier === "creator") return CREATOR_OUTGOING_SHARE_CAP;
    return 0;
  }

  function webShareRecipientCap(tier) {
    if (tier === "pro") return PRO_SHARE_RECIPIENT_CAP;
    if (tier === "creator") return CREATOR_SHARE_RECIPIENT_CAP;
    return 0;
  }

  function persistPendingShareToken(token) {
    try {
      if (token) localStorage.setItem(PENDING_SHARE_TOKEN_KEY, String(token));
      else localStorage.removeItem(PENDING_SHARE_TOKEN_KEY);
    } catch (_e) {}
  }

  function readPersistedPendingShareToken() {
    try {
      return (localStorage.getItem(PENDING_SHARE_TOKEN_KEY) || "").trim() || null;
    } catch (_e2) {
      return null;
    }
  }

  function clearPersistedPendingShareToken() {
    persistPendingShareToken(null);
  }

  function parseShareTokenFromLocation() {
    try {
      var params = new URLSearchParams(window.location.search || "");
      var fromQuery = (params.get("share") || "").trim();
      if (fromQuery) return fromQuery;
    } catch (_e) {}
    return null;
  }

  function clearShareTokenFromLocation() {
    try {
      var params = new URLSearchParams(window.location.search || "");
      if (!params.has("share")) return;
      params.delete("share");
      var qs = params.toString();
      var path = window.location.pathname + (qs ? "?" + qs : "") + (window.location.hash || "");
      window.history.replaceState({}, "", path);
    } catch (_e2) {}
  }

  function shareClaimErrorMessage(code) {
    if (code === "self") return "You cannot claim your own share link.";
    if (code === "inactive") return "This share is no longer active.";
    if (code === "missing") return "This link is invalid or expired.";
    return "Could not load this share link.";
  }

  function shareClaimFailureMessage(e) {
    var code = (e && e.code && String(e.code)) || "";
    var msg = (e && e.message && String(e.message).trim()) || "";
    if (code === "permission-denied" || code === "firestore/permission-denied" || msg === "Missing or insufficient permissions.") {
      return "Could not add this audio. The sender’s listener list may be full, or this share is no longer active.";
    }
    if (
      code === "unavailable" ||
      code === "deadline-exceeded" ||
      code === "firestore/unavailable" ||
      code === "firestore/deadline-exceeded" ||
      /network|offline|failed to fetch/i.test(msg)
    ) {
      return "Could not add this audio. Check your connection and try again.";
    }
    if (msg) return msg;
    return "Could not add this audio to your library. Try again.";
  }

  function setShareClaimUiState(state, message) {
    var adding = state === "adding";
    var failed = state === "error";
    var done = state === "success";
    var acceptBtn = document.getElementById("share-claim-accept");
    var retryBtn = document.getElementById("share-claim-retry");
    var openBtn = document.getElementById("share-claim-open");
    var dismissBtn = document.getElementById("share-claim-dismiss");
    var errEl = document.getElementById("share-claim-error");
    var statusEl = document.getElementById("share-claim-status");
    var dialog = document.querySelector("#share-claim-backdrop .share-claim-modal");
    if (dialog) dialog.setAttribute("aria-busy", adding ? "true" : "false");
    if (acceptBtn) {
      var blocked = acceptBtn.getAttribute("data-claim-unavailable") === "1";
      acceptBtn.hidden = failed || done;
      acceptBtn.classList.toggle("is-busy", adding);
      acceptBtn.setAttribute("aria-busy", adding ? "true" : "false");
      acceptBtn.textContent = adding ? "Adding\u2026" : "Add to My Library";
      acceptBtn.disabled = adding || blocked;
    }
    if (retryBtn) {
      retryBtn.hidden = !failed;
      retryBtn.disabled = false;
    }
    if (openBtn) openBtn.hidden = !done;
    if (dismissBtn) {
      dismissBtn.disabled = adding;
      dismissBtn.textContent = done ? "Done" : "Not now";
    }
    if (errEl) {
      errEl.hidden = !failed;
      errEl.textContent = failed ? message || "Could not add this audio to your library. Try again." : "";
    }
    if (statusEl) {
      statusEl.hidden = !done;
      statusEl.textContent = done ? "Added to your library" : "";
    }
  }

  function closeShareClaimModal(options) {
    if (shareClaimInFlight) return;
    var bd = document.getElementById("share-claim-backdrop");
    if (bd) bd.hidden = true;
    unlockAppBodyScroll();
    pendingShareClaimToken = null;
    pendingShareClaimInvite = null;
    shareClaimLibraryScriptId = null;
    shareClaimRequestId += 1;
    var opts = options || {};
    if (!opts.keepPersisted) clearPersistedPendingShareToken();
  }

  function openClaimedShareInLibrary() {
    var scriptId = shareClaimLibraryScriptId;
    closeShareClaimModal();
    activeLibraryTab = "my-library";
    sectionSearchQuery.library = "";
    var input = document.getElementById("section-search-input-library");
    if (input) input.value = "";
    var clearBtn = document.getElementById("section-search-clear-library");
    if (clearBtn) clearBtn.hidden = true;
    setAdminTab("library");
    if (scriptId) renderScripts(currentScripts, scriptId);
  }

  function openShareClaimModal(token, inviteData) {
    var bd = document.getElementById("share-claim-backdrop");
    if (!bd || !token) return;
    pendingShareClaimToken = token;
    persistPendingShareToken(token);
    var titleEl = document.getElementById("share-claim-title");
    var ledeEl = document.getElementById("share-claim-lede");
    var metaEl = document.getElementById("share-claim-meta");
    var acceptBtn = document.getElementById("share-claim-accept");
    var data = inviteData || {};
    var sender = (data.creatorDisplayName && String(data.creatorDisplayName).trim()) || "Someone";
    var audioTitle = (data.title && String(data.title).trim()) || "Shared audio";
    if (titleEl) titleEl.textContent = audioTitle;
    if (ledeEl) {
      ledeEl.textContent = sender + " shared Focus Shift audio with you.";
    }
    if (metaEl) {
      metaEl.innerHTML =
        '<p class="share-claim-meta-line"><strong>From:</strong> ' +
        escapeHtml(sender) +
        "</p>" +
        (data.audioURL && String(data.audioURL).trim()
          ? '<p class="share-claim-meta-line app-muted">Listen-only copy for My Library on this account.</p>'
          : '<p class="share-claim-meta-line app-inline-msg error">No audio URL on this share yet.</p>');
    }
    pendingShareClaimInvite = data;
    shareClaimLibraryScriptId = null;
    shareClaimInFlight = false;
    shareClaimRequestId += 1;
    if (acceptBtn) {
      var canAdd = data.active !== false && !!(data.audioURL && String(data.audioURL).trim());
      acceptBtn.setAttribute("data-claim-unavailable", canAdd ? "0" : "1");
    }
    setShareClaimUiState("idle");
    bd.hidden = false;
    lockAppBodyScroll();
  }

  function loadShareInviteForClaim(token) {
    if (!token || !currentUser) return Promise.resolve(null);
    return db
      .collection("shareInvites")
      .doc(token)
      .get()
      .then(function (snap) {
        if (!snap.exists) return { error: "missing" };
        var data = snap.data() || {};
        if (data.active === false) return { error: "inactive", data: data };
        if (data.creatorUid && data.creatorUid === currentUser.uid) return { error: "self", data: data };
        return { data: data };
      });
  }

  function incomingScriptFromClaimPayload(token, payload) {
    return scriptFromIncomingDocument({
      id: token,
      data: function () {
        return payload;
      },
    });
  }

  function showClaimedShareInLibraryNow(token, payload) {
    var claimedNow = new Date();
    var localPayload = Object.assign({}, payload, {
      shareToken: token,
      claimedAt: {
        toDate: function () { return claimedNow; },
        toMillis: function () { return claimedNow.getTime(); },
      },
    });
    var script = incomingScriptFromClaimPayload(token, localPayload);
    if (!script) return null;
    recentlyClaimedScriptIds[script.id] = true;
    incomingSharedApplySeq += 1;
    var rest = incomingSharedScripts.filter(function (s) {
      return s.id !== script.id;
    });
    incomingSharedScripts = [script].concat(rest);
    rebuildCurrentScriptsFromSources();
    return script.id;
  }

  function commitShareClaim(token, data, creatorUid, recipientUid, audienceSnap, sharingSnap, audienceRef, sharingMetaRef) {
    var recipientName =
      (typeof resolveDisplayNameForScript === "function" && resolveDisplayNameForScript("")) ||
      (currentUser.displayName && String(currentUser.displayName).trim()) ||
      ((currentUser.email || "").split("@")[0] || "Listener");
    var recipientEmail = (currentUser.email && String(currentUser.email).trim()) || "";
    var alreadyOnRoster = audienceSnap.exists;
    if (!alreadyOnRoster) {
      var sharingData = sharingSnap.exists ? sharingSnap.data() || {} : {};
      var count = Number(sharingData.listenerCount) || 0;
      var rosterCap = Number(sharingData.listenerCap) || CREATOR_SHARE_RECIPIENT_CAP;
      if (count >= rosterCap) {
        throw new Error(
          "The sender\u2019s listener list is full. They need to remove someone before new people can join."
        );
      }
    }
    var incomingRef = db
      .collection("users")
      .doc(recipientUid)
      .collection("incomingSharedScripts")
      .doc(token);
    var batch = db.batch();
    var audiencePayload = {
      claimToken: token,
      recipientDisplayName: recipientName,
    };
    if (recipientEmail) audiencePayload.recipientEmail = recipientEmail;
    if (!alreadyOnRoster) {
      audiencePayload.claimedAt = firebase.firestore.FieldValue.serverTimestamp();
    }
    batch.set(audienceRef, audiencePayload, { merge: true });
    if (!alreadyOnRoster) {
      var sharingData2 = sharingSnap.exists ? sharingSnap.data() || {} : {};
      var nextCount = (Number(sharingData2.listenerCount) || 0) + 1;
      batch.set(sharingMetaRef, { listenerCount: nextCount }, { merge: true });
    }
    var incomingPayload = {
      creatorUid: creatorUid,
      creatorDisplayName: data.creatorDisplayName || "Someone",
      sourceScriptId: data.scriptId || "",
      title: data.title || "Shared audio",
      text: data.text || "",
      audioURL: data.audioURL || "",
      voiceID: data.voiceID || "",
      backgroundID: data.backgroundID || "",
      claimedAt: firebase.firestore.FieldValue.serverTimestamp(),
      shareToken: token,
    };
    batch.set(incomingRef, incomingPayload, { merge: true });
    return batch.commit().then(function () {
      try {
        return showClaimedShareInLibraryNow(token, incomingPayload);
      } catch (_e) {
        return "incoming_" + token;
      }
    });
  }

  function claimShareToken(token) {
    if (!currentUser || !token) return Promise.reject(new Error("Sign in required."));
    var recipientUid = currentUser.uid;
    var inviteRef = db.collection("shareInvites").doc(token);
    var known = pendingShareClaimInvite || {};
    var knownCreator = known.creatorUid ? String(known.creatorUid) : "";
    var audienceRef = null;
    var sharingMetaRef = null;
    var reads = [inviteRef.get()];
    // The dialog already loaded this invite, so the roster reads can share that round trip.
    // The fresh invite read still runs in parallel and is what the write uses.
    if (knownCreator && knownCreator !== recipientUid) {
      audienceRef = db.collection("users").doc(knownCreator).collection("shareAudience").doc(recipientUid);
      sharingMetaRef = db.collection("users").doc(knownCreator).collection("meta").doc("sharing");
      reads.push(audienceRef.get(), sharingMetaRef.get());
    }
    return Promise.all(reads).then(function (snaps) {
      var inviteSnap = snaps[0];
      if (!inviteSnap.exists) throw new Error(shareClaimErrorMessage("missing"));
      var data = inviteSnap.data() || {};
      if (data.active === false) throw new Error(shareClaimErrorMessage("inactive"));
      var creatorUid = data.creatorUid;
      if (!creatorUid) throw new Error(shareClaimErrorMessage("missing"));
      if (creatorUid === recipientUid) throw new Error(shareClaimErrorMessage("self"));
      if (audienceRef && sharingMetaRef && creatorUid === knownCreator) {
        return commitShareClaim(token, data, creatorUid, recipientUid, snaps[1], snaps[2], audienceRef, sharingMetaRef);
      }
      audienceRef = db.collection("users").doc(creatorUid).collection("shareAudience").doc(recipientUid);
      sharingMetaRef = db.collection("users").doc(creatorUid).collection("meta").doc("sharing");
      return Promise.all([audienceRef.get(), sharingMetaRef.get()]).then(function (rosterSnaps) {
        return commitShareClaim(
          token,
          data,
          creatorUid,
          recipientUid,
          rosterSnaps[0],
          rosterSnaps[1],
          audienceRef,
          sharingMetaRef
        );
      });
    });
  }

  function maybePresentPendingShareClaim() {
    var fromUrl = parseShareTokenFromLocation();
    if (fromUrl) persistPendingShareToken(fromUrl);
    var token = fromUrl || readPersistedPendingShareToken();
    if (!token) return;
    if (!currentUser) return;
    loadShareInviteForClaim(token)
      .then(function (result) {
        if (!result || result.error) {
          setMessage(shareClaimErrorMessage((result && result.error) || "missing"), "error");
          clearShareTokenFromLocation();
          return;
        }
        openShareClaimModal(token, result.data);
        clearShareTokenFromLocation();
      })
      .catch(function (e) {
        setMessage((e && e.message) || "Could not load share link.", "error");
        clearShareTokenFromLocation();
      });
  }

  function beginShareClaim() {
    if (shareClaimInFlight || !pendingShareClaimToken) return;
    var token = pendingShareClaimToken;
    var requestId = ++shareClaimRequestId;
    shareClaimInFlight = true;
    setShareClaimUiState("adding");
    claimShareToken(token)
      .then(function (scriptId) {
        if (requestId !== shareClaimRequestId) return;
        shareClaimInFlight = false;
        shareClaimLibraryScriptId = scriptId || "incoming_" + token;
        clearPersistedPendingShareToken();
        var bd = document.getElementById("share-claim-backdrop");
        if (!bd || bd.hidden) {
          setMessage("Added to your library.", "success");
          return;
        }
        setShareClaimUiState("success");
      })
      .catch(function (e) {
        if (requestId !== shareClaimRequestId) return;
        shareClaimInFlight = false;
        var message = shareClaimFailureMessage(e);
        var bd = document.getElementById("share-claim-backdrop");
        if (!bd || bd.hidden) {
          setMessage(message, "error");
          return;
        }
        setShareClaimUiState("error", message);
      });
  }

  function bindShareClaimModal() {
    var dismiss = document.getElementById("share-claim-dismiss");
    var accept = document.getElementById("share-claim-accept");
    var retry = document.getElementById("share-claim-retry");
    var openBtn = document.getElementById("share-claim-open");
    var backdrop = document.getElementById("share-claim-backdrop");
    if (dismiss) {
      dismiss.addEventListener("click", function () {
        closeShareClaimModal();
      });
    }
    if (accept) {
      accept.addEventListener("click", function () {
        beginShareClaim();
      });
    }
    if (retry) {
      retry.addEventListener("click", function () {
        beginShareClaim();
      });
    }
    if (openBtn) {
      openBtn.addEventListener("click", function () {
        openClaimedShareInLibrary();
      });
    }
    if (backdrop) {
      backdrop.addEventListener("click", function (ev) {
        if (ev.target && ev.target.id === "share-claim-backdrop") closeShareClaimModal();
      });
    }
  }

  function renderShareManagementPanel() {
    var panel = document.getElementById("account-sharing-modal-body");
    if (!panel) return;
    syncAccountSharedListenersRow();
    if (shareManagementSnapshot.loading) {
      panel.innerHTML = '<p class="app-muted" style="margin:0;">Loading sharing lists…</p>';
      return;
    }
    if (shareManagementSnapshot.error) {
      panel.innerHTML =
        '<p class="app-inline-msg error" style="margin:0;">' +
        escapeHtml(shareManagementSnapshot.error) +
        "</p>";
      return;
    }
    var audience = shareManagementSnapshot.audience || [];
    var outgoing = shareManagementSnapshot.outgoing || [];
    var audienceHtml =
      audience.length === 0
        ? '<p class="app-muted" style="margin:0 0 0.75rem;">No listeners yet.</p>'
        : '<ul class="account-share-list">' +
          audience
            .map(function (m) {
              var label =
                (m.displayName && String(m.displayName).trim()) ||
                (m.email && String(m.email).trim()) ||
                m.recipientUid;
              return (
                '<li class="account-share-list-item">' +
                '<span class="account-share-list-label">' +
                escapeHtml(label) +
                "</span>" +
                '<button type="button" class="app-btn app-btn-secondary account-share-remove-listener" data-share-listener="' +
                escapeHtml(m.recipientUid) +
                '">Remove</button>' +
                "</li>"
              );
            })
            .join("") +
          "</ul>";
    var shareLinksOpenAttr = readAccountShareLinksSectionOpen() ? " open" : "";
    var outgoingBodyHtml =
      outgoing.length === 0
        ? '<p class="app-muted" style="margin:0;">No active share links.</p>'
        : '<ul class="account-share-list">' +
          outgoing
            .map(function (o) {
              var link = SHARE_UNIVERSAL_LINK_ORIGIN + o.token;
              return (
                '<li class="account-share-list-item account-share-list-item--stack">' +
                '<div><strong>' +
                escapeHtml(o.title || "Shared audio") +
                "</strong>" +
                '<div class="app-muted" style="font-size:0.78rem;word-break:break-all;">' +
                escapeHtml(link) +
                "</div></div>" +
                '<div class="account-share-link-actions">' +
                '<button type="button" class="app-btn app-btn-secondary account-share-copy" data-share-link="' +
                escapeHtml(link) +
                '">Copy link</button>' +
                '<button type="button" class="app-btn app-btn-secondary account-share-deactivate" data-share-token="' +
                escapeHtml(o.token) +
                '">Deactivate</button>' +
                "</div>" +
                "</li>"
              );
            })
            .join("") +
          "</ul>";
    var listenerCapUi = webShareRecipientCap(resolvedSubscriptionTier()) || CREATOR_SHARE_RECIPIENT_CAP;
    var outgoingCapUi = webOutgoingShareCap(resolvedSubscriptionTier()) || CREATOR_OUTGOING_SHARE_CAP;
    panel.innerHTML =
      "<h5>Listeners (" +
      String(audience.length) +
      " / " +
      String(listenerCapUi) +
      ")</h5>" +
      audienceHtml +
      '<details class="account-share-links-details" id="account-share-links-details"' +
      shareLinksOpenAttr +
      ' style="margin-top:1rem;">' +
      '  <summary class="account-share-links-summary" aria-label="Active share links, tap to expand or collapse">' +
      '    <span class="account-share-links-chevron" aria-hidden="true">▸</span>' +
      '    <span class="account-share-links-summary-title">Active share links (' +
      String(outgoing.length) +
      " / " +
      String(outgoingCapUi) +
      ")</span>" +
      "  </summary>" +
      '  <div class="account-share-links-body">' +
      outgoingBodyHtml +
      "  </div>" +
      "</details>";
    var shareLinksDetails = document.getElementById("account-share-links-details");
    if (shareLinksDetails) {
      shareLinksDetails.addEventListener("toggle", function () {
        writeAccountShareLinksSectionOpen(!!shareLinksDetails.open);
      });
    }
    panel.querySelectorAll(".account-share-remove-listener").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var uid = btn.getAttribute("data-share-listener");
        if (!uid || !currentUser) return;
        if (!window.confirm("Remove this listener? They will lose access to your shared audio.")) return;
        btn.disabled = true;
        db.collection("users")
          .doc(currentUser.uid)
          .collection("shareAudience")
          .doc(uid)
          .delete()
          .then(function () {
            setAccountMessage("Listener removed.", "success");
            return refreshShareManagementPanel().then(function () {
              renderAccountDevicesSummary();
            });
          })
          .catch(function (e) {
            setAccountMessage((e && e.message) || "Could not remove listener.", "error");
          })
          .finally(function () {
            btn.disabled = false;
          });
      });
    });
    panel.querySelectorAll(".account-share-copy").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var link = btn.getAttribute("data-share-link") || "";
        if (!link) return;
        if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
          navigator.clipboard.writeText(link).then(function () {
            setAccountMessage("Link copied. Paste it anywhere to share again.", "success");
          });
        } else {
          window.prompt("Copy this share link:", link);
        }
      });
    });
    panel.querySelectorAll(".account-share-deactivate").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var token = btn.getAttribute("data-share-token");
        if (!token || !currentUser) return;
        if (!window.confirm("Deactivate this share link? New listeners cannot claim it.")) return;
        btn.disabled = true;
        var batch = db.batch();
        batch.set(db.collection("shareInvites").doc(token), { active: false }, { merge: true });
        batch.delete(db.collection("users").doc(currentUser.uid).collection("outgoingShares").doc(token));
        batch
          .commit()
          .then(function () {
            setAccountMessage("Share link deactivated.", "success");
            return refreshShareManagementPanel();
          })
          .catch(function (e) {
            setAccountMessage((e && e.message) || "Could not deactivate share.", "error");
          })
          .finally(function () {
            btn.disabled = false;
          });
      });
    });
  }

  function refreshShareManagementPanel() {
    if (!currentUser || !isWebCreatorTier()) {
      shareManagementSnapshot = { audience: [], outgoing: [], loading: false, error: null };
      renderShareManagementPanel();
      return Promise.resolve();
    }
    var uid = currentUser.uid;
    shareManagementSnapshot.loading = true;
    shareManagementSnapshot.error = null;
    renderShareManagementPanel();
    return Promise.all([
      db.collection("users").doc(uid).collection("shareAudience").get(),
      db.collection("users").doc(uid).collection("outgoingShares").get(),
    ])
      .then(function (results) {
        var audienceSnap = results[0];
        var outgoingSnap = results[1];
        return Promise.all(
          audienceSnap.docs.map(function (doc) {
            var memberUid = doc.documentID;
            var claimedAt = (doc.data() || {}).claimedAt || null;
            var ad = doc.data() || {};
            var fromClaimName = (ad.recipientDisplayName && String(ad.recipientDisplayName).trim()) || "";
            var fromClaimEmail = (ad.recipientEmail && String(ad.recipientEmail).trim()) || "";
            return db
              .collection("users")
              .doc(memberUid)
              .get()
              .then(function (profileSnap) {
                var profile = profileSnap.exists ? profileSnap.data() || {} : {};
                return {
                  recipientUid: memberUid,
                  claimedAt: claimedAt,
                  displayName: fromClaimName || profile.displayName || "",
                  email: fromClaimEmail || profile.email || "",
                };
              })
              .catch(function () {
                return {
                  recipientUid: memberUid,
                  claimedAt: claimedAt,
                  displayName: fromClaimName,
                  email: fromClaimEmail,
                };
              });
          })
        ).then(function (audience) {
          var outgoing = outgoingSnap.docs.map(function (doc) {
            var d = doc.data() || {};
            return {
              token: doc.id,
              title: d.title || "",
              scriptId: d.scriptId || "",
              createdAt: d.createdAt || null,
            };
          });
          shareManagementSnapshot = {
            audience: audience,
            outgoing: outgoing,
            loading: false,
            error: null,
          };
          accountInsightsSnapshot.shareAudienceCount = audience.length;
          var listenerCapNow = webShareRecipientCap(resolvedSubscriptionTier());
          db.collection("users")
            .doc(uid)
            .collection("meta")
            .doc("sharing")
            .set(
              {
                listenerCount: audience.length,
                listenerCap: listenerCapNow || CREATOR_SHARE_RECIPIENT_CAP,
              },
              { merge: true }
            )
            .catch(function () {});
          renderShareManagementPanel();
          renderAccountInsights();
        });
      })
      .catch(function (e) {
        shareManagementSnapshot.loading = false;
        shareManagementSnapshot.error = (e && e.message) || "Could not load sharing lists.";
        renderShareManagementPanel();
      });
  }

  function makeShareInviteToken() {
    var bytes = new Uint8Array(16);
    var c = window.crypto || window.msCrypto;
    if (!c || !c.getRandomValues) {
      throw new Error("Secure random is not available in this browser.");
    }
    c.getRandomValues(bytes);
    var bin = "";
    for (var i = 0; i < bytes.length; i += 1) {
      bin += String.fromCharCode(bytes[i]);
    }
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");
  }

  /**
   * Creator-only: writes `shareInvites/{token}` + `users/{uid}/outgoingShares/{token}` like iOS `AudioShareService`.
   * Recipients open `https://focusshift.app/s/{token}` in the app (or web when claim UI exists).
   */
  function shareAudioFromScript(script) {
    if (!currentUser || !currentUser.uid) {
      setMessage("Sign in to share.", "error");
      return;
    }
    if (!isWebCreatorTier()) {
      setMessage("Sharing is available on the Creator or Pro plan.", "info");
      return;
    }
    var uid = currentUser.uid;
    var tier = resolvedSubscriptionTier();
    var outgoingCap = webOutgoingShareCap(tier);
    var listenerCap = webShareRecipientCap(tier);
    var outgoingCol = db.collection("users").doc(uid).collection("outgoingShares");
    outgoingCol
      .get()
      .then(function (snap) {
        var existingForScript = null;
        snap.docs.forEach(function (doc) {
          var d = doc.data() || {};
          if (d.scriptId && script && script.id && d.scriptId === script.id) {
            existingForScript = doc;
          }
        });
        if (existingForScript) {
          var existingLink = SHARE_UNIVERSAL_LINK_ORIGIN + existingForScript.id;
          if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
            return navigator.clipboard.writeText(existingLink).then(function () {
              setMessage(
                "Share link copied (reused existing link for this audio).",
                "success"
              );
            });
          }
          window.prompt("Copy this share link:", existingLink);
          setMessage("Share link ready.", "success");
          return;
        }
        if (snap.size >= outgoingCap) {
          setMessage(
            "You’ve reached the maximum number of active shares. Deactivate an old share in Account → Sharing management and try again.",
            "error"
          );
          return;
        }
        db.collection("users")
          .doc(uid)
          .collection("shareAudience")
          .get()
          .then(function (audSnap) {
            return db
              .collection("users")
              .doc(uid)
              .collection("meta")
              .doc("sharing")
              .set(
                {
                  listenerCount: audSnap.size,
                  listenerCap: listenerCap || CREATOR_SHARE_RECIPIENT_CAP,
                },
                { merge: true }
              );
          })
          .catch(function () {});
        var shareAudio = (script.audioURL && String(script.audioURL).trim()) || "";
        function proceedWithAudio(url) {
          var u = (url || "").trim();
          if (!u || u.toLowerCase().indexOf("http") !== 0) {
            setMessage(
              "No https audio link on this script yet. Generate audio (or wait for cloud sync), then try again — sharing uses the hosted URL listeners can play.",
              "error"
            );
            return;
          }
          var token;
          try {
            token = makeShareInviteToken();
          } catch (e) {
            setMessage((e && e.message) || "Could not create share link.", "error");
            return;
          }
          var creatorName = resolveDisplayNameForScript("") || "Someone";
          var batch = db.batch();
          var inviteRef = db.collection("shareInvites").doc(token);
          var outRef = outgoingCol.doc(token);
          batch.set(inviteRef, {
            creatorUid: uid,
            creatorDisplayName: creatorName,
            scriptId: script.id,
            title: script.title || "Shared audio",
            text: script.text || "",
            audioURL: u,
            voiceID: script.voiceID || "",
            backgroundID: script.backgroundID || "",
            createdAt: firebase.firestore.FieldValue.serverTimestamp(),
            active: true,
          });
          batch.set(outRef, {
            createdAt: firebase.firestore.FieldValue.serverTimestamp(),
            title: script.title || "",
            scriptId: script.id,
          });
          batch
            .commit()
            .then(function () {
              var link = SHARE_UNIVERSAL_LINK_ORIGIN + token;
              if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
                return navigator.clipboard.writeText(link).then(function () {
                  setMessage(
                    "Share link copied. Recipients sign in on iPhone, iPad, or the web app and open the link to add this audio to My Library.",
                    "success"
                  );
                });
              }
              window.prompt("Copy this share link:", link);
              setMessage("Share link created.", "success");
              return Promise.resolve();
            })
            .catch(function (e) {
              setMessage((e && e.message) || "Could not create share link.", "error");
            });
        }
        if (shareAudio && shareAudio.toLowerCase().indexOf("http") === 0) {
          proceedWithAudio(shareAudio);
        } else {
          scriptCollection(uid)
            .doc(script.id)
            .get()
            .then(function (docSnap) {
              var d = (docSnap.exists && docSnap.data()) || {};
              var remote = (d.audioURL && String(d.audioURL).trim()) || "";
              proceedWithAudio(remote || shareAudio);
            })
            .catch(function (e) {
              setMessage((e && e.message) || "Could not read script audio.", "error");
            });
        }
      })
      .catch(function (e) {
        setMessage((e && e.message) || "Could not check existing shares.", "error");
      });
  }

  function maxClarifyForWebTier(tier) {
    if (tier === "starter" || tier === "creator" || tier === "pro") {
      if (isQuickStartPath()) return 1;
      if (usesAdminPersonalQuestions()) return 2;
      return 3;
    }
    return 0;
  }

  function resolveDisplayNameForScript(displayName) {
    var d = (displayName || "").trim();
    if (d) return d;
    if (currentUserProfile && currentUserProfile.displayName) {
      return String(currentUserProfile.displayName).trim();
    }
    if (currentUser && currentUser.displayName) return String(currentUser.displayName).trim();
    return "";
  }

  function homeFirstName(raw) {
    var trimmed = String(raw || "").trim();
    if (!trimmed) return "";
    var token = trimmed.split(/\s+/)[0] || "";
    if (!token || token.toLowerCase() === "user") return "";
    return token;
  }

  function refreshWelcomeLine() {
    var el = document.querySelector(".app-welcome-line");
    if (!el) return;
    var name = resolvedWelcomeNickname("");
    el.innerHTML = name ? "Welcome, <strong>" + escapeHtml(name) + "</strong>" : "Welcome";
  }

  function resolvedWelcomeNickname(email) {
    var starter = "";
    try { starter = localStorage.getItem("focusshiftNewUserStarterFirstName") || ""; } catch (_e) {}
    var profile = "";
    if (currentUserProfile && currentUserProfile.firstName) profile = currentUserProfile.firstName;
    else if (currentUser && currentUser.displayName) profile = currentUser.displayName;
    return homeFirstName(starter) || homeFirstName(profile) || "";
  }

  function firstClarifyingQuestionLine(content) {
    var lines = String(content || "")
      .split(/\r?\n/)
      .map(function (l) {
        return l.trim();
      })
      .filter(Boolean);
    var line = lines[0] || "";
    line = line.replace(/^\d+\.\s*/, "").replace(/\*\*/g, "").trim();
    return line;
  }

  function buildAdminPersonalPayload(ctx, clarifyCount, cat, listenMode) {
    var intention = personalIntention();
    var length = normalizePersonalLength(ctx.length);
    var flat = ctx.personalFlat || {};
    var built = PersonalQuestions.buildPersonal(cat.id, intention, listenMode, flat, length);
    var questions = PersonalQuestions.questions(cat.id, intention, listenMode);
    var answersMap = {};
    answersMap[cat.id] = built.legacy;
    var intakeAnswers = {
      createPath: "full",
      intention: intention,
      whenChosen: "true",
      personal: built.personal,
      personalJson: JSON.stringify(built.personal),
    };
    if (built.context) intakeAnswers.context = built.context;
    if (built.feeling) intakeAnswers.feeling = built.feeling;
    if (built.obstacle) intakeAnswers.obstacle = built.obstacle;
    var third = (ctx.perspective || "").toLowerCase().indexOf("third") !== -1;
    return {
      categories: [
        {
          id: cat.id,
          name: cat.name,
          questions: questions.map(function (question) { return question.text; }),
        },
      ],
      answers: answersMap,
      clarifyingAnswers: ctx.clarifyingAnswers || {},
      intakeAnswers: intakeAnswers,
      listenMode: listenMode,
      tone: ctx.tone || "Calming",
      length: built.personal.length,
      clarifyCount: clarifyCount,
      tier: resolvedSubscriptionTier(),
      perspective: third ? "Third person" : "First person",
      useNameInScript: third ? !!ctx.useNameInScript : false,
      userName: resolveDisplayNameForScript(ctx.displayName || ""),
    };
  }

  function buildScriptGeneratePayload(ctx, clarifyCount) {
    var cat = ctx.cat;
    var listenMode = normalizeListenMode(ctx.listenMode || selectedListenMode);
    if (usesAdminPersonalQuestions()) {
      return buildAdminPersonalPayload(ctx, clarifyCount, cat, listenMode);
    }
    var third = (ctx.perspective || "").toLowerCase().indexOf("third") !== -1;
    var answersMap = {};
    answersMap[cat.id] = [ctx.q1, ctx.q2];
    var intakeAnswers = {};
    var repeat = isRepeatListen();
    if (ctx.intakeObstacle) intakeAnswers.obstacle = ctx.intakeObstacle;
    if (!repeat) {
      if (ctx.intakeContext) intakeAnswers.context = ctx.intakeContext;
      if (ctx.intakeFeeling) intakeAnswers.feeling = ctx.intakeFeeling;
    }
    var blocks = isQuickStartPath() ? completeBlocks() : [];
    if (blocks.length) {
      intakeAnswers.blocks = blocks.map(function (block) {
        var lines = block.lines && block.lines.length ? block.lines : [{ feel: block.feel, scene: block.scene }];
        return { work: block.work, feel: lines[0].feel, scene: lines[0].scene, lines: lines };
      });
      answersMap[cat.id] = [];
      blocks.forEach(function (block) {
        var lines = block.lines && block.lines.length ? block.lines : [{ feel: block.feel, scene: block.scene }];
        answersMap[cat.id].push(block.work);
        lines.forEach(function (line) {
          answersMap[cat.id].push(line.feel, line.scene);
        });
      });
      intakeAnswers.feeling = blocks[0].lines && blocks[0].lines[0] ? blocks[0].lines[0].feel : blocks[0].feel;
      intakeAnswers.context = (blocks[0].lines || [{ scene: blocks[0].scene }]).map(function (line) { return line.scene; }).join("; ");
      var named = quickStartMomentValue();
      if (named) intakeAnswers.direction = named;
    }
    if (isQuickStartPath()) {
      intakeAnswers.createPath = "quickStart";
      if (quickStartIntention) intakeAnswers.intention = quickStartIntention;
      if (!blocks.length) {
        if (quickStartIntention === "moment") {
          var moment = quickStartMomentValue();
          if (moment) intakeAnswers.context = moment;
        }
        var namedAgain = quickStartMomentValue();
        if (namedAgain) intakeAnswers.direction = namedAgain;
        var feelings = phrasesWithNote(quickStartFeelings, quickStartFeelingNote);
        if (feelings.length === 1) intakeAnswers.feeling = feelings[0];
        answersMap[cat.id] = quickStartPhraseList();
      }
    } else {
      if (quickStartIntention) intakeAnswers.intention = quickStartIntention;
      if (repeat && !blocks.length) {
        delete intakeAnswers.context;
        delete intakeAnswers.feeling;
      }
    }
    if (quickStartWhenChosen) {
      intakeAnswers.whenChosen = "true";
    } else if (repeat) {
      listenMode = "";
    }
    var blockPrompts = blocks.length && typeof QuickStartChips !== "undefined" ? QuickStartChips.blockSet(cat.id, listenMode) : null;
    var questionList = blockPrompts
      ? [blockPrompts.work, blockPrompts.feel, blockPrompts.scene]
      : isQuickStartPath()
      ? (quickStartIntention === "moment"
        ? [QuickStartChips.titles.moment, QuickStartChips.titles.feeling]
        : [QuickStartChips.titles.belief, QuickStartChips.titles.feeling])
      : (repeat && typeof QuickStartChips !== "undefined"
        ? QuickStartChips.overAndOverQuestions(cat.id, listenMode || selectedListenMode)
        : questionsForListenMode(cat.id, listenMode || selectedListenMode));
    return {
      categories: [
        {
          id: cat.id,
          name: cat.name,
          questions: questionList,
        },
      ],
      answers: answersMap,
      clarifyingAnswers: ctx.clarifyingAnswers || {},
      intakeAnswers: intakeAnswers,
      listenMode: listenMode,
      tone: ctx.tone || "Calming",
      length: blocks.length ? lengthForBlockCount(blockPieceCount(blocks)) : (ctx.length || "Medium"),
      clarifyCount: clarifyCount,
      tier: resolvedSubscriptionTier(),
      perspective: third ? "Third person" : "First person",
      useNameInScript: third ? !!ctx.useNameInScript : false,
      userName: resolveDisplayNameForScript(ctx.displayName || ""),
    };
  }

  function postScriptJob(payload) {
    if (!currentUser) return Promise.reject(new Error("Not signed in."));
    return currentUser.getIdToken(true).then(function (token) {
      return fetch(backendBaseURL() + "/script-jobs", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + token,
          "X-FocuShift-Device": listenFirstDeviceId(),
        },
        body: JSON.stringify(payload),
      }).then(function (resp) {
        return resp.json().then(function (json) {
          if (!resp.ok || !json || json.ok !== true || !json.jobId) {
            throw new Error((json && json.error) || "Could not start script generation.");
          }
          return json.jobId;
        });
      });
    });
  }

  function waitForScriptJob(jobId) {
    return new Promise(function (resolve, reject) {
      var settled = false;
      var unsub = function () {};
      var timeout = setTimeout(function () {
        if (settled) return;
        settled = true;
        unsub();
        reject(new Error("Your script is still being written. It will show up in My Library when it is ready."));
      }, 360000);
      unsub = db.collection("users").doc(currentUser.uid).collection("scriptJobs").doc(jobId).onSnapshot(
        function (snap) {
          var data = snap.data() || {};
          if (data.status !== "completed" && data.status !== "failed") return;
          if (settled) return;
          settled = true;
          clearTimeout(timeout);
          unsub();
          if (data.status === "failed") {
            reject(new Error(data.error || "Could not generate script."));
            return;
          }
          data.jobId = jobId;
          resolve(data);
        },
        function (err) {
          if (settled) return;
          settled = true;
          clearTimeout(timeout);
          reject(err);
        }
      );
    });
  }

  function acknowledgeScriptJob(jobId) {
    if (!currentUser || !jobId) return Promise.resolve();
    var uid = currentUser.uid;
    var jobRef = db.collection("users").doc(uid).collection("scriptJobs").doc(jobId);
    var lockRef = db.collection("users").doc(uid).collection("meta").doc("activeScriptJob");
    return jobRef.delete().catch(function () {}).then(function () {
      return lockRef.get().then(function (snap) {
        if (snap.exists && snap.get("jobId") === jobId) return lockRef.delete();
      });
    }).catch(function () {});
  }

  function applyCompletedScriptJob(data) {
    var scriptId = data.scriptId;
    var title = (data.title && String(data.title).trim()) || "My Affirmation";
    var scriptText = normalizeScriptParagraphs(data.content || "");
    if (!scriptId || !scriptText) return Promise.resolve(null);
    var now = firebase.firestore.Timestamp.now();
    var entry = {
      id: scriptId,
      title: title,
      text: scriptText,
      audioURL: "",
      voiceID: data.voiceID || "",
      backgroundID: data.backgroundID || "",
      categoryID: data.categoryId || "",
      createdAt: now,
      updatedAt: null,
      audioCreatedAt: null,
      audioContentHash: "",
      audioVoiceID: "",
      audioBackgroundID: "",
    };
    if (data.savedToCloud || !isWebFreeTier()) {
      var persist = data.savedToCloud
        ? Promise.resolve()
        : scriptCollection(currentUser.uid)
            .doc(scriptId)
            .set(
              {
                title: entry.title,
                text: entry.text,
                createdAt: entry.createdAt,
                updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
                audioURL: "",
                voiceID: entry.voiceID || "",
                backgroundID: entry.backgroundID || "",
                categoryID: entry.categoryID || "",
                audioContentHash: "",
              },
              { merge: true }
            );
      return persist.then(function () {
        upsertCurrentScript(entry);
        return acknowledgeScriptJob(data.jobId).then(function () {
          return entry;
        });
      });
    }
    upsertFreeLocalScript(currentUser.uid, {
      id: entry.id,
      title: entry.title,
      text: entry.text,
      audioURL: "",
      voiceID: entry.voiceID,
      backgroundID: entry.backgroundID,
      categoryID: entry.categoryID,
      createdAt: new Date().toISOString(),
      updatedAt: null,
      audioCreatedAt: null,
    });
    upsertCurrentScript(entry);
    return acknowledgeScriptJob(data.jobId).then(function () { return entry; });
  }

  function reconcileCompletedScriptJobs() {
    if (!currentUser) return Promise.resolve();
    return db.collection("users").doc(currentUser.uid).collection("scriptJobs")
      .where("status", "==", "completed")
      .get()
      .then(function (snap) {
        var chain = Promise.resolve();
        snap.forEach(function (doc) {
          var data = doc.data() || {};
          data.jobId = doc.id;
          chain = chain.then(function () { return applyCompletedScriptJob(data); });
        });
        return chain;
      })
      .catch(function () {});
  }

  function postGenerateScriptRequest(payload) {
    if (!currentUser) return Promise.reject(new Error("Not signed in."));
    return currentUser.getIdToken(true).then(function (token) {
      return fetch(backendBaseURL() + "/generate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + token,
          "X-FocuShift-Device": listenFirstDeviceId(),
        },
        body: JSON.stringify(payload),
      }).then(function (resp) {
        return resp.json().then(function (json) {
          if (json && json.ok === true && json.content != null && json.content !== "") {
            return json;
          }
          if (!resp.ok || !json || json.ok !== true) {
            var msg = (json && json.error) || "Generation failed.";
            throw new Error(msg);
          }
          return json;
        });
      });
    });
  }

  function readGenerateFormFromDom() {
    var cat = selectedCategory();
    var blocks = isQuickStartPath() ? completeBlocks() : [];
    var quickPhrases = !blocks.length && isQuickStartPath() ? quickStartPhraseList() : null;
    var q1 = quickPhrases
      ? String(quickPhrases[0] || "").trim()
      : ((document.getElementById("gen-q1") && document.getElementById("gen-q1").value) || "");
    var q2 = quickPhrases
      ? String(quickPhrases[1] || "").trim()
      : ((document.getElementById("gen-q2") && document.getElementById("gen-q2").value) || "");
    var obstacleEl = document.getElementById("gen-intake-obstacle");
    var toneEl = document.getElementById("gen-tone");
    var persRadio = document.querySelector('input[name="gen-perspective"]:checked');
    var useNameEl = document.getElementById("gen-use-name");
    var feelingPhrases = quickPhrases
      ? phrasesWithNote(quickStartFeelings, quickStartFeelingNote)
      : [];
    var length = blocks.length ? lengthForBlockCount(blockPieceCount(blocks)) : (isWebFreeTier() ? "Short" : (quickStartLength || "Medium"));
    if (usesAdminPersonalQuestions() && !blocks.length && !quickPhrases) {
      var personalFlat = readPersonalFlatFromDom();
      var builtPersonal = PersonalQuestions.buildPersonal(
        cat.id,
        personalIntention(),
        normalizeListenMode(selectedListenMode),
        personalFlat,
        readPersonalLengthFromDom()
      );
      personalLength = builtPersonal.personal.length;
      return {
        cat: cat,
        q1: String(builtPersonal.legacy[0] || "").trim(),
        q2: String(builtPersonal.legacy[1] || "").trim(),
        intakeObstacle: builtPersonal.obstacle,
        intakeContext: builtPersonal.context,
        intakeFeeling: builtPersonal.feeling,
        tone: (toneEl && toneEl.value) || "Calming",
        length: builtPersonal.personal.length,
        perspective: (persRadio && persRadio.value) || "First person",
        useNameInScript: useNameEl ? !!useNameEl.checked : true,
        listenMode: selectedListenMode,
        personalFlat: personalFlat,
      };
    }
    return {
      cat: cat,
      q1: q1.trim(),
      q2: q2.trim(),
      intakeObstacle: obstacleEl ? obstacleEl.value.trim() : "",
      intakeContext: quickPhrases
        ? (quickStartIntention === "moment" ? quickStartMomentValue() : "")
        : q1.trim(),
      intakeFeeling: quickPhrases
        ? (feelingPhrases.length === 1 ? feelingPhrases[0] : "")
        : q2.trim(),
      tone: (toneEl && toneEl.value) || "Calming",
      length: length,
      perspective: (persRadio && persRadio.value) || "First person",
      useNameInScript: useNameEl ? !!useNameEl.checked : true,
      listenMode: selectedListenMode,
    };
  }

  function validateRequiredIntake(ctx) {
    if (isQuickStartPath() && completeBlocks().length) {
      if (!quickStartMomentValue()) {
        generationMessage("Name what this listen is for before generating.", "error");
        return false;
      }
      return true;
    }
    if (isQuickStartPath()) {
      var screens = quickStartScreens();
      var ready = screens.every(function (screen) {
        return screen === "intention" || screen === "length" || quickStartScreenReady(screen);
      });
      if (!quickStartIntention || !ready) {
        generationMessage("Choose at least one on each step before generating.", "error");
        return false;
      }
      return true;
    }
    if (usesAdminPersonalQuestions()) {
      var flat = (ctx && ctx.personalFlat) || readPersonalFlatFromDom();
      if (!personalAnswersComplete(flat, ctx && ctx.cat && ctx.cat.id)) {
        generationMessage("Answer the questions marked as needed.", "error");
        return false;
      }
      return true;
    }
    var context = (ctx && ctx.q1) || "";
    var feeling = (ctx && ctx.q2) || "";
    if (context.trim().length < 8) {
      generationMessage(intakeContextMissingMessage(ctx && ctx.listenMode), "error");
      return false;
    }
    if (feeling.trim().length < 8) {
      generationMessage("Add how you want to feel — one clear feeling or body state.", "error");
      return false;
    }
    return true;
  }

  function syncHomeDeepenFromForm(displayName) {
    var ctx = readGenerateFormFromDom();
    if (isWebFreeTier()) ctx.length = "Short";
    ctx.displayName = displayName || (homeDeepenState && homeDeepenState.displayName) || "";
    var priorAnswers =
      homeDeepenState && homeDeepenState.cat && homeDeepenState.cat.id === ctx.cat.id
        ? homeDeepenState.clarifyingAnswers || {}
        : {};
    var priorStep =
      homeDeepenState && homeDeepenState.cat && homeDeepenState.cat.id === ctx.cat.id
        ? homeDeepenState.followUpStep || 0
        : 0;
    homeDeepenState = {
      displayName: ctx.displayName,
      cat: ctx.cat,
      q1: ctx.q1,
      q2: ctx.q2,
      intakeObstacle: ctx.intakeObstacle,
      intakeContext: ctx.intakeContext,
      intakeFeeling: ctx.intakeFeeling,
      tone: ctx.tone,
      length: ctx.length,
      perspective: ctx.perspective,
      useNameInScript: ctx.useNameInScript,
      listenMode: ctx.listenMode || selectedListenMode,
      clarifyingAnswers: priorAnswers,
      followUpStep: priorStep,
      personalFlat: ctx.personalFlat || null,
    };
    return homeDeepenState;
  }

  function fillSurveyFormFromDeepen() {
    if (!homeDeepenState) return;
    var d = homeDeepenState;
    if (d.listenMode) selectedListenMode = normalizeListenMode(d.listenMode);
    var q1El = document.getElementById("gen-q1");
    var q2El = document.getElementById("gen-q2");
    var obstacleEl = document.getElementById("gen-intake-obstacle");
    var toneEl = document.getElementById("gen-tone");
    if (q1El) q1El.value = d.q1 || d.intakeContext || "";
    if (q2El) q2El.value = d.q2 || d.intakeFeeling || "";
    if (obstacleEl) obstacleEl.value = d.intakeObstacle || "";
    if (toneEl && d.tone) toneEl.value = d.tone;
    if (d.length) {
      var lenRadio = document.querySelector('input[name="gen-length"][value="' + d.length + '"]');
      if (lenRadio) lenRadio.checked = true;
    }
    if (d.perspective) {
      var persRadio = document.querySelector(
        'input[name="gen-perspective"][value="' + d.perspective + '"]'
      );
      if (persRadio) persRadio.checked = true;
    }
    var useNameEl = document.getElementById("gen-use-name");
    if (useNameEl) useNameEl.checked = !!d.useNameInScript;
    if (d.personalFlat) {
      Object.keys(d.personalFlat).forEach(function (key) {
        var field = document.querySelector('[data-personal-key="' + key + '"]');
        if (field) field.value = d.personalFlat[key] || "";
      });
    }
    var personalLen = document.querySelector(
      'input[name="gen-personal-length"][value="' + normalizePersonalLength(d.length || personalLength) + '"]'
    );
    if (personalLen) personalLen.checked = true;
    wirePerspectiveUseNameRow();
    wireGenLengthHint();
  }

  function wirePerspectiveUseNameRow() {
    var row = document.getElementById("gen-use-name-row");
    var radios = document.querySelectorAll('input[name="gen-perspective"]');
    if (!radios.length) return;
    function sync() {
      var checked = document.querySelector('input[name="gen-perspective"]:checked');
      var third = checked && String(checked.value || "").toLowerCase().indexOf("third") !== -1;
      if (row) row.style.display = third ? "" : "none";
    }
    radios.forEach(function (r) {
      r.addEventListener("change", sync);
    });
    sync();
  }

  function wireGenFeelPills(categoryId) {
    var toneEl = document.getElementById("gen-tone");
    var pills = document.querySelectorAll('input[name="gen-feel"]');
    if (!toneEl || !pills.length) return;
    function syncToneFromFeel() {
      var checked = document.querySelector('input[name="gen-feel"]:checked');
      var energy = (checked && checked.value) || "Relaxed";
      toneEl.value = primaryToneForListenEnergy(energy, categoryId);
    }
    var current = listenEnergyFromTone(toneEl.value || defaultToneForCategory(categoryId));
    pills.forEach(function (p) {
      p.checked = p.value === current;
      p.addEventListener("change", syncToneFromFeel);
    });
    syncToneFromFeel();
  }

  function chosenLengthMarkup() {
    if (completeBlocks().length || isQuickStartPath()) return "";
    var line = isWebFreeTier() ? "About a minute." : "About three minutes.";
    return (
      '  <p class="gen-field-label" style="margin-top:0.85rem;">Length</p>' +
      '  <p style="margin:0;">' + escapeHtml(line) + "</p>"
    );
  }

  function wireGenLengthHint() {
    var hint = document.getElementById("gen-length-hint");
    var labels = {
      Short: "Short — about 150 words (~1 min).",
      Medium: "Medium — about 400 words (~2.5 min).",
      Long: "Long — about 800 words (~4 min).",
    };
    function sync() {
      var v = isWebFreeTier() ? "Short" : (quickStartLength || "Medium");
      if (hint) hint.textContent = labels[v] || labels.Medium;
    }
    document.querySelectorAll('input[name="gen-length"]').forEach(function (r) {
      r.addEventListener("change", sync);
    });
    sync();
  }

  function followUpsRemainingWeb() {
    var maxC = maxClarifyForWebTier(resolvedSubscriptionTier());
    var used = (homeDeepenState && homeDeepenState.followUpStep) || 0;
    return Math.max(0, maxC - used);
  }

  function finalizeScriptGeneration(ctx) {
    if (!currentUser) return;
    var payload = buildScriptGeneratePayload(ctx, 0);
    var mediaRec = recommendedMediaForCategory(ctx.cat.id, ctx.tone);
    var saveVoiceId = preferredWebVoiceId(
      accountDefaultVoiceId() ||
        (selectedVoiceId || "").trim() ||
        (mediaRec && mediaRec.voiceID) ||
        ""
    );
    var saveBgId = preferredWebBackgroundId(
      accountDefaultBackgroundId() ||
        (selectedBackgroundId || "").trim() ||
        (mediaRec && mediaRec.backgroundID) ||
        ""
    );
    payload.library = {
      categoryId: ctx.cat.id,
      voiceID: saveVoiceId,
      backgroundID: saveBgId,
    };
    generationMessage("", "");
    showScriptWorkOverlay({
      title: "Generating your script...",
      detail: "Could take up to 5 minutes.",
    });
    postScriptJob(payload)
      .then(function (jobId) {
        return waitForScriptJob(jobId);
      })
      .then(function (data) {
        if (!data.content) throw new Error("Empty script response.");
        return applyCompletedScriptJob(data);
      })
      .then(function (entry) {
        if (!entry) throw new Error("Empty script response.");
        generationMessage("Generated and saved as \"" + entry.title + "\".", "success");
        homeClarifyFlow = null;
        homeDeepenState = null;
        listenModeForCurrentAnswers = null;
        var q1El = document.getElementById("gen-q1");
        var q2El = document.getElementById("gen-q2");
        if (q1El) q1El.value = "";
        if (q2El) q2El.value = "";
        seedInlineScriptDraft(entry.id, entry.title, entry.text);
        setMessage(
          isWebFreeTier()
            ? "Saved on this device — Free samples stay local (not synced). Pick a voice and generate audio."
            : "Saved to My Library — edit the title or script below.",
          "success"
        );
        setHomeFlowStep("landing", ctx.displayName || "");
        if (newUserStarter.generating) {
          newUserStarter.status = "Making your audio…";
          renderNewUserStarter(ctx.displayName || "");
          generateAudioForScript(entry, { skipHashCheck: true });
        } else if (scriptWorkBackgrounded) {
          pendingReadyWork = { kind: "script", scriptId: entry.id };
          scriptWorkBackgrounded = false;
          scriptWorkInFlight = false;
          updateBackgroundAudioBadge();
        } else {
          openInlineScriptEditorForScript(entry.id, true);
        }
      })
      .catch(function (e) {
        var msg = e.message || "Could not generate script.";
        if (!handleQuotaLimitError(msg)) generationMessage(msg, "error");
      })
      .finally(function () {
        stopScriptWorkOverlay();
      });
  }

  function requestNextClarifyingQuestion() {
    if (!homeClarifyFlow || !currentUser) return;
    var f = homeClarifyFlow;
    generationMessage("", "");
    showScriptWorkOverlay({
      title: isQuickStartPath()
        ? "Writing one question…"
        : "Generating follow-up " + (f.followUpStep + 1) + " of " + f.maxClarify + "…",
      detail: "This usually takes a moment.",
      allowBackground: false,
    });
    var ctx = {
      displayName: f.displayName,
      cat: f.cat,
      q1: f.q1,
      q2: f.q2,
      intakeObstacle: f.intakeObstacle,
      intakeContext: f.intakeContext,
      intakeFeeling: f.intakeFeeling,
      tone: f.tone,
      length: f.length,
      perspective: f.perspective,
      useNameInScript: f.useNameInScript,
      listenMode: f.listenMode || selectedListenMode,
      clarifyingAnswers: f.answers,
      personalFlat: f.personalFlat || {},
    };
    var payload = buildScriptGeneratePayload(ctx, 1);
    postGenerateScriptRequest(payload)
      .then(function (json) {
        if (!json || json.content == null || String(json.content).trim() === "") {
          throw new Error("Unexpected server response for clarifying question.");
        }
        var q = firstClarifyingQuestionLine(json.content);
        if (!q) throw new Error("Could not read clarifying question from the server.");
        f.pendingQuestion = q;
        setHomeFlowStep("clarify", f.displayName);
      })
      .catch(function (e) {
        var msg = e.message || "Could not load clarifying question.";
        if (!handleQuotaLimitError(msg)) generationMessage(msg, "error");
        homeClarifyFlow = null;
        setHomeFlowStep("survey", f.displayName);
      })
      .finally(function () {
        stopScriptWorkOverlay();
      });
  }

  function beginScriptGenerationFromForm(displayName) {
    if (!currentUser) return;
    if (!requireWebCreateOrTaste()) return;
    var deepen = syncHomeDeepenFromForm(displayName);
    if (isQuickStartPath()) {
      if (!validateRequiredIntake(deepen)) return;
    } else {
      if (!usesAdminPersonalQuestions() && (!deepen.q1 || !deepen.q2)) {
        generationMessage("Please answer both questions first.", "error");
        return;
      }
      if (!validateRequiredIntake(deepen)) return;
    }
    finalizeScriptGeneration({
      displayName: deepen.displayName,
      cat: deepen.cat,
      q1: deepen.q1,
      q2: deepen.q2,
      intakeObstacle: deepen.intakeObstacle,
      intakeContext: deepen.intakeContext,
      intakeFeeling: deepen.intakeFeeling,
      tone: deepen.tone,
      length: deepen.length,
      perspective: deepen.perspective,
      useNameInScript: deepen.useNameInScript,
      listenMode: deepen.listenMode || selectedListenMode,
      clarifyingAnswers: deepen.clarifyingAnswers || {},
      personalFlat: deepen.personalFlat || {},
    });
  }

  function beginFollowUpFromForm(displayName) {
    if (!currentUser) return;
    if (!requireWebCreateOrTaste()) return;
    var maxC = maxClarifyForWebTier(resolvedSubscriptionTier());
    if (maxC <= 0) {
      generationMessage("Follow-up questions are available on Starter and Creator.", "error");
      return;
    }
    var deepen = syncHomeDeepenFromForm(displayName);
    if (!validateRequiredIntake(deepen)) return;
    if (!usesAdminPersonalQuestions() && !isQuickStartPath() && (!deepen.q1 || !deepen.q2)) {
      generationMessage("Please answer both questions before asking a follow-up.", "error");
      return;
    }
    if ((deepen.followUpStep || 0) >= maxC) {
      generationMessage(
        isQuickStartPath()
          ? "You already added one detail. Tap Generate Script when you're ready."
          : "You've used all " + maxC + " follow-ups. Tap Generate Script when you're ready.",
        "error"
      );
      return;
    }
    if (usesAdminPersonalQuestions() && typeof PersonalQuestions.nextPersonalFollowUp === "function") {
      var follow = PersonalQuestions.nextPersonalFollowUp(
        deepen.cat.id,
        personalIntention(),
        normalizeListenMode(deepen.listenMode || selectedListenMode),
        deepen.personalFlat || {},
        deepen.clarifyingAnswers || {}
      );
      if (follow.done) {
        generationMessage(follow.message, "info");
        return;
      }
      homeClarifyFlow = {
        displayName: deepen.displayName,
        cat: deepen.cat,
        q1: deepen.q1,
        q2: deepen.q2,
        intakeObstacle: deepen.intakeObstacle,
        intakeContext: deepen.intakeContext,
        intakeFeeling: deepen.intakeFeeling,
        tone: deepen.tone,
        length: deepen.length,
        perspective: deepen.perspective,
        useNameInScript: deepen.useNameInScript,
        listenMode: deepen.listenMode || selectedListenMode,
        maxClarify: maxC,
        followUpStep: deepen.followUpStep || 0,
        answers: deepen.clarifyingAnswers || {},
        personalFlat: deepen.personalFlat || {},
        pendingQuestion: follow.question,
        pendingHint: follow.hint,
        pendingHelp: follow.help || "",
        pendingAnswerKey: follow.answerKey,
        pendingSlot: follow.slot,
      };
      setHomeFlowStep("clarify", deepen.displayName || displayName || "");
      return;
    }
    homeClarifyFlow = {
      displayName: deepen.displayName,
      cat: deepen.cat,
      q1: deepen.q1,
      q2: deepen.q2,
      intakeObstacle: deepen.intakeObstacle,
      intakeContext: deepen.intakeContext,
      intakeFeeling: deepen.intakeFeeling,
      tone: deepen.tone,
      length: deepen.length,
      perspective: deepen.perspective,
      useNameInScript: deepen.useNameInScript,
      listenMode: deepen.listenMode || selectedListenMode,
      maxClarify: maxC,
      followUpStep: deepen.followUpStep || 0,
      answers: deepen.clarifyingAnswers || {},
      personalFlat: deepen.personalFlat || {},
      pendingQuestion: "",
    };
    requestNextClarifyingQuestion();
  }

  function submitClarifyAnswerAndContinue() {
    if (!homeClarifyFlow) return;
    var f = homeClarifyFlow;
    var ta = document.getElementById("clarify-answer");
    var ans = (ta && ta.value.trim()) || "";
    if (!ans) {
      generationMessage("Please type an answer before continuing.", "error");
      return;
    }
    var q = f.pendingQuestion;
    if (!q) return;
    f.answers[q] = ans;
    f.followUpStep += 1;
    delete f.pendingQuestion;
    homeDeepenState = {
      displayName: f.displayName,
      cat: f.cat,
      q1: f.q1,
      q2: f.q2,
      intakeObstacle: f.intakeObstacle,
      intakeContext: f.intakeContext,
      intakeFeeling: f.intakeFeeling,
      tone: f.tone,
      length: f.length,
      perspective: f.perspective,
      useNameInScript: f.useNameInScript,
      listenMode: f.listenMode || selectedListenMode,
      clarifyingAnswers: f.answers,
      followUpStep: f.followUpStep,
      personalFlat: f.personalFlat || {},
    };
    homeClarifyFlow = null;
    generationMessage(
      "Follow-up saved (" +
        f.followUpStep +
        " of " +
        f.maxClarify +
        "). Generate when ready, or ask another follow-up.",
      "success"
    );
    setHomeFlowStep("survey", f.displayName);
  }

  function cancelCurrentFollowUpQuestion() {
    if (!homeClarifyFlow) return;
    var displayName = homeClarifyFlow.displayName || "";
    homeClarifyFlow = null;
    setHomeFlowStep("survey", displayName);
  }

  function firstCreateHearStorageKey() {
    var uid = currentUser && currentUser.uid ? currentUser.uid : "anon";
    return "fs_firstCreateHearFinished_" + uid;
  }

  function isFirstCreateHearFinishedWeb() {
    try {
      return localStorage.getItem(firstCreateHearStorageKey()) === "1";
    } catch (_e) {
      return false;
    }
  }

  function finishFirstCreateHearWeb() {
    try {
      localStorage.setItem(firstCreateHearStorageKey(), "1");
    } catch (_e2) {}
  }

  function firstCreateHearHomeCardHtml() {
    if (isFirstCreateHearFinishedWeb()) return "";
    var createEligible = canWebParticipateInCreateHearPath();
    if (createEligible) {
      return (
        '<div class="app-card app-glass-card" style="margin:0;padding:0.9rem;" id="home-first-create-hear-card">' +
        "  <div style=\"display:flex;justify-content:space-between;gap:0.6rem;align-items:flex-start;\">" +
        "    <div>" +
        '      <strong style="font-size:1rem;">Step 1 of 3 — Create your first audio</strong>' +
        '      <p class="app-muted" style="margin:0.3rem 0 0;">Answer a few questions, pick a voice, generate audio, then hear something made for you.' +
        (isWebFreeTier() ? " Free includes one short sample." : "") +
        "</p>" +
        "    </div>" +
        '    <button type="button" class="app-btn" id="home-first-create-skip" style="flex-shrink:0;">Not now</button>' +
        "  </div>" +
        '  <div style="margin-top:0.7rem;"><button type="button" class="app-btn app-btn-primary" id="home-first-create-start">Start creating</button></div>' +
        "</div>"
      );
    }
    return (
      '<div class="app-card app-glass-card" style="margin:0;padding:0.9rem;" id="home-first-create-hear-card">' +
      "  <div style=\"display:flex;justify-content:space-between;gap:0.6rem;align-items:flex-start;\">" +
      "    <div>" +
      '      <strong style="font-size:1rem;">Create personalized audio (not just samples)</strong>' +
      '      <p class="app-muted" style="margin:0.3rem 0 0;">Upgrade to build more scripts from your goals — optionally in your own voice. App Library samples are just a preview.</p>' +
      "    </div>" +
      '    <button type="button" class="app-btn" id="home-first-create-skip" style="flex-shrink:0;">Not now</button>' +
      "  </div>" +
      '  <div style="margin-top:0.7rem;display:flex;flex-wrap:wrap;gap:0.5rem;">' +
      '    <button type="button" class="app-btn app-btn-primary" id="home-first-create-upgrade">See plans</button>' +
      '    <button type="button" class="app-btn" id="home-first-create-browse">Browse samples</button>' +
      "  </div>" +
      "</div>"
    );
  }

  function bindFirstCreateHearHomeCard(displayName) {
    var skip = document.getElementById("home-first-create-skip");
    if (skip) {
      skip.addEventListener("click", function () {
        finishFirstCreateHearWeb();
        renderHomeFlow(displayName);
      });
    }
    var start = document.getElementById("home-first-create-start");
    if (start) {
      start.addEventListener("click", function () {
        if (!requireWebCreateOrTaste()) return;
        setHomeFlowStep("path", displayName);
      });
    }
    var upgrade = document.getElementById("home-first-create-upgrade");
    if (upgrade) {
      upgrade.addEventListener("click", function () {
        openAccountModal();
      });
    }
    var browse = document.getElementById("home-first-create-browse");
    if (browse) {
      browse.addEventListener("click", function () {
        finishFirstCreateHearWeb();
        activeLibraryTab = "app-library";
        try {
          localStorage.setItem(PREF_LIBRARY_SUB_KEY, "app-library");
        } catch (_e) {}
        setAdminTab("library");
        renderLibrarySubtab();
        renderPremade();
      });
    }
  }


  function renderIntentionStep(el, cat, displayName) {
    var chips = QuickStartChips;
    el.innerHTML =
      '<div class="home-quick-start">' +
      '<p class="app-muted" style="margin:0 0 0.75rem;">' + escapeHtml(cat.name) + "</p>" +
      '<p style="margin:0 0 0.75rem;font-weight:600;">' + escapeHtml(chips.titles.intention) + "</p>" +
      choiceButton("moment", "A specific moment", quickStartIntention === "moment") +
      choiceButton("repeat", "Something I can listen to over and over", quickStartIntention === "repeat") +
      '<button type="button" class="app-btn app-btn-primary" id="home-intention-continue" style="margin-top:0.9rem;width:100%;"' +
      (quickStartIntention ? "" : " disabled") +
      ">Continue</button></div>";
    el.querySelectorAll("[data-intention]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var next = btn.getAttribute("data-intention") || "";
        if (next !== quickStartIntention) {
          homeDeepenState = null;
        }
        quickStartIntention = next;
        renderHomeFlow(displayName);
      });
    });
    var go = document.getElementById("home-intention-continue");
    if (go) {
      go.addEventListener("click", function () {
        if (!quickStartIntention) return;
        setHomeFlowStep("listen", displayName);
      });
    }
  }

  function renderQuickStartStep(el, cat, displayName) {
    clampSportsListenMode();
    var chips = QuickStartChips;
    var screens = quickStartScreens();
    var index = Math.max(0, Math.min(quickStartPageIndex, Math.max(0, screens.length - 1)));
    var screen = screens[index] || "intention";
    var html = '<div class="home-quick-start">' +
      '<p class="app-muted" style="margin:0 0 0.35rem;">' + escapeHtml(cat.name) + "</p>" +
      '<p class="app-muted" style="margin:0 0 0.75rem;font-size:0.85rem;">' +
      escapeHtml(quickStartStepLabel(index + 1)) + "</p>";
    if (screen === "intention") {
      html += '<p style="margin:0 0 0.75rem;font-weight:600;">' + escapeHtml(chips.titles.intention) + "</p>" +
        choiceButton("moment", "A specific moment", quickStartIntention === "moment") +
        choiceButton("repeat", "Something I can listen to over and over", quickStartIntention === "repeat");
    } else if (screen === "length") {
      var beliefCap = chips.beliefPickCount(quickStartLength);
      var feelingCap = chips.feelingPickCount(quickStartLength);
      var detail = (quickStartLength || "Short") + ". " + (quickStartIntention === "moment"
        ? "Next you’ll select one moment and " + allowance(feelingCap) + " feeling" + (feelingCap === 1 ? "" : "s") + "."
        : "Next you’ll select " + allowance(beliefCap) + " belief" + (beliefCap === 1 ? "" : "s") + " and " + allowance(feelingCap) + " feeling" + (feelingCap === 1 ? "" : "s") + ".");
      html += '<p style="margin:0 0 0.35rem;font-weight:600;">' + escapeHtml(chips.titles.length) + "</p>" +
        '<p class="app-muted" style="margin:0 0 0.75rem;">' + escapeHtml(detail) + "</p>" +
        ["Short", "Medium", "Long"].map(function (len) {
          return choiceButton(len, len, quickStartLength === len);
        }).join("");
    } else if (screen === "when") {
      var repeatWhen = quickStartIntention === "repeat";
      html += '<p style="margin:0 0 0.35rem;font-weight:600;">When will you press play?</p>' +
        (repeatWhen
          ? '<p class="app-muted" style="margin:0 0 0.75rem;">Ordinary days, not one event.</p>'
          : "") +
        listenModesFor(cat.id).map(function (mode) {
          var title = repeatWhen ? listenModeRepeatTitle(mode, cat.id) : listenModeTitle(mode, cat.id);
          var hint = repeatWhen ? listenModeRepeatHint(mode, cat.id) : listenModeHint(mode, cat.id);
          return choiceButton(mode, title, quickStartWhenChosen && selectedListenMode === mode, hint);
        }).join("");
    } else if (screen === "moment") {
      var ask = chips.directionQuestion(cat.id, selectedListenMode, quickStartIntention);
      html += '<p style="margin:0 0 0.35rem;font-weight:600;">' + escapeHtml(ask.title) + "</p>" +
        '<p class="app-muted" style="margin:0 0 0.75rem;">' + escapeHtml(ask.detail) + "</p>" +
        typeOwn(quickStartMomentNote || quickStartMoment, "", ask.placeholder);
    } else if (screen === "beliefs") {
      var bCap = chips.beliefPickCount(quickStartLength);
      html += '<p style="margin:0 0 0.35rem;font-weight:600;">' + escapeHtml(chips.titles.belief) + "</p>" +
        '<p class="app-muted" style="margin:0 0 0.75rem;">' + escapeHtml(quickStartLength || "Short") + ". " + (bCap <= 1 ? "Select one." : "Select up to " + bCap + ".") + "</p>" +
        chipWrap(chips.beliefs(cat.id), quickStartBeliefs, true) + typeOwn(quickStartBeliefNote);
    } else if (screen === "feelings") {
      var fCap = chips.feelingPickCount(quickStartLength);
      html += '<p style="margin:0 0 0.35rem;font-weight:600;">' + escapeHtml(chips.titles.feeling) + "</p>" +
        '<p class="app-muted" style="margin:0 0 0.75rem;">' + escapeHtml(quickStartLength || "Short") + ". " + (fCap <= 1 ? "Select one." : "Select up to " + fCap + ".") + "</p>" +
        chipWrap(chips.feelings(cat.id), quickStartFeelings, true) + typeOwn(quickStartFeelingNote);
    }
    var ready = quickStartScreenReady(screen);
    html += '<button type="button" class="app-btn app-btn-primary" id="home-quick-next" style="margin-top:0.9rem;width:100%;"' +
      (ready ? "" : " disabled") + ">" +
      (quickStartIntention && index >= screens.length - 1 ? "Continue" : "Next") + "</button></div>";
    el.innerHTML = html;
    el.querySelectorAll("[data-intention]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var value = btn.getAttribute("data-intention") || "";
        if (screen === "intention") {
          if (value !== quickStartIntention) {
            quickStartBeliefs = [];
            quickStartFeelings = [];
            quickStartMoment = "";
            quickStartMomentNote = "";
            quickStartBeliefNote = "";
            quickStartFeelingNote = "";
            quickStartWhenChosen = false;
            resetScriptBlocks();
          }
          quickStartIntention = value;
        } else if (screen === "length") {
          quickStartLength = value;
        } else if (screen === "when") {
          if (selectedListenMode !== value) {
            quickStartMoment = "";
            quickStartMomentNote = "";
          }
          selectedListenMode = value;
          quickStartWhenChosen = true;
        }
        renderHomeFlow(displayName);
      });
    });
    el.querySelectorAll("[data-quick-chip]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var value = btn.getAttribute("data-quick-chip") || "";
        if (screen === "moment") {
          quickStartMoment = value;
          quickStartMomentNote = "";
        } else if (screen === "beliefs") {
          quickStartBeliefs = toggleCapped(quickStartBeliefs, value, chips.beliefPickCount(quickStartLength), quickStartBeliefNote);
        } else if (screen === "feelings") {
          quickStartFeelings = toggleCapped(quickStartFeelings, value, chips.feelingPickCount(quickStartLength), quickStartFeelingNote);
        }
        renderHomeFlow(displayName);
      });
    });
    var own = document.getElementById("home-quick-own");
    var next = document.getElementById("home-quick-next");
    if (own) {
      own.addEventListener("input", function () {
        if (screen === "moment") {
          quickStartMomentNote = own.value;
          quickStartMoment = "";
          if (next) next.disabled = !String(own.value || "").trim();
        } else if (screen === "beliefs") quickStartBeliefNote = own.value;
        else quickStartFeelingNote = own.value;
      });
    }
    if (next) {
      next.addEventListener("click", function () {
        if (screen === "moment" && own) {
          quickStartMomentNote = own.value;
          if (String(own.value || "").trim()) quickStartMoment = "";
        }
        if (!quickStartScreenReady(screen)) return;
        if (index < screens.length - 1) {
          quickStartPageIndex = index + 1;
          renderHomeFlow(displayName);
          return;
        }
        if (!scriptBlocks.length) resetScriptBlocks();
        setHomeFlowStep("blocks", displayName);
      });
    }
  }

  function backFromBlocks(displayName) {
    readBlockDrafts();
    if (blockPart === "scene") {
      if (feelingLineIndex > 0) feelingLineIndex -= 1;
      else blockPart = "feel";
      renderHomeFlow(displayName);
      return;
    }
    if (blockPart === "feel") {
      blockPart = "work";
      renderHomeFlow(displayName);
      return;
    }
    if (isQuickStartPath()) {
      var screens = quickStartScreens();
      quickStartPageIndex = Math.max(0, screens.length - 1);
      setHomeFlowStep("quickstart", displayName);
      return;
    }
    setHomeFlowStep("listen", displayName);
  }

  function readBlockDrafts() {
    var partField = document.getElementById("part-draft");
    if (partField) partDraft = partField.value;
    var feelField = document.getElementById("feeling-draft");
    if (feelField) feelingDraft = feelField.value;
    document.querySelectorAll("[data-response-for]").forEach(function (field) {
      feelingResponses[field.getAttribute("data-response-for")] = field.value;
    });
  }

  function commitDraft(draft, list, cap) {
    var text = String(draft || "").trim();
    var next = list.slice();
    var limit = cap == null ? selectionCap() : cap;
    if (!text) return next;
    if (next.some(function (item) { return item.toLowerCase() === text.toLowerCase(); })) return next;
    if (limit === 1) return [text];
    if (next.length >= limit) return next;
    next.push(text);
    return next;
  }

  function toggleSelection(list, value) {
    var next = list.slice();
    var idx = next.findIndex(function (item) { return item.toLowerCase() === String(value).toLowerCase(); });
    if (idx >= 0) {
      next.splice(idx, 1);
      return next;
    }
    if (next.length >= selectionCap()) return next;
    next.push(value);
    return next;
  }

  function visibleChipSlice(options, pageKey) {
    var list = options || [];
    if (list.length <= 8) return list;
    var pageCount = Math.ceil(list.length / 8);
    var page = Math.min(chipPages[pageKey] || 0, pageCount - 1);
    return list.slice(page * 8, page * 8 + 8);
  }

  function chipPageBar(options, pageKey) {
    var list = options || [];
    if (list.length <= 8) return "";
    var pageCount = Math.ceil(list.length / 8);
    var page = Math.min(chipPages[pageKey] || 0, pageCount - 1);
    var nums = "";
    for (var i = 0; i < pageCount; i += 1) {
      nums += '<button type="button" class="home-chip-page' + (i === page ? " is-current" : "") +
        '" data-chip-page="' + i + '" data-page-key="' + escapeHtml(pageKey) + '">' + String(i + 1) + "</button>";
    }
    return '<div class="home-chip-pager">' +
      '<button type="button" class="home-chip-page" data-chip-page="' + Math.max(0, page - 1) +
      '" data-page-key="' + escapeHtml(pageKey) + '"' + (page === 0 ? " disabled" : "") + ">‹</button>" +
      nums +
      '<button type="button" class="home-chip-page" data-chip-page="' + Math.min(pageCount - 1, page + 1) +
      '" data-page-key="' + escapeHtml(pageKey) + '"' + (page >= pageCount - 1 ? " disabled" : "") + ">›</button>" +
      "</div>";
  }

  function bindChipPages(displayName) {
    document.querySelectorAll("[data-chip-page]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (btn.disabled) return;
        readBlockDrafts();
        chipPages[btn.getAttribute("data-page-key") || ""] = Number(btn.getAttribute("data-chip-page") || 0);
        renderHomeFlow(displayName);
      });
    });
  }

  function renderBlockStep(el, cat, displayName) {
    var set = QuickStartChips.blockSet(cat.id, selectedListenMode);
    var cap = selectionCap();
    var html = '<div class="home-quick-start">' +
      '<p class="app-muted" style="margin:0 0 0.35rem;">' + escapeHtml(cat.name) + "</p>" +
      '<p class="app-muted" style="margin:0 0 0.75rem;font-size:0.85rem;">' +
      escapeHtml(quickStartStepLabel(blockPart === "work" ? 4 : blockPart === "feel" ? 5 : 6 + feelingLineIndex)) +
      "</p>";
    if (blockPart === "scene") {
      var lineIndex = selectedFeelings.length ? Math.min(feelingLineIndex, selectedFeelings.length - 1) : 0;
      feelingLineIndex = lineIndex;
      var feeling = selectedFeelings[lineIndex] || "";
      var lastLine = lineIndex >= selectedFeelings.length - 1;
      var lineReady = !!String(feelingResponses[feeling] || "").trim();
      var spoken = feeling ? feeling.charAt(0).toLowerCase() + feeling.slice(1) : "";
      var pageKey = "line-" + feeling;
      var movingCue = cat.id === "health-fitness" && selectedListenMode === "in-the-moment";
      var sceneOptions = QuickStartChips.associationChips(cat.id, feeling, selectedListenMode);
      html += '<p style="margin:0 0 0.35rem;font-weight:600;">' +
        escapeHtml(movingCue ? ("While you are " + spoken + ", what do you do or tell yourself?") : ("What would you like to associate with being " + spoken + "?")) + "</p>";
      if (movingCue) {
        html += '<p class="app-muted" style="margin:0 0 0.75rem;">' + escapeHtml(set.sceneHint) + "</p>";
      }
      if (selectedFeelings.length > 1) {
        html += '<p class="app-muted" style="margin:0 0 0.75rem;">' +
          escapeHtml(String(lineIndex + 1) + " of " + selectedFeelings.length) + "</p>";
      }
      html += '<div data-feeling-section="' + escapeHtml(feeling) + '">' +
        chipPageBar(sceneOptions, pageKey) +
        chipWrap(visibleChipSlice(sceneOptions, pageKey), [feelingResponses[feeling] || ""], false) +
        '<label class="app-muted" style="display:block;margin:0.85rem 0 0.35rem;font-size:0.82rem;">Or type the line</label>' +
        '<input data-response-for="' + escapeHtml(feeling) + '" type="text" value="' +
        escapeHtml(feelingResponses[feeling] || "") +
        '" style="width:100%;box-sizing:border-box;padding:0.55rem 0.7rem;border-radius:12px;border:1px solid rgba(148,163,184,0.35);background:transparent;color:inherit;" />' +
        "</div>";
      html += '<button type="button" class="app-btn app-btn-primary" id="block-continue" style="margin-top:0.9rem;width:100%;"' +
        (lineReady ? "" : " disabled") + ">" + (lastLine ? "Continue" : "Next") + "</button></div>";
      el.innerHTML = html;
      bindChipPages(displayName);
      el.querySelectorAll("[data-quick-chip]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          readBlockDrafts();
          var section = btn.closest("[data-feeling-section]");
          var named = section ? section.getAttribute("data-feeling-section") : "";
          if (!named) return;
          feelingResponses[named] = btn.getAttribute("data-quick-chip") || "";
          renderHomeFlow(displayName);
        });
      });
      el.querySelectorAll("[data-response-for]").forEach(function (field) {
        field.addEventListener("input", function () {
          feelingResponses[field.getAttribute("data-response-for")] = field.value;
          var go = document.getElementById("block-continue");
          if (go) go.disabled = !String(field.value || "").trim();
        });
      });
      var goScene = document.getElementById("block-continue");
      if (goScene) {
        goScene.addEventListener("click", function () {
          readBlockDrafts();
          if (!String(feelingResponses[feeling] || "").trim()) return;
          if (!lastLine) {
            feelingLineIndex = lineIndex + 1;
            renderHomeFlow(displayName);
            return;
          }
          if (!linesReady()) return;
          setHomeFlowStep("survey", displayName);
        });
      }
      return;
    }
    var choosingFeelings = blockPart === "feel";
    if (!choosingFeelings && partCap() === 1 && selectedParts.length > 1) {
      selectedParts = selectedParts.slice(0, 1);
    }
    var chosen = choosingFeelings ? selectedFeelings : selectedParts;
    var chips = choosingFeelings ? set.feelChips : set.workChips;
    var pageKey = choosingFeelings ? "feel" : "work";
    var title = choosingFeelings ? "How do you want to feel?" : set.work;
    var detail = choosingFeelings
      ? (cap === 1 ? "Free plan: pick 1 feeling." : "Pick up to " + cap + " feelings.")
      : "Pick one";
    var draft = choosingFeelings ? feelingDraft : partDraft;
    var ready = chosen.length > 0 || String(draft || "").trim();
    var showCount = choosingFeelings || partCap() > 1;
    if (showCount) {
      html += '<p class="app-muted" style="margin:0 0 0.35rem;font-size:0.85rem;">' +
        escapeHtml((choosingFeelings ? "Feelings" : "Parts") + " · " + chosen.length + " of " + (choosingFeelings ? cap : partCap())) + "</p>";
    }
    html += '<p style="margin:0 0 0.35rem;font-weight:600;">' + escapeHtml(title) + "</p>" +
      '<p class="app-muted" style="margin:0 0 0.75rem;">' + escapeHtml(detail) + "</p>" +
      chipPageBar(chips, pageKey) +
      chipWrap(visibleChipSlice(chips, pageKey), chosen, true);
    if (isQuickStartPath()) {
      html += '<label class="app-muted" style="display:block;margin:0.85rem 0 0.35rem;font-size:0.82rem;">Or type your own</label>' +
        '<input id="' + (choosingFeelings ? "feeling-draft" : "part-draft") + '" type="text" value="' + escapeHtml(draft) +
        '" style="width:100%;box-sizing:border-box;padding:0.55rem 0.7rem;border-radius:12px;border:1px solid rgba(148,163,184,0.35);background:transparent;color:inherit;" />';
    } else {
      html += '<label class="app-muted" style="display:block;margin:0.85rem 0 0.35rem;font-size:0.82rem;">Or write it in your words</label>' +
        '<textarea id="' + (choosingFeelings ? "feeling-draft" : "part-draft") + '" rows="3" style="width:100%;box-sizing:border-box;padding:0.55rem 0.7rem;border-radius:12px;border:1px solid rgba(148,163,184,0.35);background:transparent;color:inherit;">' +
        escapeHtml(draft) + "</textarea>";
    }
    html += '<button type="button" class="app-btn app-btn-primary" id="block-next" style="margin-top:0.9rem;width:100%;"' +
      (ready ? "" : " disabled") + ">Next</button></div>";
    el.innerHTML = html;
    bindChipPages(displayName);
    el.querySelectorAll("[data-quick-chip]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        readBlockDrafts();
        var value = btn.getAttribute("data-quick-chip") || "";
        if (choosingFeelings) {
          var before = selectedFeelings.slice();
          selectedFeelings = toggleSelection(selectedFeelings, value);
          before.forEach(function (feeling) {
            if (!selectedFeelings.some(function (item) { return item.toLowerCase() === feeling.toLowerCase(); })) {
              delete feelingResponses[feeling];
            }
          });
        } else {
          var chosenPart = selectedParts.some(function (item) { return item.toLowerCase() === value.toLowerCase(); });
          selectedParts = chosenPart ? [] : [value];
          if (selectedParts.length) partDraft = "";
        }
        renderHomeFlow(displayName);
      });
    });
    var draftField = document.getElementById(choosingFeelings ? "feeling-draft" : "part-draft");
    if (draftField) {
      draftField.addEventListener("input", function () {
        if (choosingFeelings) {
          feelingDraft = draftField.value;
        } else {
          partDraft = draftField.value;
          if (String(partDraft || "").trim() && selectedParts.length) {
            selectedParts = [];
            var cursor = draftField.selectionStart;
            var cursorEnd = draftField.selectionEnd;
            renderHomeFlow(displayName);
            var again = document.getElementById("part-draft");
            if (again) {
              again.focus();
              if (typeof cursor === "number" && typeof again.setSelectionRange === "function") {
                again.setSelectionRange(cursor, cursorEnd == null ? cursor : cursorEnd);
              }
            }
            return;
          }
        }
        var next = document.getElementById("block-next");
        var hasChoice = (choosingFeelings ? selectedFeelings : selectedParts).length > 0 || String(draftField.value || "").trim();
        if (next) next.disabled = !hasChoice;
      });
    }
    var next = document.getElementById("block-next");
    if (next) {
      next.addEventListener("click", function () {
        readBlockDrafts();
        if (choosingFeelings) {
          selectedFeelings = commitDraft(feelingDraft, selectedFeelings);
          feelingDraft = "";
          if (!selectedFeelings.length) return;
          feelingLineIndex = 0;
          blockPart = "scene";
        } else {
          selectedParts = commitDraft(partDraft, selectedParts, partCap());
          partDraft = "";
          if (!selectedParts.length) return;
          blockPart = "feel";
        }
        renderHomeFlow(displayName);
      });
    }
  }

  function allowance(cap) {
    return cap <= 1 ? "one" : "up to " + cap;
  }

  function choiceButton(value, title, selected, hint) {
    return '<button type="button" class="home-listen-mode-card' + (selected ? " is-selected" : "") +
      '" data-intention="' + escapeHtml(value) + '"><span class="home-listen-mode-copy"><span class="home-listen-mode-title">' +
      escapeHtml(title) + "</span>" +
      (hint ? '<span class="home-listen-mode-hint">' + escapeHtml(hint) + "</span>" : "") +
      "</span>" + (selected ? '<span class="home-listen-mode-check">Selected</span>' : "") + "</button>";
  }

  function chipWrap(options, selected, multi) {
    var chosen = selected || [];
    return '<div class="home-chip-wrap">' + options.map(function (chip) {
      var on = chosen.some(function (s) { return String(s).toLowerCase() === String(chip).toLowerCase(); });
      return '<button type="button" class="home-chip' + (on ? " is-selected" : "") + '" data-quick-chip="' +
        escapeHtml(chip) + '">' + escapeHtml(chip) + (on ? " ✓" : "") + "</button>";
    }).join("") + "</div>";
  }

  function typeOwn(value, label, placeholder) {
    var heading = label == null ? "Or type your own" : label;
    var ph = placeholder ? ' placeholder="' + escapeHtml(placeholder) + '"' : "";
    var labelHtml = heading
      ? '<label class="app-muted" style="display:block;margin:0.85rem 0 0.35rem;font-size:0.82rem;">' + escapeHtml(heading) + "</label>"
      : "";
    return labelHtml +
      '<input id="home-quick-own" type="text" value="' + escapeHtml(value || "") + '"' + ph +
      ' style="width:100%;box-sizing:border-box;padding:0.55rem 0.7rem;border-radius:12px;border:1px solid rgba(148,163,184,0.35);background:transparent;color:inherit;" />';
  }

  function personalQuestionFieldHtml(question) {
    var key = PersonalQuestions.answerKey(question);
    var id = "gen-personal-" + key.replace(/:/g, "-");
    var placeholder = question.placeholder || "Your words";
    var help = question.help
      ? '<details class="gen-iam-help"><summary>Tips for this question</summary><div class="gen-iam-help-body">' +
        escapeHtml(question.help) +
        "</div></details>"
      : "";
    return (
      '<div class="gen-personal-question">' +
      '<label for="' + id + '">' + escapeHtml(question.text) + "</label>" +
      help +
      '<textarea id="' + id + '" class="gen-survey-textarea" data-personal-key="' + escapeHtml(key) + '"' +
      (question.required ? " required" : "") +
      ' rows="' + (question.required ? "6" : "4") + '" placeholder="' + escapeHtml(placeholder) + '">' +
      escapeHtml(savedPersonalAnswer(key)) +
      "</textarea></div>"
    );
  }

  function personalLengthControlHtml() {
    var locked = isWebFreeTier();
    var selected = normalizePersonalLength((homeDeepenState && homeDeepenState.length) || personalLength);
    var choices = [
      { id: "Auto", detail: "Sized to what you share" },
      { id: "Short", detail: "About 1 minute" },
      { id: "Standard", detail: "About 2 minutes" },
      { id: "Long", detail: "About 3 minutes" },
    ];
    var html =
      '<div class="gen-personal-length">' +
      '<p class="gen-field-label">Length</p>' +
      '<div class="gen-personal-length-list" role="radiogroup" aria-label="Length">';
    choices.forEach(function (choice) {
      var enabled = !locked || choice.id === "Short";
      var isSelected = selected === choice.id;
      html +=
        '<label class="gen-personal-length-option' +
        (isSelected ? " is-selected" : "") +
        (enabled ? "" : " is-locked") +
        '">' +
        '<input type="radio" name="gen-personal-length" value="' + choice.id + '"' +
        (isSelected ? " checked" : "") +
        (enabled ? "" : " disabled") +
        " />" +
        '<span class="gen-personal-length-copy">' +
        '<span class="gen-personal-length-title">' + escapeHtml(choice.id) + "</span>" +
        '<span class="gen-personal-length-detail">' + escapeHtml(choice.detail) + "</span>" +
        "</span>" +
        (enabled ? "" : '<span class="gen-personal-length-lock">Locked</span>') +
        "</label>";
    });
    html += "</div>";
    if (locked) {
      html += '<p class="app-muted gen-personal-length-note">The free sample stays Short.</p>';
    }
    html += "</div>";
    return html;
  }

  function renderAdminPersonalSurvey(el, cat, displayName) {
    if (isWebFreeTier()) personalLength = "Short";
    var questions = PersonalQuestions.questions(cat.id, personalIntention(), normalizeListenMode(selectedListenMode));
    var required = questions.filter(function (question) { return question.required; });
    var optional = questions.filter(function (question) { return !question.required; });
    var optionalOpen = optional.some(function (question) {
      return !!savedPersonalAnswer(PersonalQuestions.answerKey(question)).trim();
    });
    var whenLabel = isRepeatListen()
      ? listenModeRepeatTitle(selectedListenMode, cat.id)
      : listenModeTitle(selectedListenMode, cat.id);
    var tierNow = resolvedSubscriptionTier();
    var maxClar = maxClarifyForWebTier(tierNow);
    var followLeft = followUpsRemainingWeb();
    var clarifyHint =
      maxClar > 0
        ? followLeft > 0
          ? "Optional: ask up to " +
            followLeft +
            " more follow-up" +
            (followLeft === 1 ? "" : "s") +
            " to deepen the script, or generate now."
          : "You've used all follow-ups. Generate your script when ready."
        : "Follow-ups are available on Starter and Creator. You can still generate from your answers below.";
    var defaultTone = defaultToneForCategory(cat.id);
    var mediaRec = recommendedMediaForCategory(cat.id, defaultTone);
    var optionalHtml = optional.length
      ? '<details class="gen-personal-optional"' + (optionalOpen ? " open" : "") + ">" +
        "<summary>" + escapeHtml(PersonalQuestions.OPTIONAL_HEADING) + "</summary>" +
        optional.map(personalQuestionFieldHtml).join("") +
        "</details>"
      : "";
    el.innerHTML =
      '<form id="generate-form" class="app-form gen-personal-survey" style="margin:0;">' +
      '  <p class="app-muted" style="margin:0 0 0.45rem;">Category: <strong>' +
      escapeHtml(cat.name) +
      "</strong> · " +
      escapeHtml(whenLabel) +
      "</p>" +
      (mediaRec
        ? '  <p class="app-muted" id="gen-media-hint" style="margin:0 0 0.5rem;font-size:0.85rem;">Listen match: <strong>' +
          escapeHtml(mediaRec.voiceName) +
          "</strong> + <strong>" +
          escapeHtml(mediaRec.backgroundName) +
          "</strong> (updates when you change tone; confirm in My Library after save)</p>"
        : "") +
      '  <p class="app-muted gen-personal-hint">' + escapeHtml(PersonalQuestions.HINT) + "</p>" +
      required.map(personalQuestionFieldHtml).join("") +
      optionalHtml +
      '  <label for="gen-tone" style="margin-top:0.85rem;">Tone</label>' +
      '  <select id="gen-tone" class="app-btn" style="width:100%;text-align:left;">' +
      '    <option value="Calming">Calming</option>' +
      '    <option value="Motivational">Motivational</option>' +
      '    <option value="Compassionate">Compassionate</option>' +
      '    <option value="Assertive">Assertive</option>' +
      "  </select>" +
      personalLengthControlHtml() +
      '  <p class="gen-field-label" style="margin-top:0.75rem;">Perspective</p>' +
      '  <div class="gen-pill-row" role="radiogroup" aria-label="Narration perspective">' +
      '    <span class="gen-pill-item">' +
      '      <input type="radio" name="gen-perspective" id="gen-perspective-first" value="First person" class="gen-pill-input" checked />' +
      '      <label for="gen-perspective-first" class="gen-pill-label">First person</label>' +
      "    </span>" +
      '    <span class="gen-pill-item">' +
      '      <input type="radio" name="gen-perspective" id="gen-perspective-third" value="Third person" class="gen-pill-input" />' +
      '      <label for="gen-perspective-third" class="gen-pill-label">Third person</label>' +
      "    </span>" +
      "  </div>" +
      '  <div id="gen-use-name-row" style="margin-top:0.55rem;">' +
      '    <label class="account-pref-row"><input type="checkbox" id="gen-use-name" checked /> Use my name in the script (third person)</label>' +
      "  </div>" +
      '  <p class="app-muted" style="margin:0.75rem 0 0;font-size:0.85rem;">' +
      escapeHtml(clarifyHint) +
      "</p>" +
      '  <div class="gen-action-row">' +
      '    <button type="submit" class="app-btn app-btn-primary" id="gen-submit-primary">Generate Script</button>' +
      '    <button type="button" class="app-btn" id="gen-follow-up"' +
      (maxClar > 0 && followLeft <= 0 ? " disabled" : "") +
      ">Follow Up</button>" +
      "  </div>" +
      "</form>";
    wirePerspectiveUseNameRow();
    fillSurveyFormFromDeepen();
    var tonePick = document.getElementById("gen-tone");
    if (tonePick) {
      if (!homeDeepenState || !homeDeepenState.tone) tonePick.value = defaultTone;
      tonePick.addEventListener("change", function () {
        var rec = applyCategoryMediaRecommendations(cat.id, tonePick.value);
        var hint = document.getElementById("gen-media-hint");
        if (hint && rec) {
          hint.innerHTML =
            "Listen match: <strong>" +
            escapeHtml(rec.voiceName) +
            "</strong> + <strong>" +
            escapeHtml(rec.backgroundName) +
            "</strong> (updates when you change tone; confirm in My Library after save)";
        }
      });
    }
    document.querySelectorAll('input[name="gen-personal-length"]').forEach(function (radio) {
      radio.addEventListener("change", function () {
        if (!radio.checked || isWebFreeTier()) return;
        personalLength = normalizePersonalLength(radio.value);
        document.querySelectorAll(".gen-personal-length-option").forEach(function (option) {
          var input = option.querySelector("input");
          option.classList.toggle("is-selected", !!(input && input.checked));
        });
      });
    });
    var form = document.getElementById("generate-form");
    if (form) {
      form.addEventListener("submit", function (ev) {
        ev.preventDefault();
        beginScriptGenerationFromForm(displayName || "");
      });
    }
    var followBtn = document.getElementById("gen-follow-up");
    if (followBtn) {
      followBtn.addEventListener("click", function () {
        beginFollowUpFromForm(displayName || "");
      });
    }
  }

  var newUserStarter = {
    active: false,
    step: 1,
    categoryId: "",
    tone: "",
    firstName: "",
    generating: false,
    status: "",
    error: "",
  };
  var firstPersonalAutoPlayed = false;

  function isNewUserDemo() {
    try {
      return /(?:\?|&)demo=newuser(?:&|$)/.test(String(location.search || ""));
    } catch (_e) {
      return false;
    }
  }

  function quickStartTotalSteps() {
    var feelings = selectedFeelings.length || 1;
    return 3 + 2 + feelings + 1;
  }

  function quickStartStepLabel(step) {
    return "Step " + step + " of " + quickStartTotalSteps();
  }

  function feelingListenEnergy(feelings, categoryId) {
    if (categoryId === "sleep-rest") return "Relaxed";
    var first = String((feelings && feelings[0]) || "").toLowerCase();
    if (!first) return listenEnergyFromTone(defaultToneForCategory(categoryId));
    var relaxed = ["calm", "quiet", "steady", "soft", "ease", "peace", "relax", "unhurried", "warm", "safe", "heavy", "slow", "gentle", "kind", "open"];
    var upbeat = ["sharp", "ready", "strong", "locked", "free", "sure", "confident", "energ", "bold", "proud"];
    if (relaxed.some(function (n) { return first.indexOf(n) !== -1; })) return "Relaxed";
    if (upbeat.some(function (n) { return first.indexOf(n) !== -1; })) return "Upbeat";
    return listenEnergyFromTone(defaultToneForCategory(categoryId));
  }

  function freeHomeSamples() {
    var cats = (typeof PREMADE_LIBRARY_CATEGORY_ORDER !== "undefined" && PREMADE_LIBRARY_CATEGORY_ORDER) || [];
    var rows = [];
    var pool = filterPremadesByCatalogAccess(currentPremade).filter(function (p) {
      return String(p.accessTier || "").toLowerCase() === "free" && p.audioURL;
    });
    cats.forEach(function (cat) {
      if (rows.length >= 8) return;
      var match = pool.find(function (p) {
        return p.categoryID === cat.id || p.categoryId === cat.id;
      });
      if (match) rows.push(match);
    });
    if (!rows.length) rows = pool.slice(0, 8);
    return rows;
  }

  function homeSampleRowHtml() {
    var samples = freeHomeSamples();
    if (!samples.length && isNewUserDemo()) {
      samples = [
        { id: "demo-1", title: "One Focused Step", audioURL: "../audio/sample.mp3" },
        { id: "demo-2", title: "The Day Is Done", audioURL: "../audio/sample.mp3" },
      ];
    }
    if (!samples.length) return "";
    return (
      '<div class="app-card app-glass-card" id="home-sample-row" style="margin:0;padding:0.95rem 0.9rem;">' +
      '<strong style="font-size:1rem;">Play a sample now</strong>' +
      '<p class="app-muted" style="margin:0.25rem 0 0.65rem;">Free listens. Tap one to hear it.</p>' +
      '<div style="display:flex;gap:0.5rem;overflow-x:auto;">' +
      samples
        .map(function (p) {
          return (
            '<button type="button" class="app-btn app-btn-secondary" data-home-sample="' +
            escapeHtml(p.id) +
            '" style="min-width:8.5rem;text-align:left;">▶ ' +
            escapeHtml(p.title || "Sample") +
            "</button>"
          );
        })
        .join("") +
      "</div></div>"
    );
  }

  function bindHomeSampleRow() {
    document.querySelectorAll("[data-home-sample]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var id = btn.getAttribute("data-home-sample");
        var premade = (currentPremade || []).find(function (x) { return x.id === id; }) || freeHomeSamples().find(function (x) { return x.id === id; });
        if (!premade && isNewUserDemo()) {
          premade = { id: id, title: btn.textContent.replace("▶ ", ""), audioURL: "../images/logo.png" };
        }
        if (!premade) return;
        togglePlayScriptAudio(premadeToScript(premade));
      });
    });
  }

  function starterOverlayHtml() {
    if (!newUserStarter.active) return "";
    var body = "";
    if (newUserStarter.generating) {
      body =
        "<p>" + escapeHtml(newUserStarter.status || "Making your first audio…") + "</p>" +
        '<p class="app-muted">You can play a free sample while you wait.</p>' +
        homeSampleRowHtml() +
        (newUserStarter.error ? '<p style="color:#b91c1c;">' + escapeHtml(newUserStarter.error) + "</p>" : "");
    } else if (newUserStarter.step === 1) {
      body =
        '<p class="app-muted">Step 1 of 3</p><p style="font-weight:600;">What\'s your goal?</p>' +
        surveyCategories
          .map(function (c) {
            return '<button type="button" class="app-btn app-btn-secondary" data-starter-goal="' + escapeHtml(c.id) + '" style="margin:0.25rem;">' + escapeHtml(c.name) + "</button>";
          })
          .join("");
    } else if (newUserStarter.step === 2) {
      body =
        '<p class="app-muted">Step 2 of 3</p><p style="font-weight:600;">How should it sound?</p>' +
        '<button type="button" class="app-btn app-btn-secondary" data-starter-tone="Calm">Calm</button> ' +
        '<button type="button" class="app-btn app-btn-secondary" data-starter-tone="Upbeat">Upbeat</button>';
    } else {
      body =
        '<p class="app-muted">Step 3 of 3</p><p style="font-weight:600;">What\'s your first name?</p>' +
        '<input id="starter-first-name" type="text" value="' + escapeHtml(newUserStarter.firstName) + '" style="width:100%;padding:0.55rem;border-radius:12px;" />' +
        '<button type="button" class="app-btn app-btn-primary" id="starter-submit" style="margin-top:0.75rem;width:100%;">Make my audio</button>';
    }
    return (
      '<div id="new-user-starter" style="position:fixed;inset:0;background:rgba(0,0,0,0.45);display:flex;align-items:center;justify-content:center;z-index:40;padding:1rem;">' +
      '<div class="app-card" style="max-width:28rem;width:100%;padding:1.1rem;">' +
      '<div style="display:flex;justify-content:space-between;gap:0.5rem;"><strong>First listen</strong>' +
      (newUserStarter.generating ? "" : '<button type="button" class="app-btn app-btn-ghost" id="starter-skip">Skip</button>') +
      "</div>" +
      body +
      "</div></div>"
    );
  }

  function maybeStartNewUserStarter(displayName) {
    if (newUserStarter.active || newUserStarter.generating) return;
    if ((currentScripts || []).length) return;
    try {
      if (localStorage.getItem("focusshiftNewUserStarterDone") === "1") return;
    } catch (_e) {}
    newUserStarter.active = true;
    newUserStarter.step = 1;
    newUserStarter.firstName = String(displayName || "").split(" ")[0] || "";
    renderNewUserStarter(displayName);
  }

  function renderNewUserStarter(displayName) {
    var existing = document.getElementById("new-user-starter");
    if (existing) existing.remove();
    if (!newUserStarter.active) return;
    document.body.insertAdjacentHTML("beforeend", starterOverlayHtml());
    bindHomeSampleRow();
    var skip = document.getElementById("starter-skip");
    if (skip) {
      skip.addEventListener("click", function () {
        newUserStarter.active = false;
        try { localStorage.setItem("focusshiftNewUserStarterDone", "1"); } catch (_e) {}
        refreshWelcomeLine();
        renderNewUserStarter(displayName);
      });
    }
    document.querySelectorAll("[data-starter-goal]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        newUserStarter.categoryId = btn.getAttribute("data-starter-goal") || "";
        newUserStarter.step = 2;
        renderNewUserStarter(displayName);
      });
    });
    document.querySelectorAll("[data-starter-tone]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        newUserStarter.tone = btn.getAttribute("data-starter-tone") || "Calm";
        newUserStarter.step = 3;
        renderNewUserStarter(displayName);
      });
    });
    var submit = document.getElementById("starter-submit");
    if (submit) {
      submit.addEventListener("click", function () {
        var input = document.getElementById("starter-first-name");
        newUserStarter.firstName = String((input && input.value) || "").trim();
        if (!newUserStarter.firstName) return;
        try { localStorage.setItem("focusshiftNewUserStarterFirstName", newUserStarter.firstName.split(/\s+/)[0]); } catch (_e) {}
        runNewUserStarterGeneration(displayName);
      });
    }
  }

  function runNewUserStarterGeneration(displayName) {
    newUserStarter.generating = true;
    newUserStarter.status = "Writing your script…";
    renderNewUserStarter(displayName);
    if (isNewUserDemo() || !currentUser) {
      setTimeout(function () {
        newUserStarter.status = "Making your audio…";
        renderNewUserStarter(displayName);
      }, 900);
      setTimeout(function () {
        newUserStarter.generating = false;
        newUserStarter.active = false;
        try { localStorage.setItem("focusshiftNewUserStarterDone", "1"); } catch (_e) {}
        refreshWelcomeLine();
        var sample = freeHomeSamples()[0];
        if (sample) togglePlayScriptAudio(premadeToScript(sample));
        renderNewUserStarter(displayName);
        showAppBanner("Your audio is ready", "Playing your first listen.", "success", { duration: 4000 });
      }, 2200);
      return;
    }
    var cat = surveyCategories.find(function (c) { return c.id === newUserStarter.categoryId; }) || surveyCategories[0];
    activeCategoryId = cat.id;
    selectedCreatePath = "quickStart";
    quickStartIntention = "repeat";
    selectedListenMode = cat.id === "sleep-rest" || cat.id === "health-fitness" ? "in-the-moment" : "getting-ready";
    var feelingList = QuickStartChips.feelings(cat.id);
    var feeling = newUserStarter.tone === "Calm"
      ? (feelingList.find(function (f) { return feelingListenEnergy([f], cat.id) === "Relaxed"; }) || feelingList[0])
      : (feelingList.find(function (f) { return feelingListenEnergy([f], cat.id) === "Upbeat"; }) || feelingList[0]);
    var work = (QuickStartChips.blockSet(cat.id, selectedListenMode).workChips || [])[0] || cat.name;
    var line = (QuickStartChips.associationChips(cat.id, feeling, selectedListenMode) || [])[0] || "I can take the next step.";
    selectedParts = [work];
    selectedFeelings = [feeling];
    feelingResponses = {};
    feelingResponses[feeling] = line;
    var tone = primaryToneForListenEnergy(newUserStarter.tone === "Upbeat" ? "Upbeat" : "Relaxed", cat.id);
    finalizeScriptGeneration({
      displayName: newUserStarter.firstName,
      cat: cat,
      q1: work,
      q2: feeling,
      intakeObstacle: "",
      intakeContext: line,
      intakeFeeling: feeling,
      tone: tone,
      length: "Short",
      perspective: "First person",
      useNameInScript: true,
      listenMode: selectedListenMode,
      clarifyingAnswers: {},
      personalFlat: {},
    });
    newUserStarter.status = "Making your audio…";
    renderNewUserStarter(displayName);
  }

  function autoPlayFirstPersonalIfReady(script) {
    if (!script || !script.audioURL || firstPersonalAutoPlayed) return;
    if ((currentScripts || []).filter(function (s) { return !s.isPremade; }).length > 1) return;
    firstPersonalAutoPlayed = true;
    if (document.hidden) {
      pendingReadyWork = { kind: "audio", scriptId: script.id };
      updateBackgroundAudioBadge();
      showAppBanner("Your audio is ready", "Tap Play to hear your first listen.", "success", { duration: 8000 });
      return;
    }
    togglePlayScriptAudio(script);
  }

  function renderHomeFlow(displayName) {
    var el = document.getElementById("home-flow");
    if (!el) return;
    syncHomeSectionHeader(displayName);
    var cat = selectedCategory();
    if (homeFlowStep === "landing") {
      var ls = webListeningStats || normalizeListeningDoc({});
      var dailySparkSub = escapeHtml(dailySparkSubtitleWeb());
      var dailySparkLoading = dailySparkState.loading || dailySparkState.playing;
      var dailySparkAudible = isDailySparkTransportPlaying();
      var listenHead = hasPlayedTodayWeb(ls) ? "Listen again" : "Listen to an affirmation today";
      var listenSub = escapeHtml(listenTodaySubtitleWeb(ls));
      el.innerHTML =
        '<div style="display:flex;flex-direction:column;gap:0.65rem;">' +
        homeSampleRowHtml() +
        firstCreateHearHomeCardHtml() +
        '  <div class="app-card app-glass-card" style="margin:0;padding:0.95rem 0.9rem;">' +
        '    <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:0.6rem;flex-wrap:wrap;">' +
        "      <div>" +
        '        <strong style="font-size:1rem;">Create my affirmation audio</strong>' +
        '        <p class="app-muted" style="margin:0.25rem 0 0;">Quick start with taps, or write your own answers. You\'ll choose when you listen — before, during, or after.</p>' +
        "      </div>" +
        "    </div>" +
        '    <div style="margin-top:0.75rem;"><button type="button" class="app-btn app-btn-primary" id="home-start-create">Create my affirmation audio</button></div>' +
        "  </div>" +
        '  <div class="app-card app-glass-card home-action-buttons-card">' +
        '    <div class="home-action-buttons-grid">' +
        '    <button type="button" class="home-daily-spark-row" id="home-daily-spark-row">' +
        '      <span class="home-daily-spark-icon" aria-hidden="true">' +
        '<svg width="36" height="36" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="12" cy="12" r="4.5" fill="#fbbf24"/><path d="M12 2v2M12 20v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M2 12h2M20 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42" stroke="#f59e0b" stroke-width="1.5" stroke-linecap="round"/></svg></span>' +
        '      <span class="home-listen-today-text">' +
        '        <span class="home-listen-today-title">Daily Spark</span>' +
        '        <span class="home-listen-today-sub">' +
        dailySparkSub +
        "</span>" +
        "      </span>" +
        (dailySparkLoading
          ? '      <span class="home-daily-spark-spinner" aria-hidden="true"></span>'
          : "      " + homeDailySparkTransportIconHtml(dailySparkAudible)) +
        "    </button>" +
        '    <button type="button" class="home-listen-today-row" id="home-listen-today-row">' +
        '      <span class="home-listen-today-icon" aria-hidden="true">' +
        '<svg width="36" height="36" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="12" cy="12" r="10" stroke="#60a5fa" stroke-width="1.4"/><path d="M8 10c1.5 1.2 3.5 1.2 5 0M8 14h8" stroke="#93c5fd" stroke-width="1.3" stroke-linecap="round"/></svg></span>' +
        '      <span class="home-listen-today-text">' +
        '        <span class="home-listen-today-title">' +
        escapeHtml(listenHead) +
        "</span>" +
        '        <span class="home-listen-today-sub">' +
        listenSub +
        "</span>" +
        "      </span>" +
        '      <span class="home-listen-today-chev" aria-hidden="true">›</span>' +
        "    </button>" +
        "    </div>" +
        "  </div>" +
        buildHomeDashboardCardHtml(ls) +
        "</div>";
      bindFirstCreateHearHomeCard(displayName);
      bindHomeSampleRow();
      maybeStartNewUserStarter(displayName);
      var startBtn = document.getElementById("home-start-create");
      if (startBtn) {
        startBtn.addEventListener("click", function () {
          if (!requireWebCreateOrTaste()) return;
          setHomeFlowStep("path", displayName);
        });
      }
      if (isWebPaidTierForAI()) {
        fetchDailySparkCurrent(false);
      }
      var dailySparkRow = document.getElementById("home-daily-spark-row");
      if (dailySparkRow) {
        dailySparkRow.addEventListener("click", function () {
          playDailySparkWeb();
        });
      }
      var listenRow = document.getElementById("home-listen-today-row");
      if (listenRow) {
        listenRow.addEventListener("click", function () {
          performListenTodayPrimaryAction();
        });
      }
      var playsPeriodBtn = document.getElementById("home-plays-period");
      if (playsPeriodBtn) {
        playsPeriodBtn.addEventListener("click", function (ev) {
          ev.stopPropagation();
          cycleHomePlaysPeriod();
          renderHomeFlow(displayName);
        });
      }
      var lastPlayedBtn = document.getElementById("home-last-played");
      if (lastPlayedBtn) {
        lastPlayedBtn.addEventListener("click", function () {
          playLastListenedAgain();
        });
      }
      var milestonesToggle = document.getElementById("home-milestones-toggle");
      if (milestonesToggle) {
        milestonesToggle.addEventListener("click", function () {
          homeDashboardBadgesExpanded = !homeDashboardBadgesExpanded;
          renderHomeFlow(displayName);
        });
      }
      var upgradeBtn = document.getElementById("home-dashboard-upgrade");
      if (upgradeBtn) {
        upgradeBtn.addEventListener("click", function () {
          openAccountModal();
        });
      }
      var remindersRow = document.getElementById("home-reminders-row");
      if (remindersRow) {
        remindersRow.addEventListener("click", function () {
          setMessage(
            "Daily listening reminders are set up in the Focus Shift iOS app under Home or Account.",
            "info"
          );
        });
      }
      return;
    }
    if (homeFlowStep === "path") {
      var freePath = isWebFreeTier();
      el.innerHTML =
        '<div class="home-create-path">' +
        '  <p class="app-muted" style="margin:0 0 0.35rem;">Create your affirmation script</p>' +
        '  <p class="app-muted" style="margin:0 0 0.85rem;font-size:0.88rem;">Choose how you\'d like to create your personalized affirmation audio.</p>' +
        '  <button type="button" class="home-listen-mode-card" id="home-path-quick">' +
        '    <span class="home-listen-mode-copy">' +
        '      <span class="home-listen-mode-title">Quick start</span>' +
        '      <span class="home-listen-mode-hint">' +
        (freePath
          ? "One free short script — tap through a few choices, about two minutes"
          : "Tap through a few choices. About two minutes.") +
        "</span></span></button>" +
        '  <button type="button" class="home-listen-mode-card" id="home-path-full" style="margin-top:0.55rem;">' +
        '    <span class="home-listen-mode-copy">' +
        '      <span class="home-listen-mode-title">More personal</span>' +
        '      <span class="home-listen-mode-hint">' +
        (userHasFirestoreAdmin()
          ? "Answer in your own words. The more you share, the more personal (and longer) it gets."
          : (freePath
            ? "Answer in your own words for a deeper free sample"
            : "Answer in your own words for a deeper, category-tuned script")) +
        "</span></span></button>" +
        "</div>";
      var quickBtn = document.getElementById("home-path-quick");
      var fullBtn = document.getElementById("home-path-full");
      if (quickBtn) {
        quickBtn.addEventListener("click", function () {
          selectedCreatePath = "quickStart";
          resetQuickStartAnswers();
          setHomeFlowStep("category", displayName);
        });
      }
      if (fullBtn) {
        fullBtn.addEventListener("click", function () {
          selectedCreatePath = "full";
          resetQuickStartAnswers();
          quickStartLength = isWebFreeTier() ? "Short" : "Medium";
          personalLength = isWebFreeTier() ? "Short" : "Auto";
          setHomeFlowStep("category", displayName);
        });
      }
      return;
    }
    if (homeFlowStep === "category") {
      el.innerHTML =
        '<div style="display:flex;flex-direction:column;gap:0.65rem;">' +
        '  <p class="app-muted" style="margin:0;">Pick a topic to personalize your script.</p>' +
        '  <div id="home-category-list" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:0.5rem;"></div>' +
        "</div>";
      var list = document.getElementById("home-category-list");
      if (list) {
        list.innerHTML = surveyCategories
          .map(function (c) {
            return (
              '<button type="button" class="app-btn app-btn-secondary" data-home-category="' +
              escapeHtml(c.id) +
              '" style="text-align:left;">' +
              escapeHtml(c.name) +
              "</button>"
            );
          })
          .join("");
        list.querySelectorAll("[data-home-category]").forEach(function (btn) {
          btn.addEventListener("click", function () {
            var newId = btn.getAttribute("data-home-category") || "confidence";
            if (newId !== activeCategoryId) {
              homeDeepenState = null;
              homeClarifyFlow = null;
              listenModeForCurrentAnswers = null;
            }
            activeCategoryId = newId;
            if (!listenModeForCurrentAnswers) {
              selectedListenMode = defaultListenMode(activeCategoryId);
            }
            if (isQuickStartPath()) {
              resetQuickStartAnswers();
              quickStartAsksLength = false;
              quickStartLength = "Short";
              setHomeFlowStep("quickstart", displayName);
            } else {
              quickStartIntention = "";
              resetScriptBlocks();
              setHomeFlowStep("intention", displayName);
            }
          });
        });
      }
      return;
    }
    if (homeFlowStep === "listen") {
      if (homeDeepenState && homeDeepenState.listenMode && homeDeepenState.cat && homeDeepenState.cat.id === cat.id) {
        selectedListenMode = normalizeListenMode(homeDeepenState.listenMode);
      }
      clampSportsListenMode();
      el.innerHTML =
        '<div class="home-listen-mode">' +
        '  <p class="app-muted" style="margin:0 0 0.35rem;">' +
        escapeHtml(cat.name) +
        "</p>" +
        '  <p class="app-muted" style="margin:0 0 0.75rem;font-size:0.88rem;">' +
        escapeHtml(isRepeatListen()
          ? "When will you press play? This is for ordinary days, not one event."
          : "When will you press play?") +
        "</p>" +
        '  <div class="home-listen-mode-list" role="listbox" aria-label="When you\'ll listen">' +
        listenModesFor(cat.id).map(function (mode) {
          var selected = selectedListenMode === mode;
          var title = isRepeatListen()
            ? listenModeRepeatTitle(mode, cat.id)
            : listenModeTitle(mode, cat.id);
          var hint = isRepeatListen()
            ? listenModeRepeatHint(mode, cat.id)
            : listenModeHint(mode, cat.id);
          return (
            '<button type="button" class="home-listen-mode-card' +
            (selected ? " is-selected" : "") +
            '" data-listen-mode="' +
            escapeHtml(mode) +
            '" role="option" aria-selected="' +
            (selected ? "true" : "false") +
            '">' +
            '<span class="home-listen-mode-copy">' +
            '<span class="home-listen-mode-title">' +
            escapeHtml(title) +
            "</span>" +
            '<span class="home-listen-mode-hint">' +
            escapeHtml(hint) +
            "</span>" +
            "</span>" +
            (selected ? '<span class="home-listen-mode-check">Selected</span>' : "") +
            "</button>"
          );
        }).join("") +
        "  </div>" +
        '  <button type="button" class="app-btn app-btn-primary" id="home-listen-continue" style="margin-top:0.85rem;width:100%;">Continue</button>' +
        "</div>";
      el.querySelectorAll("[data-listen-mode]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          selectedListenMode = normalizeListenMode(btn.getAttribute("data-listen-mode"));
          renderHomeFlow(displayName);
        });
      });
      var listenContinue = document.getElementById("home-listen-continue");
      if (listenContinue) {
        listenContinue.addEventListener("click", function () {
          confirmListenModeAndStartSurvey(displayName);
        });
      }
      return;
    }
    if (homeFlowStep === "length") {
      var lengthHints = {
        Short: "About 150 words, around 1 minute.",
        Medium: "About 400 words, around 2 and a half minutes.",
        Long: "About 800 words, around 4 minutes.",
      };
      el.innerHTML =
        '<div class="home-quick-start">' +
        '<p class="app-muted" style="margin:0 0 0.75rem;">' + escapeHtml(cat.name) + "</p>" +
        '<p style="margin:0 0 0.35rem;font-weight:600;">How long should it be?</p>' +
        '<p class="app-muted" style="margin:0 0 0.75rem;">This is the length of the listen. The questions come next.</p>' +
        ["Short", "Medium", "Long"].map(function (len) {
          return choiceButton(len, len, quickStartLength === len, lengthHints[len]);
        }).join("") +
        '<button type="button" class="app-btn app-btn-primary" id="home-length-continue" style="margin-top:0.9rem;width:100%;">Continue</button></div>';
      el.querySelectorAll("[data-intention]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          quickStartLength = btn.getAttribute("data-intention") || "Medium";
          renderHomeFlow(displayName);
        });
      });
      var lengthGo = document.getElementById("home-length-continue");
      if (lengthGo) {
        lengthGo.addEventListener("click", function () {
          setHomeFlowStep("survey", displayName);
        });
      }
      return;
    }
    if (homeFlowStep === "intention") {
      renderIntentionStep(el, cat, displayName);
      return;
    }
    if (homeFlowStep === "blocks") {
      renderBlockStep(el, cat, displayName);
      return;
    }
    if (homeFlowStep === "quickstart") {
      renderQuickStartStep(el, cat, displayName);
      return;
    }
    if (homeFlowStep === "clarify" && homeClarifyFlow) {
      generationMessage("", "");
      var cf = homeClarifyFlow;
      var pq = cf.pendingQuestion || "";
      var personalAsk = !!cf.pendingAnswerKey;
      var turnHint = personalAsk
        ? (cf.pendingHelp || "")
        : clarifyingTurnGoal(cf.followUpStep || 0);
      var remainingAfter = Math.max(0, (cf.maxClarify || 3) - ((cf.followUpStep || 0) + 1));
      var quickAsk = isQuickStartPath();
      el.innerHTML =
        '<div class="app-card app-glass-card" style="margin:0;padding:0.95rem 0.9rem;">' +
        (quickAsk
          ? '  <p class="gen-clarify-progress">One quick question</p>'
          : '  <p class="gen-clarify-progress">Follow-up <strong>' +
            escapeHtml(String((cf.followUpStep || 0) + 1)) +
            "</strong> of <strong>" +
            escapeHtml(String(cf.maxClarify || 3)) +
            "</strong></p>") +
        (turnHint
          ? '  <p class="app-muted" style="margin:0 0 0.5rem;font-size:0.85rem;">' +
            escapeHtml(turnHint) +
            "</p>"
          : "") +
        '  <p style="margin:0 0 0.65rem;font-weight:600;">' +
        escapeHtml(pq) +
        "</p>" +
        '  <div class="gen-clarify-field">' +
        '    <label for="clarify-answer">Your answer</label>' +
        '    <textarea id="clarify-answer" class="gen-survey-textarea gen-clarify-textarea" required rows="5" placeholder="Share what feels true for you…"></textarea>' +
        "  </div>" +
        '  <div class="gen-action-row">' +
        '    <button type="button" class="app-btn app-btn-primary" id="clarify-continue">Save answer</button>' +
        '    <button type="button" class="app-btn" id="clarify-cancel">Back</button>' +
        "  </div>" +
        (quickAsk
          ? '<p class="app-muted" style="margin:0.55rem 0 0;font-size:0.82rem;">Continue, then generate the script. Go back if you want to keep only the taps.</p>'
          : remainingAfter > 0
          ? '<p class="app-muted" style="margin:0.55rem 0 0;font-size:0.82rem;">After saving, you can generate or ask another follow-up (' +
            remainingAfter +
            " left).</p>"
          : '<p class="app-muted" style="margin:0.55rem 0 0;font-size:0.82rem;">After saving, tap Generate Script — this is your last follow-up.</p>') +
        "</div>";
      var cont = document.getElementById("clarify-continue");
      if (cont) {
        cont.addEventListener("click", function () {
          submitClarifyAnswerAndContinue();
        });
      }
      var cancelBtn = document.getElementById("clarify-cancel");
      if (cancelBtn) {
        cancelBtn.addEventListener("click", function () {
          cancelCurrentFollowUpQuestion();
        });
      }
      return;
    }
    homeClarifyFlow = null;
    if (homeDeepenState && homeDeepenState.listenMode) {
      selectedListenMode = normalizeListenMode(homeDeepenState.listenMode);
    }
    var tierNow = resolvedSubscriptionTier();
    var maxClar = maxClarifyForWebTier(tierNow);
    var followLeft = followUpsRemainingWeb();
    var clarifyHint =
      maxClar > 0
        ? followLeft > 0
          ? "Optional: ask up to " +
            followLeft +
            " more follow-up" +
            (followLeft === 1 ? "" : "s") +
            " to deepen the script, or generate now."
          : "You've used all follow-ups. Generate your script when ready."
        : "Follow-ups are available on Starter and Creator. You can still generate from your answers below.";
    var repeatFull = !isQuickStartPath() && isRepeatListen();
    var listenQs = repeatFull && typeof QuickStartChips !== "undefined"
      ? QuickStartChips.overAndOverQuestions(cat.id, selectedListenMode)
      : questionsForListenMode(cat.id, selectedListenMode);
    var ph0 = repeatFull ? "One idea per line" : surveyAnswerPlaceholder(cat.id, 0, selectedListenMode);
    var ph1 = repeatFull ? "Steady, calm, clear" : surveyAnswerPlaceholder(cat.id, 1, selectedListenMode);
    var defaultFeel = isQuickStartPath()
      ? feelingListenEnergy(selectedFeelings, cat.id)
      : listenEnergyFromTone(defaultToneForCategory(cat.id));
    var defaultTone = primaryToneForListenEnergy(defaultFeel, cat.id);
    var mediaRec = recommendedMediaForCategory(cat.id, defaultTone);
    var styleFields =
      (isQuickStartPath()
        ? '  <p class="app-muted" style="margin:0 0 0.55rem;font-size:0.85rem;">' + escapeHtml(quickStartStepLabel(quickStartTotalSteps())) + "</p>"
        : "") +
      '  <p class="gen-field-label" style="margin-top:0.2rem;">Feel</p>' +
      '  <p class="app-muted" style="margin:0 0 0.45rem;font-size:0.82rem;">How the script should sound. You’ll pick a voice and hear mixes after it writes.</p>' +
      '  <div class="gen-pill-row" role="radiogroup" aria-label="Script feel">' +
      '    <span class="gen-pill-item">' +
      '      <input type="radio" name="gen-feel" id="gen-feel-relaxed" value="Relaxed" class="gen-pill-input"' +
      (defaultFeel === "Relaxed" ? " checked" : "") +
      " />" +
      '      <label for="gen-feel-relaxed" class="gen-pill-label">Relaxed</label>' +
      "    </span>" +
      '    <span class="gen-pill-item">' +
      '      <input type="radio" name="gen-feel" id="gen-feel-upbeat" value="Upbeat" class="gen-pill-input"' +
      (defaultFeel === "Upbeat" ? " checked" : "") +
      " />" +
      '      <label for="gen-feel-upbeat" class="gen-pill-label">Upbeat</label>' +
      "    </span>" +
      "  </div>" +
      '  <select id="gen-tone" hidden>' +
      '    <option value="Calming">Calming</option>' +
      '    <option value="Motivational">Motivational</option>' +
      '    <option value="Compassionate">Compassionate</option>' +
      '    <option value="Assertive">Assertive</option>' +
      "  </select>" +
      chosenLengthMarkup() +
      '  <p class="gen-field-label" style="margin-top:0.75rem;">Perspective</p>' +
      '  <div class="gen-pill-row" role="radiogroup" aria-label="Narration perspective">' +
      '    <span class="gen-pill-item">' +
      '      <input type="radio" name="gen-perspective" id="gen-perspective-first" value="First person" class="gen-pill-input" checked />' +
      '      <label for="gen-perspective-first" class="gen-pill-label">First person</label>' +
      "    </span>" +
      '    <span class="gen-pill-item">' +
      '      <input type="radio" name="gen-perspective" id="gen-perspective-third" value="Third person" class="gen-pill-input" />' +
      '      <label for="gen-perspective-third" class="gen-pill-label">Third person</label>' +
      "    </span>" +
      "  </div>" +
      '  <div id="gen-use-name-row" style="margin-top:0.55rem;">' +
      '    <label class="account-pref-row"><input type="checkbox" id="gen-use-name" checked /> Use my name in the script (third person)</label>' +
      "  </div>";
    if (isQuickStartPath() && completeBlocks().length) {
      var whenLabel = quickStartIntention === "repeat"
        ? listenModeRepeatTitle(selectedListenMode, cat.id)
        : listenModeTitle(selectedListenMode, cat.id);
      var doneBlocks = completeBlocks();
      var tapSummary = "<li>" + escapeHtml(selectedParts.join(" · ")) + "</li>" +
        selectedFeelings.map(function (feeling) {
          return "<li>" + escapeHtml(feeling + " · " + (feelingResponses[feeling] || "")) + "</li>";
        }).join("");
      el.innerHTML =
        '<form id="generate-form" class="app-form" style="margin:0;">' +
        '  <p class="app-muted" style="margin:0 0 0.45rem;">Category: <strong>' +
        escapeHtml(cat.name) +
        "</strong> · " +
        escapeHtml(whenLabel) +
        " · " +
        escapeHtml(blockListenLabel(blockPieceCount(doneBlocks))) +
        (quickStartMomentValue() ? " · " + escapeHtml(quickStartMomentValue()) : "") +
        "</p>" +
        '  <ul class="app-muted" style="margin:0 0 0.85rem;padding-left:1.1rem;font-size:0.88rem;">' +
        tapSummary +
        "</ul>" +
        styleFields +
        '  <p class="app-muted" style="margin:0.75rem 0 0;font-size:0.85rem;">' +
        escapeHtml(maxClar > 0
          ? (followLeft > 0
            ? "Optional. One short answer gives this listen a little more direction. Or generate with what you tapped."
            : "You added one detail. Generate the script when you're ready.")
          : "One optional question. A short answer gives the script a little more direction. Available on Starter and Creator.") +
        "</p>" +
        '  <div class="gen-action-row">' +
        '    <button type="submit" class="app-btn app-btn-primary" id="gen-submit-primary">Generate Script</button>' +
        '    <button type="button" class="app-btn" id="gen-follow-up"' +
        (maxClar > 0 && followLeft <= 0 ? " disabled" : "") +
        ">Follow Up</button>" +
        "  </div>" +
        "</form>";
      wirePerspectiveUseNameRow();
      fillSurveyFormFromDeepen();
      var tonePickQuick = document.getElementById("gen-tone");
      if (tonePickQuick && (!homeDeepenState || !homeDeepenState.tone)) tonePickQuick.value = defaultTone;
      wireGenFeelPills(cat.id);
      var formQuick = document.getElementById("generate-form");
      if (formQuick) {
        formQuick.addEventListener("submit", function (ev) {
          ev.preventDefault();
          beginScriptGenerationFromForm(displayName || "");
        });
      }
      var followQuick = document.getElementById("gen-follow-up");
      if (followQuick) {
        followQuick.addEventListener("click", function () {
          beginFollowUpFromForm(displayName || "");
        });
      }
      return;
    }
    if (usesAdminPersonalQuestions()) {
      renderAdminPersonalSurvey(el, cat, displayName);
      return;
    }
    el.innerHTML =
      '<form id="generate-form" class="app-form" style="margin:0;">' +
      '  <p class="app-muted" style="margin:0 0 0.45rem;">Category: <strong>' +
      escapeHtml(cat.name) +
      "</strong> · " +
      escapeHtml(repeatFull ? listenModeRepeatTitle(selectedListenMode, cat.id) : listenModeTitle(selectedListenMode, cat.id)) +
      "</p>" +
      (mediaRec
        ? '  <p class="app-muted" id="gen-media-hint" style="margin:0 0 0.5rem;font-size:0.85rem;">Listen match: <strong>' +
          escapeHtml(mediaRec.voiceName) +
          "</strong> + <strong>" +
          escapeHtml(mediaRec.backgroundName) +
          "</strong> (updates when you change tone; confirm in My Library after save)</p>"
        : "") +
      '  <label id="gen-q1-label" for="gen-q1" style="margin-top:0.2rem;">' +
      escapeHtml(listenQs[0] || "Question 1") +
      "</label>" +
      surveyIamHelpDetailsHtml(cat.id, 0, selectedListenMode) +
      '  <textarea id="gen-q1" class="gen-survey-textarea" required rows="6" placeholder="' +
      escapeHtml(ph0) +
      '"></textarea>' +
      '  <label id="gen-q2-label" for="gen-q2" style="margin-top:0.75rem;">' +
      escapeHtml(listenQs[1] || "Question 2") +
      "</label>" +
      surveyIamHelpDetailsHtml(cat.id, 1, selectedListenMode) +
      '  <textarea id="gen-q2" class="gen-survey-textarea" required rows="6" placeholder="' +
      escapeHtml(ph1) +
      '"></textarea>' +
      '  <p class="app-muted" style="margin:0.95rem 0 0.5rem;font-size:0.85rem;">' +
      escapeHtml(surveyIntakeSectionSubtitle(cat.id, selectedListenMode)) +
      "</p>" +
      '  <label for="gen-intake-obstacle" style="margin-top:0.2rem;">' +
      escapeHtml(repeatFull ? QuickStartChips.overAndOverObstacle : surveyIntakeObstacleForCategory(cat.id, selectedListenMode)) +
      "</label>" +
      '  <textarea id="gen-intake-obstacle" class="gen-survey-textarea" rows="3" placeholder="' +
      escapeHtml(repeatFull ? "" : surveyIntakeObstaclePlaceholder(cat.id, selectedListenMode)) +
      '"></textarea>' +
      '  <label for="gen-tone" style="margin-top:0.85rem;">Tone</label>' +
      '  <select id="gen-tone" class="app-btn" style="width:100%;text-align:left;">' +
      '    <option value="Calming">Calming</option>' +
      '    <option value="Motivational">Motivational</option>' +
      '    <option value="Compassionate">Compassionate</option>' +
      '    <option value="Assertive">Assertive</option>' +
      "  </select>" +
      chosenLengthMarkup() +
      '  <p class="gen-field-label" style="margin-top:0.75rem;">Perspective</p>' +
      '  <div class="gen-pill-row" role="radiogroup" aria-label="Narration perspective">' +
      '    <span class="gen-pill-item">' +
      '      <input type="radio" name="gen-perspective" id="gen-perspective-first" value="First person" class="gen-pill-input" checked />' +
      '      <label for="gen-perspective-first" class="gen-pill-label">First person</label>' +
      "    </span>" +
      '    <span class="gen-pill-item">' +
      '      <input type="radio" name="gen-perspective" id="gen-perspective-third" value="Third person" class="gen-pill-input" />' +
      '      <label for="gen-perspective-third" class="gen-pill-label">Third person</label>' +
      "    </span>" +
      "  </div>" +
      '  <div id="gen-use-name-row" style="margin-top:0.55rem;">' +
      '    <label class="account-pref-row"><input type="checkbox" id="gen-use-name" checked /> Use my name in the script (third person)</label>' +
      "  </div>" +
      '  <p class="app-muted" style="margin:0.75rem 0 0;font-size:0.85rem;">' +
      escapeHtml(clarifyHint) +
      "</p>" +
      '  <div class="gen-action-row">' +
      '    <button type="submit" class="app-btn app-btn-primary" id="gen-submit-primary">Generate Script</button>' +
      '    <button type="button" class="app-btn" id="gen-follow-up"' +
      (maxClar > 0 && followLeft <= 0 ? " disabled" : "") +
      ">Follow Up</button>" +
      "  </div>" +
      "</form>";
    wirePerspectiveUseNameRow();
    fillSurveyFormFromDeepen();
    var tonePick = document.getElementById("gen-tone");
    if (tonePick) {
      if (!homeDeepenState || !homeDeepenState.tone) tonePick.value = defaultTone;
      tonePick.addEventListener("change", function () {
        var rec = applyCategoryMediaRecommendations(cat.id, tonePick.value);
        var hint = document.getElementById("gen-media-hint");
        if (hint && rec) {
          hint.innerHTML =
            "Listen match: <strong>" +
            escapeHtml(rec.voiceName) +
            "</strong> + <strong>" +
            escapeHtml(rec.backgroundName) +
            "</strong> (updates when you change tone; confirm in My Library after save)";
        }
      });
    }
    var form = document.getElementById("generate-form");
    if (form) {
      form.addEventListener("submit", function (ev) {
        ev.preventDefault();
        beginScriptGenerationFromForm(displayName || "");
      });
    }
    var followBtn = document.getElementById("gen-follow-up");
    if (followBtn) {
      followBtn.addEventListener("click", function () {
        beginFollowUpFromForm(displayName || "");
      });
    }
  }

  function uniqueScriptTitle(base) {
    var root = (base || "Generated Script").trim();
    var taken = {};
    currentScripts.forEach(function (s) {
      taken[(s.title || "").trim().toLowerCase()] = true;
    });
    if (!taken[root.toLowerCase()]) return root;
    var n = 2;
    while (n < 10000) {
      var candidate = root + " (" + n + ")";
      if (!taken[candidate.toLowerCase()]) return candidate;
      n += 1;
    }
    return root + " (" + Date.now() + ")";
  }

  function setMessage(text, kind) {
    postScreenMessage("scripts-message", text, kind);
  }

  function setPlaylistsMessage(text, kind) {
    postScreenMessage("playlists-message", text, kind);
  }

  function setPremadeMessage(text, kind) {
    postScreenMessage("premade-message", text, kind);
  }

  function updateTabCounts() {
    var cLib = document.getElementById("count-library");
    var cPlay = document.getElementById("count-playlists");
    var cPre = document.getElementById("count-premade");
    if (cLib) cLib.textContent = String(currentScripts.length);
    if (cPlay) cPlay.textContent = String(currentPlaylists.length);
    if (cPre) cPre.textContent = String(filterPremadesByCatalogAccess(currentPremade).length);
    renderAccountInsights();
  }

  function accountDefaultVoiceId() {
    var fromProfile =
      currentUserProfile && currentUserProfile.defaultVoiceID
        ? String(currentUserProfile.defaultVoiceID).trim()
        : "";
    if (fromProfile) return fromProfile;
    return (selectedVoiceId || "").trim();
  }

  function accountDefaultBackgroundId() {
    var fromProfile =
      currentUserProfile && currentUserProfile.defaultBackgroundID
        ? String(currentUserProfile.defaultBackgroundID).trim()
        : "";
    if (fromProfile) return canonicalBackgroundId(fromProfile);
    return canonicalBackgroundId(selectedBackgroundId || "");
  }

  function effectiveVoiceIdForScript(script) {
    var v = script && script.voiceID ? String(script.voiceID).trim() : "";
    if (!v || v === "default") return accountDefaultVoiceId();
    return v;
  }

  function effectiveBackgroundIdForScript(script) {
    var b = script && script.backgroundID ? String(script.backgroundID).trim() : "";
    if (!b) return accountDefaultBackgroundId();
    return canonicalBackgroundId(b);
  }

  /** Card/workshop labels: stored script fields only (iOS `savedVoiceName` / `savedBackgroundName`). */
  function storedVoiceDisplayNameForScript(script) {
    var v = script && script.voiceID ? String(script.voiceID).trim() : "";
    if (!v || v === "default") return "Default";
    return voiceNameById(v);
  }

  function storedBackgroundDisplayNameForScript(script) {
    var b = script && script.backgroundID ? String(script.backgroundID).trim() : "";
    if (!b) return "No Background";
    return backgroundNameById(b);
  }

  function workshopVoiceLabelFromDraft(draft) {
    var v = draft && draft.voiceID ? String(draft.voiceID).trim() : "";
    if (!v || v === "default") return "Default";
    return voiceNameById(v);
  }

  function workshopBackgroundLabelFromDraft(draft) {
    var b = draft && draft.backgroundID ? String(draft.backgroundID).trim() : "";
    if (!b) return "No Background";
    return backgroundNameById(b);
  }

  function getFrozenAudioVoiceId(script) {
    if (!script) return "";
    if (script.audioVoiceID && String(script.audioVoiceID).trim()) {
      return String(script.audioVoiceID).trim();
    }
    var cached = frozenAudioSettingsByScriptId[script.id];
    return cached && cached.voiceID ? cached.voiceID : "";
  }

  function getFrozenAudioBackgroundId(script) {
    if (!script) return "";
    if (script.audioBackgroundID && String(script.audioBackgroundID).trim()) {
      return String(script.audioBackgroundID).trim();
    }
    var cached = frozenAudioSettingsByScriptId[script.id];
    return cached && cached.backgroundID ? cached.backgroundID : "";
  }

  /** Cache voice/background from first snapshot when audio exists but audioVoiceID is missing (legacy / iOS). */
  function ensureFrozenAudioSettingsCached(script) {
    if (!script || !script.id) return;
    if (getFrozenAudioVoiceId(script) || getFrozenAudioBackgroundId(script)) return;
    if (frozenAudioSettingsByScriptId[script.id]) return;
    if (!(script.audioURL && String(script.audioURL).trim()) || !getEffectiveStoredContentHash(script)) {
      return;
    }
    var sv = (script.voiceID && String(script.voiceID).trim()) || "";
    var sb = (script.backgroundID && String(script.backgroundID).trim()) || "";
    frozenAudioSettingsByScriptId[script.id] = {
      voiceID: sv || accountDefaultVoiceId(),
      backgroundID: sb || accountDefaultBackgroundId(),
    };
  }

  function scriptHasFrozenAudioSettings(script) {
    if (!script) return false;
    ensureFrozenAudioSettingsCached(script);
    return !!(getFrozenAudioVoiceId(script) || getFrozenAudioBackgroundId(script));
  }


  function scriptDigestSourceFromScript(script) {
    return {
      text: (script && script.text) || "",
      voiceID: effectiveVoiceIdForScript(script),
      backgroundID: effectiveBackgroundIdForScript(script),
    };
  }

  /** Hash input for a library card (saved script state only). */
  function scriptDigestSourceForScriptCard(script) {
    return scriptDigestSourceFromScript(script);
  }

  /** Aligns with iOS `AudioTagUtils` for Eleven v4-style tags. */
  var WEB_SHOW_AUDIO_TAGS_STORAGE_KEY = "focusshiftWebShowAudioTagsInScript";

  function readShowAudioTagsFormattingPreference() {
    try {
      return localStorage.getItem(WEB_SHOW_AUDIO_TAGS_STORAGE_KEY) === "1";
    } catch (_e) {
      return false;
    }
  }

  function stripAudioTagsForDisplay(text) {
    if (text == null || text === "") return "";
    var result = String(text);
    result = result.replace(/\[emphasized\]([\s\S]*?)\[\/emphasized\]/g, "$1");
    ["[short pause]", "[long pause]", "[pause]"].forEach(function (tag) {
      result = result.split(tag).join(" ");
    });
    var standaloneTags = [
      "[deliberate]",
      "[/deliberate]",
      "[shouts]",
      "[/shouts]",
      "[whispers]",
      "[/whispers]",
      "[rushed]",
      "[/rushed]",
      "[slows down]",
      "[stress on next word]",
      "[understated]",
    ];
    standaloneTags.forEach(function (tag) {
      result = result.split(tag).join("");
    });
    result = result.replace(/\[[^\]\n]{1,80}\]/g, "");
    while (result.indexOf("  ") >= 0) {
      result = result.replace(/  /g, " ");
    }
    return result.trim();
  }

  function containsAudioTagsForScript(text) {
    if (!text) return false;
    if (/\[short pause\]|\[long pause\]|\[pause\]|\[emphasized\]/.test(text)) return true;
    return /\[[^\]]+\]/.test(text);
  }


  function fallbackHashHex(raw) {
    var h = 5381;
    for (var i = 0; i < raw.length; i++) {
      h = ((h << 5) + h + raw.charCodeAt(i)) | 0;
    }
    return ("0000000" + (h >>> 0).toString(16)).slice(-8);
  }

  function scriptContentSha256Hex(digestSource) {
    var raw =
      String(digestSource.text || "") +
      "|" +
      String(digestSource.voiceID || "") +
      "|" +
      String(digestSource.backgroundID || "");
    if (!window.crypto || !window.crypto.subtle) {
      return Promise.resolve(fallbackHashHex(raw));
    }
    var enc = new TextEncoder();
    return crypto.subtle.digest("SHA-256", enc.encode(raw)).then(function (buf) {
      return Array.from(new Uint8Array(buf))
        .map(function (b) {
          return b.toString(16).padStart(2, "0");
        })
        .join("");
    });
  }

  function getStoredGeneratedHash(scriptId) {
    try {
      return localStorage.getItem(GENERATED_HASH_STORAGE_PREFIX + scriptId) || "";
    } catch (_e) {
      return "";
    }
  }

  /** Hash of text|voice|background last used when audio was produced (Firestore), else localStorage fallback. */
  function getEffectiveStoredContentHash(script) {
    if (!script || !script.id) return "";
    var fromDoc = (script.audioContentHash && String(script.audioContentHash).trim()) || "";
    if (fromDoc) return fromDoc;
    return getStoredGeneratedHash(script.id);
  }

  function setStoredGeneratedHash(scriptId, hex) {
    try {
      if (!scriptId || !hex) return;
      localStorage.setItem(GENERATED_HASH_STORAGE_PREFIX + scriptId, hex);
    } catch (_e) {}
  }

  /** True when text, voice, or background no longer match the last generated audio. */
  function scriptNeedsAudioRegeneration(script, contentHashHex) {
    var hasAudio = !!(script && script.audioURL && String(script.audioURL).trim());
    if (!hasAudio) return true;
    var stored = getEffectiveStoredContentHash(script);
    if (!stored) return true;
    return stored !== contentHashHex;
  }

  function shouldEnableGenerateFromHash(script, contentHashHex) {
    return scriptNeedsAudioRegeneration(script, contentHashHex);
  }

  /** @deprecated Use scriptNeedsAudioRegeneration — kept for call sites. */

  function getStoredGeneratedHashPremade(premadeId) {
    try {
      return localStorage.getItem(GENERATED_PREMADE_HASH_PREFIX + premadeId) || "";
    } catch (_e) {
      return "";
    }
  }

  function setStoredGeneratedHashPremade(premadeId, hex) {
    try {
      if (!premadeId || !hex) return;
      localStorage.setItem(GENERATED_PREMADE_HASH_PREFIX + premadeId, hex);
    } catch (_e) {}
  }

  function premadeDigestSourceFromPremade(premade) {
    return {
      text: resolvePremadeScriptText(premade),
      voiceID: String(resolvePremadeVoiceSelection(premade) || "").trim(),
      backgroundID: String(resolvePremadeBackgroundSelection(premade) || "").trim(),
    };
  }

  function premadePublishedDigestSource(premade) {
    var publishedVoice = (premade && premade.voiceID && String(premade.voiceID).trim()) || "";
    if (!publishedVoice) publishedVoice = PREMADE_DEFAULT_VOICE_ID || selectedVoiceId || "";
    var publishedBg = (premade && premade.backgroundID && String(premade.backgroundID).trim()) || "";
    if (publishedBg === "bg-none") publishedBg = "";
    if (!publishedBg) publishedBg = selectedBackgroundId || "";
    return {
      text: resolvePremadeScriptText(premade),
      voiceID: publishedVoice,
      backgroundID: publishedBg,
    };
  }

  function seedPremadeContentHashIfNeeded(premade) {
    if (!premade || !premade.id) return Promise.resolve();
    if (!premade.audioURL || !String(premade.audioURL).trim()) return Promise.resolve();
    if (getStoredGeneratedHashPremade(premade.id)) return Promise.resolve();
    return scriptContentSha256Hex(premadePublishedDigestSource(premade)).then(function (digest) {
      setStoredGeneratedHashPremade(premade.id, digest);
    });
  }

  function shouldEnableGeneratePremadeFromHash(premade, contentHashHex) {
    var hasAudio = !!(premade.audioURL && String(premade.audioURL).trim());
    if (!hasAudio) return true;
    var stored = getStoredGeneratedHashPremade(premade.id);
    if (!stored) return true;
    return stored !== contentHashHex;
  }

  function controlsStorageKey(scriptId) {
    return CARD_AUDIO_EXPAND_STORAGE_PREFIX + scriptId;
  }

  function controlsExpandedForScript(scriptId) {
    if (expandedScriptAudioControlsById[scriptId] === true) return true;
    if (expandedScriptAudioControlsById[scriptId] === false) return false;
    try {
      var v = localStorage.getItem(controlsStorageKey(scriptId));
      if (v === "0") return false;
      if (v === "1") return true;
    } catch (_e) {}
    return true;
  }

  function setScriptControlsExpanded(scriptId, expanded) {
    expandedScriptAudioControlsById[scriptId] = expanded;
    try {
      localStorage.setItem(controlsStorageKey(scriptId), expanded ? "1" : "0");
    } catch (_e) {}
  }

  function toggleScriptControlsExpanded(scriptId) {
    setScriptControlsExpanded(scriptId, !controlsExpandedForScript(scriptId));
    renderScripts(currentScripts);
  }

  function allScriptsAudioControlsExpanded(ids) {
    if (!ids.length) return true;
    return ids.every(function (id) {
      return controlsExpandedForScript(id);
    });
  }

  function toggleExpandAllLibraryAudioControls() {
    var ids = currentScripts.map(function (s) {
      return s.id;
    });
    var next = !allScriptsAudioControlsExpanded(ids);
    ids.forEach(function (id) {
      setScriptControlsExpanded(id, next);
    });
    renderScripts(currentScripts);
  }

  function updateLibraryExpandAllToggleUi() {
    var btn = document.getElementById("library-expand-all-toggle");
    if (!btn) return;
    var ids = currentScripts.map(function (s) {
      return s.id;
    });
    if (!ids.length) {
      btn.disabled = true;
      btn.textContent = "▼";
      btn.setAttribute("aria-expanded", "true");
      return;
    }
    btn.disabled = false;
    var allExp = allScriptsAudioControlsExpanded(ids);
    btn.textContent = allExp ? "▲" : "▼";
    btn.setAttribute("aria-expanded", allExp ? "true" : "false");
  }

  function premadeCardAudioControlsStorageKey(premadeId) {
    return PREMADE_CARD_AUDIO_EXPAND_STORAGE_PREFIX + premadeId;
  }

  function controlsExpandedForPremade(premadeId) {
    if (expandedPremadeAudioControlsById[premadeId] === true) return true;
    if (expandedPremadeAudioControlsById[premadeId] === false) return false;
    try {
      var v = localStorage.getItem(premadeCardAudioControlsStorageKey(premadeId));
      if (v === "0") return false;
      if (v === "1") return true;
    } catch (_e) {}
    return false;
  }

  function setPremadeCardAudioControlsExpanded(premadeId, expanded) {
    expandedPremadeAudioControlsById[premadeId] = expanded;
    try {
      localStorage.setItem(premadeCardAudioControlsStorageKey(premadeId), expanded ? "1" : "0");
    } catch (_e) {}
  }

  function togglePremadeCardAudioControls(premadeId) {
    setPremadeCardAudioControlsExpanded(premadeId, !controlsExpandedForPremade(premadeId));
    renderPremade();
  }

  function allPremadeAudioControlsExpanded(ids) {
    if (!ids.length) return false;
    return ids.every(function (id) {
      return controlsExpandedForPremade(id);
    });
  }

  function toggleExpandAllPremadeAudioControls() {
    var ids = premadeIdsForExpandAllToggle();
    if (!ids.length) return;
    var next = !allPremadeAudioControlsExpanded(ids);
    ids.forEach(function (id) {
      setPremadeCardAudioControlsExpanded(id, next);
    });
    renderPremade();
  }

  function updatePremadeExpandAllToggleUi() {
    var btn = document.getElementById("premade-expand-all-audio");
    if (!btn) return;
    if (!activePremadeCategoryId) {
      btn.disabled = true;
      btn.textContent = "▼";
      btn.setAttribute("aria-expanded", "false");
      btn.title = "Open a category to expand or collapse audio controls";
      return;
    }
    var ids = premadeIdsForExpandAllToggle();
    if (!ids.length) {
      btn.disabled = true;
      btn.textContent = "▼";
      btn.setAttribute("aria-expanded", "false");
      btn.title = "";
      return;
    }
    btn.disabled = false;
    btn.title = "";
    var allExp = allPremadeAudioControlsExpanded(ids);
    btn.textContent = allExp ? "▲" : "▼";
    btn.setAttribute("aria-expanded", allExp ? "true" : "false");
  }

  function groupPremadesByLibraryCategory(premades) {
    var byId = {};
    mergedPremadeLibraryCategories().forEach(function (c) {
      byId[c.id] = [];
    });
    var other = [];
    premades.forEach(function (p) {
      var cid = (p.categoryID || "").trim();
      if (byId[cid]) byId[cid].push(p);
      else other.push(p);
    });
    function sortByCreated(a, b) {
      var at = a.createdAt && typeof a.createdAt.toMillis === "function" ? a.createdAt.toMillis() : 0;
      var bt = b.createdAt && typeof b.createdAt.toMillis === "function" ? b.createdAt.toMillis() : 0;
      return bt - at;
    }
    mergedPremadeLibraryCategories().forEach(function (c) {
      byId[c.id].sort(sortByCreated);
    });
    other.sort(sortByCreated);
    return { byId: byId, other: other };
  }

  function premadeLibraryCategoryDisplayName(categoryID) {
    if (categoryID === "__other__") return "Other";
    var cloud = currentCatalogCategories.find(function (x) {
      return x.kind === "premade" && x.id === categoryID;
    });
    if (cloud && cloud.name) return cloud.name;
    var row = PREMADE_LIBRARY_CATEGORY_ORDER.find(function (c) {
      return c.id === categoryID;
    });
    return (row && row.name) || categoryID || "Other";
  }

  function premadeCategoryIconHtml(categoryId) {
    var svg =
      PREMADE_CATEGORY_ICON_SVGS[categoryId] ||
      PREMADE_CATEGORY_ICON_SVGS.__other__ ||
      "";
    return (
      '<div class="premade-category-selector-icon premade-category-selector-icon--' +
      escapeHtml(categoryId) +
      '" aria-hidden="true">' +
      svg +
      "</div>"
    );
  }

  function premadeCategoryMatchesSearch(categoryName, items, query) {
    if (!query) return true;
    if (textMatchesSectionSearch(categoryName, query)) return true;
    return (items || []).some(function (p) {
      return (
        textMatchesSectionSearch(p.title, query) ||
        textMatchesSectionSearch(p.scriptText, query) ||
        textMatchesSectionSearch(p.description, query)
      );
    });
  }

  function premadeItemsForCategoryDetail(items, categoryName, query) {
    if (!query) return items || [];
    if (textMatchesSectionSearch(categoryName, query)) return items || [];
    return (items || []).filter(function (p) {
      return (
        textMatchesSectionSearch(p.title, query) ||
        textMatchesSectionSearch(p.scriptText, query) ||
        textMatchesSectionSearch(p.description, query)
      );
    });
  }

  function premadeCategoryDisplayCount(categoryName, items, query) {
    var list = items || [];
    if (!query) return list.length;
    return premadeItemsForCategoryDetail(list, categoryName, query).length;
  }

  function premadeSearchResultsForList(grouped) {
    var q = normalizeSectionSearchQuery(sectionSearchQuery.library);
    if (!q) return [];
    var results = [];
    mergedPremadeLibraryCategories().forEach(function (c) {
      var items = grouped.byId[c.id] || [];
      premadeItemsForCategoryDetail(items, c.name, q).forEach(function (p) {
        results.push({ premade: p, categoryId: c.id, categoryName: c.name });
      });
    });
    if (grouped.other.length) {
      premadeItemsForCategoryDetail(grouped.other, "Other", q).forEach(function (p) {
        results.push({ premade: p, categoryId: "__other__", categoryName: "Other" });
      });
    }
    results.sort(function (a, b) {
      return String(a.premade.title || "").localeCompare(String(b.premade.title || ""), undefined, {
        sensitivity: "base",
      });
    });
    return results;
  }

  function premadeSearchResultRowHtml(result) {
    return (
      '<button type="button" class="premade-category-selector-card premade-search-result-card" data-premade-search-open="' +
      escapeHtml(result.premade.id) +
      '" data-premade-search-category="' +
      escapeHtml(result.categoryId) +
      '">' +
      '  <span class="premade-search-result-icon" aria-hidden="true">🎧</span>' +
      '  <span class="premade-category-selector-copy">' +
      '    <span class="premade-category-selector-name">' +
      escapeHtml(result.premade.title || "Untitled Premade") +
      "</span>" +
      '    <span class="premade-category-selector-sub">' +
      escapeHtml(result.categoryName) +
      " · App Library</span>" +
      "  </span>" +
      '  <span class="premade-category-selector-chevron" aria-hidden="true">\u203a</span>' +
      "</button>"
    );
  }

  function premadeSearchResultsListHtml(grouped) {
    var results = premadeSearchResultsForList(grouped);
    if (!results.length) {
      return '<p class="app-muted" style="margin:0;">No premade scripts match your search.</p>';
    }
    return (
      '<div class="premade-category-selector-list">' +
      results.map(premadeSearchResultRowHtml).join("") +
      "</div>"
    );
  }

  function premadeCategoryRowsForList(grouped) {
    var q = normalizeSectionSearchQuery(sectionSearchQuery.library);
    var rows = mergedPremadeLibraryCategories().map(function (c) {
      return {
        id: c.id,
        name: c.name,
        items: grouped.byId[c.id] || [],
      };
    });
    if (grouped.other.length) {
      rows.push({ id: "__other__", name: "Other", items: grouped.other });
    }
    if (!q) return rows;
    return rows.filter(function (row) {
      return premadeCategoryMatchesSearch(row.name, row.items, q);
    });
  }

  function premadeCategorySelectorCardHtml(row) {
    var q = normalizeSectionSearchQuery(sectionSearchQuery.library);
    var count = premadeCategoryDisplayCount(row.name, row.items, q);
    var countLabel = count === 1 ? "1 script" : count + " scripts";
    return (
      '<button type="button" class="premade-category-selector-card" data-premade-category-open="' +
      escapeHtml(row.id) +
      '">' +
      premadeCategoryIconHtml(row.id) +
      '  <span class="premade-category-selector-copy">' +
      '    <span class="premade-category-selector-name">' +
      escapeHtml(row.name) +
      "</span>" +
      '    <span class="premade-category-selector-sub">App Library · ' +
      escapeHtml(countLabel) +
      "</span>" +
      "  </span>" +
      '  <span class="premade-category-selector-chevron" aria-hidden="true">\u203a</span>' +
      "</button>"
    );
  }

  function premadeCategoryListHtml(grouped) {
    var rows = premadeCategoryRowsForList(grouped);
    if (!rows.length) {
      return '<p class="app-muted" style="margin:0;">No categories match your search.</p>';
    }
    return (
      '<div class="premade-category-selector-list">' +
      rows.map(premadeCategorySelectorCardHtml).join("") +
      "</div>"
    );
  }

  function premadeCategoryDetailHtml(categoryId, categoryName, items, hashMap) {
    var cardsHtml = items.length
      ? items
          .map(function (p) {
            return premadeCardHtml(p, hashMap[p.id] || "");
          })
          .join("")
      : '<p class="app-muted premade-category-empty">No premade scripts in this category yet.</p>';
    return (
      '<div class="premade-category-detail">' +
      '  <p class="app-muted catalog-legend">Cards with a blue edge are from the extended catalog.</p>' +
      '  <div class="premade-category-detail-cards">' +
      cardsHtml +
      "  </div>" +
      "</div>"
    );
  }

  function syncPremadeCategoryNavUi() {
    var nav = document.getElementById("premade-category-nav");
    var navTitle = document.getElementById("premade-category-nav-title");
    var appToolbar = document.getElementById("premade-app-toolbar");
    var appHeading = appToolbar ? appToolbar.querySelector("h2") : null;
    var inCategory = !!(activePremadeCategoryId && activeLibraryTab === "app-library");
    if (nav) nav.hidden = !inCategory;
    if (navTitle) {
      navTitle.textContent = inCategory ? premadeLibraryCategoryDisplayName(activePremadeCategoryId) : "";
    }
    if (appHeading) appHeading.hidden = inCategory;
  }

  function closePremadeCategoryView() {
    activePremadeCategoryId = null;
    renderPremade();
  }

  function premadeIdsForExpandAllToggle() {
    if (!activePremadeCategoryId) return [];
    var tierFiltered = filterPremadesByCatalogAccess(currentPremade);
    var grouped = groupPremadesByLibraryCategory(tierFiltered);
    var catName = premadeLibraryCategoryDisplayName(activePremadeCategoryId);
    var items =
      activePremadeCategoryId === "__other__"
        ? grouped.other
        : grouped.byId[activePremadeCategoryId] || [];
    var q = normalizeSectionSearchQuery(sectionSearchQuery.library);
    items = premadeItemsForCategoryDetail(items, catName, q);
    return items.map(function (p) {
      return p.id;
    });
  }

  function bindPremadeCategoryNavActions() {
    document.querySelectorAll("[data-premade-category-back]").forEach(function (btn) {
      if (btn.dataset.boundPremadeBack === "1") return;
      btn.dataset.boundPremadeBack = "1";
      btn.addEventListener("click", function () {
        closePremadeCategoryView();
      });
    });
    var list = document.getElementById("premade-list");
    if (!list) return;
    list.querySelectorAll("[data-premade-category-open]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var cid = btn.getAttribute("data-premade-category-open");
        if (!cid) return;
        activePremadeCategoryId = cid;
        renderPremade();
      });
    });
    list.querySelectorAll("[data-premade-search-open]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var premadeId = btn.getAttribute("data-premade-search-open");
        var categoryId = btn.getAttribute("data-premade-search-category");
        if (!premadeId || !categoryId) return;
        scrollPremadeIdIntoView = premadeId;
        sectionSearchQuery.library = "";
        sectionSearchOpen.library = false;
        syncSectionSearchUi("library");
        activePremadeCategoryId = categoryId;
        setPremadeCardAudioControlsExpanded(premadeId, true);
        renderPremade();
      });
    });
    syncPremadeCategoryNavUi();
  }

  function setScriptBusy(scriptId, busy) {
    generatingAudioByScriptId[scriptId] = busy;
    renderScripts(currentScripts);
  }

  function isScriptBusy(scriptId) {
    if (activeBackgroundAudioTask && activeBackgroundAudioTask.scriptId === scriptId) {
      return true;
    }
    return generatingAudioByScriptId[scriptId] === true;
  }

  function isScriptQueuedForBackgroundAudio(scriptId) {
    return backgroundAudioQueue.some(function (t) {
      return t.scriptId === scriptId;
    });
  }

  function backgroundAudioTaskCount() {
    return (activeBackgroundAudioTask ? 1 : 0) + backgroundAudioQueue.length;
  }

  function scriptHasPlayableAudio(script) {
    var url = script && script.audioURL ? String(script.audioURL).trim() : "";
    return !!url;
  }

  function showSplitEditGenerateOnCard(script, controlsReadOnly) {
    if (controlsReadOnly) return false;
    if (isWebFreeTier() && !canWebGenerateAiTaste()) return false;
    var text = (script.text || "").trim();
    if (!text) return false;
    if (!effectiveVoiceIdForScript(script)) return false;
    return !scriptHasPlayableAudio(script);
  }

  function updateBackgroundAudioBadge() {
    var wrap = document.getElementById("app-generation-badge-wrap");
    if (!wrap) return;
    var spinner = wrap.querySelector(".app-generation-badge-spinner");
    var writing = scriptWorkInFlight && scriptWorkBackgrounded;
    var active = !!activeBackgroundAudioTask;
    if (!active && !writing && !pendingReadyWork) {
      wrap.hidden = true;
      if (spinner) spinner.hidden = false;
      if (backgroundAudioBadgeTimerId) {
        clearInterval(backgroundAudioBadgeTimerId);
        backgroundAudioBadgeTimerId = null;
      }
      return;
    }
    wrap.hidden = false;
    if (!active && !writing && pendingReadyWork) {
      if (spinner) spinner.hidden = true;
      var readyLabel = document.getElementById("app-generation-badge-label");
      var readyElapsed = document.getElementById("app-generation-badge-elapsed");
      var readyQueue = document.getElementById("app-generation-badge-queue");
      if (readyLabel) {
        readyLabel.textContent = pendingReadyWork.kind === "audio" ? "Audio ready" : "Script ready";
      }
      if (readyElapsed) readyElapsed.hidden = true;
      if (readyQueue) readyQueue.hidden = true;
      if (backgroundAudioBadgeTimerId) {
        clearInterval(backgroundAudioBadgeTimerId);
        backgroundAudioBadgeTimerId = null;
      }
      return;
    }
    if (spinner) spinner.hidden = false;
    var elapsedNode = document.getElementById("app-generation-badge-elapsed");
    if (elapsedNode) elapsedNode.hidden = false;
    if (writing && !active) {
      var writeLabel = document.getElementById("app-generation-badge-label");
      var writeQueue = document.getElementById("app-generation-badge-queue");
      if (writeLabel) writeLabel.textContent = "Writing";
      if (writeQueue) writeQueue.hidden = true;
      if (elapsedNode && scriptWorkOverlayStartedAt) {
        var writeSecs = Math.max(0, Math.floor((Date.now() - scriptWorkOverlayStartedAt) / 1000));
        elapsedNode.textContent = formatGenerationElapsed(writeSecs);
      }
      if (!backgroundAudioBadgeTimerId) {
        backgroundAudioBadgeTimerId = setInterval(function () {
          updateBackgroundAudioBadge();
        }, 1000);
      }
      return;
    }
    var labelEl = document.getElementById("app-generation-badge-label");
    var elapsedEl = document.getElementById("app-generation-badge-elapsed");
    var queueEl = document.getElementById("app-generation-badge-queue");
    var count = backgroundAudioTaskCount();
    if (labelEl) {
      labelEl.textContent =
        activeBackgroundAudioTask.kind === "transcribe" ? "Transcribing" : "Generating";
    }
    if (queueEl) {
      if (count > 1) {
        queueEl.hidden = false;
        queueEl.textContent = String(count);
      } else {
        queueEl.hidden = true;
        queueEl.textContent = "";
      }
    }
    if (elapsedEl && activeBackgroundAudioTask.startedAt) {
      var secs = Math.max(0, Math.floor((Date.now() - activeBackgroundAudioTask.startedAt) / 1000));
      elapsedEl.textContent = formatGenerationElapsed(secs);
    }
    if (!backgroundAudioBadgeTimerId) {
      backgroundAudioBadgeTimerId = setInterval(function () {
        updateBackgroundAudioBadge();
      }, 1000);
    }
  }

  function enqueueBackgroundAudioGeneration(script, options) {
    options = options || {};
    var scriptId = script.id;
    if (
      (activeBackgroundAudioTask && activeBackgroundAudioTask.scriptId === scriptId) ||
      isScriptQueuedForBackgroundAudio(scriptId)
    ) {
      showAppBanner(
        "Already in Queue",
        '"' + (script.title || "Script") + '" is already generating or waiting.',
        "info",
        { duration: 4500 }
      );
      return;
    }
    var task = { scriptId: scriptId, script: script, kind: "generate", startedAt: 0 };
    if (!activeBackgroundAudioTask) {
      runBackgroundAudioTask(task, !!options.showStartingBanner);
      return;
    }
    if (backgroundAudioTaskCount() >= MAX_BACKGROUND_AUDIO_TASKS) {
      showAppBanner(
        "Queue Full",
        "You can have up to 3 audio jobs at a time. Wait for one to finish.",
        "info",
        { duration: 4500 }
      );
      return;
    }
    backgroundAudioQueue.push(task);
    showAppBanner(
      "Added to Queue",
      '"' +
        (script.title || "Script") +
        '" will run after the current job (' +
        backgroundAudioQueue.length +
        " waiting).",
      "info",
      { duration: 4500 }
    );
    updateBackgroundAudioBadge();
  }

  function runBackgroundAudioTask(task, showStartingBanner) {
    activeBackgroundAudioTask = {
      scriptId: task.scriptId,
      script: task.script,
      kind: task.kind || "generate",
      startedAt: Date.now(),
    };
    setScriptBusy(task.scriptId, true);
    updateBackgroundAudioBadge();
    if (showStartingBanner) {
      showAppBanner(
        "Generating audio",
        "Longer scripts can take up to 5 minutes. You can keep using the app.",
        "info",
        { duration: 5500 }
      );
    } else {
      showAppBanner(
        "Generating Next",
        'Starting "' + (task.script.title || "Script") + '"…',
        "info",
        { duration: 3500 }
      );
    }
    executeBackgroundAudioGeneration(task.script)
      .then(function () {
        completeBackgroundAudioTask(true, task.script);
      })
      .catch(function (e) {
        completeBackgroundAudioTask(false, task.script, e);
      });
  }

  function completeBackgroundAudioTask(success, script, error) {
    setScriptBusy(script.id, false);
    activeBackgroundAudioTask = null;
    if (success) {
      pendingReadyWork = { kind: "audio", scriptId: script.id };
      showAppBanner("Audio Generated", "Your audio was generated and saved.", "success", { duration: 4500 });
      var ready = (currentScripts || []).find(function (s) { return s.id === script.id; }) || script;
      autoPlayFirstPersonalIfReady(ready);
      if (newUserStarter.generating) {
        newUserStarter.generating = false;
        newUserStarter.active = false;
        try { localStorage.setItem("focusshiftNewUserStarterDone", "1"); } catch (_e) {}
        refreshWelcomeLine();
        renderNewUserStarter("");
      }
    } else if (error) {
      var msg = (error && error.message) || "Audio generation failed.";
      reportClientError(msg, "audio_generation", { script_id: script.id });
      if (!handleQuotaLimitError(msg)) {
        showAppBanner("Generation Failed", msg, "error", { duration: 7000 });
      }
    }
    if (backgroundAudioQueue.length) {
      var next = backgroundAudioQueue.shift();
      runBackgroundAudioTask(next, false);
    } else {
      updateBackgroundAudioBadge();
    }
    renderScripts(currentScripts);
  }

  function executeBackgroundAudioGeneration(script) {
    if (!currentUser) return Promise.reject(new Error("Not signed in."));
    var text = (script.text || "").trim();
    if (!text) return Promise.reject(new Error("Script text is empty."));
    var genGuard = validateScriptForAudioGeneration(script);
    if (genGuard) return Promise.reject(new Error(genGuard));
    setMessage("", "");
    return currentUser
      .getIdToken(true)
      .then(function (token) {
        var localVoiceId = effectiveVoiceIdForScript(script);
        var payload = {
          scriptId: script.id,
          text: text,
          scriptTitle: script.title || "Untitled Script",
          voiceID: localVoiceId,
          backgroundID: effectiveBackgroundIdForScript(script),
          createdAt:
            script.createdAt && typeof script.createdAt.toDate === "function"
              ? script.createdAt.toDate().getTime() / 1000
              : Date.now() / 1000,
        };
        var vs = voiceSettingsForAudioJob(localVoiceId);
        if (vs) payload.voice_settings = vs;
        return backendRequest("/audio-jobs", token, payload).then(function (json) {
          if (!json || json.ok !== true || !json.jobId) {
            throw new Error("Audio job did not return a job id.");
          }
          return { token: token, jobId: json.jobId };
        });
      })
      .then(function (ctx) {
        return waitForAudioJob(script, ctx.jobId, effectiveBackgroundIdForScript(script), ctx.token);
      })
      .then(function (result) {
        var vId = effectiveVoiceIdForScript(script);
        var bId = effectiveBackgroundIdForScript(script);
        var digestSource = {
          text: (script && script.text) || "",
          voiceID: vId,
          backgroundID: bId,
        };
        return scriptContentSha256Hex(digestSource).then(function (digest) {
          return scriptCollection(currentUser.uid)
            .doc(script.id)
            .set(
              {
                audioURL: result.audioURL,
                audioCreatedAt: firebase.firestore.FieldValue.serverTimestamp(),
                updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
                voiceID: vId,
                backgroundID: bId,
                audioVoiceID: vId,
                audioBackgroundID: bId,
                audioContentHash: digest,
              },
              { merge: true }
            )
            .then(function () {
              setStoredGeneratedHash(script.id, digest);
              delete frozenAudioSettingsByScriptId[script.id];
            });
        });
      });
  }

  function normalizedWorkshopText(value) {
    return value == null ? "" : String(value);
  }

  function workshopHasAudioAffectingChanges() {
    if (!scriptWorkshopSnapshot || !scriptWorkshopDraft) return true;
    return (
      normalizedWorkshopText(scriptWorkshopDraft.text) !==
        normalizedWorkshopText(scriptWorkshopSnapshot.text) ||
      normalizedWorkshopText(scriptWorkshopDraft.voiceID).trim() !==
        normalizedWorkshopText(scriptWorkshopSnapshot.voiceID).trim() ||
      normalizedWorkshopText(scriptWorkshopDraft.backgroundID).trim() !==
        normalizedWorkshopText(scriptWorkshopSnapshot.backgroundID).trim()
    );
  }

  function workshopHasTitleChange() {
    if (!scriptWorkshopSnapshot || !scriptWorkshopDraft) return false;
    return (
      (scriptWorkshopDraft.title || "").trim() !== (scriptWorkshopSnapshot.title || "").trim()
    );
  }

  function getScriptWorkshopContextScript() {
    if (!scriptWorkshopDraft) return null;
    if (scriptWorkshopIsPremadeEditor) {
      return {
        id: scriptWorkshopPremadeId || "premade-draft",
        title: scriptWorkshopDraft.title || "",
        text: scriptWorkshopDraft.text || "",
        voiceID: scriptWorkshopDraft.voiceID || "",
        backgroundID: scriptWorkshopDraft.backgroundID || "",
        audioURL: scriptWorkshopDraft.audioURL || "",
        categoryID: scriptWorkshopDraft.categoryID || "",
      };
    }
    if (!scriptWorkshopOpenId) return null;
    return (
      currentScripts.find(function (s) {
        return s.id === scriptWorkshopOpenId;
      }) || null
    );
  }

  function resolvePremadeScriptText(premade) {
    if (
      typeof PremadeScriptTextsWeb !== "undefined" &&
      PremadeScriptTextsWeb &&
      typeof PremadeScriptTextsWeb.resolve === "function"
    ) {
      return PremadeScriptTextsWeb.resolve(premade);
    }
    return (premade && premade.scriptText) || "";
  }

  function premadeMyLibraryDraftFromPremade(premade) {
    return {
      title: premade.title || "",
      text: resolvePremadeScriptText(premade),
      voiceID: premadePublishedVoiceId(premade),
      backgroundID: premadePublishedBackgroundId(premade),
      audioURL: (premade.audioURL && String(premade.audioURL).trim()) || "",
      categoryID: premade.categoryID || "",
    };
  }

  function showScriptWorkshopBackdrop() {
    var backdrop = document.getElementById("script-workshop-backdrop");
    var body = document.getElementById("script-workshop-body");
    var footer = document.getElementById("script-workshop-footer");
    if (!backdrop || !body || !footer) return false;
    backdrop.hidden = false;
    backdrop.setAttribute("aria-hidden", "false");
    lockAppBodyScroll();
    return true;
  }

  function openPremadeWorkshop(premade) {
    if (!premade) return;
    if (!requireWebPaidTier(WEB_PAID_FEATURE_COPY.editScript)) return;
    scriptWorkshopOpenId = null;
    scriptWorkshopIsNewDraft = false;
    scriptWorkshopIsPremadeEditor = true;
    scriptWorkshopPremadeId = premade.id;
    listenMatchDidSeed = false;
    scriptWorkshopDraft = premadeMyLibraryDraftFromPremade(premade);
    scriptWorkshopSnapshot = JSON.parse(JSON.stringify(scriptWorkshopDraft));
    if (!showScriptWorkshopBackdrop()) {
      setMessage("Could not open editor.", "error");
      return;
    }
    renderScriptWorkshop();
    if (!document.getElementById("script-workshop-primary")) {
      closeScriptWorkshop();
      setMessage("Could not open editor.", "error");
    }
  }

  function getWorkshopPrimaryAction(script) {
    var hasText = scriptWorkshopDraft && (scriptWorkshopDraft.text || "").trim();
    if (scriptWorkshopIsPremadeEditor) {
      if (workshopHasAudioAffectingChanges()) {
        return hasText ? "saveAndGenerate" : "none";
      }
      return hasText ? "saveOnly" : "none";
    }
    if (scriptWorkshopIsNewDraft) {
      return hasText ? "saveAndGenerate" : "none";
    }
    if (!scriptHasPlayableAudio(script)) {
      return hasText ? "saveAndGenerate" : "none";
    }
    if (workshopHasAudioAffectingChanges()) {
      return hasText ? "saveAndGenerate" : "none";
    }
    if (workshopHasTitleChange()) {
      return "saveOnly";
    }
    return "saveAs";
  }

  function workshopPrimaryButtonTitle(script, action) {
    if (scriptWorkshopIsPremadeEditor) {
      if (action === "saveOnly") return "Save to My Library";
      if (action === "saveAndGenerate") return "Save and Generate";
      return "Save to My Library";
    }
    if (action === "saveOnly") return "Save";
    if (action === "saveAs") return "Save as…";
    if (action === "saveAndGenerate") {
      return scriptHasPlayableAudio(script) ? "Save and Regenerate" : "Save and Generate";
    }
    return "Save";
  }

  function closeScriptWorkshop() {
    closeScriptWorkshopSaveMenu();
    closeScriptWorkshopSaveAsModal();
    scriptWorkshopOpenId = null;
    scriptWorkshopDraft = null;
    scriptWorkshopSnapshot = null;
    scriptWorkshopIsNewDraft = false;
    scriptWorkshopIsPremadeEditor = false;
    scriptWorkshopPremadeId = null;
    listenMatchDidSeed = false;
    listenMatchSheetOpen = false;
    stopListenMixPreview();
    var mixSheet = document.getElementById("listen-match-sheet");
    if (mixSheet) {
      mixSheet.hidden = true;
      mixSheet.setAttribute("aria-hidden", "true");
    }
    var backdrop = document.getElementById("script-workshop-backdrop");
    if (backdrop) {
      backdrop.hidden = true;
      backdrop.setAttribute("aria-hidden", "true");
    }
    unlockAppBodyScroll();
  }

  var scriptWorkshopSaveMenuCloseHandler = null;

  function closeScriptWorkshopSaveMenu() {
    var menu = document.getElementById("script-workshop-save-menu");
    if (menu) menu.hidden = true;
    if (scriptWorkshopSaveMenuCloseHandler) {
      document.removeEventListener("click", scriptWorkshopSaveMenuCloseHandler);
      scriptWorkshopSaveMenuCloseHandler = null;
    }
  }

  function getScriptWorkshopMenuItems(script) {
    if (scriptWorkshopIsPremadeEditor) return [];
    if (scriptWorkshopIsNewDraft) {
      return [{ action: "saveAsIs", label: "Save as is" }];
    }
    var items = [{ action: "saveAs", label: "Save as…" }];
    if (
      scriptHasPlayableAudio(script) &&
      workshopHasTitleChange() &&
      !workshopHasAudioAffectingChanges()
    ) {
      items.push({ action: "saveOnly", label: "Save only" });
    }
    return items;
  }

  function scriptWorkshopChevronHtml(script, primaryAction) {
    if (scriptWorkshopIsPremadeEditor) return "";
    if (primaryAction === "saveAs") return "";
    var items = getScriptWorkshopMenuItems(script);
    if (!items.length) return "";
    if (items.length === 1 && items[0].action === "saveAs") {
      return (
        '<button type="button" class="script-workshop-chevron" id="script-workshop-chevron" title="Save as…">▾</button>'
      );
    }
    var chevronTitle = scriptWorkshopIsNewDraft ? "Save as is" : "More save options";
    var menuItems = items
      .map(function (it) {
        return (
          '<button type="button" class="library-dropdown-item script-workshop-menu-item" data-workshop-menu-action="' +
          escapeHtml(it.action) +
          '">' +
          escapeHtml(it.label) +
          "</button>"
        );
      })
      .join("");
    return (
      '<div class="script-workshop-chevron-wrap">' +
      '<button type="button" class="script-workshop-chevron" id="script-workshop-chevron" title="' +
      escapeHtml(chevronTitle) +
      '">▾</button>' +
      '<div id="script-workshop-save-menu" class="script-workshop-save-menu library-create-dropdown" hidden>' +
      menuItems +
      "</div>" +
      "</div>"
    );
  }

  function runScriptWorkshopMenuAction(script, action) {
    closeScriptWorkshopSaveMenu();
    if (action === "saveAsIs" || action === "saveOnly") {
      persistScriptWorkshop(script, { closeAfter: true, generateAfter: false });
      return;
    }
    if (action === "saveAs") {
      openScriptWorkshopSaveAsModal(script);
    }
  }

  function toggleScriptWorkshopSaveMenu() {
    var menu = document.getElementById("script-workshop-save-menu");
    if (!menu) return;
    var willOpen = menu.hidden;
    closeScriptWorkshopSaveMenu();
    if (!willOpen) return;
    menu.hidden = false;
    scriptWorkshopSaveMenuCloseHandler = function () {
      closeScriptWorkshopSaveMenu();
    };
    setTimeout(function () {
      document.addEventListener("click", scriptWorkshopSaveMenuCloseHandler);
    }, 0);
  }

  function bindScriptWorkshopSaveMenu(script, primaryAction) {
    closeScriptWorkshopSaveMenu();
    var chev = document.getElementById("script-workshop-chevron");
    if (!chev) return;
    var items = getScriptWorkshopMenuItems(script);
    if (items.length === 1 && items[0].action === "saveAs") {
      chev.onclick = function (ev) {
        ev.stopPropagation();
        openScriptWorkshopSaveAsModal(script);
      };
      return;
    }
    chev.onclick = function (ev) {
      ev.stopPropagation();
      toggleScriptWorkshopSaveMenu();
    };
    document.querySelectorAll("[data-workshop-menu-action]").forEach(function (btn) {
      btn.onclick = function (ev) {
        ev.stopPropagation();
        runScriptWorkshopMenuAction(script, btn.getAttribute("data-workshop-menu-action"));
      };
    });
  }

  var scriptWorkshopSaveAsContext = null;

  function closeScriptWorkshopSaveAsModal() {
    var backdrop = document.getElementById("script-save-as-backdrop");
    if (backdrop) {
      backdrop.hidden = true;
      backdrop.setAttribute("aria-hidden", "true");
    }
    scriptWorkshopSaveAsContext = null;
  }

  function openScriptWorkshopSaveAsModal(script) {
    if (!script || !scriptWorkshopDraft) return;
    scriptWorkshopSaveAsContext = script;
    var backdrop = document.getElementById("script-save-as-backdrop");
    var input = document.getElementById("script-save-as-title-input");
    if (!backdrop || !input) return;
    var suggested = uniqueScriptTitle((scriptWorkshopDraft.title || script.title || "Script").trim());
    input.value = suggested;
    backdrop.hidden = false;
    backdrop.setAttribute("aria-hidden", "false");
    requestAnimationFrame(function () {
      try {
        input.focus();
        input.select();
      } catch (_e) {}
    });
  }

  function renderScriptWorkshop() {
    var body = document.getElementById("script-workshop-body");
    var footer = document.getElementById("script-workshop-footer");
    if (!body || !footer || !scriptWorkshopDraft) return;
    var script = getScriptWorkshopContextScript();
    if (!script) return;
    var showFmtPref = readShowAudioTagsFormattingPreference();
    var rawText = normalizeScriptParagraphs(scriptWorkshopDraft.text || "");
    if (rawText !== (scriptWorkshopDraft.text || "")) {
      scriptWorkshopDraft.text = rawText;
      if (
        scriptWorkshopSnapshot &&
        normalizeScriptParagraphs(scriptWorkshopSnapshot.text || "") === rawText
      ) {
        scriptWorkshopSnapshot.text = rawText;
      }
    }
    var hasAudioTagsInScript = containsAudioTagsForScript(rawText);
    var canEditTextBody = true;
    var bodyFieldHtml;
    if (hasAudioTagsInScript && !showFmtPref) {
      bodyFieldHtml =
        '<p class="app-muted script-workshop-edit-hint">Turn on Show formatting to edit.</p>' +
        '<div class="script-workshop-script-read" id="script-workshop-read">' +
        escapeHtml(stripAudioTagsForDisplay(rawText)) +
        "</div>";
    } else {
      bodyFieldHtml =
        '<textarea id="script-workshop-text" class="script-workshop-textarea" rows="16" maxlength="50000">' +
        escapeHtml(rawText) +
        "</textarea>";
    }
    var formatToggleHtml = "";
    if (hasAudioTagsInScript) {
      formatToggleHtml =
        '<label class="script-inline-show-format">' +
        '<input type="checkbox" id="script-workshop-format-toggle"' +
        (showFmtPref ? " checked" : "") +
        '> Show formatting <span class="app-muted">(TTS tags)</span></label>';
    }
    var primaryAction = getWorkshopPrimaryAction(script);
    var primaryTitle = workshopPrimaryButtonTitle(script, primaryAction);
    var primaryDisabled = primaryAction === "none";
    var chevronHtml = scriptWorkshopChevronHtml(script, primaryAction);
    var cloneNudgeHtml = "";
    try {
      var cloneNudgeKey =
        "fs_voiceCloneNudgeDismissed_" + ((currentUser && currentUser.uid) || "anon");
      var cloneNudgeDismissed = localStorage.getItem(cloneNudgeKey) === "1";
      var hasClones = Array.isArray(currentClonedVoices) && currentClonedVoices.length > 0;
      if (
        isWebPaidTierForAI() &&
        !cloneNudgeDismissed &&
        !hasClones &&
        !scriptWorkshopIsNewDraft &&
        scriptHasPlayableAudio(script)
      ) {
        cloneNudgeHtml =
          '<div class="app-empty-hint" id="script-workshop-clone-nudge" style="margin:0 0 0.75rem;padding:0.75rem 0.85rem;">' +
          "  <strong>Hear this in your voice</strong>" +
          '  <p style="margin:0.3rem 0 0.55rem;">Clone your voice once (~60 seconds). Your brain trusts your own voice most.</p>' +
          '  <div style="display:flex;flex-wrap:wrap;gap:0.5rem;align-items:center;">' +
          '    <button type="button" class="app-btn app-btn-primary" id="script-workshop-clone-cta" style="font-size:0.88rem;">Clone my voice</button>' +
          '    <button type="button" class="app-btn" id="script-workshop-clone-dismiss" style="font-size:0.88rem;">Not now</button>' +
          "  </div>" +
          "</div>";
      }
    } catch (_cloneNudgeErr) {}

    body.innerHTML =
      '<label class="script-inline-field-label" for="script-workshop-title">Title</label>' +
      '<input type="text" id="script-workshop-title" class="script-workshop-title-input" maxlength="120" value="' +
      escapeHtml(scriptWorkshopDraft.title || "") +
      '">' +
      '<div class="script-workshop-media-row">' +
      '<button type="button" class="app-btn app-btn-secondary" id="script-workshop-voice">Voice: ' +
      escapeHtml(workshopVoiceLabelFromDraft(scriptWorkshopDraft)) +
      "</button>" +
      '<button type="button" class="app-btn app-btn-secondary" id="script-workshop-background">Background: ' +
      escapeHtml(workshopBackgroundLabelFromDraft(scriptWorkshopDraft)) +
      "</button>" +
      "</div>" +
      '<button type="button" class="listen-match-open" id="script-workshop-hear-mixes">' +
      "<span>Hear suggested mixes</span>" +
      '<span class="listen-match-open-chevron" aria-hidden="true">›</span>' +
      "</button>" +
      cloneNudgeHtml +
      '<div class="script-workshop-toolbar">' +
      formatToggleHtml +
      '<button type="button" class="app-btn app-btn-secondary" id="script-workshop-ai-edit">✨ Edit with AI</button>' +
      "</div>" +
      '<label class="script-inline-field-label">Script</label>' +
      bodyFieldHtml;
    footer.innerHTML =
      '<div class="script-workshop-save-row">' +
      '<button type="button" class="app-btn app-btn-primary script-workshop-primary' +
      (primaryAction === "saveAndGenerate" ? " script-workshop-primary-generate" : "") +
      '"' +
      (primaryDisabled ? " disabled" : "") +
      ' id="script-workshop-primary">' +
      escapeHtml(primaryTitle) +
      "</button>" +
      chevronHtml +
      "</div>";
    var titleInput = document.getElementById("script-workshop-title");
    var textInput = document.getElementById("script-workshop-text");
    if (titleInput) {
      titleInput.oninput = function () {
        scriptWorkshopDraft.title = titleInput.value;
        renderScriptWorkshopFooterOnly(script);
      };
    }
    if (textInput) {
      textInput.oninput = function () {
        scriptWorkshopDraft.text = textInput.value;
        renderScriptWorkshopFooterOnly(script);
      };
    }
    var fmtToggle = document.getElementById("script-workshop-format-toggle");
    if (fmtToggle) {
      fmtToggle.onchange = function () {
        try {
          localStorage.setItem(WEB_SHOW_AUDIO_TAGS_STORAGE_KEY, fmtToggle.checked ? "1" : "0");
        } catch (_e) {}
        renderScriptWorkshop();
      };
    }
    syncListenMatchSheet(script);
    bindListenMatchSetup(script);
    document.getElementById("script-workshop-voice").onclick = function () {
      stopListenMixPreview();
      openMediaPicker({ kind: "workshop", field: "voice" });
    };
    document.getElementById("script-workshop-background").onclick = function () {
      stopListenMixPreview();
      openMediaPicker({ kind: "workshop", field: "background" });
    };
    var cloneCta = document.getElementById("script-workshop-clone-cta");
    if (cloneCta) {
      cloneCta.onclick = function () {
        if (!requireWebPaidTier(WEB_PAID_FEATURE_COPY.voiceClone)) return;
        if (!requireCanCreateVoiceClone()) return;
        setAdminTab("voices");
        openCloneVoiceGuide();
      };
    }
    var cloneDismiss = document.getElementById("script-workshop-clone-dismiss");
    if (cloneDismiss) {
      cloneDismiss.onclick = function () {
        try {
          localStorage.setItem(
            "fs_voiceCloneNudgeDismissed_" + ((currentUser && currentUser.uid) || "anon"),
            "1"
          );
        } catch (_e) {}
        var nudge = document.getElementById("script-workshop-clone-nudge");
        if (nudge) nudge.remove();
      };
    }
    var aiBtn = document.getElementById("script-workshop-ai-edit");
    if (aiBtn) {
      aiBtn.disabled = !canEditTextBody;
      aiBtn.onclick = function () {
        openAITextEditModal(
          scriptWorkshopIsPremadeEditor ? scriptWorkshopPremadeId : scriptWorkshopOpenId
        );
      };
    }
    document.getElementById("script-workshop-primary").onclick = function () {
      runScriptWorkshopPrimaryAction(script);
    };
    bindScriptWorkshopSaveMenu(script, primaryAction);
  }

  function renderScriptWorkshopFooterOnly(script) {
    var footer = document.getElementById("script-workshop-footer");
    if (!footer || !scriptWorkshopDraft) return;
    var primaryAction = getWorkshopPrimaryAction(script);
    var primaryTitle = workshopPrimaryButtonTitle(script, primaryAction);
    var primaryDisabled = primaryAction === "none";
    var chevronHtml = scriptWorkshopChevronHtml(script, primaryAction);
    footer.innerHTML =
      '<div class="script-workshop-save-row">' +
      '<button type="button" class="app-btn app-btn-primary script-workshop-primary' +
      (primaryAction === "saveAndGenerate" ? " script-workshop-primary-generate" : "") +
      '"' +
      (primaryDisabled ? " disabled" : "") +
      ' id="script-workshop-primary">' +
      escapeHtml(primaryTitle) +
      "</button>" +
      chevronHtml +
      "</div>";
    document.getElementById("script-workshop-primary").onclick = function () {
      runScriptWorkshopPrimaryAction(script);
    };
    bindScriptWorkshopSaveMenu(script, primaryAction);
  }

  function openScriptWorkshop(scriptId, isNewDraft) {
    var script = currentScripts.find(function (s) {
      return s.id === scriptId;
    });
    if (!script || scriptIsSharedListenOnly(script)) return;
    if (isWebFreeReadOnlyLibraryScript(script)) {
      promptWebPaidUpgrade(WEB_PAID_FEATURE_COPY.editScript);
      return;
    }
    scriptWorkshopOpenId = scriptId;
    scriptWorkshopIsNewDraft = !!isNewDraft;
    scriptWorkshopIsPremadeEditor = false;
    scriptWorkshopPremadeId = null;
    listenMatchDidSeed = false;
    scriptWorkshopDraft = {
      title: script.title || "",
      text: normalizeScriptParagraphs(script.text || ""),
      voiceID: script.voiceID || "",
      backgroundID: script.backgroundID || "",
    };
    scriptWorkshopSnapshot = JSON.parse(JSON.stringify(scriptWorkshopDraft));
    if (!showScriptWorkshopBackdrop()) {
      setMessage("Could not open editor.", "error");
      return;
    }
    renderScriptWorkshop();
    if (!document.getElementById("script-workshop-primary")) {
      closeScriptWorkshop();
      setMessage("Could not open editor.", "error");
    }
  }

  function runScriptWorkshopPrimaryAction(script) {
    var action = getWorkshopPrimaryAction(script);
    if (action === "none") return;
    if (scriptWorkshopIsPremadeEditor) {
      persistPremadeWorkshop({
        closeAfter: true,
        generateAfter: action === "saveAndGenerate",
      });
      return;
    }
    if (action === "saveAs") {
      openScriptWorkshopSaveAsModal(script);
      return;
    }
    persistScriptWorkshop(script, {
      closeAfter: true,
      generateAfter: action === "saveAndGenerate",
    });
  }

  function persistPremadeWorkshop(options) {
    options = options || {};
    if (!currentUser || !scriptWorkshopDraft) return;
    var title = (scriptWorkshopDraft.title || "").trim();
    if (!title) {
      setMessage("Enter a title.", "error");
      return;
    }
    var voiceID = (scriptWorkshopDraft.voiceID || "").trim();
    var backgroundID = (scriptWorkshopDraft.backgroundID || "").trim();
    var text = scriptWorkshopDraft.text || "";
    var audioURL = options.generateAfter ? "" : (scriptWorkshopDraft.audioURL || "").trim();
    var docRef = scriptCollection(currentUser.uid).doc();
    setMessage("Saving…", "");
    scriptCollection(currentUser.uid)
      .doc(docRef.id)
      .set({
        title: title,
        text: text,
        createdAt: firebase.firestore.Timestamp.now(),
        updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
        audioURL: audioURL,
        voiceID: voiceID,
        backgroundID: backgroundID,
        audioCreatedAt: audioURL ? firebase.firestore.FieldValue.serverTimestamp() : null,
        categoryID: scriptWorkshopDraft.categoryID || "",
      })
      .then(function () {
        function finishSave() {
          if (options.closeAfter) closeScriptWorkshop();
          activeLibraryTab = "my-library";
          renderLibrarySubtab();
          if (options.generateAfter) {
            var saved = {
              id: docRef.id,
              title: title,
              text: text,
              voiceID: voiceID,
              backgroundID: backgroundID,
              audioURL: "",
              categoryID: scriptWorkshopDraft.categoryID || "",
            };
            enqueueBackgroundAudioGeneration(saved, { showStartingBanner: true });
            showAppBanner(
              "Saved to My Library",
              '"' + title + '" is saved. Generating audio in the background.',
              "success",
              { duration: 4500 }
            );
          } else {
            showAppBanner(
              "Saved to My Library",
              '"' + title + '" is now in My Library.',
              "success",
              { duration: 4500 }
            );
            renderScripts(currentScripts);
          }
        }
        if (audioURL && text) {
          return scriptContentSha256Hex({
            text: text,
            voiceID: voiceID,
            backgroundID: backgroundID,
          })
            .then(function (digest) {
              setStoredGeneratedHash(docRef.id, digest);
              return scriptCollection(currentUser.uid)
                .doc(docRef.id)
                .set({ audioContentHash: digest }, { merge: true });
            })
            .then(finishSave);
        }
        finishSave();
      })
      .catch(function (e) {
        setMessage(e.message || "Could not save to My Library.", "error");
      });
  }

  function confirmScriptWorkshopSaveAs() {
    var script = scriptWorkshopSaveAsContext;
    if (!script || !scriptWorkshopDraft || !currentUser) return;
    var input = document.getElementById("script-save-as-title-input");
    var newTitle = input ? String(input.value || "").trim() : "";
    if (!newTitle) {
      newTitle = uniqueScriptTitle((scriptWorkshopDraft.title || script.title || "Script").trim());
    }
    if (!newTitle) {
      setMessage("Enter a title for the new script.", "error");
      return;
    }
    var docRef = scriptCollection(currentUser.uid).doc();
    var payload = buildWorkshopFirestorePayload(scriptWorkshopDraft);
    payload.title = newTitle;
    payload.createdAt = firebase.firestore.Timestamp.now();
    closeScriptWorkshopSaveAsModal();
    setMessage("Saving…", "");
    scriptCollection(currentUser.uid)
      .doc(docRef.id)
      .set(payload)
      .then(function () {
        closeScriptWorkshop();
        setMessage('Saved as "' + newTitle + '".', "success");
      })
      .catch(function (e) {
        setMessage(e.message || "Could not save script.", "error");
      });
  }

  function buildWorkshopFirestorePayload(draft) {
    return {
      title: (draft.title || "").trim() || "Untitled Script",
      text: draft.text || "",
      voiceID: (draft.voiceID || "").trim(),
      backgroundID: (draft.backgroundID || "").trim(),
      updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
    };
  }

  function persistScriptWorkshop(script, options) {
    options = options || {};
    if (!currentUser || !scriptWorkshopDraft) return;
    var title = (scriptWorkshopDraft.title || "").trim();
    if (!title) {
      setMessage("Enter a title.", "error");
      return;
    }
    var payload = buildWorkshopFirestorePayload(scriptWorkshopDraft);
    setMessage("Saving…", "");
    scriptCollection(currentUser.uid)
      .doc(script.id)
      .set(payload, { merge: true })
      .then(function () {
        var ix = currentScripts.findIndex(function (s) {
          return s.id === script.id;
        });
        if (ix >= 0) {
          currentScripts[ix].title = payload.title;
          currentScripts[ix].text = payload.text;
          currentScripts[ix].voiceID = payload.voiceID;
          currentScripts[ix].backgroundID = payload.backgroundID;
        }
        var updated = currentScripts[ix] || script;
        if (options.closeAfter) closeScriptWorkshop();
        if (options.generateAfter) {
          generateAudioForScript(updated, { skipHashCheck: true });
        } else {
          setMessage("Script saved.", "success");
          renderScripts(currentScripts);
        }
      })
      .catch(function (e) {
        setMessage(e.message || "Could not save script.", "error");
      });
  }

  function premadeBusyKey(premadeId) {
    return "__premade_busy__" + premadeId;
  }

  function setPremadeBusy(premadeId, busy) {
    if (busy) generatingAudioByScriptId[premadeBusyKey(premadeId)] = true;
    else delete generatingAudioByScriptId[premadeBusyKey(premadeId)];
    renderPremade();
  }

  function isPremadeBusy(premadeId) {
    return generatingAudioByScriptId[premadeBusyKey(premadeId)] === true;
  }

  function formatGenerationElapsed(totalSeconds) {
    var m = Math.floor(totalSeconds / 60);
    var s = totalSeconds % 60;
    return m + ":" + (s < 10 ? "0" : "") + s;
  }

  function ensureScriptWorkOverlay() {
    var overlay = document.getElementById("script-work-overlay");
    if (overlay) return overlay;
    overlay = document.createElement("div");
    overlay.id = "script-work-overlay";
    overlay.className = "script-work-overlay";
    overlay.hidden = true;
    overlay.setAttribute("aria-hidden", "true");
    overlay.innerHTML =
      '<div class="script-work-overlay-backdrop" aria-hidden="true"></div>' +
      '<div class="script-work-overlay-card" role="status">' +
      '<div class="script-work-overlay-spinner" aria-hidden="true"></div>' +
      '<p id="script-work-overlay-title" class="script-work-overlay-title">Generating your script...</p>' +
      '<p id="script-work-overlay-detail" class="script-work-overlay-detail">Could take up to 5 minutes.</p>' +
      '<p id="script-work-overlay-elapsed" class="script-work-overlay-elapsed">0:00</p>' +
      '<button type="button" id="script-work-overlay-continue" class="app-btn app-btn-primary" style="margin-top:0.85rem;">Continue in the app</button>' +
      "</div>";
    var continueBtn = overlay.querySelector("#script-work-overlay-continue");
    if (continueBtn) {
      continueBtn.addEventListener("click", function () {
        continueScriptWorkInApp();
      });
    }
    document.body.appendChild(overlay);
    return overlay;
  }

  function updateScriptWorkOverlayElapsed() {
    var el = document.getElementById("script-work-overlay-elapsed");
    if (!el || !scriptWorkOverlayStartedAt) return;
    var secs = Math.max(0, Math.floor((Date.now() - scriptWorkOverlayStartedAt) / 1000));
    el.textContent = formatGenerationElapsed(secs);
  }

  /** Centered progress box (iOS SurveyView loadingOverlay parity). */
  function showScriptWorkOverlay(options) {
    options = options || {};
    var title = options.title || "Generating your script...";
    var detail =
      options.detail != null ? options.detail : "Could take up to 5 minutes.";
    var showTimer = options.showTimer !== false;
    var allowBackground = options.allowBackground !== false;
    scriptWorkInFlight = true;
    scriptWorkBackgrounded = false;

    var overlay = ensureScriptWorkOverlay();
    var titleEl = document.getElementById("script-work-overlay-title");
    var detailEl = document.getElementById("script-work-overlay-detail");
    var elapsedEl = document.getElementById("script-work-overlay-elapsed");
    if (titleEl) titleEl.textContent = title;
    if (detailEl) {
      detailEl.textContent = detail;
      detailEl.hidden = !detail;
    }
    if (elapsedEl) {
      elapsedEl.hidden = !showTimer;
      elapsedEl.textContent = "0:00";
    }
    var continueBtn = document.getElementById("script-work-overlay-continue");
    if (continueBtn) continueBtn.hidden = !allowBackground;

    scriptWorkOverlayStartedAt = Date.now();
    overlay.hidden = false;
    overlay.setAttribute("aria-hidden", "false");
    document.body.classList.add("script-work-overlay-open");

    updateScriptWorkOverlayElapsed();
    if (scriptWorkOverlayTimerId) clearInterval(scriptWorkOverlayTimerId);
    if (showTimer) {
      scriptWorkOverlayTimerId = setInterval(updateScriptWorkOverlayElapsed, 1000);
    }
  }

  function continueScriptWorkInApp() {
    if (!scriptWorkInFlight) return;
    scriptWorkBackgrounded = true;
    var overlay = document.getElementById("script-work-overlay");
    if (overlay) {
      overlay.hidden = true;
      overlay.setAttribute("aria-hidden", "true");
    }
    document.body.classList.remove("script-work-overlay-open");
    updateBackgroundAudioBadge();
  }

  function stopScriptWorkOverlay() {
    if (scriptWorkOverlayTimerId) {
      clearInterval(scriptWorkOverlayTimerId);
      scriptWorkOverlayTimerId = null;
    }
    scriptWorkOverlayStartedAt = 0;
    scriptWorkInFlight = false;
    scriptWorkBackgrounded = false;
    var overlay = document.getElementById("script-work-overlay");
    if (overlay) {
      overlay.hidden = true;
      overlay.setAttribute("aria-hidden", "true");
    }
    document.body.classList.remove("script-work-overlay-open");
    updateBackgroundAudioBadge();
  }

  function updateGenerationOverlayElapsed() {
    var el = document.getElementById("audio-generation-overlay-elapsed");
    if (!el || !generationOverlayStartedAt) return;
    var secs = Math.max(0, Math.floor((Date.now() - generationOverlayStartedAt) / 1000));
    el.textContent = "Elapsed: " + formatGenerationElapsed(secs);
  }

  function showAudioGenerationOverlay(displayTitle) {
    generationOverlayStartedAt = Date.now();
    var overlay = document.getElementById("audio-generation-overlay");
    var titleEl = document.getElementById("audio-generation-overlay-script");
    if (titleEl) {
      var t = (displayTitle && String(displayTitle).trim()) || "";
      titleEl.textContent = t ? "\u201c" + t + "\u201d" : "";
    }
    if (overlay) {
      overlay.hidden = false;
      overlay.setAttribute("aria-hidden", "false");
    }
    updateGenerationOverlayElapsed();
    if (generationOverlayTimerId) clearInterval(generationOverlayTimerId);
    generationOverlayTimerId = setInterval(updateGenerationOverlayElapsed, 1000);
  }

  function stopAudioGenerationOverlay() {
    if (generationOverlayTimerId) {
      clearInterval(generationOverlayTimerId);
      generationOverlayTimerId = null;
    }
    generationOverlayStartedAt = 0;
    var overlay = document.getElementById("audio-generation-overlay");
    if (overlay) {
      overlay.hidden = true;
      overlay.setAttribute("aria-hidden", "true");
    }
  }

  function refreshOneScriptFromCloud(scriptId) {
    if (!currentUser || !scriptId) return;
    var existing = currentScripts.find(function (s) {
      return s.id === scriptId;
    });
    if (existing && scriptIsSharedListenOnly(existing)) {
      var shareToken = existing.sharedFrom && existing.sharedFrom.shareToken;
      if (!shareToken) return;
      db.collection("users")
        .doc(currentUser.uid)
        .collection("incomingSharedScripts")
        .doc(shareToken)
        .get()
        .then(function (snap) {
          if (!snap.exists) {
            setMessage("Shared audio is no longer available.", "error");
            return;
          }
          setMessage("Shared script refreshed from the cloud.", "success");
        })
        .catch(function (e) {
          setMessage(e.message || "Could not refresh shared script.", "error");
        });
      return;
    }
    scriptCollection(currentUser.uid)
      .doc(scriptId)
      .get()
      .then(function (snap) {
        if (!snap.exists) {
          setMessage("Script not found in the cloud.", "error");
          return;
        }
        var data = snap.data() || {};
        var idx = currentScripts.findIndex(function (s) {
          return s.id === scriptId;
        });
        if (idx < 0) return;
        var cur = currentScripts[idx];
        currentScripts[idx] = {
          id: cur.id,
          title: data.title != null ? data.title : cur.title,
          text: data.text != null ? data.text : cur.text,
          audioURL: data.audioURL != null ? data.audioURL : cur.audioURL || "",
          voiceID: data.voiceID != null ? data.voiceID : cur.voiceID || "",
          backgroundID: data.backgroundID != null ? data.backgroundID : cur.backgroundID || "",
          categoryID: data.categoryID != null ? data.categoryID : cur.categoryID || "",
          createdAt: data.createdAt != null ? data.createdAt : cur.createdAt,
          updatedAt: data.updatedAt != null ? data.updatedAt : cur.updatedAt,
          audioContentHash:
            data.audioContentHash != null && String(data.audioContentHash).trim()
              ? String(data.audioContentHash).trim()
              : cur.audioContentHash || "",
          audioVoiceID:
            data.audioVoiceID != null && String(data.audioVoiceID).trim()
              ? String(data.audioVoiceID).trim()
              : cur.audioVoiceID || "",
          audioBackgroundID:
            data.audioBackgroundID != null && String(data.audioBackgroundID).trim()
              ? String(data.audioBackgroundID).trim()
              : cur.audioBackgroundID || "",
          audioCreatedAt: data.audioCreatedAt != null ? data.audioCreatedAt : cur.audioCreatedAt || null,
        };
        if (currentScripts[idx].audioContentHash && getStoredGeneratedHash(scriptId) !== currentScripts[idx].audioContentHash) {
          setStoredGeneratedHash(scriptId, currentScripts[idx].audioContentHash);
        }
        renderScripts(currentScripts);
        setMessage("Script refreshed from the cloud.", "");
      })
      .catch(function (e) {
        setMessage(e.message || "Could not refresh script.", "error");
      });
  }

  function scriptCardHtml(script, contentHashHex) {
    var isSharedListenOnly = scriptIsSharedListenOnly(script);
    var isFreeReadOnly = isWebFreeReadOnlyLibraryScript(script);
    var controlsReadOnly = isSharedListenOnly || isFreeReadOnly;
    var isBusy = isScriptBusy(script.id);
    var hasAudio = scriptHasPlayableAudio(script);
    var playingThis = activeAudioScriptId === script.id && activeAudio && !activeAudio.paused;
    var controlsExpanded = controlsExpandedForScript(script.id);
    var needsRegen = scriptNeedsAudioRegeneration(script, contentHashHex);
    var showSplit = showSplitEditGenerateOnCard(script, controlsReadOnly);
    var chevChar = controlsExpanded ? "▲" : "▼";
    var showShareLink = controlsExpanded && hasAudio && isWebCreatorTier() && !isSharedListenOnly;
    var audioMatchesCard = hasAudio && !needsRegen;
    var audioUrlStr = script.audioURL && String(script.audioURL).trim();
    var hostedAudio = !!(audioUrlStr && /^https?:\/\//i.test(audioUrlStr));
    var syncStatusLabel;
    var syncStatusClass = "script-card-sync-muted";
    if (isBusy) {
      syncStatusLabel = "Generating\u2026";
      syncStatusClass = "script-card-sync-busy";
    } else if (!hasAudio) {
      syncStatusLabel = "No audio yet";
    } else if (isSharedListenOnly) {
      syncStatusLabel = "Shared listen";
      syncStatusClass = "script-card-sync-ok";
    } else if (audioMatchesCard && hostedAudio) {
      syncStatusLabel = "Synced with cloud";
      syncStatusClass = "script-card-sync-ok";
    } else if (audioMatchesCard && !hostedAudio) {
      syncStatusLabel = "Audio on this device only";
    } else {
      syncStatusLabel = "Not synced with cloud \u2014 regeneration needed";
      syncStatusClass = "script-card-sync-warn";
    }
    var syncStatusHtml =
      '<div class="script-card-sync-row" role="status">' +
      '  <button type="button" class="script-card-sync-refresh" data-action="refresh-script" data-script-id="' +
      escapeHtml(script.id) +
      '" title="Reload this script from the cloud" aria-label="Refresh from cloud">\u21bb</button>' +
      '  <span class="' +
      syncStatusClass +
      '">' +
      (syncStatusClass === "script-card-sync-ok"
        ? '<span aria-hidden="true">\u2713</span> '
        : "") +
      escapeHtml(syncStatusLabel) +
      "</span>" +
      "</div>";
    var playPauseIcon = libraryTransportPlayPauseIconSvg(playingThis);
    var playBtnClass =
      "script-card-play-btn" +
      (hasAudio && !isBusy ? " script-card-play-btn--ready" : "") +
      (playingThis ? " script-card-play-btn--playing" : "");

    var primaryActionsHtml = "";
    if (controlsReadOnly) {
      primaryActionsHtml = scriptCardEditPlaylistDualHtml(script.id, {
        viewOnly: true,
        editAction: "view-script-text",
        editLabel: "View script",
        playlistDisabled: !hasAudio,
      });
    } else if (showSplit) {
      if (isBusy) {
        primaryActionsHtml =
          '<button type="button" class="app-btn app-btn-secondary script-card-toolbar-btn" disabled>Generating\u2026</button>';
      } else {
        primaryActionsHtml =
          '<button type="button" class="app-btn app-btn-secondary script-card-toolbar-btn" data-action="open-workshop" data-script-id="' +
          escapeHtml(script.id) +
          '">Edit</button>' +
          '<button type="button" class="app-btn script-card-toolbar-btn script-card-generate-split" data-action="generate-audio" data-script-id="' +
          escapeHtml(script.id) +
          '">Generate</button>' +
          scriptCardPlaylistOnlyBtnHtml(script.id, !currentPlaylists.length);
      }
    } else if (hasAudio) {
      if (isBusy) {
        primaryActionsHtml =
          '<button type="button" class="app-btn app-btn-secondary script-card-toolbar-btn" disabled>Generating\u2026</button>' +
          scriptCardEditPlaylistDualHtml(script.id, { editDisabled: true, playlistDisabled: !hasAudio });
      } else if (needsRegen) {
        primaryActionsHtml =
          '<button type="button" class="app-btn script-card-toolbar-btn script-card-generate-split" data-action="generate-audio" data-script-id="' +
          escapeHtml(script.id) +
          '">Regenerate</button>' +
          scriptCardEditPlaylistDualHtml(script.id, {});
      } else {
        primaryActionsHtml = scriptCardEditPlaylistDualHtml(script.id, {});
      }
    } else {
      primaryActionsHtml = scriptCardEditPlaylistDualHtml(script.id, { playlistDisabled: true });
    }

    var shareBtnHtml = showShareLink
      ? '<button type="button" class="app-btn app-btn-secondary library-script-share-btn script-card-toolbar-icon-btn" data-action="share-audio" data-script-id="' +
        escapeHtml(script.id) +
        '" title="Creator: share listen link" aria-label="Share listen link">' +
        '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/></svg></button>'
      : "";
    var downloadBtnHtml =
      adminModeEnabled && hasAudio
        ? '<button type="button" class="app-btn app-btn-secondary script-card-toolbar-btn" data-action="download-audio" data-script-id="' +
          escapeHtml(script.id) +
          '" title="Download audio file to this computer" aria-label="Download audio file">Download</button>'
        : "";
    var deleteBtnHtml = controlsExpanded
      ? '<button type="button" class="script-card-icon-btn script-card-icon-btn-delete" data-action="delete" data-script-id="' +
        escapeHtml(script.id) +
        '" title="' +
        (isSharedListenOnly ? "Remove from library" : "Delete script") +
        '" aria-label="' +
        (isSharedListenOnly ? "Remove" : "Delete") +
        '">\u2715</button>'
      : "";
    var expandedToolbarHtml = controlsExpanded
      ? scriptCardToolbarRowHtml(syncStatusHtml, primaryActionsHtml + shareBtnHtml + downloadBtnHtml, deleteBtnHtml)
      : "";

    var audioSection = controlsExpanded
      ? '<div class="script-card-audio-section">' +
        (isSharedListenOnly
          ? '<p class="app-muted script-card-shared-note" style="margin:0 0 0.65rem;line-height:1.45;">Shared by ' +
            escapeHtml((script.sharedFrom && script.sharedFrom.senderDisplayName) || "someone") +
            ". Listen-only — you can play audio and add to playlists, but not edit or regenerate.</p>"
          : isFreeReadOnly
            ? '<p class="app-muted script-card-shared-note" style="margin:0 0 0.65rem;line-height:1.45;">Free sample used: play and add to playlists. Upgrade to Starter or Creator to edit, change voice/background, or generate more audio.</p>'
            : "") +
        '<div class="script-card-voice-bg-grid script-card-voice-bg-readonly">' +
        '  <span class="script-card-media-chip"><span class="script-card-media-chip-label">Voice</span> ' +
        escapeHtml(storedVoiceDisplayNameForScript(script)) +
        "</span>" +
        '  <span class="script-card-media-chip"><span class="script-card-media-chip-label">Background</span> ' +
        escapeHtml(storedBackgroundDisplayNameForScript(script)) +
        "</span>" +
        "</div>" +
        (scriptTextViewOpenById[script.id]
          ? '<div class="script-card-readonly-text"><pre class="app-card-text">' +
            escapeHtml(normalizeScriptParagraphs((script.text && String(script.text)) || "")) +
            "</pre></div>"
          : "") +
        expandedToolbarHtml +
        "</div>"
      : "";
    var expandableHtml = '<div class="script-card-expandable">' + audioSection + "</div>";
    var footerHtml = controlsExpanded
      ? ""
      : '<div class="script-card-footer">' + syncStatusHtml + "</div>";
    var libraryChip = isSharedListenOnly
      ? '<span class="app-chip">Shared · ' +
        escapeHtml((script.sharedFrom && script.sharedFrom.senderDisplayName) || "Someone") +
        "</span>"
      : '<span class="app-chip">My Library</span>';
    var cardClass =
      "app-card library-script-card" + (controlsExpanded ? "" : " library-script-card--collapsed");
    return (
      '<article class="' +
      cardClass +
      '" data-script-id="' +
      escapeHtml(script.id) +
      '">' +
      '<div class="script-card-title-row">' +
      '  <div class="script-card-title-main">' +
      "    <h3>" +
      escapeHtml(script.title || "Untitled Script") +
      "</h3>" +
      '    <button type="button" class="' +
      playBtnClass +
      '"' +
      ' data-action="play-audio" data-script-id="' +
      escapeHtml(script.id) +
      '"' +
      (!hasAudio || isBusy ? " disabled" : "") +
      ' title="' +
      (playingThis ? "Pause" : "Play") +
      '" aria-label="' +
      (playingThis ? "Pause" : "Play") +
      '">' +
      playPauseIcon +
      "</button>" +
      "  </div>" +
      '  <div class="script-card-title-trail">' +
      '    <button type="button" class="library-card-chevron" data-action="toggle-controls" data-script-id="' +
      escapeHtml(script.id) +
      '" aria-expanded="' +
      (controlsExpanded ? "true" : "false") +
      '" title="' +
      (controlsExpanded ? "Collapse audio controls" : "Expand audio controls") +
      '">' +
      chevChar +
      "</button>" +
      "  </div>" +
      "</div>" +
      '<div class="app-card-meta-row">' +
      '<div class="app-card-meta">Created: ' +
      escapeHtml(formatDate(script.createdAt)) +
      "</div>" +
      libraryChip +
      "</div>" +
      expandableHtml +
      footerHtml +
      "</article>"
    );
  }

  function lockAppBodyScroll() {
    appBodyScrollLockCount += 1;
    if (appBodyScrollLockCount === 1) {
      appBodyScrollLockY = window.scrollY || window.pageYOffset || 0;
      document.documentElement.classList.add("fs-modal-scroll-lock");
      document.body.classList.add("fs-modal-scroll-lock");
      document.body.style.position = "fixed";
      document.body.style.top = "-" + appBodyScrollLockY + "px";
      document.body.style.left = "0";
      document.body.style.right = "0";
      document.body.style.width = "100%";
    }
  }

  function unlockAppBodyScroll() {
    appBodyScrollLockCount = Math.max(0, appBodyScrollLockCount - 1);
    if (appBodyScrollLockCount === 0) {
      document.documentElement.classList.remove("fs-modal-scroll-lock");
      document.body.classList.remove("fs-modal-scroll-lock");
      document.body.style.position = "";
      document.body.style.top = "";
      document.body.style.left = "";
      document.body.style.right = "";
      document.body.style.width = "";
      window.scrollTo(0, appBodyScrollLockY);
    }
  }

  function isWebPaidTierForAI() {
    return isWebPaidTier();
  }

  function freeListenDayCount(usage) {
    var keys = usage && usage.freeListenDayKeys;
    return Array.isArray(keys) ? keys.length : 0;
  }

  function freeSecondTasteUnlockedWeb(usage) {
    return freeListenDayCount(usage) >= 3;
  }

  function freeCreateBlockedDetailWeb(usage) {
    var days = freeListenDayCount(usage || {});
    if (days >= 3) {
      return "You've used both free personalized scripts. Upgrade to Starter or Creator to create more.";
    }
    var scripts = usageDocInt(usage || {}, "scriptsThisMonth");
    if (scripts >= 1) {
      var left = Math.max(0, 3 - days);
      return (
        "Listen to your audio on " +
        left +
        " more day" +
        (left === 1 ? "" : "s") +
        " to unlock one more free script. Or upgrade to create more now."
      );
    }
    return "You've used your free personalized script. Upgrade to Starter or Creator to create more.";
  }

  /** Free: 1 short script, or 2 after three different days of listening (server-enforced). */
  function canWebStartAiTaste() {
    if (isWebPaidTierForAI()) return true;
    if (!isWebFreeTier()) return false;
    // Until usage loads, do not offer another Free create (prevents cross-device double-dip UI).
    if (!freeUsageReady) return false;
    var usage = (accountInsightsSnapshot && accountInsightsSnapshot.usage) || {};
    if (usageDocInt(usage, "trackCreditsRemaining") > 0) return true;
    var allowance = freeSecondTasteUnlockedWeb(usage) ? 2 : 1;
    return usageDocInt(usage, "scriptsThisMonth") < allowance;
  }

  /** Free audio: the first render, then one more after the second script unlocks. */
  function canWebGenerateAiTaste() {
    if (isWebPaidTierForAI()) return true;
    if (!isWebFreeTier()) return false;
    if (!freeUsageReady) return false;
    var usage = (accountInsightsSnapshot && accountInsightsSnapshot.usage) || {};
    var tts = usageDocInt(usage, "ttsCharactersThisMonth");
    if (tts === 0) return true;
    if (!freeSecondTasteUnlockedWeb(usage)) return false;
    return tts < 4000;
  }

  function canWebParticipateInCreateHearPath() {
    if (isWebPaidTierForAI()) return true;
    if (!isWebFreeTier()) return false;
    if (!freeUsageReady) return false;
    return canWebStartAiTaste() || canWebGenerateAiTaste();
  }

  function requireWebCreateOrTaste(detail) {
    if (isWebFreeTier() && !freeUsageReady) {
      showAppBanner(
        "Checking free sample",
        "Confirming whether your free create is still available on this account…",
        "info",
        { duration: 3500 }
      );
      return false;
    }
    if (canWebStartAiTaste()) return true;
    promptWebPaidUpgrade(
      detail ||
        (isWebFreeTier()
          ? freeCreateBlockedDetailWeb((accountInsightsSnapshot && accountInsightsSnapshot.usage) || {})
          : "AI script generation requires Starter or Creator.")
    );
    return false;
  }

  function requireWebGenerateOrTaste(detail) {
    if (isWebFreeTier() && !freeUsageReady) {
      showAppBanner(
        "Checking free sample",
        "Confirming whether your free audio is still available on this account…",
        "info",
        { duration: 3500 }
      );
      return false;
    }
    if (canWebGenerateAiTaste()) return true;
    promptWebPaidUpgrade(
      detail ||
        (isWebFreeTier()
          ? freeCreateBlockedDetailWeb((accountInsightsSnapshot && accountInsightsSnapshot.usage) || {})
          : WEB_PAID_FEATURE_COPY.generate)
    );
    return false;
  }

  function premadeAccessTierFromData(data) {
    var raw =
      data && data.accessTier != null ? String(data.accessTier).trim().toLowerCase() : "";
    return raw === "free" ? "free" : "paid";
  }

  function catalogAccessTierFromData(data) {
    var raw =
      data && data.accessTier != null ? String(data.accessTier).trim().toLowerCase() : "";
    return raw === "paid" ? "paid" : "free";
  }

  function canAccessCatalogTier(accessTier) {
    if (!accessTier || accessTier === "free") return true;
    return isWebPaidTierForAI();
  }

  function filterPremadesByCatalogAccess(premades) {
    return (premades || []).filter(function (p) {
      return canAccessCatalogTier(p.accessTier || "free");
    });
  }

  function filterBackgroundsByCatalogAccess(backgrounds) {
    return (backgrounds || []).filter(function (b) {
      return canAccessCatalogTier(b.accessTier || "free");
    });
  }

  function appBackgroundTracksForSubscriptionTier() {
    return filterBackgroundsByCatalogAccess(currentBackgroundCatalog).map(function (b) {
      return {
        id: b.id,
        name: b.name,
        categoryID: b.categoryID,
        file: "",
        audioURL: b.audioURL || "",
        accessTier: b.accessTier || "free",
        isCloudCatalog: true,
      };
    });
  }

  function allAppBackgroundTracksIncludingCloud() {
    return appBackgroundTracksForSubscriptionTier();
  }

  var WEB_FREE_TIER_VOICE_IDS = {
    lnieQLGTodpbhjpZtg1k: true,
    "8LVfoRdkh4zgjr8v5ObE": true,
    YgzytRZyVmEux6PCtJYB: true,
  };

  var WEB_FREE_TIER_BACKGROUND_IDS = {
    "bg-none": true,
  };
  WEB_FREE_TIER_BACKGROUND_IDS[
    (typeof FocusShiftLegacyBackgrounds !== "undefined" &&
      FocusShiftLegacyBackgrounds.freeDefaults &&
      FocusShiftLegacyBackgrounds.freeDefaults.rain) ||
      "bg-cloud-0198adfc-6073-4b2f-a98c-56a8d59a306a"
  ] = true;
  WEB_FREE_TIER_BACKGROUND_IDS[
    (typeof FocusShiftLegacyBackgrounds !== "undefined" &&
      FocusShiftLegacyBackgrounds.freeDefaults &&
      FocusShiftLegacyBackgrounds.freeDefaults.meditation) ||
      "bg-cloud-aaa7ffdc-a75f-4aba-b4f9-2e33824d53a8"
  ] = true;

  function isWebFreeTier() {
    return resolvedSubscriptionTier() === "free";
  }

  function isWebVoiceAvailableForGeneration(voiceID) {
    if (!isWebFreeTier()) return true;
    return !!WEB_FREE_TIER_VOICE_IDS[(voiceID || "").trim()];
  }

  function isWebBackgroundAvailableForGeneration(backgroundID) {
    if (!isWebFreeTier()) return true;
    var id = canonicalBackgroundId(backgroundID);
    if (!id) return true;
    if (WEB_FREE_TIER_BACKGROUND_IDS[id]) return true;
    return currentBackgroundCatalog.some(function (b) {
      return b.id === id && (b.accessTier || "free") !== "paid";
    });
  }

  function preferredWebVoiceId(candidate) {
    var id = (candidate || "").trim();
    if (!isWebFreeTier()) return id;
    if (id && isWebVoiceAvailableForGeneration(id)) return id;
    return "lnieQLGTodpbhjpZtg1k";
  }

  function preferredWebBackgroundId(candidate) {
    var id = canonicalBackgroundId(candidate);
    if (!isWebFreeTier()) return id || "bg-none";
    if (id && isWebBackgroundAvailableForGeneration(id)) return id;
    return "bg-none";
  }

  function isWebAwaitingAudioFinish() {
    return isWebFreeTier() && !canWebStartAiTaste() && canWebGenerateAiTaste();
  }

  function webOwnUnfinishedScripts() {
    return (currentScripts || []).filter(function (s) {
      if (!s || scriptIsSharedListenOnly(s) || s.isPremade) return false;
      var text = (s.text && String(s.text).trim()) || "";
      if (!text) return false;
      var audio = (s.audioURL && String(s.audioURL).trim()) || "";
      return !audio;
    });
  }

  function shouldOfferWebFinishResume() {
    if (isWebAwaitingAudioFinish()) return true;
    if (webOwnUnfinishedScripts().length > 0 && canWebGenerateAiTaste()) return true;
    if (
      !isFirstCreateHearFinishedWeb() &&
      canWebParticipateInCreateHearPath() &&
      isWebFreeTier() &&
      !canWebStartAiTaste()
    ) {
      var own = (currentScripts || []).filter(function (s) {
        return s && !scriptIsSharedListenOnly(s) && !s.isPremade;
      });
      return own.length === 0;
    }
    return false;
  }

  function recoverLatestGeneratedScriptIntoLibrary() {
    if (!currentUser) return Promise.resolve(null);
    return db
      .collection("users")
      .doc(currentUser.uid)
      .collection("generatedScripts")
      .orderBy("createdAt", "desc")
      .limit(8)
      .get()
      .then(function (snap) {
        var doc = null;
        snap.forEach(function (d) {
          if (doc) return;
          var data = d.data() || {};
          var type = data.type;
          var content = normalizeScriptParagraphs(data.content || "");
          if (type === "script" && content && content.indexOf("[blocked") !== 0) {
            doc = { id: d.id, data: data, content: content };
          }
        });
        if (!doc) return null;
        var voiceID = preferredWebVoiceId(
          accountDefaultVoiceId() || (selectedVoiceId || "").trim() || ""
        );
        var backgroundID = preferredWebBackgroundId(
          accountDefaultBackgroundId() || (selectedBackgroundId || "").trim() || ""
        );
        var now = firebase.firestore.Timestamp.now();
        var title = uniqueScriptTitle("My Affirmation");
        var scriptId = doc.id;
        var categoryID = doc.data.categoryId || doc.data.categoryID || "";
        var entry = {
          id: scriptId,
          title: title,
          text: doc.content,
          audioURL: "",
          voiceID: voiceID,
          backgroundID: backgroundID,
          categoryID: categoryID,
          createdAt: doc.data.createdAt || now,
          updatedAt: null,
          audioCreatedAt: null,
          audioContentHash: "",
          audioVoiceID: "",
          audioBackgroundID: "",
        };

        // Free libraries stay device-local; generatedScripts is only an audit/resume source.
        if (isWebFreeTier()) {
          upsertFreeLocalScript(currentUser.uid, {
            id: entry.id,
            title: entry.title,
            text: entry.text,
            audioURL: "",
            voiceID: entry.voiceID,
            backgroundID: entry.backgroundID,
            categoryID: entry.categoryID,
            createdAt:
              entry.createdAt && entry.createdAt.toDate
                ? entry.createdAt.toDate().toISOString()
                : new Date().toISOString(),
            updatedAt: null,
            audioCreatedAt: null,
          });
          upsertCurrentScript(entry);
          return scriptId;
        }

        return scriptCollection(currentUser.uid)
          .doc(scriptId)
          .set(
            {
              title: title,
              text: doc.content,
              createdAt: doc.data.createdAt || now,
              updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
              audioURL: "",
              backgroundID: backgroundID,
              voiceID: voiceID,
              audioCreatedAt: null,
              categoryID: categoryID,
            },
            { merge: true }
          )
          .then(function () {
            upsertCurrentScript(entry);
            return scriptId;
          });
      })
      .catch(function (err) {
        console.warn("[FreeTasteResume] recover failed", err);
        return null;
      });
  }

  function resumeFinishFirstAudioFromLibrary() {
    var unfinished = webOwnUnfinishedScripts();
    if (unfinished.length) {
      openInlineScriptEditorForScript(unfinished[0].id, true);
      showAppBanner(
        "Finish your audio",
        "Confirm voice and background, then Save and Generate.",
        "info",
        { duration: 5000 }
      );
      return;
    }
    showScriptWorkOverlay({
      title: "Restoring your script…",
      detail: "Looking up your free generated script.",
      allowBackground: false,
    });
    recoverLatestGeneratedScriptIntoLibrary()
      .then(function (scriptId) {
        stopScriptWorkOverlay();
        if (scriptId) {
          openInlineScriptEditorForScript(scriptId, true);
          showAppBanner(
            "Script restored",
            "Pick a voice, then Save and Generate to finish your free audio.",
            "success",
            { duration: 6000 }
          );
          return;
        }
        showAppBanner(
          "Nothing to resume",
          "We couldn’t find a free script to finish. Start a new create if you still have taste remaining.",
          "info",
          { duration: 6000 }
        );
      })
      .catch(function () {
        stopScriptWorkOverlay();
      });
  }

  function isWebFreeReadOnlyLibraryScript(script) {
    if (!isWebFreeTier() || scriptIsSharedListenOnly(script)) return false;
    // Listen-only after Free taste (script + audio) is fully used.
    if (canWebStartAiTaste() || canWebGenerateAiTaste()) return false;
    var text = (script && script.text && String(script.text).trim()) || "";
    return !!text;
  }

  function webGenerationGateMessage(field) {
    if (field === "voice") {
      return "This voice requires Starter or Creator when generating audio. Upgrade to unlock all voices.";
    }
    if (field === "background") {
      return "Using background audio when generating requires Starter or Creator. Upgrade to unlock all backgrounds.";
    }
    return "This feature requires Starter or Creator.";
  }

  var WEB_PAID_FEATURE_COPY = {
    voiceClone:
      "Voice cloning is available with Starter or Creator. Upgrade to clone your own voice.",
    voiceUpload:
      "Uploading custom voice audio is available with Starter or Creator. Upgrade to add your own voices.",
    bgImport:
      "Importing background audio is available with Starter or Creator. Upgrade to add your own sounds.",
    libraryImport:
      "Importing audio files is available with Starter or Creator. Upgrade to add your own audio.",
    myVoices:
      "My Voices is available with Starter or Creator. Upgrade to save app voices here.",
    myAudio:
      "My Audio is available with Starter or Creator. Upgrade to import or pin your own sounds.",
    generate:
      "Generating or customizing audio requires Starter or Creator. Upgrade to create new audio.",
    generateTasteUsed:
      "You've used your free audio sample. Upgrade to Starter or Creator to generate more.",
    editScript:
      "Upgrade to Starter or Creator to edit scripts, change voices, or generate new audio.",
    setDefault:
      "Setting a default voice or background requires Starter or Creator. Upgrade to customize your generation defaults.",
    offlineDownload:
      "Downloading audio for offline listening requires Starter or Creator.",
  };

  function promptWebPaidUpgrade(detail) {
    showAppBanner("Paid feature", detail || "This feature requires Starter or Creator.", "info", {
      duration: 7000,
    });
    showTrackPackPaywall();
  }

  function considerTrackPackPaywallAfterFirstListen(scriptId) {
    if (!scriptId || isWebPaidTierForAI()) return;
    var script = (currentScripts || []).find(function (s) { return s && s.id === scriptId; });
    if (!script || script.isPremade) return;
    try {
      if (localStorage.getItem("focusshiftFirstListenPaywallShown") === "1") return;
      localStorage.setItem("focusshiftFirstListenPaywallShown", "1");
    } catch (_e) {}
    showTrackPackPaywall();
  }

  function showTrackPackPaywall() {
    if (document.getElementById("track-pack-paywall")) return;
    var html =
      '<div id="track-pack-paywall" style="position:fixed;inset:0;background:rgba(0,0,0,0.45);z-index:50;display:flex;align-items:center;justify-content:center;padding:1rem;">' +
      '<div class="app-card" style="max-width:26rem;width:100%;padding:1.1rem;">' +
      "<strong>Keep creating</strong>" +
      '<p>3 tracks for $9.99, or start Starter yearly with a 7-day free trial.</p>' +
      '<button type="button" class="app-btn" id="track-pack-3">Buy 3 tracks · $9.99</button> ' +
      '<button type="button" class="app-btn" id="track-pack-starter">Starter yearly · 7-day trial</button> ' +
      '<p style="margin-top:0.6rem;"><button type="button" class="app-btn app-btn-ghost" id="track-pack-10">10 more tracks · $24.99</button></p>' +
      '<button type="button" class="app-btn app-btn-ghost" id="track-pack-more">See other plans</button> ' +
      '<button type="button" class="app-btn app-btn-ghost" id="track-pack-close">Not now</button>' +
      "</div></div>";
    document.body.insertAdjacentHTML("beforeend", html);
    document.getElementById("track-pack-3").onclick = function () { postStripeTrackPackCheckout("pack3"); };
    document.getElementById("track-pack-10").onclick = function () { postStripeTrackPackCheckout("pack10"); };
    document.getElementById("track-pack-starter").onclick = function () { postStripeCheckoutTier("starter", "year"); };
    document.getElementById("track-pack-more").onclick = function () {
      var el = document.getElementById("track-pack-paywall");
      if (el) el.remove();
      openAccountModal();
    };
    document.getElementById("track-pack-close").onclick = function () {
      var el = document.getElementById("track-pack-paywall");
      if (el) el.remove();
    };
  }

  function requireWebPaidTier(detail) {
    if (isWebPaidTierForAI()) return true;
    promptWebPaidUpgrade(detail);
    return false;
  }

  function syncPaidFeatureControls() {
    var paid = isWebPaidTierForAI();
    var lockedClass = "is-tier-locked";
    var controls = [
      document.getElementById("btn-voice-clone"),
      document.getElementById("btn-voice-record"),
      document.getElementById("btn-audio-import"),
      document.getElementById("library-dropdown-import"),
      document.getElementById("voices-tab-my"),
      document.getElementById("audio-tab-my"),
    ];
    controls.forEach(function (el) {
      if (!el) return;
      el.classList.toggle(lockedClass, !paid);
      el.setAttribute("aria-disabled", paid ? "false" : "true");
      el.title = paid ? "" : "Starter or Creator required";
    });
    if (!paid) {
      if (activeVoicesTab === "my-voices") activeVoicesTab = "app-voices";
      if (activeAudioPageTab === "my-audio") activeAudioPageTab = "app-audio";
    }
    if (readPlaybackVolume() > readPlaybackVolumeMax()) {
      writePlaybackVolume(readPlaybackVolumeMax());
      applyPlaybackVolumeToActiveAudio();
    }
    syncMiniPlayerVolumeUi();
    syncAccountDefaultMediaLabels();
    if (activeAdminTab === "library") renderPremade();
    if (activeAdminTab === "audio") renderAudioPage();
    syncAudioImportQuotaUi();
  }

  function setAITextEditError(message, kind) {
    var el = document.getElementById("ai-text-edit-error");
    if (!el) return;
    el.textContent = message || "";
    el.className = "app-inline-msg" + (kind ? " is-" + kind : "");
  }

  function syncAITextEditModalUi() {
    var busyEl = document.getElementById("ai-text-edit-busy");
    var setupPanel = document.getElementById("ai-text-edit-setup-panel");
    var resultWrap = document.getElementById("ai-text-edit-result-wrap");
    var resultEl = document.getElementById("ai-text-edit-result");
    var primary = document.getElementById("ai-text-edit-primary");
    var cancel = document.getElementById("ai-text-edit-cancel");
    var tryAgain = document.getElementById("ai-text-edit-try-again");
    var instructions = document.getElementById("ai-text-edit-instructions");
    var quickBtns = document.querySelectorAll(".ai-text-edit-quick");
    var hasResult = !!aiTextEditPreview;
    if (busyEl) busyEl.hidden = !aiTextEditProcessing;
    if (setupPanel) setupPanel.hidden = hasResult || aiTextEditProcessing;
    if (resultWrap) resultWrap.hidden = !hasResult;
    if (resultEl && hasResult && resultEl.getAttribute("data-ai-seeded") !== "1") {
      resultEl.value = aiTextEditPreview;
      resultEl.setAttribute("data-ai-seeded", "1");
    }
    if (instructions) instructions.disabled = aiTextEditProcessing || hasResult;
    quickBtns.forEach(function (btn) {
      btn.disabled = aiTextEditProcessing || hasResult;
    });
    if (resultEl) resultEl.disabled = aiTextEditProcessing;
    if (primary) {
      if (aiTextEditProcessing) {
        primary.textContent = "Processing…";
        primary.disabled = true;
      } else if (hasResult) {
        primary.textContent = "Save to Library";
        primary.disabled = false;
      } else {
        primary.textContent = "Edit with AI";
        primary.disabled = !instructions || !String(instructions.value || "").trim();
      }
    }
    if (cancel) cancel.textContent = hasResult ? "Discard" : "Cancel";
    if (tryAgain) tryAgain.hidden = !hasResult || aiTextEditProcessing;
    if (hasResult && !aiTextEditProcessing && resultEl) {
      requestAnimationFrame(function () {
        try {
          resultEl.focus();
          resultEl.setSelectionRange(0, 0);
        } catch (_e) {}
      });
    }
  }

  function resetAITextEditModalState() {
    aiTextEditPreview = null;
    aiTextEditProcessing = false;
    var instructions = document.getElementById("ai-text-edit-instructions");
    var resultEl = document.getElementById("ai-text-edit-result");
    if (instructions) instructions.value = "";
    if (resultEl) {
      resultEl.value = "";
      resultEl.removeAttribute("data-ai-seeded");
    }
    setAITextEditError("", "");
    syncAITextEditModalUi();
  }

  function getInlineScriptCard(scriptId) {
    var list = document.getElementById("scripts-list");
    if (!list || !scriptId) return null;
    var cards = list.querySelectorAll(".library-script-card");
    for (var i = 0; i < cards.length; i++) {
      if (cards[i].getAttribute("data-script-id") === scriptId) return cards[i];
    }
    return null;
  }

  function captureInlineScriptDraftsFromDom() {
    var list = document.getElementById("scripts-list");
    if (!list) return;
    var cards = list.querySelectorAll(".library-script-card");
    for (var i = 0; i < cards.length; i++) {
      var card = cards[i];
      var scriptId = card.getAttribute("data-script-id");
      if (!scriptId || inlineScriptEditorOpenById[scriptId] !== true) continue;
      var titleEl = card.querySelector(".script-inline-title-input");
      var ta = card.querySelector(".script-inline-textarea");
      var previewEl = card.querySelector(".script-inline-preview");
      if (!titleEl && !ta && !previewEl) continue;
      var capturedTitle = titleEl ? String(titleEl.value || "") : "";
      var capturedText = ta
        ? String(ta.value || "")
        : previewEl
          ? String(previewEl.textContent || "")
          : "";
      var prior = inlineScriptDraftById[scriptId];
      if (prior && prior.text && String(prior.text).trim() && !String(capturedText).trim()) {
        capturedText = String(prior.text);
      }
      if (prior && prior.title && String(prior.title).trim() && !String(capturedTitle).trim()) {
        capturedTitle = String(prior.title);
      }
      inlineScriptDraftById[scriptId] = {
        title: capturedTitle,
        text: capturedText,
      };
    }
  }

  function clearInlineScriptDraft(scriptId) {
    if (!scriptId) return;
    delete inlineScriptDraftById[scriptId];
  }

  function inlineScriptDraftForScript(script) {
    if (!script || !script.id) return null;
    var draft = inlineScriptDraftById[script.id];
    if (draft) return draft;
    if (inlineScriptEditorOpenById[script.id] !== true) return null;
    var card = getInlineScriptCard(script.id);
    if (!card) return null;
    var titleEl = card.querySelector(".script-inline-title-input");
    var ta = card.querySelector(".script-inline-textarea");
    if (!titleEl && !ta) return null;
    return {
      title: titleEl ? String(titleEl.value || "") : "",
      text: ta ? String(ta.value || "") : "",
    };
  }


  function getInlineScriptEditorText(scriptId) {
    if (
      scriptWorkshopDraft &&
      (scriptWorkshopOpenId === scriptId ||
        (scriptWorkshopIsPremadeEditor && scriptWorkshopPremadeId === scriptId))
    ) {
      return scriptWorkshopDraft.text != null ? String(scriptWorkshopDraft.text) : "";
    }
    var draft = inlineScriptDraftById[scriptId];
    if (draft && draft.text != null) return String(draft.text);
    var card = getInlineScriptCard(scriptId);
    if (!card) {
      var script = currentScripts.find(function (s) {
        return s.id === scriptId;
      });
      return script && script.text ? String(script.text) : "";
    }
    var ta = card.querySelector(".script-inline-textarea");
    if (ta) return ta.value || "";
    var scriptFallback = currentScripts.find(function (s) {
      return s.id === scriptId;
    });
    return scriptFallback && scriptFallback.text ? String(scriptFallback.text) : "";
  }

  function getInlineScriptTitle(scriptId) {
    if (
      scriptWorkshopDraft &&
      (scriptWorkshopOpenId === scriptId ||
        (scriptWorkshopIsPremadeEditor && scriptWorkshopPremadeId === scriptId))
    ) {
      return (scriptWorkshopDraft.title || "").trim();
    }
    var card = getInlineScriptCard(scriptId);
    if (card) {
      var titleEl = card.querySelector(".script-inline-title-input");
      if (titleEl) return String(titleEl.value || "").trim();
    }
    var script = currentScripts.find(function (s) {
      return s.id === scriptId;
    });
    return script && script.title ? String(script.title).trim() : "";
  }

  function getAITextEditResultText() {
    var resultEl = document.getElementById("ai-text-edit-result");
    if (resultEl) return String(resultEl.value || "");
    return aiTextEditPreview ? String(aiTextEditPreview) : "";
  }

  function saveAITextEditToLibrary() {
    if (!aiTextEditContext || !currentUser || !aiTextEditContext.scriptId) return;
    var scriptId = aiTextEditContext.scriptId;
    var text = getAITextEditResultText().trim();
    var title = getInlineScriptTitle(scriptId);
    if (!title) {
      setAITextEditError("Title is required. Add a title in the script editor first.", "error");
      return;
    }
    if (!text) {
      setAITextEditError("Script text is required.", "error");
      return;
    }
    if (
      scriptWorkshopIsPremadeEditor &&
      scriptWorkshopPremadeId === scriptId &&
      scriptWorkshopDraft
    ) {
      scriptWorkshopDraft.title = title;
      scriptWorkshopDraft.text = text;
      closeAITextEditModal();
      renderScriptWorkshop();
      return;
    }
    if (aiTextEditProcessing) return;
    aiTextEditProcessing = true;
    setAITextEditError("Saving to your library…", "");
    syncAITextEditModalUi();
    var uid = currentUser.uid;
    scriptCollection(uid)
      .doc(scriptId)
      .set(
        {
          title: title,
          text: text,
          updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      )
      .then(function () {
        var ix = currentScripts.findIndex(function (s) {
          return s.id === scriptId;
        });
        if (ix >= 0) {
          currentScripts[ix].title = title;
          currentScripts[ix].text = text;
        }
        if (
          scriptWorkshopDraft &&
          (scriptWorkshopOpenId === scriptId ||
            (scriptWorkshopIsPremadeEditor && scriptWorkshopPremadeId === scriptId))
        ) {
          scriptWorkshopDraft.title = title;
          scriptWorkshopDraft.text = text;
        }
        delete inlineScriptEditorOpenById[scriptId];
        clearInlineScriptDraft(scriptId);
        closeAITextEditModal();
        setMessage("Script updated.", "success");
        if (
          scriptWorkshopOpenId === scriptId ||
          (scriptWorkshopIsPremadeEditor && scriptWorkshopPremadeId === scriptId)
        ) {
          renderScriptWorkshop();
        } else {
          renderScripts(currentScripts);
        }
      })
      .catch(function (e) {
        aiTextEditProcessing = false;
        setAITextEditError(e.message || "Could not save script.", "error");
        syncAITextEditModalUi();
      });
  }

  function closeAITextEditModal() {
    var backdrop = document.getElementById("ai-text-edit-backdrop");
    if (backdrop) backdrop.hidden = true;
    unlockAppBodyScroll();
    aiTextEditContext = null;
    aiTextEditProcessing = false;
    resetAITextEditModalState();
  }

  function openAITextEditModal(scriptId) {
    if (!scriptId) return;
    var scriptGuard = currentScripts.find(function (s) {
      return s.id === scriptId;
    });
    if (scriptGuard && scriptIsSharedListenOnly(scriptGuard)) {
      setMessage("Shared audio is listen-only and cannot be edited.", "info");
      return;
    }
    if (scriptGuard && isWebFreeReadOnlyLibraryScript(scriptGuard)) {
      promptWebPaidUpgrade(WEB_PAID_FEATURE_COPY.editScript);
      return;
    }
    var text = getInlineScriptEditorText(scriptId);
    if (!String(text || "").trim()) {
      setMessage("Add script text before using AI edit.", "error");
      return;
    }
    aiTextEditContext = { scriptId: scriptId };
    resetAITextEditModalState();
    var backdrop = document.getElementById("ai-text-edit-backdrop");
    if (backdrop) backdrop.hidden = false;
    lockAppBodyScroll();
    var instructions = document.getElementById("ai-text-edit-instructions");
    if (instructions) {
      requestAnimationFrame(function () {
        try {
          instructions.focus();
        } catch (_e) {}
      });
    }
  }

  function runAITextEditRequest() {
    if (!aiTextEditContext || !currentUser) return;
    if (aiTextEditProcessing) return;
    if (aiTextEditPreview) {
      saveAITextEditToLibrary();
      return;
    }
    if (!isWebPaidTierForAI()) {
      setAITextEditError("AI text editing is available on Starter and Creator.", "error");
      return;
    }
    var instructionsEl = document.getElementById("ai-text-edit-instructions");
    var instructions = instructionsEl ? String(instructionsEl.value || "").trim() : "";
    if (!instructions) {
      setAITextEditError("Please provide instructions for how to edit the text.", "error");
      return;
    }
    var text = getInlineScriptEditorText(aiTextEditContext.scriptId);
    if (!String(text || "").trim()) {
      setAITextEditError("Script text is empty.", "error");
      return;
    }
    aiTextEditProcessing = true;
    setAITextEditError("", "");
    syncAITextEditModalUi();
    currentUser
      .getIdToken(true)
      .then(function (token) {
        return backendRequest("/edit-text", token, {
          text: text,
          instructions: instructions,
        });
      })
      .then(function (json) {
        var content = json && json.content ? String(json.content) : "";
        if (!content.trim()) throw new Error("AI returned empty text.");
        aiTextEditPreview = content;
        aiTextEditProcessing = false;
        syncAITextEditModalUi();
      })
      .catch(function (e) {
        aiTextEditProcessing = false;
        var msg = e.message || "Could not edit text.";
        if (msg.indexOf("Starter or Creator") >= 0 || msg.indexOf("requires a Starter") >= 0) {
          setAITextEditError("AI text editing is available on Starter and Creator.", "error");
        } else {
          setAITextEditError(msg, "error");
        }
        syncAITextEditModalUi();
      });
  }

  function retryAITextEdit() {
    var resultEl = document.getElementById("ai-text-edit-result");
    if (resultEl) {
      resultEl.value = "";
      resultEl.removeAttribute("data-ai-seeded");
    }
    aiTextEditPreview = null;
    setAITextEditError("", "");
    syncAITextEditModalUi();
    var instructions = document.getElementById("ai-text-edit-instructions");
    if (instructions) {
      try {
        instructions.focus();
      } catch (_e) {}
    }
  }

  function bindAITextEditModal() {
    var cancel = document.getElementById("ai-text-edit-cancel");
    var primary = document.getElementById("ai-text-edit-primary");
    var tryAgain = document.getElementById("ai-text-edit-try-again");
    var instructions = document.getElementById("ai-text-edit-instructions");
    var backdrop = document.getElementById("ai-text-edit-backdrop");
    if (cancel) cancel.addEventListener("click", closeAITextEditModal);
    if (primary) primary.addEventListener("click", runAITextEditRequest);
    if (tryAgain) tryAgain.addEventListener("click", retryAITextEdit);
    if (instructions) {
      instructions.addEventListener("input", function () {
        if (!aiTextEditPreview && !aiTextEditProcessing) syncAITextEditModalUi();
      });
    }
    document.querySelectorAll(".ai-text-edit-quick").forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (aiTextEditProcessing) return;
        var next = btn.getAttribute("data-ai-instructions") || "";
        if (instructions) instructions.value = next;
        aiTextEditPreview = null;
        setAITextEditError("", "");
        syncAITextEditModalUi();
        try {
          instructions.focus();
        } catch (_e) {}
      });
    });
    if (backdrop) {
      backdrop.addEventListener("click", function (ev) {
        if (ev.target && ev.target.id === "ai-text-edit-backdrop") closeAITextEditModal();
      });
    }
  }

  function bindScriptListFormattingToggle() {
    var list = document.getElementById("scripts-list");
    if (!list || list.dataset.scriptFormatToggleBound === "1") return;
    list.dataset.scriptFormatToggleBound = "1";
    list.addEventListener("change", function (ev) {
      var tgt = ev.target;
      if (!tgt || tgt.getAttribute("data-role") !== "script-formatting-toggle") return;
      try {
        localStorage.setItem(WEB_SHOW_AUDIO_TAGS_STORAGE_KEY, tgt.checked ? "1" : "0");
      } catch (_e) {}
      renderScripts(currentScripts);
    });
  }

  var inlineScriptEditorInputDebounce = null;
  function bindScriptListInlineEditorInput() {
    var list = document.getElementById("scripts-list");
    if (!list || list.dataset.scriptInlineInputBound === "1") return;
    list.dataset.scriptInlineInputBound = "1";
    list.addEventListener("input", function (ev) {
      var tgt = ev.target;
      if (!tgt) return;
      var isTitle = tgt.getAttribute("data-script-inline-field") === "title";
      var isText = tgt.classList && tgt.classList.contains("script-inline-textarea");
      if (!isTitle && !isText) return;
      var card = tgt.closest(".library-script-card");
      if (!card) return;
      if (!card.getAttribute("data-script-id")) return;
      clearTimeout(inlineScriptEditorInputDebounce);
      inlineScriptEditorInputDebounce = setTimeout(function () {
        captureInlineScriptDraftsFromDom();
        renderScripts(currentScripts);
      }, 250);
    });
  }


  function bindScriptCardActions(scripts) {
    var list = document.getElementById("scripts-list");
    if (!list) return;
    list.querySelectorAll("[data-action]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var action = btn.getAttribute("data-action");
        var scriptId = btn.getAttribute("data-script-id");
        var script = scripts.find(function (s) {
          return s.id === scriptId;
        });
        if (!script) return;
        if (action === "open-workshop") {
          openScriptWorkshop(script.id, false);
        } else if (action === "view-script-text") {
          scriptTextViewOpenById[script.id] = !scriptTextViewOpenById[script.id];
          renderScripts(currentScripts);
        } else if (action === "ai-edit-script") {
          openAITextEditModal(script.id);
        } else if (action === "toggle-controls") {
          toggleScriptControlsExpanded(script.id);
        } else if (action === "delete") {
          deleteScript(script);
        } else if (action === "generate-audio") {
          if (!requireWebPaidTier(WEB_PAID_FEATURE_COPY.generate)) return;
          generateAudioForScript(script);
        } else if (action === "play-audio") {
          togglePlayScriptAudio(script);
        } else if (action === "add-to-playlist") {
          addScriptToPlaylistPrompt(script);
        } else if (action === "share-audio") {
          shareAudioFromScript(script);
        } else if (action === "download-audio") {
          runAdminAudioFileDownload(btn, script.audioURL, script.title);
        } else if (action === "refresh-script") {
          refreshOneScriptFromCloud(script.id);
        }
      });
    });
    list.querySelectorAll("[data-script-media-open]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var scriptId = btn.getAttribute("data-script-media-open");
        var field = btn.getAttribute("data-script-media-field");
        if (!scriptId || !field) return;
        if (isWebFreeReadOnlyLibraryScript(
          currentScripts.find(function (s) {
            return s.id === scriptId;
          })
        )) {
          promptWebPaidUpgrade(WEB_PAID_FEATURE_COPY.editScript);
          return;
        }
        openMediaPicker({
          kind: "script",
          id: scriptId,
          field: field,
        });
      });
    });
  }

  function updateScriptMediaSettings(scriptId, patch) {
    if (!currentUser || !scriptId || !patch) return;
    scriptCollection(currentUser.uid)
      .doc(scriptId)
      .set(
        {
          updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
          ...(patch || {}),
        },
        { merge: true }
      )
      .then(function () {
        var hadAudio = false;
        if (scriptId && currentScripts && currentScripts.length) {
          var sc = currentScripts.find(function (x) {
            return x.id === scriptId;
          });
          hadAudio = !!(sc && sc.audioURL && String(sc.audioURL).trim());
        }
        if (hadAudio && (patch.voiceID || patch.backgroundID)) {
          setMessage(
            "Listen settings updated. If you changed the script text, voice, or background, tap Generate to refresh your audio.",
            "success"
          );
        } else {
          setMessage("Script audio settings updated.", "success");
        }
      })
      .catch(function (e) {
        setMessage(e.message || "Could not update script settings.", "error");
      });
  }

  function openMediaPicker(target) {
    stopListenMixPreview();
    mediaPickerTarget = target || null;
    if (
      mediaPickerTarget &&
      mediaPickerTarget.kind === "account-default" &&
      !requireWebPaidTier(WEB_PAID_FEATURE_COPY.setDefault)
    ) {
      mediaPickerTarget = null;
      return;
    }
    var backdrop = document.getElementById("media-picker-backdrop");
    var title = document.getElementById("media-picker-title");
    var subtitle = document.getElementById("media-picker-subtitle");
    var list = document.getElementById("media-picker-list");
    var searchInput = document.getElementById("media-picker-search");
    if (!backdrop || !title || !subtitle || !list || !searchInput || !mediaPickerTarget) return;
    var modal = document.getElementById("media-picker-modal");

    var isVoice = mediaPickerTarget.field === "voice";
    var options = isVoice ? allVoiceOptionsForSelection() : allBackgroundTracksForPicker();
    var currentValue = "";
    if (mediaPickerTarget.kind === "script") {
      var script = currentScripts.find(function (s) {
        return s.id === mediaPickerTarget.id;
      });
      if (!script) return;
      currentValue = isVoice
        ? (script.voiceID || "").trim() || selectedVoiceId
        : (script.backgroundID || "").trim() || selectedBackgroundId;
      title.textContent = isVoice ? "Select Voice" : "Select Background";
      subtitle.textContent = script.title || "Script";
    } else if (mediaPickerTarget.kind === "premade") {
      var premade = currentPremade.find(function (p) {
        return p.id === mediaPickerTarget.id;
      });
      if (!premade) return;
      currentValue = isVoice
        ? premadeVoiceOverrideById[premade.id] || selectedVoiceId
        : premadeBackgroundOverrideById[premade.id] || selectedBackgroundId;
      title.textContent = isVoice ? "Select Voice Override" : "Select Background Override";
      subtitle.textContent = premade.title || "Premade";
    } else if (mediaPickerTarget.kind === "account-default") {
      currentValue = isVoice ? selectedVoiceId : selectedBackgroundId;
      title.textContent = isVoice ? "Default Voice" : "Default Background";
      subtitle.textContent =
        "Saved to your account — used for new scripts and when a script has no voice or background set.";
    } else if (mediaPickerTarget.kind === "workshop") {
      if (!scriptWorkshopDraft) return;
      currentValue = isVoice
        ? (scriptWorkshopDraft.voiceID || "").trim()
        : (scriptWorkshopDraft.backgroundID || "").trim();
      title.textContent = isVoice ? "Select Voice" : "Select Background";
      subtitle.textContent = (scriptWorkshopDraft.title || "").trim() || "Script";
    } else {
      return;
    }

  function recommendedOptionIDs(kind, categoryID, voiceOptions) {
      if (kind === "voice") {
        var preferred = ["lnieQLGTodpbhjpZtg1k", "YZHSTqsq1isdXNsFLzBw"];
        var existing = {};
        (voiceOptions || []).forEach(function (v) {
          existing[v.id] = true;
        });
        var out = preferred.filter(function (id) {
          return existing[id];
        });
        (currentClonedVoices || []).slice(0, 2).forEach(function (v) {
          if (v && v.id && out.indexOf(v.id) < 0) out.push(v.id);
        });
        return out;
      }
      var defaults = ["bg-none"];
      var freeDefaults =
        typeof FocusShiftLegacyBackgrounds !== "undefined" ? FocusShiftLegacyBackgrounds.freeDefaults : null;
      if (freeDefaults) {
        defaults.push(freeDefaults.rain, freeDefaults.piano, freeDefaults.meditation);
      } else {
        defaults.push(
          "bg-cloud-0198adfc-6073-4b2f-a98c-56a8d59a306a",
          "bg-cloud-918c480a-0cce-4bf7-8531-355ed3e4b52a",
          "bg-cloud-aaa7ffdc-a75f-4aba-b4f9-2e33824d53a8"
        );
      }
      var candidates = defaults.slice();
      if (categoryID && CATEGORY_MEDIA_RECOMMENDATIONS[categoryID] && CATEGORY_MEDIA_RECOMMENDATIONS[categoryID].backgroundID) {
        candidates.unshift(canonicalBackgroundId(CATEGORY_MEDIA_RECOMMENDATIONS[categoryID].backgroundID));
      }
      var seen = {};
      return candidates
        .filter(function (id) {
          var canonical = canonicalBackgroundId(id);
          if (!canonical || seen[canonical]) return false;
          seen[canonical] = true;
          if (canonical === "bg-none") return true;
          return !!backgroundEntryById(canonical);
        })
        .slice(0, 4);
    }

    var activeCategoryID = null;
    if (mediaPickerTarget.kind === "script") {
      var categoryScript = currentScripts.find(function (s) {
        return s.id === mediaPickerTarget.id;
      });
      activeCategoryID = categoryScript && categoryScript.categoryID ? categoryScript.categoryID : null;
    } else if (mediaPickerTarget.kind === "premade") {
      var categoryPremade = currentPremade.find(function (p) {
        return p.id === mediaPickerTarget.id;
      });
      activeCategoryID = categoryPremade && categoryPremade.categoryID ? categoryPremade.categoryID : null;
    }

    function optionRowHtml(opt, selected, previewKind, showCategoryHint) {
      var isBgPreview = previewKind === "background" && isBackgroundPreviewing(opt.id);
      var categoryHint = showCategoryHint ? pickerBackgroundCategoryHint(opt) : "";
      var labelInner = categoryHint
        ? '<span class="app-picker-option-label"><span class="app-picker-option-name">' +
          escapeHtml(opt.name) +
          '</span><span class="app-picker-option-meta">' +
          escapeHtml(categoryHint) +
          "</span></span>"
        : "<span>" + escapeHtml(opt.name) + "</span>";
      var mainBtn =
        '<button type="button" class="app-picker-option' +
        (selected ? " is-selected" : "") +
        '" data-media-option="' +
        escapeHtml(opt.id) +
        '">' +
        labelInner +
        '<span class="app-picker-check" aria-hidden="true">' +
        (selected ? "✓" : "") +
        "</span>" +
        "</button>";
      if (previewKind === "background" && backgroundRowCanPreview(opt)) {
        return (
          '<div class="app-picker-option-row">' +
          mainBtn +
          pickerBackgroundPreviewBtnHtml(opt.id, isBgPreview) +
          "</div>"
        );
      }
      if (previewKind === "voice" && voiceRowCanPreview(opt)) {
        return (
          '<div class="app-picker-option-row">' +
          mainBtn +
          pickerVoicePreviewBtnHtml(opt.id, isVoicePreviewing(opt.id)) +
          "</div>"
        );
      }
      return mainBtn;
    }

    function sectionHtml(titleText, items, selectedID, showCategoryHint, previewKind) {
      if (!items.length) return "";
      return (
        '<div class="app-picker-group">' +
        '<p class="app-picker-group-title">' +
        escapeHtml(titleText) +
        "</p>" +
        items
          .map(function (opt) {
            return optionRowHtml(opt, opt.id === selectedID, previewKind, !!showCategoryHint);
          })
          .join("") +
        "</div>"
      );
    }

    function renderPickerOptions(filterText) {
      var q = (filterText || "").trim().toLowerCase();
      var filtered = options.filter(function (opt) {
        if (!q) return true;
        var name = (opt.name || "").toLowerCase();
        var id = (opt.id || "").toLowerCase();
        var cat = (opt.categoryID || "").toLowerCase();
        var catName = !isVoice ? pickerBackgroundCategoryHint(opt).toLowerCase() : "";
        return name.indexOf(q) >= 0 || id.indexOf(q) >= 0 || cat.indexOf(q) >= 0 || catName.indexOf(q) >= 0;
      });
      if (!filtered.length) {
        list.innerHTML = '<p class="app-muted">No results found.</p>';
        bindPickerOptionClicks();
        updateMediaPickerCategoryExpandToggleUi(isVoice, !!q);
        return;
      }

      var html = "";
      if (isVoice) {
        html = filtered
          .map(function (opt) {
            return optionRowHtml(opt, opt.id === currentValue, "voice", false);
          })
          .join("");
      } else if (q) {
        html = sectionHtml("Results", filtered, currentValue, true, "background");
      } else {
        var suggestedIds = recommendedOptionIDs("background", activeCategoryID, []);
        var suggested = options.filter(function (opt) {
          if (opt.id === "bg-none") return false;
          if (opt.id === currentValue) return false;
          return suggestedIds.indexOf(opt.id) >= 0;
        });
        var pinnedIds = {};
        pinnedIds["bg-none"] = true;
        suggested.forEach(function (opt) {
          pinnedIds[opt.id] = true;
        });
        if (suggested.length) {
          html += '<div class="app-picker-group media-picker-suggested-group">';
          html += '<p class="app-picker-group-title">Suggested for this script</p>';
          suggested.slice(0, 3).forEach(function (opt) {
            html += optionRowHtml(opt, opt.id === currentValue, "background", false);
          });
          html += "</div>";
        }
        var noneItem = options.find(function (opt) {
          return opt.id === "bg-none";
        });
        if (noneItem) {
          html += '<div class="media-picker-quick-row">';
          html += optionRowHtml(noneItem, noneItem.id === currentValue, "background", false);
          html += "</div>";
        }
        var categorizedItems = options.filter(function (opt) {
          return !pinnedIds[opt.id];
        });
        html += backgroundPickerCategorySectionsHtml(categorizedItems, currentValue, function (opt, selected) {
          return optionRowHtml(opt, selected, "background", false);
        });
      }
      list.innerHTML = html;
      bindPickerOptionClicks();
      updateMediaPickerCategoryExpandToggleUi(isVoice, !!q);
    }

    function bindPickerOptionClicks() {
      list.querySelectorAll("[data-bg-picker-category-toggle]").forEach(function (toggleBtn) {
        toggleBtn.addEventListener("click", function (ev) {
          ev.preventDefault();
          var categoryKey = toggleBtn.getAttribute("data-bg-picker-category-toggle");
          if (!categoryKey) return;
          mediaPickerBgCategoryOpen[categoryKey] = !mediaPickerBgCategoryIsOpen(categoryKey);
          renderPickerOptions(searchInput.value || "");
        });
      });
      list.querySelectorAll("[data-preview-background]").forEach(function (pv) {
        pv.addEventListener("click", function (ev) {
          ev.preventDefault();
          ev.stopPropagation();
          var bid = pv.getAttribute("data-preview-background");
          previewBackgroundById(bid, function (msg) {
            setMediaPickerMessage(msg, "error");
          }).then(function () {
            renderPickerOptions(searchInput.value || "");
          });
        });
      });
      list.querySelectorAll("[data-preview-voice]").forEach(function (pv) {
        pv.addEventListener("click", function (ev) {
          ev.preventDefault();
          ev.stopPropagation();
          var voiceId = pv.getAttribute("data-preview-voice");
          previewVoiceById(voiceId, function (msg) {
            setMediaPickerMessage(msg, "error");
          }).then(function () {
            renderPickerOptions(searchInput.value || "");
          });
        });
      });
      list.querySelectorAll("[data-media-option]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var selectedID = btn.getAttribute("data-media-option");
          if (!selectedID || !mediaPickerTarget) return;
          if (mediaPickerTarget.field === "voice" && !isWebVoiceAvailableForGeneration(selectedID)) {
            promptWebPaidUpgrade(webGenerationGateMessage("voice"));
            return;
          }
          if (mediaPickerTarget.field === "background" && !isWebBackgroundAvailableForGeneration(selectedID)) {
            promptWebPaidUpgrade(webGenerationGateMessage("background"));
            return;
          }
          if (mediaPickerTarget.kind === "account-default") {
            var accField = mediaPickerTarget.field;
            if (accField === "voice") {
              selectedVoiceId = selectedID;
            } else {
              selectedBackgroundId = selectedID;
            }
            saveUserDefaults()
              .then(function () {
                syncAccountDefaultMediaLabels();
                renderVoices();
                renderAudioPage();
                renderScripts(currentScripts);
                setAccountMessage(
                  accField === "voice" ? "Default voice saved." : "Default background saved.",
                  "success"
                );
              })
              .catch(function (e) {
                setAccountMessage(e.message || "Could not save defaults.", "error");
              });
            closeMediaPicker();
            return;
          }
          if (mediaPickerTarget.kind === "script") {
            var patch = mediaPickerTarget.field === "voice" ? { voiceID: selectedID } : { backgroundID: selectedID };
            updateScriptMediaSettings(mediaPickerTarget.id, patch);
            closeMediaPicker();
            return;
          }
          if (mediaPickerTarget.kind === "workshop") {
            if (!scriptWorkshopDraft) return;
            if (mediaPickerTarget.field === "voice") {
              scriptWorkshopDraft.voiceID = selectedID;
            } else {
              scriptWorkshopDraft.backgroundID = selectedID;
            }
            renderScriptWorkshop();
            closeMediaPicker();
            return;
          }
          if (mediaPickerTarget.kind !== "premade") return;
          if (mediaPickerTarget.field === "voice") {
            premadeVoiceOverrideById[mediaPickerTarget.id] = selectedID;
          } else {
            premadeBackgroundOverrideById[mediaPickerTarget.id] = selectedID;
          }
          renderPremade();
          closeMediaPicker();
        });
      });
    }

    searchInput.value = "";
    searchInput.placeholder = isVoice ? "Search voices…" : "Search backgrounds or categories…";
    searchInput.oninput = function () {
      renderPickerOptions(searchInput.value || "");
    };
    mediaPickerSearchOpen = false;
    mediaPickerBgCategoryOpen = {};
    syncMediaPickerSearchUi(false);
    backdrop.classList.toggle("is-background-picker", !isVoice);
    if (modal) {
      modal.classList.toggle("media-picker-modal--background", !isVoice);
      modal.classList.toggle("media-picker-modal--voice", isVoice);
    }
    list.classList.toggle("media-picker-list--backgrounds", !isVoice);
    list.classList.toggle("media-picker-list--voices", isVoice);
    mediaPickerRerender = function () {
      renderPickerOptions(searchInput.value || "");
    };
    renderPickerOptions("");
    setMediaPickerMessage("", "");
    backdrop.hidden = false;
  }

  function closeMediaPicker() {
    stopBackgroundPreview();
    if (activeVoicePreviewId && activeAudio && !activeAudioScriptId) {
      stopActiveAudio(false);
    }
    var backdrop = document.getElementById("media-picker-backdrop");
    var modal = document.getElementById("media-picker-modal");
    var list = document.getElementById("media-picker-list");
    if (backdrop) {
      backdrop.hidden = true;
      backdrop.classList.remove("is-background-picker");
    }
    if (modal) {
      modal.classList.remove("media-picker-modal--background");
      modal.classList.remove("media-picker-modal--voice");
    }
    if (list) {
      list.classList.remove("media-picker-list--backgrounds");
      list.classList.remove("media-picker-list--voices");
    }
    mediaPickerTarget = null;
    mediaPickerRerender = null;
    mediaPickerSearchOpen = false;
    mediaPickerBgCategoryOpen = {};
    mediaPickerBgCategoryKeys = [];
    syncMediaPickerSearchUi(false);
    setMediaPickerMessage("", "");
  }

  function rerenderMyLibraryCardsIfNeeded() {
    if (activeAdminTab !== "library") return;
    if (activeLibraryTab === "my-library" && currentScripts.length) {
      renderScripts(currentScripts);
    } else if (activeLibraryTab === "app-library") {
      renderPremade();
    }
  }

  function myLibraryEmptyStateHtml() {
    var awaitingFinish = shouldOfferWebFinishResume();
    var canCreate = canWebStartAiTaste();
    var primaryLabel = awaitingFinish
      ? "Continue finishing your free audio"
      : canCreate
        ? "Create my affirmation audio"
        : "Upgrade to create my audio";
    var heading = awaitingFinish
      ? "Your free script is ready to finish"
      : "Create your first personalized affirmation audio";
    var body = awaitingFinish
      ? "Your free script was generated, but it wasn’t finished into audio yet. Tap below to restore it, pick a voice, and generate your one free audio."
      : "Answer a few questions and we’ll build a script for you — then turn it into audio you can listen to on repeat.";
    return (
      '<div class="app-empty-hint library-empty-create" style="padding:1.1rem 1rem;">' +
      '  <strong style="display:block;font-size:1.05rem;margin-bottom:0.35rem;">' +
      escapeHtml(heading) +
      "</strong>" +
      '  <p style="margin:0 0 0.85rem;">' +
      escapeHtml(body) +
      "</p>" +
      '  <div style="display:flex;flex-wrap:wrap;gap:0.55rem;align-items:center;">' +
      '    <button type="button" class="app-btn app-btn-primary" id="btn-my-library-empty-create">' +
      escapeHtml(primaryLabel) +
      "</button>" +
      '    <button type="button" class="app-btn" id="btn-my-library-empty-browse">Browse sample audio in App Library</button>' +
      "  </div>" +
      "</div>"
    );
  }

  function bindMyLibraryEmptyStateActions() {
    var createBtn = document.getElementById("btn-my-library-empty-create");
    if (createBtn) {
      createBtn.addEventListener("click", function () {
        startPersonalizedCreateFromLibrary();
      });
    }
    var browseBtn = document.getElementById("btn-my-library-empty-browse");
    if (browseBtn) {
      browseBtn.addEventListener("click", function () {
        activeLibraryTab = "app-library";
        try {
          localStorage.setItem(PREF_LIBRARY_SUB_KEY, "app-library");
        } catch (_e) {}
        renderLibrarySubtab();
        renderPremade();
      });
    }
  }

  function startPersonalizedCreateFromLibrary() {
    if (shouldOfferWebFinishResume()) {
      resumeFinishFirstAudioFromLibrary();
      return;
    }
    if (!requireWebCreateOrTaste()) return;
    var displayName = (currentUser && currentUser.displayName) || "";
    homeDeepenState = null;
    homeClarifyFlow = null;
    listenModeForCurrentAnswers = null;
    selectedCreatePath = "full";
    resetQuickStartAnswers();
    setAdminTab("home");
    setHomeFlowStep("path", displayName);
  }

  function freeAppLibrarySamplesBannerHtml() {
    if (isWebPaidTierForAI()) return "";
    var canCreate = canWebStartAiTaste();
    return (
      '<div class="app-empty-hint library-samples-banner" style="margin:0 0 0.85rem;padding:0.75rem 0.85rem;">' +
      "  <strong>Short listens</strong>" +
      '  <p style="margin:0.3rem 0 0.55rem;">' +
      (canCreate
        ? "Play these anytime. When you want one about your life, try your free personalized audio."
        : "Play these anytime. Upgrade to create more affirmation audio personalized to you.") +
      "</p>" +
      '  <button type="button" class="app-btn app-btn-primary" id="btn-app-library-samples-upgrade" style="font-size:0.88rem;">' +
      (canCreate ? "Try my free personalized audio" : "Upgrade to create yours") +
      "</button>" +
      "</div>"
    );
  }

  function bindFreeAppLibrarySamplesBanner() {
    var btn = document.getElementById("btn-app-library-samples-upgrade");
    if (!btn) return;
    btn.addEventListener("click", function () {
      if (canWebStartAiTaste()) {
        startPersonalizedCreateFromLibrary();
        return;
      }
      setMessage("Starter and Creator unlock more personalized scripts and voice cloning.", "info");
      openAccountModal();
    });
  }

  function renderScripts(scripts, scrollScriptIdIntoView) {
    var list = document.getElementById("scripts-list");
    if (!list) return;
    captureInlineScriptDraftsFromDom();
    bindScriptListFormattingToggle();
    bindScriptListInlineEditorInput();
    var displayScripts = scripts;
    if (scripts === currentScripts && activeLibraryTab === "my-library") {
      displayScripts = filteredScriptsForDisplay(scripts);
    }
    if (!displayScripts.length) {
      if (scripts.length && normalizeSectionSearchQuery(sectionSearchQuery.library) && activeLibraryTab === "my-library") {
        list.innerHTML = '<div class="app-empty-hint">No scripts match your search.</div>';
      } else {
        list.innerHTML = myLibraryEmptyStateHtml();
        bindMyLibraryEmptyStateActions();
      }
      updateLibraryExpandAllToggleUi();
      return;
    }
    var gen = ++scriptsRenderGeneration;
    Promise.all(
      displayScripts.map(function (s) {
        return scriptContentSha256Hex(scriptDigestSourceForScriptCard(s));
      })
    ).then(function (hashes) {
      if (gen !== scriptsRenderGeneration) return;
      list.innerHTML = displayScripts
        .map(function (s, i) {
          return scriptCardHtml(s, hashes[i]);
        })
        .join("");
      bindScriptCardActions(displayScripts);
      updateLibraryExpandAllToggleUi();
      if (scrollScriptIdIntoView) {
        var sid = scrollScriptIdIntoView;
        requestAnimationFrame(function () {
          var found = null;
          var nc = list.querySelectorAll(".library-script-card");
          for (var j = 0; j < nc.length; j++) {
            if (nc[j].getAttribute("data-script-id") === sid) {
              found = nc[j];
              break;
            }
          }
          if (found) {
            try {
              found.scrollIntoView({ block: "nearest", behavior: "smooth" });
            } catch (_e) {
              found.scrollIntoView({ block: "nearest" });
            }
          }
        });
      }
    });
  }

  function openInlineScriptEditorForScript(scriptId, isNewDraft) {
    if (!scriptId) return;
    closeEditor();
    activeLibraryTab = "my-library";
    setAdminTab("library");
    setScriptControlsExpanded(scriptId, true);
    openScriptWorkshop(scriptId, !!isNewDraft);
  }

  function createBlankScriptAndOpenEditor() {
    if (!currentUser) return;
    var title = uniqueScriptTitle("New Script");
    var docRef = scriptCollection(currentUser.uid).doc();
    var now = firebase.firestore.Timestamp.now();
    setMessage("", "");
    showScriptWorkOverlay({
      title: "Creating script...",
      detail: "Saving to your library.",
      allowBackground: false,
    });
    scriptCollection(currentUser.uid)
      .doc(docRef.id)
      .set({
        title: title,
        text: "",
        createdAt: now,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
        audioURL: "",
        backgroundID: selectedBackgroundId,
        voiceID: selectedVoiceId,
        audioCreatedAt: null,
        categoryID: "",
      })
      .then(function () {
        if (
          !currentScripts.some(function (s) {
            return s.id === docRef.id;
          })
        ) {
          currentScripts = [
            {
              id: docRef.id,
              title: title,
              text: "",
              audioURL: "",
              voiceID: selectedVoiceId,
              backgroundID: selectedBackgroundId,
              categoryID: "",
              createdAt: now,
              updatedAt: null,
              audioCreatedAt: null,
              audioContentHash: "",
              audioVoiceID: "",
              audioBackgroundID: "",
            },
          ].concat(currentScripts);
          updateTabCounts();
        }
        setMessage("New script created — tap Edit to customize.", "success");
        openInlineScriptEditorForScript(docRef.id, true);
      })
      .catch(function (e) {
        setMessage(e.message || "Could not create script.", "error");
      })
      .finally(function () {
        stopScriptWorkOverlay();
      });
  }


  function closeEditor() {
    isEditing = false;
    editingScriptId = null;
    var editor = document.getElementById("script-editor");
    if (editor) editor.innerHTML = "";
  }

  function saveScriptFromEditor(existingScript) {
    if (!currentUser) return;
    var titleInput = document.getElementById("script-title");
    var textInput = document.getElementById("script-text");
    var title = (titleInput && titleInput.value ? titleInput.value : "").trim();
    var text = (textInput && textInput.value ? textInput.value : "").trim();
    if (!title || !text) {
      setMessage("Title and script text are required.", "error");
      return;
    }

    setMessage("Saving...", "");
    var uid = currentUser.uid;
    if (isEditing && editingScriptId) {
      scriptCollection(uid)
        .doc(editingScriptId)
        .set(
          {
            title: title,
            text: text,
            updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
          },
          { merge: true }
        )
        .then(function () {
          setMessage("Script updated.", "success");
          closeEditor();
        })
        .catch(function (e) {
          setMessage(e.message || "Could not update script.", "error");
        });
      return;
    }

    var docRef = scriptCollection(uid).doc();
    scriptCollection(uid)
      .doc(docRef.id)
      .set({
        title: title,
        text: text,
        createdAt: firebase.firestore.Timestamp.now(),
        updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
        audioURL: "",
        backgroundID: selectedBackgroundId,
        voiceID: selectedVoiceId,
        audioCreatedAt: null,
        categoryID: "",
      })
      .then(function () {
        setMessage("Script created.", "success");
        closeEditor();
        openInlineScriptEditorForScript(docRef.id);
      })
      .catch(function (e) {
        setMessage(e.message || "Could not create script.", "error");
      });
  }

  function libraryRemovalMessage(script, removed) {
    var name = (script && script.title && String(script.title).trim()) || "";
    var label = name ? '"' + name + '"' : "This item";
    var verb = removed ? "removed" : "deleted";
    return label + " has been " + verb + " from your library.";
  }

  function deleteScript(script) {
    if (!currentUser) return;
    if (scriptIsSharedListenOnly(script)) {
      var token = script.sharedFrom && script.sharedFrom.shareToken;
      if (!token) return;
      var okShared = window.confirm(
        'Remove "' + (script.title || "Shared audio") + '" from your library? This does not affect the sender’s copy.'
      );
      if (!okShared) return;
      setMessage("Removing shared audio…", "");
      db.collection("users")
        .doc(currentUser.uid)
        .collection("incomingSharedScripts")
        .doc(token)
        .delete()
        .then(function () {
          setMessage(libraryRemovalMessage(script, true), "success");
        })
        .catch(function (e) {
          setMessage(e.message || "Could not remove shared audio.", "error");
        });
      return;
    }
    var ok = window.confirm('Delete "' + (script.title || "Untitled Script") + '"?');
    if (!ok) return;
    setMessage("Deleting...", "");
    var uid = currentUser.uid;
    var scriptId = script.id;
    if (editingScriptId === scriptId) closeEditor();
    // Free scripts live in localStorage. After the account becomes paid the open
    // page still shows that copy, so a Firestore-only delete leaves the card up.
    deleteFreeLocalScript(uid, scriptId);
    var cloudDelete = scriptCollection(uid).doc(scriptId).delete();
    if (isWebFreeTier()) {
      setMessage(libraryRemovalMessage(script, false), "success");
      cloudDelete.catch(function () {});
      return;
    }
    cloudDelete
      .then(function () {
        setMessage(libraryRemovalMessage(script, false), "success");
      })
      .catch(function (e) {
        setMessage(e.message || "Could not delete script.", "error");
        subscribeScripts(uid);
      });
  }

  function stopActiveAudio(resetQueue) {
    stopListenMixPreview();
    if (typeof resetQueue === "undefined") resetQueue = true;
    if (activeAudio) {
      try {
        activeAudio.pause();
      } catch (_e) {}
    }
    teardownActiveAudioWebAudio();
    if (activePreviewBlobURL) {
      try {
        URL.revokeObjectURL(activePreviewBlobURL);
      } catch (_e2) {}
      activePreviewBlobURL = null;
    }
    activeAudio = null;
    activeAudioScriptId = null;
    activeVoicePreviewId = "";
    if (resetQueue) {
      activePlaylistQueue = [];
      activePlaylistIndex = -1;
      activePlaylistLoopForQueue = false;
      clearPlaylistTimer();
    }
    activeAudioTitle = "";
    updateMiniPlayer();
    refreshHomeDailySparkTransportIfVisible();
  }

  var freeOwnListenNotedKey = "";

  function postFreeOwnListen(scriptId) {
    if (!currentUser || !scriptId) return;
    currentUser.getIdToken().then(function (token) {
      return fetch(backendBaseURL() + "/api/usage/free-listen", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ scriptId: scriptId }),
      });
    }).catch(function () {});
  }

  /** One qualifying listen per own script per page load, after about eight seconds. */
  function watchFreeOwnListen(script) {
    if (!isWebFreeTier() || !script || script.isPremade || !activeAudio) return;
    var id = script.id;
    var day = new Date().toISOString().slice(0, 10);
    var key = id + ":" + day;
    if (freeOwnListenNotedKey === key) return;
    function onTime() {
      if (!activeAudio || activeAudioScriptId !== id) {
        if (activeAudio) activeAudio.removeEventListener("timeupdate", onTime);
        return;
      }
      if (activeAudio.currentTime < 8) return;
      activeAudio.removeEventListener("timeupdate", onTime);
      if (freeOwnListenNotedKey === key) return;
      freeOwnListenNotedKey = key;
      postFreeOwnListen(id);
    }
    activeAudio.addEventListener("timeupdate", onTime);
  }

  /** Fresh download URLs for shared listens. The link copied at share time can be refused. */
  var sharedAudioUrlCache = {};
  var playbackStartToken = 0;

  function resolvePlaybackAudioUrl(script) {
    var stored = script && script.audioURL ? String(script.audioURL).trim() : "";
    if (!stored) return Promise.resolve("");
    if (!scriptIsSharedListenOnly(script)) return Promise.resolve(stored);
    var cached = sharedAudioUrlCache[script.id];
    if (cached) return Promise.resolve(cached);
    if (typeof firebase.storage !== "function") return Promise.resolve(stored);
    var ref;
    try {
      ref = firebase.storage().refFromURL(stored);
    } catch (_e) {
      return Promise.resolve(stored);
    }
    return ref.getDownloadURL().then(function (fresh) {
      var url = fresh && String(fresh).trim();
      if (!url) return stored;
      sharedAudioUrlCache[script.id] = url;
      return url;
    }).catch(function () {
      return stored;
    });
  }

  function beginScriptAudioPlayback(script, audioURL) {
    stopActiveAudio();
    reportCatalogStorageCostFromUrl(audioURL, script.isPremade ? "premade_play" : "user_audio_play");
    assignActiveAudioFromUrl(audioURL, false);
    activeAudioScriptId = script.id;
    activeAudioTitle = script.title || "Audio";
    bindAudioLifecycle();
    return playActiveAudioElementWithNativeFallback(audioURL, bindAudioLifecycle).then(function () {
      updateMiniPlayer();
      rerenderMyLibraryCardsIfNeeded();
      refreshHomeDailySparkTransportIfVisible();
      recordWebListen(activeAudioTitle, audioURL);
      watchFreeOwnListen(script);
    });
  }

  function togglePlayScriptAudio(script) {
    var audioURL = script.audioURL && String(script.audioURL).trim();
    if (!audioURL) {
      setMessage("No audio yet for this script.", "error");
      return;
    }
    if (activeAudioScriptId === script.id && activeAudio) {
      if (activeAudio.paused) {
        playActiveAudioElement().catch(function () {
          reportClientError("Could not play audio in browser.", "playback", {
            script_id: script.id,
          });
          setMessage("Could not play audio in browser.", "error");
        });
      } else {
        activeAudio.pause();
      }
      updateMiniPlayer();
      rerenderMyLibraryCardsIfNeeded();
      refreshHomeDailySparkTransportIfVisible();
      return;
    }

    var token = ++playbackStartToken;
    resolvePlaybackAudioUrl(script).then(function (url) {
      if (token !== playbackStartToken) return;
      return beginScriptAudioPlayback(script, url || audioURL);
    }).catch(function () {
      if (token !== playbackStartToken) return;
      reportClientError("Could not play audio in browser.", "playback", {
        script_id: script.id,
      });
      setMessage("Could not play audio in browser.", "error");
      stopActiveAudio();
      rerenderMyLibraryCardsIfNeeded();
      refreshHomeDailySparkTransportIfVisible();
    });
  }

  function playQueueAt(index) {
    if (!activePlaylistQueue.length) return;
    if (index < 0 || index >= activePlaylistQueue.length) {
      if (activePlaylistLoopForQueue && activePlaylistQueue.length && index >= activePlaylistQueue.length) {
        playQueueAt(0);
        return;
      }
      stopActiveAudio();
      renderSelectedPlaylistDetail();
      renderScripts(currentScripts);
      return;
    }
    var script = activePlaylistQueue[index];
    var storedURL = script.audioURL && String(script.audioURL).trim();
    if (!storedURL) {
      var nextIx = index + 1;
      if (nextIx >= activePlaylistQueue.length && activePlaylistLoopForQueue) {
        nextIx = 0;
      }
      playQueueAt(nextIx);
      return;
    }
    var token = ++playbackStartToken;
    resolvePlaybackAudioUrl(script).then(function (url) {
      if (token !== playbackStartToken) return;
      if (!activePlaylistQueue.length) return;
      var audioURL = url || storedURL;
      stopActiveAudio(false);
      activePlaylistIndex = index;
      activeAudioScriptId = script.id;
      reportCatalogStorageCostFromUrl(audioURL, script.isPremade ? "premade_play" : "user_audio_play");
      assignActiveAudioFromUrl(audioURL);
      activeAudioTitle = script.title || "Playlist audio";
      function bindQueueEnded() {
        bindAudioLifecycle(function () {
          var next = activePlaylistIndex + 1;
          if (next >= activePlaylistQueue.length) {
            if (activePlaylistLoopForQueue && activePlaylistQueue.length) {
              playQueueAt(0);
            } else {
              stopActiveAudio();
              renderSelectedPlaylistDetail();
              renderScripts(currentScripts);
            }
          } else {
            playQueueAt(next);
          }
        });
      }
      bindQueueEnded();
      return playActiveAudioElementWithNativeFallback(audioURL, bindQueueEnded)
        .then(function () {
          updateMiniPlayer();
          renderSelectedPlaylistDetail();
          renderScripts(currentScripts);
          recordWebListen(activeAudioTitle, audioURL);
          watchFreeOwnListen(script);
        });
    }).catch(function () {
      if (token !== playbackStartToken) return;
      setPlaylistsMessage("Could not play playlist audio in browser.", "error");
      stopActiveAudio();
      renderSelectedPlaylistDetail();
    });
  }

  function startPlaylistPlayback(playlist, startScriptId) {
    var scripts = resolvePlaylistScripts(playlist).filter(function (s) {
      return !!(s.audioURL && String(s.audioURL).trim());
    });
    if (!scripts.length) {
      setPlaylistsMessage("No playable audio in this playlist yet.", "error");
      return;
    }
    var ordered = scripts.slice();
    if (!!playlist.shuffle) {
      shuffleInPlace(ordered);
    }
    var start = 0;
    if (startScriptId) {
      var ix = ordered.findIndex(function (s) {
        return s.id === startScriptId;
      });
      if (ix >= 0) start = ix;
    }
    activePlaylistLoopForQueue = !!playlist.loop;
    activePlaylistQueue = ordered;
    playQueueAt(start);
  }

  function togglePlaylistTrackPlayback(playlist, scriptId) {
    if (!playlist || !scriptId) return;
    var scripts = resolvePlaylistScripts(playlist);
    var track = scripts.find(function (s) {
      return s.id === scriptId;
    });
    if (!track || !(track.audioURL && String(track.audioURL).trim())) return;
    var idSet = {};
    (playlist.scriptIDs || []).forEach(function (id) {
      idSet[id] = true;
    });
    var isPlayingThisQueue =
      activePlaylistQueue.length > 0 &&
      activePlaylistQueue.every(function (s) {
        return !!idSet[s.id];
      });
    if (isPlayingThisQueue && activeAudioScriptId === scriptId && activeAudio) {
      if (activeAudio.paused) {
        playActiveAudioElement().catch(function () {
          setPlaylistsMessage("Could not resume in browser.", "error");
        });
      } else {
        activeAudio.pause();
      }
      updateMiniPlayer();
      renderSelectedPlaylistDetail();
      renderScripts(currentScripts);
      return;
    }
    startPlaylistPlayback(playlist, scriptId);
  }

  function bindAudioLifecycle(onEnded) {
    if (!activeAudio) return;
    function onTransportStateChange() {
      updateMiniPlayer();
      rerenderMyLibraryCardsIfNeeded();
      refreshHomeDailySparkTransportIfVisible();
    }
    activeAudio.addEventListener("play", onTransportStateChange);
    activeAudio.addEventListener("pause", onTransportStateChange);
    activeAudio.addEventListener("timeupdate", updateMiniPlayer);
    activeAudio.addEventListener("loadedmetadata", updateMiniPlayer);
    activeAudio.addEventListener("ended", function () {
      considerFeltLikeMePrompt(activeAudioScriptId, activeAudioTitle);
      considerTrackPackPaywallAfterFirstListen(activeAudioScriptId);
      if (typeof onEnded === "function") {
        onEnded();
      } else {
        activeAudioScriptId = null;
        activeAudioTitle = "";
        activeAudio = null;
      }
      updateMiniPlayer();
      rerenderMyLibraryCardsIfNeeded();
      renderSelectedPlaylistDetail();
      refreshHomeDailySparkTransportIfVisible();
    });
  }

  function feltLikeMeStorageKey() {
    var uid = currentUser && currentUser.uid ? currentUser.uid : "";
    return uid ? "fs_feltLikeMePromptShown_" + uid : "";
  }

  function considerFeltLikeMePrompt(scriptId, title) {
    if (!currentUser || !scriptId) return;
    if (String(scriptId).indexOf("incoming_") === 0) return;
    var key = feltLikeMeStorageKey();
    if (!key) return;
    try {
      if (localStorage.getItem(key) === "1") return;
    } catch (_e) {
      return;
    }
    var script = (currentScripts || []).find(function (s) {
      return s && s.id === scriptId;
    });
    if (script && script.isPremade) return;
    setTimeout(function () {
      showFeltLikeMeDialog(scriptId, title || "");
    }, 600);
  }

  function markFeltLikeMeShown() {
    var key = feltLikeMeStorageKey();
    if (!key) return;
    try {
      localStorage.setItem(key, "1");
    } catch (_e2) {}
  }

  function showFeltLikeMeDialog(scriptId, title) {
    var existing = document.getElementById("felt-like-me-backdrop");
    if (existing) existing.remove();
    var backdrop = document.createElement("div");
    backdrop.id = "felt-like-me-backdrop";
    backdrop.className = "app-modal-backdrop";
    backdrop.setAttribute("aria-hidden", "false");
    backdrop.innerHTML =
      '<div class="app-modal" role="dialog" aria-modal="true" aria-labelledby="felt-like-me-title">' +
      '  <h3 id="felt-like-me-title" style="margin-top:0;">Felt like you?</h3>' +
      '  <p class="app-muted" style="margin:0 0 0.85rem;">Your first listen helps us improve personalization.</p>' +
      '  <div class="app-modal-actions" style="flex-direction:column;align-items:stretch;gap:0.45rem;">' +
      '    <button type="button" class="app-btn app-btn-primary" data-felt-rating="yes">Yes — felt like me</button>' +
      '    <button type="button" class="app-btn app-btn-primary" data-felt-rating="somewhat">Somewhat</button>' +
      '    <button type="button" class="app-btn app-btn-primary" data-felt-rating="no">Not really</button>' +
      '    <button type="button" class="app-btn" data-felt-rating="dismissed">Not now</button>' +
      "  </div>" +
      "</div>";
    document.body.appendChild(backdrop);
    lockAppBodyScroll();
    function closeDialog() {
      unlockAppBodyScroll();
      backdrop.remove();
    }
    backdrop.querySelectorAll("[data-felt-rating]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var rating = btn.getAttribute("data-felt-rating") || "dismissed";
        markFeltLikeMeShown();
        try {
          if (typeof firebase !== "undefined" && firebase.analytics) {
            firebase.analytics().logEvent("felt_like_me", {
              rating: rating,
              script_id: String(scriptId || "").slice(0, 64),
              title: String(title || "").slice(0, 80),
            });
          }
        } catch (_a) {}
        console.log("[Analytics] felt_like_me", rating, scriptId);
        closeDialog();
      });
    });
  }

  function formatTime(sec) {
    var s = Math.max(0, Math.floor(sec));
    var m = Math.floor(s / 60);
    var r = s % 60;
    return m + ":" + (r < 10 ? "0" : "") + r;
  }

  var MINI_PLAYER_PLAY_SVG =
    '<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';
  var MINI_PLAYER_PAUSE_SVG =
    '<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14"/><rect x="14" y="5" width="4" height="14"/></svg>';

  function syncMiniPlayerVolumeUi() {
    var volEl = document.getElementById("mini-player-volume");
    if (!volEl) return;
    var max = readPlaybackVolumeMax();
    volEl.max = String(max);
    volEl.step = max > 1 ? "0.04" : "0.02";
    if (document.activeElement !== volEl) {
      volEl.value = String(readPlaybackVolume());
    }
    volEl.title =
      max > 1
        ? "Volume — drag above 100% if a track is too quiet (Starter/Creator)"
        : "Volume";
  }

  function updateMiniPlayer() {
    var shell = document.getElementById("mini-player");
    if (!shell) return;
    shell.hidden = false;
    var titleEl = document.getElementById("mini-player-title");
    var toggleEl = document.getElementById("mini-player-toggle");
    var stopEl = document.getElementById("mini-player-stop");
    var iconWrap = toggleEl ? toggleEl.querySelector(".mini-player-toggle-icon") : null;
    var timeEl = document.getElementById("mini-player-time");
    syncMiniPlayerVolumeUi();
    if (!activeAudio) {
      shell.classList.add("mini-player-is-idle");
      if (titleEl) titleEl.textContent = "Nothing playing";
      if (toggleEl) {
        toggleEl.disabled = true;
        toggleEl.setAttribute("aria-label", "Play");
        if (iconWrap) iconWrap.innerHTML = MINI_PLAYER_PLAY_SVG;
      }
      if (stopEl) stopEl.disabled = true;
      if (timeEl) timeEl.textContent = "—";
      return;
    }
    shell.classList.remove("mini-player-is-idle");
    if (stopEl) stopEl.disabled = false;
    if (titleEl) titleEl.textContent = activeAudioTitle || "Now playing";
    if (toggleEl) {
      toggleEl.disabled = false;
      if (activeAudio.paused) {
        toggleEl.setAttribute("aria-label", "Play");
        if (iconWrap) iconWrap.innerHTML = MINI_PLAYER_PLAY_SVG;
      } else {
        toggleEl.setAttribute("aria-label", "Pause");
        if (iconWrap) iconWrap.innerHTML = MINI_PLAYER_PAUSE_SVG;
      }
    }
    if (timeEl) {
      var cur = formatTime(activeAudio.currentTime || 0);
      var d = activeAudio.duration;
      if (typeof d === "number" && isFinite(d) && d > 0) {
        timeEl.textContent = cur + " / " + formatTime(d);
      } else {
        timeEl.textContent = cur;
      }
    }
  }

  function backendGet(path, token) {
    return fetch(backendBaseURL() + path, {
      method: "GET",
      headers: {
        Authorization: "Bearer " + token,
      },
    }).then(function (resp) {
      return resp.text().then(function (text) {
        var json = null;
        if (text) {
          try {
            json = JSON.parse(text);
          } catch (_e) {
            json = null;
          }
        }
        if (!resp.ok) {
          throw new Error((json && json.error) || text || "Request failed (" + resp.status + ")");
        }
        if (json == null && text) {
          throw new Error("Could not parse JSON from server.");
        }
        return json != null ? json : {};
      });
    }).catch(function (err) {
      if (isNetworkFetchFailure(err)) {
        throw new Error(networkFetchErrorMessage("API"));
      }
      throw err;
    });
  }

  function backendRequest(path, token, body) {
    return fetch(backendBaseURL() + path, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + token,
      },
      body: JSON.stringify(body),
    }).then(function (resp) {
      return resp.text().then(function (text) {
        var json = null;
        if (text) {
          try {
            json = JSON.parse(text);
          } catch (_e) {
            json = null;
          }
        }
        if (!resp.ok) {
          throw new Error((json && json.error) || text || "Request failed (" + resp.status + ")");
        }
        if (json == null && text) {
          throw new Error("Could not parse JSON from server.");
        }
        return json != null ? json : {};
      });
    }).catch(function (err) {
      if (isNetworkFetchFailure(err)) {
        throw new Error(networkFetchErrorMessage("API"));
      }
      throw err;
    });
  }

  function postStripeCheckoutTier(tier, billingInterval) {
    if (!currentUser) return;
    if (guardWebBetaStripeCheckout()) return;
    setAccountMessage("Opening Stripe checkout…", "");
    currentUser
      .getIdToken(true)
      .then(function (token) {
        return backendRequest("/stripe/create-checkout-session", token, {
          tier: tier,
          billingInterval: billingInterval || "month",
        });
      })
      .then(function (json) {
        if (json && json.ok && json.url) {
          window.location.assign(json.url);
          return;
        }
        throw new Error((json && json.error) || "Checkout failed");
      })
      .catch(function (err) {
        setAccountMessage(err.message || "Could not start checkout.", "error");
      });
  }

  function postStripeTrackPackCheckout(packId) {
    if (!currentUser) return;
    if (guardWebBetaStripeCheckout()) return;
    setAccountMessage("Opening Stripe checkout for a track pack…", "");
    currentUser
      .getIdToken(true)
      .then(function (token) {
        return backendRequest("/stripe/create-track-pack-checkout-session", token, { packId: packId });
      })
      .then(function (json) {
        if (json && json.ok && json.url) {
          window.location.assign(json.url);
          return;
        }
        throw new Error((json && json.error) || "Checkout failed");
      })
      .catch(function (err) {
        setAccountMessage(err.message || "Could not start track pack checkout.", "error");
      });
  }

  function postStripeStepUpCheckout() {
    if (!currentUser) return;
    if (guardWebBetaStripeCheckout()) return;
    setAccountMessage("Opening Stripe checkout for usage add-on…", "");
    currentUser
      .getIdToken(true)
      .then(function (token) {
        return backendRequest("/stripe/create-stepup-checkout-session", token, {});
      })
      .then(function (json) {
        if (json && json.ok && json.url) {
          window.location.assign(json.url);
          return;
        }
        throw new Error((json && json.error) || "Checkout failed");
      })
      .catch(function (err) {
        setAccountMessage(err.message || "Could not start usage add-on checkout.", "error");
      });
  }

  function postStripeBillingPortal() {
    if (!currentUser) return;
    setAccountMessage("Opening Stripe billing portal…", "");
    currentUser
      .getIdToken(true)
      .then(function (token) {
        return backendRequest("/stripe/create-portal-session", token, {});
      })
      .then(function (json) {
        if (json && json.ok && json.url) {
          window.location.assign(json.url);
          return;
        }
        throw new Error((json && json.error) || "Billing portal failed");
      })
      .catch(function (err) {
        setAccountMessage(err.message || "Could not open billing portal.", "error");
      });
  }

  function handleStripeAndAccountQueryParams() {
    try {
      var params = new URLSearchParams(window.location.search || "");
      var changed = false;

      var stripeCheckout = params.get("stripe_checkout");
      if (
        stripeCheckout === "success" ||
        stripeCheckout === "cancel" ||
        stripeCheckout === "stepup_success" ||
        stripeCheckout === "stepup_cancel"
      ) {
        params.delete("stripe_checkout");
        changed = true;
        if (stripeCheckout === "success") {
          setMessage(
            "Stripe checkout finished. Your plan updates when the webhook runs (usually within a minute). Refresh if quotas do not change.",
            "success"
          );
        } else if (stripeCheckout === "stepup_success") {
          setMessage(
            "Usage add-on payment received. Your word and TTS limits should increase within a minute.",
            "success"
          );
          showAppBanner(
            "Usage add-on purchased",
            "Refresh Account → Usage if your limits do not update right away.",
            "success"
          );
          refreshAccountInsightsFromCloud();
        } else if (stripeCheckout === "stepup_cancel") {
          setMessage("Usage add-on checkout was canceled — no charge.", "");
        } else {
          setMessage("Checkout was canceled — no billing changes.", "");
        }
      }

      var portalReturn = params.get("stripe_portal");
      if (portalReturn === "return") {
        params.delete("stripe_portal");
        changed = true;
        setMessage("Billing portal closed. Your plan may take a moment to update.", "success");
        if (currentUser) {
          db.collection("users")
            .doc(currentUser.uid)
            .get()
            .then(function (snap) {
              currentUserProfile = snap.exists ? snap.data() || {} : currentUserProfile;
              syncAccountSubscriptionHeadline();
            })
            .catch(function () {});
        }
      }

      var openParam = params.get("open");
      if (openParam === "account") {
        params.delete("open");
        changed = true;
        setTimeout(function () {
          openAccountModal();
          setAccountModalTab("settings");
        }, 0);
      }

      if (changed) {
        var qs = params.toString();
        var path = window.location.pathname + (qs ? "?" + qs : "") + (window.location.hash || "");
        window.history.replaceState({}, "", path);
      }
    } catch (_e) {}
  }

  function generateAudioForScript(script, options) {
    options = options || {};
    if (!currentUser) return;
    if (!requireWebGenerateOrTaste(WEB_PAID_FEATURE_COPY.generateTasteUsed)) return;
    if (scriptIsSharedListenOnly(script)) {
      setMessage("Shared audio is listen-only — playback uses the sender’s hosted file.", "info");
      return;
    }
    var text = (script.text || "").trim();
    if (!text) {
      setMessage("Script text is empty. Add text before generating audio.", "error");
      return;
    }
    var genGuard = validateScriptForAudioGeneration(script);
    if (genGuard) {
      setMessage(genGuard, "error");
      return;
    }
    if (options.skipHashCheck) {
      enqueueBackgroundAudioGeneration(script, { showStartingBanner: true });
      return;
    }
    scriptContentSha256Hex(scriptDigestSourceFromScript(script))
      .then(function (hex) {
        if (!shouldEnableGenerateFromHash(script, hex)) {
          setMessage("Audio already matches this script, voice, and background.", "");
          return;
        }
        enqueueBackgroundAudioGeneration(script, { showStartingBanner: true });
      })
      .catch(function (e) {
        setMessage((e && e.message) || "Could not verify script state.", "error");
      });
  }

  function importScriptAudioFromFile(file) {
    if (!currentUser || !file) return;
    if (!requireWebPaidTier(WEB_PAID_FEATURE_COPY.libraryImport)) return;
    if (typeof firebase.storage !== "function") {
      setMessage("Firebase Storage is not loaded. Refresh the page and try again.", "error");
      return;
    }
    var uid = currentUser.uid;
    var baseTitle = (file.name || "").replace(/\.[^/.]+$/, "").trim() || "Imported audio";
    var safe = (file.name || "audio").replace(/[^\w.\-]+/g, "_").slice(0, 80);
    if (!safe) safe = "import";
    var path = "users/" + uid + "/audios/web-import-" + Date.now() + "-" + safe;
    setMessage("Uploading imported audio...", "");
    var ref = firebase.storage().ref(path);
    ref
      .put(file, { contentType: file.type || "audio/mpeg" })
      .then(function (snap) {
        return snap.ref.getDownloadURL();
      })
      .then(function (url) {
        var vId = (selectedVoiceId || "").trim();
        var bId = (selectedBackgroundId || "").trim() || "bg-none";
        var docRef = scriptCollection(uid).doc();
        var newScript = {
          title: baseTitle.slice(0, 120),
          text: "",
          createdAt: firebase.firestore.Timestamp.now(),
          updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
          audioURL: url,
          voiceID: vId,
          backgroundID: bId,
          audioCreatedAt: firebase.firestore.FieldValue.serverTimestamp(),
          categoryID: "",
        };
        return docRef.set(newScript).then(function () {
          return scriptContentSha256Hex({
            text: "",
            voiceID: vId,
            backgroundID: bId,
          }).then(function (digest) {
            setStoredGeneratedHash(docRef.id, digest);
            return docRef.set({ audioContentHash: digest }, { merge: true });
          }).then(function () {
            setMessage('Imported "' + newScript.title + '" to My Library.', "success");
            closeLibraryCreateMenu();
          });
        });
      })
      .catch(function (e) {
        setMessage(e.message || "Could not import audio file.", "error");
      });
  }

  function deleteTempPremadeJobScript(jobScriptId) {
    if (!currentUser || !jobScriptId) return Promise.resolve();
    return scriptCollection(currentUser.uid)
      .doc(jobScriptId)
      .delete()
      .catch(function () {});
  }

  function generateAudioForPremade(premade) {
    if (!currentUser || !premade) return;
    if (!requireWebPaidTier(WEB_PAID_FEATURE_COPY.generate)) return;
    var text = resolvePremadeScriptText(premade).trim();
    if (!text) {
      setPremadeMessage("This premade has no script text to synthesize.", "error");
      return;
    }
    var jobScriptId = premadeJobScriptId(premade);
    scriptContentSha256Hex(premadeDigestSourceFromPremade(premade)).then(function (hex) {
      if (!shouldEnableGeneratePremadeFromHash(premade, hex)) {
        setPremadeMessage("Audio already matches this script text, voice, and background.", "");
        return;
      }
      setPremadeBusy(premade.id, true);
      showAudioGenerationOverlay(premade.title || "App Library");
      setPremadeMessage("", "");

      currentUser
        .getIdToken(true)
        .then(function (token) {
          var premadeVoiceId = resolvePremadeVoiceSelection(premade);
          var payload = {
            scriptId: jobScriptId,
            text: text,
            scriptTitle: premade.title || "Premade",
            voiceID: premadeVoiceId,
            backgroundID: resolvePremadeBackgroundSelection(premade) || "",
            createdAt:
              premade.createdAt && typeof premade.createdAt.toMillis === "function"
                ? premade.createdAt.toMillis() / 1000
                : Date.now() / 1000,
          };
          var premadeVs = voiceSettingsForAudioJob(premadeVoiceId);
          if (premadeVs) payload.voice_settings = premadeVs;
          return backendRequest("/audio-jobs", token, payload).then(function (json) {
            if (!json || json.ok !== true || !json.jobId) {
              throw new Error("Audio job did not return a job id.");
            }
            return { token: token, jobId: json.jobId };
          });
        })
        .then(function (ctx) {
          return waitForAudioJob(
            { id: jobScriptId, title: premade.title },
            ctx.jobId,
            String(resolvePremadeBackgroundSelection(premade) || "").trim(),
            ctx.token
          );
        })
        .then(function (result) {
          var vId = String(resolvePremadeVoiceSelection(premade) || "").trim();
          var bId = String(resolvePremadeBackgroundSelection(premade) || "").trim();
          var digestSource = {
            text: resolvePremadeScriptText(premade),
            voiceID: vId,
            backgroundID: bId,
          };
          return scriptContentSha256Hex(digestSource).then(function (digest) {
            return premadeCollection()
              .doc(premade.id)
              .set(
                {
                  audioURL: result.audioURL,
                  updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
                },
                { merge: true }
              )
              .then(function () {
                setStoredGeneratedHashPremade(premade.id, digest);
                return deleteTempPremadeJobScript(jobScriptId);
              })
              .then(function () {
                setPremadeMessage('Audio generated for "' + (premade.title || "Premade") + '".', "success");
              });
          });
        })
        .catch(function (e) {
          var msg = e.message || "Audio generation failed.";
          if (!handleQuotaLimitError(msg)) setPremadeMessage(msg, "error");
        })
        .finally(function () {
          setPremadeBusy(premade.id, false);
          stopAudioGenerationOverlay();
        });
    }).catch(function (e) {
      setPremadeMessage((e && e.message) || "Could not verify premade state.", "error");
    });
  }

  function waitForAudioJob(script, jobId, backgroundIdForMix, authToken) {
    return new Promise(function (resolve, reject) {
      var mixStarted = false;
      var timeout = setTimeout(function () {
        cleanup();
        reject(
          new Error(
            "Audio generation is taking longer than expected. The job may still finish — check your library in a moment, or try again with a shorter script."
          )
        );
      }, AUDIO_JOB_WAIT_MS);
      var unsub = db
        .collection("users")
        .doc(currentUser.uid)
        .collection("audioJobs")
        .doc(jobId)
        .onSnapshot(
          function (snap) {
            var data = (snap && snap.data()) || {};
            var status = data.status;
            if (!status) return;

            if (status === "failed") {
              cleanup();
              reject(new Error(parseBackendErrorMessage(data.error) || "Audio job failed."));
              return;
            }
            if (status === "awaiting_client_mix") {
              if (mixStarted) return;
              mixStarted = true;
              if (!authToken) {
                cleanup();
                reject(new Error("Not signed in — refresh and try again."));
                return;
              }
              var bgMix = (backgroundIdForMix && String(backgroundIdForMix).trim()) || "";
              if (!bgMix || bgMix === "bg-none") {
                cleanup();
                reject(new Error("Background mix was requested but no background is selected."));
                return;
              }
              finalizeAwaitingClientMix(currentUser.uid, script.id, jobId, bgMix, authToken)
                .then(function (url) {
                  return db
                    .collection("users")
                    .doc(currentUser.uid)
                    .collection("audioJobs")
                    .doc(jobId)
                    .set(
                      {
                        status: "completed",
                        finalDownloadURL: url,
                        persistentAudioURL: url,
                        updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
                      },
                      { merge: true }
                    )
                    .then(function () {
                      return url;
                    });
                })
                .then(function (url) {
                  cleanup();
                  resolve({ audioURL: url });
                })
                .catch(function (e) {
                  cleanup();
                  reject(e instanceof Error ? e : new Error(String(e)));
                });
              return;
            }
            if (status === "completed") {
              var audioURL = data.persistentAudioURL || data.finalDownloadURL;
              cleanup();
              if (!audioURL) {
                reject(new Error("Audio completed but no download URL was returned."));
                return;
              }
              resolve({ audioURL: audioURL });
            }
          },
          function (err) {
            cleanup();
            reject(new Error(err && err.message ? err.message : "Could not watch audio job."));
          }
        );

      function cleanup() {
        clearTimeout(timeout);
        if (typeof unsub === "function") unsub();
      }
    });
  }

  function parsePlaylistItems(data) {
    if (Array.isArray(data.items)) {
      return data.items
        .filter(function (x) {
          return x && x.type === "script" && typeof x.id === "string" && x.id.trim();
        })
        .map(function (x) {
          return x.id;
        });
    }
    if (Array.isArray(data.scriptIDs)) return data.scriptIDs.slice();
    return [];
  }

  function premadeByIdIncludingHidden(premadeId) {
    var pid = (premadeId && String(premadeId).trim()) || "";
    if (!pid) return null;
    var lists = [currentPremadeCloud, currentHiddenPremade, currentPremade];
    for (var i = 0; i < lists.length; i++) {
      var found = (lists[i] || []).find(function (p) {
        return p && p.id === pid;
      });
      if (found) return found;
    }
    return null;
  }

  function resolvePlaylistScripts(playlist) {
    var ids = playlist.scriptIDs || [];
    var byId = {};
    currentScripts.forEach(function (s) {
      byId[s.id] = s;
    });
    return ids
      .map(function (id) {
        if (byId[id]) return byId[id];
        var premade = premadeByIdIncludingHidden(id);
        return premade ? premadeToScript(premade) : null;
      })
      .filter(function (x) {
        return !!x;
      });
  }

  function playlistDisplayItemCount(playlist) {
    return resolvePlaylistScripts(playlist).length;
  }

  var scriptsSnapshotReceived = false;
  var playlistPruneInFlight = {};

  function pruneOrphanedPlaylistReferencesIfReady() {
    if (!scriptsSnapshotReceived || !premadeCloudSnapshotReceived || !currentUser || !currentPlaylists.length) return;
    var knownIds = {};
    currentScripts.forEach(function (s) {
      knownIds[s.id] = true;
    });
    currentPremadeCloud.forEach(function (p) {
      if (p && p.id) knownIds[p.id] = true;
    });
    currentHiddenPremade.forEach(function (p) {
      if (p && p.id) knownIds[p.id] = true;
    });
    var changed = false;
    currentPlaylists.forEach(function (p) {
      var ids = p.scriptIDs || [];
      var pruned = ids.filter(function (id) {
        return knownIds[id];
      });
      if (pruned.length === ids.length) return;
      changed = true;
      p.scriptIDs = pruned;
      if (playlistPruneInFlight[p.id]) return;
      playlistPruneInFlight[p.id] = true;
      var items = pruned.map(function (id) {
        return { type: "script", id: id };
      });
      playlistCollection(currentUser.uid)
        .doc(p.id)
        .set({ scriptIDs: pruned, items: items }, { merge: true })
        .then(function () {
          delete playlistPruneInFlight[p.id];
        })
        .catch(function () {
          delete playlistPruneInFlight[p.id];
        });
    });
    if (changed) {
      renderPlaylists(currentPlaylists);
      renderSelectedPlaylistDetail();
    }
  }

  function shuffleInPlace(arr) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = arr[i];
      arr[i] = arr[j];
      arr[j] = t;
    }
    return arr;
  }

  function clearPlaylistTimer() {
    if (playlistTimerIntervalId) {
      clearInterval(playlistTimerIntervalId);
      playlistTimerIntervalId = null;
    }
    playlistTimerDeadlineMs = 0;
    playlistTimerPlaylistId = null;
    updatePlaylistTimerBadge();
  }

  function formatTimerRemainingShort() {
    if (!playlistTimerDeadlineMs) return "";
    var ms = playlistTimerDeadlineMs - Date.now();
    if (ms <= 0) return "0:00";
    var sec = Math.floor(ms / 1000);
    var h = Math.floor(sec / 3600);
    var m = Math.floor((sec % 3600) / 60);
    var s = sec % 60;
    if (h > 0) {
      return h + ":" + (m < 10 ? "0" : "") + m + ":" + (s < 10 ? "0" : "") + s;
    }
    return m + ":" + (s < 10 ? "0" : "") + s;
  }

  function playlistNameForTimer() {
    if (!playlistTimerPlaylistId) return "Playlist";
    var p = currentPlaylists.find(function (x) {
      return x.id === playlistTimerPlaylistId;
    });
    return (p && p.name) || "Playlist";
  }

  function updatePlaylistTimerBadge() {
    var wrap = document.getElementById("app-playlist-timer-wrap");
    var lab = document.getElementById("app-playlist-timer-label");
    var active =
      !!playlistTimerDeadlineMs &&
      Date.now() < playlistTimerDeadlineMs &&
      !!playlistTimerPlaylistId;
    if (wrap && lab) {
      if (!active) {
        wrap.hidden = true;
        lab.textContent = "";
      } else {
        wrap.hidden = false;
        lab.textContent = playlistNameForTimer() + " · " + formatTimerRemainingShort();
      }
    }
  }

  function beginPlaylistTimer(playlistId, totalSeconds) {
    clearPlaylistTimer();
    if (!totalSeconds || totalSeconds <= 0) return;
    playlistTimerDeadlineMs = Date.now() + totalSeconds * 1000;
    playlistTimerPlaylistId = playlistId;
    playlistTimerIntervalId = setInterval(function () {
      updatePlaylistTimerBadge();
      if (Date.now() >= playlistTimerDeadlineMs) {
        clearPlaylistTimer();
        stopActiveAudio();
        setPlaylistsMessage("Playlist timer ended — playback stopped.", "success");
        renderSelectedPlaylistDetail();
        renderPlaylists(currentPlaylists);
      }
    }, 500);
    updatePlaylistTimerBadge();
  }

  function updatePlaylistSectionVisibility() {
    var listView = document.getElementById("playlists-list-view");
    var detailView = document.getElementById("playlists-detail-view");
    if (!listView || !detailView) return;
    var showDetail = !!playlistDetailVisible && !!selectedPlaylistId;
    listView.hidden = showDetail;
    detailView.hidden = !showDetail;
    var backBtn = document.getElementById("btn-playlist-back");
    if (backBtn) backBtn.hidden = !showDetail;
  }

  function openPlaylistDetailView(playlistId) {
    selectedPlaylistId = playlistId;
    playlistDetailVisible = true;
    updatePlaylistSectionVisibility();
    syncScreenHelpButtonLabel();
    renderPlaylists(currentPlaylists);
    renderSelectedPlaylistDetail();
  }

  function closePlaylistDetailView() {
    playlistDetailVisible = false;
    updatePlaylistSectionVisibility();
    syncScreenHelpButtonLabel();
    var h = document.getElementById("playlist-detail-heading");
    if (h) h.textContent = "Playlist";
    var ha = document.getElementById("playlist-detail-head-actions");
    if (ha) ha.innerHTML = "";
    var ht = document.getElementById("playlist-detail-head-toolbar");
    if (ht) ht.innerHTML = "";
    var el = document.getElementById("playlist-detail");
    if (el) el.innerHTML = "";
    closePlaylistEditModal();
  }

  function setPlaylistEditMessage(text, kind) {
    postScreenMessage("playlist-edit-message", text, kind);
  }

  function closePlaylistEditModal() {
    var bd = document.getElementById("playlist-edit-backdrop");
    if (bd) bd.hidden = true;
    playlistEditOrderIds = [];
    setPlaylistEditMessage("", "");
  }

  function renderPlaylistEditOrderList() {
    var listEl = document.getElementById("playlist-edit-order-list");
    if (!listEl) return;
    if (!playlistEditOrderIds.length) {
      listEl.innerHTML = '<p class="app-muted">No tracks in this playlist yet.</p>';
      return;
    }
    var byId = {};
    currentScripts.forEach(function (s) {
      byId[s.id] = s;
    });
    listEl.innerHTML = playlistEditOrderIds
      .map(function (sid, idx) {
        var s = byId[sid];
        var title = (s && s.title) || "Untitled";
        return (
          '<div class="playlist-edit-order-row">' +
          '<span class="playlist-edit-order-title">' +
          escapeHtml(title) +
          "</span>" +
          '<span class="playlist-edit-order-btns">' +
          '<button type="button" class="app-btn app-btn-secondary app-btn-iconish" data-edit-move="' +
          idx +
          '" data-edit-delta="-1"' +
          (idx === 0 ? " disabled" : "") +
          ' title="Move up">↑</button>' +
          '<button type="button" class="app-btn app-btn-secondary app-btn-iconish" data-edit-move="' +
          idx +
          '" data-edit-delta="1"' +
          (idx === playlistEditOrderIds.length - 1 ? " disabled" : "") +
          ' title="Move down">↓</button>' +
          "</span>" +
          "</div>"
        );
      })
      .join("");
    listEl.querySelectorAll("[data-edit-move]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (btn.disabled) return;
        var i = parseInt(btn.getAttribute("data-edit-move"), 10);
        var d = parseInt(btn.getAttribute("data-edit-delta"), 10);
        var j = i + d;
        if (j < 0 || j >= playlistEditOrderIds.length) return;
        var t = playlistEditOrderIds[i];
        playlistEditOrderIds[i] = playlistEditOrderIds[j];
        playlistEditOrderIds[j] = t;
        renderPlaylistEditOrderList();
      });
    });
  }

  function openPlaylistEditModal() {
    var p = currentPlaylists.find(function (x) {
      return x.id === selectedPlaylistId;
    });
    if (!p || !currentUser) return;
    playlistEditOrderIds = (p.scriptIDs || []).slice();
    var nameInput = document.getElementById("playlist-edit-name-input");
    var bd = document.getElementById("playlist-edit-backdrop");
    if (!nameInput || !bd) return;
    nameInput.value = p.name || "";
    setPlaylistEditMessage("", "");
    renderPlaylistEditOrderList();
    bd.hidden = false;
  }

  function savePlaylistEditFromModal() {
    var p = currentPlaylists.find(function (x) {
      return x.id === selectedPlaylistId;
    });
    if (!p || !currentUser) return;
    var nameInput = document.getElementById("playlist-edit-name-input");
    var name = ((nameInput && nameInput.value) || "").trim();
    if (!name) {
      setPlaylistEditMessage("Enter a playlist name.", "error");
      return;
    }
    var ids = playlistEditOrderIds.slice();
    var items = ids.map(function (id) {
      return { type: "script", id: id };
    });
    setPlaylistEditMessage("Saving...", "");
    playlistCollection(currentUser.uid)
      .doc(p.id)
      .set(
        {
          name: name,
          scriptIDs: ids,
          items: items,
        },
        { merge: true }
      )
      .then(function () {
        p.name = name;
        p.scriptIDs = ids;
        var h = document.getElementById("playlist-detail-heading");
        if (h) h.textContent = name;
        closePlaylistEditModal();
        setPlaylistsMessage("Playlist updated.", "success");
        renderPlaylists(currentPlaylists);
        renderSelectedPlaylistDetail();
      })
      .catch(function (e) {
        setPlaylistEditMessage(e.message || "Could not save playlist.", "error");
      });
  }

  function persistPlaylistPlaybackField(playlistId, patch) {
    if (!currentUser || !playlistId || !patch) return Promise.resolve();
    return playlistCollection(currentUser.uid)
      .doc(playlistId)
      .set(patch, { merge: true })
      .catch(function (e) {
        setPlaylistsMessage(e.message || "Could not save playlist.", "error");
      });
  }

  function removeScriptFromPlaylist(playlist, scriptId) {
    if (!currentUser || !playlist || !scriptId) return Promise.resolve();
    var ids = (playlist.scriptIDs || []).filter(function (x) {
      return x !== scriptId;
    });
    var items = ids.map(function (id) {
      return { type: "script", id: id };
    });
    return playlistCollection(currentUser.uid)
      .doc(playlist.id)
      .set(
        {
          scriptIDs: ids,
          items: items,
        },
        { merge: true }
      )
      .catch(function (e) {
        setPlaylistsMessage(e.message || "Could not remove track.", "error");
      });
  }

  function closePlaylistAddAudioModal() {
    var backdrop = document.getElementById("playlist-add-audio-backdrop");
    if (backdrop) backdrop.hidden = true;
  }

  function openPlaylistAddAudioModal() {
    var p = currentPlaylists.find(function (x) {
      return x.id === selectedPlaylistId;
    });
    if (!p) return;
    var list = document.getElementById("playlist-add-audio-list");
    var backdrop = document.getElementById("playlist-add-audio-backdrop");
    if (!list || !backdrop) return;
    var inPlaylist = {};
    (p.scriptIDs || []).forEach(function (id) {
      inPlaylist[id] = true;
    });
    var candidates = currentScripts.filter(function (s) {
      return !!(s.audioURL && String(s.audioURL).trim()) && !inPlaylist[s.id];
    });
    if (!candidates.length) {
      list.innerHTML =
        '<p class="app-muted">No more scripts with audio to add. Generate audio in My Library first.</p>';
    } else {
      list.innerHTML = candidates
        .map(function (s) {
          return (
            '<div class="app-modal-row">' +
            '  <div class="app-modal-row-name">' +
            escapeHtml(s.title || "Untitled") +
            "</div>" +
            '  <button type="button" class="app-btn" data-playlist-add-script="' +
            escapeHtml(s.id) +
            '">Add</button>' +
            "</div>"
          );
        })
        .join("");
      list.querySelectorAll("[data-playlist-add-script]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var sid = btn.getAttribute("data-playlist-add-script");
          var script = currentScripts.find(function (x) {
            return x.id === sid;
          });
          var pl = currentPlaylists.find(function (x) {
            return x.id === selectedPlaylistId;
          });
          if (!script || !pl) return;
          addScriptToPlaylist(script, pl).then(function () {
            closePlaylistAddAudioModal();
            setPlaylistsMessage('Added "' + (script.title || "Track") + '" to the playlist.', "success");
          });
        });
      });
    }
    backdrop.hidden = false;
  }

  function populatePlaylistTimerSelectsInit() {
    var h = document.getElementById("playlist-timer-hours");
    var m = document.getElementById("playlist-timer-minutes");
    if (!h || !m || h.options.length) return;
    var i;
    for (i = 0; i <= 8; i++) {
      h.appendChild(new Option(i === 0 ? "0 hours" : i + " hr", String(i)));
    }
    for (i = 0; i < 60; i++) {
      m.appendChild(new Option(i + " min", String(i)));
    }
  }

  function setPlaylistTimerModalMessage(text, kind) {
    postScreenMessage("playlist-timer-modal-msg", text, kind);
  }

  function openPlaylistTimerModal() {
    var backdrop = document.getElementById("playlist-timer-backdrop");
    if (!backdrop) return;
    populatePlaylistTimerSelectsInit();
    setPlaylistTimerModalMessage("", "");
    backdrop.hidden = false;
  }

  function closePlaylistTimerModal() {
    var backdrop = document.getElementById("playlist-timer-backdrop");
    if (backdrop) backdrop.hidden = true;
  }

  function renderPlaylists(playlists) {
    var list = document.getElementById("playlists-list");
    if (!list) return;
    var displayPlaylists = filteredPlaylistsForDisplay(playlists);
    if (!displayPlaylists.length) {
      list.innerHTML = playlists.length && normalizeSectionSearchQuery(sectionSearchQuery.playlists)
        ? '<div class="app-empty-hint">No playlists match your search.</div>'
        : '<div class="app-empty-hint">No playlists yet. Tap <strong>+ New Playlist</strong>, then open a playlist to add audio, or add from <strong>My Library</strong> with <em>Add to Playlist</em>.</div>';
      updatePlaylistSectionVisibility();
      renderSelectedPlaylistDetail();
      return;
    }
    list.innerHTML = displayPlaylists
      .map(function (p) {
        var selected = p.id === selectedPlaylistId && playlistDetailVisible;
        return (
          '<article class="app-card playlist-card-tappable" tabindex="0" aria-label="Open playlist" data-playlist-card="' +
          escapeHtml(p.id) +
          '" style="' +
          (selected ? "border-color:#2563eb;" : "") +
          (selected ? "" : "cursor:pointer;") +
          '">' +
          '<div class="playlist-card-head">' +
          "<h3 class=\"playlist-card-title\">" +
          escapeHtml(p.name || "Untitled Playlist") +
          "</h3>" +
          '<div class="playlist-card-head-actions" role="toolbar" aria-label="Playlist actions">' +
          '  <button type="button" class="playlist-card-icon-btn" data-playlist-action="rename" data-playlist-id="' +
          escapeHtml(p.id) +
          '" title="Rename playlist" aria-label="Rename playlist">' +
          '<svg xmlns="http://www.w3.org/2000/svg" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>' +
          "</button>" +
          '  <button type="button" class="playlist-card-icon-btn playlist-card-icon-btn--danger" data-playlist-action="delete" data-playlist-id="' +
          escapeHtml(p.id) +
          '" title="Delete playlist" aria-label="Delete playlist">' +
          '<svg xmlns="http://www.w3.org/2000/svg" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>' +
          "</button>" +
          "</div>" +
          "</div>" +
          '<div class="app-card-meta">' +
          playlistDisplayItemCount(p) +
          " item(s)</div>" +
          "</article>"
        );
      })
      .join("");

    list.querySelectorAll(".playlist-card-head-actions").forEach(function (row) {
      row.addEventListener("click", function (ev) {
        ev.stopPropagation();
      });
    });
    list.querySelectorAll("[data-playlist-card]").forEach(function (card) {
      card.addEventListener("click", function (ev) {
        if (ev.target.closest && ev.target.closest(".playlist-card-head-actions")) return;
        openPlaylistDetailView(card.getAttribute("data-playlist-card"));
      });
      card.addEventListener("keydown", function (ev) {
        if (ev.key !== "Enter" && ev.key !== " ") return;
        if (ev.target.closest && ev.target.closest(".playlist-card-head-actions")) return;
        ev.preventDefault();
        openPlaylistDetailView(card.getAttribute("data-playlist-card"));
      });
    });
    list.querySelectorAll("[data-playlist-action]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var action = btn.getAttribute("data-playlist-action");
        var pid = btn.getAttribute("data-playlist-id");
        var playlist = currentPlaylists.find(function (p) {
          return p.id === pid;
        });
        if (!playlist) return;
        if (action === "rename") {
          renamePlaylist(playlist);
        } else if (action === "delete") {
          deletePlaylist(playlist);
        }
      });
    });
  }

  function playlistTimerToolbarSvg() {
    return (
      '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2"/><path d="M9 3h6"/><path d="M12 3v2"/></svg>'
    );
  }

  function playlistModeChipSvg(kind, on) {
    var sw = on ? "2.35" : "2";
    if (kind === "loop") {
      return (
        '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' +
        sw +
        '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        (on
          ? '<path d="M21 2v6h-6"/><path d="M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M3 22v-6h6"/><path d="M21 12a9 9 0 0 1-15 6.7L3 16"/>'
          : '<path d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0013.803-3.7M4.031 9.865a8.25 8.25 0 0113.803-3.7l3.181 3.182m0-4.991v4.99"/>') +
        "</svg>"
      );
    }
    if (kind === "shuffle") {
      return (
        '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' +
        sw +
        '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<path d="M3 7h6.5l3.5 10H21"/><path d="M3 17h6.5l3.5-10H21"/><path d="M17 3l4 4-4 4"/><path d="M7 21l-4-4 4-4"/>' +
        "</svg>"
      );
    }
    return (
      '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' +
      sw +
      '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M3 7h6.5l3.5 10H21"/><path d="M3 17h6.5l3.5-10H21"/><path d="M17 3l4 4-4 4"/><path d="M7 21l-4-4 4-4"/>' +
      "</svg>"
    );
  }

  function playlistPlaybackIconToolbar(loopOn, shuffleOn) {
    function iconToggle(id, kind, on, tip) {
      return (
        '<button type="button" class="playlist-mode-icon-btn' +
        (on ? " is-on" : "") +
        '" id="' +
        id +
        '" aria-pressed="' +
        (on ? "true" : "false") +
        '" title="' +
        escapeHtml(tip) +
        '">' +
        '<span class="playlist-mode-icon-inner">' +
        playlistModeChipSvg(kind, on) +
        "</span></button>"
      );
    }
    return (
      '<div class="playlist-detail-icon-toolbar playlist-head-inline-toolbar" role="toolbar" aria-label="Playlist controls">' +
      '<button type="button" class="playlist-mode-icon-btn playlist-timer-toolbar-btn" id="btn-playlist-timer" title="Sleep timer — countdown shows in the header">' +
      '<span class="playlist-mode-icon-inner">' +
      playlistTimerToolbarSvg() +
      "</span></button>" +
      iconToggle("toggle-playlist-loop", "loop", loopOn, "Loop — repeat this playlist when it ends") +
      iconToggle("toggle-playlist-shuffle", "shuffle", shuffleOn, "Shuffle — random order when you play") +
      "</div>"
    );
  }

  function renderSelectedPlaylistDetail() {
    var el = document.getElementById("playlist-detail");
    if (!el) return;
    var heading = document.getElementById("playlist-detail-heading");
    var p = currentPlaylists.find(function (x) {
      return x.id === selectedPlaylistId;
    });
    if (!p || !playlistDetailVisible) {
      el.innerHTML = "";
      if (heading) heading.textContent = "Playlist";
      var haClear = document.getElementById("playlist-detail-head-actions");
      if (haClear) haClear.innerHTML = "";
      var htClear = document.getElementById("playlist-detail-head-toolbar");
      if (htClear) htClear.innerHTML = "";
      return;
    }
    if (heading) heading.textContent = p.name || "Playlist";
    var headToolbar = document.getElementById("playlist-detail-head-toolbar");
    var headActions = document.getElementById("playlist-detail-head-actions");
    var loopOn = !!p.loop;
    var shuffleOn = !!p.shuffle;
    if (headToolbar) {
      headToolbar.innerHTML = playlistPlaybackIconToolbar(loopOn, shuffleOn);
    }
    if (headActions) {
      headActions.innerHTML =
        '<div class="library-dual-btn playlist-add-dual playlist-head-dual" role="group" aria-label="Add tracks or edit playlist">' +
        '  <button type="button" class="library-dual-btn-main" id="btn-playlist-add-audio">Add audio</button>' +
        '  <button type="button" class="library-dual-btn-menu playlist-dual-edit" id="btn-playlist-edit" title="Edit name and track order">Edit</button>' +
        "</div>";
    }
    var scripts = resolvePlaylistScripts(p);
    var idSet = {};
    (p.scriptIDs || []).forEach(function (id) {
      idSet[id] = true;
    });
    var isPlayingThisQueue =
      activePlaylistQueue.length > 0 &&
      activePlaylistQueue.every(function (s) {
        return !!idSet[s.id];
      });
    el.innerHTML =
      '<article class="app-card playlist-detail-card">' +
      (scripts.length
        ? '<ul class="playlist-track-list">' +
          scripts
            .map(function (s) {
              var hasAudio = !!(s.audioURL && String(s.audioURL).trim());
              var isCurrentTrack =
                hasAudio &&
                isPlayingThisQueue &&
                activePlaylistQueue[activePlaylistIndex] &&
                activePlaylistQueue[activePlaylistIndex].id === s.id;
              var rowPaused = !!(isCurrentTrack && activeAudio && activeAudio.paused);
              var rowClasses = "playlist-track-row";
              if (hasAudio) rowClasses += " playlist-track-row--tappable";
              if (isCurrentTrack) rowClasses += rowPaused ? " is-current is-paused" : " is-current";
              var rowLabel =
                hasAudio
                  ? escapeHtml((rowPaused ? "Resume: " : isCurrentTrack ? "Pause: " : "Play: ") + (s.title || "Untitled"))
                  : "";
              var transportHint = "";
              if (isCurrentTrack && activeAudio) {
                transportHint = rowPaused
                  ? '<span class="playlist-track-transport" aria-hidden="true">' +
                    '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg></span>'
                  : '<span class="playlist-track-transport" aria-hidden="true">' +
                    '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><rect x="5" y="5" width="4" height="14"/><rect x="13" y="5" width="4" height="14"/></svg></span>';
              } else if (hasAudio) {
                transportHint =
                  '<span class="playlist-track-transport" aria-hidden="true">' +
                  '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg></span>';
              }
              return (
                '<li class="' +
                rowClasses +
                '" data-playlist-track-id="' +
                escapeHtml(s.id) +
                '"' +
                (hasAudio ? ' role="button" tabindex="0" aria-label="' + rowLabel + '"' : "") +
                ">" +
                '<span class="playlist-track-title">' +
                transportHint +
                escapeHtml(s.title || "Untitled") +
                (hasAudio ? "" : ' <span class="app-muted">(no audio)</span>') +
                "</span>" +
                '<span class="playlist-track-actions">' +
                '<button type="button" class="playlist-track-remove" data-playlist-remove-script="' +
                escapeHtml(s.id) +
                '" title="Remove from playlist" aria-label="Remove from playlist">' +
                '<svg xmlns="http://www.w3.org/2000/svg" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>' +
                "</button>" +
                "</span>" +
                "</li>"
              );
            })
            .join("") +
          "</ul>"
        : '<p class="app-muted">No scripts in this playlist yet. Use <strong>Add audio</strong> or add from My Library.</p>') +
      "</article>";

    function bindPlaylistModeChip(btnId, field) {
      var btn = document.getElementById(btnId);
      if (!btn) return;
      btn.addEventListener("click", function () {
        var pl = currentPlaylists.find(function (x) {
          return x.id === selectedPlaylistId;
        });
        if (!pl) return;
        var next = !pl[field];
        persistPlaylistPlaybackField(pl.id, (function () {
          var o = {};
          o[field] = next;
          return o;
        })());
        pl[field] = next;
        renderSelectedPlaylistDetail();
      });
    }
    bindPlaylistModeChip("toggle-playlist-loop", "loop");
    bindPlaylistModeChip("toggle-playlist-shuffle", "shuffle");
    document.getElementById("btn-playlist-timer").addEventListener("click", function () {
      openPlaylistTimerModal();
    });
    var addBtn = document.getElementById("btn-playlist-add-audio");
    if (addBtn) {
      addBtn.addEventListener("click", function () {
        openPlaylistAddAudioModal();
      });
    }
    var editBtn = document.getElementById("btn-playlist-edit");
    if (editBtn) {
      editBtn.addEventListener("click", function () {
        openPlaylistEditModal();
      });
    }
    el.querySelectorAll(".playlist-track-row--tappable").forEach(function (row) {
      function activateFromRow() {
        var sid = row.getAttribute("data-playlist-track-id");
        if (sid) togglePlaylistTrackPlayback(p, sid);
      }
      row.addEventListener("click", function (ev) {
        if (ev.target.closest && ev.target.closest(".playlist-track-remove")) return;
        activateFromRow();
      });
      row.addEventListener("keydown", function (ev) {
        if (ev.key !== "Enter" && ev.key !== " ") return;
        ev.preventDefault();
        if (ev.target.closest && ev.target.closest(".playlist-track-remove")) return;
        activateFromRow();
      });
    });
    el.querySelectorAll("[data-playlist-remove-script]").forEach(function (btn) {
      btn.addEventListener("click", function (ev) {
        ev.stopPropagation();
        var sid = btn.getAttribute("data-playlist-remove-script");
        removeScriptFromPlaylist(p, sid).then(function () {
          setPlaylistsMessage("Removed from playlist.", "success");
        });
      });
    });
    el.querySelectorAll(".playlist-track-row[data-playlist-track-id]").forEach(function (row) {
      var touchStartX = null;
      var touchStartY = null;
      row.addEventListener(
        "touchstart",
        function (e) {
          if (e.touches.length !== 1) return;
          touchStartX = e.touches[0].clientX;
          touchStartY = e.touches[0].clientY;
        },
        { passive: true }
      );
      row.addEventListener(
        "touchend",
        function (e) {
          if (touchStartX == null || !e.changedTouches.length) return;
          var dx = e.changedTouches[0].clientX - touchStartX;
          var dy = e.changedTouches[0].clientY - touchStartY;
          touchStartX = null;
          if (dx > -72 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
          var sid = row.getAttribute("data-playlist-track-id");
          if (!sid) return;
          var tr = scripts.find(function (x) {
            return x.id === sid;
          });
          var tlab = (tr && tr.title) || "this track";
          if (window.confirm('Remove "' + tlab + '" from this playlist?')) {
            removeScriptFromPlaylist(p, sid).then(function () {
              setPlaylistsMessage("Removed from playlist.", "success");
            });
          }
        },
        { passive: true }
      );
    });
    updatePlaylistTimerBadge();
  }

  function createPlaylist() {
    if (!currentUser) return;
    var name = window.prompt("Playlist name:");
    if (!name) return;
    var trimmed = name.trim();
    if (!trimmed) return;
    createPlaylistNamed(trimmed).catch(function () {});
  }

  function createPlaylistNamed(name) {
    if (!currentUser) return Promise.resolve(null);
    var trimmed = (name || "").trim();
    if (!trimmed) return Promise.resolve(null);
    var order = currentPlaylists.reduce(function (max, p) {
      return Math.max(max, p.order || 0);
    }, -1);
    return playlistCollection(currentUser.uid)
      .add({
        name: trimmed,
        colorIndex: 0,
        scriptIDs: [],
        items: [],
        loop: false,
        shuffle: false,
        mixMode: false,
        order: order + 1,
      })
      .then(function (ref) {
        setPlaylistsMessage('Playlist "' + trimmed + '" created.', "success");
        return {
          id: ref.id,
          name: trimmed,
          scriptIDs: [],
          order: order + 1,
          colorIndex: 0,
          loop: false,
          shuffle: false,
          mixMode: false,
        };
      })
      .catch(function (e) {
        setPlaylistsMessage(e.message || "Could not create playlist.", "error");
        throw e;
      });
  }

  function renamePlaylist(playlist) {
    if (!currentUser) return;
    var name = window.prompt("Rename playlist:", playlist.name || "");
    if (!name) return;
    var trimmed = name.trim();
    if (!trimmed) return;
    playlistCollection(currentUser.uid)
      .doc(playlist.id)
      .set({ name: trimmed }, { merge: true })
      .then(function () {
        setPlaylistsMessage("Playlist renamed.", "success");
      })
      .catch(function (e) {
        setPlaylistsMessage(e.message || "Could not rename playlist.", "error");
      });
  }

  function deletePlaylist(playlist) {
    if (!currentUser) return;
    if (!window.confirm('Delete playlist "' + playlist.name + '"?')) return;
    playlistCollection(currentUser.uid)
      .doc(playlist.id)
      .delete()
      .then(function () {
        if (selectedPlaylistId === playlist.id) {
          selectedPlaylistId = null;
          playlistDetailVisible = false;
          updatePlaylistSectionVisibility();
        }
        setPlaylistsMessage("Playlist deleted.", "success");
      })
      .catch(function (e) {
        setPlaylistsMessage(e.message || "Could not delete playlist.", "error");
      });
  }

  function addScriptToPlaylistPrompt(script) {
    openPlaylistPicker(script, function (playlist) {
      setPlaylistsMessage('Added to "' + playlist.name + '".', "success");
    });
  }

  function addScriptToPlaylist(script, p) {
    if (!currentUser) return;
    var ids = (p.scriptIDs || []).slice();
    if (!ids.includes(script.id)) ids.push(script.id);
    var items = ids.map(function (id) {
      return { type: "script", id: id };
    });
    return playlistCollection(currentUser.uid)
      .doc(p.id)
      .set(
        {
          scriptIDs: ids,
          items: items,
        },
        { merge: true }
      )
      .then(function () {
        return p;
      })
      .catch(function (e) {
        setPlaylistsMessage(e.message || "Could not add to playlist.", "error");
        throw e;
      });
  }

  function renderPlaylistPickerOptions() {
    var list = document.getElementById("playlist-picker-list");
    if (!list) return;
    if (!playlistPickerScript) {
      list.innerHTML = '<p class="app-muted">Select a script first.</p>';
      return;
    }
    if (!currentPlaylists.length) {
      list.innerHTML = '<p class="app-muted">No playlists yet. Create one above.</p>';
      return;
    }
    list.innerHTML = currentPlaylists
      .map(function (p) {
        return (
          '<div class="app-modal-row">' +
          '  <div class="app-modal-row-name">' +
          escapeHtml(p.name || "Untitled Playlist") +
          "</div>" +
          '  <button type="button" class="app-btn" data-picker-playlist-id="' +
          escapeHtml(p.id) +
          '">Add</button>' +
          "</div>"
        );
      })
      .join("");
    list.querySelectorAll("[data-picker-playlist-id]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var pid = btn.getAttribute("data-picker-playlist-id");
        var p = currentPlaylists.find(function (x) {
          return x.id === pid;
        });
        if (!p || !playlistPickerScript) return;
        addScriptToPlaylist(playlistPickerScript, p)
          .then(function () {
            if (playlistPickerSuccessHandler) playlistPickerSuccessHandler(p);
            closePlaylistPicker();
          })
          .catch(function () {});
      });
    });
  }

  function subscribePlaylists(uid) {
    teardownPlaylistsListener();
    playlistsUnsubscribe = playlistCollection(uid)
      .orderBy("order", "asc")
      .onSnapshot(
        function (snap) {
          currentPlaylists = snap.docs.map(function (doc) {
            var data = doc.data() || {};
            return {
              id: doc.id,
              name: data.name || "Untitled Playlist",
              colorIndex: data.colorIndex || 0,
              order: data.order || 0,
              scriptIDs: parsePlaylistItems(data),
              loop: !!data.loop,
              shuffle: !!data.shuffle,
              mixMode: !!data.mixMode,
            };
          });
          if (
            selectedPlaylistId &&
            !currentPlaylists.some(function (p) {
              return p.id === selectedPlaylistId;
            })
          ) {
            selectedPlaylistId = null;
            playlistDetailVisible = false;
          }
          updatePlaylistSectionVisibility();
          renderPlaylists(currentPlaylists);
          renderSelectedPlaylistDetail();
          renderScripts(currentScripts);
          updateTabCounts();
          renderPlaylistPickerOptions();
          pruneOrphanedPlaylistReferencesIfReady();
          if (activeAdminTab === "home") renderHomeFlow((currentUser && currentUser.displayName) || "");
        },
        function (e) {
          setPlaylistsMessage(e.message || "Could not load playlists.", "error");
          currentPlaylists = [];
          selectedPlaylistId = null;
          playlistDetailVisible = false;
          updatePlaylistSectionVisibility();
          renderPlaylists([]);
        }
      );
  }

  function premadeJobScriptId(premade) {
    var raw = (premade && premade.id) || "unknown";
    var safe = String(raw).replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 80);
    return "__fsPremadeJob_v1_" + safe;
  }

  function premadeToScript(premade) {
    return {
      id: premade.id,
      title: premade.title,
      text: resolvePremadeScriptText(premade),
      audioURL: premadeOfflinePlaybackURL(premade.id, premade.audioURL || ""),
      voiceID: selectedVoiceId,
      backgroundID: "",
      createdAt: null,
      isPremade: true,
    };
  }

  var PREMADE_DEFAULT_VOICE_ID = "lnieQLGTodpbhjpZtg1k";

  function resolvePremadeVoiceSelection(premade) {
    if (!premade) return selectedVoiceId;
    if (premadeVoiceOverrideById[premade.id]) return premadeVoiceOverrideById[premade.id];
    var published = (premade.voiceID && String(premade.voiceID).trim()) || "";
    if (published) return published;
    return selectedVoiceId || PREMADE_DEFAULT_VOICE_ID;
  }

  function resolvePremadeBackgroundSelection(premade) {
    if (!premade) return selectedBackgroundId;
    if (premadeBackgroundOverrideById[premade.id]) return premadeBackgroundOverrideById[premade.id];
    var published = (premade.backgroundID && String(premade.backgroundID).trim()) || "";
    if (published && published !== "bg-none") return published;
    return selectedBackgroundId;
  }

  function premadePublishedVoiceId(premade) {
    var published = (premade && premade.voiceID && String(premade.voiceID).trim()) || "";
    return published || PREMADE_DEFAULT_VOICE_ID || selectedVoiceId || "";
  }

  function premadePublishedBackgroundId(premade) {
    var published = (premade && premade.backgroundID && String(premade.backgroundID).trim()) || "";
    if (published === "bg-none") published = "";
    return published || selectedBackgroundId || "";
  }


  function savePremadeToMyLibrary(premade) {
    if (!currentUser) return;
    var title = uniqueScriptTitle(premade.title || "Premade Script");
    var voiceID = resolvePremadeVoiceSelection(premade);
    var backgroundID = resolvePremadeBackgroundSelection(premade);
    var text = resolvePremadeScriptText(premade);
    var audio = (premade.audioURL || "").trim();

    function finishSave(scriptId, digest) {
      if (digest) setStoredGeneratedHash(scriptId, digest);
      setPremadeMessage('Saved "' + title + '" to My Library.', "success");
    }

    if (isWebFreeTier()) {
      var scriptId = "local_" + Date.now() + "_" + Math.random().toString(36).slice(2, 9);
      var entry = {
        id: scriptId,
        title: title,
        text: text,
        audioURL: premade.audioURL || "",
        backgroundID: backgroundID,
        voiceID: voiceID,
        categoryID: premade.categoryID || "",
        createdAt: { seconds: Math.floor(Date.now() / 1000), nanoseconds: 0 },
        updatedAt: null,
        audioCreatedAt: audio ? { seconds: Math.floor(Date.now() / 1000), nanoseconds: 0 } : null,
        audioContentHash: "",
      };
      if (!audio) {
        upsertFreeLocalScript(currentUser.uid, entry);
        finishSave(scriptId, "");
        return;
      }
      scriptContentSha256Hex({ text: text, voiceID: voiceID, backgroundID: backgroundID })
        .then(function (digest) {
          entry.audioContentHash = digest;
          upsertFreeLocalScript(currentUser.uid, entry);
          finishSave(scriptId, digest);
        })
        .catch(function (e) {
          setPremadeMessage(e.message || "Could not save premade script.", "error");
        });
      return;
    }

    var docRef = scriptCollection(currentUser.uid).doc();
    scriptCollection(currentUser.uid)
      .doc(docRef.id)
      .set({
        title: title,
        text: text,
        createdAt: firebase.firestore.Timestamp.now(),
        updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
        audioURL: premade.audioURL || "",
        backgroundID: backgroundID,
        voiceID: voiceID,
        audioCreatedAt: audio ? firebase.firestore.FieldValue.serverTimestamp() : null,
        categoryID: premade.categoryID || "",
      })
      .then(function () {
        if (!audio) {
          finishSave(docRef.id, "");
          return;
        }
        return scriptContentSha256Hex({
          text: text,
          voiceID: voiceID,
          backgroundID: backgroundID,
        }).then(function (digest) {
          return scriptCollection(currentUser.uid).doc(docRef.id).set({ audioContentHash: digest }, { merge: true }).then(function () {
            finishSave(docRef.id, digest);
          });
        });
      })
      .catch(function (e) {
        setPremadeMessage(e.message || "Could not save premade script.", "error");
      });
  }

  function addPremadeToPlaylist(premade) {
    if (!currentPlaylists.length) {
      setPremadeMessage("Create a playlist first.", "error");
      return;
    }
    var s = premadeToScript(premade);
    var voiceID = resolvePremadeVoiceSelection(premade);
    var backgroundID = resolvePremadeBackgroundSelection(premade);
    var tempTitle = uniqueScriptTitle(premade.title || "Premade Script");
    var docRef = scriptCollection(currentUser.uid).doc();
    scriptCollection(currentUser.uid)
      .doc(docRef.id)
      .set({
        title: tempTitle,
        text: s.text,
        createdAt: firebase.firestore.Timestamp.now(),
        updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
        audioURL: s.audioURL || "",
        backgroundID: backgroundID,
        voiceID: voiceID,
        audioCreatedAt: s.audioURL ? firebase.firestore.FieldValue.serverTimestamp() : null,
        categoryID: premade.categoryID || "",
      })
      .then(function () {
        var audioUrl = (s.audioURL || "").trim();
        function openPickerForSaved() {
          var savedScript = {
            id: docRef.id,
            title: tempTitle,
            text: s.text,
            audioURL: s.audioURL || "",
            voiceID: voiceID,
            backgroundID: backgroundID,
          };
          openPlaylistPicker(savedScript, function (playlist) {
            setPremadeMessage(
              'Saved "' + tempTitle + '" and added to "' + playlist.name + '".',
              "success"
            );
          });
        }
        if (!audioUrl) {
          openPickerForSaved();
          return;
        }
        return scriptContentSha256Hex({
          text: s.text || "",
          voiceID: voiceID,
          backgroundID: backgroundID,
        }).then(function (digest) {
          setStoredGeneratedHash(docRef.id, digest);
          return scriptCollection(currentUser.uid).doc(docRef.id).set({ audioContentHash: digest }, { merge: true });
        }).then(function () {
          openPickerForSaved();
        });
      })
      .catch(function (e) {
        setPremadeMessage(e.message || "Could not save premade script.", "error");
      });
  }

  function premadeCardHtml(p, contentHashHex) {
    var paid = isWebPaidTierForAI();
    var isExpanded = !paid && expandedPremadeTextById[p.id] === true;
    var hasAudio = !!(p.audioURL && String(p.audioURL).trim());
    var playingThis = activeAudioScriptId === p.id && activeAudio && !activeAudio.paused;
    var publishedVoiceID = premadePublishedVoiceId(p);
    var publishedBackgroundID = premadePublishedBackgroundId(p);
    var isBusy = isPremadeBusy(p.id);
    var playPauseIcon = libraryTransportPlayPauseIconSvg(playingThis);
    var playBtnClass =
      "script-card-play-btn" +
      (hasAudio && !isBusy ? " script-card-play-btn--ready" : "") +
      (playingThis ? " script-card-play-btn--playing" : "");
    var showSyncRow = paid && hasAudio && isStreamableCloudPremade(p);
    var premadeSyncStatusHtml = "";
    if (showSyncRow) {
      premadeSyncStatusHtml =
        '<div class="script-card-sync-row" role="status">' +
        '<span class="' +
        (isBusy ? "script-card-sync-busy" : "script-card-sync-ok") +
        '">' +
        (isBusy ? "Generating\u2026" : '<span aria-hidden="true">\u2713</span> Synced with cloud') +
        "</span></div>";
    }
    var offlineIconHtml = "";
    if (paid && isStreamableCloudPremade(p)) {
      if (premadeOfflineObjectUrlCache[p.id]) {
        offlineIconHtml =
          '<button type="button" class="premade-offline-icon-btn script-card-toolbar-icon-btn" data-premade-action="remove-offline" data-premade-id="' +
          escapeHtml(p.id) +
          '" title="Remove offline download" aria-label="Remove offline download">✓☁️</button>';
      } else {
        offlineIconHtml =
          '<button type="button" class="premade-offline-icon-btn script-card-toolbar-icon-btn" data-premade-action="download-offline" data-premade-id="' +
          escapeHtml(p.id) +
          '" title="Download for offline" aria-label="Download for offline">☁️↓</button>';
      }
    }
    var audioControlsExpanded = controlsExpandedForPremade(p.id);
    var chevChar = audioControlsExpanded ? "▲" : "▼";
    var hideCategoryChip = !!activePremadeCategoryId;
    var paidActionsHtml = premadeCardEditPlaylistDualHtml(p.id);
    var adminDownloadBtnHtml =
      adminModeEnabled && hasAudio
        ? '<button type="button" class="app-btn app-btn-secondary script-card-toolbar-btn" data-premade-action="download-audio" data-premade-id="' +
          escapeHtml(p.id) +
          '" title="Download audio file to this computer" aria-label="Download audio file">Download</button>'
        : "";
    var paidToolbarTrailingHtml =
      offlineIconHtml +
      adminDownloadBtnHtml +
      (adminModeEnabled && isStreamableCloudPremade(p)
        ? '  <button type="button" class="app-btn app-btn-secondary script-card-toolbar-btn" data-premade-action="hide" data-premade-id="' +
          escapeHtml(p.id) +
          '">Hide</button>'
        : "") +
      (adminModeEnabled
        ? '  <button type="button" class="app-btn app-btn-secondary script-card-toolbar-btn" data-premade-action="edit" data-premade-id="' +
          escapeHtml(p.id) +
          '">Edit</button>'
        : "");
    var freeActionsHtml =
      '  <button type="button" class="app-btn app-btn-secondary script-card-toolbar-btn" data-premade-action="toggle-text" data-premade-id="' +
      escapeHtml(p.id) +
      '">' +
      (isExpanded ? "Hide Text" : "Show Text") +
      "</button>" +
      '  <button type="button" class="app-btn app-btn-primary script-card-toolbar-btn" data-premade-action="save" data-premade-id="' +
      escapeHtml(p.id) +
      '">Save</button>' +
      '  <button type="button" class="app-btn app-btn-ghost script-card-toolbar-btn" data-premade-action="add-playlist" data-premade-id="' +
      escapeHtml(p.id) +
      '"' +
      (!currentPlaylists.length ? " disabled" : "") +
      ">Playlist</button>";
    var expandedToolbarHtml = audioControlsExpanded
      ? scriptCardToolbarRowHtml(
          premadeSyncStatusHtml,
          paid ? paidActionsHtml : freeActionsHtml,
          paid ? paidToolbarTrailingHtml : adminDownloadBtnHtml
        )
      : "";
    var audioSection = audioControlsExpanded
      ? '<div class="premade-card-audio-section">' +
        (!paid
          ? '<p class="app-muted" style="margin:0 0 0.55rem;line-height:1.45;">Free plan: play, save to My Library, or add to a playlist. Upgrade to customize voice/background or generate new audio.</p>'
          : "") +
        '<div class="script-card-voice-bg-grid script-card-voice-bg-readonly">' +
        '  <span class="script-card-media-chip"><span class="script-card-media-chip-label">Voice</span> ' +
        escapeHtml(voiceNameById(publishedVoiceID)) +
        "</span>" +
        '  <span class="script-card-media-chip"><span class="script-card-media-chip-label">Background</span> ' +
        escapeHtml(backgroundNameById(publishedBackgroundID)) +
        "</span>" +
        "</div>" +
        expandedToolbarHtml +
        "</div>"
      : "";
    var catalogClass = p.isCloudCatalog ? " catalog-card--extended" : " catalog-card--included";
    return (
      '<article class="app-card' +
      catalogClass +
      '" data-premade-id="' +
      escapeHtml(p.id) +
      '">' +
      '<div class="script-card-title-row">' +
      '  <div class="script-card-title-main">' +
      "    <h3>" +
      escapeHtml(p.title || "Untitled Premade") +
      "</h3>" +
      '    <button type="button" class="' +
      playBtnClass +
      '" data-premade-action="play" data-premade-id="' +
      escapeHtml(p.id) +
      '"' +
      (!hasAudio || isBusy ? " disabled" : "") +
      ' title="' +
      (playingThis ? "Pause" : "Play") +
      '" aria-label="' +
      (playingThis ? "Pause" : "Play") +
      '">' +
      playPauseIcon +
      "</button>" +
      "  </div>" +
      '  <div class="script-card-title-trail">' +
      '    <button type="button" class="library-card-chevron" data-premade-action="toggle-controls" data-premade-id="' +
      escapeHtml(p.id) +
      '" aria-expanded="' +
      (audioControlsExpanded ? "true" : "false") +
      '" title="' +
      (audioControlsExpanded ? "Collapse audio controls" : "Expand audio controls") +
      '">' +
      chevChar +
      "</button>" +
      "  </div>" +
      "</div>" +
      '<div class="app-card-meta-row">' +
      '<div class="app-card-meta">' +
      escapeHtml(p.description || "No description") +
      "</div>" +
      (hideCategoryChip
        ? ""
        : '<span class="app-chip">' +
          escapeHtml(premadeLibraryCategoryDisplayName((p.categoryID || "").trim())) +
          "</span>") +
      "</div>" +
      (isExpanded
        ? '<p class="app-card-text">' +
          escapeHtml(resolvePremadeScriptText(p).trim() || "(No script text)") +
          "</p>"
        : "") +
      audioSection +
      "</article>"
    );
  }

  function bindPremadeCardActions() {
    var list = document.getElementById("premade-list");
    if (!list) return;
    list.querySelectorAll("[data-premade-action]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var action = btn.getAttribute("data-premade-action");
        var pid = btn.getAttribute("data-premade-id");
        var premade = currentPremade.find(function (x) {
          return x.id === pid;
        });
        if (!premade) return;
        if (action === "toggle-text") {
          expandedPremadeTextById[premade.id] = expandedPremadeTextById[premade.id] !== true;
          renderPremade();
        } else if (action === "toggle-controls") {
          togglePremadeCardAudioControls(premade.id);
        } else if (action === "open-workshop") {
          openPremadeWorkshop(premade);
        } else if (action === "generate-audio") {
          if (!requireWebPaidTier(WEB_PAID_FEATURE_COPY.generate)) return;
          generateAudioForPremade(premade);
        } else if (action === "save") {
          savePremadeToMyLibrary(premade);
        } else if (action === "add-playlist") {
          addPremadeToPlaylist(premade);
        } else if (action === "edit") {
          openEditPremadeModal(premade);
        } else if (action === "hide") {
          if (!adminModeEnabled || !isStreamableCloudPremade(premade)) return;
          if (
            !window.confirm(
              'Hide "' +
                (premade.title || "this premade") +
                '" from the App Library?\n\nYou can restore it later from Hidden premades.'
            )
          ) {
            return;
          }
          btn.disabled = true;
          hidePremadeById(premade.id)
            .then(function () {
              showAppBanner("Premade hidden", "Removed from the live App Library.", "success", { duration: 5000 });
            })
            .catch(function (e) {
              showAppBanner("Hide failed", e.message || "Could not hide premade.", "error", { duration: 7000 });
            })
            .finally(function () {
              btn.disabled = false;
            });
        } else if (action === "play") {
          togglePlayScriptAudio(premadeToScript(premade));
        } else if (action === "download-audio") {
          runAdminAudioFileDownload(btn, premade.audioURL, premade.title);
        } else if (action === "download-offline") {
          if (!requireWebPaidTier(WEB_PAID_FEATURE_COPY.offlineDownload)) return;
          btn.disabled = true;
          downloadPremadeForOffline(premade)
            .then(function () {
              showAppBanner("Downloaded", "You can play this premade offline in this browser.", "success", {
                duration: 5000,
              });
              renderPremade();
            })
            .catch(function (e) {
              showAppBanner("Download failed", e.message || "Could not download premade.", "error", {
                duration: 7000,
              });
            })
            .finally(function () {
              btn.disabled = false;
            });
        } else if (action === "remove-offline") {
          removePremadeOfflineDownload(premade.id)
            .then(function () {
              renderPremade();
            })
            .catch(function () {
              showAppBanner("Could not remove download", "Try again.", "error", { duration: 5000 });
            });
        }
      });
    });
    list.querySelectorAll("[data-premade-media-open]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var pid = btn.getAttribute("data-premade-media-open");
        var field = btn.getAttribute("data-premade-media-field");
        if (!pid || !field) return;
        if (!requireWebPaidTier(WEB_PAID_FEATURE_COPY.generate)) return;
        openMediaPicker({
          kind: "premade",
          id: pid,
          field: field,
        });
      });
    });
  }

  function renderPremade() {
    var list = document.getElementById("premade-list");
    if (!list) return;
    var tierFiltered = filterPremadesByCatalogAccess(currentPremade);
    var grouped = groupPremadesByLibraryCategory(tierFiltered);
    var q = normalizeSectionSearchQuery(sectionSearchQuery.library);
    var hasSearch = !!q;
    var samplesBanner = freeAppLibrarySamplesBannerHtml();

    function finishListHtml(html) {
      list.innerHTML = samplesBanner + renderHiddenPremadesAdminSection() + html;
      bindFreeAppLibrarySamplesBanner();
      bindPremadeCategoryNavActions();
      bindHiddenPremadeAdminActions();
      updatePremadeExpandAllToggleUi();
      syncPremadeCategoryNavUi();
    }

    function finishDetailHtml(html) {
      list.innerHTML = samplesBanner + renderHiddenPremadesAdminSection() + html;
      bindFreeAppLibrarySamplesBanner();
      bindPremadeCardActions();
      bindPremadeCategoryNavActions();
      bindHiddenPremadeAdminActions();
      updatePremadeExpandAllToggleUi();
      syncPremadeCategoryNavUi();
      if (scrollPremadeIdIntoView) {
        var pid = scrollPremadeIdIntoView;
        scrollPremadeIdIntoView = null;
        requestAnimationFrame(function () {
          var found = list.querySelector('[data-premade-id="' + pid + '"]');
          if (found) {
            try {
              found.scrollIntoView({ block: "nearest", behavior: "smooth" });
            } catch (_e) {
              found.scrollIntoView({ block: "nearest" });
            }
          }
        });
      }
    }

    if (activePremadeCategoryId) {
      var catName = premadeLibraryCategoryDisplayName(activePremadeCategoryId);
      var items =
        activePremadeCategoryId === "__other__"
          ? grouped.other
          : grouped.byId[activePremadeCategoryId] || [];
      items = premadeItemsForCategoryDetail(items, catName, q);
      if (!items.length) {
        finishDetailHtml(premadeCategoryDetailHtml(activePremadeCategoryId, catName, [], {}));
        return;
      }
      var gen = ++premadeRenderGeneration;
      Promise.all(
        items.map(function (p) {
          return scriptContentSha256Hex(premadeDigestSourceFromPremade(p));
        })
      ).then(function (hashes) {
        if (gen !== premadeRenderGeneration) return;
        var hashMap = {};
        items.forEach(function (p, i) {
          hashMap[p.id] = hashes[i];
        });
        finishDetailHtml(premadeCategoryDetailHtml(activePremadeCategoryId, catName, items, hashMap));
      });
      return;
    }

    if (!premadeCloudSnapshotReceived) {
      finishListHtml(
        '<p class="app-muted" style="margin:0 0 0.85rem;">' +
          (premadeCloudLoadError
            ? escapeHtml(premadeCloudLoadError)
            : "Loading premade audio…") +
          "</p>"
      );
      return;
    }
    if (!currentPremade.length) {
      finishListHtml(
        '<p class="app-muted" style="margin:0 0 0.85rem;">No premade audio is published yet. Pick a category below to browse.</p>' +
          premadeCategoryListHtml(groupPremadesByLibraryCategory([]))
      );
      return;
    }

    if (hasSearch && !activePremadeCategoryId) {
      finishListHtml(premadeSearchResultsListHtml(grouped));
      return;
    }

    finishListHtml(premadeCategoryListHtml(grouped));
  }

  function subscribeCatalogCategories() {
    teardownCatalogCategoriesListener();
    catalogCategoriesUnsubscribe = catalogCategoriesCollection()
      .where("active", "==", true)
      .onSnapshot(
        function (snap) {
          currentCatalogCategories = snap.docs
            .map(parseCatalogCategoryDoc)
            .filter(Boolean)
            .sort(function (a, b) {
              if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
              return String(a.name).localeCompare(String(b.name), undefined, { sensitivity: "base" });
            });
          if (activeAdminTab === "library") renderPremade();
          if (activeAdminTab === "audio") renderAudioPage();
          var pcmOpen = document.getElementById("premade-content-manager-backdrop");
          if (pcmOpen && !pcmOpen.hidden) renderPremadeContentManager();
        },
        function () {
          currentCatalogCategories = [];
        }
      );
  }

  function subscribeBackgroundCatalog() {
    teardownBackgroundCatalogListener();
    backgroundCatalogUnsubscribe = backgroundCatalogCollection()
      .onSnapshot(
        function (snap) {
          var active = [];
          var hidden = [];
          snap.docs.forEach(function (doc) {
            var data = doc.data() || {};
            var row = {
              id: doc.id,
              name: data.name || "Background",
              categoryID: normalizedBackgroundBrowseCategoryID(data.categoryID) || "bg-ambient",
              file: "",
              audioURL: (data.audioURL && String(data.audioURL).trim()) || "",
              storagePath: (data.storagePath && String(data.storagePath).trim()) || "",
              accessTier: catalogAccessTierFromData(data),
              isCloudCatalog: true,
            };
            if (data.active === false) hidden.push(row);
            else active.push(row);
          });
          var byName = function (a, b) {
            return String(a.name || "").localeCompare(String(b.name || ""), undefined, { sensitivity: "base" });
          };
          currentBackgroundCatalog = active.sort(byName);
          currentHiddenBackgroundCatalog = hidden.sort(byName);
          var canonicalSelected = canonicalBackgroundId(selectedBackgroundId);
          if (canonicalSelected && canonicalSelected !== selectedBackgroundId) {
            selectedBackgroundId = canonicalSelected;
          }
          applyUserProfileDefaults({ onlyIfNewer: true });
          hydrateAllOfflineAudio().then(function () {
            if (activeAdminTab === "audio") renderAudioPage();
          });
          if (activeAdminTab === "library") renderPremade();
          if (document.getElementById("premade-content-manager-backdrop") && !document.getElementById("premade-content-manager-backdrop").hidden) {
            renderPremadeContentManager();
          }
          rerenderMyLibraryCardsIfNeeded();
        },
        function () {
          currentBackgroundCatalog = [];
          currentHiddenBackgroundCatalog = [];
          if (activeAdminTab === "audio") renderAudioPage();
          rerenderMyLibraryCardsIfNeeded();
        }
      );
  }

  function parsePremadeFirestoreDoc(doc) {
    var data = doc.data() || {};
    var premade = {
      id: doc.id,
      title: data.title || "",
      categoryID: data.categoryID || "",
      description: data.description || "",
      scriptText: data.scriptText || "",
      audioURL: (data.audioURL && String(data.audioURL).trim()) || "",
      accessTier: premadeAccessTierFromData(data),
      isCloudCatalog: true,
      storagePath: data.storagePath || "",
      voiceID: (data.voiceID && String(data.voiceID).trim()) || "",
      backgroundID: (data.backgroundID && String(data.backgroundID).trim()) || "",
      sourceScriptID: data.sourceScriptID || "",
      createdByUID: data.createdByUID || "",
      createdByEmail: data.createdByEmail || "",
      createdByName: data.createdByName || "",
      createdAt: data.createdAt || null,
      active: data.active !== false,
    };
    premade.scriptText = resolvePremadeScriptText(premade);
    return premade;
  }

  function sortPremadeByCreatedAtDesc(list) {
    return list.slice().sort(function (a, b) {
      var at = a.createdAt && typeof a.createdAt.toMillis === "function" ? a.createdAt.toMillis() : 0;
      var bt = b.createdAt && typeof b.createdAt.toMillis === "function" ? b.createdAt.toMillis() : 0;
      return bt - at;
    });
  }

  function renderHiddenPremadesAdminSection() {
    if (!adminModeEnabled) return "";
    var count = currentHiddenPremade.length;
    var intro =
      '<p class="app-muted" style="margin:0.5rem 0 0.65rem;font-size:0.88rem;line-height:1.45;">Removed from the live App Library but kept in Firestore and Storage. Restore or delete permanently.</p>';
    if (!count) {
      return (
        '<details class="admin-hidden-premades-panel" style="margin:0 0 1rem;padding:0.75rem;border:1px solid var(--border-subtle,#e5e7eb);border-radius:0.6rem;">' +
        '<summary style="cursor:pointer;font-weight:600;">Hidden premades (0)</summary>' +
        intro +
        '<p class="app-muted" style="margin:0.35rem 0 0;">No hidden premades yet.</p>' +
        "</details>"
      );
    }
    var groups = groupPremadesByCategory(currentHiddenPremade, function (p) {
      return p.categoryID;
    });
    var rows = renderPcmCategoryGroupedPremades(groups, function (p) {
      return (
        '<div class="admin-hidden-premade-row" style="display:flex;align-items:center;gap:0.5rem;padding:0.45rem 0;border-bottom:1px solid var(--border-subtle,#e5e7eb);">' +
        '<div style="flex:1;min-width:0;"><strong>' +
        escapeHtml(p.title || "Untitled") +
        "</strong></div>" +
        '<button type="button" class="app-btn app-btn-secondary" data-hidden-premade-action="restore" data-hidden-premade-id="' +
        escapeHtml(p.id) +
        '">Restore</button>' +
        '<button type="button" class="app-btn app-btn-danger" data-hidden-premade-action="delete" data-hidden-premade-id="' +
        escapeHtml(p.id) +
        '">Delete</button>' +
        "</div>"
      );
    });
    return (
      '<details class="admin-hidden-premades-panel" style="margin:0 0 1rem;padding:0.75rem;border:1px solid var(--border-subtle,#e5e7eb);border-radius:0.6rem;">' +
      '<summary style="cursor:pointer;font-weight:600;">Hidden premades (' +
      count +
      ")</summary>" +
      intro +
      rows +
      "</details>"
    );
  }

  function bindHiddenPremadeAdminActions(scopeRoot) {
    var roots = [];
    if (scopeRoot) roots.push(scopeRoot);
    var pcmBody = document.getElementById("pcm-body");
    if (pcmBody && roots.indexOf(pcmBody) < 0) roots.push(pcmBody);
    var list = document.getElementById("premade-list");
    if (list && roots.indexOf(list) < 0) roots.push(list);
    if (!roots.length) return;
    roots.forEach(function (root) {
      root.querySelectorAll("[data-hidden-premade-action]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          if (!adminModeEnabled) return;
          var action = btn.getAttribute("data-hidden-premade-action");
          var pid = btn.getAttribute("data-hidden-premade-id");
          if (!pid) return;
          var premade = currentHiddenPremade.find(function (x) {
            return x.id === pid;
          });
          var title = (premade && premade.title) || "this premade";
          if (action === "restore") {
            btn.disabled = true;
            restorePremadeById(pid)
              .then(function () {
                showAppBanner("Premade restored", '"' + title + '" is live again.', "success", { duration: 5000 });
              })
              .catch(function (e) {
                showAppBanner("Restore failed", e.message || "Could not restore premade.", "error", { duration: 7000 });
              })
              .finally(function () {
                btn.disabled = false;
              });
          } else if (action === "delete") {
            if (
              !window.confirm(
                'Permanently delete "' +
                  title +
                  '"?\n\nThis removes the Firestore record and Storage audio. This cannot be undone.'
              )
            ) {
              return;
            }
            btn.disabled = true;
            deletePremadePermanentlyById(pid)
              .then(function () {
                showAppBanner("Premade deleted", '"' + title + '" was permanently removed.', "success", {
                  duration: 5000,
                });
              })
              .catch(function (e) {
                showAppBanner("Delete failed", e.message || "Could not delete premade.", "error", { duration: 7000 });
              })
              .finally(function () {
                btn.disabled = false;
              });
          }
        });
      });
    });
  }

  function subscribePremade() {
    teardownPremadeListener();
    premadeUnsubscribe = premadeCollection().onSnapshot(
      function (snap) {
        var parsed = snap.docs.map(parsePremadeFirestoreDoc);
        currentHiddenPremade = sortPremadeByCreatedAtDesc(
          parsed.filter(function (p) {
            return p.active === false;
          })
        );
        currentPremadeCloud = sortPremadeByCreatedAtDesc(
          parsed.filter(function (p) {
            return p.active !== false;
          })
        );
        premadeCloudSnapshotReceived = true;
        premadeCloudLoadError = "";
        refreshAppLibraryPremadesFromCloud();
        var pcmOpen = document.getElementById("premade-content-manager-backdrop");
        if (pcmOpen && !pcmOpen.hidden) renderPremadeContentManager();
        var nextExpanded = {};
        currentPremade.forEach(function (p) {
          if (expandedPremadeTextById[p.id] === true) nextExpanded[p.id] = true;
        });
        expandedPremadeTextById = nextExpanded;
        updateTabCounts();
        pruneOrphanedPlaylistReferencesIfReady();
        Promise.all(currentPremade.map(seedPremadeContentHashIfNeeded))
          .then(function () {
            return hydrateAllOfflineAudio();
          })
          .then(function () {
            renderPremade();
          });
        if (activeAdminTab === "home") renderHomeFlow((currentUser && currentUser.displayName) || "");
      },
      function (e) {
        setPremadeMessage(e.message || "Could not load premade library.", "error");
        premadeCloudLoadError = e.message || "Could not load premade library.";
        currentPremade = [];
        renderPremade();
      }
    );
  }

  function subscribeClonedVoices(uid) {
    teardownClonedVoicesListener();
    clonedVoicesUnsubscribe = clonedVoicesCollection(uid).onSnapshot(
      function (snap) {
        currentClonedVoices = snap.docs.map(function (doc) {
          var data = doc.data() || {};
          return {
            id: doc.id,
            name: data.name || data.voiceName || "Cloned Voice",
            description: data.description || "Cloned voice",
            elevenLabsVoiceID: data.elevenLabsVoiceID || "",
            settings: data.settings || null,
          };
        });
        refreshVoiceCloneLimits();
        applyUserProfileDefaults({ onlyIfNewer: true });
        if (activeAdminTab === "voices") renderVoices();
        rerenderMyLibraryCardsIfNeeded();
      },
      function (_e) {
        currentClonedVoices = [];
        currentVoiceCloneLimits = null;
        updateVoiceCloneToolbar();
        if (activeAdminTab === "voices") renderVoices();
        rerenderMyLibraryCardsIfNeeded();
      }
    );
  }

  function subscribeIncomingSharedScripts(uid) {
    if (typeof incomingSharedUnsubscribe === "function") {
      incomingSharedUnsubscribe();
      incomingSharedUnsubscribe = null;
    }
    incomingSharedUnsubscribe = db
      .collection("users")
      .doc(uid)
      .collection("incomingSharedScripts")
      .onSnapshot(
        function (snap) {
          var seq = ++incomingSharedApplySeq;
          var incoming = snap.docs
            .map(scriptFromIncomingDocument)
            .filter(function (x) {
              return !!x;
            });
          filterEntitledIncomingScripts(uid, incoming).then(function (entitled) {
            if (seq !== incomingSharedApplySeq) return;
            var seen = {};
            entitled.forEach(function (s) {
              seen[s.id] = true;
              delete recentlyClaimedScriptIds[s.id];
            });
            incoming.forEach(function (s) {
              if (seen[s.id] || !recentlyClaimedScriptIds[s.id]) return;
              entitled.push(s);
              seen[s.id] = true;
              delete recentlyClaimedScriptIds[s.id];
            });
            incomingSharedScripts = entitled;
            rebuildCurrentScriptsFromSources();
          });
        },
        function (e) {
          incomingSharedApplySeq += 1;
          incomingSharedScripts = [];
          rebuildCurrentScriptsFromSources();
          setMessage(e.message || "Could not load shared scripts.", "error");
        }
      );
  }

  function subscribeScripts(uid) {
    if (typeof scriptsUnsubscribe === "function") {
      scriptsUnsubscribe();
      scriptsUnsubscribe = null;
    }
    ownedScripts = [];
    scriptsSnapshotReceived = false;
    boundScriptsLibraryMode = isWebFreeTier() ? "free" : "cloud";
    if (boundScriptsLibraryMode === "free") {
      reconcileCompletedScriptJobs().then(function () {
        if (!currentUser || currentUser.uid !== uid || !isWebFreeTier()) return;
        ownedScripts = loadFreeLocalScripts(uid);
        scriptsSnapshotReceived = true;
        rebuildCurrentScriptsFromSources();
        subscribeIncomingSharedScripts(uid);
      });
      return;
    }
    reconcileCompletedScriptJobs();
    migrateFreeLocalScriptsToCloud(uid);
    scriptsUnsubscribe = scriptCollection(uid)
      .orderBy("createdAt", "desc")
      .onSnapshot(
        function (snap) {
          scriptsSnapshotReceived = true;
          var scripts = snap.docs.map(function (doc) {
            var data = doc.data() || {};
            return {
              id: doc.id,
              title: data.title || "",
              text: data.text || "",
              audioURL: data.audioURL || "",
              voiceID: data.voiceID || "",
              backgroundID: data.backgroundID || "",
              categoryID: data.categoryID || "",
              createdAt: data.createdAt || null,
              updatedAt: data.updatedAt || null,
              audioCreatedAt: data.audioCreatedAt || null,
              audioContentHash: (data.audioContentHash && String(data.audioContentHash).trim()) || "",
              audioVoiceID: (data.audioVoiceID && String(data.audioVoiceID).trim()) || "",
              audioBackgroundID: (data.audioBackgroundID && String(data.audioBackgroundID).trim()) || "",
            };
          });
          scripts.forEach(function (s) {
            if (s.audioContentHash && getStoredGeneratedHash(s.id) !== s.audioContentHash) {
              setStoredGeneratedHash(s.id, s.audioContentHash);
            }
            ensureFrozenAudioSettingsCached(s);
          });
          ownedScripts = scripts;
          rebuildCurrentScriptsFromSources();
        },
        function (e) {
          ownedScripts = [];
          rebuildCurrentScriptsFromSources();
          setMessage(e.message || "Could not load scripts.", "error");
        }
      );
    subscribeIncomingSharedScripts(uid);
  }

  /**
   * Shared Free taste counters (same doc iOS listens to). Lifetime for Free — never monthly-reset.
   * Content stays device-local; only these counters cross devices.
   */
  function subscribeUsageDoc(uid) {
    if (typeof usageDocUnsubscribe === "function") {
      usageDocUnsubscribe();
      usageDocUnsubscribe = null;
    }
    freeUsageReady = false;
    if (!uid) {
      accountInsightsSnapshot.usage = {};
      freeUsageReady = true;
      return;
    }
    usageDocUnsubscribe = db
      .collection("users")
      .doc(uid)
      .collection("meta")
      .doc("usage")
      .onSnapshot(
        function (snap) {
          accountInsightsSnapshot.usage = snap.exists ? snap.data() || {} : {};
          freeUsageReady = true;
          if (activeAdminTab === "home") {
            renderHomeFlow((currentUser && currentUser.displayName) || "");
          }
          if (activeAdminTab === "library" && activeLibraryTab === "my-library") {
            renderScripts(currentScripts);
          }
          try {
            renderAccountInsights();
          } catch (_eInsights) {}
        },
        function (err) {
          console.warn("[usage] listener failed", err && err.message);
          accountInsightsSnapshot.usage = accountInsightsSnapshot.usage || {};
          freeUsageReady = true;
          if (activeAdminTab === "home") {
            renderHomeFlow((currentUser && currentUser.displayName) || "");
          }
        }
      );
  }

  function stopUsageDocListener() {
    if (typeof usageDocUnsubscribe === "function") {
      usageDocUnsubscribe();
      usageDocUnsubscribe = null;
    }
    freeUsageReady = false;
  }

  hydrateAllOfflineAudio();

  if (isNewUserDemo()) {
    currentUser = { uid: "demo-new-user", email: "demo@example.com", displayName: "Alex" };
    currentScripts = [];
    currentPremade = [];
    renderAdminShell("demo@example.com", "Alex");
    activeAdminTab = "home";
    renderHomeFlow("Alex");
  }

  auth.onAuthStateChanged(function (user) {
    if (isNewUserDemo()) return;
    currentUser = user || null;
    if (!user) {
      if (hadSignedInUser) clearOfflineAudioDownloads();
      hadSignedInUser = false;
      renderSignedOut();
      return;
    }
    hadSignedInUser = true;
    root.innerHTML = '<p class="app-muted">Loading your profile...</p>';
    db
      .collection("users")
      .doc(user.uid)
      .get()
      .then(function (snap) {
        try {
          var resumeOn = readPrefResumeAdmin();
          var savedTab = localStorage.getItem(ADMIN_TAB_STORAGE_KEY);
          if (!resumeOn) {
            activeAdminTab = "home";
          } else if (savedTab === "app-library") {
            activeAdminTab = "library";
            activeLibraryTab = "app-library";
          } else if (savedTab === "account") {
            activeAdminTab = "home";
          } else if (savedTab === "backgrounds") {
            activeAdminTab = "audio";
            try {
              localStorage.setItem(ADMIN_TAB_STORAGE_KEY, "audio");
            } catch (_eTabm) {}
          } else if (savedTab) {
            activeAdminTab = savedTab;
          }
          var libSub = localStorage.getItem(PREF_LIBRARY_SUB_KEY);
          if (libSub === "app-library" || libSub === "my-library") {
            activeLibraryTab = libSub;
          }
        } catch (_e) {}
        currentUserProfile = snap.exists ? snap.data() || {} : {};
        ensureSignedInUserProfile(user, currentUserProfile, true).catch(function (err) {
          console.warn(
            "[profile] could not save users/" + user.uid,
            err && (err.message || err.code || err)
          );
        });
        hasVoiceCloneConsent = !!(currentUserProfile && currentUserProfile.voiceCloneConsentAcceptedAt);
        applyUserProfileDefaults({ forceVersion: true });
        maybePurgeOfflineAudioForTier();
        adminModeEnabled = userHasFirestoreAdmin() ? readAdminModeEnabled() : false;
        if (!userHasFirestoreAdmin()) {
          try {
            localStorage.removeItem(PREF_ADMIN_MODE_KEY);
          } catch (_eAdmin) {}
        }
        renderAdminShell(user.email, user.displayName);
        handleStripeAndAccountQueryParams();
        subscribeUserProfile(user.uid);
        subscribeUsageDoc(user.uid);
        subscribeScripts(user.uid);
        subscribePlaylists(user.uid);
        subscribePremade();
        subscribeCatalogCategories();
        subscribeBackgroundCatalog();
        subscribeClonedVoices(user.uid);
        refreshVoiceCloneLimits();
        subscribeUserBackgrounds(user.uid);
        subscribeListeningStats(user.uid);
        maybePresentPendingShareClaim();
      })
      .catch(function () {
        currentUserProfile = {};
        ensureSignedInUserProfile(user, {}, false).catch(function (err) {
          console.warn(
            "[profile] could not save users/" + user.uid,
            err && (err.message || err.code || err)
          );
        });
        adminModeEnabled = false;
        renderAdminShell(user.email, user.displayName);
        handleStripeAndAccountQueryParams();
        subscribeUserProfile(user.uid);
        subscribeUsageDoc(user.uid);
        subscribeScripts(user.uid);
        subscribePlaylists(user.uid);
        subscribePremade();
        subscribeCatalogCategories();
        subscribeBackgroundCatalog();
        subscribeClonedVoices(user.uid);
        refreshVoiceCloneLimits();
        subscribeUserBackgrounds(user.uid);
        subscribeListeningStats(user.uid);
        maybePresentPendingShareClaim();
      });
  });
})();
