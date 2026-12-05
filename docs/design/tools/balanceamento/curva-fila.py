import math
def erlang_c(c, a):
    # a = offered load in Erlangs = lambda*S ; rho = a/c
    s = sum(a**k/math.factorial(k) for k in range(c))
    top = a**c/math.factorial(c) * (c/(c-a))
    return top/(s+top)
def wq_exact(S, rho, c):
    a = rho*c
    return erlang_c(c, a)*S/(c*(1-rho))
def sak(S, rho, c):
    b=min(rho,0.98)
    return S*b**(math.sqrt(2*(c+1))-1)/(c*(1-b))
S=12
print("rho | motor c=3 (Wq ms) | Little c=72 Sakasegawa (Wq ms) | Little c=72 Erlang C (Wq ms) | M/M/1 R/S")
for rho in [0.5,0.6,0.7,0.8,0.85,0.9,0.95,0.98]:
    print(f"{rho} | {sak(S,rho,3):.1f} | {sak(S,rho,72):.2f} | {wq_exact(S,rho,72):.2f} | {1/(1-rho):.1f}")
# knee: rho where dR/drho... use Millsap-like: minimize R/rho  (R normalized) for M/M/c exact
print("joelho (minimiza R/rho) por c:")
for c in [1,2,4,8,16,32,64,128]:
    best=None
    for i in range(1,999):
        rho=i/1000
        R=1+wq_exact(1,rho,c)
        v=R/rho
        if best is None or v<best[0]: best=(v,rho)
    print(c, best[1])
