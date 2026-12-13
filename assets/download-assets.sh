#!/usr/bin/env bash
# Downloads all T ZERONE image and audio assets into local ./assets/ folders.
set -euo pipefail
cd "$(dirname "$0")"

mkdir -p images audio

echo "Downloading images..."
curl -fsSL -o images/TZERONE_OFFICIAL_LOGO.png "https://raw.githubusercontent.com/TARHIT-T0SVX/All-image-t-z/refs/heads/main/TZERONE_OFFICIAL_LOGO.png"
curl -fsSL -o images/fav-icon-main-logo-rounded-square.png "https://raw.githubusercontent.com/TARHIT-IS02/all-images/refs/heads/main/fav-icon-main-logo-rounded-square.png"
curl -fsSL -o images/fav-icon-main-logo-round.png "https://raw.githubusercontent.com/TARHIT-IS02/all-images/refs/heads/main/fav-icon-main-logo-round.png"
curl -fsSL -o images/gift_giveaway_bb.png "https://raw.githubusercontent.com/TARHIT-T0SVX/All-image-t-z/refs/heads/main/gift_giveaway_bb.png"
curl -fsSL -o images/event_end_bb.png "https://raw.githubusercontent.com/TARHIT-T0SVX/All-image-t-z/refs/heads/main/event_end_bb.png"
curl -fsSL -o images/barbarian_thinking.png "https://raw.githubusercontent.com/TARHIT-T0SVX/All-image-t-z/refs/heads/main/barbarian_thinking.png"
curl -fsSL -o images/barbarian_thumbsup.png "https://raw.githubusercontent.com/TARHIT-T0SVX/All-image-t-z/refs/heads/main/barbarian_thumbsup.png"
curl -fsSL -o images/Submitted_page_barbarian_thumbsup.png "https://raw.githubusercontent.com/TARHIT-T0SVX/All-image-t-z/refs/heads/main/Submitted_page_barbarian_thumbsup.png"
curl -fsSL -o images/barbarian_holding_prize.png "https://raw.githubusercontent.com/TARHIT-T0SVX/All-image-t-z/refs/heads/main/barbarian_holding_prize.png"
curl -fsSL -o images/clash_blade_official_icon_T01.jpeg "https://raw.githubusercontent.com/TARHIT-T0SVX/All-image-t-z/refs/heads/main/Game/clash_blade_official_icon_T01.jpeg"

echo "Downloading audio..."
curl -fsSL -o audio/clash_blade_game_home_screen.mp3 "https://raw.githubusercontent.com/TARHIT-T0SVX/All-image-t-z/main/Game/Game_music/clash_blade_game_home_screen.mp3"
curl -fsSL -o audio/clash_blade_game_enemy_fight.mp3 "https://raw.githubusercontent.com/TARHIT-T0SVX/All-image-t-z/main/Game/Game_music/clash_blade_game_enemy_fight.mp3"
curl -fsSL -o audio/clash_blade_game_boss_fight.mp3 "https://raw.githubusercontent.com/TARHIT-T0SVX/All-image-t-z/main/Game/Game_music/clash_blade_game_boss_fight.mp3"

echo "All assets downloaded into ./assets/images and ./assets/audio!"
