/* ============================================================
   CLASH BLADE — Enemies, Bosses & Wave Director
   ============================================================ */
(function (CB) {
  "use strict";
  const { S, dom } = CB;
  const { player, runStats } = S;
  /* ---------------- Enemies ---------------- */
  const ENEMY_DEFS = {
    barb: { hp: 26, sp: 100, dmg: 8, range: 48, windup: 0.55, score: 100, gold: 6, r: 15, look: { sprite: "barbarian", skin: "#F2B279", hair: "#FFD34D", cloth: "#8E3B3B", weapon: "sword" } },
    goblin: { hp: 15, sp: 172, dmg: 6, range: 42, windup: 0.38, score: 80, gold: 5, r: 12, look: { sprite: "goblin", skin: "#7ED321", hair: "#4A8F12", cloth: "#5A3B2B", weapon: "dagger" } },
    skeleton: { hp: 10, sp: 148, dmg: 5, range: 44, windup: 0.42, score: 50, gold: 3, r: 12, look: { sprite: "skeleton", skin: "#E8E8E8", hair: "#E8E8E8", cloth: "#C9C9C9", weapon: "dagger", skeletal: true } },
    giant: { hp: 95, sp: 55, dmg: 18, range: 58, windup: 0.95, score: 280, gold: 18, r: 24, look: { sprite: "giant", skin: "#E8A972", hair: "#B4501E", cloth: "#8A6B4A", weapon: "fist", scale: 1.75, twoHanded: true } },
    archer: { hp: 18, sp: 115, dmg: 7, range: 999, windup: 0.55, score: 140, gold: 9, r: 13, ranged: true, keepMin: 170, keepMax: 260, proj: { kind: "arrow", speed: 250, color: "#FF7FB8" }, look: { sprite: "archer", skin: "#F2C79A", hair: "#7A1E4E", cloth: "#FF5FA8", cloth2: "#FFB6D9", weapon: "bow", female: true, ponytail: true } },
    wizardE: { hp: 22, sp: 105, dmg: 11, range: 999, windup: 0.85, score: 190, gold: 12, r: 14, ranged: true, keepMin: 160, keepMax: 240, proj: { kind: "fire", speed: 205, color: "#FFD34D", flame: true }, look: { sprite: "wizard", skin: "#F2B279", hair: "#1B2A4A", cloth: "#1F4EA3", cloth2: "#3C7DE2", weapon: "hands", hood: true, orb: "#FFAE00" } },
    hog: { hp: 34, sp: 155, dmg: 12, range: 50, windup: 0.5, score: 170, gold: 10, r: 16, charger: true, look: { sprite: "hogrider", skin: "#8A5A34", hair: "#1B1B1B", cloth: "#6E4A2E", weapon: "hammer", mount: true } },
    witch: { hp: 26, sp: 95, dmg: 6, range: 999, windup: 0.7, score: 230, gold: 15, r: 14, ranged: true, keepMin: 190, keepMax: 280, summoner: true, proj: { kind: "bolt", speed: 230, color: "#B45AF2" }, look: { sprite: "witch", skin: "#C9A0E8", hair: "#3B1B5A", cloth: "#4A2B6E", weapon: "staff", hood: true, orb: "#B45AF2" } },
  };

  // fence pathway gap (top & bottom) — kept in sync with drawFenceRow's
  // gap so top/bottom spawns funnel visually through the opening
  const FENCE_GAP_RATIO = 0.22;


  function makeEnemy(type, waveN, sx, sy, opts) {
    const def = ENEMY_DEFS[type];
    const diff = waveN <= 5 ? (1 + (waveN - 1) * 0.06) : (1.24 + (waveN - 5) * 0.13);
    const dmgDiff = waveN <= 5 ? (1 + (waveN - 1) * 0.03) : (1.12 + (waveN - 5) * 0.07);
    let x = sx, y = sy;
    let fromEdge = false;
    if (x === undefined) {
      fromEdge = true;
      const side = Math.floor(CB.Math.rand(0, 4));
      const gap = CB.Arena.fenceGapX();
      if (side === 0) { x = CB.Math.rand(gap.x0, gap.x1); y = 40; }
      else if (side === 1) { x = CB.Math.rand(gap.x0, gap.x1); y = S.H + 26; }
      else if (side === 2) { x = -26; y = CB.Math.rand(80, S.H - 40); }
      else { x = S.W + 26; y = CB.Math.rand(80, S.H - 40); }
    }
    const emerge = !!(opts && opts.emerge);
    return {
      type, def, alive: true,
      x, y, r: def.r,
      hp: Math.ceil(def.hp * diff), maxHp: Math.ceil(def.hp * diff),
      speed: def.sp * (0.92 + Math.random() * 0.16),
      dmg: Math.ceil(def.dmg * dmgDiff),
      facing: Math.atan2(S.H / 2 - y, S.W / 2 - x),
      state: "seek", st: 0,
      strafeDir: Math.random() < 0.5 ? 1 : -1, strafeT: CB.Math.rand(1, 2.5),
      nextShootT: CB.Math.rand(1.2, 1.8), strafeDur: CB.Math.rand(0.4, 0.8),
      kbx: 0, kby: 0, hitFlash: 0, stun: 0, mouthOpen: 0,
      summonT: CB.Math.rand(3, 5),
      chargeDx: 0, chargeDy: 0,
      score: def.score, gold: def.gold,
      // once true, enemy is strictly clamped to the visible screen and can
      // never attack or fire from off-screen; false only while approaching
      // from an off-screen spawn point
      entered: !fromEdge,
      // ground-rise summon VFX state (used by the Witch's skeleton summon)
      emerging: emerge, emergeT: emerge ? 0.42 : 0, emergeDur: 0.42,
    };
  }

  function updateEnemy(e, dt) {
    if (e.emerging) {
      e.emergeT -= dt;
      if (CB.Math.chance60(0.55, dt)) {
        CB.Arena.spawnParticles(e.x + CB.Math.rand(-e.r * 0.5, e.r * 0.5), e.y + e.r * 0.4, "#8B5A2B", 1, 20, 70);
      }
      if (e.emergeT <= 0) { e.emerging = false; e.emergeT = 0; }
      return;
    }
    e.st += dt;
    if (e.hitFlash > 0) e.hitFlash -= dt;
    if (e.mouthOpen > 0) e.mouthOpen -= dt;
    if (e.slamT > 0) e.slamT -= dt;
    // knockback decay
    e.x += e.kbx * dt; e.y += e.kby * dt;
    e.kbx *= Math.pow(0.001, dt); e.kby *= Math.pow(0.001, dt);
    if (e.stun > 0) { e.stun -= dt; return; }

    const dx = player.x - e.x, dy = player.y - e.y;
    const d = Math.hypot(dx, dy) || 1;
    const toP = Math.atan2(dy, dx);

    const face = (target, rate) => {
      e.facing += CB.Math.angDiff(target, e.facing) * CB.Math.clamp(dt * (rate || 8), 0, 1);
    };

    if (e.def.charger) {
      if (e.state === "seek") {
        face(toP);
        if (d > 220) { e.x += (dx / d) * e.speed * dt; e.y += (dy / d) * e.speed * dt; }
        else { e.state = "windup"; e.st = 0; e.chargeDx = dx / d; e.chargeDy = dy / d; }
      } else if (e.state === "windup") {
        face(toP, 3);
        e.chargeDx = Math.cos(e.facing); e.chargeDy = Math.sin(e.facing);
        if (e.st >= e.def.windup) { e.state = "charge"; e.st = 0; CB.Audio.sfx.dash(); }
      } else if (e.state === "charge") {
        e.x += e.chargeDx * 430 * dt; e.y += e.chargeDy * 430 * dt;
        if (CB.Math.chance60(0.5, dt)) CB.Arena.spawnParticles(e.x, e.y + 8, "#C9A26B", 1, 20, 60);
        if (CB.Math.circleHit(e.x, e.y, e.r, player.x, player.y, player.r) && e.st > 0.05) {
          resolveMeleeStrike(e, e.dmg);
          e.state = "recover"; e.st = 0;
        }
        if (e.st > 0.6 || e.x < 14 || e.x > S.W - 14 || e.y < 60 || e.y > S.H - 14) { e.state = "recover"; e.st = 0; }
      } else if (e.state === "recover") {
        if (e.st > 0.9) { e.state = "seek"; e.st = 0; }
      }
      clampEnemy(e);
      return;
    }

    if (e.def.ranged) {
      face(toP, 6);
      // Hybrid melee swing: at true point-blank range, firing a projectile
      // makes no sense — swing the bow/staff itself as a short melee hit.
      const meleeSwingDist = e.r + player.r + 14;
      if ((e.state === "seek" || e.state === "windup") && d < meleeSwingDist) {
        e.state = "swingWindup"; e.st = 0;
      }
      if (e.state === "seek") {
        if (d > e.def.keepMax) { e.x += (dx / d) * e.speed * dt; e.y += (dy / d) * e.speed * dt; }
        else if (d < e.def.keepMin) { e.x -= (dx / d) * e.speed * dt; e.y -= (dy / d) * e.speed * dt; }
        else {
          e.strafeT -= dt;
          if (e.strafeT <= 0) { e.strafeDir *= -1; e.strafeT = CB.Math.rand(1, 2.4); }
          e.x += Math.cos(toP + Math.PI / 2) * e.strafeDir * e.speed * 0.55 * dt;
          e.y += Math.sin(toP + Math.PI / 2) * e.strafeDir * e.speed * 0.55 * dt;
        }
        if (e.st > e.nextShootT && d < e.def.keepMax + 60) { e.state = "windup"; e.st = 0; e.nextShootT = CB.Math.rand(1.2, 1.8); }
        if (e.def.summoner) {
          e.summonT -= dt;
          if (e.summonT <= 0) {
            e.summonT = CB.Math.rand(5.5, 7.5);
            let skels = 0;
            for (let si = 0; si < S.enemies.length; si++) { if (S.enemies[si].type === "skeleton" && S.enemies[si].alive) skels++; }
            if (skels < 5) {
              for (let i = 0; i < 2; i++) {
                const sx = e.x + CB.Math.rand(-26, 26), sy = e.y + CB.Math.rand(-26, 26);
                const sk = makeEnemy("skeleton", S.wave, sx, sy, { emerge: true });
                S.enemies.push(sk);
                CB.Arena.spawnMagicCircle(sx, sy);
              }
              CB.Arena.spawnFloatingText(e.x, e.y - e.r - 12, "SUMMON!", "#B45AF2", 11);
            }
          }
        }
      } else if (e.state === "windup") {
        if (e.st >= e.def.windup) {
          e.state = "seek"; e.st = 0;
          const a = Math.atan2(player.y - e.y, player.x - e.x);
          S.projs.push({
            x: e.x + Math.cos(a) * 14, y: e.y + Math.sin(a) * 14,
            vx: Math.cos(a) * e.def.proj.speed, vy: Math.sin(a) * e.def.proj.speed,
            r: e.def.proj.kind === "fire" ? 7 : 4.5, dmg: e.dmg,
            color: e.def.proj.color, kind: e.def.proj.kind, from: "enemy", life: 2.6,
          });
          if (e.def.proj.kind === "fire") CB.Audio.sfx.fire(); else CB.Audio.sfx.arrow();
        }
      } else if (e.state === "swingWindup") {
        face(toP, 4);
        if (e.st >= e.def.windup * 0.6) {
          e.state = "seek"; e.st = 0;
          CB.Audio.sfx.swing();
          if (d < meleeSwingDist + 10 && Math.abs(CB.Math.angDiff(toP, e.facing)) < 1.25) {
            resolveMeleeStrike(e, e.dmg);
          }
        }
      }
      clampEnemy(e);
      return;
    }

    // melee AI
    if (e.state === "seek") {
      face(toP);
      if (d > e.def.range * 0.8) {
        e.x += (dx / d) * e.speed * dt;
        e.y += (dy / d) * e.speed * dt;
        // goblins juke sideways while closing in
        if (e.type === "goblin") {
          e.x += Math.cos(toP + Math.PI / 2) * Math.sin(e.st * 5) * 60 * dt;
          e.y += Math.sin(toP + Math.PI / 2) * Math.sin(e.st * 5) * 60 * dt;
        }
      } else { e.state = "windup"; e.st = 0; }
    } else if (e.state === "windup") {
      face(toP, 4);
      if (e.st >= e.def.windup) {
        e.state = "recover"; e.st = 0;
        CB.Audio.sfx.swing();
        if (d < e.def.range + player.r + 6 && Math.abs(CB.Math.angDiff(toP, e.facing)) < 1.25) {
          resolveMeleeStrike(e, e.dmg);
        }
        if (e.type === "giant") { CB.Arena.triggerShake(5, 0.2); CB.Arena.spawnShockwave(e.x, e.y, "#C9A26B", 70); CB.Audio.sfx.slam(); e.slamT = 0.3; }
      }
    } else if (e.state === "recover") {
      if (e.st > (e.type === "giant" ? 1.1 : 0.55)) {
        // occasionally back off / strafe to feel alive
        e.state = Math.random() < 0.3 ? "strafe" : "seek";
        e.st = 0;
        if (e.state === "strafe") e.strafeDur = CB.Math.rand(0.4, 0.8);
      }
    } else if (e.state === "strafe") {
      face(toP, 5);
      e.x += Math.cos(toP + Math.PI / 2) * e.strafeDir * e.speed * 0.7 * dt;
      e.y += Math.sin(toP + Math.PI / 2) * e.strafeDir * e.speed * 0.7 * dt;
      if (e.st > e.strafeDur) { e.state = "seek"; e.st = 0; e.strafeDir *= -1; }
    }
    clampEnemy(e);
  }
  function clampEnemy(e) {
    // Fence line sits at y≈52 (top) and y≈H-14 (bottom); once an enemy has
    // fully entered the playfield it is locked strictly inside those bounds
    // so it can never wander, linger, or attack from off-screen again.
    if (!e.entered) {
      const insideX = e.x > e.r && e.x < S.W - e.r;
      const insideY = e.y > 58 + e.r && e.y < S.H - 16 - e.r;
      if (insideX && insideY) e.entered = true;
      e.x = CB.Math.clamp(e.x, -40, S.W + 40);
      e.y = CB.Math.clamp(e.y, -40, S.H + 40);
      return;
    }
    e.x = CB.Math.clamp(e.x, e.r, S.W - e.r);
    e.y = CB.Math.clamp(e.y, 58 + e.r, S.H - 16 - e.r);
  }

  // resolves an enemy's melee strike against the player (dash i-frames,
  // parry timing, block reduction, acrobat dodge, then raw damage)
  function resolveMeleeStrike(e, dmg) {
    if (player.dashT > 0) { CB.Arena.spawnFloatingText(player.x, player.y - 24, "DODGED", "#7ED321", 12); return; }
    if (Math.random() < CB.Storage.lvl("acrobat") * 0.04) { CB.Arena.spawnFloatingText(player.x, player.y - 24, "MISS", "#7ED321", 12); return; }
    if (player.blocking) {
      const parryWindow = 0.28 + CB.Storage.lvl("blockmaster") * 0.04;
      if (player.blockAge <= parryWindow) {
        e.stun = 1.3;
        CB.Audio.sfx.parry();
        CB.Arena.triggerShake(4, 0.15);
        S.hitstop = Math.max(S.hitstop, 0.05);
        CB.Arena.spawnParticles(player.x + Math.cos(player.facing) * 18, player.y + Math.sin(player.facing) * 18, "#FFD34D", 12, 80, 240);
        CB.Arena.spawnFloatingText(player.x, player.y - 26, "PARRY!", "#FFD34D", 15);
        return;
      }
      CB.Audio.sfx.block();
      CB.Arena.spawnParticles(player.x, player.y, "#5AC8FA", 6, 40, 140);
      CB.Combat.damagePlayer(dmg * Math.max(0.15, 0.35 - CB.Storage.lvl("blockmaster") * 0.03));
      return;
    }
    CB.Combat.damagePlayer(dmg);
  }


  function damageEnemy(e, dmg, kb, ang) {
    if (!e.alive) return;
    const final = Math.max(1, Math.round(dmg));
    e.hp -= final;
    e.hitFlash = 0.12;
    e.kbx += Math.cos(ang) * kb;
    e.kby += Math.sin(ang) * kb;
    CB.Audio.sfx.hitFlesh();
    CB.Arena.spawnParticles(e.x, e.y, "#FF6B5A", 5, 40, 150);
    CB.Arena.spawnSlashEffect(e.x, e.y, ang);
    CB.Arena.spawnFloatingText(e.x, e.y - e.r - 8, String(final), "#FFFFFF", 12);
    e.mouthOpen = 0.3;
    if (e.hp <= 0) killEnemy(e);
  }

  function killEnemy(e) {
    e.alive = false;
    CB.Combat.registerKillForCombo();
    runStats.kills++;
    const mult = CB.Combat.comboMultiplier();
    S.score += e.score * mult;
    if (mult > 1) CB.Arena.spawnFloatingText(e.x, e.y - e.r - 20, "x" + mult + " COMBO", "#FFD34D", 12);
    CB.Audio.sfx.kill();
    CB.Arena.triggerShake(4, 0.15);
    CB.Arena.spawnBloodDecal(e.x, e.y, e.r * 1.3);
    CB.Arena.spawnParticles(e.x, e.y, e.def.look.cloth, 16, 60, 240);
    CB.Arena.spawnParticles(e.x, e.y, "#FFFFFF", 6, 40, 160);
    CB.Combat.dropLoot(e.x, e.y, e.gold);
    CB.Combat.grantKillReward();
    CB.UI.updateHud();
  }


  /* ---------------- Bosses ---------------- */
  const BOSS_DEFS = [
    { key: "pekka", name: "MEGA P.E.K.K.A", hp: 900, r: 44, speed: 74, dmg: 26, color: "#8A7BFF", look: { sprite: "pekka", skin: "#B9C2E8", hair: "#3E4462", cloth: "#3E4462", weapon: "darkblade", helm: "#5A64A0", horns: true, scale: 2 } },
    { key: "giant", name: "MOUNTAIN GIANT", hp: 1200, r: 52, speed: 52, dmg: 30, color: "#E8A972", look: { sprite: "giant", skin: "#E8A972", hair: "#B4501E", cloth: "#8A6B4A", weapon: "fist", scale: 2.2, twoHanded: true } },
    { key: "golem", name: "ANCIENT GOLEM", hp: 1500, r: 50, speed: 46, dmg: 28, color: "#FF6B28", look: { sprite: "golem", skin: "#8A8F96", hair: "#5A5F66", cloth: "#6A6F76", weapon: "fist", scale: 2.1, twoHanded: true } },
    { key: "wizardking", name: "DARK WIZARD KING", hp: 850, r: 42, speed: 82, dmg: 20, color: "#3C7DE2", look: { sprite: "wizardking", skin: "#C9A0E8", hair: "#12203E", cloth: "#1F4EA3", cloth2: "#3C7DE2", weapon: "hands", hood: true, orb: "#3C7DE2", scale: 1.9 } },
  ];

  function spawnBoss(n) {
    const idx = (Math.floor(n / 5) - 1) % BOSS_DEFS.length;
    const def = BOSS_DEFS[idx < 0 ? 0 : idx];
    const scaleLoops = Math.floor((n - 1) / (5 * BOSS_DEFS.length));
    const hp = Math.round(def.hp * (n <= 5 ? 0.82 : (1 + (n - 5) * 0.08 + scaleLoops * 0.6)));
    S.boss = {
      def, name: def.name, look: def.look, color: def.color,
      x: S.W / 2, y: 120, r: def.r, hp, maxHp: hp,
      facing: Math.PI / 2, speed: def.speed,
      state: "intro", st: 0, phase: 1, enraged: false, dead: false, deathT: 1.6,
      hitFlash: 0, kbx: 0, kby: 0, stun: 0, atk: null, atkCd: 1.4, mouthOpen: 0,
      jumpHeight: 0, recoverDur: 0,
    };
    CB.Audio.sfx.boss();
    CB.Arena.triggerShake(9, 0.7);
    CB.Arena.spawnFloatingText(S.W / 2, 160, def.name, def.color, 20);
    CB.Arena.spawnFloatingText(S.W / 2, 190, "BOSS", "#FF3C28", 14);
  }

  function chooseBossAttack(b) {
    const opts = ["smash"];
    if (b.def.key !== "wizardking") opts.push("charge");
    if (b.def.key === "wizardking") { opts.push("volley", "volley"); }
    opts.push("summon");
    const pick = opts[Math.floor(CB.Math.rand(0, opts.length))];
    b.st = 0;
    if (pick === "smash") {
      const radius = b.r + 78;
      const tele = b.enraged ? 0.68 : 0.95;
      b.atk = {
        type: "smash", tele, tx: player.x, ty: player.y, radius,
        fromX: b.x, fromY: b.y, leapPeak: 46 + b.r * 0.9,
      };
      S.telegraphs.push({ x: player.x, y: player.y, r: radius, t: 0, dur: tele, color: "#FF3C28" });
      b.state = "telegraph";
    } else if (pick === "charge") {
      const a = Math.atan2(player.y - b.y, player.x - b.x);
      b.atk = { type: "charge", tele: 0.5, dx: Math.cos(a), dy: Math.sin(a), speed: 540, dur: 0.6 };
      b.state = "telegraph";
    } else if (pick === "volley") {
      b.atk = { type: "volley", tele: 0.5, count: b.enraged ? 16 : 11 };
      b.state = "telegraph";
    } else {
      b.atk = { type: "summon", tele: 0.6 };
      b.state = "telegraph";
    }
  }

  function executeBossAttack(b) {
    const a = b.atk;
    if (a.type === "smash") {
      // Boss has finished its leap and is now touching down exactly on the
      // circular target — lock the position, then fire damage/impact
      // effects on this landing frame so everything reads as one blow.
      b.x = a.tx; b.y = a.ty; b.jumpHeight = 0;
      CB.Audio.sfx.slam(); CB.Arena.triggerShake(13, 0.45); S.hitstop = Math.max(S.hitstop, 0.06);
      CB.Arena.spawnShockwave(b.x, b.y, "#FF3C28", a.radius);
      CB.Arena.spawnShockwave(b.x, b.y, "#FFD8A0", a.radius * 0.55);
      CB.Arena.spawnParticles(a.tx, a.ty, "#C9A26B", 24, 70, 260);
      if (CB.Math.dist2(player.x, player.y, a.tx, a.ty) < a.radius * a.radius) resolveMeleeStrike(b, b.def.dmg);
      b.state = "recover"; b.st = 0; b.recoverDur = b.enraged ? 0.22 : 0.32;
      b.atkCd = b.enraged ? 1.0 : 1.7; b.slamT = 0.3;
    } else if (a.type === "charge") {
      CB.Audio.sfx.dash(); b.state = "charge"; b.st = 0; a._hit = false;
    } else if (a.type === "volley") {
      CB.Audio.sfx.fire();
      CB.Arena.spawnParticles(b.x, b.y - b.r * 0.6, b.color, 20, 70, 240);
      for (let i = 0; i < a.count; i++) {
        const ang = (i / a.count) * CB.TAU;
        S.projs.push({ x: b.x + Math.cos(ang) * b.r, y: b.y + Math.sin(ang) * b.r, vx: Math.cos(ang) * 250, vy: Math.sin(ang) * 250, r: 7, dmg: b.def.dmg * 0.6, color: b.color, kind: "fire", from: "enemy", life: 3 });
      }
      b.state = "idle"; b.st = 0; b.atkCd = b.enraged ? 1.2 : 2.0;
    } else if (a.type === "summon") {
      CB.Audio.sfx.powerup();
      const num = b.enraged ? 3 : 2;
      for (let i = 0; i < num; i++) {
        const e = makeEnemy(Math.random() < 0.5 ? "goblin" : "skeleton", S.wave, b.x + CB.Math.rand(-46, 46), b.y + CB.Math.rand(24, 56));
        S.enemies.push(e);
        CB.Arena.spawnParticles(e.x, e.y, b.color, 10, 40, 150);
      }
      CB.Arena.spawnFloatingText(b.x, b.y - b.r - 16, "SUMMON!", b.color, 13);
      b.state = "idle"; b.st = 0; b.atkCd = 2.2;
    }
  }

  function updateBoss(dt) {
    if (!S.boss) return;
    const b = S.boss;
    if (b.hitFlash > 0) b.hitFlash -= dt;
    if (b.mouthOpen > 0) b.mouthOpen -= dt;
    if (b.slamT > 0) b.slamT -= dt;
    b.x += b.kbx * dt; b.y += b.kby * dt;
    b.kbx *= Math.pow(0.002, dt); b.kby *= Math.pow(0.002, dt);

    if (b.dead) {
      b.deathT -= dt;
      if (CB.Math.chance60(0.7, dt)) CB.Arena.spawnParticles(b.x + CB.Math.rand(-b.r, b.r), b.y + CB.Math.rand(-b.r, b.r), b.color, 2, 40, 170);
      if (b.deathT <= 0) finalizeBossDeath();
      return;
    }

    const dx = player.x - b.x, dy = player.y - b.y, d = Math.hypot(dx, dy) || 1, toP = Math.atan2(dy, dx);
    b.facing += CB.Math.angDiff(toP, b.facing) * CB.Math.clamp(dt * 3, 0, 1);

    if (b.state === "intro") {
      const prevSt = b.st;
      b.st += dt;
      // two ground-shaking stomps as the boss strides in, then a roar burst
      if (prevSt < 0.6 && b.st >= 0.6) { CB.Arena.spawnShockwave(b.x, b.y + b.r * 0.7, "rgba(120,90,60,0.5)", b.r * 1.6); CB.Arena.spawnParticles(b.x, b.y + b.r * 0.7, "#C9A26B", 14, 40, 140); CB.Arena.triggerShake(6, 0.2); CB.Audio.sfx.slam(); }
      if (prevSt < 1.3 && b.st >= 1.3) { CB.Arena.spawnShockwave(b.x, b.y + b.r * 0.7, "rgba(120,90,60,0.5)", b.r * 1.6); CB.Arena.spawnParticles(b.x, b.y + b.r * 0.7, "#C9A26B", 14, 40, 140); CB.Arena.triggerShake(6, 0.2); CB.Audio.sfx.slam(); }
      if (prevSt < 1.8 && b.st >= 1.8) { CB.Arena.spawnShockwave(b.x, b.y, b.color, b.r * 2.4); CB.Arena.triggerShake(9, 0.4); CB.Audio.sfx.boss(); b.mouthOpen = 0.5; }
      if (b.st > 2.2) { b.state = "idle"; b.st = 0; b.atkCd = 1.0; }
      return;
    }

    if (b.stun > 0) { b.stun -= dt; return; }

    if (!b.enraged && b.hp <= b.maxHp * 0.45) {
      b.enraged = true; b.phase = 2;
      CB.Audio.sfx.boss(); CB.Arena.triggerShake(9, 0.5);
      CB.Arena.spawnFloatingText(b.x, b.y - b.r - 22, "ENRAGED!", "#FF3C28", 18);
      CB.Arena.spawnShockwave(b.x, b.y, "#FF3C28", 190);
    }
    const spdMul = b.enraged ? 1.35 : 1;

    if (b.state === "idle") {
      if (d > b.r + 58) { b.x += (dx / d) * b.speed * spdMul * dt; b.y += (dy / d) * b.speed * spdMul * dt; }
      b.atkCd -= dt * spdMul;
      if (b.atkCd <= 0) chooseBossAttack(b);
    } else if (b.state === "telegraph") {
      b.st += dt;
      if (b.atk.type === "smash") {
        // Physically leap from the current spot to the center of the
        // ground indicator — position eases in (quick launch, fast
        // landing) while height follows a parabolic arc so the boss is
        // airborne for the whole telegraph and touches down exactly on
        // the last frame, in sync with the circular indicator.
        const t = CB.Math.clamp(b.st / b.atk.tele, 0, 1);
        const ease = t * t * (3 - 2 * t);
        b.x = b.atk.fromX + (b.atk.tx - b.atk.fromX) * ease;
        b.y = b.atk.fromY + (b.atk.ty - b.atk.fromY) * ease;
        b.jumpHeight = Math.sin(t * Math.PI) * b.atk.leapPeak;
        if (CB.Math.chance60(0.5, dt)) CB.Arena.spawnParticles(b.x, b.y, "rgba(120,90,60,0.6)", 1, 20, 70);
      }
      if (b.st >= b.atk.tele) executeBossAttack(b);
    } else if (b.state === "recover") {
      b.st += dt;
      if (b.st >= b.recoverDur) { b.state = "idle"; b.st = 0; }
    } else if (b.state === "charge") {
      b.st += dt;
      const a = b.atk;
      b.x += a.dx * a.speed * dt; b.y += a.dy * a.speed * dt;
      if (CB.Math.chance60(0.6, dt)) CB.Arena.spawnParticles(b.x, b.y + b.r * 0.4, b.color, 1, 20, 90);
      if (!a._hit && CB.Math.circleHit(b.x, b.y, b.r, player.x, player.y, player.r)) {
        a._hit = true; resolveMeleeStrike(b, b.def.dmg * 1.2); CB.Arena.triggerShake(6, 0.2);
      }
      if (b.st >= a.dur || b.x <= b.r || b.x >= S.W - b.r || b.y <= 80 || b.y >= S.H - b.r) {
        b.state = "idle"; b.st = 0; b.atkCd = b.enraged ? 1.0 : 1.7;
      }
    }
    b.x = CB.Math.clamp(b.x, b.r, S.W - b.r);
    b.y = CB.Math.clamp(b.y, 80, S.H - b.r);
  }

  function damageBoss(dmg) {
    if (!S.boss || S.boss.dead) return;
    const final = Math.max(1, Math.round(dmg));
    S.boss.hp -= final;
    S.boss.hitFlash = 0.1;
    CB.Arena.spawnFloatingText(S.boss.x, S.boss.y - S.boss.r - 6, String(final), "#FFFFFF", 13);
    CB.Arena.spawnParticles(S.boss.x, S.boss.y, "#FF6B5A", 4, 40, 150);
    CB.Arena.spawnSlashEffect(S.boss.x, S.boss.y, Math.atan2(S.boss.y - player.y, S.boss.x - player.x));
    S.boss.mouthOpen = 0.3;
    if (S.boss.hp <= 0) { S.boss.hp = 0; startBossDeath(); }
  }
  function startBossDeath() {
    S.boss.dead = true; S.boss.deathT = 1.6; S.boss.state = "dead";
    S.hitstop = Math.max(S.hitstop, 0.14);
    CB.Arena.triggerShake(11, 0.8);
    CB.Audio.sfx.boss();
    CB.Arena.spawnShockwave(S.boss.x, S.boss.y, "#FFD34D", 230);
    CB.Arena.spawnParticles(S.boss.x, S.boss.y, "#FFD34D", 30, 60, 300);
    CB.Arena.spawnBloodDecal(S.boss.x, S.boss.y, S.boss.r * 1.3);
    CB.Combat.grantKillReward();
  }
  function finalizeBossDeath() {
    const b = S.boss;
    const goldReward = 60 + S.wave * 8;
    CB.Storage.setGold(CB.Storage.getGold() + goldReward);
    runStats.goldEarned += goldReward;
    runStats.bossesDefeated++;
    S.score += 1000 + S.wave * 100;
    CB.Arena.spawnFloatingText(S.W / 2, S.H / 2, "BOSS DEFEATED!", "#FFD34D", 22);
    for (let i = 0; i < 26; i++) {
      S.pickups.push({ kind: "gold", val: Math.max(1, Math.round(goldReward / 26)), x: b.x + CB.Math.rand(-60, 60), y: b.y + CB.Math.rand(-40, 40), t: CB.Math.rand(0, CB.TAU), life: 14 });
    }
    S.pickups.push({ kind: "heart", x: b.x, y: b.y, t: 0, life: 16 });
    S.boss = null;
    CB.UI.updateHud();
  }

  /* ---------------- Telegraphs (ground indicators) ---------------- */
  function updateTelegraphs(dt) {
    for (const t of S.telegraphs) t.t += dt;
    CB.Math.compact(S.telegraphs, (t) => t.t < t.dur);
  }

  /* ---------------- Wave director ---------------- */
  function buildWaveQueue(n) {
    const q = [];
    const count = n <= 5 ? (3 + n) : (7 + Math.floor((n - 4) * 1.45));
    const pool = ["barb", "goblin", "skeleton"];
    if (n >= 2) pool.push("archer");
    if (n >= 3) pool.push("hog");
    if (n >= 4) pool.push("giant", "wizardE");
    if (n >= 6) pool.push("witch");
    const minDelay = n <= 5 ? 0.75 : 0.45;
    const maxDelay = n <= 5 ? 1.55 : 1.2;
    for (let i = 0; i < count; i++) {
      const type = pool[Math.floor(CB.Math.rand(0, pool.length))];
      q.push({ type, delay: i === 0 ? 0.3 : CB.Math.rand(minDelay, maxDelay) });
    }
    S.waveSpawnQueue = q;
    S.waveSpawnTimer = q.length ? q[0].delay : 0;
  }
  // Big, prominent, screen-centered wave announcement that animates up and
  // shrinks into the HUD wave counter's position after a short delay.
  function showWaveBanner(text, isBoss) {
    // Never create a gameplay notification unless the arena is actually active.
    if (S.state !== CB.STATE.PLAYING) return;
    dom.waveBannerEl.textContent = text;
    dom.waveBannerEl.classList.toggle("boss-wave", !!isBoss);
    dom.waveBannerEl.classList.remove("show");
    dom.waveBannerEl.setAttribute("aria-hidden", "false");
    void dom.waveBannerEl.offsetWidth; // restart the CSS animation
    dom.waveBannerEl.classList.add("show");
  }

  function startWave(n) {
    S.wave = n;
    dom.hudWaveEl.textContent = n;
    const isBoss = n % 5 === 0;
    if (isBoss) { spawnBoss(n); S.waveSpawnQueue = []; CB.Audio.playBgm("boss"); }
    else { buildWaveQueue(n); CB.Audio.playBgm("combat"); }
    CB.Audio.sfx.waveChime();
    CB.Arena.spawnFloatingText(
      S.W / 2,
      S.H / 2,
      isBoss ? "BOSS WAVE " + n : "WAVE " + n,
      isBoss ? "#FF3C28" : "#FFD34D",
      30,
      true
    );
    CB.UI.updateHud();
  }
  function updateWaveDirector(dt) {
    if (S.waveClearedPause > 0) {
      S.waveClearedPause -= dt;
      if (S.waveClearedPause <= 0) startWave(S.wave + 1);
      return;
    }
    if (S.waveSpawnQueue.length) {
      S.waveSpawnTimer -= dt;
      if (S.waveSpawnTimer <= 0) {
        const it = S.waveSpawnQueue.shift();
        S.enemies.push(makeEnemy(it.type, S.wave));
        S.waveSpawnTimer = S.waveSpawnQueue.length ? S.waveSpawnQueue[0].delay : 0;
      }
    }
    const anyEnemies = S.enemies.some((e) => e.alive);
    const bossAlive = S.boss && !S.boss.dead;
    if (!S.waveSpawnQueue.length && !anyEnemies && !bossAlive && !(S.boss && S.boss.dead)) {
      S.waveClearedPause = 2.2;
      CB.Arena.spawnFloatingText(S.W / 2, S.H / 2, "WAVE CLEAR!", "#7ED321", 24, true);
      const waveHeal = Math.round(player.maxHp * 0.5);
      if (player.hp < player.maxHp) {
        player.hp = CB.Math.clamp(player.hp + waveHeal, 0, player.maxHp);
        CB.Arena.spawnFloatingText(player.x, player.y - 28, "+" + waveHeal + " HP", "#7ED321", 13);
        CB.Arena.spawnParticles(player.x, player.y, "#7ED321", 12, 50, 150);
      }
      S.score += 50 * S.wave;
      CB.UI.updateHud();
    }
  }


  CB.ENEMY_DEFS = ENEMY_DEFS;
  CB.Enemies = {
    makeEnemy,
    updateEnemy,
    clampEnemy,
    resolveMeleeStrike,
    damageEnemy,
    killEnemy,
    spawnBoss,
    chooseBossAttack,
    executeBossAttack,
    updateBoss,
    damageBoss,
    startBossDeath,
    finalizeBossDeath,
    updateTelegraphs,
    buildWaveQueue,
    showWaveBanner,
    startWave,
    updateWaveDirector,
  };
})(window.ClashBlade);
