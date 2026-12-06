# Ultimato — onda ao vivo (AD-110 a AD-113)

**Pedido do autor (sessão 13):** onda bem mais longa, com botão de acelerar que vira "velocidade normal" e vice-versa, pra dar tempo de consertar no meio da onda, e o sistema reconhecendo quando o gargalo foi resolvido. Referência de interação: jogo de torres em que um botão só inicia a rodada e depois alterna normal/acelerado, e dá pra construir com a rodada rolando. Nada de visual, nome ou ícone de outro jogo.

## Como era

- "Iniciar onda" mandava `seal` com o desenho; o reducer rodava `runWave` na hora: 60 s simulados cortados nos golpes das maldições, cada trecho avaliado em regime permanente com o **mesmo** desenho, dano somado no fim.
- A faixa da onda só animava o resultado já pronto em 6 s reais (ou mostrava tudo de uma vez com movimento reduzido). Nada que o jogador fizesse durante a animação mudava a onda.
- O "Simular" das missões tem 1×/2×/5×, mas só muda a animação dos pacotes; o juiz e as metas medem regime na carga da missão.

## Como ficou

### Domínio (`libs/shared/src/rogue`)
- Ruleset **`v3`** (o `v2` saiu; o jogo não foi lançado, sem compat). Onda de 60 s de jogo com **perfil de carga**: rampa 0–10 s ×0,8, 10–22 s ×1, **pico** 22–28 s ×1,4, 28–42 s ×1, **pico** 42–50 s ×1,6, 50–60 s ×1. Os golpes das maldições seguem nos segundos sorteados pela semente.
- `runWaveTimeline(timeline, …)`: a linha do tempo é a lista de desenhos `{ at, graph }`. Cada trecho é avaliado com o desenho em vigor no começo dele; os cortes são perfil + golpes + instantes dos consertos. `runWave(graph)` = linha do tempo de um desenho só (prévias, cartas e Bênçãos não mudaram).
- **Custo:** cada desenho é cobrado pelo tempo em que ficou montado (média ponderada pelo tempo). Reforçar só durante o pico sai mais barato do que reforçar a onda inteira. O teto é o mesmo.
- Comandos novos: `seal` agora só **inicia** a onda (status `wave`); `{ kind: 'edit', at, graph }` é um conserto no segundo inteiro `at`; `{ kind: 'finish' }` fecha a onda e liquida Integridade, Espólio, Encruzilhada e Bênção como antes. O conserto passa pelas mesmas regras do selo (runa trancada, Fornecedor exclusivo, Juramento).
- Antitrapaça: `edit` fora da onda = `NOT_IN_WAVE`; instante não inteiro, negativo ou ≥ 60 = `EDIT_OUT_OF_WAVE`; instante menor que o do conserto anterior = `EDIT_OUT_OF_ORDER`; mais de 24 consertos na onda = `TOO_MANY_EDITS`; o mesmo segundo substitui o anterior. `maxCommands` 320; corpo do ranking até 1 MB.
- `waveSoFar(wave, t)`: dano até o segundo t (parte do orçamento de erro da onda inteira já gasta, segundos acima do p99), só cresce. `waveMomentAt(timeline, t)`: o tabuleiro no segundo t (desenho em vigor, maldições que agem, carga do perfil).

### Cliente
- **Botão único de tempo** no lugar de "Iniciar onda" (cabeçalho no desktop, barra de baixo em pé, mão direita deitado): construindo = "Iniciar onda"; na onda = "Acelerar" (6×) ↔ "Velocidade normal". Atalho **V** (Espaço já é pan do canvas e F é Enquadrar). O rótulo muda junto com o que o botão faz, sem `aria-pressed`: um botão de alternância com o rótulo "Velocidade normal" e `aria-pressed=true` seria lido como "velocidade normal ligada", o contrário do que está acontecendo.
- Velocidade normal: a onda leva **80 s reais**; acelerada, ~13 s. A escolha vale para as próximas ondas da corrida (fica salva junto com a corrida).
- **Pausa** num botão separado ao lado (atalho **P**), só durante a onda, e pausa sozinha quando a aba some. Recarregar no meio da onda volta pausado no segundo em que estava. Por quê: o resultado só depende dos segundos de jogo, não do relógio real, então pausar não muda nada no ranking; e um limite de tempo que não dá pra pausar fere WCAG 2.2.1 e pune quem joga no celular. A pressão vem da velocidade normal, não de não poder parar.
- **Linha do tempo** na faixa sob o HUD: antes da onda mostra a previsão com os picos (moldura de pergaminho) e os golpes (tracejado com o ícone de golpe) nos segundos certos; durante, a agulha anda, o que passou fica com a cor do trecho e o resto é a previsão com o desenho de agora (esmaecida); à direita "Dano até agora: N" ou "Segurando".
- **Editar durante a onda:** tudo liberado (pôr, tirar, configurar, ligar). Mudança de posição ou nome não conta. Uma rajada de mudanças vira um conserto só quando o desenho para por 450 ms (ou 2,5 s no máximo), no segundo em que a rajada começou.
- **Gargalo resolvido:** no conserto, compara o segundo atual com o desenho antigo e com o novo. Se o nó que falhava aguenta: "Gargalo resolvido: SQL aguentou." Se aguenta mas outro estoura: "SQL aguentou. Agora quem não dá conta é Cache." Efeito `rogue.wave.fixed` (anel dourado e faíscas no nó, marca de calor removida; com movimento reduzido só a marca e o texto). O calor dos cartões vem do momento da onda (`setPressureSource` no canvas), então o nó deixa de ficar vermelho no mesmo instante.
- Golpes e picos avisam na linha de status quando chegam (`rogue.wave.strike`, `rogue.wave.peak`).
- Uma linha explica o custo na aba Ultimato: "Durante a onda o custo é a média do que ficou montado, segundo a segundo: reforçar só no pico sai mais barato." Na primeira onda da corrida um aviso diz que dá pra mexer com a onda rolando.

### Missões
O "Simular" das missões fica com 1×/2×/5× como está: ali não existe onda com fim, a velocidade só anima os pacotes e as metas medem regime na carga da missão (AD-069/070). Um botão "acelerar ↔ normal" não teria o que acelerar. O padrão fica só no Ultimato.

## Balanceamento
Bots em `scripts/rogue-sim.ts` → `docs/design/ROGUE-BALANCE.md`. Bot novo `reactive`: monta como o `greedy` e conserta no meio (2 s depois de um trecho começar a falhar reforça o nó que cede; tira o reforço quando o trecho acaba; só guarda o conserto que baixa o dano e cabe no teto). Meta: `greedy` (sem conserto) 20–25 %, `reactive` acima. Números no AD-113.

## Testes
- `libs/shared/src/rogue/live-wave.test.ts`: conserto no meio para o dano; custo pelo tempo; perfil e picos; dano até agora só cresce; momento = trecho; reducer (`seal` → `wave` → `finish`, rejeições, mesmo segundo substitui, regras do selo valem no conserto); replay idêntico e conserto voltando no tempo recusado.
- `server/src/rogue/service.test.ts`: o servidor grava a pontuação do log com consertos; `EDIT_OUT_OF_ORDER` vira 422.
- `client/src/rogue/rogue-controller.test.ts` e `rogue-session.test.ts`: botão único, aceleração muda só o ritmo, pausa, atalho V, velocidade guardada entre ondas, conserto no meio entra no log com o segundo e mostra "Gargalo resolvido".
- `e2e/rogue-live.spec.ts` e `e2e/rogue-live.mobile.spec.ts`.
