"""Página de apresentação da marca (mockups/marca/marca.html)."""
import pathlib
import re

from marca_pages import HEAD, inline

RUNAS = pathlib.Path(__file__).resolve().parents[1] / 'marca' / 'runas' / '_sprite.svg'
M = '../../marca'

CSS = '''
.wrap{width:min(1240px,100% - 32px);margin:0 auto;padding:28px 0 72px}
.mast{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:16px;padding-bottom:22px;border-bottom:1px solid var(--g-line-iron)}
.mast svg{height:40px;width:auto}
.mast nav{display:flex;gap:20px}
section{margin-top:64px}
.lede{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:48px;align-items:center;margin-top:40px}
.lede .big{width:100%;max-width:440px;height:auto;justify-self:center}
.lede p{color:var(--g-ash);max-width:54ch;margin-top:14px}
.lede ul{margin:14px 0 0 1.1em;color:var(--g-ash);max-width:54ch}
.lede li+li{margin-top:6px}
.lede li b{color:var(--g-bone)}
h2.g-h2{margin-bottom:6px}
.note{color:var(--g-dust);max-width:68ch}
.pair{display:grid;grid-template-columns:1fr 1fr;margin-top:18px;border:1px solid var(--g-line-iron)}
.pair>div{padding:44px 28px;display:grid;place-items:center;gap:14px;min-height:220px}
.pair>div svg{width:100%;max-width:520px;height:auto}
.pair .light{background:var(--g-parchment);color:var(--g-ink)}
.pair .stack svg{max-width:240px}
.trio{display:grid;grid-template-columns:repeat(3,1fr);margin-top:18px;border:1px solid var(--g-line-iron)}
.trio>div{padding:28px;display:grid;place-items:center;gap:12px}
.trio svg{width:100%;max-width:220px;height:auto}
.trio .light{background:var(--g-parchment);color:var(--g-ink)}
.cap{font:500 13px var(--g-font-mono);color:var(--g-dust)}
.light .cap{color:#4a4256}
.browser{margin-top:18px;border:1px solid var(--g-line-iron);border-radius:var(--g-r-panel);overflow:hidden;max-width:760px}
.tabs{display:flex;align-items:end;gap:2px;padding:8px 8px 0;background:#1c1824}
.tab{display:flex;align-items:center;gap:8px;padding:8px 14px;min-width:0;max-width:260px;border-radius:8px 8px 0 0;font:400 13px var(--g-font-body);color:#b7aec2;white-space:nowrap;overflow:hidden}
.tab img{width:16px;height:16px;flex:none}
.tab.on{background:#2c2636;color:var(--g-bone)}
.url{background:#2c2636;padding:8px 14px;font:400 13px var(--g-font-mono);color:var(--g-ash)}
.browser.light .tabs{background:#dedbe3}.browser.light .tab{color:#4a4256}.browser.light .tab.on,.browser.light .url{background:#fff;color:#1c1824}
.zoom{margin-top:18px;max-width:760px;border:1px solid var(--g-line-iron);overflow:hidden}
.zoom .tabs{padding:24px 24px 0}
.zoom .tab{padding:16px 24px;gap:18px;font-size:22px;max-width:none}
.zoom .tab img{width:128px;height:128px;image-rendering:pixelated}
.px{display:flex;flex-wrap:wrap;gap:28px;align-items:end;margin-top:18px}
.px figure{display:grid;gap:8px;justify-items:start}
.px img{image-rendering:pixelated;display:block}
.px .on-light{background:#dedbe3;padding:8px}
.px .on-dark{background:#2c2636;padding:8px}
.apps{display:flex;flex-wrap:wrap;gap:32px;align-items:end;margin-top:18px;padding:28px;background:#2c2636;border:1px solid var(--g-line-iron)}
.apps .cap{color:var(--g-ash)}
.apps figure{display:grid;gap:8px;justify-items:start}
.apps img{display:block}
.r-ios{border-radius:22.5%}
.safe{position:relative}
.safe::after{content:"";position:absolute;inset:10%;border:1px dashed var(--g-arcane-hi);border-radius:50%}
.vh{margin-top:36px}
.vars{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:18px;margin-top:14px}
.var{display:grid;gap:10px;align-content:start}
.vbg{display:flex;flex-wrap:wrap;gap:8px}
.vbg img{image-rendering:pixelated;display:block;padding:8px;max-width:calc(50% - 4px);height:auto}
.vbg img.on-light{background:#dedbe3}.vbg img.on-dark{background:#2c2636}
.var figcaption{color:var(--g-ash);font-size:15px;max-width:44ch}
.var figcaption strong{color:var(--g-bone);margin-right:8px}
.var figcaption span{display:block;margin-top:4px}
.pick{display:inline!important;margin:0!important;color:var(--g-arcane);font:600 13px var(--g-font-mono)}
.homes{display:flex;flex-wrap:wrap;gap:28px;margin-top:14px}
.homes figure{display:grid;gap:8px}
.home{display:grid;grid-template-columns:repeat(4,60px);gap:22px 18px;padding:28px 22px;border-radius:28px;background:#34405a}
.home.android{grid-template-columns:repeat(4,48px);gap:22px 26px;border-radius:18px;background:#22333a}
.app{display:grid;justify-items:center;gap:5px}
.app img,.app i{display:block;width:60px;height:60px}
.android .app img,.android .app i{width:48px;height:48px}
.app span{font:500 11px -apple-system,system-ui,sans-serif;color:#fff;text-shadow:0 1px 2px rgba(0,0,0,.6);white-space:nowrap}
.r-and{border-radius:50%}
.colors{display:grid;grid-template-columns:repeat(6,1fr);gap:1px;background:var(--g-line-iron);border:1px solid var(--g-line-iron);margin-top:18px}
.colors div{background:var(--g-crypt);padding:12px}
.colors i{display:block;height:56px;margin-bottom:10px;border:1px solid rgba(255,255,255,.08)}
.colors b{display:block;font:700 14px var(--g-font-body)}
.colors code{font:500 12px var(--g-font-mono);color:var(--g-dust)}
.dos{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:18px;margin-top:18px}
.dos figure{display:grid;gap:10px}
.dos .stage{height:150px;display:grid;place-items:center;background:var(--g-crypt);border:1px solid var(--g-line-iron);overflow:hidden}
.dos .stage svg{width:78%;height:auto;max-height:120px}
.dos figcaption{color:var(--g-ash);font-size:15px}
.dos figcaption strong{display:block;color:var(--g-bone)}
.dos .no figcaption strong{color:var(--g-hot)}
.dos .yes figcaption strong{color:var(--g-ok)}
.busy{background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='34' height='34'%3E%3Crect width='34' height='34' fill='%232a5a4a'/%3E%3Cpath d='M0 0h14L0 14ZM34 6v14L20 34H6Z' fill='%235b3a1c'/%3E%3Cpath d='M28 0h6L0 34v-6Z' fill='%23c493ea'/%3E%3C/svg%3E")!important}
.strip{display:flex;flex-wrap:wrap;gap:14px;margin-top:18px;padding:18px;background:var(--g-crypt);border:1px solid var(--g-line-iron);color:var(--g-arcane)}
.strip svg{width:24px;height:24px}
table{border-collapse:collapse;margin-top:18px;font-size:15px}
td,th{padding:8px 18px 8px 0;text-align:left;border-bottom:1px solid var(--g-line-iron)}
th{font-weight:700;color:var(--g-bone)}td{color:var(--g-ash)}
.ladder{display:flex;flex-wrap:wrap;gap:28px;align-items:end;margin-top:18px;padding:24px;background:var(--g-crypt);border:1px solid var(--g-line-iron)}
.ladder figure{display:grid;gap:8px;justify-items:center}
.ladder img{display:block}
@media(max-width:1000px){.colors{grid-template-columns:repeat(3,1fr)}}
@media(max-width:760px){.lede .big{max-width:280px}.lede,.pair,.trio{grid-template-columns:1fr}.mast nav{display:none}.g-h1{font-size:32px}.pair>div{padding:32px 18px}
.zoom .tab{font-size:16px;padding:12px 14px}.zoom .tab img{width:96px;height:96px}.zoom .tab:not(.on){display:none}.home{grid-template-columns:repeat(4,52px);gap:18px 14px;padding:22px 16px}.app img,.app i{width:52px;height:52px}table{font-size:14px}td,th{padding-right:10px}}
'''


