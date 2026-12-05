"""Favicons do Systems Grimoire: o livro do logo reduzido a 32 px (vetor na grade) e a 16 px (pixel a pixel).

Variantes: fav32('a'|'b'|'c') e fav16('a'|'b'). A escolhida é ESCOLHA_32 / ESCOLHA_16.
"""
from marca import f, svg

ESCOLHA_32 = 'b'
ESCOLHA_16 = 'a'

NODES = ((-6.4, -4), (6.4, -4), (-6.4, 3.4), (6.4, 3.4), (0, 7.6))
LINKS = ((0, 2), (1, 3), (2, 4), (3, 4))


def _corner32(c, x, y, sx, sy):
    def pt(u, v):
        return f'{f(x + u * sx)} {f(y + v * sy)}'
    leaf = f'M{pt(4, 0)}L{pt(8.4, 0)}L{pt(4, 1.4)}ZM{pt(0, 4)}L{pt(0, 8.4)}L{pt(1.4, 4)}Z'
    plate = f'M{pt(0, 0)}L{pt(4.6, 0)}L{pt(5, 5)}L{pt(0, 4.6)}Z'
    rx, ry = x + 2.4 * sx, y + 2.4 * sy
    return (f'<path d="{leaf}" fill="{c["gold"]}"/><path d="{plate}" fill="{c["gold"]}"/>'
            f'<circle cx="{f(rx)}" cy="{f(ry)}" r="1.45" fill="{c["rosette_bg"]}"/>'
            f'<circle cx="{f(rx)}" cy="{f(ry)}" r=".6" fill="{c["gold"]}"/>')


def _book32(c, straps=False):
    o = [
        f'<path d="M29 6h1.5v25H29Z" fill="{c["spine"]}"/>',
        f'<path d="M3 7.6Q3 2.6 8 2.6H28.4V4.2H9V31.4H3Z" fill="{c["spine_hi"]}"/>',
        f'<path d="M7.6 31.4V9" stroke="{c["spine"]}" stroke-width="1"/>',
        f'<path d="M5.8 7.4 8.6 4.2H28V7.4Z" fill="{c["pages"]}"/>',
        f'<path d="M9.4 5.8H28" stroke="{c["page_line"]}" stroke-width=".5"/>',
        f'<path d="M8.2 7.2H29.4V31.4H8.2Z" fill="{c["cover"]}"/>',
    ]
    if straps:
        o.append(f'<path d="M3 11h6.4v2.2H3ZM3 24.2h6.4v2.2H3Z" fill="{c["gold"]}"/>')
    for x, y, sx, sy in ((8.2, 7.2, 1, 1), (29.4, 7.2, -1, 1), (8.2, 31.4, 1, -1), (29.4, 31.4, -1, -1)):
        o.append(_corner32(c, x, y, sx, sy))
    return ''.join(o)


def _seal32(c, cx, cy, links=False, k=1.0, uid='f'):
    o = [f'<defs><radialGradient id="{uid}h"><stop offset="0" stop-color="{c["glow"]}" stop-opacity=".3"/>'
         f'<stop offset="1" stop-color="{c["glow"]}" stop-opacity="0"/></radialGradient>'
         f'<radialGradient id="{uid}n"><stop offset=".3" stop-color="{c["glow"]}" stop-opacity=".95"/>'
         f'<stop offset="1" stop-color="{c["glow"]}" stop-opacity="0"/></radialGradient></defs>',
         f'<circle cx="{f(cx)}" cy="{f(cy)}" r="{f(9.5 * k)}" fill="url(#{uid}h)"/>']
    pts = [(cx + x * k, cy + y * k) for x, y in NODES]
    if links:
        d = ''.join(f'M{f(pts[a][0])} {f(pts[a][1])}L{f(pts[b][0])} {f(pts[b][1])}' for a, b in LINKS)
        top = (cx, cy - 8.6 * k)
        d += f'M{f(pts[0][0])} {f(pts[0][1])}L{f(top[0])} {f(top[1])}L{f(pts[1][0])} {f(pts[1][1])}'
        o.append(f'<path d="{d}" fill="none" stroke="{c["edge"]}" stroke-width=".8" stroke-linecap="round"/>')
    r = 4.3 * k
    dm = 2.4 * k
    o.append(f'<circle cx="{f(cx)}" cy="{f(cy)}" r="{f(r)}" fill="{c["cover"]}" stroke="{c["seal_gold"]}" stroke-width="{f(1.3 * k)}"/>')
    o.append(f'<path d="M{f(cx)} {f(cy - dm)}L{f(cx + dm * .72)} {f(cy)}L{f(cx)} {f(cy + dm)}L{f(cx - dm * .72)} {f(cy)}Z" fill="{c["seal_gold"]}"/>')
    for x, y in pts:
        o.append(f'<circle cx="{f(x)}" cy="{f(y)}" r="{f(2.5 * k)}" fill="url(#{uid}n)"/>'
                 f'<circle cx="{f(x)}" cy="{f(y)}" r="{f(1.55 * k)}" fill="{c["node_core"]}" stroke="{c["node_ring"]}" stroke-width="{f(.7 * k)}"/>')
    return ''.join(o)


