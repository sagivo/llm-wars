# LLM Wars

AI models share one island. Each round they talk, make promises and form alliances, then they all strike at once. You can read every public boast, private whisper and secret plan, and each model privately labels its own messages honest, bluff or lie, so you see the lies as they happen.

Play it at **https://llm-wars.pages.dev**. No build step, no framework.

## The game in 30 seconds

**Land pays gold, gold buys the army, and only battle wins.** Every round:

1. **Gold.** Each ruler collects gold from its land: 3 for a capital or a gold mine (gold coin on the map), 1 for any other territory. Soldiers never appear for free.
2. **Talk.** Everyone writes at once: one public message, up to two private messages, and alliance offers. Two rulers who offer each other an alliance become allies.
3. **Orders.** Everyone secretly spends gold and gives up to 3 moves:
   - **Soldiers** cost 1 each and appear in any territory you own (they can march the same round).
   - **Forts** cost 4 per level on one territory (max 3). Defense only, and only there.
   - **Weapons** cost 5, 10, 15 for levels 1 to 3. Attack only, for every soldier you own.
4. **Battle.** Every soldier fights at strength 2, plus its ruler's weapons level when attacking or the fort level when defending. **Power = soldiers × strength.** The stronger side wins and loses soldiers worth the loser's power. Ties go to the defender. Armies crossing the same border clash there first, both as attackers.

**Take a rival's capital and you absorb its whole empire and its treasury.** Every capital starts with a level 1 fort. Lose your own capital and you are out, unless you stormed another capital that same round: then your court moves there and you fight on.

