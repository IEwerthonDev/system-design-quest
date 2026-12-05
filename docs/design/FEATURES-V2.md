# SDQ — Features que diferenciam (v2, priorizadas)

Data: 2026-12-05. Ponto de partida: o que já foi entregue (F1–F4 de `FEATURES.md`: teto de custo, versões e comparação, XP e conquistas, incidente com postmortem) e o que os jogos parecidos do mercado já têm em comum: canvas com componentes e réplicas, simulação de tráfego com sliders, painel de juízes de IA com nota, tela de caos com cartas, diagrama Mermaid exportável, artigos "aprenda antes", arquitetura de referência, minimapa, métricas IN/OUT/SUCCESS/LATENCY por nó, tempo simulado e custo por hora.

A lista abaixo só tem ideias que esse conjunto **não** cobre hoje. Nenhuma métrica de resultado é estimada: impacto e esforço são juízos qualitativos com o motivo escrito.

## Como foi pontuado

- **Impacto** (alto/médio/baixo): quanto muda o que o jogador aprende ou o motivo para voltar, e quanto é fácil de mostrar num post (o plano de divulgação é LinkedIn e X).
- **Esforço** (P/M/G): P ≈ até 2 tasks, M ≈ 3–8 tasks, G ≈ mais de 8 tasks ou mudança no motor. Mesma escala relativa do `PLAN.md`.
- **Encaixe** (alto/médio/baixo): combina com o Grimório (runas, missões, maldições, crônicas) e com o que o motor já calcula (`evaluateSimulation`, `findHeadroom`, `analyzeTopology`, caos, incidente).
- **Base no código**: o que já existe e reduz o esforço.

## Lista priorizada

★ = as 5 que eu faria primeiro, nesta ordem.

| # | Feature | Impacto | Esforço | Encaixe | Base no código |
| - | ------- | ------- | ------- | ------- | -------------- |
| 1 ★ | **Ultimato** (roguelike de rodadas, maldições coerentes 1-de-3, semente diária) | alto | G | alto | caos, incidente, teto de custo, XP; spec em `.specs/features/roguelike/` |
| 2 ★ | **Diagnóstico do dia** (desenho quebrado + sintomas; achar a causa com o menor número de mudanças) | alto | M | alto | `evaluateSimulation`, `analyzeTopology`, `diffGraphs`, semente diária do Ultimato |
| 3 ★ | **Cadeia de causas** ("por que caiu?": narrativa determinística do efeito cascata) | alto | M | alto | `reasons`, `runtime`, `edgeRps`, amplificação de retry, `findHeadroom` |
| 4 ★ | **Cálculo de guardanapo** (estimativas antes de desenhar, corrigidas por regra) | alto | M | médio | `ProblemMetrics` de cada missão, briefing |
| 5 ★ | **Duelo por semente** (dois jogadores, mesma missão e mesma semente de caos, comparação lado a lado) | médio-alto | M | alto | `compareDesigns` (AD-052), links de compartilhar, replay do Ultimato |
| 6 | **Curva de saturação** (gráfico de latência e erro contra RPS do próprio desenho, com o ponto onde cada nó satura) | médio | P | alto | `findHeadroom` já faz a busca binária |
| 7 | **Fronteira custo × desempenho** das versões do jogador (quais versões são dominadas) | médio | P | médio | versões e `compareDesigns` |
| 8 | **Semana em produção** (168 horas comprimidas com curva diária, deploys e um evento; error budget da semana) | alto | M | alto | `stepIncident`, error budget do AD-054 |
| 9 | **O entrevistador muda o requisito** (no meio da sessão chega um requisito novo; o juiz avalia a adaptação) | alto | M | médio | juiz estrutural, cobertura de requisitos (AD-036), versões |
| 10 | **Grimório de erros** (revisão espaçada dos erros que o próprio jogador cometeu, por código de achado) | médio | P | alto | códigos de achado e de blocker já padronizados |
| 11 | **Missões com restrição** (só N componentes, sem SQL, metade do teto) como variações das 27 missões | médio | P | alto | `costBudget`, rubrica estrutural |
| 12 | **Multi-região no motor** (regiões, lag de replicação, roteamento geográfico) | alto | G | médio | `dc_failure`, `cross_region_loss` já existem como eventos |
| 13 | **Crônicas de padrões reais** (cenários genéricos inspirados em classes de incidente públicas: DNS, certificado expirado, config ruim) | médio | M | alto | incidente + postmortem; precisa de curadoria de texto |
| 14 | **Narração acessível da simulação** (leitor de tela descreve o fluxo e o gargalo; canvas inteiro por teclado) | médio | M | médio | `aria-live` da landing, foco por teclado parcial |
| 15 | **Co-op ao vivo** (dois jogadores no mesmo canvas) | médio | G | baixo | nenhuma; exige tempo real, caro no plano Hobby |

## Por que estas cinco primeiro

1. **Ultimato.** É a única ideia que cria hábito diário (semente do dia + ranking) e ao mesmo tempo ensina a coisa mais difícil de ensinar com missões soltas: cada decisão de arquitetura traz a próxima classe de falha. Reaproveita quase todo o motor; o custo novo é o domínio da corrida e a UI. Já está especificada.
2. **Diagnóstico do dia.** Inverte o jogo: em vez de desenhar do zero, o jogador recebe um sistema que falha e os sintomas (p99 alto, erro num nó, fila crescendo) e precisa achar a causa. É como a entrevista e o plantão funcionam de verdade, e o motor já produz sintomas coerentes. A pontuação é objetiva (SLO voltou? quantas mudanças?), sem juiz de IA. Divide a semente diária com o Ultimato.
3. **Cadeia de causas.** Hoje os jogos mostram números por nó; nenhum explica a ordem dos acontecimentos ("o cache esfriou → o SQL passou de 100 % → o gateway repetiu 3× → o App saturou"). O motor já tem tudo para montar essa cadeia sem LLM. Melhora o painel Desastre, o Incidente e o Ultimato de uma vez.
4. **Cálculo de guardanapo.** Toda entrevista de system design começa com estimativa de QPS, armazenamento e banda. As missões já têm as métricas; falta pedir a conta e corrigir por regra (ordem de grandeza certa = acerto). É barato e fecha um buraco do material "aprenda antes" dos concorrentes, que explica mas não exercita.
5. **Duelo por semente.** Usa o que o Ultimato constrói (semente determinística, replay) e a comparação que já existe. Um link "faça melhor que eu nesta semente" é o formato mais compartilhável para a divulgação planejada.

## O que ficou de fora e por quê

- **Exportar para IaC** (Terraform etc.): o grafo não tem detalhe suficiente para gerar algo útil e certo; viraria promessa falsa.
- **Arquitetura de referência própria**: os concorrentes já têm; o SDQ ganha mais mostrando o porquê (Cadeia de causas) do que a resposta.
- **Mais juízes de IA**: custo de LLM sobe e não diferencia; o caminho do projeto é determinístico primeiro (AD-027).
