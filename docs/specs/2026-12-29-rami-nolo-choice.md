---
id: 2026-12-29-rami-nolo-choice
title: Let the bots weigh the whole hand when they choose between rami and nolo
kind: rule
status: proposed
source: no rule of tuppi changes; how a hand is judged is the bots' own, measured against the real game
---

# Let the bots weigh the whole hand

## What

A bot chose rami by counting court cards alone. The owner's point: the choice also turns on long and
short suits, on whether there is a card to stop a suit somebody else is running, and on whether the
high cards can draw out the high cards of the others.

After this the count covers the middle cards as well, which are what takes tricks once the high ones
are gone, and takes points off for a short or a missing suit, where nothing is left to stop a long
one. The declaration panel shows the player the same count and the same limit.

## Acceptance criteria

- [ ] `handPower` counts ace 3, king 2, queen 1½, jack 1, ten and nine ½, and takes off ½ for a suit
      of one or two cards and 1 for a missing one (`ai.test.ts`).
- [ ] `RAMI_POWER` is 10, and `aiDeclare` answers rami from it up (`ai.test.ts`).
- [ ] A long suit is worth no more than its cards (`ai.test.ts`).
- [ ] A wild card counts in every suit's length and a stone card in none, and a stone card is worth
      nothing (`ai.test.ts`).
- [ ] Two aces and small cards are nolo however short the suits are (`ai.test.ts`).
- [ ] The declaration panel prints the same strength, the same verdict and, in both languages, the
      same weights (`render.test.tsx`, `fi.ts`, `en.ts`).
- [ ] The buttons of the panel cover none of its text at 1280x500, 1024x768, 844x390, 390x844 and
      360x640, and stay in reach when the panel scrolls (browser).
- [ ] `NET_VERSION` is 22 (`protocol.test.ts`).
- [ ] The balance section of the README is re-measured.

## Assumptions

- The rule should be one a player can be told in two sentences, because the panel tells it. That is
  why the weights are round numbers and not the fitted ones, which measure no better.
- The seat's place in the round of showing is left out. The fit gave it less than half a point.
- No ante threshold and no match target is moved.
- This closes what `2026-12-29-bots-look-ahead` left to the owner: its 8.5-point count of court cards
  and the limit in its criteria are replaced here.

## Touch points

- `src/game/ai.ts` — `handPower`, `RAMI_POWER`.
- `src/net/protocol.ts` — `NET_VERSION` 22: every peer runs `aiDeclare` for itself.
- `src/i18n/fi.ts`, `en.ts` — `declare.fine`.
- `src/game/seats.test.ts` — the fifty-seed aggregate.
- `src/index.css` — the button row of `#declpanel` stood 14 pixels too high and covered the last line of
  the text above it, the one that gives the limit.
- `README.md`, `CLAUDE.md`, `docs/multiplayer.md`.

## Out of scope

- How a bot plays the cards, and when it takes a sooli.
- Reading the partner's or an opponent's shown card.
- Bot styles or difficulty levels.

## Source

**Written for players.** They name the same properties the owner did:

- <https://korttipeli.net/peli/tuppi/>: rami needs several sure high cards and a long suit, or it is
  robbed.
- <https://norske-kortspill.no/spill/whist>, Norwegian whist, which has the same showing of a high or
  a low game: call high on three aces, on a long suit with high cards, or with the top card in
  several suits; do not on small cards and short suits.
- <https://coppercod.games/game/minnesota-whist/>: high on concentrated high cards, low on long safe
  suits with few lone honours.
- <https://en.wikipedia.org/wiki/Hand_evaluation>, bridge: a bare honour is worth less than its
  points, and in no-trump high cards are counted alone.

**Research:** Edelkamp, <https://arxiv.org/abs/2104.02997>: skat hands judged by a weighted sum of
features of the hand, among them the cards that will stand once a suit is drawn and the ones that take
the lead back. The form used here is the same: a weighted sum.

## Measurements

**What a hand is really worth.** 39,535 decisions from real deals, each a seat that could still call
rami, were played out twice by the bots: once with rami shown and once with nolo. The difference in
tuppi's own points is what the choice was worth. Hands the old count could not tell apart, in points in
favour of rami:

| Court cards, old count | Tens and nines: 0–1 | 2    | 3 or more | Shortest suit: three cards | two  | one  | none |
| ---------------------- | ------------------- | ---- | --------- | -------------------------- | ---- | ---- | ---- |
| 7–7½                   | −5.3                | −3.7 | −2.3      | −0.6                       | −3.5 | −5.0 | −7.2 |
| 8–8½                   | −2.5                | +0.1 | +1.0      | +1.0                       | −0.3 | −1.8 | −1.2 |
| 9–9½                   | +0.1                | +1.7 | +3.8      | +3.3                       | +1.7 | +0.9 | −0.1 |
| 10–10½                 | +4.4                | +7.0 | +8.0      | +7.3                       | +6.3 | +5.4 | +3.1 |

**What was tried**, in points a decision, each scored on hands neither its weights nor its limit was
chosen on:

| Rule                                                          | Against 8.5 court points |
| ------------------------------------------------------------- | ------------------------ |
| This rule                                                     | +0.10 ± 0.05             |
| Every rank and the shape, fitted by least squares             | +0.11 ± 0.05             |
| 200 imagined deals played out both ways                       | +0.09 ± 0.06             |
| The old count, less half a point for a suit with no stopper   | +0.01 ± 0.03             |
| The old count, plus half a point for each card of a long suit | −0.09 ± 0.04             |

The first three cannot be told apart, so the one that can be told to a player was taken. On top of it,
points for a long suit or for ace and king together measured the same as adding nothing (−0.03 ± 0.04
against −0.03 ± 0.03), and points for a stopper, for king and queen together, for two of the top three
in a long suit and against a bare honour measured worse, −0.07 to −0.11. What they describe is already
in the count: thirteen cards with a long suit have a short one too.

**Whole deals**, every one played twice with the pairs swapped, on seeds no weight or limit was fitted
to:

| Limit | Deals | Against 8.5 court points, points a deal |
| ----- | ----- | --------------------------------------- |
| 9.5   | 7,494 | +0.03 ± 0.08                            |
| 10    | 7,387 | **+0.25 ± 0.09**                        |
| 10.5  | 6,936 | +0.22 ± 0.10                            |
| 11    | 6,355 | +0.02 ± 0.13                            |

**How the choice changes**, over 20,000 deals: 6.7% of hands are answered differently. Rami is called
on 26% of hands (27% before), on 62% of those with exactly two aces (69%), and nolo is played in 15%
of deals (13%).

All of this measures the bots. A person who plays a long suit better than they do would give it more.