def fav32(c, v=ESCOLHA_32, title='Systems Grimoire', uid=''):
    """Grade 32: livro do logo (lombada, folhas, cantos com rosácea) e o selo com anel, losango e cinco nós acesos."""
    if v == 'a':
        body = _book32(c) + _seal32(c, 18.8, 19.2, uid=uid + 'fa')
    elif v == 'b':
        body = _book32(c, straps=True) + _seal32(c, 18.8, 19.2, links=True, uid=uid + 'fb')
    else:
        glow = (f'<defs><radialGradient id="{uid}fcg" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="{c["glow"]}" stop-opacity=".9"/>'
                f'<stop offset="1" stop-color="{c["glow"]}" stop-opacity="0"/></radialGradient></defs>'
                f'<ellipse cx="17" cy="29.6" rx="15" ry="2.6" fill="url(#{uid}fcg)"/>')
        book = f'<g transform="translate(2.6 .3) scale(.88)">{_book32(c, straps=True)}{_seal32(c, 18.8, 19.2, k=1.08, uid=uid + "fc")}</g>'
        body = glow + book
    return svg(32, 32, body, title)


PAL16 = {'s': 'spine_hi', 'S': 'spine', 'w': 'pages', 'c': 'cover', 'g': 'gold', 'd': 'rosette_bg',
         'n': 'node_core', 'p': 'glow', 'e': 'edge', 'r': 'node_ring'}


class Grid:
    def __init__(self, n=16):
        self.n = n
        self.g = [['.'] * n for _ in range(n)]

    def put(self, x, y, ch):
        if 0 <= x < self.n and 0 <= y < self.n:
            self.g[y][x] = ch

    def rect(self, x0, y0, x1, y1, ch):
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                self.put(x, y, ch)

    def text(self):
        return '\n'.join(''.join(r) for r in self.g)

    def svg_body(self, c):
        runs = {}
        for y, row in enumerate(self.g):
            x = 0
            while x < self.n:
                ch = row[x]
                w = 1
                while x + w < self.n and row[x + w] == ch:
                    w += 1
                if ch != '.':
                    runs.setdefault(ch, []).append(f'M{x} {y}h{w}v1h-{w}Z')
                x += w
        return ''.join(f'<path d="{"".join(d)}" fill="{c[PAL16[ch]]}"/>' for ch, d in runs.items())


def grid16(v=ESCOLHA_16):
    g = Grid()
    g.rect(2, 0, 13, 0, 's')
    g.rect(1, 1, 2, 1, 's')
    g.rect(0, 2, 1, 15, 's')
    g.rect(2, 2, 2, 15, 'S')
    g.rect(3, 1, 13, 1, 'w')
    g.put(14, 1, 'S')
    g.rect(3, 2, 15, 15, 'c')
    for x, y, dx, dy in ((3, 2, 1, 1), (15, 2, -1, 1), (3, 15, 1, -1), (15, 15, -1, -1)):
        for i in range(3):
            for j in range(3):
                g.put(x + i * dx, y + j * dy, 'g')
        g.put(x + dx, y + dy, 'd')
        g.put(x + 3 * dx, y, 'g')
        g.put(x, y + 3 * dy, 'g')
    if v == 'b':
        g.rect(0, 4, 2, 4, 'g')
        g.rect(0, 12, 2, 12, 'g')
    for x, y in ((8, 6), (9, 6), (10, 6), (8, 10), (9, 10), (10, 10), (7, 7), (7, 8), (7, 9), (11, 7), (11, 8), (11, 9)):
        g.put(x, y, 'g')
    g.put(9, 8, 'g')
    nodes = ((5, 6), (13, 6), (5, 10), (13, 10), (9, 12))
    for x, y in nodes:
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            if g.g[y + dy][x + dx] == 'c':
                g.put(x + dx, y + dy, 'p')
    for x, y in nodes:
        g.put(x, y, 'n')
    return g


def fav16(c, v=ESCOLHA_16, title='Systems Grimoire'):
    """Grade 16 desenhada no pixel, sem meio-tom: mesmo livro, anel de 5 px com o losango no centro e cinco nós."""
    return svg(16, 16, grid16(v).svg_body(c), title, ' shape-rendering="crispEdges"')
