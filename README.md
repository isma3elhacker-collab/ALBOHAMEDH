# ALBOHAMEDH (Browser Multiplayer Prototype)

**Blue vs Red** castle-vs-castle, 2D, real-time unit summoning. Built with **Phaser 3** + **Socket.IO**.  
No external art required — crisp pixel shapes. Pixel font **Press Start 2P** via Google Fonts.

## ▶️ Run locally
```bash
npm install
npm start
# open http://localhost:3000 in two browser windows (or on two devices)
```

## 🌐 Deploy quickly (Glitch)
1. Go to https://glitch.com → "New Project" → "Import from GitHub"
2. Create a new repo on GitHub and push these files, or drag-drop the zip to a new Glitch project
3. Ensure `package.json` has `"start": "node server.js"` (already set)
4. Click "Show" to get your live URL and share it with a friend

## 🌐 Deploy (Render free tier)
1. Zip upload to a Git repo (or create one).
2. On https://render.com → "New +" → "Web Service"
3. Select your repo, runtime: **Node**, build command: `npm install`, start command: `node server.js`
4. After deploy, open the public URL.

## 🕹 Gameplay
- Top bar: Gold, spawn buttons (SWORD, ARCHER), upgrades (ATK, HP, INCOME)
- Units auto-walk and fight; castles lose HP when hit
- Mini-map at bottom shows positions
- Level statue height grows with your level after upgrades
- Win by reducing the enemy castle HP to zero

## Notes
- Server is **authoritative**. All players connect to a room with max 2 players.
- Balance is simple. Tweak constants in `server.js` (UNITS, GOLD_PER_SEC, etc.).
- Add art later by replacing rectangles with sprites in `client.js`.