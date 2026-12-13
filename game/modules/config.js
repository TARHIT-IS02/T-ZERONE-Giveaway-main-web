/* ============================================================
   CLASH BLADE — Config, Storage, Math & Shared State
   ============================================================ */
(function () {
  "use strict";
  const TAU = Math.PI * 2;
  const STATE = { START: "start", PLAYING: "playing", PAUSED: "paused", OVER: "over" };

  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d", { alpha: true, desynchronized: true, powerPreference: "high-performance" });
  ctx.imageSmoothingEnabled = true;

  const dom = {
    canvas,
    ctx,
    appRoot: document.getElementById("game-app"),
    hud: document.getElementById("hud"),
    hudScoreEl: document.getElementById("hud-score"),
    hudGoldEl: document.getElementById("hud-gold"),
    hudBestEl: document.getElementById("hud-best"),
    hudWaveEl: document.getElementById("hud-wave"),
    hpFillEl: document.getElementById("hp-bar-fill"),
    hpPctEl: document.getElementById("hp-pct"),
    hpVignetteEl: document.getElementById("hp-vignette"),
    waveBannerEl: document.getElementById("wave-banner"),
    backExitToastEl: document.getElementById("back-exit-toast"),
    pauseBtn: document.getElementById("pause-btn"),
    touchZone: document.getElementById("touch-zone"),
    joyBase: document.getElementById("joy-base"),
    joyKnob: document.getElementById("joy-knob"),
    actionCluster: document.getElementById("action-cluster"),
    btnAttack: document.getElementById("btn-attack"),
    btnHeavy: document.getElementById("btn-heavy"),
    btnDash: document.getElementById("btn-dash"),
    btnBlock: document.getElementById("btn-block"),
    cdHeavyEl: document.getElementById("cd-heavy"),
    cdDashEl: document.getElementById("cd-dash"),
    screenStart: document.getElementById("screen-start"),
    screenPause: document.getElementById("screen-pause"),
    screenOver: document.getElementById("screen-over"),
    screenShop: document.getElementById("screen-shop"),
    screenSettings: document.getElementById("screen-settings"),
    startBtn: document.getElementById("start-btn"),
    resumeBtn: document.getElementById("resume-btn"),
    restartFromPauseBtn: document.getElementById("restart-from-pause-btn"),
    retryBtn: document.getElementById("retry-btn"),
    startBestEl: document.getElementById("start-best"),
    startGoldEl: document.getElementById("start-gold"),
    overScoreEl: document.getElementById("over-score"),
    overWaveEl: document.getElementById("over-wave"),
    overKillsEl: document.getElementById("over-kills"),
    overComboEl: document.getElementById("over-combo"),
    overBossesEl: document.getElementById("over-bosses"),
    overGoldEl: document.getElementById("over-gold"),
    newBestTag: document.getElementById("new-best-tag"),
    shopGoldEl: document.getElementById("shop-gold"),
    shopListEl: document.getElementById("shop-list"),
    shopTabsEl: document.getElementById("shop-tabs"),
    heroListEl: document.getElementById("hero-list"),
    heroSelectModal: document.getElementById("hero-select-modal"),
    heroSelectListEl: document.getElementById("hero-select-list"),
    launchBtn: document.getElementById("launch-btn"),
    heroSelectCancel: document.getElementById("hero-select-cancel"),
    masterVol: document.getElementById("master-vol"),
    homeMusicVol: document.getElementById("home-music-vol"),
    gameMusicVol: document.getElementById("game-music-vol"),
    sfxVol: document.getElementById("sfx-vol"),
    joySizeInput: document.getElementById("joy-size"),
    joyModeDynamic: document.getElementById("joy-mode-dynamic"),
    joyModeFixed: document.getElementById("joy-mode-fixed"),
  };

  function safeGet(key, fallback) {
    try { const v = localStorage.getItem(key); return v === null ? fallback : v; }
    catch (e) { return fallback; }
  }
  function safeSet(key, val) { try { localStorage.setItem(key, val); } catch (e) {} }

  const HIGH_SCORE_KEY = "clashArenaHighScore";
  const GOLD_KEY = "clashArenaGold";
  const UPGRADES_KEY = "clashArenaUpgrades";
  const SETTINGS_KEY = "clashArenaSettings";
  const HERO_KEY = "clashArenaHero";

  const DEFAULT_UPGRADES = {
    blade: 0, heavymastery: 0, crit: 0, reach: 0, fury: 0, executioner: 0,
    vitality: 0, plating: 0, regen: 0, blockmaster: 0,
    boots: 0, dashmaster: 0, acrobat: 0,
    goldbag: 0, warhorn: 0, magnet: 0, lifesteal: 0, shockwave: 0,
  };
  const DEFAULT_SETTINGS = { master: 100, homeMusic: 25, gameMusic: 40, sfx: 90, joySize: 120, joyMode: "dynamic" };

  const HERO_DEFS = [
    { key: "barbarian", name: "BARBARIAN", desc: "Balanced sword fighter. Reliable and brave.", hp: 105, speed: 255, dmg: 12, range: 62, arc: 2.4, atkTime: 0.29, ranged: false, look: { sprite: "barbarian", skin: "#F2B279", hair: "#FFD34D", cloth: "#B44E2A", weapon: "sword" } },
    { key: "archer", name: "ARCHER", desc: "Nimble bow sharpshooter. Strikes swiftly from afar.", hp: 85, speed: 275, dmg: 10, range: 999, arc: 0, atkTime: 0.27, ranged: true, proj: { kind: "arrow", speed: 510, color: "#FF7FB8" }, look: { sprite: "archer", skin: "#F2C79A", hair: "#7A1E4E", cloth: "#FF5FA8", cloth2: "#FFB6D9", weapon: "bow", female: true, ponytail: true } },
    { key: "goblin", name: "GOBLIN", desc: "Lightning fast dagger strikes, low health.", hp: 82, speed: 310, dmg: 9, range: 52, arc: 2.0, atkTime: 0.20, ranged: false, look: { sprite: "goblin", skin: "#7ED321", hair: "#4A8F12", cloth: "#6B4A2B", weapon: "dagger" } },
    { key: "valkyrie", name: "VALKYRIE", desc: "Whirling axe hits every enemy around her.", hp: 120, speed: 240, dmg: 12, range: 70, arc: TAU, atkTime: 0.40, ranged: false, look: { sprite: "valkyrie", skin: "#F2B279", hair: "#FF6A00", cloth: "#7A3B4E", weapon: "axe" } },
    { key: "hogrider", name: "HOG RIDER", desc: "Fast hammer bruiser. HOG RIDAAAA!", hp: 110, speed: 292, dmg: 14, range: 62, arc: 2.2, atkTime: 0.30, ranged: false, look: { sprite: "hogrider", skin: "#8A5A34", hair: "#1B1B1B", cloth: "#3C6E3C", weapon: "hammer", mount: true } },
    { key: "pekka", name: "P.E.K.K.A", desc: "Slow armored titan with a devastating blade.", hp: 165, speed: 200, dmg: 22, range: 74, arc: 2.6, atkTime: 0.50, ranged: false, look: { sprite: "pekka", skin: "#B9C2E8", hair: "#3E4462", cloth: "#3E4462", weapon: "darkblade", helm: "#5A64A0", horns: true, scale: 1.2 } },
    { key: "barbking", name: "BARBARIAN KING", desc: "Royal greatsword hero. Big reach, big damage.", hp: 155, speed: 230, dmg: 18, range: 76, arc: 2.6, atkTime: 0.37, ranged: false, look: { sprite: "barbking", skin: "#E8A972", hair: "#3B2A1A", cloth: "#6B4A2B", weapon: "sword", crown: true, scale: 1.25 } },
    { key: "archerqueen", name: "ARCHER QUEEN", desc: "Deadly royal archer. Fights from range.", hp: 90, speed: 268, dmg: 11, range: 999, arc: 0, atkTime: 0.29, ranged: true, proj: { kind: "arrow", speed: 530, color: "#FFD34D" }, look: { sprite: "archerqueen", skin: "#F2C79A", hair: "#B45AF2", cloth: "#5A3B7A", weapon: "bow", crown: true } },
    { key: "wizard", name: "WIZARD", desc: "Hurls explosive fireballs straight from his bare hands.", hp: 85, speed: 245, dmg: 13, range: 999, arc: 0, atkTime: 0.42, ranged: true, proj: { kind: "fire", speed: 430, color: "#FF9F0A" }, look: { sprite: "wizard", skin: "#F2B279", hair: "#3B2A1A", cloth: "#1F4EA3", cloth2: "#3C7DE2", weapon: "hands", hood: true, orb: "#FF9F0A" } },
    { key: "witch", name: "WITCH", desc: "Fires arcane bolts & summons 5 skeletons from underground!", hp: 95, speed: 240, dmg: 12, range: 999, arc: 0, atkTime: 0.36, ranged: true, proj: { kind: "bolt", speed: 450, color: "#B45AF2" }, look: { sprite: "witch", skin: "#C9A0E8", hair: "#3B1B5A", cloth: "#4A2B6E", weapon: "staff", hood: true, orb: "#B45AF2" } },
    { key: "golem", name: "GOLEM", desc: "Stone colossus! Leaps & slams molten fire into the ground.", hp: 205, speed: 185, dmg: 21, range: 82, arc: TAU, atkTime: 0.56, ranged: false, look: { sprite: "golem", skin: "#8A8F96", hair: "#5A5F66", cloth: "#6A6F76", weapon: "fist", scale: 1.68, twoHanded: true, slam: true, lavaSlam: true } },
    { key: "giant", name: "GIANT", desc: "Towering brawler! Crushes foes with two-handed ground slams.", hp: 185, speed: 195, dmg: 20, range: 80, arc: TAU, atkTime: 0.50, ranged: false, look: { sprite: "giant", skin: "#E8A972", hair: "#B4501E", cloth: "#8A6B4A", weapon: "fist", scale: 1.75, twoHanded: true, slam: true } },
  ];

  const SHOP_TABS = [
    { key: "offense", name: "OFFENSE" },
    { key: "defense", name: "DEFENSE" },
    { key: "mobility", name: "MOBILITY" },
    { key: "utility", name: "UTILITY" },
  ];
  const SHOP_DEFS = [
    { tab: "offense", key: "blade", name: "SHARPENED BLADE", desc: "+2 attack damage", max: 8, base: 60 },
    { tab: "offense", key: "heavymastery", name: "HEAVY MASTERY", desc: "+15% heavy damage", max: 6, base: 90 },
    { tab: "offense", key: "crit", name: "CRITICAL EDGE", desc: "+5% crit chance", max: 6, base: 110 },
    { tab: "offense", key: "reach", name: "LONG REACH", desc: "+6 attack range", max: 6, base: 80 },
    { tab: "offense", key: "fury", name: "BATTLE FURY", desc: "-6% attack time", max: 6, base: 120 },
    { tab: "offense", key: "executioner", name: "EXECUTIONER", desc: "+8% boss damage", max: 6, base: 140 },
    { tab: "defense", key: "vitality", name: "VITALITY", desc: "+20 max HP", max: 8, base: 70 },
    { tab: "defense", key: "plating", name: "IRON PLATING", desc: "-6% damage taken", max: 6, base: 110 },
    { tab: "defense", key: "regen", name: "REGENERATION", desc: "+1 HP per second", max: 6, base: 130 },
    { tab: "defense", key: "blockmaster", name: "BLOCK MASTERY", desc: "Wider parry & softer blocks", max: 6, base: 120 },
    { tab: "mobility", key: "boots", name: "SWIFT BOOTS", desc: "+20 move speed", max: 6, base: 80 },
    { tab: "mobility", key: "dashmaster", name: "DASH MASTERY", desc: "-0.15s dash cooldown", max: 6, base: 100 },
    { tab: "mobility", key: "acrobat", name: "ACROBAT", desc: "+4% dodge chance", max: 6, base: 120 },
    { tab: "utility", key: "goldbag", name: "GOLD BAG", desc: "+10% gold gain", max: 6, base: 90 },
    { tab: "utility", key: "magnet", name: "LOOT MAGNET", desc: "Wider pickup range", max: 5, base: 80 },
    { tab: "utility", key: "lifesteal", name: "LIFESTEAL", desc: "+1 HP per melee hit", max: 5, base: 150 },
    { tab: "utility", key: "shockwave", name: "SHOCKWAVE", desc: "Heavy hits emit a shockwave", max: 5, base: 170 },
  ];

  const S = {
    upgrades: null,
    settings: null,
    selectedHero: "barbarian",
    W: 0, H: 0, DPR: 1,
    fieldCanvas: null,
    cloudShadows: [],
    shakeTime: 0, shakeMag: 0, hitstop: 0,
    floatingTexts: [], particles: [], magicCircles: [], slashFx: [], bloodDecals: [],
    combo: 0, comboTimer: 0, maxCombo: 0,
    state: STATE.START,
    score: 0, wave: 1,
    runStats: { kills: 0, bossesDefeated: 0, goldEarned: 0 },
    player: {
      x: 0, y: 0, r: 15, facing: -Math.PI / 2,
      hp: 100, maxHp: 100, speed: 250,
      dmg: 12, range: 60, arc: 2.4, atkTime: 0.3,
      attack: null, chain: 0, chainTimer: 0, buffered: null,
      heavyCd: 0, dashCd: 0, dashT: 0, dashDx: 0, dashDy: 0,
      blocking: false, blockAge: 0,
      invuln: 0, rageTimer: 0, shieldTimer: 0, regenTick: 0,
      swingDir: 1, moving: false, mouthOpen: 0,
    },
    enemies: [], allies: [], projs: [], pickups: [], telegraphs: [],
    boss: null,
    waveSpawnQueue: [], waveSpawnTimer: 0, waveClearedPause: 0,
    gameClock: 0, lastTime: 0, lastHudRefresh: 0, pageHidden: false,
    gameOverTimer: null,
    currentShopTab: "offense",
    settingsReturn: "start",
    resetHowtoAutoScroll: null,
    heroCarousel: null,
    heroSelectCarousel: null,
    keys: Object.create(null),
    joy: { active: false, id: null, bx: 0, by: 0, x: 0, y: 0 },
  };

  const Storage = {
    getHighScore: () => parseInt(safeGet(HIGH_SCORE_KEY, "0"), 10) || 0,
    setHighScore: (v) => safeSet(HIGH_SCORE_KEY, String(v)),
    getGold: () => parseInt(safeGet(GOLD_KEY, "0"), 10) || 0,
    setGold: (v) => safeSet(GOLD_KEY, String(Math.max(0, Math.floor(v)))),
    getUpgrades: () => {
      try {
        const raw = safeGet(UPGRADES_KEY, null);
        if (!raw) return { ...DEFAULT_UPGRADES };
        return { ...DEFAULT_UPGRADES, ...JSON.parse(raw) };
      } catch (e) { return { ...DEFAULT_UPGRADES }; }
    },
    setUpgrades: (u) => safeSet(UPGRADES_KEY, JSON.stringify(u)),
    lvl: (k) => S.upgrades[k] || 0,
    getSettings: () => {
      try {
        const raw = safeGet(SETTINGS_KEY, null);
        if (!raw) return { ...DEFAULT_SETTINGS };
        const parsed = JSON.parse(raw);
        if (parsed && parsed.music !== undefined && parsed.homeMusic === undefined && parsed.gameMusic === undefined) {
          parsed.homeMusic = parsed.music;
          parsed.gameMusic = parsed.music;
        }
        return { ...DEFAULT_SETTINGS, ...parsed };
      } catch (e) { return { ...DEFAULT_SETTINGS }; }
    },
    setSettings: (s) => safeSet(SETTINGS_KEY, JSON.stringify(s)),
    getHero: () => {
      const v = safeGet(HERO_KEY, "barbarian");
      return HERO_DEFS.some((h) => h.key === v) ? v : "barbarian";
    },
    setHero: (v) => safeSet(HERO_KEY, v),
    heroDef: () => HERO_DEFS.find((h) => h.key === S.selectedHero) || HERO_DEFS[0],
    upgradeCost: (def) => Math.round(def.base * (1 + (S.upgrades[def.key] || 0) * 0.8)),
  };

  S.upgrades = Storage.getUpgrades();
  S.settings = Storage.getSettings();
  S.selectedHero = Storage.getHero();

  const MathUtil = {
    rand: (a, b) => a + Math.random() * (b - a),
    chance60: (p, dt) => Math.random() < (1 - Math.pow(1 - p, dt * 60)),
    compact: (arr, pred) => {
      let w = 0;
      for (let i = 0; i < arr.length; i++) {
        if (pred(arr[i])) arr[w++] = arr[i];
      }
      arr.length = w;
    },
    clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
    dist2: (ax, ay, bx, by) => { const dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; },
    circleHit: (ax, ay, ar, bx, by, br) => {
      const dx = ax - bx, dy = ay - by;
      return dx * dx + dy * dy <= (ar + br) * (ar + br);
    },
    angDiff: (a, b) => { let d = a - b; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU; return d; },
    shade: (hex, amt) => {
      let c = parseInt(hex.slice(1), 16);
      let r = MathUtil.clamp(((c >> 16) & 255) + amt, 0, 255);
      let g = MathUtil.clamp(((c >> 8) & 255) + amt, 0, 255);
      let b = MathUtil.clamp((c & 255) + amt, 0, 255);
      return "#" + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
    },
    y_seed: (x, y) => x * 0.013 + y * 0.017,
  };

  window.ClashBlade = {
    TAU,
    STATE,
    HERO_DEFS,
    SHOP_TABS,
    SHOP_DEFS,
    DEFAULT_UPGRADES,
    DEFAULT_SETTINGS,
    MAX_PARTICLES: 380,
    MAX_BLOOD_DECALS: 60,
    COMBO_WINDOW: 2.2,
    RANGED_SWING_TRIGGER: 66,
    RANGED_SWING_RANGE: 58,
    RANGED_SWING_ARC: 2.0,
    dom,
    S,
    Storage,
    Math: MathUtil,
  };
})();
