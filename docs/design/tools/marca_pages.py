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
    out = [HEAD.format(title='SDQ · Runas do Grimório', css=RUNAS_CSS), sprite, '<main class="wrap">']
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


MARCA_CSS = '''
.wrap{width:min(1240px,100% - 32px);margin:0 auto;padding:28px 0 72px}
.mast{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:16px;padding-bottom:22px;border-bottom:1px solid var(--g-line-iron)}
.mast svg{height:44px;width:auto}
.mast nav{display:flex;gap:20px}
section{margin-top:56px}
.lede{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);gap:40px;align-items:center;margin-top:48px}
.lede .big{width:100%;max-width:420px;height:auto;justify-self:center}
.lede p{color:var(--g-ash);max-width:56ch;margin-top:14px}
.lede p+p{margin-top:10px}
h2.g-h2{margin-bottom:6px}
.note{color:var(--g-dust);max-width:68ch}
.pair{display:grid;grid-template-columns:1fr 1fr;margin-top:18px;border:1px solid var(--g-line-iron)}
.pair>div{padding:48px 32px;display:grid;place-items:center;gap:14px;min-height:220px}
.pair>div svg{width:100%;max-width:440px;height:auto}
.pair .light{background:var(--g-parchment);color:var(--g-ink)}
.pair .stack svg{max-width:220px}
.cap{font:500 13px var(--g-font-mono);color:var(--g-dust)}
.light .cap{color:#4a4256}
.browser{margin-top:18px;border:1px solid var(--g-line-iron);border-radius:var(--g-r-panel);overflow:hidden;max-width:760px}
.tabs{display:flex;align-items:end;gap:2px;padding:8px 8px 0;background:#1c1824}
.tab{display:flex;align-items:center;gap:8px;padding:8px 14px;min-width:0;max-width:240px;border-radius:8px 8px 0 0;font:400 13px var(--g-font-body);color:#b7aec2;white-space:nowrap;overflow:hidden}
.tab img{width:16px;height:16px;flex:none}
.tab.on{background:#2c2636;color:var(--g-bone)}
.url{background:#2c2636;padding:8px 14px;font:400 13px var(--g-font-mono);color:var(--g-ash)}
.browser.light .tabs{background:#dedbe3}.browser.light .tab{color:#4a4256}.browser.light .tab.on,.browser.light .url{background:#fff;color:#1c1824}
.apps{display:flex;flex-wrap:wrap;gap:32px;align-items:end;margin-top:18px;padding:28px;background:#2c2636;border:1px solid var(--g-line-iron)}
.apps .cap{color:var(--g-ash)}
.apps figure{display:grid;gap:8px;justify-items:start}
.apps img{display:block}
.r-ios{border-radius:22.5%}
.safe{position:relative}
.safe::after{content:"";position:absolute;inset:10%;border:1px dashed var(--g-arcane-hi);border-radius:50%}
.px{display:flex;gap:24px;align-items:end;margin-top:18px}
.px img{image-rendering:pixelated;display:block}
.colors{display:grid;grid-template-columns:repeat(7,1fr);gap:1px;background:var(--g-line-iron);border:1px solid var(--g-line-iron);margin-top:18px}
.colors div{background:var(--g-crypt);padding:12px}
.colors i{display:block;height:56px;margin-bottom:10px;border:1px solid rgba(255,255,255,.08)}
.colors b{display:block;font:700 14px var(--g-font-body)}
.colors code{font:500 12px var(--g-font-mono);color:var(--g-dust)}
.dos{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:18px;margin-top:18px}
.dos figure{display:grid;gap:10px}
.dos .stage{height:132px;display:grid;place-items:center;background:var(--g-crypt);border:1px solid var(--g-line-iron);overflow:hidden}
.dos .stage svg{width:72%;height:auto}
.dos figcaption{color:var(--g-ash);font-size:15px}
.dos figcaption strong{display:block;color:var(--g-bone)}
.dos .no figcaption strong{color:var(--g-hot)}
.dos .yes figcaption strong{color:var(--g-ok)}
.busy{background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='34' height='34'%3E%3Crect width='34' height='34' fill='%232a5a4a'/%3E%3Cpath d='M0 0h14L0 14ZM34 6v14L20 34H6Z' fill='%235b3a1c'/%3E%3Cpath d='M28 0h6L0 34v-6Z' fill='%23c493ea'/%3E%3C/svg%3E")!important}
.strip{display:flex;flex-wrap:wrap;gap:14px;margin-top:18px;padding:18px;background:var(--g-crypt);border:1px solid var(--g-line-iron)}
.strip svg{width:24px;height:24px}
table{border-collapse:collapse;margin-top:18px;font-size:15px}
td,th{padding:8px 18px 8px 0;text-align:left;border-bottom:1px solid var(--g-line-iron)}
th{font-weight:700;color:var(--g-bone)}td{color:var(--g-ash)}
@media(max-width:1000px){.colors{grid-template-columns:repeat(2,1fr)}.colors div:last-child{grid-column:1/-1}}
@media(max-width:760px){.lede .big{max-width:260px}.lede,.pair{grid-template-columns:1fr}.mast nav{display:none}.g-h1{font-size:32px}.pair>div{padding:32px 18px}}
'''


