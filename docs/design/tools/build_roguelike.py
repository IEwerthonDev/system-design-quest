"""Gera docs/design/mockups/roguelike/*.html a partir de tools/pages/roguelike/*.html.

Mesmo esquema do build.py: troca {{sprite}} pelo sprite de runas/ícones e acrescenta
os dois ícones que só a Provação usa (cadeado e escudo de integridade).
"""
import pathlib

ROOT = pathlib.Path(__file__).resolve().parents[1]
SRC = ROOT / 'tools' / 'pages' / 'roguelike'
OUT = ROOT / 'mockups' / 'roguelike'

EXTRA = (
    '<svg xmlns="http://www.w3.org/2000/svg" style="position:absolute;width:0;height:0;overflow:hidden" aria-hidden="true">'
    '<symbol id="ui-lock" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">'
    '<rect x="5.5" y="10.5" width="13" height="9.5" rx="1"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5M12 14v2.4"/></symbol>'
    '<symbol id="ui-shield" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">'
    '<path d="M12 2.8 19.5 5.6v5.6c0 4.8-3.2 8-7.5 10-4.3-2-7.5-5.2-7.5-10V5.6Z"/><path d="M12 7v10M8.5 10.5h7"/></symbol>'
    '</svg>'
)


def build() -> None:
    sprite = (ROOT / 'mockups' / '_sprite.html').read_text() + EXTRA
    OUT.mkdir(parents=True, exist_ok=True)
    for page in sorted(SRC.glob('*.html')):
        (OUT / page.name).write_text(page.read_text().replace('{{sprite}}', sprite))
        print('built', page.name)


if __name__ == '__main__':
    build()
