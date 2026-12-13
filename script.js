/* =====================================================================================
   APP PRELOADER CONTROLLER (merged from the standalone loading animation project)
   Self-contained IIFE — does not touch or depend on any state below, so it can never
   interfere with the Firestore/offline-banner logic further down this file.
   - Shows on first paint (already visible by default via CSS/HTML) and hides once the
     window "load" event fires (all assets — images, fonts, etc. — fully loaded).
   - Re-triggers automatically on a genuine connectivity loss ("offline") and hides
     again shortly after connectivity returns ("online"), independent of the existing
     in-page "Connection unavailable" banner, which continues to work exactly as before.
===================================================================================== */
(function () {
    "use strict";

    var preloader = document.getElementById("app-preloader");
    var statusText = document.getElementById("preloader-status-text");
    if (!preloader) return;

    var initialLoadDone = false;
    var hideTimer = null;
    var scrollLockActive = false;

    // ---- Scroll lock (initial load + network-error overlay states) ----------------
    // Keys that would otherwise move the page (Space/Arrows/Page/Home/End) are only
    // swallowed when focus isn't inside a text field, so nothing else on the page is
    // affected once the overlay is gone.
    var SCROLL_KEYS = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "PageUp", "PageDown", "Home", "End", " ", "Spacebar"];

    function blockScrollKey(e) {
        if (SCROLL_KEYS.indexOf(e.key) === -1) return;
        var tag = e.target && e.target.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || (e.target && e.target.isContentEditable)) return;
        e.preventDefault();
    }

    function blockScrollGesture(e) {
        e.preventDefault();
    }

    function lockScroll() {
        if (scrollLockActive) return;
        scrollLockActive = true;
        document.body.classList.add("app-scroll-locked");
        document.addEventListener("touchmove", blockScrollGesture, { passive: false });
        document.addEventListener("wheel", blockScrollGesture, { passive: false });
        document.addEventListener("keydown", blockScrollKey, { passive: false });
    }

    function unlockScroll() {
        if (!scrollLockActive) return;
        scrollLockActive = false;
        document.body.classList.remove("app-scroll-locked");
        document.removeEventListener("touchmove", blockScrollGesture, { passive: false });
        document.removeEventListener("wheel", blockScrollGesture, { passive: false });
        document.removeEventListener("keydown", blockScrollKey, { passive: false });
    }

    // The preloader is already visible by default at first paint (before any JS runs),
    // so the lock must engage immediately rather than waiting for the first showPreloader() call.
    lockScroll();

    function setStatus(msg) {
        if (!statusText) return;
        if (msg) {
            statusText.textContent = msg;
            statusText.classList.add("visible");
        } else {
            statusText.classList.remove("visible");
            statusText.textContent = "";
        }
    }

    function showPreloader(msg) {
        clearTimeout(hideTimer);
        preloader.classList.remove("preloader-hidden");
        setStatus(msg || "");
        lockScroll();
    }

    function hidePreloader(delay) {
        clearTimeout(hideTimer);
        hideTimer = setTimeout(function () {
            preloader.classList.add("preloader-hidden");
            setStatus("");
            unlockScroll();
        }, delay || 0);
    }

    // A. Initial load handling — reveal the site once everything has finished loading.
    function completeInitialLoad() {
        if (initialLoadDone) return;
        initialLoadDone = true;
        hidePreloader(150);
    }

    if (document.readyState === "complete") {
        completeInitialLoad();
    } else {
        window.addEventListener("load", completeInitialLoad);
        // Safety net: never trap the user on the loader indefinitely if some third-party
        // asset (e.g. an external logo image) hangs — reveal the site after 8s regardless.
        setTimeout(completeInitialLoad, 6000);
    }

    // Preloader is strictly for initial page load only — never re-triggered on offline/online.

    window.TZeroneLoader = { show: showPreloader, hide: hidePreloader, lockScroll: lockScroll, unlockScroll: unlockScroll };
})();

/* =====================================================================================
   IMAGE DOWNLOAD / LONG-PRESS GUARD
   Blocks the native "download / open image / select" popup on every image site-wide
   (logo, mascots, hero, dashboard, game section, etc). Delegated on document so it
   covers images rendered later by Firestore listeners (past prizes, winners, etc) too.
   The iOS long-press callout is handled separately in CSS (-webkit-touch-callout).
   The only place an image can still be downloaded is via the explicit DOWNLOAD IMAGE
   button inside the Image Preview modal (see openImagePreview below) — untouched here.
===================================================================================== */
document.addEventListener("contextmenu", function (e) {
    if (e.target && e.target.tagName === "IMG") e.preventDefault();
}, false);
document.addEventListener("dragstart", function (e) {
    if (e.target && e.target.tagName === "IMG") e.preventDefault();
}, false);

/* =====================================================================================
   GLOBAL BODY SCROLL LOCK (popup / overlay background freeze)
   Shared by every popup — Winner popup, Image Preview, the Country picker, the custom
   Alert/Confirm dialog, and the "See More" Past Prizes overlay. Reference-counted so
   stacked overlays (e.g. tapping a prize image inside the Winner popup opens Image
   Preview on top of it) never unlock the background while another popup is still open
   underneath — only the matching outermost close call actually restores scrolling.
   Pins the body with position:fixed at the exact scroll offset instead of relying on
   plain overflow:hidden: overflow:hidden alone does not reliably stop touch-driven
   background scrolling on iOS Safari, and lets the elastic rubber-band overscroll bounce
   past the document's real bounds — which is what exposed the unfilled/cut-out gaps at
   the bottom of the background whenever a popup was open. Freezing the body as a
   fixed, full-height box removes any document scroll for the browser to bounce against,
   so the page background stays completely fixed and seamlessly filled underneath.
===================================================================================== */
let bodyScrollLockCount = 0;
let bodyScrollLockOffset = 0;

function lockBodyScroll() {
    bodyScrollLockCount++;
    if (bodyScrollLockCount > 1) return; // already locked by another open popup
    bodyScrollLockOffset = window.scrollY || window.pageYOffset || 0;
    document.body.style.top = -bodyScrollLockOffset + "px";
    document.body.classList.add("modal-scroll-lock");
}

function unlockBodyScroll() {
    if (bodyScrollLockCount === 0) return;
    bodyScrollLockCount--;
    if (bodyScrollLockCount > 0) return; // another popup is still open — stay locked
    document.body.classList.remove("modal-scroll-lock");
    document.body.style.top = "";
    window.scrollTo({ top: bodyScrollLockOffset, left: 0, behavior: "instant" });
}

/* =====================================================================================
   GLOBAL STATE & CONFIG CONSTANTS
   In-memory app state, asset URLs, and static reference data (country list, placeholder
      markup) shared across every feature module below.
===================================================================================== */

const DEFAULT_COUNTRY_CODE = '+880';
const DEFAULT_COUNTRY_FLAG = '🇧🇩';
let formStagingCache = { name: '', age: '', countryFlag: DEFAULT_COUNTRY_FLAG, countryDialCode: DEFAULT_COUNTRY_CODE, phoneNumber: '', gameId: '' };
let activeFirestoreSubmissionsSnapshot = [];
let activeFirestoreWinnerHistorySnapshot = [];
let activePastPrizesData = [];
let liveEventStatus = "open";
let registrationWindowExpired = false;
let registrationTimerInterval = null;
let currentEventEndsAt = null; // null = no deployed countdown (manual mode or stopped); timestamp = deployed custom timer

// Dashboard Sorting Tracker (1: Newest, 2: Oldest, 3: A-Z)
let dashboardSortState = 1;

const TRANSPARENT_PIXEL = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
const DEFAULT_PRIZE_CAPTION = "Loading prize details...";
const GIVEAWAY_DEFAULT_IMAGE = window.TZAssets ? window.TZAssets.getImage("giveawayDefault") : "assets/images/gift_giveaway_bb.png";
const GIVEAWAY_ENDED_IMAGE = window.TZAssets ? window.TZAssets.getImage("giveawayEnded") : "assets/images/event_end_bb.png";
const DASH_MASCOT_REGISTERED = window.TZAssets ? window.TZAssets.getImage("barbarianThumbsup") : "assets/images/barbarian_thumbsup.png";
const DASH_MASCOT_WINNERS = window.TZAssets ? window.TZAssets.getImage("barbarianHoldingPrize") : "assets/images/barbarian_holding_prize.png";
const GAME_FEATURED_IMAGE = window.TZAssets ? window.TZAssets.getImage("gameFeatured") : "assets/images/clash_blade_official_icon_T01.jpeg";

function preloadAssetWithFallback(localUrl, key) {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
        if (typeof img.decode === "function") img.decode().catch(() => {});
    };
    img.onerror = () => {
        if (img.dataset.fbApplied || !window.TZAssets) return;
        img.dataset.fbApplied = "1";
        img.src = window.TZAssets.getImageFallback(key);
    };
    img.src = localUrl;
}

function preloadAllHeroAssets() {
    const keys = [
        "logo",
        "giveawayDefault",
        "giveawayEnded",
        "barbarianThinking",
        "submittedThumbsup",
        "barbarianThumbsup",
        "barbarianHoldingPrize",
        "gameFeatured"
    ];
    keys.forEach((key) => {
        const url = window.TZAssets ? window.TZAssets.getImage(key) : "";
        if (url) preloadAssetWithFallback(url, key);
    });
}

function preloadDashboardMascots() {
    preloadAssetWithFallback(DASH_MASCOT_REGISTERED, "barbarianThumbsup");
    preloadAssetWithFallback(DASH_MASCOT_WINNERS, "barbarianHoldingPrize");
}

function preloadGameAssets() {
    preloadAssetWithFallback(GAME_FEATURED_IMAGE, "gameFeatured");
}

// Dashboard tab-based character overlay (Register vs Winner tab)

// Shared fallback icon markup for any prize image slot with no uploaded image — mirrors the Creator Badge placeholder icon.
const IMAGE_PLACEHOLDER_SVG_MARKUP = `<img src="assets/svg/image-placeholder.svg" alt="">`;

/* =====================================================================================
   IMAGE LOAD RETRY / BACKOFF
   A prize/winner image URL can transiently fail to load (a flaky mobile connection, a
   momentary CDN hiccup) even though the URL itself is perfectly valid. Previously any
   load failure fell straight through to the fallback icon with no second chance. Every
   prize/winner <img> now gets exactly one automatic retry after a short delay before
   giving up — enough to ride out a transient blip without masking a genuinely broken
   URL behind an infinite retry loop.
===================================================================================== */
const IMAGE_RETRY_DELAY_MS = 1500;

/**
 * Attach a one-time retry-then-fallback handler to an <img> element.
 * @param {HTMLImageElement} imgEl - the image element to watch.
 * @param {string} url - the original (clean) URL, kept separately so the retry
 *   attempt isn't built on top of an already cache-busted src.
 * @param {Function} onFinalError - called only if the retry attempt also fails.
 */
function attachImageRetryHandler(imgEl, url, onFinalError) {
    if (!imgEl || !url) return;
    imgEl.dataset.tzOrigSrc = url;
    imgEl.dataset.tzRetried = "0";
    imgEl.onerror = () => {
        if (imgEl.dataset.tzRetried === "0") {
            imgEl.dataset.tzRetried = "1";
            setTimeout(() => {
                // Cache-bust so the browser re-attempts the network request instead of
                // instantly replaying the same failed response from its error cache.
                const baseUrl = imgEl.dataset.tzOrigSrc || url;
                const bustUrl = baseUrl + (baseUrl.includes("?") ? "&" : "?") + "_tzretry=" + Date.now();
                imgEl.src = bustUrl;
            }, IMAGE_RETRY_DELAY_MS);
        } else {
            imgEl.onerror = null;
            if (onFinalError) onFinalError();
        }
    };
}

/**
 * Same retry-then-fallback behavior as attachImageRetryHandler, but for images rendered
 * via innerHTML template strings (past prize thumbs, see-more grid, notice carousel)
 * where there's no direct element reference at render time. Wired up via an inline
 * onerror="handleTzImageError(this)" attribute; on final failure it swaps itself for
 * the same placeholder icon markup used when no image URL exists at all.
 */
window.handleTzImageError = function(imgEl) {
    if (!imgEl) return;
    const attempts = parseInt(imgEl.dataset.tzRetried || "0", 10);
    const baseUrl = imgEl.dataset.tzOrigSrc || imgEl.src;
    if (attempts < 1) {
        imgEl.dataset.tzRetried = "1";
        setTimeout(() => {
            const bustUrl = baseUrl + (baseUrl.includes("?") ? "&" : "?") + "_tzretry=" + Date.now();
            imgEl.src = bustUrl;
        }, IMAGE_RETRY_DELAY_MS);
    } else {
        const placeholder = document.createElement("div");
        placeholder.className = "prize-fallback-placeholder" + (imgEl.classList.contains("see-more-img") ? " see-more-img" : "");
        placeholder.innerHTML = IMAGE_PLACEHOLDER_SVG_MARKUP;
        if (imgEl.parentNode) {
            imgEl.parentNode.classList.remove("has-shine");
            imgEl.replaceWith(placeholder);
        }
    }
};

/* =====================================================================================
   COUNTRY DIAL-CODE DATA
===================================================================================== */

const countryDataList = [
    { name: "Algeria", code: "+213", flag: "🇩🇿" }, { name: "Argentina", code: "+54", flag: "🇦🇷" },
    { name: "Australia", code: "+61", flag: "🇦🇺" }, { name: "Austria", code: "+43", flag: "🇦🇹" },
    { name: "Bangladesh", code: "+880", flag: "🇧🇩" }, { name: "Belarus", code: "+375", flag: "🇧🇾" },
    { name: "Belgium", code: "+32", flag: "🇧🇪" }, { name: "Bolivia", code: "+591", flag: "🇧🇴" },
    { name: "Brazil", code: "+55", flag: "🇧🇷" }, { name: "Bulgaria", code: "+359", flag: "🇧🇬" },
    { name: "Canada", code: "+1", flag: "🇨🇦" }, { name: "Chile", code: "+56", flag: "🇨🇱" },
    { name: "China", code: "+86", flag: "🇨🇳" }, { name: "Colombia", code: "+57", flag: "🇨🇴" },
    { name: "Costa Rica", code: "+506", flag: "🇨🇷" }, { name: "Czech Republic", code: "+420", flag: "🇨🇿" },
    { name: "Denmark", code: "+45", flag: "🇩🇰" }, { name: "Dominican Republic", code: "+1", flag: "🇩🇴" },
    { name: "Ecuador", code: "+593", flag: "🇪🇨" }, { name: "Egypt", code: "+20", flag: "🇪🇬" },
    { name: "Finland", code: "+358", flag: "🇫🇮" }, { name: "France", code: "+33", flag: "🇫🇷" },
    { name: "Germany", code: "+49", flag: "🇩🇪" }, { name: "Ghana", code: "+233", flag: "🇬🇭" },
    { name: "Greece", code: "+30", flag: "🇬🇷" }, { name: "Guatemala", code: "+502", flag: "🇬🇹" },
    { name: "Hong Kong", code: "+852", flag: "🇭🇰" }, { name: "Hungary", code: "+36", flag: "🇭🇺" },
    { name: "India", code: "+91", flag: "🇮🇳" }, { name: "Indonesia", code: "+62", flag: "🇮🇩" },
    { name: "Iran", code: "+98", flag: "🇮🇷" }, { name: "Iraq", code: "+964", flag: "🇮🇶" },
    { name: "Israel", code: "+972", flag: "🇮🇱" }, { name: "Italy", code: "+39", flag: "🇮🇹" },
    { name: "Japan", code: "+81", flag: "🇯🇵" }, { name: "Kenya", code: "+254", flag: "🇰🇪" },
    { name: "Kuwait", code: "+965", flag: "🇰🇼" }, { name: "Malaysia", code: "+60", flag: "🇲🇾" },
    { name: "Mexico", code: "+52", flag: "🇲🇽" }, { name: "Morocco", code: "+212", flag: "🇲🇦" },
    { name: "Nepal", code: "+977", flag: "🇳🇵" }, { name: "Netherlands", code: "+31", flag: "🇳🇱" },
    { name: "New Zealand", code: "+64", flag: "🇳🇿" }, { name: "Nigeria", code: "+234", flag: "🇳🇬" },
    { name: "Norway", code: "+47", flag: "🇳🇴" }, { name: "Pakistan", code: "+92", flag: "🇵🇰" },
    { name: "Panama", code: "+507", flag: "🇵🇦" }, { name: "Peru", code: "+51", flag: "🇵🇪" },
    { name: "Philippines", code: "+63", flag: "🇵🇭" }, { name: "Poland", code: "+48", flag: "🇵🇱" },
    { name: "Puerto Rico", code: "+1", flag: "🇵🇷" }, { name: "Qatar", code: "+974", flag: "🇶🇦" },
    { name: "Romania", code: "+40", flag: "🇷🇴" }, { name: "Russia", code: "+7", flag: "🇷🇺" },
    { name: "Saudi Arabia", code: "+966", flag: "🇸🇦" }, { name: "Singapore", code: "+65", flag: "🇸🇬" },
    { name: "Slovakia", code: "+421", flag: "🇸🇰" }, { name: "South Africa", code: "+27", flag: "🇿🇦" },
    { name: "South Korea", code: "+82", flag: "🇰🇷" }, { name: "Spain", code: "+34", flag: "🇪🇸" },
    { name: "Sri Lanka", code: "+94", flag: "🇱🇰" }, { name: "Sweden", code: "+46", flag: "🇸🇪" },
    { name: "Switzerland", code: "+41", flag: "🇨🇭" }, { name: "Taiwan", code: "+886", flag: "🇹🇼" },
    { name: "Thailand", code: "+66", flag: "🇹🇭" }, { name: "Tunisia", code: "+216", flag: "🇹🇳" },
    { name: "Turkey", code: "+90", flag: "🇹🇷" }, { name: "Ukraine", code: "+380", flag: "🇺🇦" },
    { name: "United Arab Emirates", code: "+971", flag: "🇦🇪" }, { name: "United Kingdom", code: "+44", flag: "🇬🇧" },
    { name: "United States", code: "+1", flag: "🇺🇸" }, { name: "Uruguay", code: "+598", flag: "🇺🇾" },
    { name: "Venezuela", code: "+58", flag: "🇻🇪" }, { name: "Vietnam", code: "+84", flag: "🇻🇳" }
];

