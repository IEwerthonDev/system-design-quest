"""Gera os mockups de docs/design/mockups/missoes/ a partir do template do canvas v2.
painel-missao*.html: mesmo canvas, com a aba Metas no painel e na folha Missão.
trilha.html: Quadro de missões com as cinco missões.
Uso: python3 docs/design/tools/missoes/build.py"""
import pathlib

HERE = pathlib.Path(__file__).resolve().parent
DESIGN = HERE.parents[1]
OUT = DESIGN / 'mockups' / 'missoes'
sprite = (DESIGN / 'mockups' / '_sprite.html').read_text()
page = (DESIGN / 'tools' / 'canvas-v2' / 'page.html').read_text()
frag = (HERE / 'painel.html').read_text()

# Único lugar dos nomes das missões nos mockups. kind = tipo real (sempre antes, negrito, --g-kind);
# name = nome fantasia (aprovado pelo usuário em 2026-12-05); *_en = textos EN (MISSOES-V2 §0.2).
# Templates usam {{F1.kind}}, {{F1.name}}...
MISSIONS = {
    'F1': {'kind': 'Encurtador de links', 'name': 'Atalhos do Escriba', 'kind_en': 'URL shortener', 'name_en': "Scribe's Shortcuts"},
    'F2': {'kind': 'API que aguenta picos', 'name': 'Portão da Cidadela', 'kind_en': 'Rate limiter', 'name_en': 'Citadel Gate'},
    'M1': {'kind': 'Chat em tempo real', 'name': 'Correio dos Corvos', 'kind_en': 'Chat system', 'name_en': 'Raven Post'},
    'M2': {'kind': 'Feed de publicações', 'name': 'Mural do Vilarejo', 'kind_en': 'News feed', 'name_en': 'Village Board'},
    'D1': {'kind': 'App de entregas', 'name': 'Caravanas do Reino', 'kind_en': 'Food delivery app', 'name_en': 'Kingdom Caravans'},
}


def names(html):
    for tier, m in MISSIONS.items():
        for field, value in m.items():
            html = html.replace('{{' + tier + '.' + field + '}}', value)
    assert '{{F' not in html and '{{M' not in html and '{{D' not in html, 'placeholder de nome sem valor'
    return html


def part(name):
    start = frag.index(f'<!-- @{name} -->') + len(f'<!-- @{name} -->')
    return frag[start:frag.index(f'<!-- /@{name} -->')].strip('\n')


def between(html, start, end):
    i = html.index(start)
    j = html.index(end, i) + len(end)
    return html[:i], html[i:j], html[j:]


def swap(html, old, new, count=1):
    assert html.count(old) >= count, old[:60]
    return html.replace(old, new)


def painel(variant):
    html = page
    html = swap(html, 'href="../grimoire.css"', 'href="../grimoire.css" />\n<link rel="stylesheet" href="../canvas-v2/canvas-v2.css" />\n<link rel="stylesheet" href="missoes.css"')
    html = swap(html, '<link rel="stylesheet" href="canvas-v2.css" />\n', '')
    html = swap(html, '<b title="API que aguenta picos">API que aguenta picos</b><small>Portão da Cidadela · Fácil · Praticar</small>',
                '<b class="mq-kind" title="{{F2.kind}} · {{F2.name}}">{{F2.kind}}</b><small>{{F2.name}} · Fácil · Praticar</small>')
    html = swap(html, '(1.000 RPS)" aria-valuenow', '(5.000 RPS)" aria-valuenow')
    html = swap(html, 'value="1.000"', 'value="5.000"')
    html = swap(html, "running ? '4.000' : '1.000'", "running ? '4.000' : '5.000'")
    html = swap(html, 'na carga da missão (1.000 RPS) sobra 4×', '<span class="s-warn">Não aguenta a carga da missão</span> (5.000 RPS): falta 17%')
    html = swap(html, '<symbol id="x-gear"', part('symbols') + '\n    <symbol id="x-gear"')
    html = swap(html, 'title="Missão (enunciado, requisitos, leituras)"', 'title="Missão: metas, enunciado, leituras (3 de 6 metas)"')
    a, _, c = between(html, '<!-- Missão -->', '<!-- Versões -->')
    html = a + '<!-- Missão -->\n' + part('panel').replace('{{variant}}', variant) + '\n    <!-- Versões -->' + c
    a, _, c = between(html, '<section class="sheet sheet--missao"', '</section>')
    html = a + part('sheet').replace('{{variant}}', variant) + c
    html = swap(html, '<span class="stat__v">0</span></div><div class="stat"><span class="stat__k">Conexões</span><span class="stat__v">0</span>',
                '<span class="stat__v">5</span></div><div class="stat"><span class="stat__k">Conexões</span><span class="stat__v">4</span>')
    html = swap(html, 'Primeiro passo da missão: um cliente, um API Gateway e algo que guarde o contador.',
                'Próximo passo da missão: <b style="color:var(--g-bone)">Segure o pico</b>. No pico de 4×, o App Server fica a 500 %.')
    html = swap(html, '<button data-sheet="missao" aria-expanded="false"><svg><use href="#ui-scroll"/></svg>Missão</button>',
                '<button data-sheet="missao" aria-expanded="false"><svg><use href="#ui-scroll"/></svg>Missão<span class="g-badge mq-count">3/6</span></button>')
    if variant == 'feito':
        html = swap(html, '<div class="empty">', part('toast') + '\n      <div class="empty">')
    return html


VARIANTS = {
    'painel-missao': ('painel Missão: meta concluída e dica aberta', 'feito', dict(state='build', left='missao', panel='resumo', sheet='missao')),
    'painel-missao-parado': ('painel Missão: jogador parado, empurrão de dica', 'parado', dict(state='build', left='missao', panel='resumo', sheet='missao')),
}

OUT.mkdir(parents=True, exist_ok=True)
for name, (title, variant, attrs) in VARIANTS.items():
    body = ' '.join(f'data-{k}="{v}"' for k, v in attrs.items()) + f' data-mq="{variant}"'
    html = painel(variant).replace('{{sprite}}', sprite).replace('{{body}}', body).replace('{{title}}', title)
    html = html.replace('SDQ · Canvas v2 · ', 'SDQ · Missões v2 · ')
    (OUT / f'{name}.html').write_text(names(html))
(OUT / 'trilha.html').write_text(names((HERE / 'trilha.html').read_text().replace('{{sprite}}', sprite)))
print('built', len(VARIANTS) + 1, 'pages in', OUT)
