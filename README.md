# Pong Duels

A first-person 3D ping pong game that runs in the browser. Play timed matches against a robot in a cozy basement. The Bot table is playable; the Online table lets two players meet in a room with a name and password, and walk around the same basement, then play each other. Customize your character at the clothes rack.

**Play:** https://eliasjoseurena-ship-it.github.io/Pong-Duels/

## Controls

| | Phone (held sideways) | Computer |
|---|---|---|
| Walk | Drag on the left | WASD or arrow keys |
| Look | Drag on the right | Mouse |
| Move paddle in a match | Drag anywhere | Mouse, or A and D |
| Serve | Tap | Click or Space |
| Power shot | Swipe up as you hit | Flick up as you hit, or hold W |

## Files

- `index.html`: menus, scoreboard and styles
- `game.js`: the 3D room, controls and match view
- `match.js`: match rules, ball physics and the bot
- `online.js`: online rooms. `vendor/peerjs.min.js` (MIT) connects the two players
- `sound.js`: ball sounds, made in code
- `update.js`: reloads the home screen app when there is a new version
- `release.sh`: run before each push to give the version a new number
- `board.js`: the wall leaderboard. Scores live in Firebase (Firestore with anonymous sign-in); put the project ID and web API key in `CLOUD`
- `firestore.rules`: what players may write to the leaderboard. Paste it into the Firebase console after changing it

There is no build step. Open `index.html`, or serve the folder with any web server.
