"""Marca do System Design Quest: sigilo, logos, ícones de app e runas do Grimório.

Uso: python3 -I docs/design/tools/marca.py <GrenzeGotisch-700.ttf>
Gera docs/design/marca/** (SVG) e as páginas docs/design/mockups/marca/*.html.
Os PNGs saem de docs/design/tools/marca_png.sh (rsvg-convert + ImageMagick).
Geometria original; o wordmark vira contorno (Grenze Gotisch, SIL OFL 1.1).
"""
import json
import math
import pathlib
import re
import sys

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

DESIGN = pathlib.Path(__file__).resolve().parents[1]
OUT = DESIGN / 'marca'
RUNAS = OUT / 'runas'
PAGES = DESIGN / 'mockups' / 'marca'

COR = {
    'abyss': '#0a0810',
    'crypt': '#120e18',
    'bone': '#ede8f1',
    'arcane': '#c493ea',
    'arcane_fill': '#6a2c8c',
    'night': '#3a1d4a',
    'gold': '#c8a15a',
    'gold_ink': '#6b4f1d',
    'parchment': '#ede8f1',
    'lilac': '#e2c9f7',
}

ESCURO = {'ring': COR['gold'], 'edge': COR['arcane'], 'node': COR['arcane_fill'], 'node_line': COR['arcane'], 'spark': COR['gold'], 'text': COR['bone']}
CLARO = {'ring': COR['gold_ink'], 'edge': COR['arcane_fill'], 'node': COR['lilac'], 'node_line': COR['arcane_fill'], 'spark': COR['gold_ink'], 'text': COR['abyss']}
MONO = {k: 'currentColor' for k in ESCURO}


def f(n):
    s = f'{n:.2f}'.rstrip('0').rstrip('.')
    return '0' if s in ('-0', '') else s


def polar(r, deg, c=32):
    a = math.radians(deg)
    return c + r * math.cos(a), c + r * math.sin(a)


NODE_ANGLES = (-90, 30, 150)


def triangle(radius):
    return [polar(radius, a) for a in NODE_ANGLES]


def sigil(p, mono=False):
    """Sigilo completo, grade 64: anel de runas + três nós em triângulo + centelha."""
    out = [
        f'<circle cx="32" cy="32" r="29" fill="none" stroke="{p["ring"]}" stroke-width="2.6"/>',
        f'<circle cx="32" cy="32" r="24.5" fill="none" stroke="{p["ring"]}" stroke-width="1" opacity=".55"/>',
    ]
    ticks = []
    for a in range(-90, 270, 30):
        if a in NODE_ANGLES or a - 360 in NODE_ANGLES:
            continue
        x1, y1 = polar(25.6, a)
        x2, y2 = polar(27.9, a)
        ticks.append(f'M{f(x1)} {f(y1)}L{f(x2)} {f(y2)}')
    out.append(f'<path d="{"".join(ticks)}" stroke="{p["ring"]}" stroke-width="1.4" stroke-linecap="round"/>')
    for a in NODE_ANGLES:
        cx, cy = polar(26.75, a)
        d = 1.7
        out.append(f'<path d="M{f(cx)} {f(cy - d)}L{f(cx + d)} {f(cy)}L{f(cx)} {f(cy + d)}L{f(cx - d)} {f(cy)}Z" fill="{p["ring"]}" transform="rotate({a + 90} {f(cx)} {f(cy)})"/>')
    pts = triangle(15)
    edges = ''.join(f'M{f(pts[i][0])} {f(pts[i][1])}L{f(pts[(i + 1) % 3][0])} {f(pts[(i + 1) % 3][1])}' for i in range(3))
    out.append(f'<path d="{edges}" stroke="{p["edge"]}" stroke-width="3" stroke-linecap="round"/>')
    node_fill = p['node'] if not mono else 'currentColor'
    for x, y in pts:
        out.append(f'<circle cx="{f(x)}" cy="{f(y)}" r="4.8" fill="{node_fill}" stroke="{p["node_line"]}" stroke-width="2.6"/>')
    out.append(f'<path d="M32 28.2 34.4 32 32 35.8 29.6 32Z" fill="{p["spark"]}"/>')
    return ''.join(out)


