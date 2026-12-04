# Feature: own-model-mentor

## Problem

The mentor only used the project's server key (or a deterministic mock when there is none). Players who already pay for an AI could not bring it into the game to discuss their design.

## Acceptance criteria

- **OM-01** The mentor panel lets the player pick a provider (Anthropic, OpenAI, Gemini, OpenRouter, Groq, Mistral, DeepSeek or a local OpenAI-compatible server), a model and an API key.
- **OM-02** The key is typed into and kept by a sandboxed iframe with an opaque origin (`vault.html`). The game page can ask the vault to run a prompt but has no message, DOM or storage path to the key.
- **OM-03** The vault page's CSP only allows connections to the listed providers; there is no custom base URL. Requests carry no cookies or referrer and never go through the System Design Quest server.
- **OM-04** By default the key lives only in the vault's memory. "Remember" encrypts it with AES-256-GCM under a PBKDF2-SHA-256 (600k iterations) key derived from a passphrase of at least 10 characters; the page stores only the ciphertext.
- **OM-05** With a key active, the mentor actions and a free-form question use the player's model. The prompt carries the graph, the deterministic findings and the simulated numbers and asks the model to coach rather than hand over a solution.
- **OM-06** Provider errors are shown with the provider's message; nothing falls back silently.
- **OM-07** The site ships a Content-Security-Policy, HSTS and no-referrer; values from other players are never inserted as HTML.

Threat model and limits: `docs/SECURITY-KEY-VAULT.md`.