def marca_page(files, cor):
    F = lambda n, cls='', label=None: inline(files[n], cls, label)
    sprite = RUNAS.read_text() if RUNAS.exists() else ''
    o = [HEAD.format(title='Systems Grimoire · Marca', css=CSS), sprite, '<main class="wrap">']
    o.append(f'<header class="mast">{F("logo-horizontal-compacto.svg", "", "Systems Grimoire")}'
             '<nav><a class="g-link" href="#selo">Selo</a><a class="g-link" href="#aba">Favicon</a><a class="g-link" href="#icones">Ícones</a><a class="g-link" href="#regras">Regras</a></nav></header>')

    o.append('<div class="lede"><div><h1 class="g-h1">O grimório do arquiteto</h1>'
             '<p>Um livro fechado, de capa roxo-escura, com cantos de ouro e fecho na lombada. É o caderno onde quem projeta sistemas guarda os desenhos que já aguentaram carga.</p>'
             '<ul><li><b>Selo na capa.</b> Anel de runas apagado, círculo de ouro com runas e um losango no meio.</li>'
             '<li><b>Nós de ametista.</b> Cinco acesos e sete menores, ligados por linhas finas: é um diagrama de arquitetura disfarçado de feitiço.</li>'
             '<li><b>Brilho embaixo.</b> Só na versão de destaque (landing, card social). Some em cabeçalho e ícone.</li></ul></div>'
             f'{F("logo-livro.svg", "big", "Grimório fechado com selo de nós de ametista")}</div>')

    o.append('<section id="selo"><h2 class="g-h2">Selo</h2><p class="note">O miolo da capa sozinho. Serve pra avatar, ícone médio, carregamento e marca d’água. '
             'Abaixo de 48 px os nós menores somem: use o favicon.</p><div class="trio">'
             f'<div>{F("selo.svg", "", "Selo em fundo escuro")}<span class="cap">selo.svg</span></div>'
             f'<div class="light">{F("selo-claro.svg", "", "Selo em fundo claro")}<span class="cap">selo-claro.svg</span></div>'
             f'<div class="light">{F("selo-mono.svg", "", "Selo em uma cor")}<span class="cap">selo-mono.svg · currentColor</span></div></div></section>')

    o.append('<section><h2 class="g-h2">Logo horizontal</h2><p class="note">Livro e nome lado a lado. O nome é Grenze Gotisch 700 convertido em contorno, '
             'então não depende da fonte carregar. O livro continua roxo no fundo claro: ele é um objeto, não muda de cor com o tema.</p>'
             f'<div class="pair"><div>{F("logo-horizontal.svg", "", "Systems Grimoire em fundo escuro")}<span class="cap">logo-horizontal.svg</span></div>'
             f'<div class="light">{F("logo-horizontal-claro.svg", "", "Systems Grimoire em fundo claro")}<span class="cap">logo-horizontal-claro.svg</span></div></div>'
             f'<div class="pair"><div>{F("logo-horizontal-compacto.svg", "", "Versão compacta em fundo escuro")}<span class="cap">logo-horizontal-compacto.svg · até 48 px de altura</span></div>'
             f'<div class="light">{F("logo-horizontal-compacto-claro.svg", "", "Versão compacta em fundo claro")}<span class="cap">logo-horizontal-compacto-claro.svg</span></div></div></section>')

    o.append('<section><h2 class="g-h2">Empilhado e uma cor</h2><p class="note">Empilhado para espaço quadrado (avatar, splash, capa de vídeo). '
             'A versão de uma cor é traço e chapado, pra gravação, carimbo e impressão em uma tinta.</p>'
             f'<div class="pair"><div class="stack">{F("logo-empilhado.svg", "", "Systems Grimoire empilhado")}<span class="cap">logo-empilhado.svg</span></div>'
             f'<div class="light stack">{F("logo-empilhado-mono.svg", "", "Systems Grimoire empilhado em uma cor")}<span class="cap">logo-empilhado-mono.svg</span></div></div></section>')

    o.append('<section id="aba"><h2 class="g-h2">Favicon</h2><p class="note">Em 16 e 32 px o livro detalhado vira borrão, então o favicon é um redesenho do mesmo livro: '
             'lombada roxa à esquerda, folhas brancas no topo, capa escura, quatro cantos de ouro com a rosácea marcada, e no meio o selo com anel de ouro, losango e os cinco nós acesos na mesma posição do logo. '
             'O de 16 px é desenhado no pixel, sem meio-tom.</p>')
    o.append('<div class="zoom browser"><div class="tabs"><div class="tab on"><img src="' + M + '/favicon-16.png" alt="Favicon de 16 px ampliado 8 vezes"/>16 px ×8</div>'
             '<div class="tab"><img src="' + M + '/favicon-32.png" alt="Favicon de 32 px ampliado 4 vezes"/>32 px ×4</div></div></div>')
    for cls in ('', ' light'):
        o.append(f'<div class="browser{cls}"><div class="tabs"><div class="tab on"><img src="{M}/favicon-32.png" alt=""/>Encurtador de links · Systems Grimoire</div>'
                 f'<div class="tab"><img src="{M}/favicon-32.png" alt=""/>Ultimato · semente 4417</div><div class="tab">Nova aba</div></div>'
                 '<div class="url">systemdesignquest.vercel.app/?ultimato=4417</div></div>')
    o.append('<div class="px">')
    for src, w, cap in (('favicon-16.png', 16, '16 px real'), ('favicon-32.png', 32, '32 px real'), ('favicon-16.png', 128, '16 px ×8'), ('favicon-32.png', 128, '32 px ×4')):
        for bg in ('on-light', 'on-dark'):
            o.append(f'<figure><img class="{bg}" src="{M}/{src}" width="{w}" height="{w}" alt="Favicon, {cap}"/><figcaption class="cap">{cap}</figcaption></figure>')
    o.append('</div>')
    o.append('<h3 class="g-h3 vh">Variantes testadas</h3><p class="note">Cinco desenhos, ampliados 8 vezes ponto a ponto sobre aba clara e escura. O escolhido de cada tamanho está marcado.</p><div class="vars">')
    V = 'favicon-variantes/favicon-'
    for size, v, nome, por in (
            (32, 'b', 'B · rede e fecho', 'Escolhido. É o único que repete o logo inteiro: as linhas roxas fecham o losango entre os nós como no selo, e as duas tiras de ouro na lombada são o fecho.'),
            (32, 'a', 'A · cinco nós', 'Limpo, mas sem as linhas os nós parecem soltos e sem as tiras a lombada vira só uma barra roxa.'),
            (32, 'c', 'C · com brilho', 'O brilho embaixo encolhe o livro em 12% e some na aba clara. Fica pro livro de destaque.'),
            (16, 'a', 'A · selo com halo', 'Escolhido. Anel de 5 px com o losango num ponto e cada nó com uma cruz roxa em volta, que lê como aceso.'),
            (16, 'b', 'B · com fecho', 'As tiras de 1 px grudam no canto de cima e viram um bloco dourado na lombada.')):
        tag = '<span class="pick">escolhido</span>' if (size, v) in ((32, 'b'), (16, 'a')) else ''
        z = size * 8
        o.append(f'<figure class="var"><div class="vbg"><img class="on-light" src="{M}/{V}{size}-{v}.png" width="{z}" height="{z}" alt="Variante {nome} em fundo claro"/>'
                 f'<img class="on-dark" src="{M}/{V}{size}-{v}.png" width="{z}" height="{z}" alt="Variante {nome} em fundo escuro"/></div>'
                 f'<figcaption><strong>{size} px · {nome}</strong>{tag}<span>{por}</span></figcaption></figure>')
    o.append('</div></section>')

    o.append('<section id="icones"><h2 class="g-h2">Ícones de app</h2><p class="note">De 180 px pra cima cabe o livro detalhado. iOS recorta sozinho, então o de 180 vai com fundo até a borda. '
             'O maskable deixa o livro inteiro dentro do círculo seguro de 80% (tracejado), pra sobreviver ao recorte redondo do Android.</p><div class="apps">'
             f'<figure><img class="r-ios" src="{M}/apple-touch-icon.png" width="120" height="120" alt="Ícone para iOS"/><figcaption class="cap">apple-touch-icon 180</figcaption></figure>'
             f'<figure><img src="{M}/icon-192.png" width="96" height="96" alt="Ícone 192"/><figcaption class="cap">icon-192</figcaption></figure>'
             f'<figure><img src="{M}/icon-512.png" width="144" height="144" alt="Ícone 512"/><figcaption class="cap">icon-512</figcaption></figure>'
             f'<figure><div class="safe"><img src="{M}/icon-maskable-512.png" width="144" height="144" alt="Ícone maskable com zona segura"/></div><figcaption class="cap">maskable 512</figcaption></figure>'
             f'<figure><img src="{M}/icon-maskable-512.png" width="144" height="144" style="border-radius:50%" alt="Ícone maskable recortado em círculo"/><figcaption class="cap">recorte redondo</figcaption></figure></div>')
    o.append('<h3 class="g-h3 vh">Na tela inicial</h3><p class="note">Tamanho real: 60 px no iPhone, 48 px no Android, com o nome curto <b>Grimoire</b> embaixo.</p><div class="homes">')
    viz = ['#3d7be0', '#e0563d', '#3dbf7a', '#e0b53d', '#8a8a96', '#d64f9a', '#4fb8d6']
    for kind, img, cls in (('ios', 'apple-touch-icon.png', 'r-ios'), ('android', 'icon-maskable-512.png', 'r-and')):
        cells = []
        for i in range(8):
            if i == 5:
                cells.append(f'<div class="app"><img class="{cls}" src="{M}/{img}" alt="Systems Grimoire na tela inicial"/><span>Grimoire</span></div>')
            else:
                cells.append(f'<div class="app"><i class="{cls}" style="background:{viz[i % len(viz)]}"></i><span>App</span></div>')
        nome = 'iPhone · apple-touch-icon' if kind == 'ios' else 'Android · maskable em círculo'
        o.append(f'<figure><div class="home {kind}">{"".join(cells)}</div><figcaption class="cap">{nome}</figcaption></figure>')
    o.append('</div></section>')

    sw = [('Abismo', 'abyss', 'fundo, placa dos ícones'), ('Capa', 'cover', 'capa do livro'), ('Lombada', 'spine_hi', 'lombada, borda no favicon'),
          ('Ouro', 'gold', 'cantos, fecho, anel do selo'), ('Ametista', 'node_ring', 'nós e linhas'), ('Osso', 'bone', 'nome no escuro')]
    o.append('<section id="cores"><h2 class="g-h2">Cores</h2><p class="note">O ouro fica nos metais do livro e no anel; a ametista é o diagrama. '
             'Fora do logo, o resto da interface segue os tokens do Grimório.</p><div class="colors">')
    for nome, k, uso in sw:
        o.append(f'<div><i style="background:{cor[k]}"></i><b>{nome}</b><code>{cor[k]}</code><br/><span class="dust">{uso}</span></div>')
    o.append('</div></section>')

    o.append('<section id="regras"><h2 class="g-h2">Tamanhos mínimos</h2><table><thead><tr><th>Peça</th><th>Mínimo</th><th>Abaixo disso</th></tr></thead><tbody>'
             '<tr><td>Livro detalhado</td><td>96 px de altura</td><td>favicon.svg (livro simples)</td></tr>'
             '<tr><td>Selo</td><td>48 px</td><td>favicon.svg</td></tr>'
             '<tr><td>Livro simples (favicon.svg)</td><td>24 px</td><td>favicon-16.png, desenhado no pixel</td></tr>'
             '<tr><td>Logo horizontal</td><td>64 px de altura</td><td>logo-horizontal-compacto</td></tr>'
             '<tr><td>Logo compacto</td><td>24 px de altura</td><td>só o favicon</td></tr>'
             '<tr><td>Logo empilhado</td><td>160 px de largura</td><td>o horizontal</td></tr>'
             '<tr><td>Respiro em volta</td><td>1/4 da altura do livro</td><td>&nbsp;</td></tr></tbody></table>')
    o.append('<div class="ladder">')
    for h in (128, 96, 64, 48, 32, 24):
        src = 'logo-livro-sem-brilho.png' if h >= 96 else 'favicon.svg'
        o.append(f'<figure><img src="{M}/{src}" height="{h}" alt="Livro com {h} px"/><figcaption class="cap">{h} px</figcaption></figure>')
    o.append('</div></section>')

    lg = F('logo-horizontal-compacto.svg')
    o.append('<section><h2 class="g-h2">Certo e errado</h2><div class="dos">'
             f'<figure class="yes"><div class="stage">{F("logo-horizontal.svg")}</div><figcaption><strong>Certo</strong>Versão escura no abismo, com respiro.</figcaption></figure>'
             f'<figure class="yes"><div class="stage" style="background:var(--g-parchment)">{F("logo-horizontal-claro.svg")}</div><figcaption><strong>Certo</strong>No fundo claro só o nome troca de cor.</figcaption></figure>'
             f'<figure class="yes"><div class="stage">{F("logo-livro.svg")}</div><figcaption><strong>Certo</strong>Brilho de baixo só no livro de destaque.</figcaption></figure>'
             f'<figure class="no"><div class="stage">{lg.replace("<svg ", "<svg style=" + chr(34) + "transform:scaleX(1.5)" + chr(34) + " ", 1)}</div><figcaption><strong>Errado</strong>Esticar ou achatar.</figcaption></figure>'
             f'<figure class="no"><div class="stage">{lg.replace("<svg ", "<svg style=" + chr(34) + "filter:drop-shadow(0 0 6px #c493ea) drop-shadow(0 0 14px #c493ea)" + chr(34) + " ", 1)}</div><figcaption><strong>Errado</strong>Neon ou sombra colorida em volta do logo.</figcaption></figure>'
             f'<figure class="no"><div class="stage">{lg.replace(cor["gold"], "#4fd69c").replace(cor["cover"], "#1c3a5a").replace(cor["spine_hi"], "#2d6aa8")}</div><figcaption><strong>Errado</strong>Recolorir o livro.</figcaption></figure>'
             f'<figure class="no"><div class="stage busy">{lg}</div><figcaption><strong>Errado</strong>Fundo carregado. Use a versão de uma cor sobre uma placa.</figcaption></figure>'
             f'<figure class="no"><div class="stage"><img src="{M}/logo-livro-sem-brilho.png" height="22" alt=""/></div><figcaption><strong>Errado</strong>Livro detalhado pequeno demais: abaixo de 96 px use o simples.</figcaption></figure>'
             '</div></section>')

    if sprite:
        ids = re.findall(r'<symbol id="(runa-[a-z_]+)"', sprite)
        strip = ''.join(f'<svg aria-hidden="true"><use href="#{i}"/></svg>' for i in ids)
        o.append(f'<section><h2 class="g-h2">Runas</h2><p class="note">Os ícones dos componentes têm folha própria. '
                 f'<a class="g-link" href="runas.html">Ver as runas em 24, 48 e 96 px</a>.</p><div class="strip">{strip}</div></section>')
    o.append('</main></body></html>\n')
    return ''.join(o)
