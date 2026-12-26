"""Regenerates the iOS launch images (public/assets/startup/) and prints the <link> tags for index.html.
They match #splash in index.html: one colour, with the logo in the same place and at the same size, so launching runs into loading.
Needs Pillow: python3 scripts/startup-images.py"""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'public/assets/startup'
SKY = '#6fa8d6'
# (css width, css height, pixel ratio)
DEVICES = [
    (440, 956, 3), (402, 874, 3), (430, 932, 3), (393, 852, 3), (428, 926, 3), (390, 844, 3),
    (375, 812, 3), (414, 896, 3), (414, 896, 2), (375, 667, 2), (414, 736, 3),
    (820, 1180, 2), (834, 1194, 2), (834, 1112, 2), (768, 1024, 2), (1024, 1366, 2),
]
# Drawn from brand/logo.svg by scripts/artwork.sh.
logo = Image.open(ROOT / 'brand/logo.png').convert('RGBA')

OUT.mkdir(parents=True, exist_ok=True)
links = []
for w, h, r in DEVICES:
    for orient, (cw, ch) in (('portrait', (w, h)), ('landscape', (h, w))):
        phone = w < 768
        notch = (47 if h in (812, 844, 896, 926) else 20 if h < 800 else 59) if phone else 24
        # The same sums as .logo in index.html.
        if orient == 'portrait':
            lw = min(cw * .8, 480)
            left, top = (cw - lw) / 2, notch + ch * .07
        else:
            lw = min(cw * .4, ch * .78, 620)
            left, top = (notch if phone and notch > 20 else 0) + cw * .06, (0 if phone else notch) + ch * .09
        img = Image.new('RGB', (cw * r, ch * r), SKY)
        lg = logo.resize((round(lw * r), round(lw * r * logo.height / logo.width)), Image.LANCZOS)
        img.paste(lg, (round(left * r), round(top * r)), lg)
        name = f'{cw * r}x{ch * r}.png'
        img.save(OUT / name, optimize=True)
        links.append(
            f'    <link rel="apple-touch-startup-image" href="%BASE_URL%assets/startup/{name}" '
            f'media="(device-width: {w}px) and (device-height: {h}px) and (-webkit-device-pixel-ratio: {r}) and (orientation: {orient})" />'
        )
print('\n'.join(links))