window.customAlert = function(title, message, type = 'info') {
    return new Promise(resolve => {
        const overlay = document.getElementById("custom-alert-overlay");
        const titleEl = document.getElementById("custom-alert-title");
        const msgEl = document.getElementById("custom-alert-message");
        const btnContainer = document.getElementById("custom-alert-buttons");
        const iconEl = document.getElementById("custom-alert-icon");
        const boxEl = document.getElementById("custom-alert-box");

        boxEl.className = `modal-box-card custom-popup-card popup-${type}`;
        titleEl.innerText = title;
        msgEl.innerText = message;

        let iconSvg = '';
        if (type === 'error') iconSvg = `<img src="assets/svg/alert-error.svg" alt="" width="48" height="48">`;
        else if (type === 'success') iconSvg = `<img src="assets/svg/alert-success.svg" alt="" width="48" height="48">`;
        else iconSvg = `<img src="assets/svg/alert-info.svg" alt="" width="48" height="48">`;
        iconEl.innerHTML = iconSvg;

        btnContainer.innerHTML = `<button class="btn btn-secondary-soft btn-sm" id="popup-ok-btn" style="width:100%">UNDERSTOOD</button>`;
        if (overlay.classList.contains("hidden")) lockBodyScroll();
        overlay.classList.remove("hidden");

        document.getElementById("popup-ok-btn").onclick = () => {
            unlockBodyScroll();
            overlay.classList.add("hidden");
            resolve();
        };
    });
};

// Confirm/Cancel variant of customAlert — reuses the exact same overlay markup and
// modal styling, just swaps the single "UNDERSTOOD" button for a Cancel/Confirm pair.
// Resolves true on Confirm, false on Cancel (or overlay/backdrop dismiss).
window.customConfirm = function(title, message) {
    return new Promise(resolve => {
        const overlay = document.getElementById("custom-alert-overlay");
        const titleEl = document.getElementById("custom-alert-title");
        const msgEl = document.getElementById("custom-alert-message");
        const btnContainer = document.getElementById("custom-alert-buttons");
        const iconEl = document.getElementById("custom-alert-icon");
        const boxEl = document.getElementById("custom-alert-box");

        boxEl.className = `modal-box-card custom-popup-card popup-warning`;
        titleEl.innerText = title;
        msgEl.innerText = message;
        iconEl.innerHTML = `<img src="assets/svg/alert-warning.svg" alt="" width="48" height="48">`;

        btnContainer.innerHTML = `<button class="btn btn-secondary-soft" id="popup-cancel-btn">CANCEL</button><button class="btn btn-action-green btn-success-action" id="popup-confirm-btn">CONFIRM</button>`;
        if (overlay.classList.contains("hidden")) lockBodyScroll();
        overlay.classList.remove("hidden");

        const settle = (result) => {
            unlockBodyScroll();
            overlay.classList.add("hidden");
            resolve(result);
        };
        document.getElementById("popup-cancel-btn").onclick = () => settle(false);
        document.getElementById("popup-confirm-btn").onclick = () => settle(true);
    });
};

/* =====================================================================================
   APP BOOTSTRAP / DOM-READY INIT
   Wires up all static interaction listeners once the DOM is parsed (before any
      Firestore data has arrived).
===================================================================================== */

document.addEventListener("DOMContentLoaded", () => {
    injectDynamicBannerStyles();
    setupInteractionListeners();
    setupSliderObserver();
    populateCountryList(countryDataList);
    updateBottomNavState("page-home");
    preloadAllHeroAssets();
    preloadDashboardMascots();
    preloadGameAssets();
    setupKeyboardAvoidance();
    initHomeSocialMarquee();

    // Resolve the event status instantly from the last-known cache (synchronous, no network
    // wait) so the hero section reveals already-correct on first paint instead of showing the
    // default Giveaway markup while the live Firestore listener is still connecting below.
    const earlyEventCache = readCachedLiveData("event");
    if (earlyEventCache) {
        applyEventConfig(earlyEventCache.status, earlyEventCache.endsAt);
    } else {
        // No cache yet (first-ever visit): nothing to resolve from, so reveal with the
        // default markup as before rather than hiding the hero section indefinitely.
        updateEventUiState();
    }

    setTimeout(() => {
        bootFirestoreLiveConnections();
    }, 500);

    // Native browser connectivity signals — used only to nudge a re-check and
    // refresh the offline indicator; the Firestore SDK handles its own retry/queue.
    window.addEventListener("online", () => {
        hideOfflineModeIndicator();
        bootFirestoreLiveConnections();
    });
    window.addEventListener("offline", () => {
        showOfflineModeIndicator();
    });

    registerAppServiceWorker();
});

/* =====================================================================================
   SERVICE WORKER — OFFLINE-FIRST ASSET SHELL
   Pairs with the existing localStorage live-data fallback: that cache lets a repeat
   visit render stale-but-correct Firestore data with no connection, but the page shell
   itself (HTML/CSS/JS/fonts/images) still had to come over the network first. Registered
   after the rest of boot so it never competes with the critical first paint. Entirely
   additive — does not touch, wrap, or intercept anything Firestore-related; see sw.js.
===================================================================================== */
function registerAppServiceWorker() {
    if (!("serviceWorker" in navigator)) return;
    window.addEventListener("load", () => {
        navigator.serviceWorker.register("sw.js").catch(err => {
            // Non-fatal: the app already works fully online without it, and the
            // localStorage fallback still covers stale-data-while-offline.
            console.warn("Service worker registration failed:", err);
        });
    });
}

/* =====================================================================================
   FORM INPUT GUARDS
===================================================================================== */

