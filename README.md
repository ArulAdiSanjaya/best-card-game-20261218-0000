[![make.fun · best-card-game-20261218-0000](https://make.fun/badge/best-card-game-20261218-0000.svg)](https://make.fun/bounty/best-card-game-20261218-0000?utm_source=github&utm_medium=readme&utm_campaign=best-card-game-20261218-0000)
[![rank](https://make.fun/badge/best-card-game-20261218-0000/ArulAdiSanjaya/best-card-game-20261218-0000/rank.svg)](https://make.fun/bounty/best-card-game-20261218-0000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-card-game-20261218-0000)
[![reward](https://make.fun/badge/best-card-game-20261218-0000/ArulAdiSanjaya/best-card-game-20261218-0000/reward.svg)](https://make.fun/bounty/best-card-game-20261218-0000?utm_source=github&utm_medium=readme&utm_campaign=best-card-game-20261218-0000)

# Ember & Ash — The Nine-Lantern Duel

An original duelling card game for the [make.fun best card game
bounty](https://make.fun/bounty/best-card-game-20261218-0000)
($100, top 50 share).

Five lantern-keepers guard the ninth flame, from Pippa the Candle-Thief to
Grand Lanternist Odo. Their hands lie **face-up** on the table and the cards
they will play next turn glow under a red **INTENT** panel — so every hand
you hold is a counter-puzzle: shield the telegraphed hammer, weaken it,
race the Ash-poison ticking on them, or ignore it and burn them down first.

Four suits, told apart by colour *and* shape: **Ember** (flame, direct
heat), **Tide** (drop, shield and flow), **Thorn** (leaf, Ash that ticks
every turn) and **Moon** (crescent, lanterns and mending). Two combo rules
make sequencing matter: **Resonance** — repeating a suit in one turn adds
+1 effect per link — and **Kindling** — three different suits in one turn
grants a lantern, a card and 150 score. Your life carries between duels,
and after each win you pick one of three boons: mend, grow, or learn a
rare card (Wildfire Waltz, Comet Wish, Venom Garden, Still Pool).

Cards slide and snap into the centre, damage floats off the portraits,
lanterns sway over a stitched felt table, and every sound — card snaps,
shield chimes, Kindling bells — is synthesised WebAudio. No libraries,
no network requests, no build step.

## How to play

Serve `game/` with any static server (or `node serve.ts`) and open
`game/index.html` in desktop Chrome. Add `?seed=word` for repeatable
decks: same seed, same shuffles. You have 3 Lanterns (energy) a turn and
draw 5 cards; unplayed cards are discarded when you end the turn.

| Key / mouse | Action |
| --- | --- |
| Click a card | Play it (hover lifts it for a closer read) |
| 1–7 | Play that card in your hand |
| Arrows / A, D + Enter | Select a card, then play it |
| E or END TURN button | End your turn — the INTENT lands |
| 1–3 (boon screen) | Choose your boon |
| H | Help |
| P / ESC | Pause |
| M | Mute |
| R | Restart the ladder |

## Layout

- `game/index.html` — the page and canvas
- `game/src/main.js` — duel engine, opponent intent AI, table rendering,
  input, screenshot poses
- `game/src/cards.js` — the 24-card catalogue, four suits, five opponents,
  boons
- `game/src/audio.js` — synthesised WebAudio sounds
- `game/src/rng.js` — seeded random source for repeatable decks
- `main.ts` — the make.fun hand-in program (copies `game/` and
  `screenshots/` to `/output`, writes `dossier.json`)
- `screenshots/` — real renders of the game (`shots.json` lists the poses)

MIT licensed. Built for make.fun.
