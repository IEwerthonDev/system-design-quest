import itertools
def lum(h):
    h=h.lstrip('#'); r,g,b=[int(h[i:i+2],16)/255 for i in (0,2,4)]
    f=lambda c: c/12.92 if c<=0.03928 else ((c+0.055)/1.055)**2.4
    return 0.2126*f(r)+0.7152*f(g)+0.0722*f(b)
def cr(a,b):
    la,lb=lum(a),lum(b); hi,lo=max(la,lb),min(la,lb); return (hi+0.05)/(lo+0.05)
# v2 (2026-12-04, pós ui-humanizer)
bgs={'abyss':'#0a0810','crypt':'#120e18','stone':'#1a1522','stone-hi':'#231c2d'}
fgs={'bone':'#ede8f1','ash':'#b7aec2','dust':'#998fa6','arcane':'#c493ea','arcane-hi':'#e2c9f7',
'normal':'#d8d4e0','magic':'#8f9dff','rare':'#f0d264','unique':'#c8a15a','ok':'#4fd69c','warn':'#ff9f43','hot':'#ff5a6e',
'line-iron':'#3a3046','line-rune':'#7d6a92'}
print('fg'.ljust(12),' '.join(k.rjust(9) for k in bgs))
for n,f in fgs.items():
    print(n.ljust(12),' '.join(f'{cr(f,b):9.2f}' for b in bgs.values()))
pairs=[('#0a0810','#ede8f1','ink on parchment (primary btn)'),('#0a0810','#ffffff','ink on parchment hover'),('#ede8f1','#3a1d4a','bone on arcane-night (selected)'),('#ede8f1','#2a1420','bone on hot-night (incident strip)'),('#ff5a6e','#2a1420','hot on hot-night'),('#0a0810','#ff5a6e','ink on hot (Parar)'),('#0a0810','#ff9f43','ink on warn (badge)'),('#c8a15a','#0a0810','unique on abyss')]
for a,b,n in pairs: print(f'{n:36s} {cr(a,b):.2f}')
