---
id: 2026-12-29-swap-tie-by-uid
title: Trade the same cards on every peer when a temppu's choice is a tie
kind: rule
status: proposed
source: no rule of tuppi changes; the temppu vaihtokauppa is this game's own
---

# Trade the same cards on every peer

## What

In Multiplayer Tupatro the temppu `vaihtokauppa` trades the spender's worst card for the partner's best.
When two cards tied on rank, the one that came first in the hand was taken. A player arranges their own
hand and the arrangement is never sent, so two peers could trade different cards on the same action, and
their games came apart. Now a tie gives the same card on every peer, however anybody has arranged a hand.

## Acceptance criteria

- [ ] The same two cards are traded whether the spender's hand, the partner's hand or both are arranged
      differently, in rami and in nolo (`reducer.test.ts`). The case fails if either of the two choices
      goes back to the hand's own order.
- [ ] Without a tie the trade is what it was: in rami the lowest card for the partner's highest, in nolo
      the highest for the partner's lowest (`reducer.test.ts`).
- [ ] The seeded goldens do not move (`seats.test.ts`).
- [ ] `NET_VERSION` is 24 (`protocol.test.ts`).

## Assumptions

- The tie goes to the card whose uid sorts first, the comparison `showCardFor` already uses. Every peer
  mints the same uids, and equal ranks are worth the same to the trade, so which suit goes is arbitrary.
- `NET_VERSION` rises although no message changes: every peer runs the reducer for itself, so a v23 peer
  would still choose by its own window.
- `SAVE_VERSION` stays 3. No field is added or read differently.

## Touch points

- `src/game/reducer.ts` — `useConsumable`'s `vaihtokauppa` branch.
- `src/net/protocol.ts` — `NET_VERSION` 24.
- `src/game/reducer.test.ts`, `src/net/protocol.test.ts`, `src/net/session.test.ts`.
- `README.md`, `CLAUDE.md`, `docs/multiplayer.md`.

## Checked and left alone

Everything else a relayed action reaches that reads a hand:

- `showCardFor` sorts by uid since `2026-12-29-declare-in-secret`.
- `chooseAI`, `chooseSooliGive`, `chooseSooliReturn` and the drawn card of Rock-Paper-Scissors do read a
  hand in order, but only a bot's, and no window can rearrange one. `lookahead` turns the unseen hands
  into sets before it deals them again.
- `playCard`, `sooliGive`, `sooliReturn` and `revealRps` name their card by uid. `pickSideCard` looks for
  a twin, and a hand holds at most one.
- Politix hands and the laydown hands have no action that rearranges them.
- `uusijako` deals a new deck and never reads the hands it replaces.

## Out of scope

- What counts as the worst and the best card. It is the rank alone, in a sooli too, where the ace is the
  lowest card.
- A bot that spends a temppu.

## Source

- The Oulunsalo senior tuppi club's rule sheet and <https://korttipeliopas.fi/tuppi> have no temput, so
  there is nothing in them to check this against.
