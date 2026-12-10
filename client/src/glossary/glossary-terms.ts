import type { ComponentType, Locale, V2MissionId } from '@sdq/shared';

/** One glossary entry: the term (jargon stays as the industry says it) and a short explanation per language. */
export interface GlossaryEntry {
  id: string;
  term: Record<Locale, string>;
  explanation: Record<Locale, string>;
  /** The Grimório rune this term names; the glossary links to its sheet (AD-100). */
  rune?: ComponentType;
}

const g = (id: string, termPt: string, termEn: string, pt: string, en: string, rune?: ComponentType): GlossaryEntry => ({
  id,
  term: { 'pt-BR': termPt, en: termEn },
  explanation: { 'pt-BR': pt, en },
  ...(rune ? { rune } : {}),
});

/** Terms each mission leans on, in the order the mission meets them. Plain data, reused outside the panel. */
export const MISSION_GLOSSARY: Record<V2MissionId, readonly GlossaryEntry[]> = {
  'url-shortener': [
    g('read-heavy', 'Read-heavy', 'Read-heavy', 'Muito mais leituras que escritas (aqui, 10 para 1). Otimize primeiro o caminho de leitura.', 'Far more reads than writes (here, 10 to 1). Optimise the read path first.'),
    g('base62', 'Base62', 'Base62', 'Escreve um número com 0–9, a–z e A–Z. Sete caracteres cobrem cerca de 3,5 trilhões de códigos.', 'Writes a number with 0–9, a–z and A–Z. Seven characters cover about 3.5 trillion codes.'),
    g('cache-aside', 'Cache-aside', 'Cache-aside', 'O app olha o cache primeiro; se não achar, lê do banco e guarda no cache para a próxima vez.', 'The app checks the cache first; on a miss it reads the database and stores the answer for next time.'),
    g('hit-rate', 'Hit rate', 'Hit rate', 'Fração das leituras que o cache responde sozinho. A 90\u00a0%, só 1 em 10 chega ao banco.', 'Share of reads the cache answers on its own. At 90\u00a0%, only 1 in 10 reaches the database.'),
    g('key-value', 'Key-value', 'Key-value', 'Banco que busca por chave exata, como código curto → endereço. Rápido e fácil de particionar.', 'A store that looks up an exact key, like short code → address. Fast and easy to partition.'),
    g('redirect', '301 × 302', '301 vs 302', '301 é permanente e o navegador guarda; 302 é temporário e todo clique passa por você (e pode ser contado).', '301 is permanent and the browser caches it; 302 is temporary, so every click goes through you (and can be counted).'),
    g('sharding', 'Sharding', 'Sharding', 'Dividir os dados entre vários bancos por chave. 90 TB não cabem num só.', 'Splitting data across several databases by key. 90 TB do not fit in one.'),
  ],
  'rate-limiter': [
    g('rate-limit', 'Rate limiting', 'Rate limiting', 'Limitar quantas requisições cada chave (usuário, IP) faz por segundo, para o abuso não derrubar os honestos.', 'Capping how many requests each key (user, IP) makes per second, so abuse does not knock out honest users.', 'rate_limiter'),
    g('token-bucket', 'Token bucket', 'Token bucket', 'Um balde enche de fichas num ritmo fixo e cada requisição gasta uma. Aceita rajadas curtas até o balde esvaziar.', 'A bucket refills with tokens at a fixed rate and each request spends one. Short bursts pass until it runs dry.'),
    g('windows', 'Janela fixa × deslizante', 'Fixed vs sliding window', 'A fixa zera no minuto cheio e deixa passar o dobro na virada; a deslizante olha sempre os últimos 60 s.', 'The fixed one resets on the minute and lets double through at the turn; the sliding one always looks at the last 60 s.'),
    g('atomic-counter', 'Contador atômico', 'Atomic counter', 'Incrementar e ler numa operação só (INCR). Ler e depois escrever deixa dois servidores passarem do limite juntos.', 'Increment and read in one step (INCR). Reading then writing lets two servers go over the limit together.'),
    g('http-429', 'HTTP 429', 'HTTP 429', '"Calma, tente depois." Diz ao cliente que ele passou do limite, sem parecer erro do servidor.', '"Slow down, try later." Tells the client it went over the limit without looking like a server error.'),
    g('fail-open', 'Fail open × fail closed', 'Fail open vs fail closed', 'Se o contador cai: abrir deixa todo mundo passar (inclusive o abuso); fechar barra todo mundo.', 'If the counter is down: open lets everyone through (abuse included); closed blocks everyone.'),
    g('backoff', 'Backoff com jitter', 'Backoff with jitter', 'Esperar cada vez mais entre tentativas, com um sorteio, para os clientes não voltarem todos no mesmo instante.', 'Waiting longer between each retry, with a random spread, so clients do not all come back at once.'),
  ],
  'chat-system': [
    g('websocket', 'WebSocket', 'WebSocket', 'Conexão que fica aberta e deixa o servidor empurrar a mensagem na hora, sem o app perguntar de tempos em tempos.', 'A connection that stays open so the server can push a message right away, without the app polling.', 'websocket_gateway'),
    g('pub-sub', 'Pub/Sub', 'Pub/Sub', 'Quem publica num canal não sabe quem escuta. É assim que a mensagem acha o gateway onde o outro usuário está.', 'Whoever publishes to a channel does not know who listens. That is how a message finds the gateway the other user is on.', 'pub_sub'),
    g('presence', 'Presença', 'Presence', '"Online" é um heartbeat com validade curta no cache. Se o batimento para, a chave expira e a pessoa aparece offline.', '"Online" is a heartbeat with a short expiry in the cache. When it stops, the key expires and the person shows offline.'),
    g('at-least-once', 'Pelo menos uma vez', 'At least once', 'A mensagem pode chegar repetida, nunca sumir. O ID da mensagem deixa o app descartar a cópia.', 'A message may arrive twice but never vanish. The message ID lets the app drop the copy.'),
    g('ordering', 'Ordem por conversa', 'Per-conversation ordering', 'Garantir a ordem dentro de cada conversa é barato; uma ordem global para o sistema todo não escala.', 'Keeping order inside each conversation is cheap; a global order for the whole system does not scale.'),
    g('wide-column', 'Wide-column', 'Wide-column', 'Banco que guarda muitas linhas por chave em ordem, bom para histórico de conversa lido por trechos.', 'A store that keeps many rows per key in order, good for chat history read in slices.'),
  ],
  'news-feed': [
    g('fan-out-write', 'Fan-out on write', 'Fan-out on write', 'Ao publicar, copiar o ID do post para a timeline de cada seguidor. Abrir fica barato; publicar custa.', 'On post, copy its ID into every follower\'s timeline. Opening is cheap; posting costs.'),
    g('fan-out-read', 'Fan-out on read', 'Fan-out on read', 'Montar a timeline na hora de abrir, juntando os posts de quem a pessoa segue. Publicar é barato; abrir custa.', 'Build the timeline when it opens, gathering posts from everyone followed. Posting is cheap; opening costs.'),
    g('hybrid', 'Modelo híbrido', 'Hybrid model', 'Fan-out on write para a maioria e on read para contas gigantes, que travariam a fila com milhões de cópias.', 'Fan-out on write for most accounts and on read for giant ones, which would jam the queue with millions of copies.'),
    g('timeline-cache', 'Timeline no cache', 'Cached timeline', 'Cada timeline é uma lista de IDs no cache; o conteúdo do post vem à parte, uma vez só.', 'Each timeline is a list of IDs in the cache; the post content is fetched separately, once.'),
    g('consumer-lag', 'Atraso da fila', 'Consumer lag', 'Quanto tempo uma mensagem espera até um worker pegar. Se cresce sem parar, faltam workers.', 'How long a message waits before a worker takes it. If it keeps growing, you need more workers.'),
    g('cursor', 'Paginação por cursor', 'Cursor pagination', '"Me dá os próximos depois deste ID." Não pula nem repete post quando chega coisa nova no topo.', '"Give me the next ones after this ID." It neither skips nor repeats posts when new ones land on top.'),
  ],
  'delivery-app': [
    g('geo-index', 'Índice geográfico', 'Geo index', 'Guarda posições por região (geohash) para achar quem está a 2 km sem varrer a tabela inteira.', 'Stores positions by area (geohash) to find who is within 2 km without scanning the whole table.'),
    g('hot-writes', 'Escrita quente', 'Hot writes', 'Posição de entregador muda a cada poucos segundos. Vai para memória, não para o banco relacional.', 'A driver\'s position changes every few seconds. It goes to memory, not the relational database.'),
    g('idempotency', 'Idempotência (Idempotency-Key)', 'Idempotency (Idempotency-Key)', 'A cobrança leva uma chave (o ID do pedido); a mesma chave devolve a resposta salva em vez de cobrar de novo. Retry e reentrega repetem; a chave segura.', 'A charge carries a key (the order ID); the same key returns the saved response instead of charging again. Retries and redeliveries repeat; the key holds.'),
    g('dlq', 'Fila de erro (DLQ)', 'Dead-letter queue', 'O que falhou depois de algumas tentativas vai para uma fila à parte, para ninguém perder o pedido. Não evita cobrar 2 vezes.', 'What still fails after a few retries goes to a separate queue, so no order is lost. It does not stop a double charge.'),
    g('assignment-lock', 'Atribuição com trava', 'Locked assignment', 'Marcar "pedido X é do entregador Y" só se ainda estiver livre (compare-and-set). Evita dois no mesmo pedido.', 'Mark "order X belongs to driver Y" only if it is still free (compare-and-set). Stops two drivers on one order.'),
    g('outbox', 'Outbox / CDC', 'Outbox / CDC', 'Pedido e evento gravados na mesma transação; um relay lê o log do banco e publica. Sem dual write, nada some.', 'Order and event written in the same transaction; a relay reads the database log and publishes. No dual write, nothing lost.', 'outbox_relay'),
    g('db-per-service', 'Banco por serviço', 'Database per service', 'Pagamentos com banco próprio: um pico em pedidos não trava o dinheiro, e vice-versa.', 'Payments get their own database: a spike in orders does not lock up the money, and the other way round.'),
    g('failover', 'Failover', 'Failover', 'Quando o primário cai, uma réplica assume. Enquanto isso, escritas esperam ou falham.', 'When the primary falls, a replica takes over. Meanwhile, writes wait or fail.'),
  ],
};

export function missionGlossary(id: string): readonly GlossaryEntry[] {
  return (MISSION_GLOSSARY as Record<string, readonly GlossaryEntry[]>)[id] ?? [];
}

const BY_ID: ReadonlyMap<string, GlossaryEntry> = new Map(Object.values(MISSION_GLOSSARY).flat().map((e) => [e.id, e]));

/** A glossary entry by id, whatever mission it belongs to. */
export function glossaryEntry(id: string): GlossaryEntry | undefined {
  return BY_ID.get(id);
}