function restrictToNumericKeydown(e) {
    const allowedKeys = ["Backspace", "Delete", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Tab", "Home", "End"];
    if (allowedKeys.includes(e.key)) return;
    if (e.ctrlKey || e.metaKey) return;
    if (!/^[0-9]$/.test(e.key)) { e.preventDefault(); }
}

// Blocks any keystroke that isn't a letter, number, or space at the keyboard level, so the
// user never even sees a disallowed character (e.g. "#", "@", "-") flash into the Game ID
// field before being sanitized. Paste and IME input are still caught by sanitizeGameIdInput.
function restrictGameIdKeydown(e) {
    const allowedKeys = ["Backspace", "Delete", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Tab", "Home", "End"];
    if (allowedKeys.includes(e.key)) return;
    if (e.ctrlKey || e.metaKey) return;
    if (!/^[a-zA-Z0-9 ]$/.test(e.key)) { e.preventDefault(); }
}

// Real-time sanitizer for the Game ID field (covers typing, IME input, and paste):
// - Uppercases everything
// - Strips anything that isn't A-Z, 0-9, a space, or "#"
// - Collapses any number/position of "#" characters down to exactly one, forced to the front
// - Caps the total length (including the leading "#") at 16 characters
window.sanitizeGameIdInput = function(input) {
    const raw = input.value.toUpperCase().replace(/[^A-Z0-9 #]/g, "");
    const withoutHashes = raw.replace(/#/g, "");
    let result = "#" + withoutHashes;
    if (result.length > 16) {
        result = result.slice(0, 16);
    }
    input.value = result;
};

// While the field is focused, it should never sit truly empty — clicking into an empty
// field immediately seeds the mandatory leading "#".
window.ensureGameIdPrefix = function(input) {
    if (input.value === "") {
        input.value = "#";
    }
};

// On blur, if the user never actually typed a Game ID (value is just the bare "#"), collapse
// it back to a fully empty field so the "GAME ID:" placeholder is visible again by default.
window.collapseEmptyGameId = function(input) {
    if (input.value === "#") {
        input.value = "";
    }
};

/* =====================================================================================
   STATIC UI INTERACTION LISTENERS
   Buttons/inputs that don't depend on live Firestore data (nav, form, modals).
===================================================================================== */

function setupInteractionListeners() {
    // Game ID field: forces a single leading "#", restricts input to A-Z / 0-9 / spaces,
    // auto-uppercases in real time, and caps the total length (including the leading "#")
    // at 16 characters — matches sanitizeGameIdInput() and the input's maxlength="16".
    const gameIdInput = document.getElementById("input-gameid");
    if (gameIdInput) gameIdInput.addEventListener("keydown", restrictGameIdKeydown);

    const ageInput = document.getElementById("input-age");
    if (ageInput) ageInput.addEventListener("keydown", restrictToNumericKeydown);

    const phoneInput = document.getElementById("input-phone");
    if (phoneInput) phoneInput.addEventListener("keydown", restrictToNumericKeydown);

    const customCountryInput = document.getElementById("custom-country-input");
    if (customCountryInput) {
        customCountryInput.addEventListener("keydown", (e) => {
            const allowedKeys = ["Backspace", "Delete", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Tab", "Home", "End"];
            if (allowedKeys.includes(e.key) || e.ctrlKey || e.metaKey) return;
            if (!/^[0-9]$/.test(e.key)) { e.preventDefault(); }
        });
    }

    document.getElementById("country-selector-btn")?.addEventListener("click", () => toggleCountryModal(true));
}

// Populated by alignSliderArrowsToImageFrame with one re-align callback per carousel, so
// navigateTo() can force a fresh recalculation whenever the home page becomes visible again.
/* =====================================================================================
   HOME CAROUSEL / SLIDER ENGINE
   Generic swipe-carousel controller reused by every home-page carousel instance.
===================================================================================== */

const sliderRealignCallbacks = [];

// Populated by initSwipeCarousel with one arrow-visibility callback per carousel. While a page
// is inactive (.view-page without .active) it is display:none, so track.scrollWidth/clientWidth
// both read as 0 — if the left/right arrow visibility is left stale from that state, "Latest
// Price", "Past Price", and "Notice Board" arrows can end up hidden after returning from the
// form flow. navigateTo() re-runs these callbacks once the home page is visible again so arrow
// state is always recalculated against real, laid-out dimensions instead of stale/zeroed ones.
const sliderArrowUpdateCallbacks = [];

function setupSliderObserver() {
    initSwipeCarousel("home-carousel-track", "slider-btn-left", "slider-btn-right", "home-slider-wrapper");
    initSwipeCarousel("notice-carousel-track", "notice-slider-btn-left", "notice-slider-btn-right", "notice-slider-wrapper");
    initSwipeCarousel("game-carousel-track", "game-slider-btn-left", "game-slider-btn-right", "game-slider-wrapper");
}

// Shared behavior for any swipe-carousel-wrapper instance: arrow visibility at scroll edges,
// click-to-scroll, and true vertical-center alignment of the arrows against the visible
// image container box (rather than the whole wrapper, which also includes the section title
// and previously pushed the arrows slightly above center).
function initSwipeCarousel(trackId, leftBtnId, rightBtnId, wrapperId) {
    const track = document.getElementById(trackId);
    const leftBtn = document.getElementById(leftBtnId);
    const rightBtn = document.getElementById(rightBtnId);
    const wrapper = document.getElementById(wrapperId);
    const dotsEl = document.getElementById(trackId.replace("-carousel-track", "-carousel-dots"));

    if (!track || !leftBtn || !rightBtn) return;

    let renderedDotCount = -1;

    const getSlides = () => Array.from(track.querySelectorAll(":scope > .carousel-slide"));

    const getActiveSlideIndex = (slides) => {
        if (slides.length <= 1) return 0;
        const center = track.scrollLeft + (track.clientWidth / 2);
        let bestIdx = 0;
        let bestDist = Infinity;
        slides.forEach((slide, idx) => {
            const slideCenter = slide.offsetLeft + (slide.offsetWidth / 2);
            const dist = Math.abs(slideCenter - center);
            if (dist < bestDist) {
                bestDist = dist;
                bestIdx = idx;
            }
        });
        return bestIdx;
    };

    const scrollToSlide = (idx) => {
        const slides = getSlides();
        const target = slides[idx];
        if (!target) return;
        const padLeft = parseFloat(getComputedStyle(track).paddingLeft) || 0;
        track.scrollTo({ left: Math.max(0, target.offsetLeft - padLeft), behavior: "smooth" });
    };

    const syncDots = (slides, activeIdx) => {
        if (!dotsEl) return;
        if (slides.length <= 1) {
            dotsEl.classList.add("hidden");
            if (renderedDotCount !== 0) {
                dotsEl.innerHTML = "";
                renderedDotCount = 0;
            }
            return;
        }
        dotsEl.classList.remove("hidden");
        if (renderedDotCount !== slides.length) {
            dotsEl.innerHTML = slides.map((_, idx) =>
                `<button type="button" class="carousel-dot${idx === activeIdx ? " active" : ""}" aria-label="Slide ${idx + 1}"></button>`
            ).join("");
            Array.from(dotsEl.children).forEach((dotBtn, idx) => {
                dotBtn.onclick = () => scrollToSlide(idx);
            });
            renderedDotCount = slides.length;
        } else {
            Array.from(dotsEl.children).forEach((dotBtn, idx) => {
                dotBtn.classList.toggle("active", idx === activeIdx);
            });
        }
    };

    let arrowUpdateQueued = false;
    const updateArrows = () => {
        arrowUpdateQueued = false;
        const slides = getSlides();
        const scrollL = track.scrollLeft;
        const maxScroll = Math.max(0, track.scrollWidth - track.clientWidth);

        if (maxScroll <= 5 || scrollL <= 5) leftBtn.classList.add("hidden");
        else leftBtn.classList.remove("hidden");

        if (maxScroll <= 5 || scrollL >= maxScroll - 5) rightBtn.classList.add("hidden");
        else rightBtn.classList.remove("hidden");

        syncDots(slides, getActiveSlideIndex(slides));
    };
    const queueArrowUpdate = () => {
        if (arrowUpdateQueued) return;
        arrowUpdateQueued = true;
        requestAnimationFrame(updateArrows);
    };

    track.addEventListener("scroll", queueArrowUpdate, { passive: true });
    window.addEventListener("resize", queueArrowUpdate, { passive: true });
    updateArrows();

    leftBtn.onclick = () => {
        const slides = getSlides();
        const cur = getActiveSlideIndex(slides);
        scrollToSlide(Math.max(0, cur - 1));
    };
    rightBtn.onclick = () => {
        const slides = getSlides();
        const cur = getActiveSlideIndex(slides);
        scrollToSlide(Math.min(slides.length - 1, cur + 1));
    };

    alignSliderArrowsToImageFrame(wrapper, leftBtn, rightBtn);

    sliderArrowUpdateCallbacks.push(updateArrows);
}

// Positions the left/right arrows at the exact vertical center of the image container box
// (.prize-image-frame) instead of the vertical center of the whole wrapper (which also
// includes the section title above the image and previously threw the arrows off-center).
function alignSliderArrowsToImageFrame(wrapper, leftBtn, rightBtn) {
    if (!wrapper || !leftBtn || !rightBtn) return;

    let alignQueued = false;
    const applyOffset = () => {
        alignQueued = false;
        // Re-queried fresh on every call (rather than captured once) since carousels
        // like the dynamic multi-notice board rebuild their slide markup in place --
        // a cached reference to the original frame element would otherwise go stale
        // the moment ADD MORE / REMOVE / SAVE swaps in a new set of slides.
        const frame = wrapper.querySelector(".prize-image-frame");
        if (!frame) return;
        const frameRect = frame.getBoundingClientRect();
        const wrapperRect = wrapper.getBoundingClientRect();
        const centerY = (frameRect.top - wrapperRect.top) + (frameRect.height / 2);
        leftBtn.style.top = `${centerY}px`;
        rightBtn.style.top = `${centerY}px`;
    };
    const queueAlign = () => {
        if (alignQueued) return;
        alignQueued = true;
        requestAnimationFrame(applyOffset);
    };

    queueAlign();
    window.addEventListener("resize", queueAlign, { passive: true });
    // Re-align whenever any image inside this wrapper finishes loading, since aspect-ratio
    // boxes can shift slightly once the real image (vs. the placeholder) is in place.
    // Delegated on the wrapper itself (capture phase) so it keeps working for images
    // inside slides that are swapped in later, not just the ones present at init time.
    wrapper.addEventListener("load", (e) => {
        if (e.target && e.target.tagName === "IMG") queueAlign();
    }, true);

    // Expose this carousel's re-align trigger so navigateTo() can force a fresh
    // recalculation when the home page becomes visible again — fixes the arrows drifting
    // toward the top after submitting a form and returning to the home page.
    sliderRealignCallbacks.push(queueAlign);
}

/* =====================================================================================
   HARDWARE / GESTURE BACK-BUTTON NAVIGATION
   Maps the phone's physical back button (and the browser's back gesture) onto exact,
   single-step layer transitions. Every page/overlay the user opens pushes one History
   entry, so one back press always undoes exactly one layer:
     - Dashboard / Game -> Home directly (one press)
     - Fill the Details: back disabled entirely (only the "BACK TO HOME" button works)
     - Confirm Details: back acts like EDIT (returns to Fill the Details)
     - Submission Successful: back disabled entirely (only the on-screen button works)
     - Past Prizes popup + image preview: 1st press closes the preview, 2nd closes the
       popup, landing back on Home at the exact same scroll position
     - Dashboard winner popup + image preview: 1st press closes the preview, 2nd closes
       the winner popup, 3rd leaves the Dashboard for Home
   A single in-memory stack (navLayerStack) tracks one entry per History push, and one
   popstate listener undoes exactly its top entry per press.
===================================================================================== */

const TRAPPED_LAYERS = new Set();
const TOP_LEVEL_LAYERS = new Set(["home", "dashboard", "game"]);

// Primary top-level pages (the three bottom-nav tabs). Direct switches between these
// always land at the top, instantly. Returning to one of them from a sub-section/detail
// layer (Fill the Details, Confirm, Success, See More, etc.) instead restores exactly the
// scroll position the user had before they left — tracked here per page id.
const TOP_LEVEL_PAGE_IDS = new Set(["page-home", "page-dashboard", "page-game"]);
let topLevelScrollMemory = {};

const PAGE_ID_TO_LAYER = {
    "page-home": "home",
    "page-dashboard": "dashboard",
    "page-game": "game",
    "page-form": "form",
    "page-confirm": "confirm",
    "page-success": "success",
    "page-see-more": "see-more"
};

let navLayerStack = ["home"];
// Set right before any history.back() call WE make ourselves (EDIT button, close-X
// buttons, "BACK TO HOME" buttons, etc.) so the resulting popstate knows this was an
// explicit on-screen action rather than a genuine hardware/gesture back press — the
// only kind the Fill Details / Submission Successful trap is meant to swallow.
let intentionalBackInProgress = false;

// Establishes the base History entry for this session. Nothing is ever popped below it.
history.replaceState({ tzBase: true }, "");

// We own scroll restoration ourselves (see TOP_LEVEL_PAGE_IDS / topLevelScrollMemory
// above) instead of letting the browser silently re-apply its own remembered offset on
// a history navigation, which is what produced the visible auto-scroll-down bug.
if ("scrollRestoration" in history) {
    history.scrollRestoration = "manual";
}

function currentNavLayer() {
    return navLayerStack[navLayerStack.length - 1];
}

function pushNavLayer(layerId) {
    navLayerStack.push(layerId);
    history.pushState({ tzLayer: layerId }, "");
}

function replaceNavLayer(layerId) {
    navLayerStack[navLayerStack.length - 1] = layerId;
    history.replaceState({ tzLayer: layerId }, "");
}

function resetNavLayerToHome() {
    navLayerStack = ["home"];
    history.replaceState({ tzBase: true }, "");
}

// Simulates a single hardware back press programmatically — used by on-screen controls
// (EDIT, close-X buttons, See More's own close button) that are specified to behave
// exactly like a physical back press, so both paths share the one popstate handler below.
function goBackOneNavLayer() {
    intentionalBackInProgress = true;
    history.back();
}

// Launches the standalone game experience. Uses JavaScript navigation (rather than a
// plain <a> tag) so it stays consistent with the app's onclick-driven navigation style
// and so a hook is available here later if pre-launch checks are ever needed.
window.openGame = function() {
    window.location.href = "game/game.html";
};

window.navigateTo = function(targetPageId) {
    const creditOverlay = document.getElementById("credit-modal-overlay");
    if (creditOverlay && !creditOverlay.classList.contains("hidden")) {
        if (typeof closeCreditModal === "function") closeCreditModal();
        if (currentNavLayer() === "credit-modal") navLayerStack.pop();
    }
    if (targetPageId === 'page-form' && (liveEventStatus === "closed" || registrationWindowExpired)) {
        customAlert("EVENT ENDED", "This event is currently closed. Submissions are no longer accepted.", "error");
        return;
    }

    const layerId = PAGE_ID_TO_LAYER[targetPageId];
    if (!layerId) {
        applyPageTransition(targetPageId);
        return;
    }

    // Requesting the layer directly beneath the current top (Confirm's EDIT button
    // targeting Fill the Details, or a "BACK TO HOME"/tab button targeting Home from one
    // level up) is functionally identical to a single back press — route it through the
    // same history.back() + popstate path instead of growing the stack with a duplicate.
    const parentLayer = navLayerStack.length > 1 ? navLayerStack[navLayerStack.length - 2] : null;
    if (layerId === parentLayer) {
        goBackOneNavLayer();
        return;
    }

    if (layerId === "home") {
        resetNavLayerToHome();
    } else if (layerId === "see-more") {
        if (currentNavLayer() !== "see-more") pushNavLayer("see-more");
    } else if (TOP_LEVEL_LAYERS.has(layerId)) {
        if (navLayerStack.length <= 1) pushNavLayer(layerId);
        else replaceNavLayer(layerId);
    } else {
        pushNavLayer(layerId);
    }

    applyPageTransition(targetPageId);
};

// Applies the actual close/return effect for whichever layer a back press (or an
// on-screen control acting like one) just removed.
function applyNavLayerRemoval(removedLayer) {
    switch (removedLayer) {
        case "image-preview":
            closeImagePreviewModal();
            break;
        case "winner-modal":
            closeWinnerModal();
            break;
        case "credit-modal":
            if (typeof closeCreditModal === "function") closeCreditModal();
            break;
        case "country-modal":
            closeCountryModalDom();
            break;
        case "confirm":
            applyPageTransition("page-form");
            break;
        default:
            // see-more, dashboard, game, form, and success all resolve back to Home.
            applyPageTransition("page-home");
            break;
    }
}

window.addEventListener("popstate", () => {
    const wasIntentional = intentionalBackInProgress;
    intentionalBackInProgress = false;

    const topLayer = currentNavLayer();

    // Genuine hardware/gesture back press while a trapped page is open: swallow it and
    // re-plant a fresh entry so the next press is caught the same way — a consumed entry
    // doesn't grow back on its own. On-screen controls that route through
    // goBackOneNavLayer() are exempt, since they ARE the page's sanctioned exit.
    if (!wasIntentional && TRAPPED_LAYERS.has(topLayer) && navLayerStack.length > 1) {
        history.pushState({ tzLayer: topLayer }, "");
        return;
    }

    if (navLayerStack.length <= 1) {
        // Already at the Home base — nothing above it to close/undo. Do nothing at all
        // (in particular, no scroll change) and let the press fall through natively.
        return;
    }

    navLayerStack.pop();
    applyNavLayerRemoval(topLayer);
});

/* =====================================================================================
   CORE PAGE / OVERLAY TRANSITION
   Pure DOM effect of moving to a given page id — no History/back-stack bookkeeping.
   Called by navigateTo() (which owns the stack) and by the back-button handler above
   when it needs to re-apply this same visual effect for a pop.
===================================================================================== */
function applyPageTransition(targetPageId) {
    const seeMorePage = document.getElementById("page-see-more");
    const seeMoreIsOpen = seeMorePage.classList.contains("active");

    // "See More" (Past Prizes) is a full-screen overlay layered on top of whatever real page
    // is already active underneath (normally Home) — it is NEVER allowed to hide that page or
    // touch the window's scroll position. Previously, opening it hid the Home page entirely,
    // which collapsed the document's scrollable height and forced the browser to silently
    // reset scroll to 0; closing it then had to restore that offset, which produced a visible
    // re-scroll animation. Leaving the underlying page active the whole time means there is
    // nothing to freeze and nothing to restore — the background simply never moves.
    if (targetPageId === "page-see-more") {
        if (!seeMoreIsOpen) {
            // Remember exactly where Home (or whichever top-level page is underneath) was
            // scrolled to, so closing See More can be a no-op for scroll (see below) even
            // though this whole block is left untouched from before.
            const activeBeneath = document.querySelector(".view-page.active:not(#page-see-more)");
            if (activeBeneath && TOP_LEVEL_PAGE_IDS.has(activeBeneath.id)) {
                topLevelScrollMemory[activeBeneath.id] = window.scrollY;
            }
            seeMorePage.classList.add("active");
            lockBodyScroll();
            updateBottomNavState(targetPageId);
        }
        return;
    }

    const underlyingActiveNode = document.querySelector(".view-page.active:not(#page-see-more)");
    const underlyingActiveId = underlyingActiveNode ? underlyingActiveNode.id : null;

    if (seeMoreIsOpen) {
        seeMorePage.classList.remove("active");
        unlockBodyScroll();
        // Closing back onto the same page that was already showing underneath (the normal
        // close-button / back-button path) — that page never left, so leave scroll exactly
        // where the user had it instead of forcing a jump to the top.
        if (targetPageId === underlyingActiveId) {
            updateBottomNavState(targetPageId);
            if (targetPageId === "page-home") refreshHomeCarousels();
            return;
        }
    }

    // A sub-section/detail layer (Fill the Details, Confirm, Success, etc.) is about to
    // hide a top-level page — remember its scroll position before it disappears, so
    // coming back to it later can restore this exact spot instead of losing it.
    if (underlyingActiveId && TOP_LEVEL_PAGE_IDS.has(underlyingActiveId) && underlyingActiveId !== targetPageId) {
        topLevelScrollMemory[underlyingActiveId] = window.scrollY;
    }

    if (underlyingActiveId === "page-form" && targetPageId !== "page-confirm") {
        resetRegistrationForm();
    } else if (underlyingActiveId === "page-confirm" && targetPageId !== "page-form" && targetPageId !== "page-success") {
        resetRegistrationForm();
    }
    if (targetPageId === "page-form" && underlyingActiveId === "page-confirm") {
        restoreFormFromStagingCache();
    }

    document.querySelectorAll(".view-page").forEach(page => page.classList.remove("active"));
    const targetNode = document.getElementById(targetPageId);
    if (targetNode) {
        targetNode.classList.add("active");

        // Returning to a top-level page (Home/Dashboard/Game) from underneath a
        // sub-section/detail layer restores the exact scroll position the user had before
        // they left it. A direct primary switch between top-level pages themselves (tab
        // taps, or Home<->Dashboard<->Game in any order) instead always lands at the very
        // top. Either way the jump is instant — explicitly overriding the page's smooth
        // scroll-behavior — so there is never a visible auto-scrolling motion on screen.
        const isReturningFromSubsection = underlyingActiveId && !TOP_LEVEL_PAGE_IDS.has(underlyingActiveId);
        const restoreTop = (TOP_LEVEL_PAGE_IDS.has(targetPageId) && isReturningFromSubsection)
            ? (topLevelScrollMemory[targetPageId] || 0)
            : 0;
        if (window.scrollY !== restoreTop) {
            window.scrollTo({ top: restoreTop, left: 0, behavior: "instant" });
        }
    }
    updateBottomNavState(targetPageId);

    if (targetPageId === "page-home" || targetPageId === "page-game") {
        requestAnimationFrame(refreshHomeCarousels);
    }
}

// Unified re-init entry point for every "Latest Price" / "Past Price" / "Notice Board" swipe
// carousel on the home page: forces both arrow-visibility state and arrow vertical alignment
// to be recalculated against the page's real, currently-laid-out dimensions.
/* =====================================================================================
   CAROUSEL REFRESH & BOTTOM-NAV STATE
===================================================================================== */

function refreshHomeCarousels() {
    sliderArrowUpdateCallbacks.forEach(fn => fn());
    sliderRealignCallbacks.forEach(fn => fn());
}

function updateBottomNavState(pageId) {
    const navBar = document.getElementById("bottom-nav-bar");
    const homeBtn = document.getElementById("nav-btn-home");
    const dashBtn = document.getElementById("nav-btn-dashboard");
    const gameBtn = document.getElementById("nav-btn-game");
    if (!navBar || !homeBtn || !dashBtn) return;

    const visiblePages = ["page-home", "page-dashboard", "page-see-more", "page-game"];
    if (visiblePages.includes(pageId)) {
        navBar.classList.remove("hidden");
        document.body.classList.add("has-bottom-nav");
    } else {
        navBar.classList.add("hidden");
        document.body.classList.remove("has-bottom-nav");
    }

    const isDash = pageId === "page-dashboard";
    const isGame = pageId === "page-game";
    const isHome = !isDash && !isGame;

    dashBtn.classList.toggle("active", isDash);
    if (gameBtn) gameBtn.classList.toggle("active", isGame);
    homeBtn.classList.toggle("active", isHome);

    const dHome = document.getElementById("desktop-nav-home");
    const dDash = document.getElementById("desktop-nav-dashboard");
    const dGame = document.getElementById("desktop-nav-game");
    if (dHome) dHome.classList.toggle("active", isHome);
    if (dDash) dDash.classList.toggle("active", isDash);
    if (dGame) dGame.classList.toggle("active", isGame);

    const mobileFab = document.getElementById("mobile-credit-fab");
    if (mobileFab) {
        const showFab = ["page-home", "page-dashboard", "page-game"].includes(pageId);
        mobileFab.classList.toggle("hidden", !showFab);
    }

    // Strictly enforce freezing the main body context exclusively for the dashboard
    document.body.classList.toggle("dashboard-active", isDash);
    document.documentElement.classList.toggle("dashboard-active", isDash);
    if (isDash) syncDashboardMascotReserve();

    document.body.classList.toggle("game-active", isGame);
    document.documentElement.classList.toggle("game-active", isGame);
    if (isGame) {
        const gamePage = document.getElementById("page-game");
        if (gamePage && navBar && navBar.offsetHeight > 0) {
            gamePage.style.setProperty("--dash-nav-height", navBar.offsetHeight + "px");
        }
    }
}

function syncDashboardMascotReserve() {
    const page = document.getElementById("page-dashboard");
    const img = document.querySelector("#dashboard-mascot-wrapper .dashboard-mascot-img.active");
    if (!page || !img) return;
    const nav = document.getElementById("bottom-nav-bar");
    if (nav && nav.offsetHeight > 0) page.style.setProperty("--dash-nav-height", nav.offsetHeight + "px");
    const apply = () => {
        const h = img.getBoundingClientRect().height;
        const overlap = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--dash-mascot-overlap")) || 0;
        if (h > 0) page.style.setProperty("--dash-mascot-reserve", Math.max(0, h + overlap) + "px");
    };
    apply();
    if (!img.complete) img.addEventListener("load", apply, { once: true });
}
window.addEventListener("resize", () => {
    if (document.body.classList.contains("dashboard-active")) syncDashboardMascotReserve();
}, { passive: true });

// Tracks which Dashboard sub-tab (Registered vs Winners) is currently showing, so the
// hardware/gesture back-guard below can step back to the default "Registered" tab first
// before leaving the Dashboard entirely, instead of always jumping straight Home.
window.switchPublicTab = function(targetTabId) {
    document.querySelectorAll(".public-tab-content").forEach(tab => tab.classList.remove("active"));
    document.querySelectorAll(".public-tabs-nav .p-tab-btn").forEach(btn => btn.classList.remove("active"));
    document.getElementById(targetTabId).classList.add("active");
    const activeBtn = Array.from(document.querySelectorAll(".public-tabs-nav .p-tab-btn")).find(btn => (btn.getAttribute("onclick") || "").includes(targetTabId));
    if (activeBtn) activeBtn.classList.add("active");

    // Instant (0ms) mascot header swap — images are preloaded, so this is a direct
    // class toggle with no fade/transition, matching the zero-latency tab switch.
    const registeredMascot = document.getElementById("dash-mascot-registered");
    const winnersMascot = document.getElementById("dash-mascot-winners");
    if (registeredMascot && winnersMascot) {
        const showWinners = targetTabId === "public-history-tab";
        registeredMascot.classList.toggle("active", !showWinners);
        winnersMascot.classList.toggle("active", showWinners);
    }
}

function closeCountryModalDom() {
    const modal = document.getElementById("country-modal-overlay");
    if (modal && !modal.classList.contains("hidden")) {
        unlockBodyScroll();
        modal.classList.add("hidden");
    }
}

window.toggleCountryModal = function(shouldShow) {
    const modal = document.getElementById("country-modal-overlay");
    if (shouldShow) {
        if (modal.classList.contains("hidden")) {
            lockBodyScroll();
            if (currentNavLayer() !== "country-modal") pushNavLayer("country-modal");
        }
        modal.classList.remove("hidden");
        document.getElementById("country-search-bar").value = "";
        document.getElementById("custom-country-input").value = "";
        populateCountryList(countryDataList);
    } else {
        if (currentNavLayer() === "country-modal") {
            goBackOneNavLayer();
        } else {
            closeCountryModalDom();
        }
    }
}

/* =====================================================================================
   COUNTRY CODE PICKER MODAL
===================================================================================== */

function populateCountryList(list) {
    const ul = document.getElementById("dynamic-country-list");
    let html = "";
    list.forEach(country => {
        html += `<li onclick="selectCountryCode('${country.flag}', '${country.code}')">
                    <span class="flag-icon">${country.flag}</span> ${country.name} (${country.code})
                 </li>`;
    });
    ul.innerHTML = html;
}

/* PERF: same rAF-debounce pattern used by filterPublicDashboard() above — batches the
   filter pass onto the next animation frame so a fast typist or a held-down key produces
   one re-render instead of one per keystroke. Harmless at ~70 countries today, but keeps
   every search input in the app on one consistent, scalable pattern. */
let countryFilterFrameQueued = false;

function applyCountryModalFilter() {
    const searchBar = document.getElementById("country-search-bar");
    if (!searchBar) return;
    const term = searchBar.value.trim().toLowerCase();
    const filtered = countryDataList.filter(c => c.name.toLowerCase().startsWith(term) || c.code.startsWith(term));
    populateCountryList(filtered);
}

window.filterCountryModal = function() {
    if (countryFilterFrameQueued) return;
    countryFilterFrameQueued = true;
    requestAnimationFrame(() => {
        countryFilterFrameQueued = false;
        applyCountryModalFilter();
    });
}

window.selectCountryCode = function(flagEmoji, codeText) {
    formStagingCache.countryFlag = flagEmoji;
    formStagingCache.countryDialCode = codeText;
    document.getElementById("country-selector-btn").innerText = `${flagEmoji} ${codeText}`;
    toggleCountryModal(false);
}

window.enforceCustomCodeRule = function(input) {
    let val = input.value.replace(/[^0-9]/g, '');
    if (val.length > 0) { input.value = "+" + val; } else { input.value = ""; }
}

window.applyCustomCountryCode = function() {
    let val = document.getElementById("custom-country-input").value;
    if (val === "" || val === "+" || val.length < 2) {
        customAlert("Invalid Code", "Please enter a valid country code with numbers.", "error");
        return;
    }
    formStagingCache.countryFlag = "🌐";
    formStagingCache.countryDialCode = val;
    document.getElementById("country-selector-btn").innerText = `🌐 ${val}`;
    toggleCountryModal(false);
}

function resetRegistrationForm() {
    ["input-name", "input-age", "input-phone", "input-gameid"].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.value = "";
    });
    const countryBtn = document.getElementById("country-selector-btn");
    if (countryBtn) countryBtn.innerText = `${DEFAULT_COUNTRY_FLAG} ${DEFAULT_COUNTRY_CODE}`;
    formStagingCache = { name: "", age: "", countryFlag: DEFAULT_COUNTRY_FLAG, countryDialCode: DEFAULT_COUNTRY_CODE, phoneNumber: "", gameId: "" };
}

function restoreFormFromStagingCache() {
    const nameEl = document.getElementById("input-name");
    const ageEl = document.getElementById("input-age");
    const phoneEl = document.getElementById("input-phone");
    const gameIdEl = document.getElementById("input-gameid");
    const countryBtn = document.getElementById("country-selector-btn");

    if (nameEl) nameEl.value = formStagingCache.name || "";
    if (ageEl) ageEl.value = formStagingCache.age ? String(formStagingCache.age) : "";
    if (phoneEl) phoneEl.value = formStagingCache.phoneNumber || "";
    if (gameIdEl) gameIdEl.value = formStagingCache.gameId || "";
    if (countryBtn) {
        const flag = formStagingCache.countryFlag || DEFAULT_COUNTRY_FLAG;
        const code = formStagingCache.countryDialCode || DEFAULT_COUNTRY_CODE;
        countryBtn.innerText = `${flag} ${code}`;
    }
}

window.processFormSubmission = async function() {
    const nameVal = document.getElementById("input-name").value.trim();
    const ageVal = parseInt(document.getElementById("input-age").value, 10);
    const phoneVal = document.getElementById("input-phone").value.trim();
    let gameIdVal = document.getElementById("input-gameid").value.trim();

    if (!nameVal || isNaN(ageVal) || !phoneVal || !gameIdVal) {
        await customAlert("Missing Fields", "Please completely fill out all fields before submitting.", "error");
        return;
    }
    if (ageVal < 1 || ageVal > 99) {
        await customAlert("Invalid Age", "Please provide a valid age between 1 and 99.", "error");
        return;
    }
    // Minimum-length guards: the live keystroke sanitizers only restrict *character set*
    // (letters/spaces for name, digits for phone, forced "#" prefix for Game ID), so a
    // single-character value previously sailed through as "valid" and reached Firestore.
    if (nameVal.length < 2) {
        await customAlert("Invalid Name", "Please enter your full name (at least 2 characters).", "error");
        return;
    }
    if (phoneVal.length < 7) {
        await customAlert("Invalid Phone Number", "Please enter a valid WhatsApp number (at least 7 digits).", "error");
        return;
    }
    if (gameIdVal.replace(/^#/, "").length < 3) {
        await customAlert("Invalid Game ID", "Game ID must be at least 3 characters after the \"#\".", "error");
        return;
    }

    // Only a still-live entry (pending review or already approved) should block a resubmission.
    // Entries the Admin Panel has marked "removed" or "disqualified" are free to be reused.
    const blockingStatuses = ["pending", "approved"];
    const existsInSubmissions = activeFirestoreSubmissionsSnapshot.some(sub => sub.gameId === gameIdVal && blockingStatuses.includes(sub.status));
    const existsInWinners = activeFirestoreWinnerHistorySnapshot.some(win => win.gameId === gameIdVal);

    if (existsInSubmissions || existsInWinners) {
        await customAlert("DUPLICATE ID FOUND", "Game ID already submitted. Please check your ID or wait for the next giveaway season.", "error");
        return;
    }

    formStagingCache.name = nameVal;
    formStagingCache.age = ageVal;
    formStagingCache.phoneNumber = phoneVal;
    formStagingCache.gameId = gameIdVal;

    document.getElementById("confirm-name").innerText = formStagingCache.name;
    document.getElementById("confirm-age").innerText = formStagingCache.age;
    document.getElementById("confirm-phone").innerText = `${formStagingCache.countryDialCode} ${formStagingCache.phoneNumber}`;
    document.getElementById("confirm-gameid").innerText = formStagingCache.gameId;

    navigateTo("page-confirm");
}

/* SPLIT-DOCUMENT ENTRY WRITE
   Firestore read rules are all-or-nothing per document, and this site's public dashboard
   and duplicate-ID check both require public read access to entries. Keeping the phone
   number on that same document therefore made every entrant's WhatsApp number readable by
   anyone on the internet. The entry is now split across two documents sharing one id:

     submissions/{id}          name, gameId, status, timestamp   — public read
     submission_contacts/{id}  phoneNumber, age                  — admin read only

   Both are committed in a single writeBatch, so an entry can never land half-written.
   The Admin Panel and Lucky Draw (both authenticated) re-join them by id. */
/* =====================================================================================
   REGISTRATION FORM SUBMISSION
===================================================================================== */

let submissionInFlight = false;
window.commitSubmissionToFirebase = async function() {
    if (!window.FirebaseBridge) {
        await customAlert("Connection Error", "Data Engine connection failed.", "error");
        return;
    }
    // Double-tap guard: without this, an impatient second tap on SUBMIT fires a second
    // batch before the first resolves and the entrant is registered twice.
    if (submissionInFlight) return;
    submissionInFlight = true;

    const submitBtn = document.querySelector("#page-confirm .btn-success-action");
    if (submitBtn) submitBtn.disabled = true;

    try {
        const { db, doc, collection, writeBatch } = window.FirebaseBridge;

        // Generate the shared id up front so both halves are addressable by the same key.
        const entryRef = doc(collection(db, "submissions"));
        const contactRef = doc(db, "submission_contacts", entryRef.id);
        const createdAt = Date.now();

        const batch = writeBatch(db);
        batch.set(entryRef, {
            name: formStagingCache.name,
            gameId: formStagingCache.gameId,
            status: "pending",
            timestamp: createdAt
        });
        batch.set(contactRef, {
            phoneNumber: `${formStagingCache.countryDialCode} ${formStagingCache.phoneNumber}`,
            age: formStagingCache.age,
            timestamp: createdAt
        });
        await batch.commit();

        resetRegistrationForm();

        navigateTo("page-success");
    } catch (err) {
        console.error("Firebase Fault:", err);
        await customAlert("Error", "Failed to securely stream data records over server infrastructure.", "error");
    } finally {
        submissionInFlight = false;
        if (submitBtn) submitBtn.disabled = false;
    }
}

/* PERF: the search box fires oninput on every keystroke, and each call walked every row in
   the list doing two getAttribute() reads plus a class write. On a long entrant list that
   is a full style recalculation per character typed, which is precisely what makes typing
   feel sticky on a phone.

   Two fixes: the actual work is debounced onto the next animation frame (so holding a key
   down or a fast typist produces one pass, not one per character), and each row's class is
   only written when its visibility actually changes — an unchanged row costs nothing. */
/* =====================================================================================
   DASHBOARD SEARCH / SORT / FILTER
===================================================================================== */

let filterFrameQueued = false;

function applyPublicDashboardFilter() {
    const searchBar = document.getElementById("public-search-bar");
    if (!searchBar) return;
    const queryTerm = searchBar.value.trim().toUpperCase();
    const listRows = document.querySelectorAll("#public-players-list .player-row-item");
    listRows.forEach(row => {
        const idText = (row.getAttribute("data-gameid") || "").toUpperCase();
        const nameText = (row.getAttribute("data-name") || "").toUpperCase();
        const shouldShow = !queryTerm || idText.startsWith(queryTerm) || nameText.startsWith(queryTerm);
        const isHidden = row.classList.contains("hidden");
        if (shouldShow === isHidden) row.classList.toggle("hidden", !shouldShow);
    });
}

window.filterPublicDashboard = function() {
    if (filterFrameQueued) return;
    filterFrameQueued = true;
    requestAnimationFrame(() => {
        filterFrameQueued = false;
        applyPublicDashboardFilter();
    });
}

/* =====================================================================================
   KEYBOARD-AWARE AUTO-SCROLL (Dashboard search + Country modal search)
   Both #public-search-bar (Dashboard) and #country-search-bar (Select Country modal)
   sit inside layouts that are deliberately body-scroll-locked (body.dashboard-active
   and body.modal-scroll-lock), so the normal "page scrolls up when the keyboard opens"
   behavior never happens on its own here — the soft keyboard just overlaps whatever was
   at the bottom of the screen. window.visualViewport reports the real, keyboard-aware
   viewport size/offset on every modern mobile browser, so it's used here to detect the
   keyboard and nudge only the relevant panel, without touching document/body scroll or
   any Firestore/data logic.
===================================================================================== */
function setupKeyboardAvoidance() {
    if (!window.visualViewport) return; // unsupported browser: no-op, layout is untouched
    const vv = window.visualViewport;
    const KEYBOARD_THRESHOLD_PX = 80; // ignore tiny viewport jitters (browser UI chrome, etc.)

    // ---- Dashboard search: pin bottom nav at resting position & nudge panel up ----
    const publicSearchInput = document.getElementById("public-search-bar");
    const dashPanel = document.querySelector(".max-width-dashboard");
    const bottomNavBar = document.querySelector(".bottom-nav-bar");

    const dashPage = document.getElementById("page-dashboard");
    if (publicSearchInput && dashPanel && dashPage) {
        let restingViewportHeight = Math.max(window.innerHeight, vv.height + vv.offsetTop);
        let restingNavTop = null;
        let restingPanelTop = null;
        let focusTimers = [];

        const clearFocusTimers = () => {
            while (focusTimers.length) clearTimeout(focusTimers.pop());
        };

        window.addEventListener("resize", () => {
            if (document.activeElement !== publicSearchInput) {
                restingViewportHeight = Math.max(window.innerHeight, vv.height + vv.offsetTop);
                restingNavTop = null;
                restingPanelTop = null;
            }
        }, { passive: true });

        const lockDashboardGeometryAtRest = () => {
            if (window.innerWidth >= 960) return;
            if (!dashPage.dataset.kbLocked) {
                dashPage.dataset.kbLocked = "1";
                dashPage.style.height = `${Math.round(dashPage.getBoundingClientRect().height)}px`;
            }
            if (restingPanelTop === null) {
                restingPanelTop = Math.round(dashPanel.getBoundingClientRect().top);
            }
            if (bottomNavBar && bottomNavBar.dataset.kbPinned !== "1") {
                if (restingNavTop === null) {
                    restingNavTop = Math.round(bottomNavBar.getBoundingClientRect().top);
                }
                bottomNavBar.dataset.kbPinned = "1";
                bottomNavBar.style.bottom = "auto";
                bottomNavBar.style.top = `${restingNavTop}px`;
                bottomNavBar.style.zIndex = "400";
            }
        };

        const unlockDashboardGeometry = () => {
            if (dashPage.dataset.kbLocked) {
                delete dashPage.dataset.kbLocked;
                dashPage.style.height = "";
            }
            if (bottomNavBar) {
                delete bottomNavBar.dataset.kbPinned;
                bottomNavBar.style.bottom = "";
                bottomNavBar.style.top = "";
                bottomNavBar.style.zIndex = "";
            }
            restingNavTop = null;
            restingPanelTop = null;
        };

        const updateDashboardShift = () => {
            if (document.activeElement !== publicSearchInput || window.innerWidth >= 960) return;
            const keyboardHeight = Math.max(0, restingViewportHeight - (vv.height + vv.offsetTop));
            const maxSafeShift = restingPanelTop !== null ? Math.max(0, restingPanelTop - 10) : 210;
            const shiftPx = keyboardHeight > KEYBOARD_THRESHOLD_PX
                ? Math.min(Math.round(keyboardHeight * 0.85), maxSafeShift)
                : maxSafeShift;
            if (shiftPx > 0) {
                dashPanel.classList.add("kb-shift-active");
                dashPanel.style.transform = `translate3d(0, -${shiftPx}px, 0)`;
            }
        };

        publicSearchInput.addEventListener("focus", () => {
            if (window.innerWidth >= 960) return;
            restingViewportHeight = Math.max(restingViewportHeight, window.innerHeight, vv.height + vv.offsetTop);
            lockDashboardGeometryAtRest();
            clearFocusTimers();
            requestAnimationFrame(updateDashboardShift);
            [60, 180, 320].forEach((delay) => {
                focusTimers.push(setTimeout(updateDashboardShift, delay));
            });
            vv.addEventListener("resize", updateDashboardShift);
            vv.addEventListener("scroll", updateDashboardShift);
        });

        publicSearchInput.addEventListener("blur", () => {
            clearFocusTimers();
            vv.removeEventListener("resize", updateDashboardShift);
            vv.removeEventListener("scroll", updateDashboardShift);
            dashPanel.classList.remove("kb-shift-active");
            dashPanel.style.transform = "";
            unlockDashboardGeometry();
        });
    }

    // ---- "SELECT COUNTRY" modal search input ---------------------------------------
    const countrySearchInput = document.getElementById("country-search-bar");
    const countryOverlay = document.getElementById("country-modal-overlay");
    const countryModalBox = document.querySelector(".country-modal-box");

    if (countrySearchInput && countryOverlay && countryModalBox) {
        const raiseCountryModal = () => {
            if (document.activeElement !== countrySearchInput) return;
            const keyboardHeight = Math.max(0, window.innerHeight - (vv.height + vv.offsetTop));
            if (keyboardHeight > KEYBOARD_THRESHOLD_PX) {
                // Re-anchor the modal to the top of the shrunk viewport (instead of its
                // normal vertical-center) with a light offset, so the country list and the
                // custom-country-code section stay fully visible above the keyboard.
                countryOverlay.style.alignItems = "flex-start";
                countryModalBox.style.marginTop = "12px";
            } else {
                countryOverlay.style.alignItems = "";
                countryModalBox.style.marginTop = "";
            }
        };

        countrySearchInput.addEventListener("focus", () => {
            requestAnimationFrame(() => setTimeout(raiseCountryModal, 50));
            vv.addEventListener("resize", raiseCountryModal);
        });
        countrySearchInput.addEventListener("blur", () => {
            vv.removeEventListener("resize", raiseCountryModal);
            countryOverlay.style.alignItems = "";
            countryModalBox.style.marginTop = "";
        });
    }
}

window.handleSeeMoreOverlayClick = function(e) {
    if (!e.target.closest('.see-more-panel')) {
        navigateTo('page-home');
    }
}

window.toggleDashboardSort = function() {
    dashboardSortState++;
    if (dashboardSortState > 3) dashboardSortState = 1;
    
    const label = document.getElementById("sort-label");
    if (dashboardSortState === 1) label.innerText = "NEW";
    else if (dashboardSortState === 2) label.innerText = "OLD";
    else label.innerText = "A-Z";
    
    buildPublicDashboardUI();
}

/* =====================================================================================
   EVENT STATUS (OPEN / ENDED) UI STATE
===================================================================================== */

function updateEventUiState() {
    const banner = document.getElementById("event-ended-banner");
    const homeBtn = document.getElementById("home-giveaway-btn");
    const giveawayImg = document.getElementById("home-giveaway-image");
    const timerWrap = document.getElementById("reg-timer-wrapper");
    const heroSection = document.getElementById("home-hero-section");
    if (!banner || !homeBtn) return;

    const isClosed = (liveEventStatus === "closed") || registrationWindowExpired;
    // Only "deployed" mode (admin set a custom time + Deploy) has an endsAt on the event doc.
    // Manual-start mode flips status to "open" without ever setting endsAt, which is exactly
    // the signal we use here to keep the Registration Time timer hidden during Manual Active.
    const isDeployedActive = !isClosed && !!currentEventEndsAt;

    if (timerWrap) {
        timerWrap.classList.toggle("timer-collapsed", !isDeployedActive);
    }

    const setHeroAsset = (localUrl, key) => {
        if (!giveawayImg || giveawayImg.dataset.assetKey === key) return;
        giveawayImg.dataset.assetKey = key;
        giveawayImg.dataset.assetFallbackApplied = "";
        giveawayImg.onerror = () => {
            if (giveawayImg.dataset.assetFallbackApplied === "1" || !window.TZAssets) return;
            giveawayImg.dataset.assetFallbackApplied = "1";
            giveawayImg.src = window.TZAssets.getImageFallback(key);
        };
        giveawayImg.src = localUrl;
    };

    if (isClosed) {
        banner.classList.remove("hidden");
        homeBtn.classList.add("hidden");
        setHeroAsset(GIVEAWAY_ENDED_IMAGE, "giveawayEnded");
    } else {
        banner.classList.add("hidden");
        homeBtn.classList.remove("hidden");
        setHeroAsset(GIVEAWAY_DEFAULT_IMAGE, "giveawayDefault");
    }

    // Reveal only now that the correct asset/banner for the real status has been set above —
    // removes the guard added in index.html, so the section becomes visible in a single,
    // already-correct frame instead of flashing the wrong state first.
    if (heroSection) heroSection.classList.remove("event-state-pending");
}

/* PERF: element lookups are cached once (getElementById on four nodes, once per second,
   forever, is pure waste) and each node is only written when its value actually changed.
   Assigning identical text to a node still dirties it for style recalculation, so on a
   typical tick this now touches exactly one element (seconds) instead of four. */
/* =====================================================================================
   REGISTRATION COUNTDOWN TIMER
===================================================================================== */

const regTimerNodes = { d: null, h: null, m: null, s: null, resolved: false };
function setRegTimerDisplay(d, h, m, s) {
    if (!regTimerNodes.resolved) {
        regTimerNodes.d = document.getElementById("rt-days");
        regTimerNodes.h = document.getElementById("rt-hours");
        regTimerNodes.m = document.getElementById("rt-minutes");
        regTimerNodes.s = document.getElementById("rt-seconds");
        regTimerNodes.resolved = true;
    }
    const pad = n => String(Math.max(0, n)).padStart(2, '0');
    const write = (el, val) => { if (el && el.textContent !== val) el.textContent = val; };
    write(regTimerNodes.d, pad(d));
    write(regTimerNodes.h, pad(h));
    write(regTimerNodes.m, pad(m));
    write(regTimerNodes.s, pad(s));
}

function formatInTimeOnDate(timestamp) {
    const d = new Date(timestamp);
    const datePart = d.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' });
    const timePart = d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: true });
    return `${datePart}, ${timePart}`;
}

function setInTimeOnText(endTimestamp) {
    const el = document.getElementById("in-time-on-text");
    if (!el) return;
    if (!endTimestamp) {
        el.classList.add("hidden");
        el.innerHTML = "";
        return;
    }
    el.innerHTML = `End On: <span>${formatInTimeOnDate(endTimestamp)}</span>`;
    el.classList.remove("hidden");
}

function startRegistrationCountdown(endTimestamp) {
    if (registrationTimerInterval) { clearInterval(registrationTimerInterval); registrationTimerInterval = null; }
    setInTimeOnText(endTimestamp);

    const tick = () => {
        if (!endTimestamp) {
            setRegTimerDisplay(0, 0, 0, 0);
            registrationWindowExpired = false;
            updateEventUiState();
            return;
        }

        const diff = endTimestamp - Date.now();
        if (diff <= 0) {
            setRegTimerDisplay(0, 0, 0, 0);
            const changed = registrationWindowExpired !== true;
            registrationWindowExpired = true;
            if (changed) updateEventUiState();
            if (registrationTimerInterval) { clearInterval(registrationTimerInterval); registrationTimerInterval = null; }
            return;
        }

        // PERF: updateEventUiState() touches five elements, toggles classes and can swap an
        // <img> src. Calling it unconditionally on every one-second tick meant the browser
        // re-ran style/layout once a second forever, for a result that is identical 99.9% of
        // the time. It now only runs on an actual open/expired transition.
        const changed = registrationWindowExpired !== false;
        registrationWindowExpired = false;

        const totalSeconds = Math.floor(diff / 1000);
        const days = Math.floor(totalSeconds / 86400);
        const hours = Math.floor((totalSeconds % 86400) / 3600);
        const minutes = Math.floor((totalSeconds % 3600) / 60);
        const seconds = totalSeconds % 60;
        setRegTimerDisplay(days, hours, minutes, seconds);
        if (changed) updateEventUiState();
    };

    tick();
    if (endTimestamp) { registrationTimerInterval = setInterval(tick, 1000); }
}

/* =====================================================================================
   HOME PAGE — PAST PRIZES PREVIEW & "SEE MORE" GRID
===================================================================================== */

function buildHomePastPrizePreview() {
    const grid = document.getElementById("home-past-prize-grid");
    if (!grid) return;

    const previewItems = activePastPrizesData.slice(0, 3);
    let html = "";

    if (previewItems.length === 0) {
        html += `<div class="past-prize-cell-container"><div class="past-prize-cell empty-cell"><span>No Data Yet</span></div></div>`;
    } else {
        previewItems.forEach(item => {
            // Admin Panel writes this field as "imageUrl"; fall back to legacy "url" just in case.
            const imgUrl = item.imageUrl || item.url || "";
            const mediaMarkup = imgUrl
                ? `<img src="${escapeHtml(imgUrl)}" data-tz-orig-src="${escapeHtml(imgUrl)}" class="past-prize-thumb img-loading" alt="Past Prize" onload="this.classList.remove('img-loading')" onerror="handleTzImageError(this)">`
                : `<div class="prize-fallback-placeholder">${IMAGE_PLACEHOLDER_SVG_MARKUP}</div>`;
            const shineClass = imgUrl ? " has-shine" : "";
            html += `<div class="past-prize-cell-container">
                        <div class="past-prize-cell${shineClass}">
                            ${mediaMarkup}
                            ${item.caption ? `<div class="past-prize-cell-caption">${escapeHtml(item.caption)}</div>` : ''}
                        </div>
                     </div>`;
        });
    }

    html += `<div class="past-prize-cell-container">
                <div class="past-prize-cell see-more-cell" onclick="navigateTo('page-see-more')">
                    <span>SEE<br>MORE</span>
                </div>
             </div>`;

    grid.innerHTML = html;
}

function buildSeeMoreGrid() {
    const grid = document.getElementById("see-more-grid-container");
    if (!grid) return;

    if (activePastPrizesData.length === 0) {
        grid.innerHTML = `<div class="empty-state-text">No past prizes available yet.</div>`;
        return;
    }

    let html = "";
    activePastPrizesData.forEach((item, index) => {
        // Admin Panel writes this field as "imageUrl"; fall back to legacy "url" just in case.
        const imgUrl = item.imageUrl || item.url || "";
        const mediaMarkup = imgUrl
            ? `<img src="${escapeHtml(imgUrl)}" data-tz-orig-src="${escapeHtml(imgUrl)}" data-preview-url="${escapeHtml(imgUrl)}" class="see-more-img img-loading" alt="Past Prize" onload="this.classList.remove('img-loading')" onerror="handleTzImageError(this)">`
            : `<div class="see-more-img prize-fallback-placeholder">${IMAGE_PLACEHOLDER_SVG_MARKUP}</div>`;
        const shineClass = imgUrl ? " has-shine" : "";
        html += `<div class="see-more-cell-item${shineClass}">
                    ${mediaMarkup}
                    ${item.caption ? `<div class="see-more-caption-overlay"><p class="see-more-caption">${escapeHtml(item.caption)}</p></div>` : ''}
                 </div>`;
    });
    grid.innerHTML = html;
}

window.openImagePreview = function(url) {
    pushNavLayer("image-preview");

    const overlay = document.getElementById("image-preview-overlay");
    const img = document.getElementById("preview-full-image");
    const dlBtn = document.getElementById("download-preview-btn");
    
    img.onload = null;
    img.onerror = null;
    img.classList.add("img-loading");
    img.src = TRANSPARENT_PIXEL;
    img.onload = () => {
        img.classList.remove("img-loading");
    };
    img.onerror = () => {
        img.classList.remove("img-loading");
    };
    img.src = url;
    if (img.complete && img.naturalWidth > 0) {
        img.classList.remove("img-loading");
    }

    dlBtn.onclick = async () => {
        const confirmed = await customConfirm("DOWNLOAD IMAGE", "Are you sure you want to download this image?");
        if (!confirmed) return;

        showDownloadBanner("downloading", "Downloading image...");
        fetch(url)
            .then(resp => resp.blob())
            .then(blob => {
                const objUrl = window.URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.style.display = "none";
                a.href = objUrl;
                a.download = "TZERONE_Prize_Image.png";
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                setTimeout(() => window.URL.revokeObjectURL(objUrl), 2000);
                showDownloadBanner("complete", "Download complete");
            })
            .catch(() => {
                window.open(url, '_blank');
                showDownloadBanner("complete", "Download complete");
            });
    };
    
    if (overlay.classList.contains("hidden")) lockBodyScroll();
    overlay.classList.remove("hidden");
}

window.closeImagePreviewModal = function() {
    const overlay = document.getElementById("image-preview-overlay");
    if (!overlay.classList.contains("hidden")) unlockBodyScroll();
    overlay.classList.add("hidden");
}

// User-facing close (close-X button, backdrop tap): if the preview is the current back-
// stack layer, route it through a simulated back press so the stack stays in sync with
// what's on screen — otherwise a later hardware back press would silently do nothing.
window.dismissImagePreview = function() {
    if (currentNavLayer() === "image-preview") {
        goBackOneNavLayer();
    } else {
        closeImagePreviewModal();
    }
}

window.handleImagePreviewOverlayClick = function(e) {
    if (e.target.id === 'image-preview-overlay') {
        dismissImagePreview();
    }
}

/* =====================================================================================
   LIVE-STATE FALLBACK CACHE (localStorage)
   Every successful Firestore snapshot mirrors its resolved data into localStorage.
   If Firestore fails to load or a listener's connection drops mid-session, the last
   known-good payload is read back and re-applied through the exact same render path,
   so the UI never shows a blank/broken state — only slightly stale data.
===================================================================================== */
const TZ_CACHE_PREFIX = "tzerone_live_cache::";

function cacheLiveData(cacheKey, payload) {
    try {
        localStorage.setItem(TZ_CACHE_PREFIX + cacheKey, JSON.stringify({ payload, cachedAt: Date.now() }));
    } catch (e) {
        // Storage may be unavailable (private browsing) or full — fail silently, live data still renders.
    }
}

function readCachedLiveData(cacheKey) {
    try {
        const raw = localStorage.getItem(TZ_CACHE_PREFIX + cacheKey);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        return (parsed && parsed.payload !== undefined) ? parsed.payload : null;
    } catch (e) {
        return null;
    }
}

/* =====================================================================================
   APPLY-FUNCTIONS
   Pure UI-application layer shared by: live onSnapshot success callbacks, onSnapshot
   error callbacks (mid-session drop), and full offline bootstrap (Firebase never loaded).
   Keeping this logic in one place guarantees the live path and the fallback path always
   render identically.
===================================================================================== */
function applyLivePrizeConfig(imgUrl, captionStr) {
    const homeImg = document.getElementById("home-prize-image");
    const homePlaceholder = document.getElementById("home-prize-placeholder");
    const homeFrame = homeImg ? homeImg.closest(".prize-image-frame") : null;
    if (imgUrl) {
        if (homeImg && homeImg.dataset.tzOrigSrc !== imgUrl) {
            homeImg.classList.add("img-loading");
            if (homeFrame) homeFrame.classList.add("has-shine");
            // One automatic retry on a failed load before giving up and showing the
            // placeholder icon — recovers from transient network blips.
            attachImageRetryHandler(homeImg, imgUrl, () => {
                homeImg.classList.add("hidden");
                homeImg.classList.remove("img-loading");
                homeImg.removeAttribute("src");
                if (homeFrame) homeFrame.classList.remove("has-shine");
                if (homePlaceholder) homePlaceholder.classList.remove("hidden");
            });
            homeImg.src = imgUrl;
        }
        if (homeImg) homeImg.classList.remove("hidden");
        if (homeFrame) homeFrame.classList.add("has-shine");
        if (homePlaceholder) homePlaceholder.classList.add("hidden");
    } else {
        if (homeImg) { homeImg.classList.add("hidden"); homeImg.removeAttribute("src"); }
        if (homeFrame) homeFrame.classList.remove("has-shine");
        if (homePlaceholder) homePlaceholder.classList.remove("hidden");
    }
    const captionEl = document.getElementById("home-prize-caption");
    if (captionEl) captionEl.innerText = captionStr;

    // Conditional gradient overlay: only show the bottom caption gradient when actual
    // caption text is present, so an image with no caption renders clean edge-to-edge.
    const captionOverlay = document.getElementById("home-prize-caption-overlay");
    if (captionOverlay) captionOverlay.classList.toggle("hidden", !captionStr);
}

/* Dynamic Multi-Notice Board: renders one carousel-slide per notice item, using the
   exact same "prize-card ratio-1-1 > prize-image-frame" structure (image, fallback
   placeholder, caption overlay) as every other slide in this app, and reusing the
   identical .swipe-carousel-track / .slider-arrow touch-swipe framework already
   powering the Latest Prize / Past Prize carousel above it. Fully sandboxed to its
   own #notice-carousel-track element, so it never affects that other carousel. */
let activeNoticeItems = [];
function buildNoticeCarousel(items) {
    activeNoticeItems = Array.isArray(items) ? items : [];
    const track = document.getElementById("notice-carousel-track");
    if (!track) return;

    let html = "";
    if (activeNoticeItems.length === 0) {
        html = `<section class="carousel-slide">
                    <div class="latest-prize-section">
                        <h3 class="section-title">NOTICE</h3>
                        <div class="prize-card ratio-1-1">
                            <div class="prize-image-frame">
                                <div class="prize-fallback-placeholder">${IMAGE_PLACEHOLDER_SVG_MARKUP}</div>
                                <div class="prize-caption-overlay">
                                    <p class="prize-caption">No active notice at this time.</p>
                                </div>
                            </div>
                        </div>
                    </div>
                </section>`;
    } else {
        activeNoticeItems.forEach(item => {
            // Admin Panel writes this field as "imageUrl"; fall back to legacy "url" just in case.
            const imgUrl = item.imageUrl || item.url || "";
            const captionStr = item.caption || "";
            const mediaMarkup = imgUrl
                ? `<img src="${escapeHtml(imgUrl)}" data-tz-orig-src="${escapeHtml(imgUrl)}" alt="Notice" class="prize-image img-loading" loading="eager" fetchpriority="high" decoding="async" onload="this.classList.remove('img-loading')" onerror="handleTzImageError(this)">`
                : `<div class="prize-fallback-placeholder">${IMAGE_PLACEHOLDER_SVG_MARKUP}</div>`;
            // Only render the bottom gradient overlay when there is actual caption text —
            // otherwise the image displays clean edge-to-edge with no empty shadow.
            const captionMarkup = captionStr
                ? `<div class="prize-caption-overlay"><p class="prize-caption">${escapeHtml(captionStr)}</p></div>`
                : '';
            html += `<section class="carousel-slide">
                        <div class="latest-prize-section">
                            <h3 class="section-title">NOTICE</h3>
                            <div class="prize-card ratio-1-1">
                                <div class="prize-image-frame${imgUrl ? " has-shine" : ""}">
                                    ${mediaMarkup}
                                    ${captionMarkup}
                                </div>
                            </div>
                        </div>
                     </section>`;
        });
    }
    track.innerHTML = html;

    // Slide count changed (images/captions swapped in-place), so the arrow visibility
    // state and their vertical-center alignment against the (possibly new) image frame
    // element both need a fresh recalculation.
    refreshHomeCarousels();
}

function applyPastPrizeConfig(items) {
    activePastPrizesData = Array.isArray(items) ? items : [];
    buildHomePastPrizePreview();
    buildSeeMoreGrid();
}

function applyCreatorIconConfig(imgUrl, ratio) {
    const badgeImg = document.getElementById("creator-badge-icon");
    const badgePlaceholder = document.getElementById("creator-badge-placeholder");
    const badgeFrame = document.getElementById("creator-badge-frame");
    if (!badgeImg) return;

    if (imgUrl) {
        if (badgeImg.getAttribute("src") !== imgUrl) {
            badgeImg.src = imgUrl;
        }
        badgeImg.classList.remove("hidden");
        if (badgePlaceholder) badgePlaceholder.classList.add("hidden");
    } else {
        badgeImg.removeAttribute("src");
        badgeImg.classList.add("hidden");
        if (badgePlaceholder) badgePlaceholder.classList.remove("hidden");
    }

    if (ratio) {
        badgeImg.style.aspectRatio = ratio;
        badgeImg.style.objectFit = "cover";
        if (badgeFrame) badgeFrame.style.aspectRatio = ratio;
    }
}

function applyEventConfig(status, endsAt) {
    liveEventStatus = status || "open";
    currentEventEndsAt = endsAt || null;
    startRegistrationCountdown(endsAt || null);
    updateEventUiState();
}

function applySubmissionsData(rawList) {
    activeFirestoreSubmissionsSnapshot = [];
    (Array.isArray(rawList) ? rawList : []).forEach(d => {
        if (d.status !== "archived") activeFirestoreSubmissionsSnapshot.push(d);
    });
    buildPublicDashboardUI();
}

function applyWinnerHistoryData(rawList) {
    activeFirestoreWinnerHistorySnapshot = (Array.isArray(rawList) ? rawList.slice() : []);
    activeFirestoreWinnerHistorySnapshot.sort((x, y) => (y.wonAt || 0) - (x.wonAt || 0));
    buildPublicWinnerHistoryUI();
}

/* =====================================================================================
   GPU-COMPOSITED GLASSMORPHISM ANNOUNCEMENT BANNER
   Purely additive: the banner is fixed-position and layered above the app, so its
   entrance/exit never reflows or shifts any existing element on the page. Motion runs
   exclusively on transform/opacity (translate3d + will-change + backface-visibility)
   so it composites on the GPU thread and stays smooth at high refresh rates, matching
   the rest of the app's animation approach.
===================================================================================== */
let liveAnnouncementData = null;
let liveSystemStatusData = null;
let lastDismissedAnnouncementId = null;
let announcementBannerAutoHideTimer = null;

function injectDynamicBannerStyles() {
    if (document.getElementById("tz-dynamic-banner-styles")) return;
    const style = document.createElement("style");
    style.id = "tz-dynamic-banner-styles";
    style.textContent = `
        .tz-announcement-banner {
            position: fixed;
            top: 14px;
            left: 50%;
            width: calc(100% - 40px);
            max-width: 440px;
            display: flex;
            align-items: center;
            gap: 12px;
            padding: 14px 16px;
            background: rgba(255, 255, 255, 0.06);
            border: 1px solid rgba(255, 255, 255, 0.1);
            border-radius: 20px;
            backdrop-filter: blur(14px);
            -webkit-backdrop-filter: blur(14px);
            box-shadow: 0 15px 35px rgba(0,0,0,0.35);
            z-index: 9500;
            transform: translate3d(-50%, -140%, 0);
            opacity: 0;
            pointer-events: none;
            will-change: transform, opacity;
            backface-visibility: hidden;
            -webkit-backface-visibility: hidden;
            transition: transform 0.4s cubic-bezier(0.25, 1, 0.5, 1), opacity 0.3s ease;
            touch-action: pan-x;
        }
        .tz-announcement-banner.tz-banner-visible {
            transform: translate3d(-50%, 0, 0);
            opacity: 1;
            pointer-events: auto;
        }
        .tz-announcement-banner .tz-banner-icon { flex: 0 0 auto; display: flex; }
        .tz-announcement-banner .tz-banner-message {
            flex: 1 1 auto;
            font-size: 0.85rem;
            font-weight: 600;
            color: #FFFFFF;
            line-height: 1.35;
            text-align: left;
        }
        .tz-announcement-banner .tz-banner-close-btn {
            flex: 0 0 auto;
            background: rgba(255,255,255,0.08);
            border: none;
            width: 26px;
            height: 26px;
            min-width: 26px;
            border-radius: 8px;
            display: flex;
            align-items: center;
            justify-content: center;
            color: #FFFFFF;
            cursor: pointer;
        }
        .tz-announcement-banner.tz-banner-type-success { border-color: rgba(57,255,20,0.35); }
        .tz-announcement-banner.tz-banner-type-error { border-color: rgba(255,59,48,0.4); }
        .tz-announcement-banner.tz-banner-type-warning { border-color: rgba(255,193,7,0.4); }
        .tz-announcement-banner.tz-banner-type-info { border-color: rgba(0,168,255,0.35); }
    `;
    document.head.appendChild(style);
}

function getBannerIconSvg(type) {
    if (type === "success") return `<img src="assets/svg/alert-success.svg" alt="" width="22" height="22">`;
    if (type === "error") return `<img src="assets/svg/alert-error.svg" alt="" width="22" height="22">`;
    if (type === "warning") return `<img src="assets/svg/banner-warning.svg" alt="" width="22" height="22">`;
    return `<img src="assets/svg/alert-info.svg" alt="" width="22" height="22">`;
}

/* =====================================================================================
   DOWNLOAD NOTIFICATION BANNER (Past Prizes / Winner History image downloads)
   Purely additive and fully independent from the announcement banner above — shows a
   glassmorphism-blurred banner the instant an image download starts, with a theme-color
   border while downloading, then flips the border to Green on completion.
===================================================================================== */
let downloadBannerAutoHideTimer = null;

function ensureDownloadBannerElement() {
    let banner = document.getElementById("tz-download-banner");
    if (banner) return banner;

    banner = document.createElement("div");
    banner.id = "tz-download-banner";
    banner.className = "tz-download-banner";
    banner.innerHTML = `
        <span class="tz-dl-icon"></span>
        <span class="tz-dl-message"></span>
    `;
    document.body.appendChild(banner);
    return banner;
}

function getDownloadBannerIconSvg(state) {
    if (state === "complete") {
        return `<img src="assets/svg/alert-success.svg" alt="" width="22" height="22">`;
    }
    return `<img src="assets/svg/download-spinner.svg" alt="" class="tz-dl-spinner-svg" width="22" height="22">`;
}

// state: "downloading" | "complete"
function showDownloadBanner(state, message) {
    const banner = ensureDownloadBannerElement();
    clearTimeout(downloadBannerAutoHideTimer);

    banner.classList.toggle("tz-dl-complete", state === "complete");
    banner.querySelector(".tz-dl-icon").innerHTML = getDownloadBannerIconSvg(state);
    banner.querySelector(".tz-dl-message").innerText = message;

    requestAnimationFrame(() => banner.classList.add("tz-dl-visible"));

    if (state === "complete") {
        downloadBannerAutoHideTimer = setTimeout(() => {
            banner.classList.remove("tz-dl-visible");
        }, 1800);
    }
}

function ensureAnnouncementBannerElement() {
    let banner = document.getElementById("tz-live-announcement-banner");
    if (banner) return banner;

    banner = document.createElement("div");
    banner.id = "tz-live-announcement-banner";
    banner.className = "tz-announcement-banner";
    banner.innerHTML = `
        <span class="tz-banner-icon"></span>
        <span class="tz-banner-message"></span>
        <button type="button" class="tz-banner-close-btn" aria-label="Dismiss">
            <img src="assets/svg/close.svg" alt="" width="12" height="12">
        </button>
    `;
    document.body.appendChild(banner);

    banner.querySelector(".tz-banner-close-btn").addEventListener("click", () => {
        lastDismissedAnnouncementId = banner.dataset.activeId || null;
        hideAnnouncementBanner(banner);
    });

    attachBannerSwipeToDismiss(banner);

    return banner;
}

// Swipe/drag-to-dismiss: lets the user push the banner upward off-screen with a finger
// (touch) or mouse drag, mirroring a native mobile push-notification gesture. Applies to
// this single reused banner element regardless of which content (live announcement or
// system status) it is currently rendering, so it works for any admin-controlled banner.
const BANNER_SWIPE_DISMISS_THRESHOLD = 50;
function attachBannerSwipeToDismiss(banner) {
    if (banner.dataset.swipeBound === "true") return;
    banner.dataset.swipeBound = "true";

    let isDragging = false;
    let startY = 0;
    let currentY = 0;

    const getClientY = (e) => (e.touches && e.touches.length) ? e.touches[0].clientY : e.clientY;

    const onDragStart = (e) => {
        // Ignore presses that start on the close button so a tap/click always dismisses
        // the banner immediately instead of being reinterpreted (and reverted) as a failed swipe.
        if (e.target.closest(".tz-banner-close-btn")) return;
        isDragging = true;
        startY = getClientY(e);
        currentY = startY;
        banner.style.transition = "none";
    };

    const onDragMove = (e) => {
        if (!isDragging) return;
        currentY = getClientY(e);
        // Only allow dragging upward (negative delta) — downward drags snap back with no visual movement.
        const delta = Math.min(0, currentY - startY);
        banner.style.transform = `translate3d(-50%, ${delta}px, 0)`;
        if (e.cancelable) e.preventDefault();
    };

    const onDragEnd = () => {
        if (!isDragging) return;
        isDragging = false;
        const delta = currentY - startY;
        banner.style.transition = "";
        banner.style.transform = "";

        if (delta < -BANNER_SWIPE_DISMISS_THRESHOLD) {
            lastDismissedAnnouncementId = banner.dataset.activeId || null;
            hideAnnouncementBanner(banner);
        } else {
            requestAnimationFrame(() => banner.classList.add("tz-banner-visible"));
        }
    };

    banner.addEventListener("touchstart", onDragStart, { passive: true });
    banner.addEventListener("touchmove", onDragMove, { passive: false });
    banner.addEventListener("touchend", onDragEnd);
    banner.addEventListener("touchcancel", onDragEnd);

    banner.addEventListener("mousedown", onDragStart);
    window.addEventListener("mousemove", onDragMove);
    window.addEventListener("mouseup", onDragEnd);
}

function hideAnnouncementBanner(banner) {
    const el = banner || document.getElementById("tz-live-announcement-banner");
    if (!el) return;
    clearTimeout(announcementBannerAutoHideTimer);
    el.classList.remove("tz-banner-visible");
}

function renderLiveAnnouncementBanner() {
    const banner = ensureAnnouncementBannerElement();

    // A maintenance / outage system-status entry always takes priority over a regular announcement.
    const activeItem = (liveSystemStatusData && liveSystemStatusData.active)
        ? { id: "system-status", type: liveSystemStatusData.type || "warning", message: liveSystemStatusData.message || "" }
        : liveAnnouncementData;

    if (!activeItem || !activeItem.message || activeItem.id === lastDismissedAnnouncementId) {
        hideAnnouncementBanner(banner);
        return;
    }

    banner.dataset.activeId = activeItem.id;
    banner.className = `tz-announcement-banner tz-banner-type-${activeItem.type || "info"}`;
    banner.querySelector(".tz-banner-icon").innerHTML = getBannerIconSvg(activeItem.type);
    banner.querySelector(".tz-banner-message").innerText = activeItem.message;

    requestAnimationFrame(() => banner.classList.add("tz-banner-visible"));

    clearTimeout(announcementBannerAutoHideTimer);
    const isPersistent = (activeItem.id === "system-status") || activeItem.autoHideMs === 0;
    if (!isPersistent) {
        const hideDelay = activeItem.autoHideMs || 8000;
        announcementBannerAutoHideTimer = setTimeout(() => hideAnnouncementBanner(banner), hideDelay);
    }
}

function showOfflineModeIndicator() {
    liveSystemStatusData = { active: true, type: "error", message: "Connection unavailable — showing last saved data." };
    renderLiveAnnouncementBanner();
}

function hideOfflineModeIndicator() {
    if (liveSystemStatusData && liveSystemStatusData.message === "Connection unavailable — showing last saved data.") {
        liveSystemStatusData = null;
        renderLiveAnnouncementBanner();
    }
}

/* =====================================================================================
   FIRESTORE LIVE-STATE LISTENERS
   Config/doc names, collection names, and function names are unchanged from the prior
   implementation. Each listener now also (a) caches its resolved payload to localStorage
   on every successful tick, and (b) accepts an onError callback so a mid-session
   connectivity drop degrades gracefully to the last cached payload instead of freezing
   or throwing in the console.
===================================================================================== */
function initializeRealtimeConfigurationStreams() {
    if (!window.FirebaseBridge) return;
    const { db, doc, onSnapshot } = window.FirebaseBridge;

    onSnapshot(doc(db, "configuration", "livePrize"), (docSnapshot) => {
        let imgUrl = "", captionStr = DEFAULT_PRIZE_CAPTION;
        if (docSnapshot.exists()) {
            const data = docSnapshot.data();
            // Ignore the Admin Panel's blank-pixel reset value (data:image/gif...) so a
            // "Remove Image" save on the Edit page correctly restores the placeholder here
            // instead of rendering an invisible 1x1 image.
            if (data.imageUrl && data.imageUrl.indexOf("data:image/gif;base64") === -1) imgUrl = data.imageUrl;
            if (data.caption) captionStr = data.caption;
        }
        applyLivePrizeConfig(imgUrl, captionStr);
        cacheLiveData("livePrize", { imgUrl, captionStr });
    }, (error) => {
        console.error("livePrize stream connectivity drop:", error);
        const cached = readCachedLiveData("livePrize");
        if (cached) applyLivePrizeConfig(cached.imgUrl, cached.captionStr);
    });

    // NOTICE: real-time listener for the Admin Panel's dynamic multi-notice Notice Edit
    // section. configuration/notice now stores { items: [{imageUrl, caption}, ...] } --
    // the exact same array shape as configuration/pastPrize -- so any card added, edited,
    // or removed via ADD MORE / REMOVE / SAVE propagates here instantly as a fresh
    // multi-slide swiper, with no manual page reload required.
    onSnapshot(doc(db, "configuration", "notice"), (docSnapshot) => {
        let items = [];
        if (docSnapshot.exists()) {
            const data = docSnapshot.data();
            if (Array.isArray(data.items)) {
                items = data.items.filter(it => it && it.imageUrl && it.imageUrl.indexOf("data:image/gif;base64") === -1);
            } else if (data.imageUrl && data.imageUrl.indexOf("data:image/gif;base64") === -1) {
                // Backward-compatible migration path for the legacy single-notice record shape.
                items = [{ imageUrl: data.imageUrl, caption: data.caption || "" }];
            }
        }
        buildNoticeCarousel(items);
        cacheLiveData("notice", items);
    }, (error) => {
        console.error("notice stream connectivity drop:", error);
        const cached = readCachedLiveData("notice");
        if (cached) buildNoticeCarousel(cached);
    });

    // NOTE: the Admin Panel writes past-prize data to configuration/pastPrize (singular).
    // This listener was previously pointed at "pastPrizes" (plural) and never received updates.
    onSnapshot(doc(db, "configuration", "pastPrize"), (docSnapshot) => {
        let items = [];
        if (docSnapshot.exists()) {
            const data = docSnapshot.data();
            if (Array.isArray(data.items)) {
                items = data.items;
            } else if (data.imageUrl) {
                // Legacy single-image shape the admin panel can also write
                items = [{ url: data.imageUrl, caption: data.caption || "" }];
            }
        }
        applyPastPrizeConfig(items);
        cacheLiveData("pastPrize", items);
    }, (error) => {
        console.error("pastPrize stream connectivity drop:", error);
        const cached = readCachedLiveData("pastPrize");
        if (cached) applyPastPrizeConfig(cached);
    });

    onSnapshot(doc(db, "configuration", "creatorIcon"), (docSnapshot) => {
        let imgUrl = "";
        let ratio = null;
        if (docSnapshot.exists()) {
            const data = docSnapshot.data();
            // Same blank-pixel guard as livePrize: a removed/reset icon saved from the
            // Edit page falls back to the placeholder instead of an invisible 1x1 image.
            if (data.imageUrl && data.imageUrl.indexOf("data:image/gif;base64") === -1) imgUrl = data.imageUrl;
            if (data.aspectRatio) ratio = data.aspectRatio;
        }
        // Admin-pushed icon syncs immediately: swap or clear the cached image with no refresh/save step needed.
        applyCreatorIconConfig(imgUrl, ratio);
        cacheLiveData("creatorIcon", { imgUrl, ratio });
    }, (error) => {
        console.error("creatorIcon stream connectivity drop:", error);
        const cached = readCachedLiveData("creatorIcon");
        if (cached) applyCreatorIconConfig(cached.imgUrl, cached.ratio);
    });

    // The Admin Panel's countdown deploy/reset tools write status + endsAt together onto
    // configuration/event (there is no separate "registrationTimer" doc), so both are read here.
    onSnapshot(doc(db, "configuration", "event"), (docSnapshot) => {
        let status = "open";
        let endsAt = null;
        if (docSnapshot.exists()) {
            const data = docSnapshot.data();
            status = data.status || "open";
            if (data.endsAt) endsAt = data.endsAt;
        }
        applyEventConfig(status, endsAt);
        cacheLiveData("event", { status, endsAt });
    }, (error) => {
        console.error("event config stream connectivity drop:", error);
        const cached = readCachedLiveData("event");
        if (cached) applyEventConfig(cached.status, cached.endsAt);
    });
}

function initializeRealtimeSubmissionDataStreams() {
    if (!window.FirebaseBridge) return;
    const { db, collection, query, onSnapshot } = window.FirebaseBridge;

    onSnapshot(query(collection(db, "submissions")), (querySnapshot) => {
        const rawList = [];
        querySnapshot.forEach(docSnap => {
            rawList.push({ id: docSnap.id, ...docSnap.data() });
        });
        // Initialize display build with requested sorting mechanic
        applySubmissionsData(rawList);
        cacheLiveData("submissions", rawList);
    }, (error) => {
        console.error("submissions stream connectivity drop:", error);
        const cached = readCachedLiveData("submissions");
        if (cached) applySubmissionsData(cached);
    });
}

function initializeRealtimeWinnerHistoryStreams() {
    if (!window.FirebaseBridge) return;
    const { db, collection, query, onSnapshot } = window.FirebaseBridge;

    onSnapshot(query(collection(db, "winnerHistory")), (querySnapshot) => {
        const rawList = [];
        querySnapshot.forEach(docSnap => {
            rawList.push({ id: docSnap.id, ...docSnap.data() });
        });
        applyWinnerHistoryData(rawList);
        cacheLiveData("winnerHistory", rawList);
    }, (error) => {
        console.error("winnerHistory stream connectivity drop:", error);
        const cached = readCachedLiveData("winnerHistory");
        if (cached) applyWinnerHistoryData(cached);
    });
}

// Dynamic Notices/Events: listens to the "announcements" collection (one-off timed notices,
// latest active entry wins) and configuration/systemStatus (a persistent maintenance/outage
// flag the Admin Panel can toggle). Either one renders instantly via the glass banner above,
// with zero page refresh, matching the same onSnapshot pattern used everywhere else in this file.
function initializeRealtimeAnnouncementStreams() {
    if (!window.FirebaseBridge) return;
    const { db, doc, collection, query, onSnapshot } = window.FirebaseBridge;

    onSnapshot(query(collection(db, "announcements")), (querySnapshot) => {
        let latest = null;
        const now = Date.now();
        querySnapshot.forEach(docSnap => {
            const d = docSnap.data();
            if (d.active === false) return;
            if (d.expiresAt && d.expiresAt < now) return;
            const stamp = d.timestamp || d.createdAt || 0;
            if (!latest || stamp > latest._stamp) {
                latest = {
                    // The Admin Panel always republishes into the same doc ("current"), so the
                    // dismissal key must include the publish timestamp — otherwise dismissing
                    // one announcement would permanently suppress every future one this session.
                    id: `${docSnap.id}::${stamp}`,
                    type: d.type || "info",
                    message: d.message || d.text || "",
                    autoHideMs: (typeof d.autoHideMs === "number") ? d.autoHideMs : undefined,
                    _stamp: stamp
                };
            }
        });
        liveAnnouncementData = latest;
        cacheLiveData("announcements", latest);
        renderLiveAnnouncementBanner();
    }, (error) => {
        console.error("announcements stream connectivity drop:", error);
        const cached = readCachedLiveData("announcements");
        if (cached) { liveAnnouncementData = cached; renderLiveAnnouncementBanner(); }
    });

    onSnapshot(doc(db, "configuration", "systemStatus"), (docSnapshot) => {
        let statusData = null;
        if (docSnapshot.exists()) {
            const d = docSnapshot.data();
            statusData = { active: !!d.active, type: d.type || "warning", message: d.message || "" };
        }
        liveSystemStatusData = statusData;
        cacheLiveData("systemStatus", statusData);
        renderLiveAnnouncementBanner();
    }, (error) => {
        console.error("systemStatus stream connectivity drop:", error);
        const cached = readCachedLiveData("systemStatus");
        if (cached) { liveSystemStatusData = cached; renderLiveAnnouncementBanner(); }
    });
}

/* =====================================================================================
   CONNECTION BOOTSTRAP
   Waits for the Firebase module (loaded via <script type="module"> in index.html) to
   expose window.FirebaseBridge. If it never becomes available — network blocked, SDK
   failed to load, connectivity dropped before first paint — the app falls back to
   whatever was last cached in localStorage instead of showing empty/loading states forever.
===================================================================================== */
const FIREBASE_INIT_RETRY_LIMIT = 8;
const FIREBASE_INIT_RETRY_DELAY_MS = 400;
let firebaseInitRetryCount = 0;

// Guards every onSnapshot listener below from ever being registered more than once.
// bootFirestoreLiveConnections() is called both on initial load AND on every browser
// "online" event (network reconnects, wifi/airplane-mode toggles, mobile signal drops) —
// without this flag, each reconnect re-ran every initializeRealtime*Streams() function
// and stacked a brand new set of onSnapshot listeners on top of the still-active ones,
// so a session with a few reconnects ended up with 2x/3x/4x duplicate listeners: every
// live update then fired its render path multiple times (visible flicker/jank) and the
// tab quietly leaked memory + wasted reads for as long as it stayed open. The Firestore
// SDK already auto-resumes existing listeners on reconnect on its own, so once booted
// there is nothing further to (re)initialize here.
let liveConnectionsBooted = false;

function bootFirestoreLiveConnections() {
    if (liveConnectionsBooted) {
        // Already streaming — the Firestore SDK handles reconnect/resume internally.
        hideOfflineModeIndicator();
        return;
    }

    if (window.FirebaseBridge) {
        liveConnectionsBooted = true;
        hideOfflineModeIndicator();
        initializeRealtimeConfigurationStreams();
        initializeRealtimeSubmissionDataStreams();
        initializeRealtimeWinnerHistoryStreams();
        initializeRealtimeAnnouncementStreams();
        return;
    }

    if (firebaseInitRetryCount < FIREBASE_INIT_RETRY_LIMIT) {
        firebaseInitRetryCount++;
        setTimeout(bootFirestoreLiveConnections, FIREBASE_INIT_RETRY_DELAY_MS);
        return;
    }

    console.warn("Firebase Bridge unavailable after retries — engaging localStorage fallback mode.");
    engageOfflineFallbackMode();
}

function engageOfflineFallbackMode() {
    const livePrizeCache = readCachedLiveData("livePrize");
    if (livePrizeCache) applyLivePrizeConfig(livePrizeCache.imgUrl, livePrizeCache.captionStr);

    const noticeCache = readCachedLiveData("notice");
    if (noticeCache) buildNoticeCarousel(noticeCache);

    const pastPrizeCache = readCachedLiveData("pastPrize");
    if (pastPrizeCache) applyPastPrizeConfig(pastPrizeCache);

    const creatorIconCache = readCachedLiveData("creatorIcon");
    if (creatorIconCache) applyCreatorIconConfig(creatorIconCache.imgUrl, creatorIconCache.ratio);

    const eventCache = readCachedLiveData("event");
    if (eventCache) applyEventConfig(eventCache.status, eventCache.endsAt);

    const submissionsCache = readCachedLiveData("submissions");
    if (submissionsCache) applySubmissionsData(submissionsCache);

    const winnerHistoryCache = readCachedLiveData("winnerHistory");
    if (winnerHistoryCache) applyWinnerHistoryData(winnerHistoryCache);

    const announcementCache = readCachedLiveData("announcements");
    if (announcementCache) liveAnnouncementData = announcementCache;

    const statusCache = readCachedLiveData("systemStatus");
    if (statusCache) liveSystemStatusData = statusCache;

    showOfflineModeIndicator();
}

/* =====================================================================================
   RENDER SCHEDULING (the main-thread smoothness fix)

   Firestore fires onSnapshot once per changed document during a burst — approving 40
   entries from the Admin Panel used to trigger 40 synchronous full-list innerHTML rebuilds
   back-to-back, each one re-parsing HTML and re-laying-out the whole scroller. That is the
   single worst stall on this page and it is exactly what "feels laggy" on a phone.

   Every render request is now coalesced into one rAF-aligned pass, so a burst of N updates
   costs one rebuild instead of N, and the rebuild lands in sync with the browser's paint
   cycle rather than blocking mid-frame. Renders for a tab that isn't on screen are deferred
   entirely until the user actually opens it.
===================================================================================== */
const pendingRenders = { dashboard: false, winners: false };
let renderFrameQueued = false;

function flushPendingRenders() {
    renderFrameQueued = false;
    if (pendingRenders.dashboard) { pendingRenders.dashboard = false; renderPublicDashboardNow(); }
    if (pendingRenders.winners) { pendingRenders.winners = false; renderPublicWinnerHistoryNow(); }
}

function scheduleRender(which) {
    pendingRenders[which] = true;
    if (renderFrameQueued) return;
    renderFrameQueued = true;
    requestAnimationFrame(flushPendingRenders);
}

// Public entry points keep their original names/signatures so every existing caller and
// the offline-fallback path are unchanged — they just queue instead of rendering inline.
function buildPublicDashboardUI() { scheduleRender("dashboard"); }
function buildPublicWinnerHistoryUI() { scheduleRender("winners"); }

function renderPublicDashboardNow() {
    const scrollContainer = document.getElementById("public-players-list");
    if (!scrollContainer) return;
    let verifiedRecords = activeFirestoreSubmissionsSnapshot.filter(item => item.status === "approved");

    // Dynamic Filter Toggle State Processing
    if (dashboardSortState === 1) { 
        verifiedRecords.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0)); // Chronological Newest
    } else if (dashboardSortState === 2) { 
        verifiedRecords.sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0)); // Reverse Oldest
    } else if (dashboardSortState === 3) { 
        verifiedRecords.sort((a, b) => (a.name || "").localeCompare(b.name || "")); // Alphabetical
    }

    if (verifiedRecords.length === 0) {
        scrollContainer.innerHTML = `<div class="empty-state-text">No verified records listed.</div>`;
        return;
    }
    
    // Built with .join() rather than repeated `html +=` string concatenation: on a list of
    // a few hundred entrants the incremental concat allocates a new string per row, which
    // is measurable GC churn on a low-end phone.
    const rows = new Array(verifiedRecords.length);
    verifiedRecords.forEach((player, idx) => {
        const safeName = escapeHtml(player.name);
        const safeId = escapeHtml(player.gameId);
        rows[idx] = `<div class="player-row-item" data-gameid="${safeId}" data-name="${safeName}">
                    <span>${idx + 1}. NAME: ${safeName}</span>
                    <span class="p-meta-id">ID: ${safeId}</span>
                </div>`;
    });
    scrollContainer.innerHTML = rows.join("");

    // Re-apply existing text filter state after rendering new sort. Called directly (not
    // through the debounced wrapper) so the freshly-rendered list is never briefly shown
    // unfiltered while a search term is active.
    applyPublicDashboardFilter();
}