def sigil_small(p, mono=False):
    """Versão para 16-32 px: sem marcas finas, anel e traço grossos, nós cheios."""
    pts = triangle(15.5)
    edges = ''.join(f'M{f(pts[i][0])} {f(pts[i][1])}L{f(pts[(i + 1) % 3][0])} {f(pts[(i + 1) % 3][1])}' for i in range(3))
    node = p['edge'] if not mono else 'currentColor'
    out = [
        f'<circle cx="32" cy="32" r="27" fill="none" stroke="{p["ring"]}" stroke-width="4"/>',
        f'<path d="{edges}" stroke="{p["edge"]}" stroke-width="4.5" stroke-linejoin="round"/>',
    ]
    out += [f'<circle cx="{f(x)}" cy="{f(y)}" r="6.2" fill="{node}"/>' for x, y in pts]
    return ''.join(out)


def svg(w, h, body, title=None, extra=''):
    t = f'<title>{title}</title>' if title else ''
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {f(w)} {f(h)}" width="{f(w)}" height="{f(h)}"{extra}>{t}{body}</svg>\n'


class Wordmark:
    def __init__(self, ttf):
        self.font = TTFont(ttf)
        self.gs = self.font.getGlyphSet()
        self.cmap = self.font.getBestCmap()
        self.upm = self.font['head'].unitsPerEm
        self.cap = self.font['OS/2'].sCapHeight or 700
        self.kern = self._kerning()

    def _kerning(self):
        pairs = {}
        if 'GPOS' not in self.font:
            return pairs
        gpos = self.font['GPOS'].table
        for lookup in gpos.LookupList.Lookup:
            for sub in lookup.SubTable:
                if lookup.LookupType == 9:
                    if sub.ExtensionLookupType != 2:
                        continue
                    sub = sub.ExtSubTable
                elif lookup.LookupType != 2:
                    continue
                cov = sub.Coverage.glyphs
                if sub.Format == 1:
                    for i, first in enumerate(cov):
                        for rec in sub.PairSet[i].PairValueRecord:
                            v = rec.Value1
                            if v is not None and getattr(v, 'XAdvance', 0):
                                pairs.setdefault((first, rec.SecondGlyph), v.XAdvance)
                elif sub.Format == 2:
                    c1 = sub.ClassDef1.classDefs if sub.ClassDef1 else {}
                    c2 = sub.ClassDef2.classDefs if sub.ClassDef2 else {}
                    seconds = {}
                    for g, k in c2.items():
                        seconds.setdefault(k, []).append(g)
                    for first in cov:
                        row = sub.Class1Record[c1.get(first, 0)]
                        for k2, rec in enumerate(row.Class2Record):
                            v = rec.Value1
                            if v is None or not getattr(v, 'XAdvance', 0) or k2 == 0:
                                continue
                            for second in seconds.get(k2, []):
                                pairs.setdefault((first, second), v.XAdvance)
        return pairs

    def run(self, text, size, x0, baseline):
        s = size / self.upm
        x = 0.0
        prev = None
        paths = []
        hmtx = self.font['hmtx']
        for ch in text:
            g = self.cmap[ord(ch)]
            if prev is not None:
                x += self.kern.get((prev, g), 0)
            pen = SVGPathPen(self.gs)
            self.gs[g].draw(TransformPen(pen, (s, 0, 0, -s, x0 + x * s, baseline)))
            d = pen.getCommands()
            if d:
                paths.append(d)
            x += hmtx[g][0]
            prev = g
        return ''.join(paths), x * s

    def width(self, text, size):
        return self.run(text, size, 0, 0)[1]


def round_path(d):
    return re.sub(r'-?\d+\.\d+', lambda m: f(float(m.group())), d)


def logos(wm):
    files = {}
    size = 40
    cap = wm.cap * size / wm.upm
    text = 'System Design Quest'
    tw = wm.width(text, size)
    gap, h = 18, 64
    w = h + gap + tw + 4
    baseline = 32 + cap / 2
    for nome, p, mono in (('logo-horizontal', ESCURO, False), ('logo-horizontal-claro', CLARO, False), ('logo-horizontal-mono', MONO, True)):
        d, _ = wm.run(text, size, h + gap, baseline)
        body = f'<g>{sigil(p, mono)}</g><path d="{round_path(d)}" fill="{p["text"]}"/>'
        extra = ' color="#0a0810"' if mono else ''
        files[f'{nome}.svg'] = svg(w, h, body, 'System Design Quest', extra)

    l1, l2 = 'System Design', 'Quest'
    w1, w2 = wm.width(l1, size), wm.width(l2, size)
    sw = max(w1, w2) + 8
    sh = 96 + 20 + cap * 2 + 22 + size * 0.3
    sx = 96 / 64
    for nome, p, mono in (('logo-empilhado', ESCURO, False), ('logo-empilhado-claro', CLARO, False), ('logo-empilhado-mono', MONO, True)):
        b1 = 96 + 20 + cap
        b2 = b1 + cap + 22
        d1, _ = wm.run(l1, size, (sw - w1) / 2, b1)
        d2, _ = wm.run(l2, size, (sw - w2) / 2, b2)
        body = (f'<g transform="translate({f((sw - 96) / 2)} 0) scale({f(sx)})">{sigil(p, mono)}</g>'
                f'<path d="{round_path(d1 + d2)}" fill="{p["text"]}"/>')
        extra = ' color="#0a0810"' if mono else ''
        files[f'{nome}.svg'] = svg(sw, sh, body, 'System Design Quest', extra)
    return files


