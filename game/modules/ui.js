/* ============================================================
   CLASH BLADE — HUD, Barracks, Settings, Back-Guard & Screens
   ============================================================ */
(function (CB) {
  "use strict";
  const { S, dom } = CB;
  const { player, joy } = S;
  document.getElementById("back-home-start").onclick = goHome;
  document.getElementById("back-home-over").onclick = goHome;
  function goHome() { window.location.href = "../index.html"; }

  /* Pause screen's "BACK TO HOME PAGE" returns straight to the in-game Main
     Menu (screen-start) — plain menu navigation, no confirmation popup. */
  document.getElementById("back-home-pause").onclick = () => {
    CB.Audio.sfx.ui();
    goHomeScreen();
  };

  /* ---------------- HUD ---------------- */
  function updateHud() {
    dom.hudScoreEl.textContent = S.score;
    dom.hudGoldEl.textContent = CB.Storage.getGold();
    dom.hudWaveEl.textContent = S.wave;
    dom.hudBestEl.textContent = CB.Storage.getHighScore();
    const pct = CB.Math.clamp(player.hp / player.maxHp, 0, 1);
    dom.hpFillEl.style.width = (pct * 100) + "%";
    if (dom.hpPctEl) dom.hpPctEl.textContent = Math.round(pct * 100) + "%";
    dom.hpFillEl.classList.toggle("hp-mid", pct <= 0.5 && pct > 0.25);
    dom.hpFillEl.classList.toggle("hp-low", pct <= 0.25);
    dom.hpVignetteEl.classList.toggle("active", pct <= 0.25 && S.state === CB.STATE.PLAYING);
  }
  function updateCooldownUI() {
    dom.cdHeavyEl.style.height = (CB.Math.clamp(player.heavyCd / 2.4, 0, 1) * 100) + "%";
    const dashMax = Math.max(0.6, 1.6 - CB.Storage.lvl("dashmaster") * 0.15);
    dom.cdDashEl.style.height = (CB.Math.clamp(player.dashCd / dashMax, 0, 1) * 100) + "%";
  }


  /* ---------------- Screens & state ---------------- */
  const screens = { start: dom.screenStart, pause: dom.screenPause, over: dom.screenOver, shop: dom.screenShop, settings: dom.screenSettings };
  function showScreen(name) {
    for (const k in screens) screens[k].classList.toggle("active", k === name);

    // Gameplay-only notifications must never remain visible over menus.
    // A screen transition is also the authoritative boundary for clearing
    // transient wave/floating notifications.
    if (name !== null) {
      hideGameplayNotifications();
    }

    if (name === "start" && S.resetHowtoAutoScroll) S.resetHowtoAutoScroll();
  }

  function hideGameplayNotifications() {
    if (dom.waveBannerEl) {
      dom.waveBannerEl.classList.remove("show", "boss-wave");
      dom.waveBannerEl.textContent = "";
      dom.waveBannerEl.setAttribute("aria-hidden", "true");
    }
    // WAVE CLEAR and other transient floating notifications are rendered on
    // the gameplay canvas, so discard them as soon as gameplay is left.
    S.floatingTexts = [];
  }
  function showControls(on) {
    [dom.hud, dom.pauseBtn, dom.touchZone, dom.actionCluster].forEach((el) => el.classList.toggle("hidden", !on));
    if (on && S.settings.joyMode === "fixed") {
      const a = CB.Combat.fixedAnchor();
      joy.bx = a.x; joy.by = a.y;
      dom.joyBase.classList.remove("hidden");
      CB.Combat.setJoyVisual(0, 0);
    } else {
      dom.joyBase.classList.add("hidden");
    }
  }

  S.heroCarousel = window.ClashCarousel.create({
    listEl: dom.heroListEl,
    dotsEl: document.getElementById("hero-carousel-dots"),
    prevBtn: document.getElementById("hero-carousel-prev"),
    nextBtn: document.getElementById("hero-carousel-next"),
    onNavigate: () => CB.Audio.sfx.ui(),
  });
  S.heroSelectCarousel = window.ClashCarousel.create({
    listEl: dom.heroSelectListEl,
    dotsEl: document.getElementById("hero-select-dots"),
    prevBtn: document.getElementById("hero-select-prev"),
    nextBtn: document.getElementById("hero-select-next"),
    onNavigate: () => CB.Audio.sfx.ui(),
  });

  function upgradeCost(def) { return Math.round(def.base * (1 + CB.Storage.lvl(def.key) * 0.8)); }

  function renderShopTabs() {
    dom.shopTabsEl.innerHTML = "";
    CB.SHOP_TABS.forEach((t) => {
      const b = document.createElement("button");
      b.className = "shop-tab" + (t.key === S.currentShopTab ? " active" : "");
      b.textContent = t.name;
      b.onclick = () => { S.currentShopTab = t.key; CB.Audio.sfx.ui(); renderShopTabs(); renderShop(); };
      dom.shopTabsEl.appendChild(b);
    });
  }
  function renderShop() {
    dom.shopGoldEl.textContent = CB.Storage.getGold();
    dom.shopListEl.innerHTML = "";
    CB.SHOP_DEFS.filter((d) => d.tab === S.currentShopTab).forEach((def) => {
      const cur = CB.Storage.lvl(def.key), maxed = cur >= def.max, cost = CB.Storage.upgradeCost(def);
      const item = document.createElement("div"); item.className = "shop-item";
      const info = document.createElement("div"); info.className = "shop-item-info";
      const nm = document.createElement("div"); nm.className = "shop-item-name"; nm.textContent = def.name;
      const ds = document.createElement("div"); ds.className = "shop-item-desc"; ds.textContent = def.desc;
      const lvlWrap = document.createElement("div"); lvlWrap.className = "shop-item-level";
      for (let i = 0; i < def.max; i++) {
        const pip = document.createElement("span");
        pip.className = "shop-pip" + (i < cur ? " filled" : "");
        lvlWrap.appendChild(pip);
      }
      info.appendChild(nm); info.appendChild(ds); info.appendChild(lvlWrap);
      const buy = document.createElement("button"); buy.className = "shop-buy-btn";
      if (maxed) { buy.textContent = "MAX"; buy.disabled = true; }
      else {
        buy.textContent = cost + " G";
        buy.disabled = CB.Storage.getGold() < cost;
        buy.onclick = () => {
          if (CB.Storage.getGold() >= cost) {
            CB.Storage.setGold(CB.Storage.getGold() - cost);
            S.upgrades[def.key] = cur + 1;
            CB.Storage.setUpgrades(S.upgrades);
            CB.Audio.sfx.powerup();
            renderShop();
            dom.startGoldEl.textContent = CB.Storage.getGold();
          }
        };
      }
      item.appendChild(info); item.appendChild(buy);
      dom.shopListEl.appendChild(item);
    });
  }

  function renderHeroList(container) {
    container.innerHTML = "";
    CB.HERO_DEFS.forEach((h) => {
      const item = document.createElement("div");
      item.className = "hull-item" + (h.key === S.selectedHero ? " selected" : "");
      item.dataset.heroKey = h.key;
      const cv = document.createElement("canvas");
      cv.width = 84; cv.height = 76;
      const paintThumb = () => {
        const tctx = cv.getContext("2d");
        tctx.clearRect(0, 0, cv.width, cv.height);
        CB.Renderer.drawCharacter(tctx, 42, 44, 17, Math.PI / 2, h.look, {});
      };
      paintThumb();
      cv._paintThumb = paintThumb;
      const nm = document.createElement("div"); nm.className = "hull-item-name"; nm.textContent = h.name;
      const ds = document.createElement("div"); ds.className = "hull-item-desc"; ds.textContent = h.desc;
      const btn = document.createElement("button");
      btn.className = "hull-select-btn" + (h.key === S.selectedHero ? " active" : "");
      btn.textContent = h.key === S.selectedHero ? "SELECTED" : "SELECT";
      btn.type = "button";

      // The entire character card is a selection target. Ignore a click that
      // was actually a drag gesture so swiping never accidentally changes the
      // champion.
      let pointerStartX = 0, pointerStartY = 0, dragged = false;
      item.addEventListener("pointerdown", (e) => {
        pointerStartX = e.clientX;
        pointerStartY = e.clientY;
        dragged = false;
      }, { passive: true });
      item.addEventListener("pointermove", (e) => {
        if (Math.hypot(e.clientX - pointerStartX, e.clientY - pointerStartY) > 8) {
          dragged = true;
        }
      }, { passive: true });
      item.addEventListener("click", () => {
        if (!dragged) selectHero(h.key);
      });
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (!dragged) selectHero(h.key);
      });

      item.appendChild(cv); item.appendChild(nm); item.appendChild(ds); item.appendChild(btn);
      container.appendChild(item);
    });
    if (container === dom.heroListEl && S.heroCarousel) S.heroCarousel.refresh(S.selectedHero);
    else if (container === dom.heroSelectListEl && S.heroSelectCarousel) S.heroSelectCarousel.refresh(S.selectedHero);
  }

  if (CB.Renderer && typeof CB.Renderer.onSpritesReady === "function") {
    CB.Renderer.onSpritesReady(() => {
      [dom.heroListEl, dom.heroSelectListEl].forEach((container) => {
        if (!container) return;
        const cards = container.children;
        for (let i = 0; i < cards.length; i++) {
          const cv = cards[i].querySelector("canvas");
          if (cv && typeof cv._paintThumb === "function") cv._paintThumb();
        }
      });
    });
  }

  function updateHeroSelectionUI(container) {
    if (!container) return;
    const cards = container.children;
    for (let i = 0; i < cards.length; i++) {
      const card = cards[i];
      const selected = card.dataset.heroKey === S.selectedHero;
      card.classList.toggle("selected", selected);
      const btn = card.querySelector(".hull-select-btn");
      if (btn) {
        btn.classList.toggle("active", selected);
        btn.textContent = selected ? "SELECTED" : "SELECT";
      }
    }
  }

  function selectHero(key) {
    if (!CB.HERO_DEFS.some((h) => h.key === key)) return;
    if (S.selectedHero === key) {
      CB.Audio.sfx.ui();
      return;
    }
    S.selectedHero = key;
    CB.Storage.setHero(key);
    CB.Combat.heroStats();
    CB.Audio.sfx.ui();

    // Update the existing cards in place instead of rebuilding canvases and
    // resetting scroll state. This keeps both carousels visually stable and
    // removes selection-induced hitching.
    updateHeroSelectionUI(dom.heroListEl);
    updateHeroSelectionUI(dom.heroSelectListEl);

    // The newly selected champion becomes the front-most/centered card in
    // whichever carousel(s) are currently populated. Safe to call on a
    // carousel that hasn't been rendered yet (it just no-ops).
    if (S.heroCarousel) S.heroCarousel.focus(key, true);
    if (S.heroSelectCarousel) S.heroSelectCarousel.focus(key, true);
  }
  function openBarracks() {
    showScreen("shop");
    renderShopTabs();
    renderShop();
    dom.shopGoldEl.textContent = CB.Storage.getGold();
    renderHeroList(dom.heroListEl);
  }
  function openHeroSelect() {
    dom.heroSelectModal.classList.remove("hidden");
    renderHeroList(dom.heroSelectListEl);
  }
  function closeHeroSelect() { dom.heroSelectModal.classList.add("hidden"); }

  /* ---------------- Settings wiring ---------------- */

  function setJoyMode(m) {
    S.settings.joyMode = m; CB.Storage.setSettings(S.settings);
    dom.joyModeDynamic.classList.toggle("active", m === "dynamic");
    dom.joyModeFixed.classList.toggle("active", m === "fixed");
    if (S.state === CB.STATE.PLAYING) showControls(true);
  }
  const masterVolPct = document.getElementById("master-vol-pct");
  const homeMusicVolPct = document.getElementById("home-music-vol-pct");
  const gameMusicVolPct = document.getElementById("game-music-vol-pct");
  const sfxVolPct = document.getElementById("sfx-vol-pct");
  const joySizePct = document.getElementById("joy-size-pct");
  function refreshVolPercents() {
    if (masterVolPct) masterVolPct.textContent = S.settings.master + "%";
    if (homeMusicVolPct) homeMusicVolPct.textContent = S.settings.homeMusic + "%";
    if (gameMusicVolPct) gameMusicVolPct.textContent = S.settings.gameMusic + "%";
    if (sfxVolPct) sfxVolPct.textContent = S.settings.sfx + "%";
    if (joySizePct) joySizePct.textContent = S.settings.joySize + "%";
    if (dom.masterVol) dom.masterVol.style.setProperty("--fill", S.settings.master + "%");
    if (dom.homeMusicVol) dom.homeMusicVol.style.setProperty("--fill", S.settings.homeMusic + "%");
    if (dom.gameMusicVol) dom.gameMusicVol.style.setProperty("--fill", S.settings.gameMusic + "%");
    if (dom.sfxVol) dom.sfxVol.style.setProperty("--fill", S.settings.sfx + "%");
    if (dom.joySizeInput) {
      const joyMin = Number(dom.joySizeInput.min || 80), joyMax = Number(dom.joySizeInput.max || 170);
      const joyPct = ((S.settings.joySize - joyMin) / (joyMax - joyMin)) * 100;
      dom.joySizeInput.style.setProperty("--fill", Math.max(0, Math.min(100, joyPct)) + "%");
    }
  }
  function openSettings(from) {
    S.settingsReturn = from;
    dom.masterVol.value = S.settings.master;
    dom.homeMusicVol.value = S.settings.homeMusic;
    dom.gameMusicVol.value = S.settings.gameMusic;
    dom.sfxVol.value = S.settings.sfx;
    dom.joySizeInput.value = S.settings.joySize;
    refreshVolPercents();
    setJoyMode(S.settings.joyMode);
    showScreen("settings");
  }

  /* ---------------- UI wiring ---------------- */
  function wireUI() {
    dom.startBtn.onclick = () => { CB.Audio.sfx.ui(); openHeroSelect(); };
    dom.launchBtn.onclick = () => { CB.Audio.sfx.ui(); closeHeroSelect(); CB.Game.startGame(); };
    dom.heroSelectCancel.onclick = () => { CB.Audio.sfx.ui(); closeHeroSelect(); };
    dom.retryBtn.onclick = () => { CB.Audio.sfx.ui(); CB.Game.startGame(); };
    dom.resumeBtn.onclick = () => { CB.Audio.sfx.ui(); CB.Game.togglePause(); };
    dom.restartFromPauseBtn.onclick = () => { CB.Audio.sfx.ui(); CB.Game.startGame(); };
    dom.pauseBtn.onclick = () => { CB.Audio.sfx.ui(); CB.Game.togglePause(); };

    document.getElementById("barracks-btn").onclick = () => { CB.Audio.sfx.ui(); openBarracks(); };
    document.getElementById("barracks-btn-over").onclick = () => { CB.Audio.sfx.ui(); openBarracks(); };
    document.getElementById("back-from-shop").onclick = () => {
      CB.Audio.sfx.ui();
      dom.startBestEl.textContent = CB.Storage.getHighScore();
      dom.startGoldEl.textContent = CB.Storage.getGold();
      showScreen(S.state === CB.STATE.OVER ? "over" : "start");
    };

    document.getElementById("settings-btn-start").onclick = () => { CB.Audio.sfx.ui(); openSettings("start"); };
    document.getElementById("settings-btn-pause").onclick = () => { CB.Audio.sfx.ui(); openSettings("pause"); };
    document.getElementById("back-from-settings").onclick = () => { CB.Audio.sfx.ui(); showScreen(S.settingsReturn); };

    dom.masterVol.oninput = (e) => { S.settings.master = +e.target.value; CB.Storage.setSettings(S.settings); CB.Audio.updateAudioGain(); CB.Audio.updateBgmGain(); refreshVolPercents(); };
    dom.homeMusicVol.oninput = (e) => { S.settings.homeMusic = +e.target.value; CB.Storage.setSettings(S.settings); CB.Audio.updateBgmGain(); refreshVolPercents(); };
    dom.gameMusicVol.oninput = (e) => { S.settings.gameMusic = +e.target.value; CB.Storage.setSettings(S.settings); CB.Audio.updateBgmGain(); refreshVolPercents(); };
    dom.sfxVol.oninput = (e) => { S.settings.sfx = +e.target.value; CB.Storage.setSettings(S.settings); CB.Audio.updateAudioGain(); refreshVolPercents(); };
    dom.joySizeInput.oninput = (e) => { S.settings.joySize = +e.target.value; CB.Storage.setSettings(S.settings); CB.Combat.positionJoyEls(); refreshVolPercents(); if (S.state === CB.STATE.PLAYING) showControls(true); };
    dom.joyModeDynamic.onclick = () => { CB.Audio.sfx.ui(); setJoyMode("dynamic"); };
    dom.joyModeFixed.onclick = () => { CB.Audio.sfx.ui(); setJoyMode("fixed"); };

    wireResetHold();
    wireResetConfirm();

    window.addEventListener("blur", () => { CB.Combat.clearInputState(); if (S.state === CB.STATE.PLAYING) CB.Game.togglePause(); });
  }

  /* ---------------- Hold-to-reset (5s) + confirmation modal ---------------- */
  function performDataReset() {
    CB.Storage.setHighScore(0); CB.Storage.setGold(0);
    S.upgrades = { ...CB.DEFAULT_UPGRADES }; CB.Storage.setUpgrades(S.upgrades);
    CB.Storage.setHero("barbarian"); S.selectedHero = "barbarian";
    CB.Combat.heroStats();
    CB.Audio.sfx.ui();
    dom.startBestEl.textContent = "0"; dom.startGoldEl.textContent = "0";
    dom.hudBestEl.textContent = "0";
    CB.Arena.spawnFloatingText(S.W / 2, S.H / 2, "DATA RESET", "#FF6B5A", 16);
  }
  function wireResetConfirm() {
    const modal = document.getElementById("reset-confirm-modal");
    const yesBtn = document.getElementById("reset-confirm-yes");
    const noBtn = document.getElementById("reset-confirm-no");
    if (!modal) return;
    yesBtn.onclick = () => { CB.Audio.sfx.ui(); modal.classList.add("hidden"); performDataReset(); };
    noBtn.onclick = () => { CB.Audio.sfx.ui(); modal.classList.add("hidden"); };
  }
  function wireResetHold() {
    const btn = document.getElementById("reset-data-btn");
    const fill = document.getElementById("reset-fill");
    const modal = document.getElementById("reset-confirm-modal");
    if (!btn || !fill) return;
    const HOLD_MS = 5000;
    let holdRAF = null, startedAt = 0, holding = false;

    function setFill(pct) { fill.style.width = Math.max(0, Math.min(100, pct)) + "%"; }


    function tick(now) {
      if (!holding) return;
      const elapsed = now - startedAt;
      setFill((elapsed / HOLD_MS) * 100);
      if (elapsed >= HOLD_MS) {
        endHold(false);
        setFill(100);
        setTimeout(() => setFill(0), 150);
        if (modal) modal.classList.remove("hidden");
        return;
      }
      holdRAF = requestAnimationFrame(tick);
    }
    function beginHold(e) {
      if (e) {
        e.preventDefault();
        // Keep receiving this exact pointer's events even after the finger
        // leaves the button. The hold ends only when contact is released or
        // the browser explicitly cancels the pointer.
        try { btn.setPointerCapture(e.pointerId); } catch (err) {}
      }
      if (holding) return;
      holding = true;
      startedAt = performance.now();
      btn.classList.add("holding");
      holdRAF = requestAnimationFrame(tick);
    }
    function endHold(cancelFill) {
      holding = false;
      btn.classList.remove("holding");
      if (holdRAF) cancelAnimationFrame(holdRAF);
      holdRAF = null;
      if (cancelFill) setFill(0);
    }
    btn.addEventListener("pointerdown", beginHold);
    btn.addEventListener("pointerup", (e) => {
      try { btn.releasePointerCapture(e.pointerId); } catch (err) {}
      endHold(true);
    });
    // Do NOT cancel on pointerleave: pointer capture deliberately keeps the
    // hold alive while the finger slides outside the button.
    btn.addEventListener("pointercancel", (e) => {
      try { btn.releasePointerCapture(e.pointerId); } catch (err) {}
      endHold(true);
    });
    btn.addEventListener("contextmenu", (e) => e.preventDefault());
  }

  /* ---------------- HOW TO PLAY auto-scroll (manual-scroll friendly) ----------------
     Sequence: hold 2s at top -> smooth slow scroll to bottom -> hold 2s at bottom ->
     instant jump back to top -> repeat forever. The viewport is a real native
     scroll container so the player can grab and manually scroll it at any time;
     doing so pauses the automation for exactly 2s, then resumes smoothly from the
     EXACT position it was left at — it never resets or snaps back to the top. */
  function startHowtoAutoScroll() {
    const viewport = document.getElementById("howto-viewport");
    if (!viewport) return;
    const SPEED = 24;          // px/sec while auto-scrolling down
    const PAUSE_MS = 2000;     // 2s pause at top and bottom
    const RESUME_DELAY_MS = 2000; // wait exactly 2s after user lets go before auto-scroll resumes
    let phase = "pausedTop", pauseUntil = performance.now() + PAUSE_MS, last = 0;
    let userActive = false, resumeTimer = null;
    let programmatic = false; // true while the auto-scroll itself is writing scrollTop
    let pos = 0; // our own float accumulator — viewport.scrollTop is browser-rounded to
                 // whole pixels, so reading it back each frame and nudging it by a
                 // sub-pixel amount (SPEED*dt) would round-trip to the same integer
                 // forever and the animation would never visibly move.

    function setScrollTop(v) {
      programmatic = true;
      viewport.scrollTop = v;
      requestAnimationFrame(() => { programmatic = false; });
    }
    function reengageFromCurrentPosition(delay) {
      clearTimeout(resumeTimer);
      resumeTimer = setTimeout(() => {
        const maxScroll = Math.max(0, viewport.scrollHeight - viewport.clientHeight);
        // Resume exactly where the user left it — read the live scrollTop, never reset.
        pos = Math.max(0, Math.min(maxScroll, viewport.scrollTop));
        userActive = false;
        last = 0;
        if (maxScroll <= 1) {
          phase = "pausedTop";
          pauseUntil = performance.now() + PAUSE_MS;
        } else if (pos >= maxScroll - 0.5) {
          phase = "pausedBottom";
          pauseUntil = performance.now() + PAUSE_MS;
        } else if (pos <= 0.5) {
          phase = "pausedTop";
          pauseUntil = performance.now() + PAUSE_MS;
        } else {
          // Mid-scroll: continue the downward sweep immediately from here, no re-pause.
          phase = "down";
        }
      }, delay);
    }
    function onUserInteract() {
      userActive = true;
      reengageFromCurrentPosition(RESUME_DELAY_MS);
    }
    ["pointerdown", "touchstart", "wheel"].forEach((ev) => {
      viewport.addEventListener(ev, onUserInteract, { passive: true });
    });
    viewport.addEventListener("scroll", () => {
      if (programmatic) return; // ignore scroll events caused by the animation itself
      if (!userActive) onUserInteract();
      else reengageFromCurrentPosition(RESUME_DELAY_MS); // still dragging: keep pushing the timer out
    }, { passive: true });

    const screenStart = dom.screens && dom.screens.start;
    let rafId = 0;

    function kickAutoScroll() {
      if (rafId || document.hidden || !screenStart || !screenStart.classList.contains("active")) return;
      last = 0;
      rafId = requestAnimationFrame(tick);
    }

    S.resetHowtoAutoScroll = function() {
      clearTimeout(resumeTimer);
      userActive = false;
      phase = "pausedTop";
      pos = 0;
      last = 0;
      pauseUntil = performance.now() + PAUSE_MS;
      viewport.classList.remove("howto-wrap-fade");
      setScrollTop(0);
      kickAutoScroll();
    };

    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) kickAutoScroll();
    });

    function tick(now) {
      rafId = 0;
      if (document.hidden || !screenStart || !screenStart.classList.contains("active")) {
        last = 0;
        return;
      }
      if (!last) last = now;
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      if (!userActive) {
        const maxScroll = Math.max(0, viewport.scrollHeight - viewport.clientHeight);
        if (maxScroll <= 1) { rafId = requestAnimationFrame(tick); return; }
        if (phase === "pausedTop") {
          if (now >= pauseUntil) phase = "down";
        } else if (phase === "down") {
          pos = Math.min(maxScroll, pos + SPEED * dt);
          setScrollTop(pos);
          if (pos >= maxScroll - 0.5) { phase = "pausedBottom"; pauseUntil = now + PAUSE_MS; }
        } else if (phase === "pausedBottom") {
          if (now >= pauseUntil) {
            viewport.classList.add("howto-wrap-fade");
            setTimeout(() => {
              pos = 0;
              setScrollTop(0);
              requestAnimationFrame(() => viewport.classList.remove("howto-wrap-fade"));
            }, 160);
            phase = "pausedTop";
            pauseUntil = now + PAUSE_MS + 160;
          }
        }
      }
      rafId = requestAnimationFrame(tick);
    }
    requestAnimationFrame(() => kickAutoScroll());
  }

  /* ---------------- Home screen navigation ----------------
     Plain in-app "go to main menu" helper used by menu buttons. No custom
     hardware/browser back-button handling is installed anywhere: the device
     or browser back action is left to its normal, default behavior. */
  function goHomeScreen() {
    if (S.gameOverTimer) { clearTimeout(S.gameOverTimer); S.gameOverTimer = null; }
    if (S.state === CB.STATE.PLAYING || S.state === CB.STATE.PAUSED) {
      S.state = CB.STATE.START;
      showControls(false);
      CB.Combat.setBlock(false);
    }
    resetBackExitState(); // leaving active gameplay cancels any pending double-tap-to-exit
    CB.Audio.playBgm("home");
    showScreen("start");
    dom.startBestEl.textContent = CB.Storage.getHighScore();
    dom.startGoldEl.textContent = CB.Storage.getGold();
  }

  /* ---------------- Physical / hardware back-button handling ----------------
     Routes the device/browser back action (Android hardware back button,
     browser back gesture, etc.) through a single handler that mirrors the
     correct on-screen "back"/"cancel"/"resume" control for whatever is
     currently on top, instead of leaving the page uncontrolled:

       • Landing page                      -> exit game to the main website
       • Pre-battle champion-select popup   -> close popup, back to landing
       • Paused                             -> Resume (closes pause menu)
       • Barracks / Settings screens        -> same as their own back button
       • Active gameplay                    -> double-tap within 1.5s to exit
                                                to the game's home screen
       • Anything else (e.g. Game Over)     -> exit game to the main website

     Implemented with the standard pushState/popstate "guard" trick: a dummy
     history entry is (re)pushed after every handled back press so the next
     physical back press fires our popstate handler again instead of
     navigating the real browser history, EXCEPT when we are intentionally
     exiting the game, where real navigation is exactly what we want. */
  const BACK_EXIT_WINDOW_MS = 1500;
  let backExitArmed = false;
  let backExitTimer = null;

  function hideBackExitToast() {
    if (dom.backExitToastEl) dom.backExitToastEl.classList.remove("show");
  }
  function showBackExitToast() {
    if (dom.backExitToastEl) dom.backExitToastEl.classList.add("show");
  }
  function resetBackExitState() {
    backExitArmed = false;
    if (backExitTimer) { clearTimeout(backExitTimer); backExitTimer = null; }
    hideBackExitToast();
  }
  function armBackExit() {
    backExitArmed = true;
    showBackExitToast();
    if (backExitTimer) clearTimeout(backExitTimer);
    backExitTimer = setTimeout(resetBackExitState, BACK_EXIT_WINDOW_MS);
  }

  function pushBackGuard() {
    try { history.pushState({ clashArenaBackGuard: true }, "", location.href); }
    catch (e) {}
  }

  function handleBackPress() {
    // 1) Pre-battle "select champion" popup open -> close it, land on the
    //    main landing page underneath (same as its CANCEL button).
    if (dom.heroSelectModal && !dom.heroSelectModal.classList.contains("hidden")) {
      CB.Audio.sfx.ui();
      closeHeroSelect();
      pushBackGuard();
      return;
    }
    // 2) Paused -> Resume (same as the RESUME button).
    if (S.state === CB.STATE.PAUSED) {
      CB.Audio.sfx.ui();
      CB.Game.togglePause();
      pushBackGuard();
      return;
    }
    // 3) Barracks open -> same action as its on-screen back button.
    if (dom.screenShop.classList.contains("active")) {
      const btn = document.getElementById("back-from-shop");
      if (btn) btn.click();
      pushBackGuard();
      return;
    }
    // 4) Settings open -> same action as its on-screen back button.
    if (dom.screenSettings.classList.contains("active")) {
      const btn = document.getElementById("back-from-settings");
      if (btn) btn.click();
      pushBackGuard();
      return;
    }
    // 5) Active gameplay -> require a double-tap within 1.5s to exit.
    if (S.state === CB.STATE.PLAYING) {
      if (backExitArmed) {
        resetBackExitState();
        CB.Audio.sfx.ui();
        goHomeScreen();
      } else {
        armBackExit();
      }
      pushBackGuard();
      return;
    }
    // 6) Landing page, Game Over screen, or any other resting state ->
    //    exit the game entirely back to the main website. This is a real
    //    navigation, so the guard is intentionally NOT re-pushed.
    goHome();
  }

  function wireBackButton() {
    window.addEventListener("popstate", handleBackPress);
    // Establish the initial guard entry once the app has booted so the
    // very first physical back press is caught by our handler above.
    pushBackGuard();
  }

  /* ---------------- Prevent image/element selection, long-press save, and
     right-click / long-press context menus anywhere in the game ---------------- */
  function wireSelectionGuards() {
    document.addEventListener("contextmenu", (e) => e.preventDefault());
    document.addEventListener("dragstart", (e) => e.preventDefault());
    document.addEventListener("selectstart", (e) => e.preventDefault());
  }


  CB.UI = {
    goHome,
    updateHud,
    updateCooldownUI,
    showScreen,
    hideGameplayNotifications,
    showControls,
    renderShopTabs,
    renderShop,
    renderHeroList,
    updateHeroSelectionUI,
    selectHero,
    openBarracks,
    openHeroSelect,
    closeHeroSelect,
    setJoyMode,
    refreshVolPercents,
    openSettings,
    wireUI,
    performDataReset,
    wireResetConfirm,
    wireResetHold,
    startHowtoAutoScroll,
    goHomeScreen,
    hideBackExitToast,
    showBackExitToast,
    resetBackExitState,
    armBackExit,
    pushBackGuard,
    handleBackPress,
    wireBackButton,
    wireSelectionGuards,
  };
})(window.ClashBlade);
