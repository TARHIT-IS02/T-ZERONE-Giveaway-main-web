/* ============================================================
   CLASH BLADE — Arena Caching, Ambience & Particle/VFX Pool
   ============================================================ */
(function (CB) {
  "use strict";
  const { S, dom } = CB;
  const { player } = S;
  /* ---------------- Canvas sizing + cached battlefield ---------------- */
  function resize() {
    const rect = dom.appRoot.getBoundingClientRect();
    S.W = rect.width; S.H = rect.height;
    const isTouchDevice = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
    // 1.5x is a deliberate mobile quality/performance balance; desktop keeps up to 2x.
    S.DPR = Math.min(window.devicePixelRatio || 1, isTouchDevice ? 1.5 : 2);
    dom.canvas.width = Math.floor(S.W * S.DPR);
    dom.canvas.height = Math.floor(S.H * S.DPR);
    dom.canvas.style.width = S.W + "px";
    dom.canvas.style.height = S.H + "px";
    dom.ctx.setTransform(S.DPR, 0, 0, S.DPR, 0, 0);
    buildField();
    // Rebuild ambience so cloud shadows match the new field size, and keep
    // on-screen controls correctly positioned if a run is already in progress.
    if (typeof buildAmbience === "function") buildAmbience();
    if (typeof player !== "undefined" && player && S.W > 56 && S.H > 56) {
      const pad = (player.r || 16) + 12;
      player.x = CB.Math.clamp(player.x, pad, S.W - pad);
      player.y = CB.Math.clamp(player.y, pad, S.H - pad);
    }
    if (typeof S.state !== "undefined" && S.state === CB.STATE.PLAYING) CB.UI.showControls(true);
  }
  window.addEventListener("resize", resize);

  // The entire static battlefield (grass, stripes, flowers, stones, fences,
  // ruins, trees) is pre-rendered once to an offscreen canvas so per-frame
  // cost is a single drawImage — the key to buttery high-refresh gameplay.
  function buildField() {
    S.fieldCanvas = document.createElement("canvas");
    S.fieldCanvas.width = Math.max(2, Math.floor(S.W * S.DPR));
    S.fieldCanvas.height = Math.max(2, Math.floor(S.H * S.DPR));
    const g = S.fieldCanvas.getContext("2d");
    g.setTransform(S.DPR, 0, 0, S.DPR, 0, 0);

    // base grass
    const base = g.createLinearGradient(0, 0, 0, S.H);
    base.addColorStop(0, "#57A82E");
    base.addColorStop(1, "#3E8A1F");
    g.fillStyle = base;
    g.fillRect(0, 0, S.W, S.H);

    // mowing stripes
    for (let y = 0; y < S.H; y += 46) {
      if ((y / 46) % 2 === 0) {
        g.fillStyle = "rgba(255,255,255,0.045)";
        g.fillRect(0, y, S.W, 23);
      }
    }
    // organic grass patches — denser, richer coverage
    for (let i = 0; i < 46; i++) {
      g.fillStyle = Math.random() < 0.5 ? "rgba(46,122,27,0.25)" : "rgba(155,232,90,0.14)";
      g.beginPath();
      g.ellipse(CB.Math.rand(0, S.W), CB.Math.rand(0, S.H), CB.Math.rand(24, 74), CB.Math.rand(14, 42), CB.Math.rand(0, CB.TAU), 0, CB.TAU);
      g.fill();
    }
    // grass blade tufts — doubled density for a fuller field
    g.strokeStyle = "rgba(30,90,18,0.5)";
    g.lineWidth = 1.4;
    for (let i = 0; i < 180; i++) {
      const x = CB.Math.rand(0, S.W), y = CB.Math.rand(0, S.H);
      g.beginPath();
      g.moveTo(x, y); g.lineTo(x - 2, y - 6);
      g.moveTo(x + 3, y); g.lineTo(x + 4, y - 7);
      g.stroke();
    }
    // fine secondary grass layer for extra ground texture
    g.strokeStyle = "rgba(90,180,50,0.35)";
    g.lineWidth = 1;
    for (let i = 0; i < 140; i++) {
      const x = CB.Math.rand(0, S.W), y = CB.Math.rand(0, S.H);
      g.beginPath();
      g.moveTo(x, y); g.lineTo(x - 1.4, y - 4.5);
      g.moveTo(x + 2, y); g.lineTo(x + 2.8, y - 5);
      g.stroke();
    }
    // dirt path across
    g.strokeStyle = "rgba(139,90,43,0.35)";
    g.lineWidth = 26;
    g.lineCap = "round";
    g.beginPath();
    g.moveTo(-20, S.H * 0.72);
    g.quadraticCurveTo(S.W * 0.5, S.H * 0.55, S.W + 20, S.H * 0.68);
    g.stroke();

    // wooden fences top & bottom (arena boundary — no stone walls, no ruins)
    const _fenceGap = fenceGapX();
    drawFenceRow(g, 6, 52, S.W - 6, _fenceGap);
    drawFenceRow(g, 6, S.H - 14, S.W - 6, _fenceGap);

    // trees around the edges — extra pass for denser foliage coverage
    for (let i = 0; i < 11; i++) {
      const edge = i % 2 === 0;
      const x = edge ? (Math.random() < 0.5 ? CB.Math.rand(10, 50) : CB.Math.rand(S.W - 50, S.W - 10)) : CB.Math.rand(20, S.W - 20);
      const y = edge ? CB.Math.rand(80, S.H - 60) : (Math.random() < 0.5 ? CB.Math.rand(64, 96) : CB.Math.rand(S.H - 70, S.H - 30));
      drawTree(g, x, y, CB.Math.rand(14, 23));
    }
    // bushes — extra pass for denser foliage coverage
    for (let i = 0; i < 12; i++) drawBush(g, CB.Math.rand(16, S.W - 16), CB.Math.rand(70, S.H - 26), CB.Math.rand(8, 14));
  }
  function drawFenceRow(g, x0, y, x1, gap) {
    // draws the rail/post run in two segments so a clean open pathway sits
    // between them — enemies spawning from this edge funnel through here
    const segs = gap ? [[x0, gap.x0], [gap.x1, x1]] : [[x0, x1]];
    for (const [sx0, sx1] of segs) {
      if (sx1 <= sx0) continue;
      g.fillStyle = "rgba(0,0,0,0.16)";
      g.fillRect(sx0, y - 6, sx1 - sx0, 18);
      g.strokeStyle = "#6E4420";
      g.lineWidth = 4;
      g.beginPath(); g.moveTo(sx0, y - 4); g.lineTo(sx1, y - 4); g.stroke();
      g.beginPath(); g.moveTo(sx0, y + 2); g.lineTo(sx1, y + 2); g.stroke();
      g.strokeStyle = "#A9713C";
      g.lineWidth = 2.4;
      g.beginPath(); g.moveTo(sx0, y - 5); g.lineTo(sx1, y - 5); g.stroke();
      g.beginPath(); g.moveTo(sx0, y + 1); g.lineTo(sx1, y + 1); g.stroke();
      let bannerCounter = 0;
      for (let x = sx0; x < sx1; x += 26) {
        g.fillStyle = "#5A3A1E"; g.fillRect(x, y - 10, 5, 17);
        const postGrad = g.createLinearGradient(x, y - 10, x + 5, y - 10);
        postGrad.addColorStop(0, "#C68A48"); postGrad.addColorStop(1, "#8B5A2B");
        g.fillStyle = postGrad; g.fillRect(x, y - 9, 4, 15);
        bannerCounter++;
        if (bannerCounter % 6 === 0) drawBanner(g, x + 2, y - 9);
      }
    }
    if (gap) {
      // framing end-posts either side of the opening, capped with a
      // pennant so the gap reads as an intentional gateway, not damage
      drawGatePost(g, gap.x0 - 5, y);
      drawGatePost(g, gap.x1 + 1, y);
    }
  }
  function drawGatePost(g, x, y) {
    g.fillStyle = "rgba(0,0,0,0.22)";
    g.fillRect(x - 1, y - 13, 8, 22);
    const grad = g.createLinearGradient(x, y - 13, x + 7, y - 13);
    grad.addColorStop(0, "#C68A48"); grad.addColorStop(1, "#7A4E22");
    g.fillStyle = grad;
    g.fillRect(x, y - 12, 7, 20);
    drawBanner(g, x + 1, y - 12);
  }
  function drawBanner(g, x, y) {
    // small triangular pennant hung from a fence post — Supercell-arena flair
    const cols = ["#E23C3C", "#3C7DE2", "#FFD34D"];
    const c = cols[Math.floor((x / 26) % cols.length)];
    g.fillStyle = "rgba(0,0,0,0.2)";
    g.beginPath(); g.moveTo(x - 1, y + 15); g.lineTo(x + 9, y + 15); g.lineTo(x + 4, y + 32); g.closePath(); g.fill();
    g.fillStyle = c;
    g.beginPath(); g.moveTo(x, y + 14); g.lineTo(x + 8, y + 14); g.lineTo(x + 4, y + 30); g.closePath(); g.fill();
    g.fillStyle = "rgba(255,255,255,0.35)";
    g.beginPath(); g.moveTo(x + 1, y + 15); g.lineTo(x + 3, y + 15); g.lineTo(x + 2.4, y + 26); g.closePath(); g.fill();
  }
  function drawTree(g, x, y, r) {
    g.fillStyle = "rgba(0,0,0,0.18)";
    g.beginPath(); g.ellipse(x + 3, y + r * 0.9, r * 1.1, r * 0.4, 0, 0, CB.TAU); g.fill();
    g.fillStyle = "#7A4E17";
    g.fillRect(x - 2.5, y - 2, 5, r * 0.8);
    g.fillStyle = "#2E7A1B";
    g.beginPath(); g.arc(x, y - r * 0.5, r, 0, CB.TAU); g.fill();
    g.beginPath(); g.arc(x - r * 0.6, y - r * 0.1, r * 0.7, 0, CB.TAU); g.fill();
    g.beginPath(); g.arc(x + r * 0.6, y - r * 0.1, r * 0.7, 0, CB.TAU); g.fill();
    g.fillStyle = "#4CAF2E";
    g.beginPath(); g.arc(x - r * 0.3, y - r * 0.75, r * 0.55, 0, CB.TAU); g.fill();
  }
  function drawBush(g, x, y, r) {
    g.fillStyle = "rgba(0,0,0,0.14)";
    g.beginPath(); g.ellipse(x + 2, y + r * 0.5, r * 1.2, r * 0.4, 0, 0, CB.TAU); g.fill();
    g.fillStyle = "#3E8A1F";
    g.beginPath(); g.arc(x, y, r, 0, CB.TAU); g.fill();
    g.fillStyle = "#57A82E";
    g.beginPath(); g.arc(x - r * 0.4, y - r * 0.35, r * 0.6, 0, CB.TAU); g.fill();
  }

  /* ---------------- Living ambience (cloud shadows) ---------------- */
  function buildAmbience() {
    S.cloudShadows = [];
    for (let i = 0; i < 3; i++) {
      S.cloudShadows.push({ x: CB.Math.rand(0, S.W), y: CB.Math.rand(0, S.H), r: CB.Math.rand(90, 170), vx: CB.Math.rand(6, 12) });
    }
  }
  function updateAmbience(dt) {
    for (let i = 0; i < S.cloudShadows.length; i++) {
      const c = S.cloudShadows[i];
      c.x += c.vx * dt;
      if (c.x - c.r > S.W) { c.x = -c.r; c.y = CB.Math.rand(0, S.H); }
    }
  }
  function drawAmbience(g) {
    g.fillStyle = "rgba(10,40,10,0.10)";
    for (let i = 0; i < S.cloudShadows.length; i++) {
      const c = S.cloudShadows[i];
      g.beginPath(); g.ellipse(c.x, c.y, c.r, c.r * 0.55, 0, 0, CB.TAU); g.fill();
    }
  }

  /* ---------------- Screen shake / hitstop ---------------- */
  function triggerShake(mag, dur) { S.shakeMag = Math.max(S.shakeMag, mag); S.shakeTime = Math.max(S.shakeTime, dur); }
  function currentShakeOffset() {
    if (S.shakeTime <= 0) return { x: 0, y: 0 };
    const m = S.shakeMag * Math.min(1, S.shakeTime / 0.35);
    return { x: CB.Math.rand(-m, m), y: CB.Math.rand(-m, m) };
  }

  /* ---------------- Floating text / particles ---------------- */
  function spawnFloatingText(x, y, text, color, size, centered) {
    S.floatingTexts.push({ x, y, text, color, size: size || 14, life: 0.85, maxLife: 0.85, vy: centered ? 0 : -52, centered: !!centered });
  }
  function spawnParticles(x, y, color, count, sMin, sMax) {
    if (S.particles.length > CB.MAX_PARTICLES) return;
    for (let i = 0; i < count; i++) {
      const a = CB.Math.rand(0, CB.TAU), sp = CB.Math.rand(sMin, sMax);
      S.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: CB.Math.rand(0.25, 0.6), maxLife: 0.6, r: CB.Math.rand(1.5, 3.5), color, decay: CB.Math.rand(0.9, 0.97) });
    }
  }
  function spawnShockwave(x, y, color, maxR) {
    S.particles.push({ x, y, vx: 0, vy: 0, life: 0.4, maxLife: 0.4, r: 6, color, ring: true, ringMaxR: maxR || 90, decay: 1 });
  }

  // Purple summoning magic circle — ground glyph + rising dark-energy sparks
  // marking exactly where a skeleton is emerging from beneath the earth.
  function spawnMagicCircle(x, y) {
    S.magicCircles.push({ x, y, life: 0.62, maxLife: 0.62 });
    spawnParticles(x, y, "#9932CC", 10, 30, 90);
    spawnParticles(x, y, "#B45AF2", 6, 60, 140);
  }
  function drawMagicCircles(g) {
    for (const c of S.magicCircles) {
      const t = c.life / c.maxLife;
      const fade = t < 0.3 ? t / 0.3 : 1;
      const spin = (c.maxLife - c.life) * 3.2;
      g.save();
      g.translate(c.x, c.y);
      g.globalAlpha = fade * 0.85;
      const grad = g.createRadialGradient(0, 0, 2, 0, 0, 30);
      grad.addColorStop(0, "rgba(153,50,204,0.55)");
      grad.addColorStop(1, "rgba(153,50,204,0)");
      g.fillStyle = grad;
      g.beginPath(); g.ellipse(0, 4, 30, 12, 0, 0, CB.TAU); g.fill();
      g.strokeStyle = "#9932CC"; g.lineWidth = 2;
      g.beginPath(); g.ellipse(0, 4, 22, 8.5, 0, 0, CB.TAU); g.stroke();
      g.strokeStyle = "#B45AF2"; g.lineWidth = 1.4;
      g.rotate(spin);
      g.beginPath(); g.ellipse(0, 0, 15, 6, 0, 0, CB.TAU); g.stroke();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * CB.TAU;
        const px = Math.cos(a) * 15, py = Math.sin(a) * 6;
        g.fillStyle = "#D9A9F2";
        g.beginPath(); g.arc(px, py * 0.7 + 4, 1.6, 0, CB.TAU); g.fill();
      }
      g.restore();
    }
  }

  /* ---------------- Blood slash impact + ground splatter FX (ported from BLADE CLASH classic) ---------------- */
  function spawnSlashEffect(x, y, angle) {
    S.slashFx.push({ x, y, angle: angle || 0, life: 0.16, maxLife: 0.16 });
  }
  function spawnBloodDecal(x, y, r) {
    if (S.bloodDecals.length > CB.MAX_BLOOD_DECALS) S.bloodDecals.shift();
    S.bloodDecals.push({ x, y, r: r || 16, life: 0.5, maxLife: 0.5, seed: Math.random() * CB.TAU });
  }

  const FENCE_GAP_RATIO = 0.22;
  function fenceGapX() {
    const gw = Math.max(60, S.W * FENCE_GAP_RATIO);
    return { x0: S.W / 2 - gw / 2, x1: S.W / 2 + gw / 2 };
  }

  function updateFloatingAndParticles(dt) {
    for (const f of S.floatingTexts) { f.life -= dt; f.y += f.vy * dt; f.vy *= Math.pow(0.1, dt); }
    CB.Math.compact(S.floatingTexts, (f) => f.life > 0);
    for (const p of S.particles) {
      if (p.ring) { p.life -= dt; p.r = 6 + (1 - p.life / p.maxLife) * p.ringMaxR; continue; }
      p.life -= dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      const dec = Math.pow(p.decay, dt * 60);
      p.vx *= dec; p.vy *= dec;
    }
    CB.Math.compact(S.particles, (p) => p.life > 0);
    for (let i = S.slashFx.length - 1; i >= 0; i--) {
      S.slashFx[i].life -= dt;
      if (S.slashFx[i].life <= 0) S.slashFx.splice(i, 1);
    }
    for (let i = S.bloodDecals.length - 1; i >= 0; i--) {
      S.bloodDecals[i].life -= dt;
      if (S.bloodDecals[i].life <= 0) S.bloodDecals.splice(i, 1);
    }
    for (let i = S.magicCircles.length - 1; i >= 0; i--) {
      S.magicCircles[i].life -= dt;
      if (S.magicCircles[i].life <= 0) S.magicCircles.splice(i, 1);
    }
  }

  CB.Arena = {
    resize,
    buildField,
    buildAmbience,
    updateAmbience,
    drawAmbience,
    triggerShake,
    currentShakeOffset,
    spawnFloatingText,
    spawnParticles,
    spawnShockwave,
    spawnMagicCircle,
    drawMagicCircles,
    spawnSlashEffect,
    spawnBloodDecal,
    updateFloatingAndParticles,
    fenceGapX,
  };
})(window.ClashBlade);
