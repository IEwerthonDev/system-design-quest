# Entrevistas de system design: o que cai, como é avaliado e o que isso muda nas 5 missões

Pesquisa feita em dezembro de 2026 para decidir as 5 missões do jogo (2 fáceis, 2 médias, 1 difícil). As fontes estão no fim, numeradas; cada afirmação traz o número da fonte entre colchetes. Onde não há fonte, o texto diz que é avaliação nossa.

## 1. Os problemas mais pedidos

Não existe um censo público de perguntas. O melhor que há são listas agregadas de bancos de perguntas e relatos de candidatos. Três bases independentes concordam no topo:

- Ranking por número de listas que citam cada problema (11 bancos públicos, sinônimos fundidos, junho de 2026) [1]. O próprio autor avisa que isso mede consenso entre fontes de preparação, não frequência real em entrevista.
- Análise de mais de 50 perguntas relatadas no Glassdoor para Google, Amazon, Meta, Microsoft, OpenAI, Stripe e outras: cerca de 69% são de "domínio de negócio" (produto) e 31% de plataforma/infra; redes sociais e colaboração estão entre os temas mais frequentes [2].
- Os capítulos dos dois livros do Alex Xu, que viraram o currículo de fato da preparação [3].

### Ranking consolidado

| # | Problema (nome genérico) | Evidência | Conceitos que o avaliador quer ver |
|---|---|---|---|
| 1 | Encurtador de links | 1º em [1]; capítulo do vol. 1 [3] | estimativa de capacidade, base62 × hash, cache, tipo de redirecionamento (301/302), leitura ≫ escrita |
| 2 | Chat em tempo real | 2º em [1]; vol. 1 [3] | conexões longas (WebSocket), ordenação por conversa, estados de entrega, fan-out de grupo, presença |
| 3 | Feed / timeline | 3º em [1]; vol. 1 [3]; "rede social" é o prompt mais comum em [2]; exemplo do cap. 1 do DDIA [4] | fan-out na escrita × na leitura, problema da celebridade, ranking × ordem cronológica |
| 4 | Streaming de vídeo | 4º em [1]; vol. 1 [3] | upload, transcodificação, bitrate adaptativo, metadados × blob, CDN |
| 5 | Corridas / entregas | 5º em [1]; 22º (entregas) em [1]; vol. 2 (proximidade, amigos próximos) [3] | índice geoespacial, escrita de posição em alta frequência, matching com dado velho |
| 6 | Autocompletar | 6º em [1]; vol. 1 [3] | top-k por prefixo pré-computado, latência baixa, atualização |
| 7 | Limitador de taxa | 7º em [1]; capítulo 1 de design do vol. 1 [3]; caso real da Stripe [5] | token bucket × janela deslizante, contador atômico, fail-open × fail-closed |
| 8 | Sincronização de arquivos | 8º em [1]; vol. 1 [3] | chunking, hash, deduplicação, conflito |
| 9 | Web crawler | 9º em [1]; vol. 1 [3] | BFS em escala, politeness, dedupe de URL |
| 10 | Notificações | 10º em [1]; vol. 1 [3] | fan-out multicanal, falha de provedor, dedupe, prioridade |
| 11–20 | Proximidade, rede de fotos, venda de ingressos, cache distribuído, pagamentos, editor colaborativo, mapas, agregador de cliques, métricas, agendador de jobs | tier 2 em [1] | contenção de estoque, idempotência, OT/CRDT, séries temporais |

Tópicos de plataforma que aparecem como pergunta isolada ou como aprofundamento: chave-valor distribuído, gerador de IDs únicos, fila de mensagens, armazenamento de objetos, hashing consistente [1][3].

## 2. Formato da etapa

A etapa dura quase sempre 45 a 60 minutos, com um problema aberto. A Amazon diz no guia oficial de SDE II que haverá pelo menos uma entrevista de system design de 45 minutos no loop [6][7]. Na Meta há duas variantes: "System Design" (trilha de infra) e "Product Architecture" (trilha de produto, mais ênfase em API, modelo de dados e experiência do cliente); a pergunta pode até ser a mesma [8][9].

### Sequência e tempos