def marca_page(files, sprite, marks, cor):
    F = lambda n, cls='', label=None: inline(files[n], cls, label)
    o = [HEAD.format(title='SDQ · Marca', css=MARCA_CSS), sprite, '<main class="wrap">']
    o.append(f'<header class="mast">{F("logo-horizontal.svg", "", "System Design Quest")}'
             '<nav><a class="g-link" href="#aba">Favicon</a><a class="g-link" href="#cores">Cores</a><a class="g-link" href="runas.html">Runas</a></nav></header>')
    o.append(f'<div class="lede"><div><h1 class="g-h1">O sigilo do arquiteto</h1>'
             '<p>Três nós ligados em triângulo: o menor diagrama que ainda tem redundância. Em volta, um anel com doze marcas '
             'feito mostrador de relógio de torre; onde caberiam as marcas das 12, 4 e 8 horas entram losangos que apontam pros nós.</p>'
             '<p>No centro, uma centelha dourada. É o pedaço de grimório: o desenho só vira feitiço quando alguém põe carga nele.</p></div>'
             f'{F("sigilo.svg", "big", "Sigilo do System Design Quest")}</div>')

    o.append('<section><h2 class="g-h2">Logo horizontal</h2><p class="note">Uso padrão: cabeçalho, README, card de compartilhamento. '
             'O wordmark é Grenze Gotisch 700 convertido em contorno, então não depende da fonte carregar.</p>'
             f'<div class="pair"><div>{F("logo-horizontal.svg", "", "System Design Quest em fundo escuro")}<span class="cap">logo-horizontal.svg · fundo #0a0810</span></div>'
             f'<div class="light">{F("logo-horizontal-claro.svg", "", "System Design Quest em fundo claro")}<span class="cap">logo-horizontal-claro.svg · fundo #ede8f1</span></div></div></section>')

    o.append('<section><h2 class="g-h2">Empilhado e uma cor</h2><p class="note">Empilhado para espaços quadrados (avatar de perfil, splash, capa de vídeo). '
             'A versão de uma cor serve pra gravação, carimbo, impressão em uma tinta e marca d’água.</p>'
             f'<div class="pair"><div class="stack">{F("logo-empilhado.svg", "", "System Design Quest empilhado")}<span class="cap">logo-empilhado.svg</span></div>'
             f'<div class="light stack">{F("logo-empilhado-mono.svg", "", "System Design Quest em uma cor")}<span class="cap">logo-empilhado-mono.svg · currentColor</span></div></div></section>')

    o.append('<section id="aba"><h2 class="g-h2">Na aba do navegador</h2><p class="note">No tamanho de aba, de 16 a 32 px, o sigilo perde as marcas do anel e a centelha: '
             'sobram anel grosso e triângulo de nós cheios sobre uma placa escura, que aparece tanto em aba clara quanto escura.</p>')
    for cls in ('', ' light'):
        o.append(f'<div class="browser{cls}"><div class="tabs"><div class="tab on"><img src="../../marca/favicon-32.png" alt=""/>Encurtador de URL · System Design Quest</div>'
                 '<div class="tab"><img src="../../marca/favicon-32.png" alt=""/>Ultimato · semente 4417</div><div class="tab">Nova aba</div></div>'
                 '<div class="url">systemdesignquest.vercel.app/?ultimato=4417</div></div>')
    o.append('<div class="px"><figure><img src="../../marca/favicon-16.png" width="64" height="64" alt="Favicon 16 px ampliado 4 vezes"/><figcaption class="cap">16 px ×4</figcaption></figure>'
             '<figure><img src="../../marca/favicon-32.png" width="64" height="64" alt="Favicon 32 px ampliado 2 vezes"/><figcaption class="cap">32 px ×2</figcaption></figure>'
             '<figure><img src="../../marca/favicon-16.png" width="16" height="16" alt="Favicon em 16 px"/><figcaption class="cap">16 px real</figcaption></figure></div></section>')

    o.append('<section><h2 class="g-h2">Ícones de app</h2><p class="note">iOS recorta sozinho, então o ícone de 180 vai com fundo até a borda. '
             'O maskable deixa o sigilo inteiro dentro do círculo seguro de 80% (tracejado).</p><div class="apps">'
             '<figure><img class="r-ios" src="../../marca/apple-touch-icon.png" width="120" height="120" alt="Ícone para iOS"/><figcaption class="cap">apple-touch-icon 180</figcaption></figure>'
             '<figure><img src="../../marca/icon-192.png" width="96" height="96" alt="Ícone 192"/><figcaption class="cap">icon-192</figcaption></figure>'
             '<figure><img src="../../marca/icon-512.png" width="144" height="144" alt="Ícone 512"/><figcaption class="cap">icon-512</figcaption></figure>'
             '<figure><div class="safe"><img src="../../marca/icon-maskable-512.png" width="144" height="144" alt="Ícone maskable com zona segura"/></div><figcaption class="cap">maskable 512</figcaption></figure>'
             '<figure><img src="../../marca/icon-maskable-512.png" width="144" height="144" style="border-radius:50%" alt="Ícone maskable recortado em círculo"/><figcaption class="cap">recorte redondo (Android)</figcaption></figure></div></section>')

    sw = [('Abismo', 'abyss', 'fundo, placa do favicon'), ('Osso', 'bone', 'wordmark no escuro'), ('Ametista', 'arcane', 'arestas e contorno dos nós'),
          ('Ametista funda', 'arcane_fill', 'miolo dos nós'), ('Ouro velho', 'gold', 'anel, losangos, centelha'), ('Ouro tinta', 'gold_ink', 'anel no fundo claro'),
          ('Lilás', 'lilac', 'miolo dos nós no claro')]
    o.append('<section id="cores"><h2 class="g-h2">Cores</h2><p class="note">As mesmas do Grimório. O ouro fica no anel e nunca enche área grande; '
             'a ametista é o diagrama.</p><div class="colors">')
    for nome, k, uso in sw:
        o.append(f'<div><i style="background:{cor[k]}"></i><b>{nome}</b><code>{cor[k]}</code><br/><span class="dust">{uso}</span></div>')
    o.append('</div></section>')

    o.append('<section><h2 class="g-h2">Tamanhos mínimos</h2><table><thead><tr><th>Peça</th><th>Mínimo</th><th>Abaixo disso</th></tr></thead><tbody>'
             '<tr><td>Sigilo completo</td><td>40 px</td><td>usar favicon.svg (versão simples)</td></tr>'
             '<tr><td>Favicon simples</td><td>16 px</td><td>não existe menor</td></tr>'
             '<tr><td>Logo horizontal</td><td>28 px de altura</td><td>usar só o sigilo</td></tr>'
             '<tr><td>Logo empilhado</td><td>96 px de largura</td><td>usar o horizontal</td></tr>'
             '<tr><td>Respiro em volta</td><td>metade da altura do sigilo</td><td>&nbsp;</td></tr></tbody></table></section>')

    sig = F('logo-horizontal.svg')
    o.append('<section><h2 class="g-h2">Certo e errado</h2><div class="dos">'
             f'<figure class="yes"><div class="stage">{sig}</div><figcaption><strong>Certo</strong>Versão escura no abismo, com respiro.</figcaption></figure>'
             f'<figure class="yes"><div class="stage" style="background:var(--g-parchment)">{F("logo-horizontal-claro.svg")}</div><figcaption><strong>Certo</strong>Fundo claro pede a versão clara.</figcaption></figure>'
             f'<figure class="no"><div class="stage">{sig.replace("<svg ", "<svg style=&quot;transform:scaleX(1.5)&quot; ", 1).replace("&quot;", chr(34))}</div><figcaption><strong>Errado</strong>Esticar ou achatar.</figcaption></figure>'
             f'<figure class="no"><div class="stage" style="filter:drop-shadow(0 0 10px #c493ea) drop-shadow(0 0 22px #c493ea)">{sig}</div><figcaption><strong>Errado</strong>Brilho, neon, sombra colorida.</figcaption></figure>'
             f'<figure class="no"><div class="stage">{sig.replace(cor["gold"], "#4fd69c").replace(cor["arcane"], "#ff5a6e").replace(cor["arcane_fill"], "#8f9dff")}</div><figcaption><strong>Errado</strong>Trocar as cores do sigilo.</figcaption></figure>'
             f'<figure class="no"><div class="stage busy">{sig}</div><figcaption><strong>Errado</strong>Fundo carregado. Use a versão de uma cor sobre uma placa.</figcaption></figure>'
             '</div></section>')

    strip = ''.join(f'<svg role="img" aria-label="{html.escape(l)}" class="r-{r}"><use href="#runa-{t}"/></svg>' for t, (c, l, _), r in
                    ((t, m, {'client': 'normal', 'observability': 'normal', 'edge': 'magic', 'traffic': 'magic', 'security': 'magic', 'compute': 'rare', 'messaging': 'rare', 'data': 'unique'}[m[0]]) for t, m in marks.items()))
    o.append(f'<section><h2 class="g-h2">Runas</h2><p class="note">Os ícones dos componentes falam a mesma língua: nós cheios e arestas finas. '
             f'<a href="runas.html">Folha completa em 24, 48 e 96 px</a>.</p><div class="strip">{strip}</div></section>')
    o.append('</main></body></html>\n')
    return ''.join(o)
