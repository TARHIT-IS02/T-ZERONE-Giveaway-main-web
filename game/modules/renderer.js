/* ============================================================
   CLASH BLADE — Procedural Canvas2D Renderer
   ============================================================ */
(function (CB) {
  "use strict";
  const { S, dom } = CB;
  const { player } = S;
  /* ---------------- AI-Generated Clash Sprite Rigging & Preloader ---------------- */
  const SPRITE_KEYS = [
    "barbarian", "archer", "goblin", "valkyrie", "hogrider", "pekka",
    "barbking", "archerqueen", "wizard", "witch", "golem", "giant",
    "skeleton", "wizardking",
  ];
  const SPRITE_CACHE = {};
  const spriteReadyCallbacks = [];
  let spritesPending = 0;

  if (typeof Image !== "undefined") {
    spritesPending = SPRITE_KEYS.length;
    SPRITE_KEYS.forEach((key) => {
      const img = new Image();
      img.decoding = "async";
      img.onload = () => {
        spritesPending = Math.max(0, spritesPending - 1);
        spriteReadyCallbacks.forEach((cb) => { try { cb(key); } catch (e) {} });
      };
      img.onerror = () => {
        spritesPending = Math.max(0, spritesPending - 1);
      };
      img.src = "assets/" + key + ".png";
      SPRITE_CACHE[key] = img;
    });
  }

  function onSpritesReady(cb) {
    if (typeof cb === "function") spriteReadyCallbacks.push(cb);
  }

  // Weapon side in the 256x256 sprite ("right" = x>128, "left" = x<128, "both" = two-handed)
  const SPRITE_WEAPON_SIDE = {
    barbarian: "right",
    archer: "right",
    goblin: "right",
    valkyrie: "right",
    hogrider: "left",
    pekka: "right",
    barbking: "left",
    archerqueen: "right",
    wizard: "both",
    witch: "left",
    golem: "both",
    giant: "both",
    skeleton: "left",
    wizardking: "both",
  };

  function drawRiggedSprite(g, img, x, y, r, facing, look, st) {
    const flash = st.flash;
    const sp = look.sprite || "";
    const scaleBoost = (sp === "pekka" || sp === "barbking") ? 1.24
      : (look.scale && look.scale > 1.05 && look.scale < 1.5 ? 1.14 : 1);
    const size = r * 3.25 * scaleBoost;
    const shadowScale = 1 - CB.Math.clamp((st.jumpH || 0) / 140, 0, 0.5);
    const jumpH = st.jumpH || 0;

    if (st.rage) {
      g.fillStyle = "rgba(255,107,90,0.22)";
      g.beginPath(); g.arc(x, y, r * 1.55, 0, CB.TAU); g.fill();
    }
    if (st.shield) {
      g.strokeStyle = "rgba(90,200,250,0.85)"; g.lineWidth = 2.5;
      g.beginPath(); g.arc(x, y, r * 1.42 + Math.sin(S.gameClock * 5) * 1.5, 0, CB.TAU); g.stroke();
    }

    // Ground shadow
    g.fillStyle = "rgba(0,0,0,0.28)";
    g.beginPath(); g.ellipse(x, y + jumpH + r * 0.84, r * 0.94 * shadowScale, r * 0.34 * shadowScale, 0, 0, CB.TAU); g.fill();

    const dirFlip = Math.cos(facing) < -0.1 ? -1 : 1;
    const stride = CB.Math.clamp(Math.abs(st.bob || 0) / 2, 0, 1);
    const stepSpeed = sp === "goblin" ? 17.5 : (sp === "pekka" ? 10.5 : 13);
    const walkPhase = S.gameClock * stepSpeed + x * 0.02 + y * 0.02;
    const walkSin = Math.sin(walkPhase);
    const walkCos = Math.cos(walkPhase);
    const breathe = Math.sin(S.gameClock * 2.6 + x * 0.02) * 0.015;

    // Valkyrie 360 whirlwind spin
    const isWhirlwind = sp === "valkyrie" && st.attackP != null && st.arc && st.arc > Math.PI * 1.4;
    let bodyTilt = walkSin * (sp === "goblin" ? 0.065 : 0.04) * stride + (sp === "goblin" && stride > 0.1 ? 0.12 * dirFlip : 0);
    let hipSwayY = -Math.abs(walkSin) * r * (sp === "goblin" ? 0.11 : 0.075) * stride;
    let lungeX = 0, lungeY = 0;
    let armSwing = 0;

    if (isWhirlwind) {
      bodyTilt = st.attackP * CB.TAU * (st.dir || 1);
    } else if (st.windup) {
      const wt = st.windupT || 0.65;
      bodyTilt -= 0.14 * wt * dirFlip;
      armSwing = -0.58 * wt;
    } else if (st.attackP != null) {
      const p = st.attackP;
      const thrust = Math.sin(p * Math.PI);
      const swingCurve = Math.sin((p - 0.25) * Math.PI * 1.25);
      const lungeMult = sp === "goblin" ? 0.44 : (sp === "barbking" || sp === "pekka" ? 0.36 : 0.32);
      lungeX = Math.cos(facing) * r * lungeMult * thrust;
      lungeY = Math.sin(facing) * r * (lungeMult * 0.7) * thrust;
      bodyTilt += swingCurve * (sp === "goblin" ? 0.22 : 0.16) * dirFlip;
      armSwing = swingCurve * (sp === "goblin" ? 0.95 : 0.85);
    } else if (st.slamT > 0) {
      hipSwayY += st.slamT * r * 0.16;
    }

    const drawX = x + lungeX;
    const drawY = y + lungeY + hipSwayY;
    const sw = img.naturalWidth || 256;
    const sh = img.naturalHeight || 256;

    // 3-zone proportions:
    // 0 .. headCutY (36%): intact head/crown/horns/ears (never sliced!)
    // headCutY .. legCutY (36%..68%): torso + weapon-arm pivot
    // legCutY .. sh (68%..100%): alternating left/right legs
    const headCutY = Math.round(sh * 0.36);
    const legCutY = Math.round(sh * 0.68);
    const torsoH = legCutY - headCutY + 4;
    const legH = sh - legCutY;
    const halfW = Math.round(sw * 0.5);

    const topY = -size * 0.56;
    const dstHeadH = size * (headCutY / sh);
    const dstTorsoY = topY + dstHeadH - 1;
    const dstTorsoH = size * (torsoH / sh);
    const dstLegY = topY + size * (legCutY / sh);
    const dstLegH = size * (legH / sh);

    const wSide = SPRITE_WEAPON_SIDE[sp] || "right";

    g.save();
    g.translate(drawX, drawY);
    if (st.invulnBlink) g.globalAlpha = 0.45 + Math.abs(Math.sin(performance.now() / 60)) * 0.4;
    g.rotate(bodyTilt);
    g.scale(dirFlip, 1);

    // 1. Articulated alternating left/right leg stepping
    if (stride > 0.05 && !isWhirlwind) {
      const liftL = Math.max(0, walkSin) * size * 0.065 * stride;
      const liftR = Math.max(0, -walkSin) * size * 0.065 * stride;
      const stepL = walkCos * size * 0.048 * stride;
      const stepR = -walkCos * size * 0.048 * stride;

      g.drawImage(img, 0, legCutY, halfW, legH, -size / 2 + stepL, dstLegY - liftL, size / 2, dstLegH);
      g.drawImage(img, halfW, legCutY, sw - halfW, legH, stepR, dstLegY - liftR, size / 2, dstLegH);
    } else {
      g.drawImage(img, 0, legCutY, sw, legH, -size / 2, dstLegY, size, dstLegH);
    }

    // 2. Upper body: intact head/crown/horns + pivoted weapon-arm strip in torso zone
    g.save();
    g.scale(1 + breathe, 1 - breathe);
    // Always draw head/horns/crown completely whole with zero horizontal slicing
    g.drawImage(img, 0, 0, sw, headCutY + 2, -size / 2, topY, size, dstHeadH + 1);

    if (Math.abs(armSwing) > 0.03 && wSide !== "both" && !isWhirlwind) {
      const splitX = wSide === "right" ? Math.round(sw * 0.56) : Math.round(sw * 0.44);
      const dstSplitX = -size / 2 + size * (splitX / sw);
      const shoulderX = wSide === "right" ? size * 0.14 : -size * 0.14;
      const shoulderY = dstTorsoY + dstTorsoH * 0.28;

      if (wSide === "right") {
        g.drawImage(img, 0, headCutY, splitX, torsoH, -size / 2, dstTorsoY, size * (splitX / sw), dstTorsoH);
        g.save();
        g.translate(shoulderX, shoulderY);
        g.rotate(armSwing * 0.62);
        g.translate(-shoulderX, -shoulderY);
        g.drawImage(img, splitX, headCutY, sw - splitX, torsoH, dstSplitX, dstTorsoY, size * ((sw - splitX) / sw), dstTorsoH);
        g.restore();
      } else {
        g.drawImage(img, splitX, headCutY, sw - splitX, torsoH, dstSplitX, dstTorsoY, size * ((sw - splitX) / sw), dstTorsoH);
        g.save();
        g.translate(shoulderX, shoulderY);
        g.rotate(-armSwing * 0.62);
        g.translate(-shoulderX, -shoulderY);
        g.drawImage(img, 0, headCutY, splitX, torsoH, -size / 2, dstTorsoY, size * (splitX / sw), dstTorsoH);
        g.restore();
      }
    } else {
      g.drawImage(img, 0, headCutY, sw, torsoH, -size / 2, dstTorsoY, size, dstTorsoH);
    }

    if (flash) {
      g.globalCompositeOperation = "lighter";
      g.globalAlpha = 0.55;
      g.drawImage(img, -size / 2, topY, size, size);
      g.globalCompositeOperation = "source-over";
      g.globalAlpha = 1;
    }
    g.restore();
    g.restore();

    // 3. Dynamic weapon slash arc / whirlwind ring
    if (st.attackP != null && st.attackP > 0.14 && st.attackP < 0.88 && !look.slam) {
      const wa = weaponAngle(facing, st);
      g.save();
      const arcCol = look.weapon === "darkblade" ? "rgba(195,120,255,0.88)"
        : look.weapon === "axe" ? "rgba(255,190,90,0.85)"
        : look.weapon === "dagger" ? "rgba(190,255,150,0.85)"
        : sp === "barbking" ? "rgba(255,225,110,0.88)"
        : "rgba(255,245,205,0.78)";
      g.strokeStyle = arcCol;
      g.lineWidth = Math.max(3, r * (sp === "pekka" || sp === "barbking" ? 0.28 : 0.24));
      g.lineCap = "round";
      g.beginPath();
      if (isWhirlwind) {
        g.arc(drawX, drawY, r * 1.48, wa - 2.2, wa + 1.2);
      } else {
        g.arc(drawX, drawY, r * (sp === "pekka" || sp === "barbking" ? 1.44 : 1.32), wa - 0.95, wa + 0.4);
      }
      g.stroke();
      g.restore();
    }

    // Ground impact burst on Giant / Golem slam
    if (st.slamT > 0.55) {
      g.fillStyle = look.lavaSlam
        ? "rgba(255,130,30," + ((st.slamT - 0.55) / 0.45 * 0.55) + ")"
        : "rgba(255,255,255," + ((st.slamT - 0.55) / 0.45 * 0.45) + ")";
      g.beginPath();
      g.ellipse(x + Math.cos(facing) * r * 0.5, y + r * 0.5, r * 1.25, r * 0.42, 0, 0, CB.TAU);
      g.fill();
    }

    if (st.blocking) {
      const sx2 = drawX + Math.cos(facing) * r * 0.72, sy2 = drawY + Math.sin(facing) * r * 0.72;
      drawShieldIcon(g, sx2, sy2, r * 0.56);
    }
  }

  /* ---------------- Drawing helpers ---------------- */
  function line(g, x1, y1, x2, y2) { g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); }
  function roundRect(g, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }
  function drawHeart(g, x, y, s, c) {
    g.fillStyle = c;
    g.beginPath();
    g.arc(x - s * 0.4, y - s * 0.2, s * 0.5, 0, CB.TAU);
    g.arc(x + s * 0.4, y - s * 0.2, s * 0.5, 0, CB.TAU);
    g.moveTo(x - s * 0.85, y);
    g.lineTo(x, y + s * 0.9);
    g.lineTo(x + s * 0.85, y);
    g.closePath();
    g.fill();
  }
  function starShape(g, x, y, r, n) {
    g.beginPath();
    for (let i = 0; i < n * 2; i++) {
      const rr = i % 2 ? r * 0.45 : r;
      const a = (i / (n * 2)) * CB.TAU - Math.PI / 2;
      const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
      if (i) g.lineTo(px, py); else g.moveTo(px, py);
    }
    g.closePath();
    g.fill();
  }


  function weaponAngle(facing, st) {
    if (st.attackP != null) return facing + (st.attackP - 0.5) * (st.arc || 2.2) * (st.dir || 1);
    if (st.windup) return facing - 1.2 * (st.dir || 1);
    if (st.recover) return facing + 0.6 * (st.dir || 1);
    return facing - 0.55 * (st.dir || 1);
  }

  function drawWeapon(g, cx, cy, wa, look, r, st) {
    // Upgraded weapon rendering — bolder outlines, richer multi-stop
    // gradients, specular glints and a glowing swing trail. Same call
    // signature / hand anchor math as before.
    const w = look.weapon;
    const hx = cx + Math.cos(wa) * r * 0.55, hy = cy + Math.sin(wa) * r * 0.55;
    const accent = look.hair || "#FFD34D";
    const OUTLINE = "rgba(20,14,8,0.55)";

    if (w === "bow") {
      g.strokeStyle = OUTLINE; g.lineWidth = Math.max(3.4, r * 0.26);
      g.beginPath(); g.arc(hx, hy, r * 0.78, wa - 1.15, wa + 1.15); g.stroke();
      const bowGrad = g.createLinearGradient(hx - r * 0.7, hy, hx + r * 0.7, hy);
      bowGrad.addColorStop(0, "#B4772F"); bowGrad.addColorStop(0.5, "#8B5A2B"); bowGrad.addColorStop(1, "#6E4420");
      g.strokeStyle = bowGrad; g.lineWidth = Math.max(2.4, r * 0.19);
      g.beginPath(); g.arc(hx, hy, r * 0.78, wa - 1.15, wa + 1.15); g.stroke();
      g.strokeStyle = "rgba(255,255,255,0.7)"; g.lineWidth = Math.max(1, r * 0.045);
      line(g, hx + Math.cos(wa - 1.15) * r * 0.78, hy + Math.sin(wa - 1.15) * r * 0.78, hx + Math.cos(wa + 1.15) * r * 0.78, hy + Math.sin(wa + 1.15) * r * 0.78);
      g.fillStyle = accent; g.beginPath(); g.arc(hx, hy, r * 0.15, 0, CB.TAU); g.fill();
      g.fillStyle = "rgba(255,255,255,0.65)"; g.beginPath(); g.arc(hx - r * 0.04, hy - r * 0.04, r * 0.06, 0, CB.TAU); g.fill();
      return;
    }
    if (w === "staff") {
      const tx = cx + Math.cos(wa) * r * 1.5, ty = cy + Math.sin(wa) * r * 1.5;
      g.strokeStyle = OUTLINE; g.lineWidth = Math.max(3.6, r * 0.27); line(g, cx, cy, tx, ty);
      const shaftGrad = g.createLinearGradient(cx, cy, tx, ty);
      shaftGrad.addColorStop(0, "#8A5C34"); shaftGrad.addColorStop(1, "#5A3A1E");
      g.strokeStyle = shaftGrad; g.lineWidth = Math.max(2.6, r * 0.2); line(g, cx, cy, tx, ty);
      const orbCol = look.orb || "#FF9F0A";
      const pulse = 1 + Math.sin(S.gameClock * 6) * 0.08;
      g.save(); g.translate(tx, ty);
      g.fillStyle = orbCol; g.globalAlpha = 0.35;
      g.beginPath(); g.arc(0, 0, r * 0.5 * pulse, 0, CB.TAU); g.fill();
      g.globalAlpha = 1;
      const og = g.createRadialGradient(-r * 0.1, -r * 0.1, r * 0.04, 0, 0, r * 0.34);
      og.addColorStop(0, "#FFFFFF"); og.addColorStop(0.4, orbCol); og.addColorStop(1, CB.Math.shade(orbCol, -50));
      g.fillStyle = og; g.beginPath(); g.arc(0, 0, r * 0.32, 0, CB.TAU); g.fill();
      g.strokeStyle = "rgba(255,255,255,0.6)"; g.lineWidth = 1.4; g.beginPath(); g.arc(0, 0, r * 0.32, 0, CB.TAU); g.stroke();
      g.restore();
      return;
    }
    if (w === "hands") {
      // Bare-handed casting: no weapon mesh at all — just the forearm and an
      // open palm, with the spell's glowing orb hovering just above it.
      const hx2 = cx + Math.cos(wa) * r * 1.02, hy2 = cy + Math.sin(wa) * r * 1.02;
      g.strokeStyle = OUTLINE; g.lineWidth = Math.max(3.4, r * 0.26); g.lineCap = "round";
      line(g, cx, cy, hx2, hy2);
      const armGrad3 = g.createLinearGradient(cx, cy, hx2, hy2);
      armGrad3.addColorStop(0, CB.Math.shade(look.skin, 6)); armGrad3.addColorStop(1, CB.Math.shade(look.skin, -18));
      g.strokeStyle = armGrad3; g.lineWidth = Math.max(2.4, r * 0.2); g.lineCap = "round";
      line(g, cx, cy, hx2, hy2);
      // open palm
      g.strokeStyle = OUTLINE; g.lineWidth = 1.6;
      const palmGrad = g.createLinearGradient(hx2, hy2 - r * 0.3, hx2, hy2 + r * 0.3);
      palmGrad.addColorStop(0, CB.Math.shade(look.skin, 24)); palmGrad.addColorStop(0.55, look.skin); palmGrad.addColorStop(1, CB.Math.shade(look.skin, -16));
      g.fillStyle = palmGrad;
      g.beginPath(); g.arc(hx2, hy2, r * 0.32, 0, CB.TAU); g.fill(); g.stroke();
      // fireball orb hovering just above the palm
      const orbCol2 = look.orb || "#FF9F0A";
      const ox = hx2 + Math.cos(wa) * r * 0.42, oy = hy2 + Math.sin(wa) * r * 0.42;
      const pulse2 = 1 + Math.sin(S.gameClock * 7) * 0.1;
      g.save(); g.translate(ox, oy);
      g.fillStyle = orbCol2; g.globalAlpha = 0.32;
      g.beginPath(); g.arc(0, 0, r * 0.46 * pulse2, 0, CB.TAU); g.fill();
      g.globalAlpha = 1;
      const og2 = g.createRadialGradient(-r * 0.08, -r * 0.08, r * 0.03, 0, 0, r * 0.3);
      og2.addColorStop(0, "#FFFFFF"); og2.addColorStop(0.4, orbCol2); og2.addColorStop(1, CB.Math.shade(orbCol2, -50));
      g.fillStyle = og2; g.beginPath(); g.arc(0, 0, r * 0.28, 0, CB.TAU); g.fill();
      g.strokeStyle = "rgba(255,255,255,0.55)"; g.lineWidth = 1.2; g.beginPath(); g.arc(0, 0, r * 0.28, 0, CB.TAU); g.stroke();
      g.restore();
      return;
    }
    if (w === "fist" && look.twoHanded) {
      // Two-handed overhead smash — both fists rise together during windup
      // (driven by st.windupT) then drive down together into the ground on
      // impact (driven by st.slamT). An eased (smoothstep) curve replaces
      // the old linear raise so the swing accelerates/decelerates smoothly
      // instead of moving at a constant, robotic speed.
      const windT = st.windupT || 0;
      const slamT = st.slamT || 0;
      const ease = (t) => t * t * (3 - 2 * t); // smoothstep — natural accel/decel
      // raise: 0 = fists at sides, 1 = fists together overhead
      const raise = st.windup ? ease(windT) : (slamT > 0 ? ease(Math.max(0, 1 - slamT * 2.4)) : 0);
      const overheadY = cy - r * 1.5 * raise;
      const overheadX = cx + Math.cos(wa) * r * (0.5 + 0.5 * raise);
      const spread = r * 0.32 * (1 - raise * 0.6);
      [-1, 1].forEach((side) => {
        const ax = overheadX + Math.cos(wa + Math.PI / 2) * spread * side;
        const ay = overheadY + Math.sin(wa + Math.PI / 2) * spread * side;
        g.strokeStyle = OUTLINE; g.lineWidth = Math.max(4, r * 0.34); g.lineCap = "round";
        line(g, cx, cy - r * 0.1, ax, ay);
        const armGrad2 = g.createLinearGradient(cx, cy, ax, ay);
        armGrad2.addColorStop(0, CB.Math.shade(look.skin, 6)); armGrad2.addColorStop(1, CB.Math.shade(look.skin, -18));
        g.strokeStyle = armGrad2; g.lineWidth = Math.max(3, r * 0.26); g.lineCap = "round";
        line(g, cx, cy - r * 0.1, ax, ay);
        g.strokeStyle = OUTLINE; g.lineWidth = 2;
        const fg = g.createLinearGradient(ax, ay - r * 0.36, ax, ay + r * 0.36);
        fg.addColorStop(0, CB.Math.shade(look.skin, 28)); fg.addColorStop(0.55, look.skin); fg.addColorStop(1, CB.Math.shade(look.skin, -20));
        g.fillStyle = fg;
        g.beginPath(); g.arc(ax, ay, r * 0.4, 0, CB.TAU); g.fill(); g.stroke();
        g.fillStyle = "rgba(255,255,255,0.35)";
        g.beginPath(); g.arc(ax - r * 0.1, ay - r * 0.12, r * 0.13, 0, CB.TAU); g.fill();
      });
      // ground-impact burst flash right as the fists land
      if (slamT > 0.55) {
        g.fillStyle = "rgba(255,255,255," + ((slamT - 0.55) / 0.45 * 0.5) + ")";
        g.beginPath(); g.ellipse(cx + Math.cos(wa) * r * 0.9, cy + r * 0.5, r * 0.9, r * 0.3, 0, 0, CB.TAU); g.fill();
      }
      return;
    }
    if (w === "fist") {
      const fx = cx + Math.cos(wa) * r * 1.05, fy = cy + Math.sin(wa) * r * 1.05;
      g.strokeStyle = OUTLINE; g.lineWidth = 2;
      const fg = g.createLinearGradient(fx, fy - r * 0.36, fx, fy + r * 0.36);
      fg.addColorStop(0, CB.Math.shade(look.skin, 28)); fg.addColorStop(0.55, look.skin); fg.addColorStop(1, CB.Math.shade(look.skin, -20));
      g.fillStyle = fg;
      g.beginPath(); g.arc(fx, fy, r * 0.38, 0, CB.TAU); g.fill(); g.stroke();
      g.fillStyle = "rgba(255,255,255,0.35)";
      g.beginPath(); g.arc(fx - r * 0.1, fy - r * 0.12, r * 0.12, 0, CB.TAU); g.fill();
      return;
    }

    // Forearm shaft shared by melee weapons — thicker, gradient-shaded "arm".
    const armGrad = g.createLinearGradient(cx, cy, hx, hy);
    armGrad.addColorStop(0, CB.Math.shade(look.skin, 6));
    armGrad.addColorStop(1, CB.Math.shade(look.skin, -18));
    g.strokeStyle = OUTLINE; g.lineWidth = Math.max(3.6, r * 0.3); g.lineCap = "round"; line(g, cx, cy, hx, hy);
    g.strokeStyle = armGrad; g.lineWidth = Math.max(2.6, r * 0.22); g.lineCap = "round"; line(g, cx, cy, hx, hy);

    g.save();
    g.translate(hx, hy); g.rotate(wa);

    if (w === "hammer") {
      g.strokeStyle = OUTLINE; g.lineWidth = Math.max(3.2, r * 0.2);
      g.beginPath(); g.moveTo(-r * 0.1, 0); g.lineTo(r * 0.26, 0); g.stroke();
      g.strokeStyle = CB.Math.shade(look.cloth, -20); g.lineWidth = Math.max(2.2, r * 0.13);
      g.beginPath(); g.moveTo(-r * 0.1, 0); g.lineTo(r * 0.26, 0); g.stroke();
      const hw = r * 0.52, hh = r * 0.52;
      g.fillStyle = OUTLINE; roundRect(g, r * 0.16 - 1.5, -hh - 1.5, hw + 3, hh * 2 + 3, r * 0.16); g.fill();
      const hg = g.createLinearGradient(0, -hh, 0, hh);
      hg.addColorStop(0, "#EFF3F8"); hg.addColorStop(0.5, "#B7C1CD"); hg.addColorStop(1, "#767F8C");
      g.fillStyle = hg;
      roundRect(g, r * 0.18, -hh, hw, hh * 2, r * 0.14); g.fill();
      g.strokeStyle = accent; g.lineWidth = Math.max(1.6, r * 0.1);
      g.strokeRect(r * 0.18, -hh, hw, hh * 2);
      g.fillStyle = "rgba(255,255,255,0.4)";
      g.fillRect(r * 0.22, -hh * 0.8, hw * 0.22, hh * 1.4);
    } else if (w === "axe") {
      g.fillStyle = OUTLINE;
      g.beginPath();
      g.moveTo(r * 0.06, -r * 0.7);
      g.quadraticCurveTo(r * 1.1, -r * 0.1, r * 0.06, r * 0.7);
      g.quadraticCurveTo(r * 0.32, 0, r * 0.06, -r * 0.7);
      g.closePath(); g.fill();
      const ag = g.createLinearGradient(r * 0.2, -r * 0.65, r * 0.2, r * 0.65);
      ag.addColorStop(0, "#F0F4F8"); ag.addColorStop(0.5, "#C4CCD6"); ag.addColorStop(1, "#767F8C");
      g.fillStyle = ag;
      g.beginPath();
      g.moveTo(r * 0.08, -r * 0.66);
      g.quadraticCurveTo(r * 1.05, -r * 0.1, r * 0.08, r * 0.66);
      g.quadraticCurveTo(r * 0.32, 0, r * 0.08, -r * 0.66);
      g.closePath(); g.fill();
      g.strokeStyle = "rgba(255,255,255,0.5)"; g.lineWidth = Math.max(0.8, r * 0.03);
      g.beginPath(); g.moveTo(r * 0.2, -r * 0.4); g.quadraticCurveTo(r * 0.75, -r * 0.08, r * 0.2, r * 0.2); g.stroke();
      g.fillStyle = accent; g.beginPath(); g.arc(r * 0.14, 0, r * 0.11, 0, CB.TAU); g.fill();
      g.fillStyle = "rgba(255,255,255,0.5)"; g.beginPath(); g.arc(r * 0.11, -r * 0.03, r * 0.04, 0, CB.TAU); g.fill();
    } else {
      // sword / dagger / darkblade — bold gradient blade, glowing on darkblade.
      const len = w === "dagger" ? r * 0.95 : (look.scale ? r * 1.6 : r * 1.32);
      const isDark = w === "darkblade";
      const bladeTop = isDark ? "#E4D6FF" : "#FFFFFF";
      const bladeMid = isDark ? "#A87EEA" : "#D7E0EA";
      const bladeBot = isDark ? "#4A2E7A" : "#767F8C";
      if (isDark) {
        g.fillStyle = "rgba(150,90,230,0.35)";
        g.beginPath();
        g.moveTo(r * 0.1, -r * 0.28); g.lineTo(len * 1.02, 0); g.lineTo(r * 0.1, r * 0.28); g.closePath(); g.fill();
      }
      g.fillStyle = OUTLINE;
      g.beginPath();
      g.moveTo(r * 0.12, -r * 0.19);
      g.lineTo(len * 0.82, -r * 0.11);
      g.lineTo(len + 1.5, 0);
      g.lineTo(len * 0.82, r * 0.11);
      g.lineTo(r * 0.12, r * 0.19);
      g.closePath(); g.fill();
      g.fillStyle = "#C9A24B"; g.fillRect(-r * 0.08, -r * 0.32, r * 0.24, r * 0.64);
      g.fillStyle = CB.Math.shade(look.cloth, -30); g.fillRect(r * 0.02, -r * 0.17, r * 0.16, r * 0.34);
      const bg = g.createLinearGradient(0, -r * 0.16, 0, r * 0.16);
      bg.addColorStop(0, bladeTop); bg.addColorStop(0.5, bladeMid); bg.addColorStop(1, bladeBot);
      g.fillStyle = bg;
      g.beginPath();
      g.moveTo(r * 0.14, -r * 0.16);
      g.lineTo(len * 0.82, -r * 0.09);
      g.lineTo(len, 0);
      g.lineTo(len * 0.82, r * 0.09);
      g.lineTo(r * 0.14, r * 0.16);
      g.closePath(); g.fill();
      g.strokeStyle = "rgba(255,255,255,0.65)"; g.lineWidth = Math.max(0.8, r * 0.035);
      g.beginPath(); g.moveTo(r * 0.18, 0); g.lineTo(len * 0.9, 0); g.stroke();
      g.fillStyle = "rgba(255,255,255,0.5)";
      g.beginPath(); g.ellipse(len * 0.4, -r * 0.05, len * 0.12, r * 0.03, -0.15, 0, CB.TAU); g.fill();
    }
    g.restore();

    if (st.attackP != null && st.attackP > 0.12 && st.attackP < 0.92) {
      const dir = st.dir || 1;
      const trailA = 1 - Math.abs(st.attackP - 0.5) * 2;
      const grad = g.createLinearGradient(cx - r * 1.3, cy, cx + r * 1.3, cy);
      grad.addColorStop(0, "rgba(255,255,255,0)");
      grad.addColorStop(0.5, "rgba(255,255,255," + (0.45 * trailA) + ")");
      grad.addColorStop(1, "rgba(255,255,255,0)");
      g.strokeStyle = grad; g.lineWidth = r * 0.55;
      g.beginPath(); g.arc(cx, cy, r * 1.22, wa - 0.65 * dir, wa, dir < 0); g.stroke();
      g.strokeStyle = "rgba(255,255,255," + (0.25 * trailA) + ")"; g.lineWidth = r * 0.22;
      g.beginPath(); g.arc(cx, cy, r * 1.4, wa - 0.4 * dir, wa, dir < 0); g.stroke();
    }
  }

  function drawSkeletonUnit(g, x, cy, r, facing, look, st) {
    // Fully skeletal rig — bones only, no flesh/skin anywhere. Thin bone
    // "stick" limbs with round joint knobs, an open ribcage over a bare
    // spine, a hollow-socket skull with glowing pinpoint eyes, a small
    // pointed cloth cap, and a rattling jitter on every joint while it
    // moves. Uses the same st flags (bob/flash/attackP/windup/mouthOpen)
    // as the humanoid rig so combat, hit-flash and swing timing are
    // untouched.
    const flash = st.flash;
    const OUTLINE = "rgba(15,12,10,0.6)";
    const BONE_LIT = flash ? "#FFFFFF" : "#F2EEDF";
    const BONE_MID = flash ? "#FFFFFF" : "#D8D2BE";
    const BONE_DARK = flash ? "#FFFFFF" : "#A9A08A";
    const stride = CB.Math.clamp(Math.abs(st.bob || 0) / 2, 0, 1);
    const swing = Math.sin(S.gameClock * 12 + x * 0.01 + CB.Math.y_seed(x, cy)) * stride;
    // bone rattle — tiny high-frequency jitter per limb, stronger while moving
    const rattle = (seed) => (Math.sin(S.gameClock * 34 + seed) * (0.35 + stride * 1.1));

    function jointBone(x0, y0, x1, y1, width, seed) {
      const jx = rattle(seed) * 0.5, jy = rattle(seed + 3) * 0.5;
      g.strokeStyle = OUTLINE; g.lineWidth = Math.max(2.2, width + 1.4); g.lineCap = "round";
      g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1 + jx, y1 + jy); g.stroke();
      const bg = g.createLinearGradient(x0, y0, x1, y1);
      bg.addColorStop(0, BONE_LIT); bg.addColorStop(1, BONE_MID);
      g.strokeStyle = bg; g.lineWidth = Math.max(1.4, width); g.lineCap = "round";
      g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1 + jx, y1 + jy); g.stroke();
      // joint knob
      g.fillStyle = OUTLINE; g.beginPath(); g.arc(x1 + jx, y1 + jy, width * 0.62, 0, CB.TAU); g.fill();
      g.fillStyle = BONE_LIT; g.beginPath(); g.arc(x1 + jx, y1 + jy, width * 0.48, 0, CB.TAU); g.fill();
      return { x: x1 + jx, y: y1 + jy };
    }

    g.save();
    g.translate(x, cy);
    if (st.invulnBlink) g.globalAlpha = 0.45 + Math.abs(Math.sin(performance.now() / 60)) * 0.4;

    // --- legs: femur -> tibia bone chain with alternating stride ---
    [-1, 1].forEach((side) => {
      const ph = swing * side;
      const hip = { x: side * r * 0.24, y: r * 0.42 };
      g.fillStyle = OUTLINE; g.beginPath(); g.arc(hip.x, hip.y, r * 0.16, 0, CB.TAU); g.fill();
      g.fillStyle = BONE_MID; g.beginPath(); g.arc(hip.x, hip.y, r * 0.12, 0, CB.TAU); g.fill();
      const knee = jointBone(hip.x, hip.y, hip.x + ph * r * 0.16, hip.y + r * 0.34, Math.max(2.6, r * 0.16), side * 11);
      const foot = jointBone(knee.x, knee.y, knee.x + ph * r * 0.22, knee.y + r * 0.32 - Math.abs(ph) * r * 0.08, Math.max(2.2, r * 0.13), side * 17);
      // little bone foot
      g.fillStyle = OUTLINE; g.beginPath(); g.ellipse(foot.x + side * r * 0.08, foot.y + r * 0.03, r * 0.16, r * 0.08, 0, 0, CB.TAU); g.fill();
      g.fillStyle = BONE_LIT; g.beginPath(); g.ellipse(foot.x + side * r * 0.07, foot.y + r * 0.02, r * 0.13, r * 0.06, 0, 0, CB.TAU); g.fill();
    });

    // --- pelvis bone ---
    g.fillStyle = OUTLINE; roundRect(g, -r * 0.3, r * 0.28, r * 0.6, r * 0.22, r * 0.1); g.fill();
    g.fillStyle = BONE_MID; roundRect(g, -r * 0.27, r * 0.3, r * 0.54, r * 0.17, r * 0.08); g.fill();

    // --- off-hand arm (no weapon) ---
    const offSide = -Math.sign(Math.cos(facing) || 1);
    const offSway = -swing * 0.6;
    const shoulder0 = { x: offSide * r * 0.46, y: -r * 0.14 };
    const elbow0 = jointBone(shoulder0.x, shoulder0.y, shoulder0.x + offSway * r * 0.22, shoulder0.y + r * 0.24, Math.max(2.4, r * 0.14), offSide * 23 + 40);
    jointBone(elbow0.x, elbow0.y, elbow0.x + offSway * r * 0.18, elbow0.y + r * 0.2, Math.max(2, r * 0.11), offSide * 23 + 60);

    // --- spine ---
    g.strokeStyle = OUTLINE; g.lineWidth = Math.max(2.6, r * 0.14);
    g.beginPath(); g.moveTo(0, r * 0.3); g.lineTo(0, -r * 0.52); g.stroke();
    g.strokeStyle = BONE_MID; g.lineWidth = Math.max(1.6, r * 0.08);
    g.beginPath(); g.moveTo(0, r * 0.3); g.lineTo(0, -r * 0.52); g.stroke();

    // --- ribcage: curved bone slats over the bare spine ---
    for (let rib = 0; rib < 4; rib++) {
      const ry = -r * 0.2 + rib * r * 0.18;
      const w = r * (0.34 - rib * 0.02);
      g.strokeStyle = OUTLINE; g.lineWidth = Math.max(1.8, r * 0.08);
      g.beginPath(); g.moveTo(-w, ry); g.quadraticCurveTo(0, ry + r * 0.11, w, ry); g.stroke();
      g.strokeStyle = BONE_LIT; g.lineWidth = Math.max(1.1, r * 0.05);
      g.beginPath(); g.moveTo(-w, ry); g.quadraticCurveTo(0, ry + r * 0.1, w, ry); g.stroke();
    }
    // sternum
    g.fillStyle = BONE_DARK;
    g.beginPath(); g.ellipse(0, -r * 0.34, r * 0.09, r * 0.16, 0, 0, CB.TAU); g.fill();

    // --- shoulder blades ---
    g.fillStyle = OUTLINE;
    g.beginPath(); g.arc(-r * 0.34, -r * 0.42, r * 0.13, 0, CB.TAU); g.fill();
    g.beginPath(); g.arc(r * 0.34, -r * 0.42, r * 0.13, 0, CB.TAU); g.fill();
    g.fillStyle = BONE_LIT;
    g.beginPath(); g.arc(-r * 0.34, -r * 0.42, r * 0.1, 0, CB.TAU); g.fill();
    g.beginPath(); g.arc(r * 0.34, -r * 0.42, r * 0.1, 0, CB.TAU); g.fill();

    // --- weapon arm (drawn behind or in front depending on angle) ---
    const wa = weaponAngle(facing, st);
    const behind = Math.sin(wa) < -0.2;
    const wShoulder = { x: -offSide * r * 0.46, y: -r * 0.14 };
    const handX = Math.cos(wa) * r * 0.5, handY = Math.sin(wa) * r * 0.5;
    if (behind) drawWeapon(g, 0, 0, wa, look, r, st); // FIX: already inside g.translate(x, cy) — use local origin, not world coords, or the weapon renders double-offset and appears detached/floating
    const wElbow = jointBone(wShoulder.x, wShoulder.y, (wShoulder.x + handX) / 2, (wShoulder.y + handY) / 2, Math.max(2.4, r * 0.14), 71);
    jointBone(wElbow.x, wElbow.y, handX, handY, Math.max(2, r * 0.11), 91);

    // --- skull ---
    const hy0 = -r * 0.72;
    const skullJitter = rattle(5) * 0.3;
    g.save(); g.translate(skullJitter, 0);
    g.fillStyle = OUTLINE; g.beginPath(); g.arc(0, hy0, r * 0.5, 0, CB.TAU); g.fill();
    const skullGrad = g.createRadialGradient(-r * 0.14, hy0 - r * 0.14, r * 0.05, 0, hy0, r * 0.48);
    skullGrad.addColorStop(0, BONE_LIT); skullGrad.addColorStop(1, BONE_MID);
    g.fillStyle = skullGrad; g.beginPath(); g.arc(0, hy0, r * 0.46, 0, CB.TAU); g.fill();
    // cranium dome flattening + jaw
    g.fillStyle = BONE_MID;
    g.beginPath(); g.ellipse(0, hy0 + r * 0.32, r * 0.26, r * 0.16, 0, 0, Math.PI); g.fill();
    g.strokeStyle = OUTLINE; g.lineWidth = Math.max(1, r * 0.03);
    g.beginPath(); g.ellipse(0, hy0 + r * 0.32, r * 0.26, r * 0.16, 0, 0, Math.PI); g.stroke();
    // hollow eye sockets — dark pits with tiny glowing pinpoint eyes
    const ex = Math.cos(facing) * r * 0.1;
    [-1, 1].forEach((side) => {
      g.fillStyle = "#100C08";
      g.beginPath(); g.ellipse(side * r * 0.18 + ex, hy0 - r * 0.04, r * 0.13, r * 0.15, 0, 0, CB.TAU); g.fill();
      const glow = 0.55 + Math.sin(S.gameClock * 5 + side) * 0.25;
      g.fillStyle = "rgba(255,80,40," + glow + ")";
      g.beginPath(); g.arc(side * r * 0.18 + ex * 1.3, hy0 - r * 0.04, r * 0.045, 0, CB.TAU); g.fill();
      g.fillStyle = "rgba(255,80,40,0.28)";
      g.beginPath(); g.arc(side * r * 0.18 + ex * 1.3, hy0 - r * 0.04, r * 0.085, 0, CB.TAU); g.fill();
      g.fillStyle = "rgba(255,140,80,0.95)";
      g.beginPath(); g.arc(side * r * 0.18 + ex * 1.3, hy0 - r * 0.04, r * 0.025, 0, CB.TAU); g.fill();
    });
    // nasal cavity
    g.fillStyle = "#100C08";
    g.beginPath(); g.moveTo(-r * 0.045, hy0 + r * 0.14); g.lineTo(r * 0.045, hy0 + r * 0.14); g.lineTo(0, hy0 + r * 0.24); g.closePath(); g.fill();
    // teeth
    const mouthT = CB.Math.clamp((st.mouthOpen || 0) / 0.3, 0, 1);
    const jawDrop = r * (0.08 + mouthT * 0.16);
    g.strokeStyle = "#100C08"; g.lineWidth = Math.max(0.8, r * 0.03);
    for (let t = -2; t <= 2; t++) {
      g.beginPath(); g.moveTo(t * r * 0.07, hy0 + r * 0.3); g.lineTo(t * r * 0.07, hy0 + r * 0.3 + jawDrop * 0.5 + r * 0.06); g.stroke();
    }
    g.restore();

    // no headwear — bare skull only, per design (cap intentionally removed)

    if (st.attackP != null && st.attackP > 0.3 && st.attackP < 0.75) {
      g.strokeStyle = "rgba(255,255,255,0.5)"; g.lineWidth = Math.max(1.5, r * 0.14);
      g.beginPath(); g.arc(0, r * 0.14, r * 0.95, wa - facing - 1.1, wa - facing + 0.2); g.stroke();
    }
    if (st.hitFlash > 0) {
      g.fillStyle = "rgba(255,255,255," + CB.Math.clamp(st.hitFlash * 6, 0, 0.75) + ")";
      g.beginPath(); g.arc(0, 0, r * 0.95, 0, CB.TAU); g.fill();
    }
    g.restore();

    if (!behind) drawWeapon(g, x, cy, wa, look, r, st);
  }

  function drawCharacter(g, x, y, r, facing, look, st) {
    // Upgraded "Supercell-style" hero silhouette: bold black outlines, thick
    // capsule arms/legs with a real walk cycle, a breathing torso, a
    // blinking/expressive face and an optional flowing cape — all driven by
    // the SAME state flags the engine already produces, so no gameplay,
    // timing, or call-site code needed to change.
    st = st || {};
    const spr = look && look.sprite ? SPRITE_CACHE[look.sprite] : null;
    if (spr && spr.complete && spr.naturalWidth > 0) {
      drawRiggedSprite(g, spr, x, y, r, facing, look, st);
      return;
    }
    const bob = st.bob || 0;
    const cy = y + bob;
    const flash = st.flash;
    const OUTLINE = "rgba(18,12,8,0.55)";

    if (st.rage) { g.fillStyle = "rgba(255,107,90,0.20)"; g.beginPath(); g.arc(x, cy, r * 1.55, 0, CB.TAU); g.fill(); }
    if (st.shield) {
      g.strokeStyle = "rgba(90,200,250,0.85)"; g.lineWidth = 2.5;
      g.beginPath(); g.arc(x, cy, r * 1.4 + Math.sin(S.gameClock * 5) * 1.5, 0, CB.TAU); g.stroke();
    }

    // ground shadow (slightly wider/softer for a more grounded feel)
    g.fillStyle = "rgba(0,0,0,0.26)";
    g.beginPath(); g.ellipse(x, y + r * 0.86, r * 0.82, r * 0.32, 0, 0, CB.TAU); g.fill();

    if (look.skeletal) { drawSkeletonUnit(g, x, cy, r, facing, look, st); return; }

    if (look.mount) {
      // hog: chunky brown body, snorting snout with tusks, floppy ear,
      // curly tail and a bouncing gait synced to the rider's stride.
      const hogBounce = Math.sin(S.gameClock * 12 + x * 0.01) * (st.bob ? Math.abs(st.bob) * 0.5 : 0);
      g.fillStyle = OUTLINE; roundRect(g, x - r * 0.97, cy + r * 0.08 + hogBounce, r * 1.94, r * 0.84, r * 0.36); g.fill();
      const mg = g.createLinearGradient(0, cy + r * 0.1, 0, cy + r * 0.9);
      mg.addColorStop(0, "#9A6B3E"); mg.addColorStop(1, "#5A3A1E");
      g.fillStyle = mg; roundRect(g, x - r * 0.95, cy + r * 0.1 + hogBounce, r * 1.9, r * 0.8, r * 0.35); g.fill();
      g.fillStyle = "rgba(255,255,255,0.12)"; roundRect(g, x - r * 0.9, cy + r * 0.14 + hogBounce, r * 1.6, r * 0.2, r * 0.1); g.fill();
      const snoutX = x + Math.cos(facing) * r * 1.0, snoutY = cy + r * 0.42 + hogBounce;
      g.fillStyle = CB.Math.shade("#5A3A1E", -10);
      g.beginPath(); g.ellipse(x - Math.cos(facing) * r * 0.55, cy - r * 0.1 + hogBounce, r * 0.24, r * 0.34, facing + 0.6, 0, CB.TAU); g.fill();
      g.fillStyle = "#3A2414"; g.beginPath(); g.arc(snoutX, snoutY, r * 0.28, 0, CB.TAU); g.fill();
      g.fillStyle = "#2A1810";
      g.beginPath(); g.ellipse(snoutX + Math.cos(facing) * r * 0.14, snoutY, r * 0.09, r * 0.06, facing, 0, CB.TAU); g.fill();
      g.fillStyle = "#F4EEDD";
      [-1, 1].forEach((side) => {
        const tux = snoutX + Math.cos(facing) * r * 0.1 - Math.sin(facing) * side * r * 0.2;
        const tuy = snoutY + Math.sin(facing) * r * 0.1 + Math.cos(facing) * side * r * 0.2;
        g.beginPath();
        g.moveTo(tux, tuy);
        g.quadraticCurveTo(tux + Math.cos(facing) * r * 0.18, tuy - r * 0.14, tux + Math.cos(facing) * r * 0.24, tuy - r * 0.02);
        g.quadraticCurveTo(tux + Math.cos(facing) * r * 0.12, tuy + r * 0.02, tux, tuy);
        g.closePath(); g.fill();
      });
      const tailBase = x - Math.cos(facing) * r * 0.95, tailY = cy + r * 0.3 + hogBounce;
      g.strokeStyle = "#5A3A1E"; g.lineWidth = Math.max(2, r * 0.09); g.lineCap = "round";
      g.beginPath(); g.arc(tailBase - Math.cos(facing) * r * 0.1, tailY - r * 0.1, r * 0.14, 0, CB.TAU * 0.75); g.stroke();
    }

    const wa = weaponAngle(facing, st);
    const behind = Math.sin(wa) < -0.2;
    if (behind) drawWeapon(g, x, cy, wa, look, r, st);

    // walk-cycle phase driven straight off the existing bob wobble so no new
    // per-entity state is required — swing amplitude scales with |bob|.
    const stride = CB.Math.clamp(Math.abs(bob) / 2, 0, 1);
    const swing = Math.sin(S.gameClock * 12 + x * 0.01 + y * 0.01) * stride;
    const breathe = 1 + Math.sin(S.gameClock * 2.6 + x * 0.02) * 0.015;

    g.save();
    g.translate(x, cy);

    if (st.invulnBlink) g.globalAlpha = 0.45 + Math.abs(Math.sin(performance.now() / 60)) * 0.4;

    // --- legs: thigh + calf capsules with alternating stride ---
    const legCol = flash ? "#FFFFFF" : CB.Math.shade(look.cloth, -34);
    const legColLit = flash ? "#FFFFFF" : CB.Math.shade(look.cloth, -18);
    [-1, 1].forEach((side) => {
      const ph = swing * side;
      const hipX = side * r * 0.3, hipY = r * 0.5;
      const footX = hipX + ph * r * 0.22, footY = r * 0.98 - Math.abs(ph) * r * 0.12;
      g.strokeStyle = OUTLINE; g.lineWidth = Math.max(3.2, r * 0.34); g.lineCap = "round";
      g.beginPath(); g.moveTo(hipX, hipY); g.lineTo(footX, footY); g.stroke();
      g.strokeStyle = side < 0 ? legCol : legColLit; g.lineWidth = Math.max(2.4, r * 0.26); g.lineCap = "round";
      g.beginPath(); g.moveTo(hipX, hipY); g.lineTo(footX, footY); g.stroke();
      // boot
      g.fillStyle = CB.Math.shade(look.cloth, -46);
      g.beginPath(); g.ellipse(footX, footY + r * 0.05, r * 0.2, r * 0.14, 0, 0, CB.TAU); g.fill();
    });

    // --- off-hand (non-weapon) arm — swings opposite the legs, or raises a
    // detailed heater-shield while blocking. Two-handed fighters (e.g. the
    // Giant) already render BOTH hands as part of their weapon rig below, so
    // this generic off-hand is skipped for them — otherwise a third arm
    // would appear alongside the two-fisted weapon rig. ---
    const offSide = -Math.sign(Math.cos(facing) || 1);
    const offSway = -swing * 0.6;
    const offShoulderX = offSide * r * 0.52, offShoulderY = -r * 0.18;
    const offHandX = offShoulderX + offSway * r * 0.3, offHandY = r * 0.36 + Math.abs(offSway) * r * 0.06;
    const armGrad = CB.Math.shade(look.skin, -10);
    if (!look.twoHanded) {
      g.strokeStyle = OUTLINE; g.lineWidth = Math.max(3.4, r * 0.3); g.lineCap = "round";
      g.beginPath(); g.moveTo(offShoulderX, offShoulderY); g.lineTo(offHandX, offHandY); g.stroke();
      g.strokeStyle = flash ? "#FFFFFF" : armGrad; g.lineWidth = Math.max(2.4, r * 0.22); g.lineCap = "round";
      g.beginPath(); g.moveTo(offShoulderX, offShoulderY); g.lineTo(offHandX, offHandY); g.stroke();
      if (st.blocking) {
        drawShieldIcon(g, offHandX, offHandY, r * 0.42);
      } else {
        g.fillStyle = flash ? "#FFFFFF" : CB.Math.shade(look.skin, -8);
        g.beginPath(); g.arc(offHandX, offHandY, r * 0.16, 0, CB.TAU); g.fill();
      }
    }

    // --- cape for royalty (billows behind, away from facing) ---
    if (look.crown) {
      const capeBack = facing + Math.PI;
      const flutter = Math.sin(S.gameClock * 5) * 0.18;
      const cx1 = Math.cos(capeBack + 0.35 + flutter) * r * 0.9, cy1 = r * 0.1 + Math.sin(capeBack + 0.35) * r * 0.3;
      const cx2 = Math.cos(capeBack - 0.35 - flutter) * r * 0.9, cy2 = r * 0.1 + Math.sin(capeBack - 0.35) * r * 0.3;
      g.fillStyle = CB.Math.shade(look.cloth, -30);
      g.beginPath();
      g.moveTo(-r * 0.4, -r * 0.1);
      g.quadraticCurveTo(cx1, r * 0.9 + cy1 * 0.3, 0, r * 1.15);
      g.quadraticCurveTo(cx2, r * 0.9 + cy2 * 0.3, r * 0.4, -r * 0.1);
      g.closePath(); g.fill();
    }

    // round cartoon torso with gradient shading + subtle breathing scale
    g.save();
    g.scale(breathe, breathe);
    g.strokeStyle = OUTLINE; g.lineWidth = Math.max(2, r * 0.1);
    g.beginPath(); g.ellipse(0, r * 0.14, r * 0.67, r * 0.73, 0, 0, CB.TAU); g.stroke();
    const bg2 = g.createLinearGradient(0, -r * 0.6, 0, r * 0.75);
    bg2.addColorStop(0, flash ? "#FFFFFF" : CB.Math.shade(look.cloth, 22));
    bg2.addColorStop(0.6, flash ? "#FFFFFF" : look.cloth);
    bg2.addColorStop(1, flash ? "#FFFFFF" : CB.Math.shade(look.cloth, -18));
    g.fillStyle = bg2;
    g.beginPath(); g.ellipse(0, r * 0.14, r * 0.66, r * 0.72, 0, 0, CB.TAU); g.fill();
    // chest highlight
    g.fillStyle = "rgba(255,255,255,0.18)";
    g.beginPath(); g.ellipse(-r * 0.2, -r * 0.05, r * 0.22, r * 0.32, -0.3, 0, CB.TAU); g.fill();
    if (look.skeletal) {
      // exposed ribcage — curved bone slats over the torso
      g.strokeStyle = "rgba(80,80,80,0.55)"; g.lineWidth = Math.max(1.2, r * 0.045);
      for (let rib = 0; rib < 4; rib++) {
        const ry = -r * 0.28 + rib * r * 0.22;
        g.beginPath(); g.moveTo(-r * 0.42, ry); g.quadraticCurveTo(0, ry + r * 0.12, r * 0.42, ry); g.stroke();
      }
      g.strokeStyle = "rgba(120,120,120,0.45)"; g.lineWidth = Math.max(1, r * 0.03);
      g.beginPath(); g.moveTo(0, -r * 0.32); g.lineTo(0, r * 0.5); g.stroke();
    }
    g.restore();

    // shoulder pads
    g.fillStyle = OUTLINE;
    g.beginPath(); g.arc(-r * 0.5, -r * 0.16, r * 0.24, 0, CB.TAU); g.fill();
    g.beginPath(); g.arc(r * 0.5, -r * 0.16, r * 0.24, 0, CB.TAU); g.fill();
    const padCol = CB.Math.shade(look.cloth, -36);
    g.fillStyle = flash ? "#FFFFFF" : padCol;
    g.beginPath(); g.arc(-r * 0.5, -r * 0.16, r * 0.2, 0, CB.TAU); g.fill();
    g.beginPath(); g.arc(r * 0.5, -r * 0.16, r * 0.2, 0, CB.TAU); g.fill();

    // belt
    g.fillStyle = CB.Math.shade(look.cloth, -38);
    g.fillRect(-r * 0.62, r * 0.42, r * 1.24, r * 0.2);
    g.fillStyle = look.cloth2 || look.hair;
    g.fillRect(-r * 0.14, r * 0.4, r * 0.28, r * 0.24);
    g.strokeStyle = "rgba(0,0,0,0.3)"; g.lineWidth = 1; g.strokeRect(-r * 0.14, r * 0.4, r * 0.28, r * 0.24);

    // head — round with facing-tracked eyes + periodic blink
    const hy0 = -r * 0.68;
    g.fillStyle = OUTLINE; g.beginPath(); g.arc(0, hy0, r * 0.54, 0, CB.TAU); g.fill();
    const skinGrad = g.createRadialGradient(-r * 0.15, hy0 - r * 0.15, r * 0.05, 0, hy0, r * 0.52);
    skinGrad.addColorStop(0, flash ? "#FFFFFF" : CB.Math.shade(look.skin, 16));
    skinGrad.addColorStop(1, flash ? "#FFFFFF" : CB.Math.shade(look.skin, -10));
    g.fillStyle = skinGrad;
    g.beginPath(); g.arc(0, hy0, r * 0.52, 0, CB.TAU); g.fill();

    const ex = Math.cos(facing) * r * 0.15, ey = Math.sin(facing) * r * 0.1;
    const blinkPhase = (S.gameClock * 0.6 + x * 0.13 + y * 0.07) % 3.4;
    const blink = blinkPhase > 3.2 ? CB.Math.clamp((blinkPhase - 3.2) / 0.1, 0, 1) : 0;
    const eyeH = r * 0.08 * (1 - blink);
    if (look.skeletal) {
      g.fillStyle = "#1A1A1A";
      g.beginPath(); g.ellipse(-r * 0.17 + ex, hy0 - r * 0.05 + ey, r * 0.11, r * 0.13, 0, 0, CB.TAU); g.fill();
      g.beginPath(); g.ellipse(r * 0.17 + ex, hy0 - r * 0.05 + ey, r * 0.11, r * 0.13, 0, 0, CB.TAU); g.fill();
      const glow = 0.6 + Math.sin(S.gameClock * 8 + x) * 0.3;
      g.fillStyle = "rgba(140,255,220," + glow + ")";
      g.beginPath(); g.arc(-r * 0.17 + ex, hy0 - r * 0.03 + ey, r * 0.045, 0, CB.TAU); g.fill();
      g.beginPath(); g.arc(r * 0.17 + ex, hy0 - r * 0.03 + ey, r * 0.045, 0, CB.TAU); g.fill();
    } else {
      g.fillStyle = look.helm ? "#7CF2FF" : "#22160A";
      g.beginPath(); g.ellipse(-r * 0.17 + ex, hy0 - r * 0.05 + ey, r * 0.08, Math.max(0.4, eyeH), 0, 0, CB.TAU); g.fill();
      g.beginPath(); g.ellipse(r * 0.17 + ex, hy0 - r * 0.05 + ey, r * 0.08, Math.max(0.4, eyeH), 0, 0, CB.TAU); g.fill();
    }
    if (!look.helm && !look.skeletal && blink < 0.5) {
      g.fillStyle = "rgba(255,255,255,0.7)";
      g.beginPath(); g.arc(-r * 0.19 + ex, hy0 - r * 0.08 + ey, r * 0.02, 0, CB.TAU); g.fill();
      g.beginPath(); g.arc(r * 0.15 + ex, hy0 - r * 0.08 + ey, r * 0.02, 0, CB.TAU); g.fill();
    }
    // angry brows
    g.strokeStyle = "#22160A"; g.lineWidth = Math.max(0.8, r * 0.055); g.lineCap = "round";
    g.beginPath();
    g.moveTo(-r * 0.32 + ex, hy0 - r * 0.24 + ey); g.lineTo(-r * 0.08 + ex, hy0 - r * 0.15 + ey);
    g.moveTo(r * 0.32 + ex, hy0 - r * 0.24 + ey); g.lineTo(r * 0.08 + ex, hy0 - r * 0.15 + ey);
    g.stroke();

    // cheek shading for depth
    g.fillStyle = "rgba(0,0,0,0.08)";
    g.beginPath(); g.ellipse(r * 0.28, hy0 + r * 0.18, r * 0.12, r * 0.08, 0, 0, CB.TAU); g.fill();

    // mouth — small closed line normally, opens into a shout/gasp shape on
    // hit or kill reactions (driven by st.mouthOpen, 0..1, set on damage/kill)
    const mouthT = CB.Math.clamp((st.mouthOpen || 0) / 0.3, 0, 1);
    const my = hy0 + r * 0.24 + ey * 0.4;
    if (mouthT > 0.02) {
      const mw = r * (0.14 + 0.1 * mouthT), mh = r * (0.05 + 0.22 * mouthT);
      g.fillStyle = "#5A1A14";
      g.beginPath(); g.ellipse(ex * 0.6, my, mw, mh, 0, 0, CB.TAU); g.fill();
      g.fillStyle = "#FF6B78";
      g.beginPath(); g.ellipse(ex * 0.6, my + mh * 0.35, mw * 0.6, mh * 0.4, 0, 0, CB.TAU); g.fill();
    } else {
      g.strokeStyle = "#22160A"; g.lineWidth = Math.max(0.8, r * 0.05);
      g.beginPath(); g.moveTo(ex * 0.6 - r * 0.13, my); g.lineTo(ex * 0.6 + r * 0.13, my); g.stroke();
    }

    // headwear: hood > helm > spiky hair, exactly per-champion as before
    if (look.hood) {
      g.fillStyle = OUTLINE;
      g.beginPath(); g.arc(0, hy0 - r * 0.05, r * 0.63, Math.PI * 0.8, Math.PI * 2.2); g.fill();
      const hoodGrad = g.createLinearGradient(0, hy0 - r * 0.7, 0, hy0 + r * 0.1);
      hoodGrad.addColorStop(0, CB.Math.shade(look.cloth, 12)); hoodGrad.addColorStop(1, CB.Math.shade(look.cloth, -18));
      g.fillStyle = hoodGrad;
      g.beginPath(); g.arc(0, hy0 - r * 0.05, r * 0.6, Math.PI * 0.82, Math.PI * 2.18); g.fill();
    } else if (look.helm) {
      g.fillStyle = OUTLINE;
      g.beginPath(); g.arc(0, hy0 - r * 0.06, r * 0.57, Math.PI, CB.TAU); g.fill();
      g.fillRect(-r * 0.57, hy0 - r * 0.12, r * 1.14, r * 0.17);
      const hg = g.createLinearGradient(0, hy0 - r * 0.58, 0, hy0);
      hg.addColorStop(0, "#F0F4F8"); hg.addColorStop(0.5, "#C4CCD6"); hg.addColorStop(1, CB.Math.shade(look.helm, -14));
      g.fillStyle = hg;
      g.beginPath(); g.arc(0, hy0 - r * 0.06, r * 0.54, Math.PI, CB.TAU); g.fill();
      g.fillRect(-r * 0.54, hy0 - r * 0.1, r * 1.08, r * 0.14);
      g.fillStyle = "rgba(255,255,255,0.5)";
      g.beginPath(); g.arc(-r * 0.2, hy0 - r * 0.32, r * 0.09, 0, CB.TAU); g.fill();
    } else {
      g.fillStyle = OUTLINE;
      g.beginPath(); g.arc(0, hy0 - r * 0.16, r * 0.53, Math.PI * 1.02, Math.PI * 1.98); g.fill();
      const hairGrad = g.createLinearGradient(0, hy0 - r * 0.7, 0, hy0);
      hairGrad.addColorStop(0, CB.Math.shade(look.hair, 18)); hairGrad.addColorStop(1, CB.Math.shade(look.hair, -14));
      g.fillStyle = hairGrad;
      g.beginPath(); g.arc(0, hy0 - r * 0.16, r * 0.5, Math.PI * 1.05, Math.PI * 1.95); g.fill();
      g.beginPath(); g.ellipse(0, hy0 - r * 0.38, r * 0.46, r * 0.26, 0, 0, CB.TAU); g.fill();
      // spiky fringe
      g.beginPath();
      g.moveTo(-r * 0.43, hy0 - r * 0.28);
      g.lineTo(-r * 0.28, hy0 - r * 0.66);
      g.lineTo(-r * 0.14, hy0 - r * 0.34);
      g.lineTo(0, hy0 - r * 0.72);
      g.lineTo(r * 0.14, hy0 - r * 0.34);
      g.lineTo(r * 0.28, hy0 - r * 0.66);
      g.lineTo(r * 0.43, hy0 - r * 0.28);
      g.closePath(); g.fill();
      g.fillStyle = "rgba(255,255,255,0.22)";
      g.beginPath(); g.ellipse(-r * 0.14, hy0 - r * 0.42, r * 0.14, r * 0.08, -0.3, 0, CB.TAU); g.fill();

      if (look.ponytail) {
        // side-swept ponytail with a soft sway synced to the walk cycle
        const pSide = Math.sign(Math.cos(facing) || 1) * -1;
        const pBaseX = pSide * r * 0.4, pBaseY = hy0 - r * 0.3;
        const sway = Math.sin(S.gameClock * 4 + x * 0.02) * r * 0.14;
        const pTipX = pBaseX + pSide * r * 0.36 + sway, pTipY = pBaseY + r * 0.85;
        const pMidX = pBaseX + pSide * r * 0.5 + sway * 0.6, pMidY = pBaseY + r * 0.4;
        g.strokeStyle = OUTLINE; g.lineWidth = Math.max(3, r * 0.24); g.lineCap = "round";
        g.beginPath(); g.moveTo(pBaseX, pBaseY); g.quadraticCurveTo(pMidX, pMidY, pTipX, pTipY); g.stroke();
        const tailGrad = g.createLinearGradient(pBaseX, pBaseY, pTipX, pTipY);
        tailGrad.addColorStop(0, CB.Math.shade(look.hair, 16)); tailGrad.addColorStop(1, CB.Math.shade(look.hair, -12));
        g.strokeStyle = tailGrad; g.lineWidth = Math.max(2.2, r * 0.17); g.lineCap = "round";
        g.beginPath(); g.moveTo(pBaseX, pBaseY); g.quadraticCurveTo(pMidX, pMidY, pTipX, pTipY); g.stroke();
        g.fillStyle = look.cloth2 || look.cloth;
        g.beginPath(); g.arc(pBaseX, pBaseY, r * 0.09, 0, CB.TAU); g.fill();
      }
    }

    if (look.horns) {
      // Realistic curved armored horns anchored into steel helmet sockets
      [-1, 1].forEach((side) => {
        const bx = side * r * 0.48, by = hy0 - r * 0.18;
        const c1x = side * r * 0.76, c1y = hy0 - r * 0.36;
        const c2x = side * r * 0.74, c2y = hy0 - r * 0.68;
        const tx = side * r * 0.44, ty = hy0 - r * 0.86;
        const ix = side * r * 0.56, iy = hy0 - r * 0.50;

        // Dark outer outline
        g.fillStyle = OUTLINE;
        g.beginPath();
        g.moveTo(bx - side * r * 0.09, by + r * 0.09);
        g.bezierCurveTo(c1x + side * r * 0.08, c1y, c2x + side * r * 0.06, c2y, tx, ty - r * 0.03);
        g.quadraticCurveTo(ix - side * r * 0.06, iy, bx + side * r * 0.11, by + r * 0.16);
        g.closePath();
        g.fill();

        // Shaded 3D metallic horn body
        const hg = g.createLinearGradient(bx, by, tx, ty);
        hg.addColorStop(0, "#2B2D42");
        hg.addColorStop(0.38, "#5F6B9E");
        hg.addColorStop(0.75, "#A9B6E8");
        hg.addColorStop(1, "#EEF4FF");
        g.fillStyle = hg;
        g.beginPath();
        g.moveTo(bx - side * r * 0.06, by + r * 0.07);
        g.bezierCurveTo(c1x + side * r * 0.04, c1y, c2x + side * r * 0.03, c2y, tx, ty);
        g.quadraticCurveTo(ix - side * r * 0.03, iy + r * 0.02, bx + side * r * 0.08, by + r * 0.13);
        g.closePath();
        g.fill();

        // Subtle curved ridge lines for organic horn texture
        g.strokeStyle = "rgba(18, 20, 34, 0.38)";
        g.lineWidth = Math.max(0.8, r * 0.035);
        g.beginPath();
        g.moveTo(bx + side * r * 0.08, by + r * 0.02);
        g.quadraticCurveTo(bx + side * r * 0.16, by - r * 0.04, bx + side * r * 0.03, by - r * 0.07);
        g.moveTo(bx + side * r * 0.16, by - r * 0.13);
        g.quadraticCurveTo(bx + side * r * 0.22, by - r * 0.18, bx + side * r * 0.11, by - r * 0.21);
        g.stroke();

        // Specular outer edge highlight
        g.strokeStyle = "rgba(255, 255, 255, 0.55)";
        g.lineWidth = Math.max(0.9, r * 0.04);
        g.lineCap = "round";
        g.beginPath();
        g.moveTo(bx + side * r * 0.05, by + r * 0.03);
        g.bezierCurveTo(c1x, c1y, c2x, c2y + r * 0.04, tx + side * r * 0.02, ty + r * 0.04);
        g.stroke();

        // Steel base socket collar
        g.fillStyle = "#3E4462";
        g.strokeStyle = OUTLINE;
        g.lineWidth = Math.max(1, r * 0.04);
        g.beginPath();
        g.ellipse(bx + side * r * 0.01, by + r * 0.08, r * 0.13, r * 0.075, side * 0.45, 0, CB.TAU);
        g.fill();
        g.stroke();
      });
    }

    if (look.horns && (st.attackP != null || st.windup)) {
      g.strokeStyle = "rgba(190,230,255,0.85)"; g.lineWidth = Math.max(1, r * 0.035);
      for (let s = 0; s < 3; s++) {
        const sa = CB.Math.rand(0, CB.TAU), sr0 = r * CB.Math.rand(0.5, 0.8), sr1 = sr0 + r * CB.Math.rand(0.15, 0.3);
        const jx = Math.cos(sa) * sr1 + CB.Math.rand(-r * 0.1, r * 0.1), jy = Math.sin(sa) * sr1 * 0.7 + CB.Math.rand(-r * 0.1, r * 0.1);
        g.beginPath(); g.moveTo(Math.cos(sa) * sr0, Math.sin(sa) * sr0 * 0.7); g.lineTo(jx, jy); g.stroke();
      }
    }

    if (look.crown) {
      const cyy = hy0 - r * 0.8;
      g.fillStyle = OUTLINE;
      g.beginPath();
      g.moveTo(-r * 0.42, cyy + r * 0.22); g.lineTo(-r * 0.42, cyy - r * 0.02); g.lineTo(-r * 0.2, cyy + r * 0.16);
      g.lineTo(0, cyy - r * 0.08); g.lineTo(r * 0.2, cyy + r * 0.16); g.lineTo(r * 0.42, cyy - r * 0.02);
      g.lineTo(r * 0.42, cyy + r * 0.22); g.closePath(); g.fill();
      const crownGrad = g.createLinearGradient(0, cyy - r * 0.1, 0, cyy + r * 0.2);
      crownGrad.addColorStop(0, "#FFEC9E"); crownGrad.addColorStop(1, "#E8A800");
      g.fillStyle = crownGrad;
      g.beginPath();
      g.moveTo(-r * 0.4, cyy + r * 0.2); g.lineTo(-r * 0.4, cyy); g.lineTo(-r * 0.2, cyy + r * 0.14);
      g.lineTo(0, cyy - r * 0.06); g.lineTo(r * 0.2, cyy + r * 0.14); g.lineTo(r * 0.4, cyy);
      g.lineTo(r * 0.4, cyy + r * 0.2); g.closePath(); g.fill();
      g.fillStyle = "#FF3C6E";
      g.beginPath(); g.arc(0, cyy + r * 0.08, r * 0.06, 0, CB.TAU); g.fill();
    }

    // strike motion trail while mid-swing
    if (st.attackP != null && st.attackP > 0.3 && st.attackP < 0.75) {
      g.strokeStyle = "rgba(255,255,255,0.5)"; g.lineWidth = Math.max(1.5, r * 0.14);
      g.beginPath(); g.arc(0, r * 0.14, r * 0.95, wa - facing - 1.1, wa - facing + 0.2); g.stroke();
    }

    // hit flash pulse
    if (st.hitFlash > 0) {
      g.fillStyle = "rgba(255,255,255," + CB.Math.clamp(st.hitFlash * 6, 0, 0.75) + ")";
      g.beginPath(); g.arc(0, 0, r * 0.95, 0, CB.TAU); g.fill();
    }

    g.restore();

    if (!behind) drawWeapon(g, x, cy, wa, look, r, st);

    if (st.blocking) {
      const sx = x + Math.cos(facing) * r * 0.7, sy = cy + Math.sin(facing) * r * 0.7;
      g.fillStyle = "#5AC8FA"; g.strokeStyle = "#2A6E8A"; g.lineWidth = 2;
      g.beginPath(); g.ellipse(sx, sy, r * 0.5, r * 0.62, facing, 0, CB.TAU); g.fill(); g.stroke();
    }
  }

  function enemyDrawState(e) {
    const st = { dir: 1, flash: e.hitFlash > 0, mouthOpen: e.mouthOpen };
    st.bob = (e.state === "seek" || e.state === "strafe") ? Math.sin(e.st * 12) * 2 : 0;
    if (e.def.flying) st.bob = Math.sin(S.gameClock * 3 + e.x * 0.02) * 3.4 + (st.bob || 0) * 0.4;
    if (e.state === "windup") { st.windup = true; st.windupT = e.def.windup ? CB.Math.clamp(e.st / e.def.windup, 0, 1) : 0; }
    else if (e.state === "swingWindup") { st.windup = true; st.windupT = e.def.windup ? CB.Math.clamp(e.st / (e.def.windup * 0.6), 0, 1) : 0; }
    else if (e.state === "recover") st.recover = true;
    st.slamT = e.slamT > 0 ? e.slamT / 0.3 : 0;
    return st;
  }
  function drawEnemyUnit(g, e) {
    if (e.emerging) {
      // slides up out of the ground: starts fully below-grade and rises
      // into place while fading in, timed to the magic-circle VFX
      const rt = CB.Math.clamp(1 - e.emergeT / e.emergeDur, 0, 1);
      const riseY = e.y + (1 - rt) * (e.r * 2.1);
      g.save();
      g.globalAlpha = CB.Math.clamp(rt * 1.3, 0, 1);
      g.beginPath();
      g.rect(e.x - e.r * 1.8, e.y - e.r * 2.6, e.r * 3.6, e.r * 2.6 + 2);
      g.clip();
      drawCharacter(g, e.x, riseY, e.r, e.facing, e.def.look, enemyDrawState(e));
      g.restore();
      return;
    }
    if (!e.entered) {
      // Still walking in from an off-screen edge spawn point: clip strictly
      // to the visible playfield so no stray weapon/limb (which can extend
      // beyond the body's radius during windup/attack poses) is ever
      // rendered floating outside the canvas before the unit is on-screen.
      g.save();
      g.beginPath();
      g.rect(0, 0, S.W, S.H);
      g.clip();
      drawCharacter(g, e.x, e.y, e.r, e.facing, e.def.look, enemyDrawState(e));
      g.restore();
    } else {
      drawCharacter(g, e.x, e.y, e.r, e.facing, e.def.look, enemyDrawState(e));
    }
    if (e.hp < e.maxHp) {
      const w = e.r * 1.7, x = e.x - w / 2, y = e.y - e.r - 12;
      g.fillStyle = "rgba(0,0,0,0.55)"; g.fillRect(x - 1, y - 1, w + 2, 5);
      g.fillStyle = "#FF6B5A"; g.fillRect(x, y, w * CB.Math.clamp(e.hp / e.maxHp, 0, 1), 3);
    }
  }
  function drawPlayerUnit(g) {
    const jumpH = player.jumpHeight || 0;
    const st = {
      dir: player.swingDir,
      bob: player.moving ? Math.sin(S.gameClock * 12) * 2 : 0,
      flash: player.invuln > 0 && Math.floor(S.gameClock * 20) % 2 === 0,
      blocking: player.blocking,
      rage: player.rageTimer > 0,
      shield: player.shieldTimer > 0,
      mouthOpen: player.mouthOpen,
      jumpH,
      slamT: player.slamT > 0 ? player.slamT / 0.3 : 0,
    };
    if (player.attack && !player.attack.ranged) {
      st.attackP = CB.Math.clamp(player.attack.t / player.attack.dur, 0, 1);
      st.arc = player.attack.hybridSwing ? CB.RANGED_SWING_ARC : (player.arc >= CB.TAU - 0.01 ? Math.PI * 1.6 : player.arc);
      st.dir = player.attack.dir;
    }
    drawCharacter(g, player.x, player.y - jumpH, player.r, player.facing, CB.Storage.heroDef().look, st);
  }
  function drawBoss(g, b) {
    // every boss carries a dark, slowly-churning ground aura so it always
    // reads as dangerous — brighter and wider once enraged.
    const auraPulse = 1 + Math.sin(S.gameClock * 2.4) * 0.06;
    const jumpH = b.jumpHeight || 0;
    // ground shadow stays pinned to the boss's true (x,y) and shrinks the
    // higher it gets, selling the leap; the body itself is drawn lifted.
    const shadowScale = 1 - CB.Math.clamp(jumpH / 260, 0, 0.6);
    g.fillStyle = "rgba(10,4,4,0.28)";
    g.beginPath(); g.ellipse(b.x, b.y + b.r * 0.6, b.r * 1.5 * auraPulse * shadowScale, b.r * 0.5 * auraPulse * shadowScale, 0, 0, CB.TAU); g.fill();
    if (b.enraged) { g.fillStyle = "rgba(255,60,40,0.18)"; g.beginPath(); g.arc(b.x, b.y - jumpH, b.r * 1.4 * auraPulse, 0, CB.TAU); g.fill(); }
    if (b.state !== "intro" && !b.dead && CB.Math.chance60(0.045, S._lastDt || 1 / 60)) {
      CB.Arena.spawnParticles(b.x + CB.Math.rand(-b.r * 0.6, b.r * 0.6), b.y - jumpH + CB.Math.rand(-b.r * 0.4, b.r * 0.4), b.enraged ? "#FF6B3C" : "rgba(60,50,50,0.7)", 1, 10, 30);
    }
    const st = { dir: 1, flash: b.hitFlash > 0, mouthOpen: b.mouthOpen };
    if (b.state === "telegraph" && b.atk && b.atk.type === "charge") st.windup = true;
    if (b.state === "telegraph" && b.atk && b.atk.type === "smash" && b.look.twoHanded) {
      // weapon raised overhead for the whole flight, then slams down on
      // the landing frame via st.slamT below — matches the leap timing.
      st.windup = true; st.windupT = CB.Math.clamp(b.st / b.atk.tele, 0, 1);
    }
    st.slamT = b.slamT > 0 ? b.slamT / 0.3 : 0;
    drawCharacter(g, b.x, b.y - jumpH, b.r, b.facing, b.look, st);

    if (!b.dead) {
      const bw = Math.max(88, b.r * 2.2);
      const bh = 8;
      const bx = CB.Math.clamp(b.x - bw / 2, 10, S.W - bw - 10);
      const by = Math.max(58, b.y - jumpH - b.r * 1.48 - 18);
      const pct = CB.Math.clamp(b.hp / b.maxHp, 0, 1);

      g.save();
      g.font = "800 10px 'Poppins', sans-serif";
      g.textAlign = "center";
      g.textBaseline = "bottom";
      g.lineWidth = 3;
      g.strokeStyle = "rgba(0,0,0,0.85)";
      g.strokeText(b.name, bx + bw / 2, by - 3);
      g.fillStyle = b.enraged ? "#FF8A7A" : "#FFE28A";
      g.fillText(b.name, bx + bw / 2, by - 3);

      g.fillStyle = "rgba(0,0,0,0.72)";
      roundRect(g, bx - 2, by - 2, bw + 4, bh + 4, 5);
      g.fill();
      g.strokeStyle = "rgba(255,211,77,0.55)";
      g.lineWidth = 1;
      g.stroke();

      if (pct > 0) {
        g.fillStyle = b.enraged ? "#FF3C28" : "#E03A2F";
        roundRect(g, bx, by, Math.max(4, bw * pct), bh, 3.5);
        g.fill();
        g.fillStyle = "rgba(255,255,255,0.28)";
        roundRect(g, bx, by, Math.max(4, bw * pct), bh * 0.42, 2.5);
        g.fill();
      }
      g.restore();
    }
  }

  function drawTelegraphs(g) {
    for (const t of S.telegraphs) {
      const p = t.t / t.dur;
      g.strokeStyle = t.color; g.globalAlpha = 0.5 + 0.3 * Math.sin(t.t * 20); g.lineWidth = 3;
      g.beginPath(); g.arc(t.x, t.y, t.r, 0, CB.TAU); g.stroke();
      g.fillStyle = t.color; g.globalAlpha = 0.12 * p;
      g.beginPath(); g.arc(t.x, t.y, t.r * p, 0, CB.TAU); g.fill();
      g.globalAlpha = 1;
    }
  }
  function drawShieldIcon(g, x, y, size) {
    // Detailed heater-shield emblem — metal rim, riveted body, and a cross
    // motif — reused for the blocking pose, the shield pickup, and anywhere
    // else a recognizable "shield" needs to read clearly at a glance.
    g.save();
    g.translate(x, y);
    const w = size, h = size * 1.18;
    g.beginPath();
    g.moveTo(0, -h * 0.55);
    g.lineTo(w * 0.5, -h * 0.38);
    g.lineTo(w * 0.5, h * 0.05);
    g.quadraticCurveTo(w * 0.5, h * 0.42, 0, h * 0.62);
    g.quadraticCurveTo(-w * 0.5, h * 0.42, -w * 0.5, h * 0.05);
    g.lineTo(-w * 0.5, -h * 0.38);
    g.closePath();
    g.fillStyle = "rgba(10,20,30,0.55)";
    g.save(); g.translate(size * 0.05, size * 0.06); g.fill(); g.restore();
    const bodyGrad = g.createLinearGradient(0, -h * 0.55, 0, h * 0.62);
    bodyGrad.addColorStop(0, "#BEE9FF"); bodyGrad.addColorStop(0.45, "#5AC8FA"); bodyGrad.addColorStop(1, "#2E7EB0");
    g.fillStyle = bodyGrad; g.fill();
    g.strokeStyle = "#0E3A54"; g.lineWidth = Math.max(1, size * 0.08); g.stroke();
    // inner rim highlight
    g.strokeStyle = "rgba(255,255,255,0.55)"; g.lineWidth = Math.max(0.8, size * 0.05);
    g.beginPath();
    g.moveTo(0, -h * 0.44);
    g.lineTo(w * 0.4, -h * 0.3);
    g.lineTo(w * 0.4, h * 0.02);
    g.quadraticCurveTo(w * 0.4, h * 0.32, 0, h * 0.5);
    g.stroke();
    // cross emblem
    g.fillStyle = "rgba(255,255,255,0.85)";
    g.fillRect(-w * 0.09, -h * 0.28, w * 0.18, h * 0.5);
    g.fillRect(-w * 0.28, -h * 0.08, w * 0.56, h * 0.16);
    // corner rivets
    g.fillStyle = "rgba(20,50,70,0.65)";
    [[-w * 0.32, -h * 0.2], [w * 0.32, -h * 0.2], [0, h * 0.32]].forEach(([rx, ry]) => {
      g.beginPath(); g.arc(rx, ry, size * 0.06, 0, CB.TAU); g.fill();
    });
    g.restore();
  }
  function drawPickups(g) {
    for (const p of S.pickups) {
      const bob = Math.sin(p.t * 4) * 3;
      g.globalAlpha = p.life < 2 ? CB.Math.clamp(p.life / 2, 0, 1) : 1;
      if (p.kind === "gold") {
        const cy = p.y + bob;
        const spin = 0.72 + 0.28 * Math.abs(Math.cos(p.t * 4.2));
        const cr = 6.8;
        // Ground shadow
        g.fillStyle = "rgba(0,0,0,0.28)";
        g.beginPath(); g.ellipse(p.x, p.y + 7.5, cr * 0.85 * spin, 2.2, 0, 0, CB.TAU); g.fill();
        g.save();
        g.translate(p.x, cy);
        g.scale(spin, 1);
        // 3D coin thickness rim
        g.fillStyle = "#8C5200";
        g.beginPath(); g.arc(0.9, 1.1, cr + 0.6, 0, CB.TAU); g.fill();
        // Outer dark gold border
        g.fillStyle = "#613600";
        g.beginPath(); g.arc(0, 0, cr + 0.7, 0, CB.TAU); g.fill();
        // Main radial gold face
        const cg = g.createRadialGradient(-cr * 0.3, -cr * 0.35, cr * 0.1, 0, 0, cr);
        cg.addColorStop(0, "#FFF9D2");
        cg.addColorStop(0.45, "#FFD34D");
        cg.addColorStop(0.88, "#E59400");
        cg.addColorStop(1, "#B56A00");
        g.fillStyle = cg;
        g.beginPath(); g.arc(0, 0, cr, 0, CB.TAU); g.fill();
        // Inner stamped ring
        g.strokeStyle = "rgba(140, 82, 0, 0.55)";
        g.lineWidth = 1;
        g.beginPath(); g.arc(0, 0, cr * 0.68, 0, CB.TAU); g.stroke();
        // Embossed vertical crest
        g.fillStyle = "#FFF4BA";
        g.fillRect(-1.1, -cr * 0.38, 2.2, cr * 0.76);
        // Specular glint
        g.fillStyle = "rgba(255,255,255,0.8)";
        g.beginPath(); g.ellipse(-cr * 0.34, -cr * 0.34, 1.8, 1.1, -0.6, 0, CB.TAU); g.fill();
        g.restore();
      } else if (p.kind === "heart") {
        drawHeart(g, p.x, p.y + bob, 7, "#FF6B5A");
      } else if (p.kind === "rage") {
        g.fillStyle = "#FF9F0A"; starShape(g, p.x, p.y + bob, 7, 5);
      } else if (p.kind === "shield") {
        drawShieldIcon(g, p.x, p.y + bob, 13);
      }
      g.globalAlpha = 1;
    }
  }
  function drawProjectiles(g) {
    for (const p of S.projs) {
      if (p.kind === "arrow") {
        // fully-formed arrow: wooden shaft, metal head with barbs, and
        // fletching feathers — replaces the old bare line so shots read as
        // real arrows in flight rather than abstract streaks.
        const a = Math.atan2(p.vy, p.vx);
        const len = 15;
        g.save();
        g.translate(p.x, p.y); g.rotate(a);
        // motion blur streak behind the shaft
        g.strokeStyle = "rgba(255,255,255,0.25)"; g.lineWidth = 1.4;
        g.beginPath(); g.moveTo(-len * 1.6, 0); g.lineTo(-len * 0.8, 0); g.stroke();
        // shaft
        const shaftGrad = g.createLinearGradient(-len * 0.6, 0, len * 0.35, 0);
        shaftGrad.addColorStop(0, "#7A4A22"); shaftGrad.addColorStop(1, "#B98A4A");
        g.strokeStyle = shaftGrad; g.lineWidth = 1.8; g.lineCap = "round";
        g.beginPath(); g.moveTo(-len * 0.6, 0); g.lineTo(len * 0.35, 0); g.stroke();
        // fletching (two small feather vanes near the nock)
        g.fillStyle = p.color;
        g.beginPath();
        g.moveTo(-len * 0.5, 0); g.lineTo(-len * 0.75, -2.6); g.lineTo(-len * 0.42, -0.6); g.closePath(); g.fill();
        g.beginPath();
        g.moveTo(-len * 0.5, 0); g.lineTo(-len * 0.75, 2.6); g.lineTo(-len * 0.42, 0.6); g.closePath(); g.fill();
        // arrowhead — diamond tip with barbs
        g.fillStyle = "rgba(30,30,34,0.65)";
        g.beginPath();
        g.moveTo(len * 0.62, 0);
        g.lineTo(len * 0.3, -2.4); g.lineTo(len * 0.14, -0.9);
        g.lineTo(len * 0.14, 0.9); g.lineTo(len * 0.3, 2.4);
        g.closePath(); g.fill();
        const headGrad = g.createLinearGradient(len * 0.1, -2, len * 0.6, 2);
        headGrad.addColorStop(0, "#E8ECF2"); headGrad.addColorStop(0.5, "#B7C1CD"); headGrad.addColorStop(1, "#767F8C");
        g.fillStyle = headGrad;
        g.beginPath();
        g.moveTo(len * 0.6, 0);
        g.lineTo(len * 0.28, -2.1); g.lineTo(len * 0.15, -0.8);
        g.lineTo(len * 0.15, 0.8); g.lineTo(len * 0.28, 2.1);
        g.closePath(); g.fill();
        g.strokeStyle = "rgba(255,255,255,0.5)"; g.lineWidth = 0.6;
        g.beginPath(); g.moveTo(len * 0.15, 0); g.lineTo(len * 0.55, 0); g.stroke();
        g.restore();
      } else if (p.kind === "fire") {
        // realistic flame-shaped projectile: teardrop core with a licking
        // outer flicker, oriented along the travel direction.
        const a = Math.atan2(p.vy, p.vx);
        const flicker = 1 + Math.sin(S.gameClock * 26 + p.x * 0.3) * 0.12;
        g.save();
        g.translate(p.x, p.y); g.rotate(a);
        const outerGrad = g.createRadialGradient(p.r * 0.2, 0, 0, 0, 0, p.r * 1.9 * flicker);
        outerGrad.addColorStop(0, "rgba(255,255,255,0.85)");
        outerGrad.addColorStop(0.35, p.color);
        outerGrad.addColorStop(0.75, CB.Math.shade(p.color, -20));
        outerGrad.addColorStop(1, "rgba(255,90,20,0)");
        g.fillStyle = outerGrad;
        g.beginPath();
        g.moveTo(p.r * 1.9 * flicker, 0);
        g.quadraticCurveTo(p.r * 0.5, -p.r * 1.15, -p.r * 1.3, -p.r * 0.42);
        g.quadraticCurveTo(-p.r * 1.7, 0, -p.r * 1.3, p.r * 0.42);
        g.quadraticCurveTo(p.r * 0.5, p.r * 1.15, p.r * 1.9 * flicker, 0);
        g.closePath(); g.fill();
        g.fillStyle = "rgba(255,255,255,0.9)";
        g.beginPath(); g.ellipse(p.r * 0.5, 0, p.r * 0.55, p.r * 0.32, 0, 0, CB.TAU); g.fill();
        g.restore();
      } else {
        g.fillStyle = p.color; g.beginPath(); g.arc(p.x, p.y, p.r, 0, CB.TAU); g.fill();
        g.fillStyle = "rgba(255,255,255,0.6)"; g.beginPath(); g.arc(p.x - p.r * 0.3, p.y - p.r * 0.3, p.r * 0.4, 0, CB.TAU); g.fill();
      }
    }
  }
  function drawBloodDecals(g) {
    for (const b of S.bloodDecals) {
      const a = CB.Math.clamp(b.life / b.maxLife, 0, 1);
      g.save();
      g.globalAlpha = a * 0.75;
      g.fillStyle = "#8E140C";
      g.beginPath();
      g.ellipse(b.x, b.y + b.r * 0.15, b.r, b.r * 0.5, 0, 0, CB.TAU);
      g.fill();
      for (let i = 0; i < 5; i++) {
        const ang = b.seed + i * 1.25;
        const dx = Math.cos(ang) * b.r * 0.8, dy = Math.sin(ang) * b.r * 0.4;
        g.beginPath();
        g.ellipse(b.x + dx, b.y + b.r * 0.15 + dy, b.r * 0.28, b.r * 0.16, ang, 0, CB.TAU);
        g.fill();
      }
      g.restore();
    }
  }
  function drawSlashFx(g) {
    for (const s of S.slashFx) {
      const a = CB.Math.clamp(s.life / s.maxLife, 0, 1);
      g.save();
      g.translate(s.x, s.y);
      g.rotate(s.angle);
      g.globalAlpha = a * 0.85;
      g.strokeStyle = "#FF2A1E";
      g.lineWidth = 3.5 * a + 1.5;
      g.lineCap = "round";
      g.beginPath();
      g.arc(0, 0, 16, -0.6, 0.6);
      g.stroke();
      g.globalAlpha = a * 0.5;
      g.lineWidth = 1.5;
      g.beginPath();
      g.arc(0, 0, 10, -0.5, 0.5);
      g.stroke();
      g.restore();
    }
    g.globalAlpha = 1;
  }
  function drawParticles(g) {
    for (const p of S.particles) {
      const a = CB.Math.clamp(p.life / p.maxLife, 0, 1);
      if (p.ring) {
        g.strokeStyle = p.color; g.globalAlpha = a * 0.7; g.lineWidth = 3;
        g.beginPath(); g.arc(p.x, p.y, p.r, 0, CB.TAU); g.stroke();
        g.globalAlpha = 1; continue;
      }
      g.globalAlpha = a; g.fillStyle = p.color;
      g.beginPath(); g.arc(p.x, p.y, p.r, 0, CB.TAU); g.fill();
    }
    g.globalAlpha = 1;
  }
  function drawFloatingTexts(g) {
    g.textAlign = "center"; g.textBaseline = "alphabetic";
    for (const f of S.floatingTexts) {
      g.globalAlpha = CB.Math.clamp(f.life / f.maxLife, 0, 1);
      g.font = "900 " + f.size + "px 'Poppins', sans-serif";
      const px = f.centered ? S.W / 2 : f.x;
      const py = f.centered ? S.H / 2 : f.y;
      g.lineWidth = 3; g.strokeStyle = "rgba(0,0,0,0.6)"; g.strokeText(f.text, px, py);
      g.fillStyle = f.color; g.fillText(f.text, px, py);
    }
    g.globalAlpha = 1; g.textAlign = "left";
  }


  const ALLY_SKEL_LOOK = { sprite: "skeleton", skin: "#E5E2D8", cloth: "#4A2B6E", weapon: "sword", scale: 0.96 };
  function drawAllyUnit(g, a) {
    const emerging = a.emerge > 0;
    const p = emerging ? CB.Math.clamp(1 - a.emerge / (a.maxEmerge || 0.5), 0, 1) : 1;
    const atkP = a.atkAnim > 0 ? 1 - a.atkAnim / (a.atkDur || 0.24) : null;
    const st = {
      attackP: atkP,
      dir: a.swingDir || 1,
      bob: a.bob || 0,
      flash: a.flash > 0,
    };

    if (emerging) {
      // Underground earth/necromancy portal ring
      const gy = a.y + a.r * 0.82;
      g.save();
      g.fillStyle = "rgba(28, 16, 40, " + (0.72 * (1 - p * 0.35)) + ")";
      g.beginPath(); g.ellipse(a.x, gy, a.r * 1.25, a.r * 0.48, 0, 0, CB.TAU); g.fill();
      g.strokeStyle = "rgba(180, 90, 242, " + (0.85 * (1 - p * 0.3)) + ")";
      g.lineWidth = 2;
      g.beginPath(); g.ellipse(a.x, gy, a.r * 1.32, a.r * 0.52, 0, 0, CB.TAU); g.stroke();

      // Clip above ground so skeleton visibly rises out of the earth
      g.beginPath();
      g.rect(a.x - a.r * 2.5, a.y - a.r * 4, a.r * 5, a.r * 4 + a.r * 0.85);
      g.clip();
      const riseOffset = (1 - p) * a.r * 2.3;
      drawCharacter(g, a.x, a.y + riseOffset, a.r, a.facing, ALLY_SKEL_LOOK, st);
      g.restore();
    } else {
      // Subtle friendly purple aura ring
      g.strokeStyle = "rgba(180,90,242,0.55)";
      g.lineWidth = 1.6;
      g.beginPath(); g.ellipse(a.x, a.y + a.r * 0.82, a.r * 0.95, a.r * 0.36, 0, 0, CB.TAU); g.stroke();
      drawCharacter(g, a.x, a.y, a.r, a.facing, ALLY_SKEL_LOOK, st);
      // Thin lifetime bar above allied skeleton
      const bw = 20, bh = 3;
      const lp = CB.Math.clamp(a.life / (a.maxLife || 16), 0, 1);
      g.fillStyle = "rgba(0,0,0,0.55)";
      g.fillRect(a.x - bw / 2, a.y - a.r - 12, bw, bh);
      g.fillStyle = "#D69EFF";
      g.fillRect(a.x - bw / 2, a.y - a.r - 12, bw * lp, bh);
    }
  }

  function render() {
    const sh = CB.Arena.currentShakeOffset();
    dom.ctx.setTransform(S.DPR, 0, 0, S.DPR, 0, 0);
    dom.ctx.clearRect(0, 0, S.W, S.H);
    dom.ctx.save();
    dom.ctx.translate(sh.x, sh.y);
    if (S.fieldCanvas) dom.ctx.drawImage(S.fieldCanvas, 0, 0, S.W, S.H);
    CB.Arena.drawAmbience(dom.ctx);
    drawBloodDecals(dom.ctx);
    drawTelegraphs(dom.ctx);
    drawPickups(dom.ctx);
    CB.Arena.drawMagicCircles(dom.ctx);

    const units = [];
    for (const e of S.enemies) if (e.alive) units.push({ y: e.y, k: "e", ref: e });
    if (S.allies) for (const a of S.allies) if (a.alive) units.push({ y: a.y, k: "a", ref: a });
    units.push({ y: player.y, k: "p" });
    if (S.boss) units.push({ y: S.boss.y, k: "b", ref: S.boss });
    units.sort((a, b) => a.y - b.y);
    for (const u of units) {
      if (u.k === "e") drawEnemyUnit(dom.ctx, u.ref);
      else if (u.k === "a") drawAllyUnit(dom.ctx, u.ref);
      else if (u.k === "p") drawPlayerUnit(dom.ctx);
      else drawBoss(dom.ctx, u.ref);
    }

    drawProjectiles(dom.ctx);
    drawParticles(dom.ctx);
    drawSlashFx(dom.ctx);
    drawFloatingTexts(dom.ctx);
    dom.ctx.restore();


  }

  CB.Renderer = {
    drawCharacter,
    render,
    onSpritesReady,
  };
})(window.ClashBlade);
