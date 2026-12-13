/* ============================================================
   CLASH BLADE — Input, Player Combat, Projectiles & Loot
   ============================================================ */
(function (CB) {
  "use strict";
  const { S, dom } = CB;
  const { player, keys, joy, runStats } = S;
  /* ---------------- Combo ---------------- */
  function registerKillForCombo() {
    S.combo = S.comboTimer > 0 ? S.combo + 1 : 1;
    S.maxCombo = Math.max(S.maxCombo, S.combo);
    S.comboTimer = CB.COMBO_WINDOW;
  }
  function comboMultiplier() { return CB.Math.clamp(1 + Math.floor(S.combo / 4), 1, 5); }

  function heroStats() {
    const d = CB.Storage.heroDef();
    player.r = d.look && d.look.slam ? 22 : 16;
    player.maxHp = d.hp + CB.Storage.lvl("vitality") * 20;
    player.speed = d.speed + CB.Storage.lvl("boots") * 20;
    player.dmg = d.dmg + CB.Storage.lvl("blade") * 2;
    player.range = Math.min(d.range + CB.Storage.lvl("reach") * 6, 999);
    player.arc = d.arc;
    player.atkTime = Math.max(0.12, d.atkTime * (1 - CB.Storage.lvl("fury") * 0.06));
  }

  /* ---------------- Input: keyboard ---------------- */
  window.addEventListener("keydown", (e) => {
    keys[e.code] = true;
    if (e.code === "Space" || e.code === "KeyJ") { e.preventDefault(); pressAttack(); }
    if (e.code === "KeyK") pressHeavy();
    if (e.code === "ShiftLeft" || e.code === "ShiftRight" || e.code === "KeyL") pressDash();
    if (e.code === "KeyB") setBlock(true);
    if (e.code === "Escape" || e.code === "KeyP") CB.Game.togglePause();
  });
  window.addEventListener("keyup", (e) => {
    keys[e.code] = false;
    if (e.code === "KeyB") setBlock(false);
  });
  function clearInputState() {
    for (const k in keys) delete keys[k];
    if (typeof setBlock === "function") setBlock(false);
  }

  /* ---------------- Input: virtual joystick ---------------- */
  function joyRadius() { return S.settings.joySize / 2; }
  function positionJoyEls() {
    const size = S.settings.joySize;
    dom.joyBase.style.width = size + "px"; dom.joyBase.style.height = size + "px";
    const ks = size * 0.42;
    dom.joyKnob.style.width = ks + "px"; dom.joyKnob.style.height = ks + "px";
    setJoyVisual(0, 0);
  }
  function setJoyVisual(dx, dy) {
    const size = S.settings.joySize, ks = size * 0.42;
    dom.joyBase.style.left = (joy.bx - size / 2) + "px";
    dom.joyBase.style.top = (joy.by - size / 2) + "px";
    dom.joyKnob.style.left = (size / 2 - ks / 2 + dx) + "px";
    dom.joyKnob.style.top = (size / 2 - ks / 2 + dy) + "px";
  }
  function fixedAnchor() {
    return { x: 30 + S.settings.joySize / 2, y: S.H - 40 - S.settings.joySize / 2 };
  }
  function joyStart(e) {
    if (S.state !== CB.STATE.PLAYING || e.pointerType === "mouse") return;
    const rect = dom.appRoot.getBoundingClientRect();
    const px = e.clientX - rect.left, py = e.clientY - rect.top;
    joy.active = true;
    joy.id = e.pointerId;
    if (S.settings.joyMode === "fixed") {
      const a = fixedAnchor();
      joy.bx = a.x; joy.by = a.y;
    } else {
      joy.bx = px; joy.by = py;
    }
    dom.joyBase.classList.remove("hidden");
    joyMove(e);
    e.preventDefault();
  }
  function joyMove(e) {
    if (!joy.active || e.pointerId !== joy.id) return;
    const rect = dom.appRoot.getBoundingClientRect();
    let dx = (e.clientX - rect.left) - joy.bx;
    let dy = (e.clientY - rect.top) - joy.by;
    const R = joyRadius();
    const len = Math.hypot(dx, dy);
    if (len > R) { dx = dx / len * R; dy = dy / len * R; }
    joy.x = dx / R; joy.y = dy / R;
    setJoyVisual(dx, dy);
  }
  function joyEnd(e) {
    if (e.pointerId !== joy.id) return;
    joy.active = false; joy.id = null; joy.x = 0; joy.y = 0;
    setJoyVisual(0, 0);
    if (S.settings.joyMode !== "fixed") dom.joyBase.classList.add("hidden");
  }
  dom.touchZone.addEventListener("pointerdown", joyStart);
  window.addEventListener("pointermove", joyMove);
  window.addEventListener("pointerup", joyEnd);
  window.addEventListener("pointercancel", joyEnd);

  // desktop: left-click anywhere on playfield = attack toward pointer
  dom.appRoot.addEventListener("pointerdown", (e) => {
    if (S.state !== CB.STATE.PLAYING || e.pointerType !== "mouse" || e.button !== 0) return;
    if (e.target.closest(".screen, .modal-overlay, button, .action-cluster, #hud")) return;
    const rect = dom.canvas.getBoundingClientRect();
    const px = e.clientX - rect.left, py = e.clientY - rect.top;
    player.facing = Math.atan2(py - player.y, px - player.x);
    pressAttack(true);
  });

  /* ---------------- Input: action buttons ---------------- */
  function bindPress(el, down, up) {
    el.addEventListener("pointerdown", (e) => { e.preventDefault(); e.stopPropagation(); down(); });
    if (up) {
      el.addEventListener("pointerup", (e) => { e.preventDefault(); up(); });
      el.addEventListener("pointerleave", () => up());
      el.addEventListener("pointercancel", () => up());
    }
  }
  bindPress(dom.btnAttack, pressAttack);
  bindPress(dom.btnHeavy, pressHeavy);
  bindPress(dom.btnDash, pressDash);
  bindPress(dom.btnBlock, () => setBlock(true), () => setBlock(false));

  function setBlock(on) {
    if (S.state !== CB.STATE.PLAYING) on = false;
    if (on && !player.blocking) player.blockAge = 0;
    player.blocking = on;
    dom.btnBlock.classList.toggle("blocking", on);
  }

  /* ---------------- Player combat ---------------- */
  function rageMult() { return player.rageTimer > 0 ? 0.62 : 1; }

  // Hybrid melee swing: when a ranged hero (bow/hands) has an enemy at
  // point-blank range, they swing the ranged weapon itself as a short melee
  // strike instead of firing a projectile. No separate melee weapon needed.

  function pressAttack(skipAutoFace) {
    if (S.state !== CB.STATE.PLAYING) return;
    if (player.attack) { player.buffered = "light"; return; }
    startAttack("light", skipAutoFace);
  }
  function pressHeavy() {
    if (S.state !== CB.STATE.PLAYING || player.heavyCd > 0) return;
    if (player.attack) { player.buffered = "heavy"; return; }
    startAttack("heavy");
  }
  function pressDash() {
    if (S.state !== CB.STATE.PLAYING || player.dashCd > 0 || player.dashT > 0) return;
    let dx = joy.x, dy = joy.y;
    if (keys.ArrowLeft || keys.KeyA) dx -= 1;
    if (keys.ArrowRight || keys.KeyD) dx += 1;
    if (keys.ArrowUp || keys.KeyW) dy -= 1;
    if (keys.ArrowDown || keys.KeyS) dy += 1;
    const len = Math.hypot(dx, dy);
    if (len < 0.15) { dx = Math.cos(player.facing); dy = Math.sin(player.facing); }
    else { dx /= len; dy /= len; }
    player.dashDx = dx; player.dashDy = dy;
    player.dashT = 0.2;
    player.dashCd = Math.max(0.6, 1.6 - CB.Storage.lvl("dashmaster") * 0.15);
    CB.Audio.sfx.dash();
    CB.Arena.spawnParticles(player.x, player.y, "#FFFFFF", 8, 60, 180);
  }

  function summonWitchSkeletons(count) {
    const n = count || 5;
    const baseAng = player.facing;
    for (let i = 0; i < n; i++) {
      const ang = baseAng + (i - (n - 1) / 2) * 0.62 + (Math.random() - 0.5) * 0.25;
      const dist = 42 + (i % 2) * 16 + Math.random() * 10;
      const sx = CB.Math.clamp(player.x + Math.cos(ang) * dist, 24, S.W - 24);
      const sy = CB.Math.clamp(player.y + Math.sin(ang) * dist, 64, S.H - 24);
      S.allies.push({
        x: sx, y: sy, r: 12,
        hp: 40, maxHp: 40,
        dmg: Math.max(8, Math.round(player.dmg * 0.75)),
        speed: 195,
        facing: baseAng,
        atkCd: 0.15, atkAnim: 0, atkDur: 0.24, swingDir: i % 2 === 0 ? 1 : -1,
        flash: 0,
        life: 16, maxLife: 16,
        emerge: 0.50, maxEmerge: 0.50,
        bob: 0, alive: true,
      });
      CB.Arena.spawnMagicCircle(sx, sy, 22, "#B45AF2", 0.55);
      CB.Arena.spawnParticles(sx, sy, "#7A5C3E", 7, 25, 80);
      CB.Arena.spawnParticles(sx, sy, "#B45AF2", 6, 35, 100);
    }
    while (S.allies.length > 10) {
      S.allies.shift();
    }
    CB.Arena.spawnShockwave(player.x, player.y, "#B45AF2", 75);
    CB.Arena.spawnFloatingText(player.x, player.y - player.r - 18, "RISE SKELETONS!", "#D69EFF", 14);
    CB.Audio.sfx.heavySwing();
  }

  function startAttack(type, skipAutoFace) {
    const d = CB.Storage.heroDef();
    if (!skipAutoFace) autoFace();
    if (d.key === "witch" && type === "heavy") {
      player.attack = { t: 0, dur: 0.34, type: "heavy", hitDone: true, ranged: true };
      summonWitchSkeletons(5);
      fireHeroProjectile("heavy");
      player.heavyCd = 4.2;
      return;
    }
    if (d.ranged) {
      const foe = nearestFoe(player.x, player.y, CB.RANGED_SWING_TRIGGER + 60);
      const foeD = foe ? Math.hypot(foe.x - player.x, foe.y - player.y) - (foe.r || 0) : Infinity;
      if (foeD <= CB.RANGED_SWING_TRIGGER) {
        // Enemy is right on top of us — swing the bow/hands as melee instead
        // of firing a projectile into a target we're already touching.
        const dur = (type === "heavy" ? 0.5 : player.atkTime) * rageMult();
        player.swingDir *= -1;
        player.attack = { t: 0, dur, type, hitDone: false, dir: player.swingDir, chain: 0, ranged: false, hybridSwing: true };
        if (type === "heavy") { player.heavyCd = 2.4; CB.Audio.sfx.heavySwing(); } else CB.Audio.sfx.swing();
        return;
      }
      player.attack = { t: 0, dur: player.atkTime * rageMult(), type, hitDone: false, ranged: true };
      fireHeroProjectile(type);
    } else {
      const dur = (type === "heavy" ? 0.55 : player.atkTime) * rageMult();
      if (type === "light") {
        player.chain = player.chainTimer > 0 ? (player.chain + 1) % 3 : 0;
        player.chainTimer = 0.9;
        player.swingDir *= -1;
      }
      player.attack = { t: 0, dur, type, hitDone: false, dir: player.swingDir, chain: player.chain, slam: !!(d.look && d.look.slam), lavaSlam: !!(d.look && d.look.lavaSlam) };
      if (type === "heavy") { player.heavyCd = 2.4; CB.Audio.sfx.heavySwing(); }
      else CB.Audio.sfx.swing();
    }
  }

  function autoFace() {
    const t = nearestFoe(player.x, player.y, 240);
    if (t) player.facing = Math.atan2(t.y - player.y, t.x - player.x);
  }

  function nearestFoe(x, y, maxD) {
    let best = null, bestD = maxD ? maxD * maxD : Infinity;
    for (const e of S.enemies) {
      if (!e.alive) continue;
      const d = CB.Math.dist2(x, y, e.x, e.y);
      if (d < bestD) { bestD = d; best = e; }
    }
    if (S.boss && !S.boss.dead) {
      const d = CB.Math.dist2(x, y, S.boss.x, S.boss.y);
      if (d < bestD) best = S.boss;
    }
    return best;
  }

  function fireHeroProjectile(type) {
    const d = CB.Storage.heroDef();
    const ang = player.facing;
    const heavy = type === "heavy";
    if (heavy) player.heavyCd = 2.4;
    const shots = heavy && d.proj.kind === "arrow" ? 5 : 1;
    for (let i = 0; i < shots; i++) {
      const a2 = ang + (shots > 1 ? (i - (shots - 1) / 2) * 0.14 : 0);
      S.projs.push({
        x: player.x + Math.cos(a2) * 18, y: player.y + Math.sin(a2) * 18,
        vx: Math.cos(a2) * d.proj.speed, vy: Math.sin(a2) * d.proj.speed,
        r: heavy && (d.proj.kind === "fire" || d.proj.kind === "bolt") ? 9 : 5,
        dmg: player.dmg * (heavy && (d.proj.kind === "fire" || d.proj.kind === "bolt") ? 2.4 : 1),
        color: d.proj.color, kind: d.proj.kind, from: "player", life: 1.4,
      });
    }
    if (d.proj.kind === "fire") CB.Audio.sfx.fire(); else CB.Audio.sfx.arrow();
  }

  function applyMeleeHits(heavy) {
    const hybridSwing = !!(player.attack && player.attack.hybridSwing);
    const chainFinisher = !heavy && !hybridSwing && player.attack && player.attack.chain === 2;
    // Reach fix: previously added player.r on top of player.range, letting the
    // sword connect nearly a body-width beyond its physical blade length. The
    // weapon's true reach is player.range alone, measured from the player's
    // center; only the target's own radius is added so contact registers at
    // the target's edge, not before it.
    let range = hybridSwing ? CB.RANGED_SWING_RANGE * (heavy ? 1.15 : 1) : player.range * (heavy ? 1.3 : 1);
    let arcHalf = hybridSwing ? CB.RANGED_SWING_ARC / 2 : (heavy ? 1.6 : player.arc / 2);
    if (!hybridSwing && player.arc >= CB.TAU - 0.01) arcHalf = Math.PI;
    let dmg = player.dmg * (heavy ? 2.2 * (1 + CB.Storage.lvl("heavymastery") * 0.15) : 1) * (chainFinisher ? 1.45 : 1);
    const critChance = CB.Storage.lvl("crit") * 0.05;
    let hitAny = false;

    const tryHit = (t, isBoss) => {
      const d = Math.hypot(t.x - player.x, t.y - player.y);
      if (d > range + t.r) return;
      const a = Math.atan2(t.y - player.y, t.x - player.x);
      if (Math.abs(CB.Math.angDiff(a, player.facing)) > arcHalf + Math.atan2(t.r, Math.max(d, 1))) return;
      let final = dmg;
      if (Math.random() < critChance) { final *= 2; CB.Audio.sfx.crit(); CB.Arena.spawnFloatingText(t.x, t.y - t.r - 10, "CRIT!", "#FF6B5A", 12); }
      if (isBoss) final *= 1 + CB.Storage.lvl("executioner") * 0.08;
      const kb = heavy ? 260 : (chainFinisher ? 160 : 70);
      if (isBoss) CB.Enemies.damageBoss(final);
      else CB.Enemies.damageEnemy(t, final, kb, a);
      if (CB.Storage.lvl("lifesteal") > 0) { player.hp = CB.Math.clamp(player.hp + CB.Storage.lvl("lifesteal"), 0, player.maxHp); CB.UI.updateHud(); }
      hitAny = true;
    };
    for (const e of S.enemies) if (e.alive) tryHit(e, false);
    if (S.boss && !S.boss.dead) tryHit(S.boss, true);

    if (heavy && CB.Storage.lvl("shockwave") > 0) {
      CB.Arena.spawnShockwave(player.x, player.y, "#FFD34D", 110);
      for (const e of S.enemies) {
        if (e.alive && CB.Math.circleHit(player.x, player.y, 110, e.x, e.y, e.r)) {
          CB.Enemies.damageEnemy(e, dmg * 0.4 * CB.Storage.lvl("shockwave") * 0.5 + 4, 180, Math.atan2(e.y - player.y, e.x - player.x));
        }
      }
      CB.Audio.sfx.slam();
      CB.Arena.triggerShake(6, 0.2);
    }
    if (hitAny) {
      CB.Audio.sfx.clank();
      S.hitstop = Math.max(S.hitstop, heavy ? 0.05 : 0.025);
      CB.Arena.triggerShake(heavy ? 6 : 3, 0.15);
    }
  }

  /* ---------------- Damage resolution ---------------- */
  function damagePlayer(dmg) {
    if (S.state !== CB.STATE.PLAYING) return;
    if (player.invuln > 0 || player.dashT > 0) return;
    if (player.shieldTimer > 0) {
      CB.Audio.sfx.block();
      CB.Arena.spawnParticles(player.x, player.y, "#5AC8FA", 8, 60, 160);
      CB.Arena.spawnFloatingText(player.x, player.y - 26, "SHIELDED", "#5AC8FA", 12);
      return;
    }
    let final = dmg * (1 - CB.Storage.lvl("plating") * 0.06);
    final = Math.max(1, Math.round(final));
    player.hp -= final;
    player.invuln = 0.5;
    CB.Audio.sfx.hurt();
    CB.Arena.triggerShake(7, 0.25);
    S.hitstop = Math.max(S.hitstop, 0.04);
    CB.Arena.spawnParticles(player.x, player.y, "#FF6B5A", 12, 60, 200);
    CB.Arena.spawnSlashEffect(player.x, player.y, player.facing + Math.PI);
    CB.Arena.spawnFloatingText(player.x, player.y - 26, "-" + final, "#FF6B5A", 14);
    player.mouthOpen = 0.35;
    CB.UI.updateHud();
    if (player.hp <= 0) { player.hp = 0; CB.Game.gameOver(); }
  }


  /* ---------------- Instant on-kill reward (ported/expanded from classic BLADE CLASH kill bonus) ----------------
     Every kill grants the player a small guaranteed stat tick, on top of the
     existing random loot drop from dropLoot(). Scales gently with combo. */
  const KILL_REWARD_HEAL = 2;
  const KILL_REWARD_SHIELD = 0.35;
  function grantKillReward() {
    const mult = comboMultiplier();
    player.mouthOpen = 0.3;
    if (player.hp < player.maxHp) {
      player.hp = CB.Math.clamp(player.hp + KILL_REWARD_HEAL, 0, player.maxHp);
    }
    player.shieldTimer = Math.max(player.shieldTimer, 0) + KILL_REWARD_SHIELD * mult;
  }

  /* ---------------- Loot & pickups ---------------- */
  function dropLoot(x, y, goldVal) {
    const coins = CB.Math.clamp(Math.round(goldVal / 4), 1, 5);
    let left = goldVal;
    for (let i = 0; i < coins; i++) {
      const v = i === coins - 1 ? Math.max(1, left) : Math.max(1, Math.round(goldVal / coins));
      left -= v;
      S.pickups.push({ kind: "gold", val: v, x: x + CB.Math.rand(-16, 16), y: y + CB.Math.rand(-16, 16), t: CB.Math.rand(0, CB.TAU), life: 11 });
    }
    const roll = Math.random();
    if (roll < 0.16) S.pickups.push({ kind: "heart", x, y: y - 6, t: 0, life: 11 });
    else if (roll < 0.20) S.pickups.push({ kind: "rage", x, y: y - 6, t: 0, life: 11 });
    else if (roll < 0.24) S.pickups.push({ kind: "shield", x, y: y - 6, t: 0, life: 11 });
  }

  function collectPickup(p) {
    if (p.kind === "gold") {
      const v = Math.max(1, Math.round(p.val * (1 + CB.Storage.lvl("goldbag") * 0.1)));
      CB.Storage.setGold(CB.Storage.getGold() + v);
      runStats.goldEarned += v;
      CB.Audio.sfx.coin();
      CB.Arena.spawnFloatingText(p.x, p.y - 10, "+" + v, "#FFD34D", 11);
    } else if (p.kind === "heart") {
      const heal = 25;
      player.hp = CB.Math.clamp(player.hp + heal, 0, player.maxHp);
      CB.Audio.sfx.powerup();
      CB.Arena.spawnFloatingText(player.x, player.y - 26, "+" + heal + " HP", "#7ED321", 13);
      CB.Arena.spawnParticles(player.x, player.y, "#7ED321", 10, 50, 150);
    } else if (p.kind === "rage") {
      player.rageTimer = 6;
      CB.Audio.sfx.powerup();
      CB.Arena.spawnFloatingText(player.x, player.y - 26, "RAGE!", "#FF9F0A", 13);
      CB.Arena.spawnParticles(player.x, player.y, "#FF9F0A", 12, 60, 180);
    } else if (p.kind === "shield") {
      player.shieldTimer = 6;
      CB.Audio.sfx.powerup();
      CB.Arena.spawnFloatingText(player.x, player.y - 26, "SHIELD!", "#5AC8FA", 13);
      CB.Arena.spawnParticles(player.x, player.y, "#5AC8FA", 12, 60, 180);
    }
    CB.UI.updateHud();
  }

  function updatePickups(dt) {
    const magnet = 88 + CB.Storage.lvl("magnet") * 42;
    for (const p of S.pickups) {
      p.t += dt; p.life -= dt;
      const dx = player.x - p.x, dy = player.y - p.y, d = Math.hypot(dx, dy) || 1;
      if (d < magnet) {
        const pull = CB.Math.clamp((magnet - d) / magnet, 0, 1) * 300;
        p.x += (dx / d) * pull * dt; p.y += (dy / d) * pull * dt;
      }
      if (d < player.r + 13) { collectPickup(p); p.life = 0; }
    }
    CB.Math.compact(S.pickups, (p) => p.life > 0);
  }

  /* ---------------- Projectiles ---------------- */
  function resolveProjectileHit(p) {
    if (player.dashT > 0 || player.invuln > 0) { CB.Arena.spawnFloatingText(player.x, player.y - 24, "DODGED", "#7ED321", 12); return; }
    if (Math.random() < CB.Storage.lvl("acrobat") * 0.04) { CB.Arena.spawnFloatingText(player.x, player.y - 24, "MISS", "#7ED321", 12); return; }
    if (player.shieldTimer > 0) {
      CB.Audio.sfx.block();
      CB.Arena.spawnParticles(player.x, player.y, "#5AC8FA", 8, 60, 160);
      CB.Arena.spawnFloatingText(player.x, player.y - 26, "SHIELDED", "#5AC8FA", 12);
      return;
    }
    if (player.blocking) {
      const parryWindow = 0.28 + CB.Storage.lvl("blockmaster") * 0.04;
      if (player.blockAge <= parryWindow) {
        CB.Audio.sfx.parry();
        CB.Arena.spawnParticles(player.x, player.y, "#FFD34D", 10, 60, 200);
        CB.Arena.spawnFloatingText(player.x, player.y - 26, "PARRY!", "#FFD34D", 14);
        return;
      }
      CB.Audio.sfx.block();
      CB.Arena.spawnParticles(player.x, player.y, "#5AC8FA", 6, 40, 140);
      damagePlayer(p.dmg * Math.max(0.15, 0.4 - CB.Storage.lvl("blockmaster") * 0.03));
      return;
    }
    CB.Arena.spawnParticles(p.x, p.y, p.color, 8, 40, 150);
    damagePlayer(p.dmg);
  }

  function updateProjectiles(dt) {
    for (const p of S.projs) {
      p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt;
      if (p.trail === undefined) p.trail = 0;
      p.trail += dt;
      if (p.from === "player") {
        for (const e of S.enemies) {
          if (e.alive && CB.Math.circleHit(p.x, p.y, p.r, e.x, e.y, e.r)) {
            CB.Enemies.damageEnemy(e, p.dmg, 120, Math.atan2(p.vy, p.vx));
            if (p.kind === "fire") { CB.Arena.spawnParticles(p.x, p.y, "#FF9F0A", 10, 50, 170); CB.Arena.triggerShake(3, 0.1); }
            p.life = 0; break;
          }
        }
        if (S.boss && !S.boss.dead && p.life > 0 && CB.Math.circleHit(p.x, p.y, p.r, S.boss.x, S.boss.y, S.boss.r)) {
          CB.Enemies.damageBoss(p.dmg * (1 + CB.Storage.lvl("executioner") * 0.08));
          if (p.kind === "fire") CB.Arena.spawnParticles(p.x, p.y, "#FF9F0A", 10, 50, 170);
          p.life = 0;
        }
      } else {
        if (CB.Math.circleHit(p.x, p.y, p.r, player.x, player.y, player.r)) {
          resolveProjectileHit(p); p.life = 0;
        }
      }
      if (p.x < -40 || p.x > S.W + 40 || p.y < -40 || p.y > S.H + 40) p.life = 0;
    }
    CB.Math.compact(S.projs, (p) => p.life > 0);
  }

  /* ---------------- Player update ---------------- */
  function updatePlayer(dt) {
    if (player.invuln > 0) player.invuln -= dt;
    if (player.heavyCd > 0) player.heavyCd -= dt;
    if (player.dashCd > 0) player.dashCd -= dt;
    if (player.rageTimer > 0) player.rageTimer -= dt;
    if (player.shieldTimer > 0) player.shieldTimer -= dt;
    if (player.mouthOpen > 0) player.mouthOpen -= dt;
    if (player.chainTimer > 0) player.chainTimer -= dt; else player.chain = 0;
    if (player.blocking) player.blockAge += dt;

    if (CB.Storage.lvl("regen") > 0) {
      player.regenTick -= dt;
      if (player.regenTick <= 0) {
        player.regenTick = 1;
        if (player.hp < player.maxHp) { player.hp = CB.Math.clamp(player.hp + CB.Storage.lvl("regen"), 0, player.maxHp); CB.UI.updateHud(); }
      }
    }

    let mx = joy.x, my = joy.y;
    if (keys.ArrowLeft || keys.KeyA) mx -= 1;
    if (keys.ArrowRight || keys.KeyD) mx += 1;
    if (keys.ArrowUp || keys.KeyW) my -= 1;
    if (keys.ArrowDown || keys.KeyS) my += 1;
    let ml = Math.hypot(mx, my);
    player.moving = ml > 0.12 && player.dashT <= 0;

    if (player.dashT > 0) {
      player.dashT -= dt;
      const ds = 520;
      player.x += player.dashDx * ds * dt;
      player.y += player.dashDy * ds * dt;
      if (CB.Math.chance60(0.85, dt)) CB.Arena.spawnParticles(player.x, player.y, "#EAF6E4", 1, 10, 40);
    } else if (ml > 0.12) {
      if (ml > 1) { mx /= ml; my /= ml; }
      const spd = player.speed * (player.blocking ? 0.5 : 1) * (player.attack ? 0.45 : 1);
      player.x += mx * spd * dt;
      player.y += my * spd * dt;
      if (!player.attack) player.facing = Math.atan2(my, mx);
    }
    player.x = CB.Math.clamp(player.x, player.r + 6, S.W - player.r - 6);
    player.y = CB.Math.clamp(player.y, 70 + player.r, S.H - player.r - 6);

    if (player.slamT > 0) player.slamT = Math.max(0, player.slamT - dt);
    if (player.attack) {
      const a = player.attack;
      a.t += dt;
      const p = CB.Math.clamp(a.t / a.dur, 0, 1);
      if (a.slam) {
        player.jumpHeight = p < 0.58 ? Math.sin((p / 0.58) * Math.PI) * (a.type === "heavy" ? 26 : 18) : 0;
        if (p < 0.55) {
          player.x = CB.Math.clamp(player.x + Math.cos(player.facing) * 70 * dt, player.r + 6, S.W - player.r - 6);
          player.y = CB.Math.clamp(player.y + Math.sin(player.facing) * 70 * dt, 70 + player.r, S.H - player.r - 6);
        }
      } else {
        player.jumpHeight = 0;
      }
      const hitAt = a.slam ? 0.55 : 0.35;
      if (!a.ranged && !a.hitDone && a.t >= a.dur * hitAt) {
        a.hitDone = true;
        applyMeleeHits(a.type === "heavy");
        if (a.slam) {
          player.slamT = 0.3;
          const slamR = player.range * (a.type === "heavy" ? 1.25 : 0.95);
          CB.Audio.sfx.slam();
          CB.Arena.triggerShake(a.type === "heavy" ? 8 : 5, 0.25);
          if (a.lavaSlam) {
            CB.Arena.spawnShockwave(player.x, player.y, "#FF6B28", slamR);
            CB.Arena.spawnShockwave(player.x, player.y, "#FFD34D", slamR * 0.6);
            CB.Arena.spawnParticles(player.x, player.y, "#FF6B28", 16, 60, 200);
            CB.Arena.spawnParticles(player.x, player.y, "#FFD34D", 10, 40, 150);
          } else {
            CB.Arena.spawnShockwave(player.x, player.y, "#C9A26B", slamR);
            CB.Arena.spawnParticles(player.x, player.y, "#C9A26B", 14, 50, 180);
          }
        }
      }
      if (a.t >= a.dur) {
        player.attack = null;
        player.jumpHeight = 0;
        if (player.buffered) { const b = player.buffered; player.buffered = null; startAttack(b); }
      }
    } else {
      player.jumpHeight = 0;
    }
  }

  function updateAllies(dt) {
    if (!S.allies || !S.allies.length) return;
    for (const a of S.allies) {
      if (!a.alive) continue;
      a.life -= dt;
      if (a.life <= 0) {
        a.alive = false;
        CB.Arena.spawnParticles(a.x, a.y, "#B45AF2", 5, 25, 70);
        continue;
      }
      if (a.flash > 0) a.flash -= dt;
      if (a.atkCd > 0) a.atkCd -= dt;
      if (a.atkAnim > 0) a.atkAnim -= dt;

      if (a.emerge > 0) {
        a.emerge = Math.max(0, a.emerge - dt);
        a.bob = 0;
        continue;
      }

      const foe = nearestFoe(a.x, a.y, 999);
      if (foe) {
        const dx = foe.x - a.x, dy = foe.y - a.y;
        const dist = Math.hypot(dx, dy);
        a.facing = Math.atan2(dy, dx);
        const reach = a.r + (foe.r || 14) + 14;
        if (dist > reach * 0.85) {
          const mv = a.speed * dt;
          a.x = CB.Math.clamp(a.x + (dx / Math.max(dist, 1)) * mv, 20, S.W - 20);
          a.y = CB.Math.clamp(a.y + (dy / Math.max(dist, 1)) * mv, 58, S.H - 20);
          a.bob = 2;
        } else {
          a.bob = 0;
        }
        if (dist <= reach + 6 && a.atkCd <= 0) {
          a.atkCd = 0.65;
          a.atkAnim = a.atkDur;
          a.swingDir *= -1;
          if (foe === S.boss) CB.Enemies.damageBoss(a.dmg);
          else CB.Enemies.damageEnemy(foe, a.dmg, 55, a.facing);
          CB.Arena.spawnParticles(foe.x, foe.y, "#D69EFF", 4, 30, 90);
        }
      } else {
        // Follow near Witch if no enemies are currently spawned
        const dx = player.x - a.x, dy = player.y - a.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 64) {
          a.facing = Math.atan2(dy, dx);
          const mv = a.speed * 0.85 * dt;
          a.x = CB.Math.clamp(a.x + (dx / dist) * mv, 20, S.W - 20);
          a.y = CB.Math.clamp(a.y + (dy / dist) * mv, 58, S.H - 20);
          a.bob = 2;
        } else {
          a.bob = 0;
        }
      }
    }
    CB.Math.compact(S.allies, (a) => a.alive);
  }

  CB.Combat = {
    updateAllies,
    registerKillForCombo,
    comboMultiplier,
    heroStats,
    clearInputState,
    positionJoyEls,
    setJoyVisual,
    fixedAnchor,
    setBlock,
    pressAttack,
    pressHeavy,
    pressDash,
    startAttack,
    autoFace,
    nearestFoe,
    fireHeroProjectile,
    applyMeleeHits,
    damagePlayer,
    grantKillReward,
    dropLoot,
    collectPickup,
    updatePickups,
    resolveProjectileHit,
    updateProjectiles,
    updatePlayer,
  };
})(window.ClashBlade);
