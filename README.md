# Pong Duels

A first-person 3D ping pong game that runs in the browser. Play first to 5, 10 or 15 against a robot in a cozy basement. The Bot table is playable; the Online table lists the open rooms, each named after its player and opened with a password, so two players can meet, and walk around the same basement, then play each other. Customize your character at the clothes rack.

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
- `voice.js`: voice chat inside a room, straight between the two phones
- `paddles.js`: the paddles, their abilities, prices and coins
- `themes.js`: the wall and light colors in the TV's catalog
- `badges.js`: the badges players can wear next to their name
- `keep.js`: a second copy of the player's account on their phone, put back if the browser loses the first
- `names.js`: the filter for names people type
- `board.js`: the wall leaderboard. Signed scores shared through free public MQTT servers; `BANNED` takes a cheater off the wall, `BAN_NAMES` bans a player from the whole game, and the owner's phone signs that ban. It also keeps each typed name to one player, signs the OG badge, and counts how many people have the game open, for the board left of the TV

There is no build step. Open `index.html`, or serve the folder with any web server.
