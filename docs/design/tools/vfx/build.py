"""Gera docs/design/mockups/vfx/vfx.html a partir de vfx.src.html + vfx.js, embutindo runas v2 e selo de docs/design/marca/."""
import json
import re
from pathlib import Path

HERE = Path(__file__).resolve().parent
DESIGN = HERE.parent.parent
MARCA = DESIGN / 'marca'
RUNAS = MARCA / 'runas-v2'
OUT = DESIGN / 'mockups' / 'vfx' / 'vfx.html'

SCHOOLS = ['client', 'edge', 'traffic', 'security', 'compute', 'messaging', 'data', 'observability']


def frame_of(school: str) -> str:
    svg = (RUNAS / 'detalhada' / f'escola-{school}.svg').read_text()
    return re.search(r'<path d="([^"]+)" fill="url\(#rv2-plate\)"', svg).group(1)


def seal_runes() -> list[str]:
    svg = (MARCA / 'selo.svg').read_text()
    seen = []
    for d in re.findall(r'<path d="([^"]+)" transform="translate\(', svg):
        if d not in seen:
            seen.append(d)
    return seen[:9]


def inline(svg: str) -> str:
    svg = re.sub(r'<title>.*?</title>', '', svg)
    svg = re.sub(r'\scolor="[^"]*"', '', svg, count=1)
    return re.sub(r'\s(width|height)="[\d.]+"', '', svg, count=2)


def main() -> None:
    src = (HERE / 'vfx.src.html').read_text()
    sprite = (RUNAS / '_sprite.svg').read_text().strip().replace(
        'style="display:none"', 'style="position:absolute;width:0;height:0;overflow:hidden" aria-hidden="true"', 1)
    html = (src
            .replace('<!--@SPRITE-->', sprite)
            .replace('/*@FRAMES*/', json.dumps({s: frame_of(s) for s in SCHOOLS}))
            .replace('/*@SEALRUNES*/', json.dumps(seal_runes()))
            .replace('/*@SEAL*/', json.dumps(inline((MARCA / 'selo.svg').read_text())))
            .replace('/*@SEALMONO*/', json.dumps(inline((MARCA / 'selo-mono.svg').read_text())))
            .replace('/*@SCRIPT*/', (HERE / 'vfx.js').read_text()))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(html)
    print(OUT.relative_to(DESIGN.parent.parent), len(html))


if __name__ == '__main__':
    main()
