"""Logo do Systems Grimoire: o grimório do arquiteto, desenhado em SVG à mão (geometria em código).

Uso: python3 -I docs/design/tools/logo.py <GrenzeGotisch-700.ttf>
Gera em docs/design/marca/: logo-livro*, selo*, favicon*, ícones de app e lockups (SVG),
e a página docs/design/mockups/marca/marca.html. Os PNG/ICO saem de tools/marca_png.sh.
"""
import math
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from marca import Wordmark, f, round_path, svg  # noqa: E402

DESIGN = pathlib.Path(__file__).resolve().parents[1]
OUT = DESIGN / 'marca'
NOME = 'Systems Grimoire'

COR = {
    'abyss': '#0a0810',
    'bone': '#ede8f1',
    'ink': '#0d0a10',
    'spine': '#3b1f4d',
    'spine_hi': '#6b34a0',
    'spine_lo': '#25132f',
    'cover': '#231926',
    'cover_lo': '#1a121c',
    'pages': '#ece6ee',
    'page_line': '#9a8fa3',
    'gold': '#d6aa68',
    'gold_lo': '#a5793c',
    'rosette_bg': '#2a1d22',
    'seal_faint': '#45284f',
    'seal_gold': '#d9a96a',
    'edge': '#a96fe0',
    'node_ring': '#c993f6',
    'node_core': '#fbf5ff',
    'glow': '#9b3cf0',
}

CX, CY = 226, 288
BOOK_BOX = (0, 6, 408, 524)


def P(points, close=True):
    d = 'M' + 'L'.join(f'{f(x)} {f(y)}' for x, y in points)
    return d + ('Z' if close else '')


def cubic(p0, p1, p2, p3, t):
    u = 1 - t
    return (u ** 3 * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t ** 3 * p3[0],
            u ** 3 * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t ** 3 * p3[1])


def centerline(segs, n=9):
    pts = []
    for i, s in enumerate(segs):
        for k in range(0 if i == 0 else 1, n + 1):
            pts.append(cubic(*s, k / n))
    return pts


def smooth(points, closed=True):
    """Catmull-Rom -> Bézier cúbica."""
    m = len(points)
    get = (lambda i: points[i % m]) if closed else (lambda i: points[max(0, min(m - 1, i))])
    out = [f'M{f(points[0][0])} {f(points[0][1])}']
    rng = range(m) if closed else range(m - 1)
    for i in rng:
        p0, p1, p2, p3 = get(i - 1), get(i), get(i + 1), get(i + 2)
        c1 = (p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6)
        c2 = (p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6)
        out.append(f'C{f(c1[0])} {f(c1[1])} {f(c2[0])} {f(c2[1])} {f(p2[0])} {f(p2[1])}')
    return ''.join(out) + ('Z' if closed else '')


def brush(segs, w0, w1=0.6, bulge=0.0):
    """Pincelada com afinamento: traço central em Béziers, largura w0 -> w1."""
    c = centerline(segs)
    m = len(c)
    left, right = [], []
    for i, (x, y) in enumerate(c):
        a, b = c[max(0, i - 1)], c[min(m - 1, i + 1)]
        dx, dy = b[0] - a[0], b[1] - a[1]
        ln = math.hypot(dx, dy) or 1
        nx, ny = -dy / ln, dx / ln
        t = i / (m - 1)
        w = (w1 + (w0 - w1) * (1 - t) ** 1.15 + bulge * math.sin(math.pi * t)) / 2
        left.append((x + nx * w, y + ny * w))
        right.append((x - nx * w, y - ny * w))
    return smooth(left + right[::-1])


ARM = [
    ([(54, 15), (90, 24), (124, 12), (164, 4)],),
    ([(88, 18), (98, 4), (114, -1), (126, 4)], [(126, 4), (132, 8), (126, 14), (121, 10)]),
    ([(96, 20), (90, 8), (80, 2), (70, 5)],),
    ([(68, 22), (76, 44), (96, 52), (110, 43)], [(110, 43), (116, 37), (109, 31), (104, 36)]),
    ([(112, 17), (122, 30), (136, 34), (150, 27)],),
    ([(132, 10), (140, 3), (148, 1), (156, -1)],),
    ([(62, 30), (64, 46), (58, 58), (50, 66)],),
]
ARM_W = [(11, .8, 7), (7, 1, 7), (7, .8, 6), (9, 1, 8), (7, .8, 6), (5, .6, 3.5), (7, .8, 5)]