def icons():
    files = {}
    files['sigilo.svg'] = svg(64, 64, sigil(ESCURO), 'System Design Quest')
    files['sigilo-claro.svg'] = svg(64, 64, sigil(CLARO), 'System Design Quest')
    files['sigilo-mono.svg'] = svg(64, 64, sigil(MONO, True), 'System Design Quest', ' color="#0a0810"')
    tile = f'<rect width="64" height="64" rx="13" fill="{COR["abyss"]}"/>'
    files['favicon.svg'] = svg(64, 64, tile + sigil_small(ESCURO), 'System Design Quest')
    files['favicon-mono.svg'] = svg(64, 64, sigil_small(MONO, True), 'System Design Quest', ' color="#0a0810"')
    full = f'<rect width="64" height="64" fill="{COR["abyss"]}"/>'
    files['apple-touch-icon.svg'] = svg(64, 64, full + f'<g transform="translate(6.4 6.4) scale(.8)">{sigil(ESCURO)}</g>')
    files['icon.svg'] = svg(64, 64, f'<rect width="64" height="64" rx="12" fill="{COR["abyss"]}"/>' + f'<g transform="translate(5.12 5.12) scale(.84)">{sigil(ESCURO)}</g>')
    k = 0.72
    files['icon-maskable.svg'] = svg(64, 64, full + f'<g transform="translate({f(32 - 32 * k)} {f(32 - 32 * k)}) scale({k})">{sigil(ESCURO)}</g>')
    return files


FRAMES = {
    'client': '<circle cx="12" cy="12" r="9.6"/>',
    'edge': '<path d="M12 2.4 20.3 7.2v9.6L12 21.6 3.7 16.8V7.2Z"/>',
    'traffic': '<path d="M12 2.2 21.8 12 12 21.8 2.2 12Z"/>',
    'compute': '<path d="M7.2 3h9.6L21 7.2v9.6L16.8 21H7.2L3 16.8V7.2Z"/>',
    'data': '<path d="M7.6 3.4h8.8l5 5.8L12 21 2.6 9.2Z"/>',
    'messaging': '<path d="M4.6 21V10.4a7.4 7.4 0 0 1 14.8 0V21Z"/>',
    'observability': '<path d="M2 12Q12 2.6 22 12 12 21.4 2 12Z"/>',
    'security': '<path d="M12 2.6 19.6 5.4v5.8c0 5-3.2 8.2-7.6 10.2-4.4-2-7.6-5.2-7.6-10.2V5.4Z"/>',
}

ESCOLA = {
    'client': ('Cliente', 'normal'), 'edge': ('Borda', 'magic'), 'traffic': ('Tráfego', 'magic'),
    'security': ('Segurança', 'magic'), 'compute': ('Computação', 'rare'), 'messaging': ('Mensageria', 'rare'),
    'data': ('Dados', 'unique'), 'observability': ('Observabilidade', 'normal'),
}


def n(x, y, r=1.5):
    return f'<circle cx="{f(x)}" cy="{f(y)}" r="{f(r)}" fill="currentColor" stroke="none"/>'


def ring_nodes(cx, cy, r):
    return ''.join(n(cx + r * math.cos(math.radians(a)), cy + r * math.sin(math.radians(a)), 1.35) for a in NODE_ANGLES)


