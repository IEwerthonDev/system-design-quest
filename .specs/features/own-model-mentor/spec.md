# Feature: own-model-mentor

## Problem

The mentor only used the project's server key (or a deterministic mock when there is none). Players who already pay for an AI could not bring it into the game to discuss their design.

## Acceptance criteria

- **OM-01** The mentor panel lets the player pick a provider (Anthropic, OpenAI, Gemini or any OpenAI-compatible endpoint such as OpenRouter, Groq or a local Ollama), a model and an API key.
- **OM-02** The key never reaches the System Design Quest server: requests go from the browser straight to the provider, without cookies or referrer.
- **OM-03** By default the key lives only in session storage. "Remember" stores it encrypted with a non-extractable AES-GCM key kept in IndexedDB. "Remove key" deletes it.
- **OM-04** OpenAI-compatible base URLs must be https, except localhost.
- **OM-05** With a key saved, the mentor actions and a free-form question use the player's model. The prompt carries the graph, the deterministic findings and the simulated numbers (utilization, dropped RPS, queue lag, read/write latency, cost) and asks the model to coach rather than hand over a solution.
- **OM-06** Provider errors are shown with the provider's message; nothing falls back silently.