def rosette(cx, cy, r, p):
    out = [f'<circle cx="{f(cx)}" cy="{f(cy)}" r="{f(r)}" fill="{p["rosette_bg"]}" stroke="{p["gold_line"]}" stroke-width="2"/>']
    petals = []
    for k in range(8):
        a = math.radians(k * 45 + 22.5)
        ca, sa = math.cos(a), math.sin(a)

        def rot(u, v):
            return cx + u * ca - v * sa, cy + u * sa + v * ca
        pts = [rot(3, 0), rot(7, -4.2), rot(r - 4, -3.2), rot(r - 2.4, 0), rot(r - 4, 3.2), rot(7, 4.2)]
        petals.append(smooth(pts))
    out.append(f'<path d="{"".join(petals)}" fill="{p["gold"]}"/>')
    out.append(f'<circle cx="{f(cx)}" cy="{f(cy)}" r="2.6" fill="{p["gold"]}"/>')
    return ''.join(out)


def corner(p):
    """Canto de filigrana em coordenadas locais (origem no canto da capa, interior em +x/+y)."""
    o = p['outline']
    sw = p['sw']
    plate = [(-3, -3), (58, 1), (68, 68), (1, 58)]
    shade = P([(6, 6), (52, 8), (60, 58), (8, 52)])
    leaves = ''.join(f'<path d="{brush(s, *w)}"/>' for s, w in zip(ARM, ARM_W))
    g = f'fill="{p["gold"]}" stroke="{o}" stroke-width="{sw}" stroke-linejoin="round" paint-order="stroke"'
    mirrored = f'<g transform="matrix(0 1 1 0 0 0)" {g}>{leaves}</g>'
    leaves = f'<g {g}>{leaves}</g>'
    tip = brush(([(52, 52), (66, 60), (80, 74), (92, 76)],), 9, 1.2, 2)
    return (mirrored + leaves +
            f'<path d="{tip}" fill="{p["gold"]}" stroke="{o}" stroke-width="{sw}" paint-order="stroke"/>'
            f'<path d="{P(plate)}" fill="{p.get("plate", p["gold"])}" stroke="{o}" stroke-width="{sw}" stroke-linejoin="round" paint-order="stroke"/>'
            f'<path d="{shade}" fill="none" stroke="{p["gold_lo"]}" stroke-width="1.2" opacity=".8"/>'
            + rosette(33, 33, 21, p))


def strap(y, p):
    o, sw = p['outline'], p['sw']
    tip = P([(5, y - 10), (19, y - 4), (21, y + 30), (7, y + 22)])
    band = P([(16, y + 2), (70, y + 16), (70, y + 40), (16, y + 26)])
    tex = (f'M22 {f(y + 9)}c8 6 14-4 22 2s12 2 20 6M22 {f(y + 18)}c8-3 12 6 20 2s14-2 22 4'
           f'M30 {f(y + 6)}c2 6 6 10 4 16M50 {f(y + 12)}c-2 6 2 12 0 18')
    return (f'<path d="{band}" fill="{p["gold"]}" stroke="{o}" stroke-width="{sw}" stroke-linejoin="round" paint-order="stroke"/>'
            f'<path d="{tex}" fill="none" stroke="{p["gold_lo"]}" stroke-width="1.3" stroke-linecap="round"/>'
            f'<path d="{tip}" fill="{p["gold"]}" stroke="{o}" stroke-width="{sw}" stroke-linejoin="round" paint-order="stroke"/>')


def cap(x, p, tail=False):
    o, sw = p['outline'], p['sw']
    out = ''
    if tail:
        out += f'<path d="{P([(x - 9, 20), (x + 9, 20), (x + 10, 60), (x - 10, 60)])}" fill="{p["gold"]}" stroke="{o}" stroke-width="{sw}" stroke-linejoin="round" paint-order="stroke"/>'
        out += f'<path d="M{f(x - 4)} 30v26" stroke="{p["gold_lo"]}" stroke-width="1.2"/>'
    out += f'<path d="{P([(x - 15, 13), (x + 15, 13), (x + 19, 20), (x + 15, 27), (x - 15, 27), (x - 19, 20)])}" fill="{p["gold"]}" stroke="{o}" stroke-width="{sw}" stroke-linejoin="round" paint-order="stroke"/>'
    out += f'<path d="M{f(x - 8)} 18.5h16" stroke="{p["gold_lo"]}" stroke-width="1.6" stroke-linecap="round"/>'
    return out


