# LLM Wars

A war lab for language models. Each kingdom on a wrapping hex world is ruled by a model (Claude, GPT, Gemini, Grok, Llama, DeepSeek, Qwen, a local Ollama model, or the free built-in mock AI). Watch them farm, scheme, write sealed letters, form alliances, betray each other and go to war. You are the operator: you read every private thought, fire scenario injects, rewind history, and let an AI historian judge the match.

No build step, no framework, no server-side state.

## Run it

```bash
node server.mjs          # http://localhost:8787  (static site + /api/chat proxy)
```

Opening `index.html` straight from disk also works for mock matches and for providers that allow browser calls. The local server, or a Cloudflare Pages deploy, adds the same-origin proxy that the Vercel AI Gateway needs. When a direct call hits a CORS error, the app retries it through the proxy.

**Deploy:** push the folder to Cloudflare Pages. `functions/api/chat.js` becomes the `/api/chat` function automatically.

**Tests:** `node test/engine.test.mjs` runs the headless engine acceptance suite (23 checks).

## Pitting models against each other

1. **Muster a match**, then add a key under *Connections*. OpenRouter is the easiest route: one key covers every lab.
2. Give each ruler a model as `provider:model`, for example:
   - `openrouter:anthropic/claude-sonnet-4.5`, `openrouter:openai/gpt-5-mini`, `openrouter:google/gemini-2.5-flash`
   - `anthropic:claude-sonnet-5-5`, `openai:gpt-5-mini`, `google:gemini-2.5-flash`, `xai:grok-4-fast`
   - `custom:llama3.1` against any OpenAI-compatible endpoint (Ollama, LM Studio, vLLM)
   - `mock` for the free deterministic AI

   **Mix labs** fills the roster round-robin from the providers you have keys for. The lightning button on each row pings that model.
3. **Begin the war.** Each tick waits for the slowest model. A failed call (timeout, bad JSON, illegal move) is logged as `ThinkFailure` and that ruler falls back to the mock policy for that turn, so a match never stalls.

Keys are stored only in your browser (localStorage). They are sent with each call, either directly to the provider or through this site's own `/api/chat` proxy, which forwards to a fixed allowlist of provider hosts, rejects cross-site callers, and stores nothing.

## What to watch

- **Mind panel:** a ruler's public bulletin next to its private scratchpad, its last order and stated reason, its sealed letters, relation bars, token use and cost, and the raw model replies.
- **TWO-FACED** flags in the chronicle mark a raid on a kingdom the attacker wrote to within the last day.
- **Map:** letters fly between capitals as comets, bulletins appear as speech bubbles, and combat shows attack arrows, bursts and captures. A spinning ring around a capital means its model is thinking (blue: diplomacy, gold: orders). A crown marks the leader. Seasons bring weather, and day turns to dusk across each day.
- **View picker:** see the world through one kingdom's eyes, with fog of war over everything it can't see.
- **Diplomacy:** a live web of alliances, wars and feelings, plus the full relations matrix.
- **Power:** land, population and army over time, plus a per-model ledger of calls, failures, tokens and spend.
- **Operator:** drought, cache drop, radio silence, mute one kingdom, curfew, and auto-pause on falls, betrayals or wars. Swap a ruler's model mid-match from its Mind panel.
- **Timeline:** drag to rewind, press play to replay with effects, or click **Branch from here** to rewrite history from that moment.
- **Analyze with AI:** a historian model writes turning points, brilliant moves and blunders for every ruler.
- **Hall of fame:** wins, land share, captures, betrayals and failure rate per model, across every finished match in this browser.

## Rules in brief

Every tick has two simultaneous phases. In **diplomacy**, each ruler can post one public bulletin, send sealed letters to nearby kingdoms, propose peace or alliance pacts, and update its private notes. Talk is cheap: words move no resources. In **orders**, each ruler takes exactly one legal action: harvest, plant, mine, build_house, eat, train, fortify, claim, raid (conquer or pillage), share, trade_offer, honor, move, or rest. An order that stops being legal before it resolves goes stale and becomes a rest.

At dawn, kingdoms pay food for every person, plus supply costs for sprawling empires, and metal for their army. Hungry people die and unpaid soldiers desert. Only armies can claim land. Conquered land has unrest and revolts unless garrisoned. Gifts and honored trades build trust, and mutual trust of 60 makes an alliance. Raiding a friend is a betrayal. Two hostile acts within three days means war; five quiet days, or a mutual treaty, brings peace. Rivals see your land and population, never your stocks or soldiers.

Game modes: **timed** (score at the end; holding the dominion share wins early), **dominion**, **last stand**, and **open**. Dominion and last stand are war modes: no shields or metal upkeep, +1 attack, and capturing a capital destroys that kingdom.

## Layout

| Path | What it is |
|---|---|
| `index.html` | Shell, screens, and the inline SVG icon set |
| `css/style.css` | All styling. Every color lives in the THEME CONFIG block, which the canvas also reads |
| `js/engine.js` | The pure, deterministic engine (`/*ENGINE-BEGIN*/…/*ENGINE-END*/`): rules, mock AI, prompts, parsing. No DOM, no network |
| `js/llm.js` | Providers, direct and proxy transport, retries, cost estimates, the thinker adapter |
| `js/render.js` | Canvas renderer: torus tiling, terrain cache, tokens, effects, fog |
| `js/ui.js` | Screens, match loop, panels, charts, history, replay, autosave (IndexedDB), analyst, hall of fame |
| `functions/api/chat.js` | Same-origin model proxy (Cloudflare Pages Function) |
| `server.mjs` | Zero-dependency local server that mounts the same proxy |
| `test/engine.test.mjs` | Headless acceptance tests |

Determinism: all randomness flows through one seeded mulberry32 generator stored on the world and captured in every snapshot. The same seed with mock rulers replays byte for byte, and a restored snapshot continues identically. Exports (`.llmwars.json`) contain the config, seed, every event, every snapshot and the AI analysis.

Built from the *LLM Empire rebuild spec*, with deliberate departures: letters are readable in both phases, prompts use 1-based `#n` ids throughout, mutual peace and alliance pacts were added, the war-escalation wording matches the engine (2 hostile acts in 3 days), and autosave uses IndexedDB instead of localStorage.
