/* ============================================================
   CLASH BLADE — Main Game Loop & Lifecycle Orchestrator
   Modular architecture: config, audio, arena, renderer,
   combat, enemies, ui, and carousel.
   ============================================================ */
(function (CB) {
  "use strict";
  const { S, dom } = CB;
  const { player, runStats } = S;
  /* ---------------- Update dispatch ---------------- */
  function update(dt) {
    CB.Combat.updatePlayer(dt);
    CB.Combat.updateAllies(dt);
    for (const e of S.enemies) if (e.alive) CB.Enemies.updateEnemy(e, dt);
    CB.Enemies.updateBoss(dt);
    CB.Combat.updateProjectiles(dt);
    CB.Combat.updatePickups(dt);
    CB.Enemies.updateTelegraphs(dt);
    CB.Enemies.updateWaveDirector(dt);
    CB.Math.compact(S.enemies, (e) => e.alive);
  }

  /* ---------------- Main loop (delta-time, high-refresh safe) ---------------- */

  // Browsers already schedule rAF at the panel refresh rate (60/90/120/144Hz).
  // We use frame-time based simulation, so gameplay speed never depends on FPS.
  function frame(now) {
    requestAnimationFrame(frame);
    if (!S.lastTime) S.lastTime = now;

    let dt = (now - S.lastTime) / 1000;
    S.lastTime = now;
    // Prevent a tab switch / WebView stall from producing a physics teleport.
    if (dt > 0.05) dt = 0.05;
    if (dt < 0) dt = 0;
    S._lastDt = dt;

    // When hidden, do not burn CPU/GPU on an invisible canvas. The next visible
    // frame is clamped above, so the simulation resumes cleanly.
    if (S.pageHidden) return;

    S.gameClock += dt;

    if (S.state === CB.STATE.PLAYING) {
      if (S.hitstop > 0) S.hitstop -= dt;
      else update(dt);
    }
    if (S.shakeTime > 0) S.shakeTime -= dt;
    if (S.comboTimer > 0) {
      S.comboTimer -= dt;
      if (S.comboTimer <= 0) { S.comboTimer = 0; S.combo = 0; }
    }
    CB.Arena.updateAmbience(dt);
    CB.Arena.updateFloatingAndParticles(dt);
    CB.Renderer.render();
    if (S.state === CB.STATE.PLAYING) {
      CB.UI.updateCooldownUI();
      // DOM text/layout work does not need to happen at 120Hz.
      if (now - S.lastHudRefresh >= 50) {
        CB.UI.updateHud();
        S.lastHudRefresh = now;
      }
    }
  }

  document.addEventListener("visibilitychange", () => {
    S.pageHidden = document.hidden;
    if (document.hidden) CB.Combat.clearInputState();
    S.lastTime = performance.now();
  });

  function resetRun() {
    CB.Combat.heroStats();
    player.x = S.W / 2; player.y = S.H * 0.62; player.facing = -Math.PI / 2;
    player.hp = player.maxHp;
    player.attack = null; player.buffered = null; player.chain = 0; player.chainTimer = 0;
    player.heavyCd = 0; player.dashCd = 0; player.dashT = 0;
    player.blocking = false; player.blockAge = 0; player.invuln = 0;
    player.rageTimer = 0; player.shieldTimer = 0; player.regenTick = 0; player.swingDir = 1;
    CB.Combat.setBlock(false);
    S.enemies = []; S.allies = []; S.projs = []; S.pickups = []; S.telegraphs = []; S.boss = null;
    S.particles = []; S.floatingTexts = []; S.slashFx = []; S.bloodDecals = [];
    S.score = 0; S.wave = 1; S.combo = 0; S.comboTimer = 0; S.maxCombo = 0;
    runStats.kills = 0; runStats.bossesDefeated = 0; runStats.goldEarned = 0;
    S.waveSpawnQueue = []; S.waveSpawnTimer = 0; S.waveClearedPause = 0;
    CB.Arena.buildAmbience();
  }
  function startGame() {
    if (S.gameOverTimer) { clearTimeout(S.gameOverTimer); S.gameOverTimer = null; }
    resetRun();
    CB.UI.hideGameplayNotifications();
    S.state = CB.STATE.PLAYING;
    CB.UI.showScreen(null);
    CB.UI.showControls(true);
    CB.UI.updateHud();
    CB.Enemies.startWave(1); // startWave() already cuts straight into the Enemy Fight BGM
  }
  function gameOver() {
    if (S.state === CB.STATE.OVER) return;
    S.state = CB.STATE.OVER;
    CB.UI.resetBackExitState(); // leaving active gameplay cancels any pending double-tap-to-exit
    CB.UI.hideGameplayNotifications();
    CB.Audio.playBgm("home"); CB.Audio.sfx.over();
    CB.UI.showControls(false); CB.Combat.setBlock(false);
    const best = CB.Storage.getHighScore(); let isBest = false;
    if (S.score > best) { CB.Storage.setHighScore(S.score); isBest = true; }
    dom.overScoreEl.textContent = S.score;
    dom.overWaveEl.textContent = S.wave;
    dom.overKillsEl.textContent = runStats.kills;
    dom.overComboEl.textContent = S.maxCombo;
    dom.overBossesEl.textContent = runStats.bossesDefeated;
    dom.overGoldEl.textContent = runStats.goldEarned;
    dom.newBestTag.classList.toggle("hidden", !isBest);
    dom.hudBestEl.textContent = CB.Storage.getHighScore();
    dom.startBestEl.textContent = CB.Storage.getHighScore();
    dom.startGoldEl.textContent = CB.Storage.getGold();
    if (S.gameOverTimer) clearTimeout(S.gameOverTimer);
    S.gameOverTimer = setTimeout(() => {
      S.gameOverTimer = null;
      if (S.state === CB.STATE.OVER) CB.UI.showScreen("over");
    }, 600);
  }
  function togglePause() {
    if (S.state === CB.STATE.PLAYING) {
      S.state = CB.STATE.PAUSED;
      CB.UI.showScreen("pause"); CB.UI.showControls(false);
      CB.Combat.setBlock(false); CB.Audio.pauseBgm();
      CB.UI.resetBackExitState(); // leaving active gameplay cancels any pending double-tap-to-exit
    } else if (S.state === CB.STATE.PAUSED) {
      S.state = CB.STATE.PLAYING;
      CB.UI.showScreen(null); CB.UI.showControls(true);
      CB.Audio.resumeBgm();
    }
  }

  /* ---------------- Boot ---------------- */
  function init() {
    CB.Arena.resize();
    CB.Combat.heroStats();
    player.x = S.W / 2; player.y = S.H * 0.62;
    CB.UI.wireUI();
    CB.UI.wireSelectionGuards();
    CB.UI.wireBackButton();
    CB.UI.startHowtoAutoScroll();
    CB.Combat.positionJoyEls();
    dom.startBestEl.textContent = CB.Storage.getHighScore();
    dom.startGoldEl.textContent = CB.Storage.getGold();
    dom.hudBestEl.textContent = CB.Storage.getHighScore();
    CB.UI.showScreen("start");
    CB.UI.showControls(false);
    CB.UI.updateHud();
    CB.Audio.playBgm("home");
    S.lastTime = performance.now();
    requestAnimationFrame(frame);
  }

  init();

  CB.Game = {
    update,
    frame,
    resetRun,
    startGame,
    gameOver,
    togglePause,
    init,
  };
})(window.ClashBlade);