| Etapa | Alex Xu (45–60 min) [3][10] | Delivery framework de mercado (45 min) [11] | O que entregar |
|---|---|---|---|
| Requisitos funcionais e não funcionais | 3–10 min | ~5 min | 3–5 funcionalidades, números de escala, SLO de latência/disponibilidade |
| Estimativa (guardanapo) | dentro da etapa acima | só se mudar o desenho | RPS de pico, armazenamento, banda |
| Entidades e API | parte do alto nível | ~2 min + ~5 min | recursos, endpoints, paginação, idempotência |
| Modelo de dados | parte do alto nível | junto com entidades | chaves, índices, escolha SQL × NoSQL |
| Desenho de alto nível | 10–15 min | 10–15 min | caminho de cada requisição, ponta a ponta |
| Aprofundamento | 10–25 min | ~10 min | 2–3 componentes críticos, com números |
| Gargalos, trade-offs, fechamento | 3–5 min | dentro do aprofundamento | pontos únicos de falha, o que muda com 10× |

Divergência que vale registrar: o framework de [11] considera a estimativa "muitas vezes desnecessária" e recomenda fazer a conta só quando ela decide algo do desenho (ex.: se um heap cabe numa máquina ou precisa ser particionado). A tradição do Alex Xu dá um capítulo inteiro a back-of-the-envelope [3]. Para o jogo, isso favorece a conta curta e com consequência visível, nunca a conta pela conta.

## 3. O que o avaliador cobra

Rubricas internas das empresas não são públicas. O que existe são guias oficiais de preparação (Amazon, Meta) e rubricas reconstruídas por ex-entrevistadores. Os pontos comuns:

1. **Escopo e requisitos**: perguntar antes de desenhar; reduzir o problema ao que cabe no tempo [3][12].
2. **Desenho que funciona ponta a ponta** antes de otimizar [11].
3. **Trade-offs explícitos**: toda escolha tem custo; a Amazon pede raciocínio e justificativa, não uma arquitetura decorada [7].
4. **Escala e confiabilidade**: gargalos, pontos únicos de falha, comportamento sob falha [7][12].
5. **Comunicação e colaboração**: conduzir, aceitar dica, mudar de ideia com argumento. Alex Xu lista como sinais negativos o excesso de engenharia, a cabeça fechada e a teimosia [10].

### Júnior, pleno, sênior

| Nível | Amplitude | Profundidade | Proatividade |
|---|---|---|---|
| Júnior / pleno | ampla e acadêmica: saber o que um API gateway faz e por que existe [13] | limitada [13] | conduz requisitos, API, esquema e alto nível; o entrevistador puxa o resto [13] |
| Sênior | básico é presumido [13] | detalhe de quem já operou, em ~2 pontos [13] | percebe cedo o que é difícil no problema, admite limites do próprio desenho, compara alternativas [13] |
| Staff+ | presumida | várias áreas, com ideia nova | conduz quase a entrevista toda, como par do entrevistador [13] |

A mesma pergunta (ex.: chat) aparece em todos os níveis; muda a régua [14]. No Brasil, relatos de pleno mostram o formato sendo usado também nesse nível (PicPay pediu uma arquitetura de análise de crédito "resiliente, escalável e sem perda de requisições" numa vaga de pleno) [18].

## 4. Erros comuns

Compilação de [3][10][11][13]; a coluna da direita é nossa leitura de como o jogo pode ensinar cada um.

| Erro | Como aparece | Como o jogo ensina |
|---|---|---|
| Desenhar antes de perguntar | arquitetura genérica que ignora a proporção leitura/escrita | a ficha da missão esconde números até o jogador "perguntar" |
| Conta sem consequência | estimativa que não muda nenhuma caixa | guardanapo que destrava ou bloqueia uma escolha |
| Excesso de engenharia | Kafka, microsserviços e 3 bancos para 100 RPS | teto de custo e bônus de eficiência |
| Ponto único de falha ignorado | um banco sem réplica, um nó de cache | Desastre derruba o nó e mostra o error budget queimando |
| Não falar de trade-off | "uso NoSQL porque escala" | carta de decisão com prós e contras medidos no motor |
| Cache sem plano para miss/stampede | hit rate 99% presumido | maldição de avalanche no cache |
| Esquecer idempotência e retries | pagamento duplicado, tempestade de retries | maldição de tempestade de retries |

