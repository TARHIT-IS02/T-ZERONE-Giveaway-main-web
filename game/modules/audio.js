/* ============================================================
   CLASH BLADE — Procedural WebAudio SFX & BGM Crossfade Engine
   ============================================================ */
(function (CB) {
  "use strict";
  const { S } = CB;
  /* ---------------- WebAudio synth engine (SFX only) ---------------- */
  let actx = null, masterGainNode = null, sfxGainNode = null;
  function audioCtx() {
    if (!actx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        actx = new AC();
        masterGainNode = actx.createGain(); masterGainNode.connect(actx.destination);
        sfxGainNode = actx.createGain(); sfxGainNode.connect(masterGainNode);
        updateAudioGain();
      }
    }
    return actx;
  }
  function updateAudioGain() {
    if (!masterGainNode) return;
    masterGainNode.gain.value = CB.Math.clamp(S.settings.master / 100, 0, 1);
    sfxGainNode.gain.value = CB.Math.clamp(S.settings.sfx / 100, 0, 1);
  }
  function unlockAudio() {
    const ac = audioCtx();
    if (ac && ac.state === "suspended") ac.resume();
    unlockBgmAutoplay();
  }
  ["pointerdown", "touchstart", "mousedown", "keydown"].forEach((evt) =>
    window.addEventListener(evt, unlockAudio, { passive: true })
  );

  function beep({ freq = 440, dur = 0.08, type = "square", vol = 0.05, slideTo = null, node = null }) {
    const ac = audioCtx();
    if (!ac) return;
    if (ac.state === "suspended") ac.resume();
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ac.currentTime);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ac.currentTime + dur);
    gain.gain.setValueAtTime(vol, ac.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + dur);
    osc.connect(gain).connect(node || sfxGainNode || ac.destination);
    osc.start();
    osc.stop(ac.currentTime + dur + 0.02);
  }
  function noiseBurst(dur, freqCut, vol) {
    const ac = audioCtx();
    if (!ac) return;
    const n = Math.floor(ac.sampleRate * dur);
    const buffer = ac.createBuffer(1, n, ac.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < n; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const src = ac.createBufferSource(); src.buffer = buffer;
    const filter = ac.createBiquadFilter(); filter.type = "lowpass"; filter.frequency.value = freqCut;
    const gain = ac.createGain();
    gain.gain.setValueAtTime(vol, ac.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + dur);
    src.connect(filter).connect(gain).connect(sfxGainNode || ac.destination);
    src.start();
  }
  const sfx = {
    swing: () => noiseBurst(0.09, 2400, 0.05),
    heavySwing: () => { noiseBurst(0.16, 1400, 0.08); beep({ freq: 120, dur: 0.2, type: "sawtooth", vol: 0.05, slideTo: 55 }); },
    clank: () => { beep({ freq: 1500, dur: 0.06, type: "square", vol: 0.045, slideTo: 900 }); noiseBurst(0.05, 3200, 0.03); },
    hitFlesh: () => { beep({ freq: 200, dur: 0.08, type: "square", vol: 0.05, slideTo: 90 }); noiseBurst(0.06, 1500, 0.04); },
    crit: () => beep({ freq: 900, dur: 0.12, type: "square", vol: 0.05, slideTo: 1600 }),
    hurt: () => { beep({ freq: 150, dur: 0.14, type: "square", vol: 0.07, slideTo: 60 }); noiseBurst(0.09, 1100, 0.05); },
    block: () => beep({ freq: 650, dur: 0.09, type: "triangle", vol: 0.05, slideTo: 400 }),
    parry: () => { beep({ freq: 1100, dur: 0.14, type: "square", vol: 0.06, slideTo: 2100 }); noiseBurst(0.06, 4200, 0.035); },
    dash: () => noiseBurst(0.12, 1800, 0.045),
    arrow: () => beep({ freq: 900, dur: 0.07, type: "sine", vol: 0.035, slideTo: 500 }),
    fire: () => { beep({ freq: 250, dur: 0.2, type: "sawtooth", vol: 0.05, slideTo: 90 }); noiseBurst(0.14, 900, 0.04); },
    kill: () => { beep({ freq: 320, dur: 0.14, type: "triangle", vol: 0.05, slideTo: 620 }); noiseBurst(0.1, 1300, 0.045); },
    coin: () => { beep({ freq: 1050, dur: 0.07, type: "square", vol: 0.04, slideTo: 1500 }); setTimeout(() => beep({ freq: 1400, dur: 0.09, type: "square", vol: 0.035, slideTo: 1900 }), 55); },
    powerup: () => beep({ freq: 520, dur: 0.16, type: "triangle", vol: 0.05, slideTo: 1040 }),
    boss: () => { beep({ freq: 90, dur: 0.7, type: "sawtooth", vol: 0.09, slideTo: 40 }); noiseBurst(0.4, 700, 0.06); },
    slam: () => { beep({ freq: 100, dur: 0.4, type: "sawtooth", vol: 0.09, slideTo: 35 }); noiseBurst(0.25, 800, 0.08); },
    over: () => beep({ freq: 300, dur: 0.5, type: "sawtooth", vol: 0.07, slideTo: 60 }),
    waveChime: () => { beep({ freq: 660, dur: 0.14, type: "triangle", vol: 0.05, slideTo: 880 }); setTimeout(() => beep({ freq: 880, dur: 0.16, type: "triangle", vol: 0.05, slideTo: 1100 }), 90); },
    ui: () => beep({ freq: 500, dur: 0.05, type: "square", vol: 0.03, slideTo: 640 }),
  };

  /* ---------------- BGM state machine ----------------
     Home / Enemy-Wave / Boss-Wave background music, streamed from
     GitHub-hosted raw MP3s. Smooth crossfade engine: switching tracks
     fades the previous track out to silence while simultaneously fading
     the new track in from silence (both audible mid-transition, then the
     old one is paused once fully silent) — no abrupt/harsh cuts. Pausing
     the game silences audio completely and resuming continues from the
     exact timestamp it was paused at (not a restart).
     SFX above is completely separate and untouched by any of this — UI
     clicks and combat SFX always play instantly, never fade. */
  const BGM_URLS = {
    home: (window.TZAssets && window.TZAssets.getAudio("home", "../")) || "../assets/audio/clash_blade_game_home_screen.mp3",
    combat: (window.TZAssets && window.TZAssets.getAudio("combat", "../")) || "../assets/audio/clash_blade_game_enemy_fight.mp3",
    boss: (window.TZAssets && window.TZAssets.getAudio("boss", "../")) || "../assets/audio/clash_blade_game_boss_fight.mp3",
  };
  const BGM_FADE_MS = 1200; // professional crossfade duration (1.0s–1.5s range)
  const bgm = {};
  Object.keys(BGM_URLS).forEach((key) => {
    const a = new Audio();
    let triedFallback = false;
    a.src = BGM_URLS[key];
    a.loop = true;
    a.preload = "auto";
    a.volume = 0;
    try { a.crossOrigin = "anonymous"; } catch (e) {}
    a.addEventListener("error", () => {
      if (!triedFallback && window.TZAssets) {
        const fb = window.TZAssets.getAudioFallback(key);
        if (fb && a.src !== fb) {
          triedFallback = true;
          a.src = fb;
          return;
        }
      }
      /* network hiccup — fail silently, SFX keep working */
    });
    bgm[key] = a;
  });
  let currentBgmKey = null;   // which track is the "active" one (home / combat / boss)
  let pausedBgmKey = null;    // remembers the track that was playing when the game was paused
  const bgmFadeRaf = {};      // key -> active requestAnimationFrame id for its volume fade

  function bgmVolumeFor(key) {
    if (!key) return 0;
    const track = key === "home" ? S.settings.homeMusic : S.settings.gameMusic;
    return CB.Math.clamp((track / 100) * (S.settings.master / 100), 0, 1);
  }
  function tryPlay(audio) {
    try {
      const p = audio.play();
      if (p && p.catch) p.catch(() => {}); // autoplay-policy rejection: resumed on next user gesture
    } catch (e) {}
  }
  // Cancels any in-flight volume fade for a track (e.g. it's being
  // re-targeted mid-fade by another transition or a settings change).
  function cancelBgmFade(key) {
    if (bgmFadeRaf[key]) { cancelAnimationFrame(bgmFadeRaf[key]); bgmFadeRaf[key] = null; }
  }
  // Smoothly interpolates a track's volume toward `target` over `duration`
  // ms using requestAnimationFrame (locked to the display refresh rate —
  // buttery-smooth at 60/90/120Hz+), with an ease-in-out curve so the
  // fade feels natural rather than linear. Calls `onComplete` once settled.
  function fadeBgmTo(key, target, duration, onComplete) {
    const audio = bgm[key];
    if (!audio) { if (onComplete) onComplete(); return; }
    cancelBgmFade(key);
    target = CB.Math.clamp(target, 0, 1);
    const startVol = audio.volume;
    if (duration <= 0 || Math.abs(target - startVol) < 0.004) {
      audio.volume = target;
      if (onComplete) onComplete();
      return;
    }
    const startTime = performance.now();
    function step(now) {
      const t = CB.Math.clamp((now - startTime) / duration, 0, 1);
      const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; // easeInOutQuad
      audio.volume = CB.Math.clamp(startVol + (target - startVol) * eased, 0, 1);
      if (t < 1) {
        bgmFadeRaf[key] = requestAnimationFrame(step);
      } else {
        bgmFadeRaf[key] = null;
        if (onComplete) onComplete();
      }
    }
    bgmFadeRaf[key] = requestAnimationFrame(step);
  }
  // Switches the active track to `key`: the previous track (if any) fades
  // out to silence in parallel while `key` starts playing from 0:00 and
  // fades in — a true crossfade, never an abrupt cut. Calling this again
  // for the track that's already active is a no-op aside from smoothly
  // re-syncing its volume (e.g. after a settings slider move) — it keeps
  // looping uninterrupted, it does not restart.
  function playBgm(key) {
    if (!bgm[key]) return;
    if (currentBgmKey === key) {
      fadeBgmTo(key, bgmVolumeFor(key), 250);
      return;
    }
    const prevKey = currentBgmKey;
    currentBgmKey = key;
    pausedBgmKey = null;
    const next = bgm[key];
    cancelBgmFade(key);
    try { next.currentTime = 0; } catch (e) {}
    next.volume = 0;
    tryPlay(next);
    fadeBgmTo(key, bgmVolumeFor(key), BGM_FADE_MS);
    if (prevKey && prevKey !== key && bgm[prevKey]) {
      const stale = bgm[prevKey];
      fadeBgmTo(prevKey, 0, BGM_FADE_MS, () => { try { stale.pause(); } catch (e) {} });
    }
  }
  // Immediately silences the active track and remembers it, without
  // touching its timestamp (used when the player pauses the run).
  function pauseBgm() {
    if (!currentBgmKey) return;
    cancelBgmFade(currentBgmKey);
    pausedBgmKey = currentBgmKey;
    try { bgm[currentBgmKey].pause(); } catch (e) {}
  }
  // Resumes the track that was playing before pauseBgm() was called, from
  // the exact timestamp it left off at — never restarted from 0:00.
  function resumeBgm() {
    const key = pausedBgmKey || currentBgmKey;
    if (!key) return;
    currentBgmKey = key;
    pausedBgmKey = null;
    cancelBgmFade(key);
    bgm[key].volume = bgmVolumeFor(key);
    if (bgm[key].paused) tryPlay(bgm[key]);
  }
  // Stops every BGM track immediately, used when leaving the app entirely.
  function stopAllBgm() {
    Object.keys(bgm).forEach((key) => { cancelBgmFade(key); try { bgm[key].pause(); } catch (e) {} });
    currentBgmKey = null;
    pausedBgmKey = null;
  }
  // Re-applies volume to whichever track is currently active — called
  // whenever the Home Music / Game Music / Master sliders move. Uses a
  // short smoothing fade so slider drags don't produce zipper noise.
  function updateBgmGain() {
    const key = currentBgmKey || pausedBgmKey;
    if (!key) return;
    if (currentBgmKey === key) fadeBgmTo(key, bgmVolumeFor(key), 150);
    else { cancelBgmFade(key); bgm[key].volume = 0; }
  }
  // Browsers block <audio>.play() until a user gesture — retry the active
  // track (if any) the moment the player taps/clicks/presses a key, and
  // if it hadn't actually started yet, fade it in fresh instead of
  // snapping straight to full volume.
  function unlockBgmAutoplay() {
    const key = currentBgmKey;
    if (key && bgm[key] && bgm[key].paused) {
      const audio = bgm[key];
      const wasSilent = audio.volume <= 0.01;
      tryPlay(audio);
      if (wasSilent) fadeBgmTo(key, bgmVolumeFor(key), BGM_FADE_MS);
    }
  }

  CB.Audio = {
    sfx,
    updateAudioGain,
    unlockAudio,
    playBgm,
    pauseBgm,
    resumeBgm,
    stopAllBgm,
    updateBgmGain,
    unlockBgmAutoplay,
  };
})(window.ClashBlade);