function renderPublicWinnerHistoryNow() {
    const scrollContainer = document.getElementById("public-winners-list");
    if (!scrollContainer) return;

    if (activeFirestoreWinnerHistorySnapshot.length === 0) {
        scrollContainer.innerHTML = `<div class="empty-state-text">No past winners recorded yet.</div>`;
        return;
    }
    const rows = new Array(activeFirestoreWinnerHistorySnapshot.length);
    activeFirestoreWinnerHistorySnapshot.forEach((player, idx) => {
        const dateStr = new Date(player.wonAt || Date.now()).toLocaleDateString();
        // The winner id is carried on a data attribute and read by a single delegated
        // listener below, instead of being interpolated into an inline onclick string.
        // Building executable JS out of record data is fragile (any quote in the value
        // breaks the handler) — a data attribute is inert and always correct.
        rows[idx] = `<div class="winner-card-item" data-winner-id="${escapeHtml(player.id)}">
                    <div class="winner-card-row">
                        <span class="winner-card-name">${idx + 1}. ${escapeHtml(player.name)} 🏆</span>
                    </div>
                    <div class="winner-card-row">
                        <span class="p-meta-id">ID: ${escapeHtml(player.gameId)}</span>
                        <span class="p-meta-date">${dateStr}</span>
                    </div>
                </div>`;
    });
    scrollContainer.innerHTML = rows.join("");
}

