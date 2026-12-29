---
id: 2026-12-29-bots-look-ahead
title: Teach the bots tuppi — choose cards by looking ahead, declare rami on tricks rather than short suits, and let both sooli players choose the card they give
kind: rule
status: proposed
source: Oulun seniorit tuppi club rule sheet (Antti Auer, 9 September 2022) and korttipeliopas.fi/tuppi on the sooli exchange; both are silent on who picks the card that comes back, which the owner decided
---

# Teach the bots tuppi

## What

Players reported that Raimo, Veikko and Sirpa play as if they had never seen the game: in nolo they
put the two, three and four under a led ace, in rami they lead every ace they hold and run the suit
dry, they call rami on two aces and small cards, and the card that comes back in a sooli is bad.

After this the bots choose their cards by playing the rest of the deal out, declare rami on cards
that take tricks, and **both players of a sooli pair choose the card they give**: a human whose
partner solos is asked for a card, and a bot partner gives its lowest.

## Acceptance criteria

- [ ] In nolo a bot throws its biggest card that still ducks under a high card, and its biggest card
      on a trick already lost to it (`ai.test.ts`, "a big card on the table…").
- [ ] In nolo a bot with a lone ace leads it at once (`ai.test.ts`, "the lead").
- [ ] In rami a bot opens with an ace from fewer than 35% of the hands that hold one; it used to be
      all of them (`ai.test.ts`).
- [ ] Two aces and small cards are declared nolo however short the suits are; 8.5 points of court
      cards are declared rami (`ai.test.ts`). The declaration panel tells the player the same limit.
- [ ] A bot's card in rami and nolo does not change when the other three hands are re-dealt among themselves, nor
      when its own hand is laid out differently, and it draws nothing from the run's generator in
      rami or nolo (`ai.test.ts`).
- [ ] `g.voids` records a seat that does not follow, not a stone card; `startDeal`, `uusijako` and
      `vaihtokauppa` clear it (`reducer.test.ts`).
- [ ] `sooliGive` leads to `soolireturn`, where only the soloist's partner may act, with any card of
      its hand; the card given is never drawn on the partner's window (`sooli.test.ts`,
      `render.test.tsx`).
- [ ] The offer's best verdict says about one sooli in four succeeds, not one in five: measured over
      1,500 race seeds at 121 of 429 (28%), where the older bots held 53 of 371 (14%).
- [ ] `soolireturn` draws no randomness, and works for a human or a bot partner in every mode that
      has a sooli, over the relay included (`sooli.test.ts`, `session.test.ts`).
- [ ] `NET_VERSION` is 21 and `parseMsg` accepts the new action and phase (`protocol.test.ts`).
- [ ] Nami, Politiikka and Politix deal, score and end exactly as before: 30 seeds each,
      identical results and `rngState`.
- [ ] The balance section of the README is re-measured, with a "before" taken from this branch's
      base by the same script.

## Assumptions

- **"Kumpikin valitsee aina minkä kortin antaa"** is read as the rule, for humans and bots alike. It
  replaces the random return of `2026-09-09-both-defenders-sooli`, whose criterion on a private
  random draw this spec reverses.
- **Blind means before seeing.** The partner chooses without being shown the card it was given.
- "Bot players" is read as tuppi's. Politix, Rock-Paper-Scissors and the laydown keep theirs.
- Nami and Politiikka keep the older play, because their targets were measured on it.
- The defenders against a sooli keep their documented slack (0.35), which exists to give the
  soloist a chance.
- No target and no ante threshold is moved, although the main run got harder for anybody who plays
  well (see Measurements). Lowering the ladder is a balance decision of its own.
- **Rami at 8.5 points is the strongest limit measured, and it does not answer the complaint about
  eager ramis.** Two aces with no king or queen were nolo before and are nolo now, but of all hands
  with exactly two aces 68% declare rami where 59% did, and nolo falls from 21% of deals to 13%. A
  limit of 9.5 would answer it (46% of those hands) for 0.15 ± 0.11 points a deal, and is left to
  the owner.

## Touch points