## 5. Perguntas de follow-up típicas

Agrupadas pelo que o entrevistador costuma puxar em cada problema [1][3][4][5]:

- **Encurtador**: e se dois usuários encurtarem a mesma URL? 301 ou 302 (cache × analytics)? Como gerar IDs sem colisão em várias máquinas? Expiração e limpeza?
- **Limitador de taxa**: onde fica (cliente, gateway, serviço)? Distribuído com Redis: corrida entre leitura e escrita? Fail-open ou fail-closed se o Redis cair? Que resposta e cabeçalhos devolver (429, Retry-After)? Limite por usuário, por IP, global?
- **Chat**: como entregar a quem está offline? Ordem de mensagens em grupo? Presença com milhões de conexões? Recibos de leitura? Reconexão em massa depois de uma queda?
- **Feed**: o que fazer com quem tem 50 milhões de seguidores? Quanto custa o fan-out na escrita? Paginação estável? Ranking?
- **Entregas/corridas**: com que frequência o app manda posição e quanto isso dá de escrita por segundo? Geohash, quadtree ou hexágonos? O que acontece com um pedido se o entregador some? Como garantir que um pedido não é atribuído a dois entregadores?
- **Gerais**: o que muda com 10×? Qual o primeiro gargalo? Como monitorar? O que acontece quando uma zona cai?

## 6. Cenário Brasil

Relatos públicos no Glassdoor mostram a etapa de system design (ou "arquitetura") como parte padrão do processo em empresas brasileiras de tecnologia:

| Empresa | Formato relatado | Fonte |
|---|---|---|
| Nubank | coding online → system design → pair programming; em outro relato, take-home → live code → system design; pergunta de exemplo: desenhar a solução de um problema que já aconteceu na empresa | [15] |
| iFood | etapas de arquitetura, profundidade técnica e fit cultural, inclusive para pleno; uma entrevista de system design desenha a solução de um cenário dado, em alto nível | [16] |
| Mercado Livre | recrutador → RH → desafio técnico → entrevista de arquitetura (baseada no desafio) → gestor | [17] |
| PicPay | entrevista técnica de Java + system design para pleno (arquitetura de análise de crédito); para sênior, queixa de só ~20 minutos para o desenho | [18] |
| Avenue | RH → gestor → live coding → system design → liderança | [19] |

Leitura nossa: o formato brasileiro mistura o modelo das big techs com uma variante "arquitetura sobre o seu desafio", e o tema puxa para o domínio da empresa (crédito, pagamentos, pedidos). Consistência, idempotência e mensageria aparecem mais do que streaming de vídeo. Isso pesa a favor de missões com pedidos, filas e consistência forte.

## 7. Recomendação para as 5 missões

### Veredito: a proposta está certa, com dois ajustes

As cinco cobrem 4 dos 7 primeiros do ranking [1] (encurtador 1º, chat 2º, feed 3º, corridas 5º) e o limitador de taxa (7º), que é o melhor problema de "uma peça só" para ensinar SLO, rajada e descarte de carga. Os ajustes:

1. **F2 vira "API que aguenta picos" com o limitador dentro**, não só "limitador de taxa". O limitador isolado é pequeno demais para o canvas e, no motor de hoje, recusar tráfego conta como erro (ver BALANCEAMENTO.md §3.2). Com o nome "API com picos", a missão ensina gateway, limitador, cache, fila e a diferença entre recusar o abuso (429) e cair.
2. **D1 fica "app de entregas"** (não corridas). Pedidos têm estado com consistência forte e dinheiro (fila, idempotência, saga simples), o que conversa com o cenário Brasil (§6); corridas puras são quase só geoespacial. As posições continuam no centro do problema.

Ordem de dificuldade: F1 → F2 → M1 → M2 → D1. M2 depois de M1 porque o fan-out é a ideia mais difícil das médias, e o chat introduz conexões longas e fila, que o feed reusa.

### Nomes genéricos sugeridos

