/* =====================================================================================
   T ZERONE — CENTRALIZED ASSET MANIFEST
   Single source of truth for all static images, icons, and game audio.
   Each entry defines a local path inside ./assets/ and a remote fallback URL.
   If the local file exists in assets/, it loads locally; otherwise it falls back
   automatically to the remote URL so the site never shows a broken image/audio.
   ===================================================================================== */
(function (global) {
    "use strict";

    var MANIFEST = {
        images: {
            logo: {
                local: "assets/images/TZERONE_OFFICIAL_LOGO.png",
                remote: "https://raw.githubusercontent.com/TARHIT-T0SVX/All-image-t-z/refs/heads/main/TZERONE_OFFICIAL_LOGO.png"
            },
            faviconSquare: {
                local: "assets/images/fav-icon-main-logo-rounded-square.png",
                remote: "https://raw.githubusercontent.com/TARHIT-IS02/all-images/refs/heads/main/fav-icon-main-logo-rounded-square.png"
            },
            faviconRound: {
                local: "assets/images/fav-icon-main-logo-round.png",
                remote: "https://raw.githubusercontent.com/TARHIT-IS02/all-images/refs/heads/main/fav-icon-main-logo-round.png"
            },
            giveawayDefault: {
                local: "assets/images/gift_giveaway_bb.png",
                remote: "https://raw.githubusercontent.com/TARHIT-T0SVX/All-image-t-z/refs/heads/main/gift_giveaway_bb.png"
            },
            giveawayEnded: {
                local: "assets/images/event_end_bb.png",
                remote: "https://raw.githubusercontent.com/TARHIT-T0SVX/All-image-t-z/refs/heads/main/event_end_bb.png"
            },
            barbarianThinking: {
                local: "assets/images/barbarian_thinking.png",
                remote: "https://raw.githubusercontent.com/TARHIT-T0SVX/All-image-t-z/refs/heads/main/barbarian_thinking.png"
            },
            barbarianThumbsup: {
                local: "assets/images/barbarian_thumbsup.png",
                remote: "https://raw.githubusercontent.com/TARHIT-T0SVX/All-image-t-z/refs/heads/main/barbarian_thumbsup.png"
            },
            submittedThumbsup: {
                local: "assets/images/Submitted_page_barbarian_thumbsup.png",
                remote: "https://raw.githubusercontent.com/TARHIT-T0SVX/All-image-t-z/refs/heads/main/Submitted_page_barbarian_thumbsup.png"
            },
            barbarianHoldingPrize: {
                local: "assets/images/barbarian_holding_prize.png",
                remote: "https://raw.githubusercontent.com/TARHIT-T0SVX/All-image-t-z/refs/heads/main/barbarian_holding_prize.png"
            },
            gameFeatured: {
                local: "assets/images/clash_blade_official_icon_T01.jpeg",
                remote: "https://raw.githubusercontent.com/TARHIT-T0SVX/All-image-t-z/refs/heads/main/Game/clash_blade_official_icon_T01.jpeg"
            }
        },
        audio: {
            home: {
                local: "assets/audio/clash_blade_game_home_screen.mp3",
                remote: "https://raw.githubusercontent.com/TARHIT-T0SVX/All-image-t-z/main/Game/Game_music/clash_blade_game_home_screen.mp3"
            },
            combat: {
                local: "assets/audio/clash_blade_game_enemy_fight.mp3",
                remote: "https://raw.githubusercontent.com/TARHIT-T0SVX/All-image-t-z/main/Game/Game_music/clash_blade_game_enemy_fight.mp3"
            },
            boss: {
                local: "assets/audio/clash_blade_game_boss_fight.mp3",
                remote: "https://raw.githubusercontent.com/TARHIT-T0SVX/All-image-t-z/main/Game/Game_music/clash_blade_game_boss_fight.mp3"
            }
        }
    };

    function getAsset(category, key, basePrefix) {
        var prefix = basePrefix || "";
        var cat = MANIFEST[category];
        if (!cat || !cat[key]) return "";
        return prefix + cat[key].local;
    }

    function getRemoteFallback(category, key) {
        var cat = MANIFEST[category];
        if (!cat || !cat[key]) return "";
        return cat[key].remote;
    }

    // Attaches local-first + remote-fallback loading to any element with [data-asset-key]
    function hydrateDomAssets(basePrefix) {
        var prefix = basePrefix || "";
        var imgs = document.querySelectorAll("img[data-asset-key]");
        imgs.forEach(function (img) {
            var key = img.getAttribute("data-asset-key");
            var entry = MANIFEST.images[key];
            if (!entry) return;
            var localSrc = prefix + entry.local;
            img.addEventListener("error", function onAssetErr() {
                if (img.dataset.assetFallbackApplied === "1") return;
                img.dataset.assetFallbackApplied = "1";
                img.src = entry.remote;
            });
            if (!img.getAttribute("src")) {
                img.src = localSrc;
            }
        });
    }

    global.TZAssets = {
        manifest: MANIFEST,
        getImage: function (key, basePrefix) { return getAsset("images", key, basePrefix); },
        getImageFallback: function (key) { return getRemoteFallback("images", key); },
        getAudio: function (key, basePrefix) { return getAsset("audio", key, basePrefix); },
        getAudioFallback: function (key) { return getRemoteFallback("audio", key); },
        hydrateDomAssets: hydrateDomAssets
    };
})(window);
