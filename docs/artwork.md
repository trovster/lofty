# Lofty artwork

The icon and the logo are drawn by hand as SVGs in `brand/`. Everything else comes from them:

```sh
npm run artwork
```

It needs librsvg and ImageMagick (`brew install librsvg imagemagick`), and Python with Pillow for the launch images.

- **Icons** (`public/assets/ui/`): from `brand/icon.svg`. They are square and full-bleed, because iOS and Android cut their own corners.
- **Logo** (`public/assets/ui/logo.svg`, `brand/logo.png`): from `brand/logo.svg`. The lettering is Fredoka, already turned into outlines. The balloon's basket hangs below the top of the "y", and its string runs into the letter's foot.
- **Social card** (`public/assets/img/og-image.jpg`): made by hand, and not touched by the script. It is 1200 × 630, with the logo centred over a sunrise and no other balloons. If the logo changes, make it again.
- **iOS launch images** (`public/assets/startup/`): `scripts/startup-images.py` puts the logo on the launch colour, where the title puts it. They aren't committed; the workflow generates them before each build. The matching `<link>` tags are in `index.html`, so add new devices to both.

## Colours

The times of day are in `src/game/Palette.ts`. Colours are mixed as they appear on screen, like paint, so a hex value there is the colour you see. The balloons are in `src/game/Patterns.ts`.

| | |
| --- | --- |
| Cream (lettering) | `#fff6e2` |
| Red (buttons, top band) | `#d8442e` |
| Launch and theme colour | `#6fa8d6` |
