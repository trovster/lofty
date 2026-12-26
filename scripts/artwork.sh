#!/bin/sh
# Draws the icons and the logo from the SVGs in brand/. Needs librsvg and ImageMagick (brew install librsvg imagemagick).
set -e
cd "$(dirname "$0")/.."
for f in favicon-32:32 apple-touch-icon:180 icon-192:192 icon-512:512; do
  rsvg-convert -w "${f#*:}" -h "${f#*:}" brand/icon.svg | magick - -alpha off -strip "public/assets/ui/${f%:*}.png"
done
cp brand/logo.svg public/assets/ui/logo.svg
rsvg-convert -w 1860 brand/logo.svg | magick - -strip brand/logo.png
