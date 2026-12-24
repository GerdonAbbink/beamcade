# Test lab

A copy of the game to try new things in, such as draft maps. The real game does not load anything from this folder.

- `lab-maps.js`: the draft maps. One entry per map at the bottom, one build function per map.
- `start.html`: the start page of the lab (pick a map, bots, mode, sky). The **Phone menu (no header)** button opens `phone-menu.html`.
- `phone-menu.mjs`: draft from pull request 201. Phone landscape hides the top header, puts Settings on the dock, and shows style in the shop. Only the lab copy gets this. It also holds the later phone layout tweaks for Play, Online, Me and Settings.
- `maps/`: one picture per draft map, 360 x 202, name in lowercase with dashes.
- `build.mjs`: makes the lab page. Run `node lab/build.mjs`, then open `lab/out/index.html` through a local web server.

The build takes the game as it is now and adds the drafts, so the lab always has the newest game. It stops with a message when a change in `index.html` no longer fits. It also writes `lab/out/phone-menu.html` for the headerless phone menu draft.

Draft maps play offline only. When a draft is good, it goes into the real game with its own pull request (also `sim.js` for online).
