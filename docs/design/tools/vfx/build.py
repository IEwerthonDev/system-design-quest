"""Gera docs/design/mockups/vfx/vfx.html a partir de vfx.src.html + vfx.js, embutindo runas e sigilo de docs/design/marca/."""
import json
import re
from pathlib import Path

HERE = Path(__file__).resolve().parent
DESIGN = HERE.parent.parent
MARCA = DESIGN / 'marca'
OUT = DESIGN / 'mockups' / 'vfx' / 'vfx.html'

SCHOOLS = ['client', 'edge', 'traffic', 'security', 'compute', 'messaging', 'data', 'observability']


def frame_of(school: str) -> str:
    svg = (MARCA / 'runas' / f'escola-{school}.svg').read_text()
    body = re.sub(r'^<svg[^>]*>|</svg>$', '', svg.strip())
    return re.match(r'<(path|circle)[^>]*/>', body).group(0)


def inline(svg: str) -> str:
    svg = re.sub(r'<title>.*?</title>', '', svg)
    svg = re.sub(r'\scolor="[^"]*"', '', svg, count=1)
    return re.sub(r'\s(width|height)="\d+"', '', svg, count=2)


def main() -> None:
    src = (HERE / 'vfx.src.html').read_text()
    sprite = (MARCA / 'runas' / '_sprite.svg').read_text().strip()
    frames = {s: frame_of(s) for s in SCHOOLS}
    html = (src
            .replace('<!--@SPRITE-->', sprite)
            .replace('/*@FRAMES*/', json.dumps(frames))
            .replace('/*@SIGIL*/', json.dumps(inline((MARCA / 'sigilo.svg').read_text())))
            .replace('/*@SIGILMONO*/', json.dumps(inline((MARCA / 'sigilo-mono.svg').read_text())))
            .replace('/*@SCRIPT*/', (HERE / 'vfx.js').read_text()))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(html)
    print(OUT.relative_to(DESIGN.parent.parent), len(html))


if __name__ == '__main__':
    main()
