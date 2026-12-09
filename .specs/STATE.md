# Systems Grimoire — estado

- Produção: https://systems-grimoire.vercel.app (push em `main` publica; sem branches de feature).
- Jogo: 5 missões da trilha (F1 → D1, chefe na D1), Laboratório, Entrevista e Ultimato (atrás de `VITE_ULTIMATUM_ENABLED`); link curto com notas e prévia.
- Gate: `npm run gate` (eslint + typecheck + test); CI roda o mesmo, o bundle de produção e o orçamento de JS da landing.
- Funções da Vercel: 8 de 12 (auth, cron, judge, mentor, progress, rogue, sessions, share).
- Última decisão: AD-127. Próxima: AD-128.

Decisões ativas (restrições): [ADS.md](ADS.md).
Histórico completo até a AD-127 (texto original de cada AD, handoffs, roadmap): [history/STATE-ate-AD-127.md](history/STATE-ate-AD-127.md).

Nova AD: uma linha em [ADS.md](ADS.md) com a regra e onde ela é imposta; se a decisão precisar de prosa, uma seção `### AD-NNN` abaixo.
