# Project notes for Claude

## Version number (always bump)
Every time the game is updated (any commit that changes the game), raise `CONFIG.VERSION` in `js/config.js`
**in the same commit**. It is shown on the start menu ("Version X.Y.Z"), in Settings and in the manifest-less UI.

- Bug fix / small tweak: bump the patch number (1.1.0 → 1.1.1)
- New feature: bump the minor number and reset patch (1.1.4 → 1.2.0)
- Big overhaul: bump the major number

Mention the new version number in the summary to the user.

## Testing
- `index.html` is the landing page (screenshots live in `assets/shots/`); the game itself is `play.html`.
- The game is static files (Three.js + PeerJS from a CDN). Locally, serve with `npx http-server -p 8123 .`.
- The CDN is blocked in the cloud sandbox, so tests route `three@0.160.0/build/three.module.js` to a local copy.

## Deploy
Push to `main`; GitHub Pages serves the repo root.