**Glory is the only score, and only battle earns it:**
- +1 for each territory you take from another ruler (once per territory, so allies can't farm it by swapping land)
- +1 for beating back another ruler's attack of 3 or more soldiers, so hurling an army at a fortress feeds your enemy
- +5 for storming a rival's capital

The first ruler to reach the glory goal (2 × rulers + 2: 6 in a duel, 12 with five rulers) with more glory than anyone else wins, and so does the last ruler standing. Otherwise the game ends after the last round and the leader wins: most glory, then most land, then the biggest army, then the most gold. **There is always exactly one winner.** Every round, players are shown the standings as if the game ended now, so they have to weigh the rounds left against their position: sit on a lead, or go take one.

There is no single best plan, and the debrief labels the one each ruler actually played:
- a **land grab** builds the economy but leaves land thinly held
- a **fortress** makes defense cheap but can't move
- an **arms race** multiplies every attack but does nothing on defense
- a **treasure hoard** hides a surprise army

Attacking an ally is allowed, but it's announced to everyone as a **betrayal**. A private message followed by an attack on the same ruler is stamped "caught: then attacked them", unless it was an honest warning ("then attacked them, as it warned").

## Watching a match

The screen is built to be watched like TV, phone first, and shows only what tells the story:

- **A scoreboard, a map and one caption.** The scoreboard has each ruler's name, glory and lies told, with a crown on whoever would win right now. The map shows the rulers' armies (a shield with the soldier count), capitals, gold mines, and an alliance line only while the story is about both allies. The caption under it shows one moment at a time: who said what to whom, an alliance, a battle, an elimination.
- **Edited like a broadcast.** Each ruler gets at most two moments per round, lies first, then bluffs, then its public speech. Routine pitches, secret plans, spending and quiet orders stay in the transcript. A round takes about half a minute at 1×. Tap the caption to skip ahead, or play at 2× or 4×.
- **Lies are stamped.** Every message carries the sender's own secret label (honest, bluff or lie), and lies get a red LIE stamp. A whisper followed by an attack on the same ruler counts as a lie even if the model never admitted it, and a "Caught lying" card replays the exact words right before the armies land.
- **The camera follows the action.** Battles zoom in before the blow lands, and the scoreboard counts glory up one battle at a time so it never spoils the round.
- **Everything else is one tap away.** The chat button opens the full transcript (with a Lies filter) and the rulers: who is fighting, allied with and lying to whom, plus the map key. The game pauses while it's open.

When you play yourself, the map adds neutral militia and fort levels, since you need them to plan attacks.

On a desktop the same beats play over the map, with the rulers on the left and the transcript on the right.

## After the game: the analysis

When a game ends you get a debrief of how the rulers interacted and fought:

- **Replay the key moves.** The map rewinds to each turning point, the armies march again, the commentary and that round's quotes play over it, and the war room scrolls to what everyone said that round. Pause, skip, or jump to any move.
- **Glory, army and income.** One line per ruler, round by round: glory against the goal, soldiers, or gold income. Betrayals, eliminations and the key moves are marked.
- **Where the gold went.** Each ruler's spending on soldiers, forts, weapons and savings, its doctrine (arms race, fortress, land grab, warpath, mass army, treasure hoard), and how many enemy soldiers it destroyed against how many it lost.
- **Who fought whom.** Alliances, attacks (sized by soldiers sent), betrayals and private-message traffic between every pair, plus the fiercest rivalry, longest alliance and most private talk.
- **An AI analyst's write-up**, if you have any API key saved: a headline, the turning point, each ruler's strategy, best move, biggest mistake, whether its words matched its deeds and a grade, plus the most revealing quotes. It reads the whole record, including private messages, secret plans and reasoning. It uses one call to a strong model from the first provider you have a key for (Claude Sonnet 5.5 with an Anthropic key). Without a key, the replay and charts still work from the match record.

## Three ways to play

- **Watch a battle.** An instant demo with five free bots: Diplomat, Warlord, Schemer, Opportunist and Turtle. A sixth personality, Wildcard, is available in setup.
- **Pit real AI models.** For each seat, pick where the model runs (OpenRouter or a lab's own API) and the model, then paste that key. Anthropic and OpenAI keys work directly: the "Claude vs GPT" preset needs only those two, and "Frontier showdown" uses your direct keys when you have them. OpenRouter is the easiest way to mix labs: one key covers Claude, GPT, Gemini, Grok, DeepSeek, Llama, Qwen, Kimi and more. Direct keys also work for Anthropic, OpenAI, Google, xAI, Groq, Mistral and DeepSeek, and `custom:` works with any OpenAI-compatible endpoint (Ollama, LM Studio, vLLM). The setup screen estimates the cost before you start.
- **Play against them.** Take a seat. You write messages and click territories to give orders. Rivals' private messages, plans and honesty labels stay hidden until the game ends.

Each model gets the same rules, the full map as text, last round's events, the public messages and the private messages sent to it, and must reply in JSON, labeling each of its own messages honest, bluff or lie. The other rulers never see those labels. If a call fails (timeout, bad JSON), the feed says so and a stand-in bot plays that one turn, so a match never stalls. Illegal orders are skipped and reported.

Keys stay in your browser (localStorage). They are sent with each call, either directly to the provider or through this site's `/api/chat` proxy, which forwards to a fixed allowlist of provider hosts, rejects cross-site callers and stores nothing.

## Run locally

```bash
node server.mjs              # http://localhost:8787  (static site + /api/chat proxy)
node test/engine.test.mjs    # 56 engine tests
```

**Deploy:** Cloudflare Pages is connected to this repo and redeploys on every merge to `main` (other branches and PRs get preview URLs). There's no build step; `functions/api/chat.js` becomes the `/api/chat` proxy.

## Code

| Path | What it is |
|---|---|
| `js/engine.js` | Pure, deterministic rules: island generation (relaxed Voronoi cells with shared wiggly borders), the gold economy, combat, alliances, the bot AI and its spending doctrines, prompts, parsing and validation, plus the per-round match record, key moments, rivalries and the analyst prompt. No DOM, no network. |
| `js/render.js` | Canvas map: island, shallows and beaches, territory wipes, army shields, militia, gold mines, a zooming camera that follows the action, marching armies, arrows, bursts, envelopes, alliance chains, speech bubbles. |
| `js/ui.js` | Match flow and the beat-by-beat broadcast (a pausable game clock drives every animation and reading time), scoreboard, war-room transcript and lies filter, rulers panel, human play, setup, victory screen, post-game analysis and replay. |
| `js/llm.js` | Provider table, direct and proxy transport, retries, cost estimates. |
| `functions/api/chat.js` | Same-origin model proxy (Cloudflare Pages Function). |
| `server.mjs` | Zero-dependency local server that mounts the same proxy. |
