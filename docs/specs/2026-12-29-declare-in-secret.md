---
id: 2026-12-29-declare-in-secret
title: Choose the declaration in secret, then turn the cards up to the first rami
kind: rule
status: proposed
source: korttipeliopas.fi/tuppi for the order and the end; the game owner's decision for the secret choice
---

# Choose in secret, then turn the cards up to the first rami

## What

Rami or nolo was shown in turn from the dealer's left, so whoever chose later knew what the earlier
ones had shown. Now everybody chooses without seeing the others' choices. Once the last one is in, the
cards are turned one at a time from the dealer's left, and the turning ends at the first rami. It holds
in every mode that has a declaration: the main run, the race, Traditional Tuppi and Multiplayer Tupatro.

## Acceptance criteria

- [ ] The four seats can choose in any order, and nobody chooses twice (`reducer.test.ts`).
- [ ] The opponents choose while a human is still thinking (`reducer.test.ts`).
- [ ] Until all four have chosen, no window says what anybody chose, the shared table included: a
      chair says only that its choice is made (`render.test.tsx`).
- [ ] The declaration panel is up from the start of the round, says nothing of the others' choices and
      goes away when this seat has chosen; the hint line then says what is waited for
      (`render.test.tsx`).
- [ ] The cards are turned one at a time clockwise from the dealer's left (`reducer.test.ts`).
- [ ] The turning ends at the first rami and that seat is the declarer, whoever chose first. What the
      seats after it chose is never drawn, and is gone once play begins (`reducer.test.ts`,
      `render.test.tsx`).
- [ ] The last turned card stays up for at least a second before the deal goes on (`reducer.test.ts`).
- [ ] The cards that are turned do not depend on who chose first or on how a hand is arranged
      (`reducer.test.ts`).
- [ ] A second `finishSwap` changes nothing (`reducer.test.ts`).
- [ ] The rules panel says so in both languages and calls the secret choice a house rule.
- [ ] The seeded goldens do not move (`seats.test.ts`).
- [ ] `NET_VERSION` is 23 (`protocol.test.ts`).

## Assumptions

- "Shown" means drawn on any screen. Every peer still holds every choice in its state, as it holds every
  hand.
- A chair's own chip is as silent as the others', because the same screen may have several people
  looking at it. The player's own card is outlined in the hand once everybody has chosen.
- A card is turned every 0.7 seconds, and the last one is up for 1.2.
- `declUp` is a new field on `GameState`. `SAVE_VERSION` stays 3: every deal sets it to 0 before the
  round, and no save reaches the disk during one.
- The choice is final. It cannot be taken back while the others are thinking.

## Touch points

- `src/game/types.ts`, `state.ts`, `actions.ts` — `declUp` and the `turnDeclared` action.
- `src/game/rules.ts` — `nextToDeclare`, `declaredUp`, `declarationOver`.
- `src/game/reducer.ts` — the `declare`, `aiDeclare`, `turnDeclared` and `finishDeclare` cases.
- `src/game/schedule.ts` — the `declare` phase in `nextTick` and `waitingSeat`.
- `src/components/table/Seats.tsx`, `panels/Panels.tsx`, `panels/DeclarePanel.tsx`, `hand/Hint.tsx`.
- `src/i18n/fi.ts`, `en.ts`, `src/index.css`.
- `src/net/protocol.ts` — `turnDeclared` is `auto`, `hashState` carries `declUp`, and `NET_VERSION` is
  23: a v22 peer refuses a choice that comes before its seat's turn and does not know the action.
- `README.md`, `CLAUDE.md`, `docs/multiplayer.md`.

## Out of scope

- What a bot chooses. It has never looked at the others' choices, so no balance figure moves.
- The order of the sooli offers.

## Source

- The Oulunsalo club's rule sheet (Antti Auer, 9 September 2022), the project's primary source: the
  elder hand shows first and it goes round clockwise; rami is played if even one player shows it. It
  says nothing of choosing in secret or of ending at the first rami.
- <https://kasinokorttipeli.fi/tuppi/>: with separate cards for showing, the players turn their choices up
  at the same time; with cards from the hand, showing goes round until somebody shows rami.
- <https://korttipeliopas.fi/tuppi>: showing goes clockwise and ends as soon as somebody shows rami.
- <https://www.pagat.com/whist/minwhist.html>, Minnesota whist, a close relative: everybody puts a card
  face down at the same time, and they are turned one at a time from the dealer's left. The first one
  that calls high is the declarer, and the rest stay unseen. This is the shape taken here.

The written tuppi rules differ on whether the choice is secret. The game's owner chose that it is, and
that the showing still goes round in order and ends at the first rami.