MARKS = {
    'client_web': ('client', 'Web Client', '<rect x="7" y="7.6" width="10" height="7.8" rx="1.2"/><path d="M7 10.2h10M10.4 17.6h3.2"/>' + n(12, 12.8, 1.2)),
    'client_mobile': ('client', 'Mobile Client', '<rect x="9" y="6.4" width="6" height="11.2" rx="1.6"/>' + n(12, 15.2, 1.1)),
    'dns': ('edge', 'DNS', '<path d="M12 6.6V17M12 8.2h3.6l1.4 1.4-1.4 1.4H12M12 12.4H8.4L7 13.8l1.4 1.4H12"/>' + n(12, 17.4)),
    'cdn': ('edge', 'CDN', '<circle cx="12" cy="12" r="4.6"/><path d="M7.4 12h9.2"/>' + ring_nodes(12, 12, 4.6)),
    'load_balancer': ('traffic', 'Load Balancer', '<path d="M12 7.4v4M12 11.4 8.2 15.6M12 11.4v4.4M12 11.4l3.8 4.2"/>' + n(12, 7.2) + n(8, 16) + n(12, 16.4) + n(16, 16)),
    'api_gateway': ('traffic', 'API Gateway', '<path d="M8.6 16.6v-4.4a3.4 3.4 0 0 1 6.8 0v4.4M7.4 16.6h9.2"/>' + n(12, 13.8, 1.3)),
    'rate_limiter': ('traffic', 'Rate Limiter', '<path d="M8.8 7.4h6.4M8.8 16.6h6.4M9.6 7.4 14.4 16.6M14.4 7.4 9.6 16.6"/>' + n(12, 14.8, 1.2)),
    'reverse_proxy': ('traffic', 'Reverse Proxy', '<path d="M8.6 10.2h7.6l-1.8-1.8M15.4 13.8H7.8l1.8 1.8"/>' + n(7.4, 10.2, 1.3) + n(16.6, 13.8, 1.3)),
    'websocket_gateway': ('traffic', 'WebSocket Gateway', '<path d="M8.6 12c1.1-2.4 2.3-2.4 3.4 0s2.3 2.4 3.4 0"/>' + n(7, 12) + n(17, 12)),
    'app_server': ('compute', 'App Server', '<rect x="7.4" y="7.2" width="9.2" height="4.3" rx="1"/><rect x="7.4" y="12.5" width="9.2" height="4.3" rx="1"/>' + n(9.6, 9.35, 1.05) + n(9.6, 14.65, 1.05)),
    'microservice': ('compute', 'Microservice', '<path d="M12 9.4 9 14.4M12 9.4l3 5M9.6 15.8h4.8"/><rect x="10.5" y="6.2" width="3" height="3" rx=".5"/><rect x="6.6" y="14.3" width="3" height="3" rx=".5"/><rect x="14.4" y="14.3" width="3" height="3" rx=".5"/>'),
    'serverless': ('compute', 'Serverless', '<path d="M13.2 6.6 9.2 12.6h3.2l-1.2 4.8 4-6h-3.2Z"/>'),
    'worker': ('compute', 'Worker', '<path d="M16.2 12a4.2 4.2 0 1 1-1.25-3M15.4 6.6v2.6h-2.6"/>' + n(12, 12, 1.3)),
    'auth_service': ('security', 'Auth Service', '<circle cx="9.4" cy="11.4" r="2.4"/><path d="M11.8 11.4h5M15 11.4v2M16.8 11.4v1.6"/>'),
    'waf': ('security', 'WAF', '<path d="M7.4 15.4V9.4h1.8v1.8h1.9V9.4h1.8v1.8h1.9V9.4h1.8v6Z"/>'),
    'cache_redis': ('data', 'Cache', '<path d="M12 6.8 13.1 10 16.2 11.1 13.1 12.2 12 15.4 10.9 12.2 7.8 11.1 10.9 10Z"/>'),
    'sql_db': ('data', 'SQL DB', '<ellipse cx="12" cy="8.6" rx="3.6" ry="1.3"/><path d="M8.4 8.6v4.6c0 .8 1.6 1.4 3.6 1.4s3.6-.6 3.6-1.4V8.6M8.4 10.9c0 .8 1.6 1.4 3.6 1.4s3.6-.6 3.6-1.4"/>'),
    'nosql_db': ('data', 'NoSQL DB', '<path d="M9.6 8.6h4.8M9.6 8.6v4.6M9.6 8.6l4.8 4.6"/>' + n(9.6, 8.6) + n(14.4, 8.6) + n(9.6, 13.2) + n(14.4, 13.2)),
    'object_storage': ('data', 'Object Storage', '<path d="M8 9.4h8l-1 5.6H9ZM9.6 9.4q2.4-2.8 4.8 0"/>' + n(12, 12.2, 1.1)),
    'search_engine': ('data', 'Search Engine', '<circle cx="11" cy="10" r="2.8"/><path d="m13 12 2.2 2.2"/>' + n(15.4, 14.4, 1.2)),
    'message_queue': ('messaging', 'Message Queue', '<path d="M8 14h8M14.6 12.4 16.2 14l-1.6 1.6"/>' + n(8, 14) + n(11.4, 14)),
    'kafka': ('messaging', 'Kafka', '<path d="M8 10.4h6.4M8 13.6h8M8 16.8h4.8"/>' + n(14.6, 10.4, 1.2) + n(16.2, 13.6, 1.2) + n(13, 16.8, 1.2)),
    'pub_sub': ('messaging', 'Pub/Sub', '<path d="M9.6 13a3.4 3.4 0 0 1 4.8 0M7.8 11a6 6 0 0 1 8.4 0"/>' + n(12, 15.6)),
    'notification': ('messaging', 'Notification', '<path d="M9.2 15.4v-3a2.8 2.8 0 0 1 5.6 0v3l1 1H8.2Z"/>' + n(12, 18.2, 1.1)),
    'monitoring': ('observability', 'Monitoring', '<path d="M5.4 12h2.8l1.4-2.6 2 5.2 2-5.2 1.2 2.6h2"/>' + n(18, 12, 1.3)),
    'logging': ('observability', 'Logging', '<path d="M10.4 10.4h5.8M10.4 13.6h4.2"/>' + n(8.4, 10.4, 1.2) + n(8.4, 13.6, 1.2)),
}

