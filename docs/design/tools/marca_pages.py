"""Páginas de apresentação da marca (marca.html) e folha de contato das runas (runas.html)."""
import html
import re

HEAD = '''<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>{title}</title>
<link rel="icon" href="../../marca/favicon.svg" type="image/svg+xml"/>
<link href="https://fonts.googleapis.com/css2?family=Alegreya+Sans:wght@400;500;700&family=Grenze+Gotisch:wght@600;700&family=JetBrains+Mono:wght@400;600&display=swap" rel="stylesheet"/>
<link rel="stylesheet" href="../grimoire.css"/>
<style>{css}</style></head><body>'''

RAR_PT = {'normal': 'Normal', 'magic': 'Mágica', 'rare': 'Rara', 'unique': 'Única'}
ORDER = ['client', 'edge', 'traffic', 'security', 'compute', 'messaging', 'data', 'observability']


def inline(src, cls='', label=None):
    s = re.sub(r'<title>.*?</title>', '', src.strip())
    s = re.sub(r' width="[\d.]+" height="[\d.]+"', '', s, count=1)
    a11y = f' role="img" aria-label="{html.escape(label)}"' if label else ' aria-hidden="true"'
    return s.replace('<svg ', f'<svg class="{cls}"{a11y} ', 1)


RUNAS_CSS = '''
.wrap{width:min(1240px,100% - 32px);margin:0 auto;padding:32px 0 64px}
.top{display:flex;flex-wrap:wrap;align-items:end;justify-content:space-between;gap:16px;margin-bottom:28px}
.top p{max-width:62ch;color:var(--g-ash)}
.top a{white-space:nowrap}
.school{margin-top:36px}
.school h2{display:flex;align-items:center;gap:10px;padding-bottom:10px;border-bottom:1px solid var(--g-line-iron)}
.school h2 svg{width:24px;height:24px}
.school h2 small{font:500 14px var(--g-font-body);color:var(--g-dust)}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:8px;margin-top:14px}
.cell{background:var(--g-crypt);border:1px solid var(--g-line-iron);padding:14px 16px;display:grid;grid-template-columns:1fr auto;gap:10px 12px;align-items:end}
.sizes{grid-column:1/-1;display:flex;align-items:end;gap:18px}
.sizes svg{display:block}
.s24{width:24px;height:24px}.s48{width:48px;height:48px}.s96{width:96px;height:96px}
.cell b{font:700 15px/1.2 var(--g-font-body);color:var(--g-bone)}
.cell code{display:block;font:500 12px var(--g-font-mono);color:var(--g-dust);margin-top:2px}
.old{display:flex;align-items:center;gap:6px;font:500 12px var(--g-font-body);color:var(--g-dust)}
.old svg{width:24px;height:24px;opacity:.7}
.rules{margin-top:40px;display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:24px;color:var(--g-ash)}
.rules h3{margin-bottom:6px}
.anatomy{display:flex;gap:20px;align-items:center;margin-top:10px}
.anatomy svg{width:96px;height:96px;color:var(--g-arcane);background:var(--g-crypt) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='4' height='4'%3E%3Cpath d='M0 .5h4M.5 0v4' stroke='%233a3046'/%3E%3C/svg%3E")}
@media(max-width:600px){.g-h1{font-size:32px}.grid{grid-template-columns:1fr}}
'''


def runas_page(sprite, marks, escola, old, attrs):
    out = [HEAD.format(title='Systems Grimoire · Runas', css=RUNAS_CSS), sprite, '<main class="wrap">']
    out.append('<header class="top"><div><h1 class="g-h1">Runas do Grimório</h1>'
               '<p>26 componentes, desenhados na mesma língua do sigilo: moldura da escola a meia força, '
               'marca interna em traço de 1,5 e pelo menos um nó cheio em cada runa. '
               'Cada uma aparece em 24, 48 e 96 px na cor da raridade, com a runa atual ao lado pra comparar.</p></div>'
               '<a class="g-link" href="marca.html">Ver a marca</a></header>')
    for cat in ORDER:
        nome, rar = escola[cat]
        types = [t for t, (c, _, _) in marks.items() if c == cat]
        out.append(f'<section class="school"><h2 class="g-h2 r-{rar}"><svg><use href="#escola-{cat}"/></svg>{nome} <small>Raridade {RAR_PT[rar]}</small></h2><div class="grid">')
        for t in types:
            label = marks[t][1]
            sizes = ''.join(f'<svg class="s{s}"><use href="#runa-{t}"/></svg>' for s in (24, 48, 96))
            prev = f'<span class="old"><svg {attrs} stroke-width="1.6">{old[t]}</svg>atual</span>' if t in old else ''
            out.append(f'<div class="cell r-{rar}"><div class="sizes" role="img" aria-label="{html.escape(label)} em 24, 48 e 96 px">{sizes}</div>'
                       f'<div><b>{html.escape(label)}</b><code>{t}</code></div>{prev}</div>')
        out.append('</div></section>')
    out.append('<section class="rules"><div><h3 class="g-h3">Grade e traço</h3><p>Grade de 24 com 2 px de respiro. Traço 1,5, ponta e junta redondas. '
               'Nó = círculo cheio de raio 1,1 a 1,5. Nada abaixo de 1 px de vão, pra não empastar em 24.</p>'
               '<div class="anatomy"><svg><use href="#runa-load_balancer"/></svg><svg><use href="#escola-traffic"/></svg></div></div>'
               '<div><h3 class="g-h3">Moldura = escola</h3><p>A forma de fora diz a categoria sem depender da cor (círculo cliente, hexágono borda, losango tráfego, '
               'escudo segurança, octógono computação, arco mensageria, gema dados, olho observabilidade). Fica com 50% de opacidade pra marca interna mandar.</p></div>'
               '<div><h3 class="g-h3">Cor</h3><p>O arquivo usa <code>currentColor</code>. No jogo a cor vem da raridade da escola; '
               'no estado selecionado vira ametista. Nunca duas cores dentro da mesma runa.</p></div></section>')
    out.append('</main></body></html>\n')
    return ''.join(out)
