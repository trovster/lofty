![Lofty: Rise gently. Wander freely. Land softly.](public/assets/img/og-image.jpg)

# Lofty

> **Rise gently. Wander freely. Land softly.**

[![Play Lofty](play-the-game.svg)](https://lofty.games.trovster.com)
<br>
[Find out more](https://games.trovster.com/lofty/)

A relaxing hot air balloon ride, built with three.js. Light the burner, lift off, drift over the countryside on whatever wind you find, and put the basket down somewhere nice. There's no score, no timer and no way to fail.

A balloon has one control: up, or let yourself come down. The wind blows a different way at each height, so choosing a height is how you steer. The ring at the bottom of the screen shows which way you're drifting, and the small arrows on it are the winds above and below you.

- **Four places:** England's fields and villages, the lavender of Provence, the rock chimneys of Cappadocia, and the red mud town and dunes of Timimoun in Algeria. Each is endless.
- **Landings:** touch down and somebody usually comes to see you, whether that's a cricket team, a beekeeper or a ring of curious cows. White flags mark good spots, and so do villages, castles and lakes.
- **Logbook:** every landing gets a page with a picture, a place and a few words.
- **Balloons:** eleven patterns, and one you colour yourself. Seven of them turn up as your landings add up.

A whole day passes in 22 minutes, from first light to a night of stars and back.

| | Touch and mouse | Keyboard |
| --- | --- | --- |
| Burn (go up) | Press and hold anywhere | Space, ↑ or W |
| Come down | Let go | Let go |
| Come down sooner | Hold **Vent** | ↓ or S |
| Look round | Drag | ← / → or A / D |
| Lean out of the basket | The eye, bottom left | C |
| Take a picture | The camera, top right | F |
| Pause | Top right | P or Escape |
| Mute | Top left | M |

The balloon is slow to answer. Let go of the burner and it keeps rising for a moment, so burn a little early and stop a little early.

## Development

Use Node 24 (`.nvmrc`). Run `npm ci`, then `npm run dev`. `npm test` checks the wind, the flight and the land in all four places. `npm run build` type-checks and builds `dist/`.

Add these to the URL to jump to a view:

- `?location=england|provence|cappadocia|timimoun` picks the place.
- `?seed=7` picks where you start, and the winds.
- `?time=first|morning|late|dusk|night` holds the time of day.
- `?height=300` starts you in the air, in metres.
- `?balloon=5` picks a pattern, from 0 to 11.
- `?stats` shows the frame rate and flight numbers.

`window.game` is available in development.

## How it works

The land is a function, not a map. Hills, fields, roads and rivers are all worked out from a position, once in TypeScript for the flight and once in GLSL for the drawing, so the basket and the ground always agree. No maps are downloaded or stored, and it never ends.

- `src/sim/`: the wind, the balloon, the land, the villages and landmarks, and what happens when you land. It doesn't use three.js, so tests can fly it without a screen.
- `src/game/`: everything you see and hear. `Paint.ts` and `Palette.ts` hold the shared shader code and the times of day, `Models.ts` builds every house, tree and cow, `Things.ts` draws them in bulk with their shadows, `Patterns.ts` paints the balloons, and `Game.ts` is the camera and the game loop.
- `src/ui/`: the balloon chooser and the logbook.

To add a place, describe it in `src/sim/Locations.ts` and write its landings in `src/sim/Moments.ts`. `tests/location.mjs` has the checks that every place has to pass.

If a device can't keep up, the game thins the plants first and then draws fewer pixels.

## GitHub Pages

The workflow in `.github/workflows/pages.yml` tests, builds and deploys the game on every push to `main`. Set the repository's Pages source to **GitHub Actions**. It gets the public URL and base path from GitHub, so it works at a repository path and at a custom domain. To build for a particular URL by hand:

```sh
VITE_SITE_URL=https://example.com/lofty/ npm run build -- --base=/lofty/
```

The build also emits `sw.js`, which stores the whole game so that it plays offline after the first visit (on https or localhost).

## Assets

The balloons, the land and everything on it are built in code, and the sound is synthesised, so there are no models, textures or recordings to download. The icons, logo and social card are described in [docs/artwork.md](docs/artwork.md). The lettering is [Fredoka](https://github.com/hafontia/Fredoka-One) (SIL Open Font License). Licences are in `public/assets/licenses/`.
