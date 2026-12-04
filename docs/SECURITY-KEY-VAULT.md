# Como a chave de IA do jogador é protegida

O mentor aceita a chave da IA que o jogador assina. Essa chave vale dinheiro, então o desenho parte de uma pergunta: **se alguém conseguir rodar código malicioso na página do jogo, o que essa pessoa consegue fazer com a chave?** A resposta precisa ser "nada".

## O desenho

```
┌─ página do jogo (origem do site) ───────────────────────────────┐
│  monta o prompt, mostra a resposta                               │
│  guarda só o texto cifrado (localStorage)                        │
│        │ postMessage: prompt ▼          ▲ resposta / texto cifrado│
│  ┌─ cofre: <iframe sandbox="allow-scripts"> (origem opaca) ────┐ │
│  │  formulário da chave · chave só na memória                   │ │
│  │  CSP: só fala com os provedores de IA                        │ │
│  └───────────────────────────────┬──────────────────────────────┘ │
└──────────────────────────────────┼────────────────────────────────┘
                                   ▼ HTTPS, sem cookie, sem referrer
                        api do provedor escolhido
```

1. **Isolamento.** O formulário e a chave vivem em `vault.html`, carregado num iframe com `sandbox="allow-scripts"` e sem `allow-same-origin`. O navegador dá a esse quadro uma origem opaca: a página do jogo não consegue ler o DOM, as variáveis nem a memória dele, e ele não tem acesso a cookies ou ao storage do site. O cabeçalho CSP do próprio `vault.html` repete o `sandbox`, então abrir o arquivo direto também cai na origem opaca.
2. **Sem saída.** O CSP do cofre é `default-src 'none'` com `connect-src` listando só os provedores (`providers.ts` e o CSP são conferidos um contra o outro num teste). Mesmo código injetado dentro do cofre não consegue mandar a chave pra outro lugar: `fetch`, imagem, formulário e navegação por `<base>` estão bloqueados. Por isso não existe "URL base personalizada": o único destino livre é `http://localhost`, pra modelo local.
3. **Direto pro provedor.** A requisição sai do navegador com `credentials: 'omit'`, `referrerPolicy: 'no-referrer'`, `cache: 'no-store'` e `redirect: 'error'`. A chave nunca passa pelo servidor do System Design Quest, nunca entra em URL e nunca é logada.
4. **Em repouso.** Por padrão a chave fica só na memória do cofre e some ao fechar a aba. Com "lembrar", o cofre cifra a configuração com AES-256-GCM, usando uma chave derivada da senha do jogador com PBKDF2-SHA-256 (600 mil iterações, sal de 16 bytes e nonce de 12 bytes novos a cada gravação). O que a página guarda é só o texto cifrado; a senha nunca é armazenada. Blob adulterado ou com parâmetros fracos é recusado.
5. **Protocolo estreito.** A página só pode pedir duas coisas ao cofre: `init` e `ask(prompt)`. O cofre responde com o texto do modelo, o estado (ativo ou travado, provedor, modelo) e o texto cifrado. Não existe mensagem que devolva a chave. Cada lado confere `event.source`; o cofre também confere a origem do site.
6. **A página em volta.** O site inteiro tem CSP (`script-src 'self'`, sem script inline, `frame-ancestors 'none'`, `object-src 'none'`), HSTS, `nosniff` e `Referrer-Policy: no-referrer`. Os pontos que montavam HTML com dado vindo de fora (nome no ranking, título da sessão) passaram a usar `textContent`.

## Criptografia pós-quântica

Não se aplica a troca de chaves aqui: quem negocia o TLS é o navegador com o provedor. O que guardamos em repouso usa AES-256, que é simétrico e continua seguro contra computador quântico (o melhor ataque conhecido, Grover, reduz a força efetiva a 128 bits).

## O que isso não cobre

- **Máquina comprometida.** Vírus, keylogger ou extensão maliciosa com permissão de ler todas as páginas enxergam o que o jogador digita. Nenhum site consegue impedir isso.
- **Página falsa.** Se um atacante conseguisse trocar o conteúdo servido pelo domínio (conta de deploy invadida), poderia servir um cofre falso. O CSP e a revisão de código reduzem a chance de injeção, mas não substituem a segurança da conta de deploy.
- **Senha fraca.** O texto cifrado fica no navegador; uma senha curta pode ser quebrada por força bruta por quem copiar esse texto. Por isso o mínimo é de 10 caracteres e o KDF é lento.
- **Strings em JavaScript não podem ser zeradas.** A chave some com a aba, mas pode ficar na memória do processo até lá.

Recomendação pro jogador (está escrita no próprio cofre): criar uma chave só pra cá, com limite de gasto, e revogar quando quiser.

## Como isso é verificado

- `client/src/mentor/byok/byok.test.ts`: destinos permitidos x CSP, chave fora de URL, opções do `fetch`, cifra, sal e nonce novos, adulteração, blob inválido.
- `e2e/key-vault.spec.ts`, num Chromium de verdade: a página não lê o quadro, a chave não aparece em storage nem no HTML, a requisição sai com `Origin: null`, o cofre não consegue falar com um host fora da lista, e "lembrar" grava só texto cifrado e exige a senha pra voltar.