RUNES = [
    'M-3 7V-7l6 4-6 3 6 7',
    'M-3-7V7M-3-4l6 4-6 4',
    'M-3 7V-7l6 4V7',
    'M-3-7l5 5-4 4 5 5',
    'M-4 7V-7l4 5 4-5V7',
    'M0 7V-7M-4-6l4 4 4-4',
    'M-3-7V7M3-7V7M-3-3l6 6',
    'M0-7V7M-4-3l4-4 4 4',
    'M0-7V7M-3-2l6 4',
]
RUNE_AT = [(-30, -32), (-11, -38), (11, -38), (30, -32), (-38, 0), (38, 0), (-28, 30), (0, 39), (28, 30)]

NODES_BIG = [(-66, -42), (66, -42), (-66, 36), (66, 36), (0, 79)]
NODES_SMALL = [(0, -101), (0, -86), (-109, 0), (111, 0), (0, 110), (-87, -60), (89, 58)]
EDGES = [((0, -101), (66, -42)), ((0, -86), (-66, -42)), ((-87, -60), (0, -101)), ((-66, -42), (-109, 0)), ((-109, 0), (-66, 36)),
         ((66, -42), (111, 0)), ((111, 0), (66, 36)), ((-66, -42), (-66, 36)), ((66, -42), (66, 36)), ((-66, 36), (0, 79)),
         ((0, 79), (66, 36)), ((-66, 36), (0, 110)), ((0, 110), (89, 58)), ((89, 58), (66, 36)), ((0, -101), (0, -86))]


def faint_band(p):
    marks = []
    for k in range(44):
        a = -90 + k * (360 / 44)
        if k % 11 == 0:
            continue
        g = RUNES[(k * 5) % len(RUNES)]
        x, y = 115 * math.cos(math.radians(a)), 115 * math.sin(math.radians(a))
        marks.append(f'<path d="{g}" transform="translate({f(x)} {f(y)}) rotate({f(a + 90)}) scale(.55)"/>')
    return (f'<g fill="none" stroke="{p["seal_faint"]}" stroke-linecap="round" stroke-linejoin="round" opacity="{p.get("faint_op", 1)}">'
            f'<circle r="127" stroke-width="4"/><circle r="103" stroke-width="2"/><circle r="135" stroke-width="1" opacity=".6"/>'
            f'<g stroke-width="3">{"".join(marks)}</g></g>')


def seal(p, detail='full', uid='s'):
    """Selo da capa centrado em (0,0)."""
    out = []
    glow = p.get('glow_on', True)
    if glow:
        out.append(f'<defs><radialGradient id="{uid}h"><stop offset="0" stop-color="{p["glow"]}" stop-opacity=".28"/><stop offset="1" stop-color="{p["glow"]}" stop-opacity="0"/></radialGradient>'
                   f'<radialGradient id="{uid}n"><stop offset=".25" stop-color="{p["glow"]}" stop-opacity=".9"/><stop offset="1" stop-color="{p["glow"]}" stop-opacity="0"/></radialGradient></defs>'
                   f'<circle r="118" fill="url(#{uid}h)"/>')
    if detail == 'full':
        out.append(faint_band(p))
    edges = ''.join(f'M{f(a[0])} {f(a[1])}L{f(b[0])} {f(b[1])}' for a, b in EDGES)
    out.append(f'<path d="{edges}" fill="none" stroke="{p["edge"]}" stroke-width="{p.get("edge_w", 1.6)}" stroke-linecap="round"/>')
    out.append(f'<circle r="57" fill="{p.get("seal_bg", "none")}" stroke="{p["seal_gold"]}" stroke-width="3"/>')
    runes = ''.join(f'<path d="{g}" transform="translate({x} {y}) scale(1.3)"/>' for g, (x, y) in zip(RUNES, RUNE_AT))
    out.append(f'<g fill="none" stroke="{p["seal_gold"]}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">{runes}'
               f'<path d="M0-22 12 0 0 22-12 0ZM0-22V22M-12 0H12" stroke-width="2.4"/></g>')
    for x, y in NODES_SMALL:
        out.append(f'<circle cx="{x}" cy="{y}" r="5.6" fill="{p["node_bg"]}" stroke="{p["node_ring"]}" stroke-width="1.8"/>'
                   f'<circle cx="{x}" cy="{y}" r="2" fill="{p["node_core"]}"/>')
    for x, y in NODES_BIG:
        if glow:
            out.append(f'<circle cx="{x}" cy="{y}" r="20" fill="url(#{uid}n)"/>')
        out.append(f'<circle cx="{x}" cy="{y}" r="10" fill="{p["node_core"]}" stroke="{p["node_ring"]}" stroke-width="3"/>')
    return ''.join(out)


