# Systems Grimoire — estado

- Produção: https://systems-grimoire.vercel.app (push em `main` publica; sem branches de feature).
- Jogo: 5 missões da trilha (F1 → D1, chefe na D1), Laboratório, Entrevista e Ultimato (atrás de `VITE_ULTIMATUM_ENABLED`); link curto com notas e prévia.
- Gate: `npm run gate` (eslint + typecheck + test); CI roda o mesmo, o bundle de produção e o orçamento de JS da landing.
- Funções da Vercel: 8 de 12 (auth, cron, judge, mentor, progress, rogue, sessions, share).
- Última decisão: AD-139. Próxima: AD-140.

Decisões ativas (restrições): [ADS.md](ADS.md).
Histórico completo até a AD-127 (texto original de cada AD, handoffs, roadmap): [history/STATE-ate-AD-127.md](history/STATE-ate-AD-127.md).

Nova AD: uma linha em [ADS.md](ADS.md) com a regra e onde ela é imposta; se a decisão precisar de prosa, uma seção `### AD-NNN` abaixo.

### AD-139

Circuit breaker no API Gateway, fora do Ultimato. O efeito é o da relíquia Disjuntor (no máximo 1 retry, orçamento de 10 %), agora numa função só (`simulation/circuit-breaker.ts`) que a relíquia e o motor usam; a parte da relíquia que faz leituras do cache virarem sucesso na Conexão instável continua só no Ultimato. Num gateway com 3 retries e 300 % de orçamento na frente de um App lento, chegam ~3,7× as requisições no App; com o breaker, 1,1×. O Ultimato descarta a flag ao montar a onda: deixar o breaker do jogador agir lá mudaria ondas e tornaria a relíquia e a bênção `circuit_breaker_boon` inúteis, o que pede ruleset novo (AD-083). A prévia ao vivo do Ultimato (canvas, métricas, achados e Inspetor) passa pela mesma `withoutGatewayBreaker` da onda, senão o jogador veria "aguenta" na prévia e perderia na onda; lá o campo aparece desabilitado, com a dica de que quem faz isso é a relíquia Disjuntor. O bônus "Sem tempestade de retentativas" da F2 continua olhando `retryMax ≤ 2` (não mexemos em bônus); só a armadilha passou a considerar o breaker. Nenhum caso do golden mudou; o caso novo `f2/retry-alto-com-breaker` dá PASS 100 com ou sem a flag, porque a nota da F2 não roda o cenário de App lento: ele segura regressão, não discrimina.

### AD-138

Runa Outbox Relay (CDC) para ensinar o dual write. Números escolhidos: a linha de saída custa meia escrita por evento no banco de origem (um insert pequeno na mesma transação); polling gasta uma leitura por evento consultando a tabela e move 60 % do que move lendo o log, com atraso mínimo de meio intervalo; lendo o log, ~0,1 s. Preço de US$ 45 por réplica fica entre a fila (US$ 30) e um worker (US$ 62); 5.000 eventos/s por réplica: os 1.800 eventos/s da D1 cabem em 1 réplica (36 %) e os 3.600 do almoço em 2 réplicas abaixo de 70 %. O relay é `queue` no motor: o caminho da escrita termina no banco (store não segue seta), por isso o broker fora vira lag no relay. `DUAL_WRITE` é aviso e não tira ponto, e só aparece onde a runa já está aberta (D1, Laboratório, sem problema): as referências ótimas de F2, M1 e M2 publicam direto do serviço e o jogador ainda não tem o relay ali. A D1 ensina e pratica: a referência ótima publica pelo relay (custo US$ 16.282 → US$ 16.372, teto US$ 20.000, segue PASS 100 com selo) e a armadilha de dual write tem gatilho. Efeito colateral aceito: o adversarial `d1/posicoes-no-sql` (posições no banco de pedidos) passa de US$ 16.749 para US$ 20.259 e de 59 para 58, porque 25 mil escritas/s viram eventos de outbox.
