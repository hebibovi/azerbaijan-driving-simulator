#!/usr/bin/env python3
"""Draws the Abşeron GT logo: src/ui/mark.ts (word mark as outlines) and public/icon.svg. Needs: pip install fonttools brotli, npm install.
The bar of the A is the Absheron peninsula: a beak that runs out to the right, into the sea."""
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
P = 'node_modules/@fontsource-variable/overpass/files/overpass-%s-wght-italic.woff2'
F = [instantiateVariableFont(TTFont(P % s), {'wght': 900}) for s in ('latin', 'latin-ext')]
LIME, DARK = '#a6f23a', '#0b1016'
# the A in a 100 x 100 box: two legs, and the beak between them
LEGS = 'M2 92L46 8H70L79 92H56L54.500 72H49L52 34L25 92z'
BEAK = 'M36 74L45.500 52H84Q103 53 113 71Q99 66.500 89 74z'

def word(text, x, size, wide=1.12, gap=.0):
    pens = [SVGPathPen(f.getGlyphSet(), ntos=lambda v: f'{v:.1f}'.rstrip('0').rstrip('.')) for f in F]; k = size / 700
    for ch in text:
        f, pen = next((f, p) for f, p in zip(F, pens) if ord(ch) in f.getBestCmap()); g = f.getBestCmap()[ord(ch)]; u = k * 1000 / f['head'].unitsPerEm
        f.getGlyphSet()[g].draw(TransformPen(pen, (u * wide, 0, 0, -u, x, 92))); x += f['hmtx'][g][0] * u * wide + gap
    return ''.join(p.getCommands() for p in pens), x
if __name__ == '__main__':
    import sys
    name, x = word('BŞERON', 107, 62, gap=-1); gt, end = word('GT', x + 15, 62, gap=-1)
    open('src/ui/mark.ts', 'w').write(f"// made by tools/make_logo.py\nexport const LOGO = {{ box: '0 0 {end + 14:.0f} 120', white: '{LEGS}{name}', lime: '{BEAK}{gt}' }};\n")
    open('public/icon.svg', 'w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="21" fill="{DARK}"/><g transform="translate(6.500 12) scale(.76)"><path d="{LEGS}" fill="#fff"/><path d="{BEAK}" fill="{LIME}"/></g></svg>\n')
