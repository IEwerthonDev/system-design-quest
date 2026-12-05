"""Gera os mockups do Canvas v2 (docs/design/mockups/canvas-v2/*.html) a partir de page.html.
Cada estado é o mesmo template com atributos diferentes no <body>; o layout (desktop/1180/mobile)
vem das media queries. Uso: python3 docs/design/tools/canvas-v2/build.py"""
import pathlib

HERE = pathlib.Path(__file__).resolve().parent
DESIGN = HERE.parents[1]
OUT = DESIGN / 'mockups' / 'canvas-v2'
sprite = (DESIGN / 'mockups' / '_sprite.html').read_text()
page = (HERE / 'page.html').read_text()

# nome do arquivo: (título, atributos do body)
STATES = {
    'construindo': ('construindo, nó selecionado', dict(state='build', left='grimorio', panel='inspetor', sel='app')),
    'busca': ('busca no Grimório', dict(state='build search', left='grimorio', panel='inspetor', sel='app')),
    'simulando': ('simulando, métricas por nó', dict(state='sim', left='off', panel='achados', map='on')),
    'caos': ('modo Desastre', dict(state='sim chaos', left='off', panel='caos')),
    'incidente': ('incidente em curso', dict(state='sim chaos incident', left='off', panel='incidente')),
    'missao': ('painel Missão', dict(state='build', left='missao', panel='inspetor', sel='app')),
    'versoes': ('comparar versões', dict(state='build', left='versoes', panel='inspetor', dialog='versoes')),
    'roguelike': ('reserva do modo roguelike', dict(state='sim rogue', left='off', panel='achados', dialog='rogue')),
    'diagrama': ('modo Diagrama', dict(state='diagram', left='off', right='off', panel='inspetor')),
    'vazio': ('canvas vazio', dict(state='empty', left='grimorio', panel='resumo')),
    'carga': ('popover Carga', dict(state='build', left='off', panel='inspetor', sel='app', pop='carga')),
    # folhas do mobile (no desktop mostram o layout normal do mesmo estado)
    'm-componentes': ('mobile, Componentes', dict(state='build search', left='grimorio', panel='inspetor', sheet='componentes')),
    'm-inspetor': ('mobile, componente selecionado', dict(state='build', left='grimorio', panel='inspetor', sel='app', sheet='inspetor')),
    'm-missao': ('mobile, Missão', dict(state='build', left='missao', panel='inspetor', sheet='missao')),
    'm-caos': ('mobile, Desastre', dict(state='sim chaos', left='off', panel='caos', sheet='caos')),
    'm-versoes': ('mobile, Versões', dict(state='build', left='versoes', panel='inspetor', sheet='versoes')),
    # gestos no toque (MOBILE.md §5): arrastar runa do Grimório até o canvas e toque longo num nó
    'm-arrastar': ('toque, arrastando runa do Grimório', dict(state='build', left='grimorio', panel='inspetor', sel='app', drag='cache')),
    'm-contexto': ('toque, menu do toque longo', dict(state='build', left='grimorio', panel='inspetor', sel='app', ctx='app')),
}

OUT.mkdir(parents=True, exist_ok=True)
for name, (title, attrs) in STATES.items():
    body = ' '.join(f'data-{k}="{v}"' for k, v in attrs.items())
    html = page.replace('{{sprite}}', sprite).replace('{{body}}', body).replace('{{title}}', title)
    (OUT / f'{name}.html').write_text(html)
sess = (HERE / 'sessoes.html').read_text().replace('{{sprite}}', sprite)
(OUT / 'sessoes.html').write_text(sess)
print('built', len(STATES) + 1, 'pages in', OUT)