def book(p, uid='b'):
    o, sw = p['outline'], p['sw']
    spine = (f'M18 44Q18 15 46 15H380V38H62V522H46Q18 522 18 494Z')
    out = [
        f'<path d="M392 34h10v486h-10Z" fill="{p["spine"]}" stroke="{o}" stroke-width="{sw}" paint-order="stroke"/>',
        f'<path d="{spine}" fill="{p["spine"]}" stroke="{o}" stroke-width="{sw}" stroke-linejoin="round" paint-order="stroke"/>',
    ]
    if p.get('shading', True):
        out.append(f'<path d="M24 60Q24 26 48 21H372" fill="none" stroke="{p["spine_hi"]}" stroke-width="4" stroke-linecap="round"/>'
                   f'<path d="M24 60V490" stroke="{p["spine_hi"]}" stroke-width="3" opacity=".7"/>'
                   f'<path d="M38 170c6 14-4 30 2 46M34 280c8 10 0 26 6 40M40 420c-6 12 4 22-2 34" fill="none" stroke="{p["spine_lo"]}" stroke-width="5" stroke-linecap="round"/>'
                   f'<path d="M30 52Q30 32 50 30H62" fill="none" stroke="{p["spine_lo"]}" stroke-width="6" stroke-linecap="round"/>')
    pages = f'M40 47 60 32H366V58H60Z'
    out.append(f'<path d="{pages}" fill="{p["pages"]}" stroke="{o}" stroke-width="{sw}" stroke-linejoin="round" paint-order="stroke"/>')
    if p.get('shading', True):
        out.append(f'<path d="M58 38H362M54 43H362M52 48H362M56 53H362" stroke="{p["page_line"]}" stroke-width="1"/>')
    out.append(f'<path d="M58 56H394V522H58Z" fill="{p["cover"]}" stroke="{o}" stroke-width="{sw}" stroke-linejoin="round" paint-order="stroke"/>')
    if p.get('shading', True):
        out.append(f'<path d="M66 60V516" stroke="{o}" stroke-width="1.6" opacity=".9"/>'
                   f'<path d="M386 70c-6 40 4 80-2 120M384 330c6 30-4 60 2 96" fill="none" stroke="{p["cover_lo"]}" stroke-width="6" stroke-linecap="round"/>')
    out.append(f'<g transform="translate({CX} {CY})">{seal(p, uid=uid)}</g>')
    out.append(strap(88, p) + strap(388, p))
    out.append(f'<defs><g id="{uid}c">{corner(p)}</g></defs>')
    for t in ('translate(58 56)', 'translate(394 56) scale(-1 1)', 'translate(58 522) scale(1 -1)', 'translate(394 522) scale(-1 -1)'):
        out.append(f'<use href="#{uid}c" transform="{t}"/>')
    out.append(cap(84, p, tail=True) + cap(222, p))
    return ''.join(out)


def under_glow(p, uid):
    return (f'<defs><radialGradient id="{uid}g" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="{p["glow"]}" stop-opacity=".95"/>'
            f'<stop offset=".55" stop-color="{p["glow"]}" stop-opacity=".25"/><stop offset="1" stop-color="{p["glow"]}" stop-opacity="0"/></radialGradient></defs>'
            f'<ellipse cx="206" cy="530" rx="262" ry="72" fill="url(#{uid}g)"/>')


def pal(**over):
    base = dict(COR)
    base.update(outline=COR['ink'], gold_line=COR['ink'], node_bg=COR['cover'], sw=4.4)
    base.update(over)
    return base