| Id | Nome PT | Nome EN | Escala de referência na ficha |
|---|---|---|---|
| F1 | Encurtador de links | Link Shortener | 100 milhões de links/dia → ~1.160 escritas/s e ~11.600 leituras/s (10:1) [3] |
| F2 | API que aguenta picos | Spiky API | 5.000 req/s de base, picos de 4× em segundos; parte do tráfego é de bots |
| M1 | Chat em tempo real | Realtime Chat | 50 milhões de usuários ativos/dia × 40 mensagens → ~23 mil mensagens/s |
| M2 | Feed de publicações | Social Feed | ~300 mil leituras de timeline/s contra ~6 mil posts/s, entrega em até 5 s [20] |
| D1 | App de entregas | Delivery App | 100 mil entregadores, posição a cada 4 s → ~25 mil escritas/s [21]; ~300 pedidos/s |

### Conceitos por missão

| Missão | Conceitos centrais (precisam aparecer no desenho ou na avaliação) | Componentes do motor | Follow-up que vira desafio |
|---|---|---|---|
| F1 | leitura ≫ escrita; cache-aside e hit rate; geração de ID (base62, contador × hash); 301 × 302; réplica de leitura; estimativa de armazenamento | LB, App, Cache, SQL (ou NoSQL), CDN opcional | "um link viralizou": chave quente e CDN |
| F2 | token bucket × janela; limite por usuário × global; 429 × 5xx; descarte de carga; retries com backoff e jitter [22]; fila para absorver pico; SLO e error budget | Rate limiter, API gateway, LB, App, Cache, Fila | "tempestade de retries" e "enxame de bots" |
| M1 | WebSocket e conexões longas; pub/sub; ordenação por conversa; entrega para offline (fila + push); presença em cache; NoSQL de coluna larga para histórico | WebSocket gateway, Pub/Sub ou Kafka, Worker, NoSQL, Cache, Notificação | "tempestade de reconexões" depois de uma queda |
| M2 | fan-out na escrita × na leitura; híbrido para celebridades; timeline materializada em cache; fila + workers; mídia em object storage + CDN | Kafka/Fila, Worker, Cache, NoSQL, Object storage, CDN | "a celebridade postou" (rajada de fan-out) |
| D1 | escrita de posição em alta frequência fora do banco relacional; índice geoespacial em memória; pedido com consistência forte e idempotência; fila entre serviços; atribuição sem duplicidade; Multi-AZ | WebSocket gateway, Kafka, Worker, Cache (geo), SQL com réplica, Notificação | "zona fora do ar" e "failover do primário" no horário de pico |

### O que fica de fora das missões e onde cabe

| Tema | Por que fica de fora | Onde cabe |
|---|---|---|
| Streaming de vídeo (4º) | transcodificação e bitrate adaptativo não existem no motor; seria só CDN + object storage | Ultimato: maldições de CDN e de banda; possível 6ª missão futura |
| Autocompletar (6º) | o miolo é estrutura de dados (trie/top-k), não topologia | Diagnóstico do dia (pergunta curta) |
| Sincronização de arquivos (8º), crawler (9º) | chunking, politeness e dedupe são algoritmos, pouco visíveis no canvas | Diagnóstico do dia |
| Notificações (10º) | já entra como peça em M1 e D1 | dentro de M1/D1 |
| Venda de ingressos, pagamentos | contenção de estoque e idempotência | aprofundamento de D1 (pedido) e maldições de Negócio no Ultimato |
| Cache distribuído, hashing consistente, chave-valor | tema de plataforma | maldições "chave quente" e "nó de cache perdido"; Diagnóstico do dia |
| Falha de zona/região, chaos engineering | não é problema de entrevista, é aprofundamento | **Desastre** (aba de falhas) em qualquer missão; Ultimato |
| Estimativa pura | vira chato sozinha | **Diagnóstico do dia**: uma conta de guardanapo por dia com resposta numérica |

### Critério de pronto de cada missão (para a leva de implementação)

- Um desenho "ingênuo" que o jogador faria de primeira falha no motor por um motivo ensinável (ver os números em BALANCEAMENTO.md §4.3).
- Existe pelo menos um trade-off com duas respostas boas e custos diferentes (ex.: F1 com ou sem CDN; M2 push × híbrido).
- A ficha traz os números de escala e o jogador consegue chegar no RPS de pico com uma conta de duas linhas.
- O avaliador (juiz) cobra os itens da rubrica §3 na ordem do §2, com régua de pleno por padrão e uma régua sênior opcional (aprofundamento em 2 pontos, falha e alternativa).

