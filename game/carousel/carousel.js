/* ============================================================
   CLASH BLADE — Modular Champion Carousel Controller
   Handles Barracks (#hero-carousel) and Pre-Battle (#hero-select-carousel).
   - Native compositor scroll-snap for touch swipes
   - Smooth velocity-aware mouse drag for desktop
   - rAF easeOutQuart tweening for arrows, dots, and card focus
   ============================================================ */
(function () {
  "use strict";

  function createCarousel(opts) {
    const listEl = opts && opts.listEl;
    const dotsEl = opts && opts.dotsEl;
    const prevBtn = opts && opts.prevBtn;
    const nextBtn = opts && opts.nextBtn;
    const onNavigate = (opts && typeof opts.onNavigate === "function") ? opts.onNavigate : null;
    if (!listEl) return null;

    let rafPaint = null;
    let tweenRaf = null;
    let activeIndex = -1;
    let scrollEndTimer = null;
    let resizeTimer = null;
    let isTouching = false;

    function allCards() {
      return Array.prototype.slice.call(listEl.children);
    }

    function targetScrollForCard(card) {
      if (!card) return 0;
      const maxScroll = Math.max(0, listEl.scrollWidth - listEl.clientWidth);
      const raw = card.offsetLeft + card.offsetWidth / 2 - listEl.clientWidth / 2;
      return Math.max(0, Math.min(maxScroll, raw));
    }

    function centerIndex() {
      const cs = allCards();
      if (!cs.length) return -1;
      const center = listEl.scrollLeft + listEl.clientWidth / 2;
      let best = 0;
      let bestDist = Infinity;
      for (let i = 0; i < cs.length; i++) {
        const c = cs[i];
        const cx = c.offsetLeft + c.offsetWidth / 2;
        const d = Math.abs(cx - center);
        if (d < bestDist) {
          bestDist = d;
          best = i;
        }
      }
      return best;
    }

    function updateArrowStates(idx, count) {
      if (prevBtn) prevBtn.disabled = idx <= 0;
      if (nextBtn) nextBtn.disabled = idx >= count - 1;
    }

    function paintCentered(force) {
      const cs = allCards();
      const idx = centerIndex();
      if (!force && idx === activeIndex) return idx;
      activeIndex = idx;

      for (let i = 0; i < cs.length; i++) {
        const centered = i === idx;
        if (cs[i].classList.contains("centered") !== centered) {
          cs[i].classList.toggle("centered", centered);
        }
      }

      if (dotsEl) {
        const dots = dotsEl.children;
        for (let i = 0; i < dots.length; i++) {
          const active = i === idx;
          if (dots[i].classList.contains("active") !== active) {
            dots[i].classList.toggle("active", active);
          }
          dots[i].setAttribute("aria-current", active ? "true" : "false");
        }
      }

      updateArrowStates(idx, cs.length);
      return idx;
    }

    function cancelTween() {
      if (tweenRaf) {
        cancelAnimationFrame(tweenRaf);
        tweenRaf = null;
        listEl.style.scrollSnapType = "";
      }
    }

    function animateScrollTo(targetLeft, durationMs) {
      cancelTween();
      const startLeft = listEl.scrollLeft;
      const delta = targetLeft - startLeft;
      if (Math.abs(delta) < 1 || durationMs <= 0) {
        listEl.scrollLeft = targetLeft;
        paintCentered(true);
        return;
      }

      listEl.style.scrollSnapType = "none";
      const startTime = performance.now();

      function step(now) {
        const t = Math.min(1, (now - startTime) / durationMs);
        const eased = 1 - Math.pow(1 - t, 4); // easeOutQuart for silky settle
        listEl.scrollLeft = startLeft + delta * eased;
        paintCentered(false);

        if (t < 1) {
          tweenRaf = requestAnimationFrame(step);
        } else {
          tweenRaf = null;
          listEl.scrollLeft = targetLeft;
          listEl.style.scrollSnapType = "";
          paintCentered(true);
        }
      }

      tweenRaf = requestAnimationFrame(step);
    }

    function scrollToIndex(i, smooth) {
      const cs = allCards();
      if (!cs.length) return;
      const clamped = Math.max(0, Math.min(cs.length - 1, i));
      const target = targetScrollForCard(cs[clamped]);
      if (smooth === false) {
        cancelTween();
        listEl.scrollLeft = target;
        paintCentered(true);
      } else {
        animateScrollTo(target, 300);
      }
    }

    function buildDots() {
      if (!dotsEl) return;
      const cs = allCards();
      const frag = document.createDocumentFragment();
      for (let i = 0; i < cs.length; i++) {
        const d = document.createElement("button");
        d.type = "button";
        d.className = "carousel-dot";
        d.setAttribute("aria-label", "Champion " + (i + 1));
        const idx = i;
        d.addEventListener("click", () => {
          if (onNavigate) onNavigate();
          scrollToIndex(idx, true);
        });
        frag.appendChild(d);
      }
      dotsEl.replaceChildren(frag);
    }

    function schedulePaint() {
      if (rafPaint) return;
      rafPaint = requestAnimationFrame(() => {
        rafPaint = null;
        paintCentered(false);
      });
    }

    // Native scroll listener (touch + trackpad + wheel) — never fights momentum
    listEl.addEventListener("scroll", () => {
      schedulePaint();
      clearTimeout(scrollEndTimer);
      scrollEndTimer = setTimeout(() => {
        paintCentered(false);
      }, 80);
    }, { passive: true });

    listEl.addEventListener("touchstart", () => {
      isTouching = true;
      cancelTween();
    }, { passive: true });
    listEl.addEventListener("touchend", () => {
      isTouching = false;
    }, { passive: true });
    listEl.addEventListener("touchcancel", () => {
      isTouching = false;
    }, { passive: true });
    listEl.addEventListener("wheel", cancelTween, { passive: true });

    // Smooth desktop mouse-drag with velocity snap
    let dragActive = false;
    let dragStartX = 0;
    let dragStartScroll = 0;
    let lastX = 0;
    let lastTime = 0;
    let velocity = 0;

    listEl.addEventListener("pointerdown", (e) => {
      if (e.pointerType !== "mouse" || e.button !== 0) return;
      if (e.target && e.target.closest && e.target.closest("button")) return;
      cancelTween();
      dragActive = true;
      dragStartX = e.clientX;
      lastX = e.clientX;
      lastTime = performance.now();
      velocity = 0;
      dragStartScroll = listEl.scrollLeft;
      listEl.classList.add("is-dragging");
      try { listEl.setPointerCapture(e.pointerId); } catch (err) {}
    });

    listEl.addEventListener("pointermove", (e) => {
      if (!dragActive) return;
      const now = performance.now();
      const dt = Math.max(1, now - lastTime);
      velocity = (e.clientX - lastX) / dt;
      lastX = e.clientX;
      lastTime = now;
      listEl.scrollLeft = dragStartScroll - (e.clientX - dragStartX);
      schedulePaint();
    });

    function endMouseDrag(e) {
      if (!dragActive) return;
      dragActive = false;
      listEl.classList.remove("is-dragging");
      if (e && e.pointerId != null) {
        try { listEl.releasePointerCapture(e.pointerId); } catch (err) {}
      }
      const cs = allCards();
      if (!cs.length) return;
      let idx = centerIndex();
      if (velocity < -0.22 && idx < cs.length - 1) idx++;
      else if (velocity > 0.22 && idx > 0) idx--;
      scrollToIndex(idx, true);
    }

    listEl.addEventListener("pointerup", endMouseDrag);
    listEl.addEventListener("pointercancel", endMouseDrag);

    if (prevBtn) {
      prevBtn.onclick = () => {
        const idx = centerIndex();
        if (idx <= 0) return;
        if (onNavigate) onNavigate();
        scrollToIndex(idx - 1, true);
      };
    }

    if (nextBtn) {
      nextBtn.onclick = () => {
        const cs = allCards();
        const idx = centerIndex();
        if (idx >= cs.length - 1) return;
        if (onNavigate) onNavigate();
        scrollToIndex(idx + 1, true);
      };
    }

    window.addEventListener("resize", () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        const idx = activeIndex >= 0 ? activeIndex : centerIndex();
        if (idx >= 0) scrollToIndex(idx, false);
      }, 100);
    }, { passive: true });

    return {
      refresh(focusKey) {
        buildDots();
        activeIndex = -1;
        cancelTween();
        const align = () => {
          const cs = allCards();
          if (!cs.length) return;
          if (listEl.clientWidth === 0) {
            requestAnimationFrame(align);
            return;
          }
          let idx = 0;
          if (focusKey != null) {
            const found = cs.findIndex((c) => c.dataset.heroKey === focusKey);
            if (found >= 0) idx = found;
          }
          scrollToIndex(idx, false);
        };
        requestAnimationFrame(align);
      },
      focus(focusKey, smooth) {
        const cs = allCards();
        if (!cs.length) return;
        const idx = cs.findIndex((c) => c.dataset.heroKey === focusKey);
        if (idx < 0) return;
        scrollToIndex(idx, smooth !== false);
      },
      scrollToIndex,
    };
  }

  window.ClashCarousel = { create: createCarousel };
})();