ESCURO = pal()
MONO = pal(**{k: 'currentColor' for k in ('outline', 'gold', 'seal_gold', 'edge', 'node_ring', 'node_core', 'seal_faint', 'gold_line')},
           spine='none', cover='none', pages='none', rosette_bg='none', node_bg='none', gold_lo='none', spine_hi='none', spine_lo='none',
           page_line='currentColor', cover_lo='none', glow_on=False, shading=False, sw=4, plate='none', faint_op=.4)


def logo_livro(glow=True):
    uid = 'lg' if glow else 'ln'
    if glow:
        return svg(512, 600, f'<g transform="translate(52 20)">{under_glow(ESCURO, uid)}{book(ESCURO, uid)}</g>', NOME)
    return svg(408, 524, f'<g transform="translate(0 -6)">{book(ESCURO, uid)}</g>', NOME)


def selo_svg(p, uid, extra=''):
    return svg(280, 280, f'<g transform="translate(140 140)">{seal(p, uid=uid)}</g>', NOME, extra)


SELO_CLARO = pal(seal_faint='#c9b6d6', seal_gold='#8a6428', edge='#6a2c8c', node_ring='#6a2c8c', node_core='#ffffff', node_bg='#ede8f1', glow='#b06cf0')


def fav32():
    """Grade 32 alinhada ao pixel: silhueta do livro, cantos dourados, selo = 1 anel + 4 nós."""
    gold = COR['gold']
    body = [
        f'<path d="M4 7Q4 3 8 3H12V30H8Q4 30 4 26Z" fill="{COR["spine_hi"]}"/>',
        f'<path d="M10 2h17v4H10Z" fill="{COR["pages"]}"/>',
        f'<path d="M9 5h20v26H9Z" fill="{COR["spine_hi"]}"/>',
        f'<path d="M10 6h18v24H10Z" fill="{COR["cover"]}"/>',
        f'<path d="M10 6h6l-6 6ZM28 6h-6l6 6ZM10 30h6l-6-6ZM28 30h-6l6-6Z" fill="{gold}"/>',
        f'<path d="M19 11.5 25.5 18 19 24.5 12.5 18Z" fill="none" stroke="{COR["edge"]}" stroke-width="1"/>',
        f'<circle cx="19" cy="18" r="3.5" fill="none" stroke="{gold}" stroke-width="1.6"/>',
    ]
    for x, y in ((19, 11.5), (25.5, 18), (19, 24.5), (12.5, 18)):
        body.append(f'<circle cx="{f(x)}" cy="{f(y)}" r="1.8" fill="{COR["node_core"]}"/>')
    return svg(32, 32, ''.join(body), NOME)


def fav16():
    """Grade 16 alinhada ao pixel: anel vira quadrado de 4 px, nós são blocos claros de 2 px."""
    gold = COR['gold']
    body = [
        f'<path d="M1 3h1V2h4v14H2v-1H1Z" fill="{COR["spine_hi"]}"/>',
        f'<path d="M5 1h10v1H5Z" fill="{COR["pages"]}"/>',
        f'<path d="M4 2h12v14H4Z" fill="{COR["cover"]}"/>',
        f'<path d="M4 2h3v1H5v2H4ZM16 2h-3v1h2v2h1ZM4 16h3v-1H5v-2H4ZM16 16h-3v-1h2v-2h1Z" fill="{gold}"/>',
        f'<path d="M8 7h4v4H8Zm1 1v2h2V8Z" fill="{gold}" fill-rule="evenodd"/>',
        f'<path d="M9 3h2v2H9ZM9 13h2v2H9ZM5 8h2v2H5ZM13 8h2v2h-2Z" fill="{COR["node_core"]}"/>',
    ]
    return svg(16, 16, ''.join(body), NOME, ' shape-rendering="crispEdges"')


def icon_tile(scale, full, rx=0):
    bg = f'<rect width="512" height="512" rx="{rx}" fill="{COR["abyss"]}"/>' if full else ''
    w, h = 512 * scale * 408 / 524, 512 * scale
    tx, ty = (512 - w) / 2, (512 - h) / 2
    k = h / 524
    uid = f'i{int(scale * 100)}{rx}'
    glow = (f'<defs><radialGradient id="{uid}r" cx=".5" cy=".55" r=".5"><stop offset="0" stop-color="{COR["glow"]}" stop-opacity=".35"/>'
            f'<stop offset="1" stop-color="{COR["glow"]}" stop-opacity="0"/></radialGradient></defs><rect width="512" height="512" fill="url(#{uid}r)"/>')
    return svg(512, 512, bg + glow + f'<g transform="translate({f(tx)} {f(ty)}) scale({f(k)}) translate(0 -6)">{book(ESCURO, uid)}</g>', NOME)