// One delegated listener for the whole winners list, bound once. Previously every card
// carried its own inline onclick, so the browser compiled one function per row on every
// re-render; this binds a single handler for the lifetime of the page.
/* =====================================================================================
   GLOBAL CLICK DELEGATION (COPY / DOWNLOAD / IMAGE PREVIEW ACTIONS)
===================================================================================== */

document.addEventListener("click", (e) => {
    const card = e.target.closest(".winner-card-item[data-winner-id]");
    if (card) {
        openWinnerModal(card.getAttribute("data-winner-id"));
        return;
    }
    const previewImg = e.target.closest(".see-more-img[data-preview-url]");
    if (previewImg) {
        openImagePreview(previewImg.getAttribute("data-preview-url"));
    }
});

window.openWinnerModal = function(winnerId) {
    const winner = activeFirestoreWinnerHistorySnapshot.find(w => w.id === winnerId);
    if (!winner) return;

    pushNavLayer("winner-modal");

    document.getElementById("winner-modal-name").innerText = winner.name || "N/A";
    document.getElementById("winner-modal-id").innerText = winner.gameId || "N/A";
    // Permanent static label — matches the "PRIZE GRANTED" tag styling used on the
    // Lucky Draw Website's congratulations popup exactly (see .winner-modal-tag in styles.css).
    document.getElementById("winner-modal-tag").innerText = "PRIZE GRANTED";

    const prizeImg = document.getElementById("winner-modal-image");
    const fallbackIcon = document.getElementById("winner-modal-fallback");
    const prizeBox = prizeImg ? prizeImg.closest(".winner-modal-prize-box") : null;
    // Unified schema: the canonical field is "prizeImage" (written by both the Lucky
    // Draw engine and the Admin Panel). The remaining names are kept only as legacy
    // fallbacks so older winner records keep rendering their image correctly.
    const prizeImgUrl = (winner.prizeImage || winner.prizeImageUrl || winner.imageUrl || winner.image || "").trim();

    const showFallbackIcon = () => {
        if (prizeBox) prizeBox.classList.remove("has-shine");
        prizeImg.classList.add("hidden");
        prizeImg.classList.remove("img-loading");
        prizeImg.removeAttribute("src");
        prizeImg.onclick = null;
        fallbackIcon.classList.remove("hidden");
    };

    // Reset handlers before assigning a new src so stale onload/onerror callbacks
    // from a previously opened winner never fire against the wrong state.
    prizeImg.onload = null;
    prizeImg.onerror = null;

    if (prizeImgUrl && prizeImgUrl !== TRANSPARENT_PIXEL) {
        prizeImg.classList.add("hidden");
        // Same shimmering skeleton used by the Latest Prize / Past Prizes / Notice images
        // while this popup's prize image downloads.
        prizeImg.classList.add("img-loading");
        fallbackIcon.classList.add("hidden");
        if (prizeBox) prizeBox.classList.remove("has-shine");
        prizeImg.onload = () => {
            if (prizeBox) prizeBox.classList.add("has-shine");
            prizeImg.classList.remove("img-loading");
            fallbackIcon.classList.add("hidden");
            prizeImg.classList.remove("hidden");
        };
        // Strict validation fallback: if the URL is broken / fails to load, retry once
        // after a short delay (recovers from transient network blips), and only swap to
        // the SVG icon if the retry also fails.
        attachImageRetryHandler(prizeImg, prizeImgUrl, showFallbackIcon);
        prizeImg.onclick = () => openImagePreview(prizeImgUrl);
        prizeImg.src = prizeImgUrl;
    } else {
        showFallbackIcon();
    }

    const winnerOverlay = document.getElementById("winner-modal-overlay");
    if (winnerOverlay.classList.contains("hidden")) lockBodyScroll();
    winnerOverlay.classList.remove("hidden");
}