RUNE_ATTRS = 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"'


def rune_body(t):
    cat, _, mark = MARKS[t]
    return f'<g opacity=".5">{FRAMES[cat]}</g>{mark}'


def escola_body(cat):
    return FRAMES[cat] + ring_nodes(12, 12, 3.2) if cat != 'messaging' else FRAMES[cat] + ring_nodes(12, 13, 3.2)


def runas():
    files = {}
    symbols = []
    for t in MARKS:
        files[f'runas/{t}.svg'] = f'<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" {RUNE_ATTRS}>{rune_body(t)}</svg>\n'
        symbols.append(f'<symbol id="runa-{t}" {RUNE_ATTRS}>{rune_body(t)}</symbol>')
    for c in FRAMES:
        files[f'runas/escola-{c}.svg'] = f'<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" {RUNE_ATTRS}>{escola_body(c)}</svg>\n'
        symbols.append(f'<symbol id="escola-{c}" {RUNE_ATTRS}>{escola_body(c)}</symbol>')
    sprite = f'<svg xmlns="http://www.w3.org/2000/svg" style="position:absolute;width:0;height:0;overflow:hidden" aria-hidden="true">{"".join(symbols)}</svg>'
    files['runas/_sprite.svg'] = sprite + '\n'
    meta = {t: {'category': c, 'label': l, 'rarity': ESCOLA[c][1]} for t, (c, l, _) in MARKS.items()}
    files['runas/runas.json'] = json.dumps(meta, indent=2, ensure_ascii=False) + '\n'
    return files, sprite


def old_runes():
    src = (DESIGN / 'mockups' / 'runes.svg').read_text()
    return dict(re.findall(r'<symbol id="rune-([a-z_]+)"[^>]*>(.*?)</symbol>', src))


def write(files, base):
    for name, content in files.items():
        p = base / name
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(content)


def main():
    if len(sys.argv) != 2:
        sys.exit('uso: marca.py <GrenzeGotisch-700.ttf>')
    wm = Wordmark(sys.argv[1])
    files = {**icons(), **logos(wm)}
    rfiles, sprite = runas()
    files.update(rfiles)
    write(files, OUT)
    sys.path.insert(0, str(pathlib.Path(__file__).parent))
    import marca_pages
    PAGES.mkdir(parents=True, exist_ok=True)
    (PAGES / 'runas.html').write_text(marca_pages.runas_page(sprite, MARKS, ESCOLA, old_runes(), RUNE_ATTRS))
    (PAGES / 'marca.html').write_text(marca_pages.marca_page(files, sprite, MARKS, COR))
    print(f'{len(files)} arquivos em {OUT.relative_to(DESIGN.parent.parent)}')


if __name__ == '__main__':
    main()
