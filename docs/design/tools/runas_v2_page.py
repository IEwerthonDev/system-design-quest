"""Página de comparação das runas v2: referência -> detalhada 96 -> simples 48/24/16.

Uso: python3 -I docs/design/tools/runas_v2_page.py (depois de runas_v2.py)
"""
import html
import json
import os
import re

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
SRC = os.path.join(ROOT, 'marca', 'runas-v2')
OUT = os.path.join(ROOT, 'mockups', 'marca', 'runas-v2.html')
ORDER = ['client', 'edge', 'traffic', 'security', 'compute', 'messaging', 'data', 'observability']
FRAME_PT = {
    'client': 'círculo', 'edge': 'hexágono', 'traffic': 'losango', 'security': 'escudo',
    'compute': 'quadrado de cantos recortados', 'messaging': 'arco', 'data': 'gema', 'observability': 'olho',
}

CSS = '''
:root{color-scheme:dark}
body{background:var(--g-abyss)}
p{text-wrap:pretty}h1,h2{text-wrap:balance}
.wrap{width:min(1180px,100% - 32px);margin:0 auto;padding:36px 0 72px}
.top{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:24px 40px;align-items:end;padding-bottom:24px;border-bottom:1px solid var(--g-line-iron)}
.top p{color:var(--g-ash);max-width:66ch;margin-top:10px}
.top nav{display:flex;gap:20px;white-space:nowrap}
.hero{display:flex;gap:14px;align-items:center}
.hero img{width:72px;height:72px}
.legend{display:grid;grid-template-columns:minmax(0,1.25fr) 112px minmax(0,1fr);gap:20px;margin-top:28px;padding:0 18px;font:500 13px var(--g-font-body);color:var(--g-dust)}
.school{margin-top:40px}
.school>h2{display:flex;align-items:center;gap:12px;padding-bottom:10px}
.school>h2 img{width:48px;height:48px}
.school>h2 small{font:500 14px var(--g-font-body);color:var(--g-dust)}
.row{display:grid;grid-template-columns:minmax(0,1.25fr) 112px minmax(0,1fr);gap:20px;align-items:center;padding:14px 18px;border-top:1px solid var(--g-line-iron)}
.row:last-child{border-bottom:1px solid var(--g-line-iron)}
.ref b{display:block;font:700 16px/1.25 var(--g-font-body);color:var(--g-bone)}
.ref code{font:500 12px var(--g-font-mono);color:var(--g-dust)}
.ref p{color:var(--g-ash);margin-top:6px;max-width:52ch}
.ref ul{list-style:none;margin:8px 0 0;padding:0;display:flex;flex-wrap:wrap;gap:4px 14px;font-size:14px}
.ref a{color:var(--g-arcane)}
.ref a:hover{color:var(--g-arcane-hi)}
.det img{width:96px;height:96px;display:block}
.sizes{display:flex;align-items:end;gap:22px;color:#c9a45c;--rune-node:#9b6bff}
.sizes figure{display:grid;justify-items:center;gap:6px;margin:0}
.sizes figcaption{font:500 11px var(--g-font-mono);color:var(--g-dust)}
.sizes svg{display:block}
.s48{width:48px;height:48px}.s24{width:24px;height:24px}.s16{width:16px;height:16px}
.node{display:flex;align-items:center;gap:8px;padding:6px 10px 6px 8px;border:1px solid var(--g-line-gold);background:var(--g-stone);border-radius:var(--g-r-ctl);font:500 13px var(--g-font-body);color:var(--g-bone)}
.node svg{flex:none}
.notes{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:28px;margin-top:48px;color:var(--g-ash)}
.notes h3{margin-bottom:6px}
@media(max-width:820px){
 .top{grid-template-columns:1fr}
 .legend{display:none}
 .row{grid-template-columns:96px minmax(0,1fr);gap:12px 16px;padding:16px 4px}
 .ref{grid-column:1/-1}
 .sizes{gap:14px;flex-wrap:wrap}
 .notes{grid-template-columns:1fr}
 .hero img{width:56px;height:56px}
 .top .g-h1{font-size:34px}
}
'''


def symbol(sprite, rid, size=24):
    if size <= 16 and f'id="rv2-{rid}-16"' in sprite:
        rid = f'{rid}-16'
    m = re.search(r'<symbol id="rv2-%s" viewBox="0 0 24 24" ([^>]*)>(.*?)</symbol>' % re.escape(rid), sprite)
    return m.group(1), re.sub(r'<title>.*?</title>', '', m.group(2))