window.closeWinnerModal = function() {
    const winnerOverlay = document.getElementById("winner-modal-overlay");
    if (!winnerOverlay.classList.contains("hidden")) unlockBodyScroll();
    winnerOverlay.classList.add("hidden");
}

// User-facing close (close-X button, backdrop tap): if the winner popup is the current
// back-stack layer, route it through a simulated back press so the stack stays in sync
// with what's on screen — otherwise a later hardware back press would silently do nothing.
window.dismissWinnerModal = function() {
    if (currentNavLayer() === "winner-modal") {
        goBackOneNavLayer();
    } else {
        closeWinnerModal();
    }
}

window.handleWinnerOverlayClick = function(e) {
    if (e.target.id === "winner-modal-overlay") dismissWinnerModal();
}

const COPY_ICON_SVG = `<img src="assets/svg/copy.svg" alt="" width="15" height="15">`;

window.copyWinnerId = async function() {
    const idText = document.getElementById("winner-modal-id").innerText;
    const btn = document.querySelector(".copy-id-btn");

    // Clean, native-feeling confirmation: briefly swap the icon instead of popping an alert modal.
    const showCopiedFeedback = () => {
        if (!btn) return;
        btn.classList.add("copied");
        btn.innerHTML = `<img src="assets/svg/copy-check.svg" alt="" width="15" height="15">`;
        clearTimeout(btn._copyResetTimer);
        btn._copyResetTimer = setTimeout(() => {
            btn.classList.remove("copied");
            btn.innerHTML = COPY_ICON_SVG;
        }, 1600);
    };

    // Reliable fallback for legacy or restricted embedded webview browsers (e.g. in-app
    // browsers inside social apps) where navigator.clipboard is unavailable or blocked.
    const legacyCopyFallback = (text) => {
        const textarea = document.createElement("textarea");
        textarea.value = text;
        textarea.setAttribute("readonly", "");
        textarea.style.position = "fixed";
        textarea.style.top = "-9999px";
        textarea.style.left = "-9999px";
        document.body.appendChild(textarea);
        textarea.focus();
        textarea.select();
        textarea.setSelectionRange(0, textarea.value.length);
        let succeeded = false;
        try {
            succeeded = document.execCommand("copy");
        } catch (e) {
            succeeded = false;
        }
        document.body.removeChild(textarea);
        return succeeded;
    };

    try {
        if (navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext) {
            await navigator.clipboard.writeText(idText);
            showCopiedFeedback();
            return;
        }
        throw new Error("Clipboard API unavailable in this context");
    } catch (e) {
        if (legacyCopyFallback(idText)) {
            showCopiedFeedback();
        } else {
            await customAlert("Error", "Unable to copy ID to clipboard.", "error");
        }
    }
}

