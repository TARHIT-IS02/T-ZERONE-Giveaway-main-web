/* =====================================================================================
   T ZERONE — SERVICE WORKER (offline-first asset shell)
   Caches the page shell (website + game + assets manifest) so a repeat visit works
   smoothly even with zero connectivity, while bypassing Firestore/Firebase/auth traffic.
===================================================================================== */

const SHELL_CACHE_NAME = "tzerone-shell-v22";

const PRECACHE_URLS = [
    "./",
    "index.html",
    "404.html",
    "styles.css",
    "script.js",
    "credits/credits.css",
    "credits/credits.js",
    "assets/js/assets-manifest.js",
    "assets/favicon/favicon.svg",
    "assets/svg/alert-error.svg",
    "assets/svg/alert-info.svg",
    "assets/svg/alert-success.svg",
    "assets/svg/alert-warning.svg",
    "assets/svg/banner-warning.svg",
    "assets/svg/chevron-left.svg",
    "assets/svg/chevron-right.svg",
    "assets/svg/close.svg",
    "assets/svg/copy-check.svg",
    "assets/svg/copy.svg",
    "assets/svg/credit-dev.svg",
    "assets/svg/credit-game.svg",
    "assets/svg/credit-platform.svg",
    "assets/svg/download-spinner.svg",
    "assets/svg/facebook.svg",
    "assets/svg/image-placeholder.svg",
    "assets/svg/info.svg",
    "assets/svg/instagram.svg",
    "assets/svg/nav-dashboard.svg",
    "assets/svg/nav-game.svg",
    "assets/svg/nav-home.svg",
    "assets/svg/search.svg",
    "assets/svg/success-check.svg",
    "assets/svg/telegram.svg",
    "assets/svg/youtube.svg",
    "game/game.html",
    "game/game.css",
    "game/carousel/carousel.css",
    "game/carousel/carousel.js",
    "game/modules/config.js",
    "game/modules/audio.js",
    "game/modules/arena.js",
    "game/modules/renderer.js",
    "game/modules/combat.js",
    "game/modules/enemies.js",
    "game/modules/ui.js",
    "game/game.js",
    "game/assets/barbarian.png",
    "game/assets/archer.png",
    "game/assets/goblin.png",
    "game/assets/valkyrie.png",
    "game/assets/hogrider.png",
    "game/assets/pekka.png",
    "game/assets/barbking.png",
    "game/assets/archerqueen.png",
    "game/assets/wizard.png",
    "game/assets/witch.png",
    "game/assets/golem.png",
    "game/assets/giant.png",
    "game/assets/skeleton.png",
    "game/assets/wizardking.png",
    "https://fonts.googleapis.com/css2?family=Poppins:wght@600;700;800&display=swap",
    "https://raw.githubusercontent.com/TARHIT-T0SVX/All-image-t-z/refs/heads/main/TZERONE_OFFICIAL_LOGO.png",
    "https://raw.githubusercontent.com/TARHIT-T0SVX/All-image-t-z/refs/heads/main/gift_giveaway_bb.png",
    "https://raw.githubusercontent.com/TARHIT-T0SVX/All-image-t-z/refs/heads/main/event_end_bb.png",
    "https://raw.githubusercontent.com/TARHIT-T0SVX/All-image-t-z/refs/heads/main/barbarian_thinking.png",
    "https://raw.githubusercontent.com/TARHIT-T0SVX/All-image-t-z/refs/heads/main/barbarian_thumbsup.png",
    "https://raw.githubusercontent.com/TARHIT-T0SVX/All-image-t-z/refs/heads/main/barbarian_holding_prize.png",
    "https://raw.githubusercontent.com/TARHIT-T0SVX/All-image-t-z/refs/heads/main/Submitted_page_barbarian_thumbsup.png",
    "https://raw.githubusercontent.com/TARHIT-T0SVX/All-image-t-z/refs/heads/main/Game/clash_blade_official_icon_T01.jpeg",
    "https://raw.githubusercontent.com/TARHIT-IS02/all-images/refs/heads/main/fav-icon-main-logo-rounded-square.png",
    "https://raw.githubusercontent.com/TARHIT-IS02/all-images/refs/heads/main/TZ_20261213_194528.png"
];

const NEVER_INTERCEPT_HOSTS = [
    "firestore.googleapis.com",
    "firebaseinstallations.googleapis.com",
    "identitytoolkit.googleapis.com",
    "securetoken.googleapis.com",
    "www.googleapis.com",
    "firebase.googleapis.com",
    "google-analytics.com",
    "www.google-analytics.com",
    "analytics.google.com"
];

function shouldBypass(url) {
    return NEVER_INTERCEPT_HOSTS.some(host => url.hostname === host || url.hostname.endsWith("." + host));
}

self.addEventListener("install", (event) => {
    event.waitUntil(
        caches.open(SHELL_CACHE_NAME).then((cache) => {
            return Promise.allSettled(
                PRECACHE_URLS.map((url) =>
                    fetch(url, { mode: url.startsWith("http") ? "cors" : "same-origin" })
                        .then((res) => {
                            if (res && (res.ok || res.type === "opaque")) return cache.put(url, res);
                        })
                        .catch(() => {})
                )
            );
        }).then(() => self.skipWaiting())
    );
});

self.addEventListener("activate", (event) => {
    event.waitUntil(
        caches.keys()
            .then((keys) => Promise.all(keys.filter((key) => key !== SHELL_CACHE_NAME).map((key) => caches.delete(key))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener("fetch", (event) => {
    const req = event.request;
    if (req.method !== "GET") return;

    const url = new URL(req.url);
    if (url.protocol !== "http:" && url.protocol !== "https:") return;
    if (shouldBypass(url)) return;

    event.respondWith(
        caches.open(SHELL_CACHE_NAME).then((cache) =>
            cache.match(req).then((cachedResponse) => {
                const networkFetch = fetch(req)
                    .then((networkResponse) => {
                        if (networkResponse && (networkResponse.ok || networkResponse.type === "opaque")) {
                            cache.put(req, networkResponse.clone());
                        }
                        return networkResponse;
                    })
                    .catch(() => cachedResponse);
                return cachedResponse || networkFetch;
            })
        )
    );
});
