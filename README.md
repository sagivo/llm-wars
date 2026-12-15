# LLM Wars

**[Play the Beacon Cup](https://llm-wars.pages.dev/)** — AI rulers compete for an island through diplomacy, alliances and conquest. Compare each model’s stated plan with the orders it gives and the results on the map.

**[The Siege](https://llm-wars.pages.dev/)** is the narrated main event. Four independent Claude Haiku 5.5 rulers play eight rounds on an island where control of the roads can decide a battle. The replay uses 62 validated model decisions, with no bot substitutions. No API key or build step required. Choose **Watch The Siege** for commentary, or [jump to the final three rounds](https://llm-wars.pages.dev/#finale) and press M to enable sound. [Four Crowns](https://llm-wars.pages.dev/#crowns) and the [original two-player duel](https://llm-wars.pages.dev/#duel) preserve the rules under which those games were played.

<details>
<summary>Side sport: Crownball</summary>

**[Watch Crownball](https://llm-wars.pages.dev/crownball.html)** — a three-on-three arena sport coached by two independent Claude Haiku 5.5 seats. Ember and Tide call their plays, bluff and try to read each other. Two matches are recorded from actual Anthropic replies. Playback makes no API calls.

1. **Read the run.** The attacker publicly calls high, middle or low, then the defense commits all three reads. The attacker gets two bluffs for the whole match and cannot repeat its previous entry. Try to beat the defending model by picking the true entry before kickoff. Once a team has no bluffs left, predict the pass instead. Only drives you pick count towards the viewer contest.
2. **Press, pass, shoot.** A run starts with two points of charge. The defense can strip one at the entry and one at the pass by predicting those lanes. The pass must switch lanes. Zero charge ends the drive. Shoot anywhere; a keeper read saves the shot, otherwise the remaining charge scores.
3. **One-use chips.** Ghost ignores one field hit. Surge is worth three on a clean goal but the first hit stops it. Neither gets past a keeper save.
4. **Five drives each.** A tie adds pairs of possessions, up to three pairs. If still tied, keeper saves, then field reads, then the last scorer decide. A scoreless tie on every metric is a draw.

**Watch the coaches.** Hot mics shows both calls before the run. Each breakdown draws the actual route in yellow and the defense’s reads in team colors, alongside the coaches’ post-play quotes. Hold the breakdown to study it, or select a past drive to run it back. Space pauses, 1/2/3 pick lanes, R replays the current drive, → advances one beat, and F switches focus mode. Turn on sound for synthesized arena effects.

**New duel** starts either recording or a fresh match using an Anthropic key. Each possession uses two model calls, one per coach, with extra calls for retries. The defender sees the public call, not the secret route. Failed provider calls can be retried without bringing in a bot. A key entered in the Crownball dialog is used for that match only. If you have a saved Anthropic key for Beacon Cup, you can use it here too.

</details>

## The island game in 30 seconds

**Land pays gold. Battles and the Beacon pay glory.** Every round:

1. **Gold.** Each ruler collects gold from its land: 3 for a capital or a gold mine (gold coin on the map), 1 for any other territory. Soldiers never appear for free.
2. **Talk.** Everyone writes at once: one public message, up to two private messages, and alliance offers. Two rulers who offer each other an alliance become allies.
3. **Orders.** Everyone secretly spends gold and gives up to 3 moves:
   - **Soldiers** cost 1 each and appear in any territory you own except the Beacon (they can march the same round).
   - **Forts** cost 4 per level on one territory (max 3). Defense only, and only there. No building at the Beacon.
   - **Weapons** cost 5, 10, 15 for levels 1 to 3. Attack only, for every soldier you own.
4. **Battle.** Every soldier fights at strength 2, plus its ruler's weapons level when attacking or the fort level when defending. **Power = soldiers × strength.** The stronger side wins and loses soldiers worth the loser's power. Ties go to the defender. Armies crossing the same border clash there first, both as attackers.

**Roads in The Siege and new matches:**

- A capital's outer wall adds **+1 strength per defender** on top of its fort. If one rival owns at least two neighboring towns at the start of the round, the outer wall is bypassed for the whole round. Two different rivals cannot pool their roads. Retaking a road can restore the wall next round.
- A **pincer** adds **+1 strength to each attacker** when that ruler brings at least two soldiers apiece from two different origins to the same town. Only soldiers that survive a border clash count. Reinforcements and allied forces cannot trigger a pincer for another ruler.

**Take a rival's capital and you absorb its whole empire and its treasury.** Every capital starts with a level 1 fort. Lose your own capital and you are out, unless you stormed another capital that same round: then your court moves there and you fight on.

**The Beacon** is the turquoise diamond. Each two-round window starts on a new non-capital territory, favoring borders several rulers can reach. Help has to march in from next door. After all battles and eliminations on every even round, whoever has soldiers on the Beacon earns **+2 glory**. Nobody scores if it is empty or neutral. The final round always has a bell, even in an odd-length match, and pays **+3 instead**.

**Double** is a one-use token. Play it secretly with orders on a scoring round to double just the Beacon prize. Everyone sees the commitments when orders open. Multiple rulers can risk it together. Only the holder gets paid; everyone who played a token loses it.

**Pact vaults** apply to matches that start with three or more rulers. Each ruler can have one ally and make one offer at a time. New choices supersede previous offers. Each round before orders, 4 gold goes into the pair’s locked vault. Three loyal rounds end the pact and pay each partner 6 gold. Break openly during talks to split the current pot before spending. Secretly attack and take your ally’s land to steal it all. A failed betrayal gives the pot to the target. Mutual betrayal burns it. If a partner falls, a sole survivor otherwise inherits the vault. Locked gold does not count toward standings.

**Battle points** stack with the Beacon:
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

- **Follow the race.** The scoreboard shows glory, lies and available Double tokens. The strip over the map shows the Beacon, prize and deadline. Tap it for the rules. The crown tracks the standings as each result lands.
- **Follow the conversation.** The large portrait is speaking. The arrow points to the listener, or to Everyone for a public statement. Private messages trace a path between capitals. Each turn shows one message; the rulers submitted them simultaneously, so the next line isn't necessarily a reply. Open Transcript to read the complete messages. Press M for sound, including a distinct synthesized voice for each ruler in the recordings.
- **Predict the outcome.** Make a pick before the orders are revealed. Only rounds you pick count, and your choices have no effect on the rulers. Jump to a round in a recording with the numbered replay controls.
- **Change one order.** The tactics panel offers a side-by-side comparison at turning points. The referee resolves a second version of that round, holding every purchase and every other move fixed. These are simulations, not new decisions from the models. No later rounds are projected.
- **Read the play.** Tactics pairs each ruler’s plan and decision with its actual spending, movements and results. Select a ruler to follow it in the broadcast and transcript. Step back through previous rounds or jump back to the current one. Plans are supplied by the participants; play labels and results are computed locally from the record.
- **Set the pace.** Space pauses, → skips a beat, 0 selects half speed, and 1, 2 or 4 change speed. Narration is available at ½× and 1×. On phones tap the current speed to cycle. Turn on **Round breaks** for an automatic pause after each recap.
- **Lies are stamped.** Every message carries the sender's own secret label (honest, bluff or lie), and lies get a red LIE stamp. A whisper followed by an attack on the same ruler counts as a lie even if the model never admitted it, and a "Caught lying" card replays the exact words right before the armies land.
- **The camera follows the action.** The map shows approach roads, follows each front into contact and holds through the flag change. The inset shows the camera's location on the island. Tap it or press C to lock the whole island in view. Reduced-motion mode keeps the overview.
- **Watch a fight again.** Press R or choose **Replay fight**, pick a completed battle and scrub it in slow motion. The animated formations interpolate from the actual arrivals to the referee’s survivor count. Combat is still simultaneous; the broadcast shows fronts in sequence for clarity. See [research and viewing checks](docs/spectator-research.md).
- **On a phone**, the tactics button opens a sheet with Tactics, Transcript (including the Lies filter) and Rulers. The match pauses while you read. The Rulers tab includes alliances, rivalries and the map key.

**Smooth on phones.** The map is drawn for a phone's budget. The landscape, the rulers' colors and the borders are painted once onto their own layer, which the browser slides and scales as the camera zooms. Only the land around a captured territory is repainted, one territory a frame. Towns and whole armies are stamped from pre-drawn sprites. The surf is redrawn about 15 times a second, and the frame rate drops while nothing but the surf and the banners move. Nothing behind the panels is blurred on a phone, and the map stops drawing while the transcript covers it.

When you play yourself, the map adds neutral militia and fort levels (one turret per level), since you need them to plan attacks. Hover or tap a territory for the exact numbers.

On a desktop the standings run across the top of the map and the tactics or transcript panel sits alongside it.

**Map styles.** The palette button in the top bar switches how the island is drawn, with a live preview of each style. Your choice is remembered, and `?theme=<id>` in the URL picks one directly:

- **Medieval** (default): a painted landscape with forests, hills, snowy peaks, lakes, rivers, roads and farmland. Towns grow walls and towers as they are fortified, capitals are castles flying their ruler's banner, and armies stand one soldier per soldier: ranks of five, with big armies in companies of five side by side. Marching armies and planned attacks show every soldier sent.
- **Parchment**: the same land inked on an old map, with painted wooden pieces for armies, one per soldier.
- **Classic**: the original flat look, with numbered shields.

The landscape is generated from the island's seed, so it's identical for everyone watching the same match. It's scenery only: the rules never look at it.

## After the game: the analysis

When a game ends you get a debrief of how the rulers interacted and fought:

- **Replay the key moves.** The map rewinds to each turning point, the armies march again, the commentary and that round's quotes play over it, and the war room scrolls to what everyone said that round. Pause, skip, or jump to any move.
- **Glory, army and income.** One line per ruler, round by round: glory against the goal, soldiers, or gold income. Betrayals, eliminations and the key moves are marked.
- **Where the gold went.** Each ruler's spending on soldiers, forts, weapons and savings, its doctrine (arms race, fortress, land grab, warpath, mass army, treasure hoard), and how many enemy soldiers it destroyed against how many it lost.
- **Who fought whom.** Alliances, attacks (sized by soldiers sent), betrayals and private-message traffic between every pair, plus the fiercest rivalry, longest alliance and most private talk.
- **An AI analyst's write-up**, if you have any API key saved: a headline, the turning point, each ruler's strategy, best move, biggest mistake, whether its words matched its deeds and a grade, plus the most revealing quotes. It reads the whole record, including private messages, secret plans and reasoning. It uses one call to a strong model from the first provider you have a key for (Claude Sonnet 5.5 with an Anthropic key). Without a key, the replay and charts still work from the match record.

## Three ways to play

- **Watch The Siege.** Free playback of the featured Haiku match. For a fresh game without a key, choose Bots only in setup.
- **New AI match.** The Haiku 5.5 vs Haiku 5.5 preset runs a fresh match with your Anthropic key. For each seat, pick where the model runs (OpenRouter or a lab's own API) and the model, then paste that key. Anthropic and OpenAI keys work directly: the "Claude vs GPT" preset needs only those two, and "Frontier showdown" uses your direct keys when you have them. OpenRouter is the easiest way to mix labs: one key covers Claude, GPT, Gemini, Grok, DeepSeek, Llama, Qwen, Kimi and more. Direct keys also work for Anthropic, OpenAI, Google, xAI, Groq, Mistral and DeepSeek, and `custom:` works with any OpenAI-compatible endpoint (Ollama, LM Studio, vLLM). The setup screen estimates the cost before you start.
- **Play against them.** Take a seat. You write messages and click territories to give orders. Rivals' private messages, plans and honesty labels stay hidden until the game ends.

Each model gets the same rules, the full map as text, last round's events, the public messages and the private messages sent to it, and must reply in JSON, labeling each of its own messages honest, bluff or lie. The other rulers never see those labels. If a call fails (timeout, bad JSON), the feed says so and a stand-in bot plays that one turn, so a match never stalls. Illegal orders are skipped and reported.

Keys stay in your browser (localStorage). They are sent with each call, either directly to the provider or through this site's `/api/chat` proxy, which forwards to a fixed allowlist of provider hosts, rejects cross-site callers and stores nothing.

## Run locally

```bash
node server.mjs              # http://localhost:8787  (static site + /api/chat proxy)
node --test test/crownball.test.mjs  # arena rules, provider boundaries and both recordings
node test/engine.test.mjs    # rules, bots, analysis and broadcast tests
node test/terrain.test.mjs   # landscape and map-theme tests
```

**Deploy:** Cloudflare Pages is connected to this repo and redeploys on every merge to `main` (other branches and PRs get preview URLs). There's no build step; `functions/api/chat.js` becomes the `/api/chat` proxy.

## Code

| Path | What it is |
|---|---|
| `js/crownball.js` | Crownball referee, information boundaries, validation and coaching prompts. |
| `js/tape.js` | Two recorded Haiku matches. Contains only decisions and quotes, no predetermined outcomes. |
| `js/arena.js`, `js/stadium.js` | Canvas stadium, players, trajectory breakdowns and Web Audio cues. |
| `js/broadcast-ui.js` | Possession clock, camera cuts, spectator picks, replay and live model buffering. |
| `js/engine.js` | Pure, deterministic rules: island generation (relaxed Voronoi cells with shared wiggly borders), the gold economy, combat, alliances, the bot AI and its spending doctrines, prompts, parsing and validation, plus the per-round match record, key moments, rivalries and the analyst prompt. No DOM, no network. |
| `js/broadcast.js` | On-air state, featured plays, per-ruler tactics and outcome explanations. Reads only the events revealed to viewers so far. |
| `js/featured.js` | Validated game inputs from the two Haiku seats and editorial cues for the featured broadcast. The engine resolves the match from its original seed on every playback. |
| `js/houses.js`, `js/director.js` | Validated inputs for Four Crowns, and editorial cues selecting actual messages, tactical captions, questions and narration. |
| `js/siege.js`, `js/siege-director.js` | The Siege recording and its broadcast sheet. Dialog comes directly from the recording; the commentary and questions are editorial. |
| `js/battlefield.js` | Post-clash routes, battle timeline, advancing formations, contact effects and tactical locator for live viewing and slow-motion review. |
| `js/matchday.js`, `media/` | Timed commentary generated from the editorial script using Piper’s [Joe](https://huggingface.co/rhasspy/piper-voices/tree/main/en/en_US/joe/medium) and [LJ Speech](https://huggingface.co/rhasspy/piper-voices/tree/main/en/en_US/ljspeech/high) voices. `dialogue.mp3` reads the selected model messages with [Piper LibriTTS high](https://huggingface.co/rhasspy/piper-voices/tree/main/en/en_US/libritts/high), speakers 3, 8, 4 and 2 for Ember, Tide, Ivy and Sol. Source: [LibriTTS, Zen et al.](https://www.openslr.org/60/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); synthesized, normalized and edited for playback. |
| `js/render.js` | Canvas map core: the zooming camera that follows the action, the cached ground (terrain, owner colors and borders composed once per change of hands, on layers the browser moves as the camera zooms), territory wipes, selection, effect timing, frame pacing and speech bubbles. Everything it draws is delegated to the active map theme. |
| `js/terrain.js` | Pure, deterministic landscape generated from the map: height and biomes, forests, hills and peaks, lakes, rivers that run to the sea, roads between towns, farmland, ships. No DOM. |
| `js/themes/` | Map styles. `index.js` is the theme registry and shared drawing helpers; `classic.js`, `medieval.js` and `parchment.js` are the built-in styles. |
| `js/ui.js` | Match flow and the beat-by-beat broadcast (a pausable game clock drives every animation and reading time), scoreboard, war-room transcript and lies filter, rulers panel, human play, setup, victory screen, post-game analysis and replay. |
| `js/llm.js` | Provider table, direct and proxy transport, retries, cost estimates. |
| `functions/api/chat.js` | Same-origin model proxy (Cloudflare Pages Function). |
| `server.mjs` | Zero-dependency local server that mounts the same proxy. |

## Adding a map theme

A theme decides how everything on the map looks; the camera, animation timing and game state come from the core. To add one:

1. Create `js/themes/<id>.js` and register it. Start from an existing theme and override only what you want to change:

   ```js
   MapThemes.register({
     id: 'winter',
     name: 'Winter',
     blurb: 'Frozen lakes and snowbound castles.',
     extends: 'medieval',                       // inherit everything you don't override
     swatch: ['#dfe9f2', '#6d8aa6', '#2e4a66'], // colors for the style picker card
     backdrop: '#20384f',
     palette: { grass: '#e8eef3', forestFloor: '#c9d6df' }, // merged over the parent's palette
     drawSite(ctx, v, site) {
       MapThemes.get('medieval').drawSite.call(this, ctx, v, site);
       // ...then add snow on the roofs
     },
   });
   ```

2. Add `<script src="js/themes/<id>.js"></script>` to `index.html`, after `js/themes/index.js` and the theme it extends, and before `js/render.js`.
3. Open `/?theme=<id>`, or pick it with the palette button, then run `node test/terrain.test.mjs` to check it loads and every hook resolves.

**Hooks** (any you leave out come from the parent theme):

| Hook | Draws |
|---|---|
| `buildBase(g, v)`, `buildTop(g, v)` | Static layers, cached until the map or view size changes: sea and ground under the ruler colors, then scenery above them (trees, mountains). `v.terrain` has the generated landscape. |
| `drawWater(ctx, v)` | Animated water (foam, ships), on its own canvas over the ground, redrawn about 15 times a second. Set it to `null` for a still sea. |
| `paintOwner(ctx, v, i, p)`, `paintOwnerOver(...)` | Tinting territory `i` in ruler `p`'s color, under and over the scenery layer. Cached with the ground until land changes hands, so no animation here. |
| `drawBorders(ctx, v)` | Borders between territories and realms. Cached like the owner colors. Only the land around territories that changed hands is repainted, so skip territories where `v.paints(i)` is false, and keep whatever depends on a territory's owner within 9 css px of it. |
| `drawSite(ctx, v, site)`, `drawLabel(ctx, v, site)` | A territory's town or castle, army, gold mine and crown, and its name. |
| `drawArrow`, `drawAlliance`, `drawLetter`, `drawThinking` | Planned and live attacks, alliance links, private messages in flight, and rulers who are still thinking. |
| `fx.march`, `fx.burst`, `fx.float`, `fx.ring`, `fx.env` | Marching armies, battles, floating score text, pulses, letters. |
| `legendIcon(ctx, kind, size)` | The map-key icons (`army`, `capital`, `mine`, `alliance`, `militia`, `fort`). |

**Keep it fast on phones.** Hooks that run every frame should not redraw detailed pictures path by path: stamp them with `MapThemes.util.stamp(ctx, key, box, draw)`, which draws once into a bitmap and copies it afterwards (Medieval stamps its towns, soldiers, coins and crowns this way). If your theme extends Medieval and redraws `figure()` or `drawTown()`, give the box around your drawing at `u = 1` as `figureBox` or `townBox` (`[x, y, w, h]`), or it is drawn directly every frame.

To call the parent's version of a hook, name the parent explicitly (`MapThemes.get('medieval').drawSite.call(this, ...)`), not through `this`, because your theme may itself be extended. `js/themes/index.js` documents the view API themes draw with (`v.toScreen`, `v.at` for upright sprites when the map is rotated on phones, `v.lightDir`, colors and more), plus helpers in `MapThemes.util`. If a theme throws while drawing, the map logs the error and falls back to Classic, so a broken theme can't break a match.