- `src/game/lookahead.ts` — new: the sampling, the play-outs, the choice.
- `src/game/ai.ts` — `handPower`, `RAMI_POWER`, `aiDeclare`, `playSoloist`, `chooseSooliReturn`, and
  `chooseAI`'s branch to the look-ahead.
- `src/game/types.ts`, `state.ts`, `reducer.ts` — `voids`, the `soolireturn` phase, `sooliReturn`.
- `src/game/rules.ts`, `schedule.ts` — `sooliActor`, whose decision a sooli phase waits for.
- `src/net/protocol.ts` — `SCOPE`, `parseMsg`, `NET_VERSION` 21.
- `src/components/panels/SooliReturn.tsx` — new, with `Panels`, `SooliGive`, `SooliReady`, `Hint`,
  `Hand` and `DeclarePanel`.
- `src/i18n/fi.ts`, `en.ts`, `README.md`, `CLAUDE.md`, `docs/multiplayer.md`.

`SAVE_VERSION` stays 3: `voids` is an added field, it is reset by every deal, and a run is saved
only between deals.

## Out of scope

- Stronger play for Nami, Politiikka, Politix, Rock-Paper-Scissors and the laydown.
- Counting cards for the soloist, and look-ahead for a sooli's defenders.
- Bots that spend a temppu.
- Difficulty levels.
- Re-measuring the README's side-deck table, which was taken on an earlier ladder.

## Source

**The rules**, read again from two independent places before anything was changed:

- Oulun seniorit tuppi club rule sheet (Antti Auer, 9 September 2022): four points for the seventh
  trick in rami and for each after it, double for a _ryöstö_, four for each trick under seven in
  nolo, one pair up at a time, 52 to win. On the exchange: the soloist gives the partner one card
  and gets one in its place, and cards may not be shown.
- <https://korttipeliopas.fi/tuppi>: agrees on all of it, and says of the exchange only that a card
  is given and one received.
- <https://en.wikipedia.org/wiki/Tuppi> agrees as well. <https://catsatcards.com/Games/Tuppi.htm>
  gives other scores for a _ryöstö_ and for nolo, and is outweighed by the club's own sheet.

**None of them says who picks the card that comes back.** The chosen reading is the owner's.

**Strategy written for players:**

- <https://www.pagat.com/whist/minwhist.html>: in high, lead the lowest card of the best suit; in
  low, lead the highest of the weakest and throw away suits that have no small cards.
- <https://kasinokorttipeli.fi/tuppi/>: lead from the long suit, play an ace early only with the
  court cards behind it, and dump high cards in nolo.
- <https://paskahousu.fi/tuppi-korttipeli/> and <https://korttipeli.net/peli/tuppi/>: call rami only
  on a strong hand, and count cards.

**Research:**

- Long, Sturtevant, Buro and Furtak, _Understanding the Success of Perfect Information Monte Carlo
  Sampling in Game Tree Search_, AAAI 2010
  (<https://cdn.aaai.org/ojs/7562/7562-13-11092-1-2-20201228.pdf>): why sampling works well in
  trick-taking games. This is the method used.
- Edelkamp, <https://arxiv.org/abs/2104.05423> and <https://arxiv.org/abs/2512.15435>: remembering
  who is void, and judging null hands suit by suit.
- Rebstock et al., <https://arxiv.org/abs/1905.10911>: inferring hands from the play. Tried here for
  the declaration and dropped, because it was worth 0.05 ± 0.36 points a deal.

## Measurements

In the README under _How much better the bots play_ and _The race_. In short: the new card play is
worth 7.09 ± 0.24 points a deal against the old on 2,400 mirrored deals, and the new pair won 359 of
360 Traditional matches. For `basicPolicy` the main run barely moved, because the player's partner
improved too: the median blind went from 1,436 to 1,353. **For a better player it got harder**: one
who plays like the old bots clears 2.81 blinds a run instead of 5.26, and one who plays like the new
ones 5.31 instead of 8.67.

Of 95 mutations of the new rules, 62 were caught at once. Five of the rest change nothing that can be
observed. 26 got an assertion of their own, and two are still held by nothing but the pinned seeds in
`seats.test.ts` or by nothing at all: whether two touching cards are judged as one, and whether the
imagined players cash a trick that is sure to decide the deal.
