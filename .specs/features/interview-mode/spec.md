# Modo entrevista (AD-066)

Substitui o Speedrun (AD-005). Treinar com relógio continua útil (entrevista real ≈ 45 min), mas sem ranking de tempo: com 5 missões de solução conhecida, ranking media velocidade de redesenhar.

## Critérios de aceite

- **IM-01** No Quadro, cada missão aberta oferece "Entrevista · 45 min" (`problem-interview-<id>`), que abre a missão em `mode: 'interview'`. Não há botão de Speedrun nem de ranking (missões e Arquivo).
- **IM-02** Na sessão em modo entrevista, um cronômetro regressivo de 45:00 corre desde o briefing, visível no cabeçalho do canvas e na tela de resultado (congelado no tempo do envio). Nos 5 minutos finais ele muda de cor.
- **IM-03** Durante o modo entrevista não há dicas na Missão (a Missão avisa que estão desligadas), nem empurrão de dica, nem Mentor, nem simulado de incidente. O resto do canvas é igual à prática.
- **IM-04** Ao passar de 45:00 o jogador é avisado uma vez, o relógio conta `+mm:ss` e o envio continua liberado.
- **IM-05** Ao enviar, o resultado do juiz é o mesmo da prática, com as perguntas do entrevistador da ficha (fluxo existente).
- **IM-06** Nenhum tempo é enviado a ranking. `POST /api/leaderboard` responde 410 e não grava; `GET` continua lendo o que já existe.
- **IM-07** XP: +25 % quando a entrevista é enviada em até 45 min; nada a mais por ser rápido. A conquista `swift` (id mantido) vale para entrevista aprovada (PASS) em até 22 min 30 s.
- **IM-08** Legado: `speedrun` vindo do juiz, de rascunho, de sessão salva ou de progresso é aceito. Rascunho volta como entrevista com o tempo que tinha; sessão salva reabre como prática; progresso conta `speedrun` como `interview`.
- **IM-09** O Ultimato só abre com `mode: 'rogue'`; `interview` (e qualquer outro) lança `RogueModeError`.
- **IM-10** Textos novos em PT e EN com as mesmas chaves e placeholders; README e landing não citam Speedrun.