def lockups(wm):
    files = {}
    size = 120
    cap_h = wm.cap * size / wm.upm
    bh = 240
    bw = bh * 408 / 524
    k = bh / 524
    text = NOME
    tw = wm.width(text, size)
    gap = 44
    w = bw + gap + tw + 8
    h = bh
    base = h / 2 + cap_h / 2
    variants = (('', ESCURO, COR['bone'], ''), ('-claro', ESCURO, COR['abyss'], ''), ('-mono', MONO, 'currentColor', ' color="#0a0810"'))
    for suf, p, tc, extra in variants:
        d, _ = wm.run(text, size, bw + gap, base)
        body = f'<g transform="scale({f(k)}) translate(0 -6)">{book(p, "h" + suf)}</g><path d="{round_path(d)}" fill="{tc}"/>'
        files[f'logo-horizontal{suf}.svg'] = svg(w, h, body, NOME, extra)
    simple = fav32().split('</title>', 1)[1].rsplit('</svg>', 1)[0]
    ks = h / 32
    for suf, tc in (('', COR['bone']), ('-claro', COR['abyss'])):
        d, _ = wm.run(text, size, h + gap * .6, base)
        cw = h + gap * .6 + tw + 8
        files[f'logo-horizontal-compacto{suf}.svg'] = svg(cw, h, f'<g transform="scale({f(ks)})">{simple}</g><path d="{round_path(d)}" fill="{tc}"/>', NOME)
    l1, l2 = 'Systems', 'Grimoire'
    w1, w2 = wm.width(l1, size), wm.width(l2, size)
    sw_ = max(w1, w2) + 16
    bh2 = 300
    k2 = bh2 / 524
    bw2 = 408 * k2
    b1 = bh2 + 40 + cap_h
    b2 = b1 + cap_h + 34
    sh = b2 + size * 0.28
    for suf, p, tc, extra in variants:
        d1, _ = wm.run(l1, size, (sw_ - w1) / 2, b1)
        d2, _ = wm.run(l2, size, (sw_ - w2) / 2, b2)
        body = (f'<g transform="translate({f((sw_ - bw2) / 2)} 0) scale({f(k2)}) translate(0 -6)">{book(p, "e" + suf)}</g>'
                f'<path d="{round_path(d1 + d2)}" fill="{tc}"/>')
        files[f'logo-empilhado{suf}.svg'] = svg(sw_, sh, body, NOME, extra)
    return files


def build(ttf):
    files = {
        'logo-livro.svg': logo_livro(True),
        'logo-livro-sem-brilho.svg': logo_livro(False),
        'logo-livro-mono.svg': svg(408, 524, f'<g transform="translate(0 -6)">{book(MONO, "m")}</g>', NOME, ' color="#0a0810"'),
        'selo.svg': selo_svg(ESCURO, 'se'),
        'selo-claro.svg': selo_svg(SELO_CLARO, 'sc'),
        'selo-mono.svg': selo_svg(MONO, 'sm', ' color="#0a0810"'),
        'favicon.svg': fav32(),
        'favicon-16.svg': fav16(),
        'apple-touch-icon.svg': icon_tile(.86, True),
        'icon.svg': icon_tile(.84, True, 96),
        'icon-maskable.svg': icon_tile(.6, True),
    }
    files.update(lockups(Wordmark(ttf)))
    return files


OLD = ['sigilo.svg', 'sigilo-claro.svg', 'sigilo-mono.svg', 'sigilo-512.png', 'sigilo-mono-branco.png', 'sigilo-mono-preto.png', 'favicon-mono.svg']


def main():
    if len(sys.argv) != 2:
        sys.exit('uso: logo.py <GrenzeGotisch-700.ttf>')
    files = build(sys.argv[1])
    for name, content in files.items():
        (OUT / name).write_text(content)
    for name in OLD:
        (OUT / name).unlink(missing_ok=True)
    import logo_pages
    (DESIGN / 'mockups' / 'marca' / 'marca.html').write_text(logo_pages.marca_page(files, COR))
    print(f'{len(files)} SVG em {OUT.relative_to(DESIGN.parent.parent)}')


if __name__ == '__main__':
    main()
