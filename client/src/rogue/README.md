# Ultimato no cliente

O domínio (reducer, onda, ofertas, bênçãos, replay) está em `libs/shared/src/rogue`. Aqui fica só a casca do cliente.

## `rogue-controller.ts`

```ts
const c = createRogueController({ start, mode: 'rogue', storage?, trackFn? });
```

- `start`: `{ kind: 'daily', date: 'AAAA-MM-DD' }`, `{ kind: 'free', seed }` ou `{ kind: 'resume' }`.
  Uma corrida salva e não terminada com a mesma semente (ou o mesmo dia) é retomada; `c.resumed` diz se foi.
- `mode` diferente de `'rogue'` lança `RogueModeError` (o modo entrevista não entra no Ultimato).

Leitura:

| Método | Devolve |
| --- | --- |
| `state()` | `RunState` do reducer (`status`: `building` · `crossroads` · `blessing` · `ended`) |
| `log()` | `RunLog` pronto para `POST /api/rogue` |
| `workingGraph()` | desenho para construir: rascunho salvo, senão o último selado, senão o inicial |
| `nextWave()` | `{ round, rps, capUsd }` da onda que vem |
| `forecast(graph)` | `WaveResult` da onda com esse desenho (mesma conta do `startWave`) ou `null` |
| `lastRound()` | `RoundRecord` da última onda (onda, pontos, dano) |
| `isLocked(type)` | tipo fora do Grimório da corrida |
| `anchorBroken(graph)` | maldição cujo Juramento esse desenho quebra, ou `null` |

Comandos (todos devolvem `{ ok: true, events }` ou `{ ok: false, code, detail? }` e não mudam nada quando recusados):

| Comando | Quando |
| --- | --- |
| `startWave(graph)` | `building`: sela o desenho e roda a onda |
| `choose(index)` | `crossroads`: escolhe a carta `index` da `state().offer` |
| `reroll()` | `crossroads`, com a relíquia Dado do destino |
| `cashout()` | `crossroads`: Sacar e encerrar |
| `bless(index \| null)` | `blessing`: aceita a carta `index` de `state().boonOffer`, ou `null` para seguir sem |
| `useRelic(relicId, curseId?)` | `building`: Selo do veto |
| `saveDraft(graph)` | guarda o desenho em andamento (volta depois de recarregar) |
| `abandon()` | esquece a corrida salva |

Eventos: `subscribe((change) => …)` recebe `{ state, events, cause }` depois de cada comando aceito.
`cause` é o tipo do comando (`seal`, `choose`, …). Os `events` são os `RunEvent` do domínio
(`WaveResolved`, `OfferPresented`, `BoonOffered`, `RunBroken`…). Cada mudança também escreve
`window.__GAME_STATE__.rogue` e salva o log em `localStorage['sdq-rogue-run']`.
A telemetria `rogue_*` (design §8 e §13.13) sai do próprio controller.
- `onEnded((state, log) => …)` (ou a opção `onEnded` na criação) dispara uma vez quando a corrida termina
  (vitória, saque ou quebra); dispara na hora se a corrida já veio terminada do storage. É aqui que entram a tela
  final e o envio ao ranking.

## Na tela (`rogue-session.ts`)

`mountPhaseNavigation(…, { mode: 'rogue', rogue: controller, rogueScreens?, onRogueRestart?, onRogueEnded? })`
monta HUD (`ui/rogue-hud.ts`), faixa de maldições, aba Ultimato (`ui/rogue-panel.ts`) e o botão "Iniciar onda".
A onda roda no clique (`controller.startWave`); o resultado sai num aviso e na aba.

Telas entre ondas (`ui/rogue-screens.ts`): a sessão monta a tela do `status` atual e a desmonta quando ele muda.

```ts
interface RogueScreens {
  crossroads(host, ctx): { destroy() };  // status 'crossroads' → ctx.controller.choose / cashout / reroll
  blessing(host, ctx): { destroy() };    // status 'blessing'   → ctx.controller.bless(index | null)
  end(host, ctx): { destroy() };         // status 'ended'      → ctx.restart(start) / ctx.exit()
}
```

As de hoje são placeholders acessíveis (radiogroup simples). Para trocar: mude a entrada em `ROGUE_SCREENS`
ou passe `rogueScreens` no `mountPhaseNavigation`. A aba do Códex tem id reservado `codex` em `CanvasTabId`.

Links: `?ultimato=<semente>`, `?ultimato=<semente>&rules=v3`, `?ultimato=daily&date=AAAA-MM-DD` (`rogue-start.ts`).
Durante a corrida a URL fica num desses formatos, então recarregar volta à mesma corrida.
