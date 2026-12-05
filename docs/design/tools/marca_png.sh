#!/usr/bin/env bash
# Exporta os PNGs/ICO da marca a partir dos SVGs gerados por logo.py.
set -euo pipefail
M="$(cd "$(dirname "$0")/../marca" && pwd)"
r() { rsvg-convert -w "$2" -h "$2" "$M/$1" -o "$M/$3"; }
r favicon-16.svg 16 favicon-16.png
r favicon.svg 32 favicon-32.png
r favicon.svg 48 favicon-48.png
convert "$M/favicon-16.png" "$M/favicon-32.png" "$M/favicon-48.png" "$M/favicon.ico"
rm "$M/favicon-48.png"
r apple-touch-icon.svg 180 apple-touch-icon.png
r icon.svg 192 icon-192.png
r icon.svg 512 icon-512.png
r icon-maskable.svg 512 icon-maskable-512.png
r selo.svg 512 selo-512.png
rsvg-convert -h 1024 "$M/logo-livro.svg" -o "$M/logo-livro.png"
rsvg-convert -h 1024 "$M/logo-livro-sem-brilho.svg" -o "$M/logo-livro-sem-brilho.png"
for n in logo-horizontal logo-horizontal-claro logo-horizontal-compacto logo-horizontal-compacto-claro logo-empilhado logo-empilhado-claro; do
  rsvg-convert -h 256 "$M/$n.svg" -o "$M/$n.png"
done
for n in logo-horizontal-mono logo-empilhado-mono selo-mono logo-livro-mono; do
  sed 's/color="#0a0810"/color="#ffffff"/' "$M/$n.svg" | rsvg-convert -h 256 -o "$M/$n-branco.png"
  rsvg-convert -h 256 "$M/$n.svg" -o "$M/$n-preto.png"
done
for v in a b c; do r favicon-variantes/favicon-32-$v.svg 32 favicon-variantes/favicon-32-$v.png; done
for v in a b; do r favicon-variantes/favicon-16-$v.svg 16 favicon-variantes/favicon-16-$v.png; done