def main():
    data = json.load(open(os.path.join(SRC, 'runas.json')))
    sprite = open(os.path.join(SRC, '_sprite.svg')).read()
    by = {}
    for r in data['runas']:
        by.setdefault((r['tipo'], r['escola']), []).append(r)
    out = ['<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/>',
           '<title>Systems Grimoire · Runas v2</title>',
           '<link href="https://fonts.googleapis.com/css2?family=Alegreya+Sans:wght@400;500;700&family=Grenze+Gotisch:wght@600;700&family=JetBrains+Mono:wght@400;600&display=swap" rel="stylesheet"/>',
           f'<link rel="stylesheet" href="../grimoire.css"/><style>{CSS}</style></head><body><main class="wrap">']
    out.append('<header class="top"><div><div class="hero"><img src="../../marca/runas-v2/detalhada/load_balancer.svg" alt=""/>'
               '<h1 class="g-h1">Runas do Grimório, v2</h1></div>'
               '<p>Cada componente parte do ícone que todo mundo já reconhece (o balde do armazenamento, o cilindro do banco, o ponto que vira três setas do balanceador) '
               'e é redesenhado como runa. A versão de 96 px vai nas cartas e no Grimório, com a moldura da escola. A simples vai no nó do canvas e nas listas.</p>'
               '<p>Os links levam ao ícone de referência que foi consultado. Nenhum desenho de terceiro foi copiado: só a ideia visual.</p></div>'
               '<nav><a class="g-link" href="marca.html">Marca</a><a class="g-link" href="runas.html">Runas v1</a></nav></header>')
    out.append('<div class="legend" aria-hidden="true"><span>Referência e metáfora</span><span>Detalhada 96</span><span>Simples 48, 24, 16 e no nó do canvas</span></div>')
    for cat in ORDER:
        school = by[('escola', cat)][0]
        out.append(f'<section class="school" aria-labelledby="h-{cat}"><h2 class="g-h2" id="h-{cat}">'
                   f'<img src="../../marca/runas-v2/detalhada/escola-{cat}.svg" alt=""/>{html.escape(school["nome"]["pt"])}'
                   f' <small>moldura: {FRAME_PT[cat]}</small></h2>')
        for r in by.get(('componente', cat), []):
            sym = {s: symbol(sprite, r['id'], s) for s in (48, 24, 16)}
            pt, en = r['nome']['pt'], r['nome']['en']
            links = ''.join(f'<li><a href="{html.escape(x["url"])}" rel="noopener" target="_blank">{html.escape(x["nome"])}</a></li>' for x in r['referencias'])
            sizes = ''.join(f'<figure><svg class="s{s}" viewBox="0 0 24 24" {sym[s][0]} aria-hidden="true">{sym[s][1]}</svg><figcaption>{s}</figcaption></figure>' for s in (48, 24, 16))
            node = f'<span class="node"><svg class="s16" viewBox="0 0 24 24" {sym[16][0]} aria-hidden="true">{sym[16][1]}</svg>{html.escape(pt)}</span>'
            out.append(f'<article class="row"><div class="ref"><b>{html.escape(pt)}</b><code>{r["id"]} · {html.escape(en)}</code>'
                       f'<p>{html.escape(r["metafora"])}</p><ul>{links}</ul></div>'
                       f'<div class="det"><img src="../../marca/runas-v2/{r["arquivos"]["detalhada"]}" alt="Runa detalhada: {html.escape(pt)}" width="96" height="96" loading="lazy"/></div>'
                       f'<div class="sizes">{sizes}{node}</div></article>')
        out.append('</section>')
    out.append('<section class="notes"><div><h3 class="g-h3">Simples</h3><p>Grade 24, traço 1,75, ponta e junta redondas, sem moldura. '
               'Cor por <code>currentColor</code>; o nó aceso usa <code>--rune-node</code> (ametista no jogo, cai pra cor do traço se não houver). '
               'Proxy reverso, microsserviço, CDN e banco NoSQL têm um desenho próprio com menos traços (<code>rv2-&lt;id&gt;-16</code>) pra 16 px ou menos.</p></div>'
               '<div><h3 class="g-h3">Detalhada</h3><p>Moldura da escola em ouro velho com contorno escuro, filigrana de lança, volutas e contas nos cantos, fio de contas por dentro como o anel do logo, '
               'gema ametista no topo e no máximo dois nós acesos no glifo. Mesmo ouro e mesmo brilho do logo do livro.</p></div>'
               '<div><h3 class="g-h3">Moldura = escola</h3><p>Círculo cliente, hexágono borda, losango tráfego, escudo segurança, quadrado recortado computação, '
               'arco mensageria, gema dados, olho observabilidade. A forma diz a escola sem depender da cor.</p></div></section>')
    out.append('</main></body></html>\n')
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    open(OUT, 'w').write(''.join(out))
    print(OUT)


if __name__ == '__main__':
    main()