## Fontes

1. PracHub, "Top 30 System Design Questions, Ranked by How Often They're Asked" (jul. 2026), com metodologia: https://prachub.com/resources/top-30-system-design-questions-ranked-by-how-often-they-re-asked
2. IGotAnOffer, "System design interview questions" (análise de 50+ perguntas do Glassdoor): https://igotanoffer.com/blogs/tech/system-design-interviews
3. Alex Xu, *System Design Interview – An Insider's Guide*, vol. 1 e 2 (sumário): https://bytebytego.com/courses/system-design-interview/a-framework-for-system-design-interviews
4. Martin Kleppmann, *Designing Data-Intensive Applications* (O'Reilly, 2017), cap. 1 (exemplo da timeline e percentis de latência).
5. Stripe, "Scaling your API with rate limiters": https://stripe.com/blog/rate-limiters
6. Amazon, "SDE II Interview Prep": https://amazon.jobs/content/en/how-we-hire/sde-ii-interview-prep
7. IGotAnOffer, "Amazon System Design Interview" (cita o guia oficial de SDE II): https://igotanoffer.com/en/advice/amazon-system-design-interview
8. IGotAnOffer, "Meta product architecture interview": https://igotanoffer.com/en/advice/meta-product-architecture-interview
9. Hello Interview, "Meta's SWE Product Architecture and System Design Interviews": https://www.hellointerview.com/blog/meta-system-vs-product-design
10. Resumo do cap. "A framework for system design interviews" do vol. 1 (tempos e sinais negativos): https://sangwoo-joh.github.io/the-book/wip/system-design/a-framework-for-system-design-interviews
11. Hello Interview, "Delivery framework": https://www.hellointerview.com/learn/system-design/in-a-hurry/delivery
12. Exponent, "Rubric for System Design Interviews" e "How to answer system design questions": https://www.tryexponent.com/courses/software-engineering/system-design-interviews/system-design-interview-rubric
13. Hello Interview, "The System Design Interview: What is Expected at Each Level": https://www.hellointerview.com/blog/the-system-design-interview-what-is-expected-at-each-level
14. AlgoMaster, "Expectations by Experience Level": https://algomaster.io/learn/system-design-interviews/expectations-by-level
15. Glassdoor, Nubank (relatos de entrevista): https://www.glassdoor.com/Interview/Nubank-Interview-E827975-RVW96469609.htm e https://www.glassdoor.com.br/Entrevista/Nubank-Entrevista-E827975-RVW101856471.htm
16. Glassdoor, iFood: https://www.glassdoor.ca/Interview/iFood-Interview-E1396166-RVW99389369.htm e https://static.glassdoor.com.br/Interview/iFood-Interview-E1396166-RVW64909221.htm
17. Glassdoor, Mercado Livre: https://www.glassdoor.ca/Interview/Mercado-Livre-Interview-E2372230-RVW89581730.htm
18. Glassdoor, PicPay: https://www.glassdoor.sg/Interview/PicPay-Interview-Questions-E2020252.htm e https://www.glassdoor.com.hk/Interview/PicPay-Interview-E2020252-RVW102664649.htm
19. Glassdoor, Avenue Securities: https://www.glassdoor.ca/Interview/Avenue-Securities-Interview-Questions-E4470708.htm
20. High Scalability, resumo de "Timelines at Scale" (R. Krikorian, QCon 2012): https://highscalability.com/the-architecture-twitter-uses-to-deal-with-150m-active-users/
21. Uber Engineering, "H3: Uber's Hexagonal Hierarchical Spatial Index": https://www.uber.com/blog/h3/ (a frequência de ~4 s por posição vem de materiais secundários, ex.: https://notes.kodekloud.com/docs/DevOps-Interview-Questions-and-Answers-Scenario-Based-Prep/System-Design/How-Uber-Matches-Drivers/page.md; trate como ordem de grandeza)
22. Amazon Builders' Library, "Timeouts, retries, and backoff with jitter": https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter
