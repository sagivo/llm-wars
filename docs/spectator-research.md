# Directing the Beacon Cup

**Give each round one question the map can answer.** Show what a ruler promised, follow the order that tests it, then show who benefited. The sources below document game features and production advice. The island edits are our application of those ideas.

| Focus | First-hand evidence | Proposed island edit |
| --- | --- | --- |
| Pace | In [StarCraft II shared replays](https://news.blizzard.com/en-gb/article/10054757/new-replay-and-resume-features-coming-in-heart-of-the-swarm), the host controls speed and rewind while each viewer chooses their own information panels. | At 1×, give one quote and its matching march the airtime. Group routine expansion in one wide shot. Let viewers pause for the full transcript or revisit the decision after the payoff. |
| Camera | [StarCraft II tournament observer inFeZa](https://news.blizzard.com/en-us/article/8165404/following-the-action-infeza) recommends smooth framing and warns against rapid zooms. | Frame the origin and destination together before departure. Hold through contact, casualties and the flag change. Widen once when the story moves to another front. |
| Map | [Age of Empires IV tuned Sacred Site placement](https://www.ageofempires.com/news/age_of_empires_iv_update_24916_season3/) toward contested areas. [Riot’s League of Legends clarity guide](https://www.leagueoflegends.com/en-us/news/dev/clarity-in-league/) prioritizes important effects over visual noise. | The [Beacon already favors reachable sites](../js/engine.js#L408-L424). Highlight neighboring contenders before orders open, then brighten only the committed routes into the featured fight. Keep the diamond visible above armies. |
| Objective | [Age IV’s Sacred Victory](https://www.ageofempires.com/news/quickstart-guide-age-of-empires-iv/) requires taking and holding sites. Its [Caster Mode](https://www.ageofempires.com/news/captureage-new-spectator-tool-ageiv/) surfaces progress near victory and uses high contrast and large type for small screens. | Put the holder, prize and deadline together: “Sol holds Briarvale · +2 at the bell.” Update the holder on inheritance. Award the points only when the [bell resolves after eliminations](../js/engine.js#L699-L739). |
| Battles | [Civilization VII’s combat designers](https://2k.com/games/civilization/civ-vii/archive/dev-diary/combat/) describe keeping units visually engaged after turn-based combat resolves. | Let converging armies meet in one shot. Show their power at contact, then leave the survivors in place while the score changes. Explain the decisive advantage in one line. |

## Following the speaker

[Xbox Accessibility Guideline 104](https://docs.xbox.com/build/game-principles/accessibility/xag-deep-dives/xag-104-subtitles-captions) calls for a name when the speaker changes and a cue beyond color. [Game Accessibility Guidelines](https://gameaccessibilityguidelines.com/provide-a-visual-indication-of-who-is-currently-speaking/) recommends combining the speaker's face and name with a marker on the character. Here the character's home on the map is their capital.

Keep the speaking portrait on the left, even when two rulers trade places. Read the arrow as “speaks to.” Only a private message gets a path between capitals. The next speaker can be addressing someone else entirely: all four rulers submitted their diplomacy simultaneously. Give the commentator a separate turn after the messages.

**Muted replay checks:** In The Siege round 1, Ivy and Sol swap roles. In round 2, Ivy addresses Sol, then Tide addresses Ember; no line should connect Ivy to Tide. In round 8, Ember's public statement has no private path, then Tide's whisper points to Sol. Stepping while paused should change the portrait, scoreboard roles, map and highlighted transcript entry together.

## How this changed The Siege

Civilization VII's [combat diary, under “Siege Warfare” and “Commanders”](https://2k.com/games/civilization/civ-vii/archive/dev-diary/combat/), describes gaining an advantage from controlling the approaches to a city and coordinating multiple units. Our rule uses the island's existing territory graph: controlling two approaches bypasses an outer wall. Attacking on two routes can also earn a pincer, but only if both forces make it past any border clash. These are separate decisions, made at different points in the round.

In the previous broadcast, during the third round at Oakhaven the camera went from 1.66× to 1.07× and back to 1.66× while the armies moved for about a second. The new shot has a 3.35-second approach followed by 2.9–3.45 seconds of contact for contested towns. The director pushes in as forces arrive and holds that position through the result. The small island inset and the fixed team positions provide orientation.

**Muted checks for the new recording** (spoilers):

- Round 4, Redfall: Sol's two columns turn 12 power into 18 against 16. The last survivor gets to stay on the Beacon. Verify the capture point arrives before the Double payout.
- Round 6, Sunreach: three rulers tie at 12 power. Zero soldiers remain and the two Double tokens are spent. The map stays neutral.
- Round 8: a border clash removes one side of Sol's planned pincer. Only the surviving column can contest Frostford. Review the clash and the subsequent defense separately.

## Two silent replay checks for Four Crowns

These outcomes were checked by replaying the [Four Crowns orders](../js/houses.js) through the [referee](../js/engine.js#L632-L739). Play the recording muted on a phone at 1× and ask a first-time viewer:

- **[Round 2](../js/director.js#L17-L28): How did five beat seven?** Ember’s upgrade made five worth 15 power against Ivy’s 14. One survived. Distinguish the capture (+1) from the bell (+2).
- **[Round 6](../js/director.js#L65-L76): Why did Tide score when Sol took the Beacon?** Show both stakes before the marches. Tide took Sol’s capital (+5), inherited Briarvale on elimination, then collected the bell (+2).