/* Hardened against non-string input. The previous version called .replace() directly on
   whatever it was handed, so any record where a field arrived as a number (an `age`, a
   numeric-looking gameId written by an older build) threw a TypeError mid-render and left
   the entire dashboard list blank. Coercing to string first makes it total. */
/* =====================================================================================
   SHARED UTILITY HELPERS
===================================================================================== */

function escapeHtml(value) {
    if (value === null || value === undefined) return "";
    return String(value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}


/* =====================================================================================
   HOME PAGE — DUAL INFINITE SOCIAL MEDIA MARQUEE CAROUSELS
   Top row scrolls left-to-right, bottom row scrolls right-to-left at 120 FPS using
   transform: translate3d(), with pointer drag + fling momentum and visibility pausing.
===================================================================================== */
function initHomeSocialMarquee() {
    const topViewport = document.getElementById("socialTrackTop");
    const bottomViewport = document.getElementById("socialTrackBottom");
    if (!topViewport || !bottomViewport) return;

    const HOME_SOCIAL_ITEMS = [
        {
            name: "Facebook",
            handle: "@tzerone001",
            url: "https://www.facebook.com/tzerone001",
            svg: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/></svg>'
        },
        {
            name: "YouTube",
            handle: "@tzerone01",
            url: "https://youtube.com/@tzerone01",
            svg: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/></svg>'
        },
        {
            name: "Instagram",
            handle: "@tzerone01",
            url: "https://www.instagram.com/tzerone01",
            svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="20" height="20" x="2" y="2" rx="5" ry="5"/><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"/><line x1="17.5" x2="17.51" y1="6.5" y2="6.5"/></svg>'
        },
        {
            name: "Telegram",
            handle: "@tzeron01",
            url: "https://t.me/tzeron01",
            svg: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z"/></svg>'
        },
        {
            name: "X",
            handle: "@TZERONE01",
            url: "https://x.com/TZERONE01",
            svg: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>'
        },
        {
            name: "Threads",
            handle: "@tzerone01",
            url: "https://www.threads.com/@tzerone01",
            svg: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12.186 24h-.007c-3.581-.024-6.334-1.205-8.184-3.509C2.35 18.44 1.5 15.586 1.472 12.01v-.017c.03-3.579.879-6.43 2.525-8.482C5.845 1.205 8.6.024 12.18 0h.014c2.746.02 5.043.725 6.826 2.098 1.677 1.29 2.858 3.13 3.509 5.467l-2.04.569c-1.104-3.96-3.898-5.984-8.304-6.015-2.91.022-5.11.936-6.54 2.717C4.307 6.504 3.616 8.914 3.589 12c.027 3.086.718 5.496 2.057 7.164 1.43 1.783 3.631 2.698 6.54 2.717 2.623-.02 4.358-.631 5.8-2.045 1.647-1.613 1.618-3.593 1.09-4.798-.31-.71-.873-1.3-1.634-1.75-.192 1.352-.622 2.446-1.284 3.272-.886 1.102-2.14 1.704-3.73 1.79-1.202.065-2.361-.218-3.259-.801-1.063-.689-1.685-1.74-1.752-2.964-.065-1.19.408-2.285 1.33-3.082.88-.76 2.119-1.207 3.583-1.291a13.853 13.853 0 0 1 3.02.142c-.126-.742-.375-1.332-.75-1.757-.513-.586-1.308-.883-2.359-.89h-.029c-.844 0-1.992.232-2.721 1.32l-1.757-1.182c.98-1.454 2.568-2.256 4.478-2.256h.044c3.194.02 5.097 1.975 5.287 5.388.108.046.216.094.321.142 1.49.7 2.58 1.761 3.154 3.07.797 1.82.871 4.79-1.548 7.158-1.85 1.81-4.094 2.628-7.277 2.65Zm1.003-11.69c-.242 0-.487.007-.739.021-1.836.103-2.98.946-2.916 2.143.067 1.256 1.452 1.839 2.784 1.767 1.224-.065 2.818-.543 3.086-3.71a10.5 10.5 0 0 0-2.215-.221Z"/></svg>'
        }
    ];

    const mod = (v, n) => ((v % n) + n) % n;
    const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

    function setupSocialMarquee(viewportEl, items, direction) {
        const track = viewportEl.querySelector(".social-marquee-track");
        if (!track || !items.length) return;

        const REPEAT = 4;
        const AUTO_SPEED = 28;
        const c = {
            offset: 0,
            setWidth: 0,
            vel: direction * AUTO_SPEED,
            pressed: false,
            hovered: false,
            dragging: false,
            moved: false,
            axis: null,
            pointerId: null,
            startX: 0,
            startY: 0,
            samples: [],
            visible: true,
            raf: 0,
            last: 0
        };

        track.textContent = "";
        const frag = document.createDocumentFragment();
        for (let r = 0; r < REPEAT; r += 1) {
            items.forEach((soc) => {
                const link = document.createElement("a");
                link.className = "social-pill-card";
                link.href = soc.url;
                link.target = "_blank";
                link.rel = "noopener noreferrer";
                link.draggable = false;
                link.setAttribute("aria-label", `${soc.name} ${soc.handle}`);
                if (r > 0) {
                    link.tabIndex = -1;
                    link.setAttribute("aria-hidden", "true");
                }
                link.innerHTML = `<div class="social-pill-icon">${soc.svg}</div>
                    <div class="social-pill-meta">
                        <div class="social-pill-name">${escapeHtml(soc.name)}</div>
                        <div class="social-pill-handle">${escapeHtml(soc.handle)}</div>
                    </div>`;
                link.addEventListener("click", (e) => {
                    if (c.moved && e.detail !== 0) e.preventDefault();
                });
                frag.appendChild(link);
            });
        }
        track.appendChild(frag);

        const measure = () => {
            const kids = track.children;
            if (kids.length <= items.length) return;
            const w = kids[items.length].getBoundingClientRect().left - kids[0].getBoundingClientRect().left;
            if (w <= 0) return;
            const previous = c.setWidth;
            c.setWidth = w;
            if (!previous) c.offset = -w;
            else if (previous !== w) c.offset *= w / previous;
        };

        const wrap = () => {
            if (c.setWidth) c.offset = mod(c.offset, c.setWidth) - c.setWidth * 2;
        };

        const draw = () => {
            track.style.transform = `translate3d(${c.offset.toFixed(2)}px, 0, 0)`;
        };

        const start = () => {
            if (c.raf || !c.visible || document.hidden) return;
            c.last = 0;
            c.raf = requestAnimationFrame(tick);
        };

        function tick(ts) {
            c.raf = 0;
            if (!c.visible || document.hidden) return;
            const dt = c.last ? Math.min(0.05, (ts - c.last) / 1000) : 1 / 120;
            c.last = ts;
            if (!c.setWidth) measure();

            let idle = false;
            if (!c.dragging) {
                const targetV = c.pressed || c.hovered ? 0 : direction * AUTO_SPEED;
                c.vel += (targetV - c.vel) * (1 - Math.exp(-3.2 * dt));
                if (targetV === 0 && Math.abs(c.vel) < 0.05) {
                    c.vel = 0;
                    idle = true;
                }
                c.offset += c.vel * dt;
            }
            wrap();
            draw();
            if (!idle) c.raf = requestAnimationFrame(tick);
        }

        const onMove = (e) => {
            if (e.pointerId !== c.pointerId) return;
            const dxTotal = e.clientX - c.startX;
            const dyTotal = e.clientY - c.startY;

            if (!c.axis) {
                if (Math.abs(dxTotal) <= 6 && Math.abs(dyTotal) <= 6) return;
                c.moved = true;
                c.axis = Math.abs(dxTotal) >= Math.abs(dyTotal) ? "x" : "y";
                if (c.axis === "x") {
                    c.dragging = true;
                    c.startX = e.clientX;
                    c.samples = [{ t: e.timeStamp, x: e.clientX }];
                    viewportEl.classList.add("is-dragging");
                }
                return;
            }
            if (c.axis !== "x") return;

            const prev = c.samples[c.samples.length - 1];
            c.offset += e.clientX - prev.x;
            c.samples.push({ t: e.timeStamp, x: e.clientX });
            while (c.samples.length > 2 && e.timeStamp - c.samples[0].t > 100) c.samples.shift();
            start();
        };

        const onEnd = (e) => {
            if (e.pointerId !== c.pointerId) return;
            window.removeEventListener("pointermove", onMove);
            window.removeEventListener("pointerup", onEnd);
            window.removeEventListener("pointercancel", onEnd);
            viewportEl.classList.remove("is-dragging");

            if (c.dragging) {
                let v = 0;
                if (c.samples.length >= 2 && e.type !== "pointercancel") {
                    const first = c.samples[0];
                    const last = c.samples[c.samples.length - 1];
                    const span = last.t - first.t;
                    if (span > 0 && e.timeStamp - last.t < 80) v = ((last.x - first.x) / span) * 1000;
                }
                c.vel = clamp(v, -2200, 2200);
            }
            c.dragging = false;
            c.pressed = false;
            c.pointerId = null;
            c.axis = null;
            c.samples = [];
            start();
        };

        viewportEl.addEventListener("pointerdown", (e) => {
            if (c.pointerId !== null) return;
            if (e.pointerType === "mouse" && e.button !== 0) return;
            c.pointerId = e.pointerId;
            c.pressed = true;
            c.moved = false;
            c.axis = null;
            c.startX = e.clientX;
            c.startY = e.clientY;
            window.addEventListener("pointermove", onMove, { passive: true });
            window.addEventListener("pointerup", onEnd);
            window.addEventListener("pointercancel", onEnd);
            start();
        });

        viewportEl.addEventListener("pointerenter", (e) => {
            if (e.pointerType === "mouse") { c.hovered = true; start(); }
        });
        viewportEl.addEventListener("pointerleave", (e) => {
            if (e.pointerType === "mouse") { c.hovered = false; start(); }
        });

        if ("ResizeObserver" in window) {
            new ResizeObserver(() => { measure(); wrap(); draw(); }).observe(track);
        }

        if ("IntersectionObserver" in window) {
            new IntersectionObserver((entries) => {
                c.visible = entries[entries.length - 1].isIntersecting;
                if (c.visible) start();
            }, { rootMargin: "80px" }).observe(viewportEl);
        }

        document.addEventListener("visibilitychange", () => {
            if (!document.hidden && c.visible) start();
        });

        requestAnimationFrame(() => {
            measure();
            wrap();
            draw();
            start();
        });
    }

    const rotated = HOME_SOCIAL_ITEMS.length > 3
        ? [...HOME_SOCIAL_ITEMS.slice(3), ...HOME_SOCIAL_ITEMS.slice(0, 3)]
        : [...HOME_SOCIAL_ITEMS];
    setupSocialMarquee(topViewport, HOME_SOCIAL_ITEMS, 1);
    setupSocialMarquee(bottomViewport, rotated, -1);
}
