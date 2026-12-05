import json, pathlib, sys
ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tools'))
import runes
runes.build()
M = ROOT / 'mockups'
sprite = (M / '_sprite.html').read_text()
for p in (ROOT / 'tools' / 'pages').glob('*.html'):
    (M / p.name).write_text(p.read_text().replace('{{sprite}}', sprite))
for sub in (ROOT / 'tools' / 'pages').iterdir():
    if sub.is_dir():
        (M / sub.name).mkdir(exist_ok=True)
        for p in sub.glob('*.html'):
            (M / sub.name / p.name).write_text(p.read_text().replace('{{sprite}}', sprite))
# runes gallery
meta = json.loads((M / 'runes.json').read_text())
cats = {}
for t, m in meta.items():
    cats.setdefault(m['category'], []).append((t, m))
names_pt = {'client':'Cliente','edge':'Borda','traffic':'Tráfego','compute':'Computação','data':'Dados','messaging':'Mensageria','observability':'Observabilidade','security':'Segurança'}
rar_pt = {'normal':'Normal','magic':'Mágica','rare':'Rara','unique':'Única'}
sections = []
for c in ['client','edge','traffic','security','compute','messaging','data','observability']:
    items = ''.join(
        f'<div class="cell"><div class="rune-node__socket" style="--rc:var(--g-{m["rarity"]});width:56px;height:56px"><svg style="width:36px;height:36px"><use href="#rune-{t}"/></svg></div>'
        f'<b class="r-{m["rarity"]}">{m["label"]}</b><code>{t}</code></div>' for t, m in cats[c])
    r = cats[c][0][1]['rarity']
    sections.append(f'<section class="g-frame sec"><h2 class="g-h3" style="display:flex;gap:8px;align-items:center"><svg style="width:20px;height:20px" class="r-{r}"><use href="#school-{c}"/></svg>{names_pt[c]} <span class="r-{r}">· {rar_pt[r]}</span></h2><div class="cells">{items}</div></section>')
html = f'''<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>SDQ · Runas</title>
<link href="https://fonts.googleapis.com/css2?family=Alegreya+Sans:wght@400;500;700&family=Grenze+Gotisch:wght@600;700&family=JetBrains+Mono:wght@400;600&display=swap" rel="stylesheet"/>
<link rel="stylesheet" href="grimoire.css"/>
<style>.wrap{{width:min(1240px,100% - 24px);margin:0 auto;padding:20px 0 40px;display:grid;gap:16px;grid-template-columns:repeat(2,1fr)}}
h1{{grid-column:1/-1}} .sec{{padding:16px}} .cells{{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:12px;margin-top:12px}}
.cell{{display:grid;justify-items:center;gap:6px;text-align:center;padding:10px 4px;background:var(--g-stone);border:1px solid var(--g-line-iron)}}
.cell b{{font:700 13px var(--g-font-body)}} .cell code{{font:500 11px var(--g-font-mono);color:var(--g-dust)}}
.rune-node__socket{{--rc:var(--g-normal)}} @media(max-width:760px){{.wrap{{grid-template-columns:1fr}}}}</style></head>
<body>{sprite}<div class="wrap"><h1 class="g-h1">Runas: componente, glifo e raridade</h1>{"".join(sections)}</div></body></html>'''
(M / 'runes.html').write_text(html)
print('built', [p.name for p in M.glob('*.html')])
