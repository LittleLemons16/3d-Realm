# 3D Realm MMO

A low-poly 3D browser MMORPG inspired by classic tick-based RPGs. It runs as pure static files on GitHub Pages: Three.js and PeerJS load from a CDN, and every mesh, texture, icon and sound is generated in code.

## Play
Open `index.html` through any static web server (or GitHub Pages), pick a username, class and colours, then choose **Enter World 1 (Live MMO)** or **Play Solo / Offline**.

- **PC:** click to walk or interact, right-click for options, drag to orbit the camera, scroll to zoom, WASD/arrows to move, Q/E to rotate, Space to use the nearest object, Enter to chat.
- **Mobile:** virtual joystick, tap to walk or interact, long-press for options, drag to orbit, pinch to zoom, and a context action button.

## Features
- 12 skills on the OSRS-style XP curve (1–99), combat levels 3–126, 0.6s game tick
- Melee, Ranged and Magic combat; prayers; spellbook with Home Teleport
- Woodcutting, Mining, Fishing, Cooking and Smithing (furnace + anvil)
- 3 multi-step quests, a 100-slot bank, Trading Post and shops
- P2P multiplayer (PeerJS) with overhead chat, trading, duels and the Ashlands PvP zone
- Auto-save to localStorage, plus export/import save codes for moving between PC and mobile

## Optional Supabase transport
Set `CONFIG.SUPABASE` in `js/config.js` (`enabled`, `url`, `anonKey`) to use Supabase Realtime instead of PeerJS.
