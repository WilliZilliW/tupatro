# Tupatro

**Tuppi × Balatro** — the Finnish trick-taking game _tuppi_ wrapped in a roguelike
deckbuilder. React 19 + TypeScript, built with Vite and deployed as a static site.

**Tupatro is the roguelike**, and that is the whole point of the name: the game the antes, the
blinds, the shop, the jokers and the tuppipakka belong to, the one **Single player** opens and the
one the scoreboard records. Everything else here is an _alternate rule set_ — a mode that borrows
the deal and drops the shell — and each has a name of its own. One of them borrows this game's own
trick cards as well, and it is called **[Multiplayer Tupatro](#the-challenges-multiplayer-tupatro)**
rather than Tupatro, because it is the lobby's mode and not the roguelike.

Playable in **Finnish and English** — the button next to the seed switches language, and the
browser's language is used on first load. Finnish is the original, and the tuppi terms (rami,
nolo, sooli, ryöstö) stay untranslated in both, because they are the names of the things.

## Playing it

```bash
npm install
npm run dev        # http://localhost:5173
```

Or build the static site and serve it:

```bash
npm run build      # -> dist/
npm run preview
```

A visit opens on the **start menu**, not on a table, and it asks one question: are you playing
alone? **Single player** is everything played against nobody but the game, and **Multiplayer**
opens the **lobby**, where a game with other people is configured. Those two doors, **Rules** and
the language button are the whole of the menu.

**Single player** asks before it opens while a session is live, rather than refusing: resuming a
run of your own would be walking out of a session you have not left, and every mode behind that
door builds a one-person table a guest cannot play, so clicking it raises a **hang up
multiplayer?** confirmation. Yes ends this window's session and opens the single-player screen
behind it; No leaves the session exactly as it was. Offline the door is one click, no question.
**Multiplayer** is never gated this way, because the lobby's footer is where Hang up is.

Behind Single player are four things, three of which start a game. **Continue** reaches the single-player roguelike wherever it
is — behind the menu, parked behind a challenge or match which it leaves to get there, or, failing
both, the run waiting on its own save if this window is not it. **New game** is the one destructive
click on the screen, so it confirms first whenever there is a run to lose, and Cancel returns to the
screen with that game and its parked run intact. Below them is the list of the alternate rule
sets that can be played alone — [Tuppi-Rummikub](#the-challenges-tuppi-rummikub), the
[Tuppi Race](#the-challenges-tuppi-race), [Traditional Tuppi](#the-challenges-traditional-tuppi),
**[Nami](#the-challenges-nami)**'s two variants, [Rock-Paper-Scissors](#the-challenges-rock-paper-scissors)
and **[Politiikka](#the-challenges-politiikka)** — each started against bots, each showing
its own best result. [Multiplayer Tupatro](#the-challenges-multiplayer-tupatro) is not among them:
no bot ever spends a trick card, so it is the lobby's mode alone. Rock-Paper-Scissors is offered on
**both** doors now — against the game from this list, or against a second person from the lobby's
own mode picker, beside Multiplayer Tupatro, the Race and Traditional Tuppi. **Each of them also saves where it was left**, at the same deal boundaries the
roguelike already saves at: a row with a game waiting draws its own **Continue** beside **Play**,
with a line above the best result saying the deal it reached (or, for the six match modes, its
running score), and **Play** on such a row asks first, in place of its own buttons, because
starting over would lose it. A row with nothing saved draws Play alone, and it starts straight
away. The rail's Menu button raises the start menu rather than starting a run on the spot, so it is
always possible to change your mind and return to the current game.

**SCORES** is on that screen too, in the footer beside Back and apart from everything above it that
starts a game, because the board it opens is the single-player roguelike's own top ten and nothing
else writes to it. One consequence is deliberate: Single player asks to hang up first while a
session is live, so that board cannot be opened from the start menu during a session without
also ending it. It holds finished solo runs and
no session files a row on it, so there is nothing there for a session to want. Mid-run it is still
one click away from the game itself — the rail's own SCORES button, and the copy the blind select,
the shop, the deal end and the cash-out each carry, because their overlay covers the rail.

**Every seat has a character, and the player sits in one of them.** The four chairs belong to
Seija, Raimo, Veikko and Sirpa, and in a single-player run you take Seija's: the game calls that
seat "You" and her name stays out of sight. Your partner sits across from you — tuppi's
partnerships are the two seats facing each other — so the seat you hold decides who you are
playing with, which hand a given seed deals you, and where the rotating deal puts you. The seat
rides along in the saved run, so a reload puts you back in the same chair.

Choosing a different chair is a question only the lobby asks: everything started from Single player
puts you in the chair you already hold and gives the other three to the game.

## Playing with other people

**Multiplayer** on the menu is the door to all of this, because it is the door to the lobby: the
chairs, the mode, hosting, joining and **Hang up** while a session is live all live there. A
started game also has **Back to challenge**, **Back to match** or **Back to game** beside Hang up,
which only lowers the menu onto the game it names.

**The lobby is where a game with other people is configured.** You enter a short name, open a room,
and assign every connected player, including yourself, to one of the four chairs. Any chair left
empty is played by the game. A picker beside the chairs says which of the four modes Start
begins, and it opens on **[Multiplayer Tupatro](#the-challenges-multiplayer-tupatro)**, that same
traditional deal with one thing added — a one-shot trick card drawn for each seat every deal —
unless you pick the **[Tuppi Race](#the-challenges-tuppi-race)**, ordinary tuppi scored by this
game's arithmetic to 12,000, **[Traditional Tuppi](#the-challenges-traditional-tuppi)**, the
same deal on tuppi's own point table to 52, or **[Rock-Paper-Scissors](#the-challenges-rock-paper-scissors)**,
the twelve-round hand game rather than a tuppi deal at all — the one mode that seats only two of
the four chairs, since its scoring can't tell two same-team humans apart. The roguelike is
not among them: it is a game for one — only the run's owner has a wallet, and its result screens
are written to one player — so it lives behind Single player instead. A guest has no picker: the
mode arrives with the host's own Start.

**A room is how you connect.** **Open a room** makes one code for the whole table: eight
characters you read out, which everybody else types into the lobby's **Join a game** with a short
name. Players
arrive in a waiting-room list without a chair; the host places them before Start. The browsers are
introduced over a public **Nostr relay** that is not ours, and the code is the room's password as
well as its name, so what the relay carries it cannot read.

**Other ways to connect** holds the second route, a **code swap**, and it is one level down on
both sides for a reason: it is the route with nobody on the network path at all. Every open chair
produces a code of its own, you get it to the other player however you like — copy it into a
message, or hold its QR code up to their phone, which opens the game with the code already in the
box — and they send their own code back for you to paste. Two codes per chair, moved by hand, and
no relay in the middle. **LAN only** lives here, with the code swap, because a room's signalling
crosses that public relay whatever the switch is set to.

**Start begins the match** once every connected player has a chair. Empty chairs are simply played
by the game, so one to four browsers can play and every unfilled place becomes an AI opponent. The
room page says how many other people have actually connected, and a room holding nobody but you
says so rather than "Everyone is here.": starting alone is a choice you may make — the button says
**Start alone** — but nobody can join a match once it has begun, so it is a choice and not a
readiness state.

**A big screen can join as the shared table.** In a room it simply types the room code like
everybody else and says **Shared table** before it joins: it appears read-only and claims no chair.
On the code swap the display's invitation is built
every time, beside the chairs': **Start a code swap** hands you one code more, belonging to no
chair, and whether a screen turns up is answered by the screen rather than by anything you tick
first. Either way the display draws the felt, the trick, the four chairs and the running score, and
nothing that belongs to one player — no hand, no decision panel, and no button that would move the
game. The players keep their phones and the board is on the wall. The question is asked on both
join pages, and a wide screen is offered the table by default.

**Everybody — a player and the shared table alike — has to be connected before you click Start**,
and nobody _new_ can be let in afterwards: the host refuses any device that arrives once the first
numbered action has gone out, and tells it why. **A device that was already connected and drops can
come back, in a room.** The host keeps a bounded record of what it has already sent, and a device
whose link re-opens is handed exactly the block it missed and plays on from there — you may see the
banner say **Reconnecting…** for a moment while that happens. That is a returning device, not a new
one: a device that was never in the match still cannot join it once it has begun, and a dropped
link on the code swap is still the end, since that route has no way to hand a broken connection a
new invitation. What ships alongside it is the same honest pair as before: **the room's code stays
on screen while the game is played**, at the top of the window, so you can hand it to somebody for
the _next_ match, and a window that arrives too late is told the host refused it and why, rather
than being told the connection dropped.

It is one table per match, it is a peer like any other — it runs the same game from the same deck
and would raise the same warning if the peers drifted apart — and it holds every hand exactly as
every other device does, which is why it deliberately draws none of them.

**While a display is connected, your own device stops drawing the board.** The felt, the four
chairs and the trick are on the wall, so your phone keeps the part that is yours: the declaration
box, whatever the phase is asking you to decide, and your own hand — drawn inside that same frame,
in the area the felt normally occupies, rather than beneath it — with its sort tools and hint line
staying at their ordinary size beneath the panel. It is the physical table — everybody looks up at
the shared cards and keeps their own in their hands — and the rail is untouched, so the wallet, the
shop and the match plate stay exactly where they were. If you would rather have the board on your
own screen too, the small bar over the zone says so in one click, and the same button puts it away
again. That choice belongs to that one screen: it tells nobody else, it changes nothing in the
game, and it is forgotten when you reload.

Three things are worth knowing before you host.

- **There is no server.** The browsers talk straight to each other, and each of them runs the
  whole game from the same shuffled deck — which means **every machine holds every hand**, and
  anybody who opens the developer tools can read yours. Nothing can prevent that without a server
  or a great deal of cryptography, so the game says it plainly instead: play with people you know.
- **A code swap's code carries your public network address**, because that is how two browsers
  find each other across the internet. Ticking **LAN only** removes it, and then the game works
  only between machines on the same network. It stays ticked for the rest of the visit, a room
  opened afterwards included, so if a room is not filling, that is the first thing to look at.
- **A dropped connection ends the match**, and a networked game is never saved. Your single-player
  save is left exactly where it was and waits for you. **Back to your run** on the result screen
  hangs up in the same click, so it ends the match for everybody: the run waiting behind the match
  is each window's own, and there is no shared one to go back to. What the others are _told_
  depends on who left — if the host does, every screen says the connection dropped; if a player
  does, the others may simply find the match stopped, because nothing announces a departure.
  **Play again** and **Replay this seed** are what keep the table together.

## Developing it

```bash
npm install
npm run dev        # Vite dev server with HMR
npm run build      # tsc -b && vite build -> dist/
npm test           # vitest run — 3,392 permanent tests in the last reported run
npm run test:watch
npm run typecheck
npm run lint
npm run format
```

The rules are a pure, framework-free core; React only draws them. State lives in one
`useReducer` store, and the game's automatic steps (opponents playing, tricks resolving) are
described as data by `nextTick`, which is what lets the whole game be played headlessly in
tests.

| Layer                               | Modules                                                                       |
| ----------------------------------- | ----------------------------------------------------------------------------- |
| Text                                | `i18n/fi` `i18n/en` `i18n/index`                                              |
| Pure core (no DOM, state passed in) | `constants` `cards` `content` `rng` `rules` `scoring` `ai` `lookahead` `shop` |
| Store                               | `state` `actions` `reducer`                                                   |
| Clock                               | `schedule` `hooks/useGameLoop`                                                |
| Headless play                       | `drive` (+ `test/bot`)                                                        |
| View                                | `components/*`                                                                |

## Tests

```bash
npm test
```

3,392 permanent tests passed in the last reported run, along with lint, typecheck, formatting
and build. Both-defender sooli UI passed browser checks in both locales at 1280×500 and
390×844. Tests use Vitest and are co-located with the code they cover. The rule tests
import the real modules and call them with a plain state object — the core is pure, so no browser
is involved.
The flow tests play whole deals through the reducer with no timers at all. A render suite draws
every screen, panel and phase in **both languages** and fails on `undefined`, a leaked
translation key, or Finnish left in English output. CI runs lint, typecheck, format, tests and
build on every push, and deploys to GitHub Pages from `main`.

## What comes from tuppi

Rules verified against the [Oulun seniorit club's own rule sheet](https://bin.yhdistysavain.fi/1578091/btMCw3K3EMDmpZGdlplu0_cKiM/Tuppi-s%C3%A4%C3%A4nn%C3%B6t.pdf)
(Antti Auer, 9 September 2022) and [korttipeliopas.fi](https://korttipeliopas.fi/tuppi) — not from memory.

- Four players, two partnerships, full deck, 13 cards each
- **No trump suit.** You must follow the led suit (_maantuntopakko_); the highest card of the
  led suit takes the trick, aces high
- **The declaration** (_näyttö_): everybody chooses a card to show without seeing the others'
  choices. Once all have chosen, the cards are turned one at a time, clockwise from the dealer's
  left. The first to show rami is the declarer and the round ends there; the rest stay unseen.
  Choosing in secret is a **house rule**: the club's sheet and korttipeliopas.fi show in turn
  straight away.
  A heart or a diamond means _rami_ (collect tricks), a spade or a club means _nolo_ (avoid
  them). No face cards or aces may be shown. Rami is played if even one player shows it — nolo
  needs everyone's consent. The deck itself is drawn in four colours, one per suit — except in
  Traditional Tuppi and the Tuppi Race, dealt in the traditional two — so the declaration is
  spoken by suit rather than by colour
- **Rami:** 7 tricks scores 4 points, each further trick another 4
- **Nolo:** the pair with fewer tricks wins; 6 tricks scores 4 points, each trick fewer
  another 4
- **Ryöstö** (the raid): if the declaring pair falls short of seven, the defenders score
  double
- **Sooli** (the solo): a defender may play alone. The soloist _chooses_ one card to pass to
  their partner and the partner _chooses_ one to give back, neither seeing the other's card first;
  the ace becomes the **lowest** card and the soloist always plays last. A trickless sooli scores 24 points; a single trick gives 24 to the
  declarers instead
- **Only one pair can hold match points.** If that pair loses a deal, both totals return to
  0–0. Neither pair banks points for that deal; the next deal starts a new rise.
- A match ends at 52 points — the losing pair has been put _tuppeen_, "in the sheath"

That whole table is playable as it stands: **[Traditional Tuppi](#the-challenges-traditional-tuppi)**
is this list and nothing else, scored to 52. The main game and the Tuppi Race take the same rules of
play and score them with Balatro's arithmetic instead, which is what the next section describes.

**Sooli offers in both match modes use a house rule.** Traditional Tuppi and Tuppi Race offer
both defenders a turn to decide: humans first, then bots; within either group, clockwise from
the dealer's left. First acceptance wins. Declining passes this offer to the next defender;
only when both decline does ordinary rami begin. The club sheet and korttipeliopas.fi permit
either defender to play alone but do not resolve competing claims, so this priority is not
presented as a traditional rule. Nolo and the declaring pair receive no offer.

A bot accepts only from its own hand: at most one card ranked 10–K, and at least one A, 2 or 3
in every suit it holds. Acceptance uses no randomness or other hands. It gives away its highest
sooli-ranked card (ace low). This is a conservative heuristic, not optimal play: in the Traditional
measurement below 88 of 154 accepted bot soolis hold, and in the main run's own sample 13 of 19.
Only the active human gets decision controls; other seats see who is deciding, not the exchanged
cards. The mode box names the actual soloist.

**Both players choose the card they give in the exchange.** The card that came back used to be
drawn at random from the partner's hand, which is how a soloist ended up with a king. The club
sheet says that the soloist gives their partner one card and gets one from the partner in its
place, and that cards may not be shown; korttipeliopas.fi says the same, and **neither says who
picks the second card**. That both do is this game's own reading, settled by its owner. A bot
partner gives its lowest sooli-ranked card, the ace first; a human partner is asked. The partner
picks before learning what it was given.

**The main roguelike run now offers sooli the same way.** Every defender of a declared rami gets
the house-priority turn described above, bots included, and a bot that holds a hand its
conservative acceptance rule approves plays alone against the declarers — the player can be
soloed against, and can pass the offer on to their own AI partner. Only the soloist's pair banks
a sooli in the main run too: a held one pays the ×6 multiplier and a busted one pays nobody,
whichever pair is soloing — a bot's sooli can therefore zero the run owner's deal. See the
[Balance](#balance) section for the measured cost. That rule change took the network version to
**7**, and the shared table's own message took it to **8** straight after; older tabs — v7 and
anything before it — are rejected, so everyone should refresh before connecting.

### How the bots play tuppi

A bot chooses a card by **playing the deal out**: it deals the cards nobody has seen in 200 random
ways, plays every one of them to the end for each card it could play now, and takes the card that
came out best on average, counted in tuppi's own points. This is perfect-information Monte Carlo
sampling, the standard method for bridge and skat programs. The code is `game/lookahead.ts`.

- **It knows what a player who counts cards knows.** The other three hands go into one pool and are
  dealt again before anything is looked at. What it keeps is public: how many cards each seat
  holds, and which suits a seat has already failed to follow.
- **It costs the run no randomness.** The generator is read and never advanced, so every peer in a
  networked match reaches the same card, and a seed still replays.
- **Rami is declared from 10 points, counted over the whole hand**: ace 3, king 2, queen 1½, jack 1,
  ten and nine ½, less ½ for a suit of one or two cards and 1 for a missing one. The middle cards
  take the tricks once the high ones have drawn each other out, and a short suit has nothing left to
  stop a long one with. A long suit gets nothing of its own, because the short suits beside it say
  the same thing. The declaration panel shows the player this count.
- **The soloist** ducks with the biggest card that ducks and throws away high cards that have no
  small one to hide behind. It does not count cards, because its partner's hand has left the table
  unseen.
- **What still plays as before:** the two defenders against a sooli, who are deliberately
  imperfect, the opponents in Nami and Politiikka, whose targets were measured on the older play,
  and the opponents in Politix, Rock-Paper-Scissors and the laydown.

Where it comes from: Long, Sturtevant, Buro and Furtak,
[Understanding the Success of Perfect Information Monte Carlo Sampling in Game Tree Search](https://cdn.aaai.org/ojs/7562/7562-13-11092-1-2-20201228.pdf)
(AAAI 2010), and Edelkamp's work on skat and its null games
([2021](https://arxiv.org/abs/2104.05423), [2025](https://arxiv.org/abs/2512.15435)) for keeping
track of empty suits. The advice written for people —
[Pagat on Minnesota whist](https://www.pagat.com/whist/minwhist.html), a close relative
with a published strategy, and [kasinokorttipeli.fi](https://kasinokorttipeli.fi/tuppi/) —
is what the plays were compared against: lead low from the long suit in rami, keep the ace as the
way back in, and in nolo be rid of the high cards when somebody else is already taking the trick.
For choosing between rami and nolo the advice is several sure high cards and a long suit for rami
([korttipeli.net](https://korttipeli.net/peli/tuppi/),
[Norwegian whist](https://norske-kortspill.no/spill/whist)), long safe suits and few lone honours for
nolo ([Minnesota whist](https://coppercod.games/game/minnesota-whist/)), and a weighted sum of the
hand's features in skat programs ([Edelkamp 2021](https://arxiv.org/abs/2104.02997)).
See [Balance](#how-much-better-the-bots-play) for what it is worth.

## What comes from Balatro

- Ten antes, each with four blinds: small, big, small boss and big boss. The targets are
  ×1, ×1.5, ×2 and ×2.5 of the ante and the rewards $3–$6
- **Two bosses to an ante**, drawn from two disjoint pools — six mild ones for the small boss
  blind, six harsh ones for the big one — so an ante never shows the same boss twice. Neither
  boss blind can be skipped; winning the run is beating the ante-10 big boss
- One blind = **four tuppi deals**, their scores added together (Balatro's four hands) — three
  under the Rush boss (`kiire`), which takes one deal off the blind
- Every scoring trick is evaluated as a poker hand: **Chips × Mult**
- In rami you score the tricks you **win**; in nolo and sooli, the ones you **dodge**
- Tuppi's own scoring _is_ the multiplier: rami 7 tricks = ×1, 9 tricks = ×3; nolo 6 tricks
  = ×1, 3 tricks = ×4; ryöstö doubles it; sooli is ×6 — but only for the soloist's pair, and
  since a bot defender may solo, the other pair banks nothing from that deal either way
- A short rami or a collapsed nolo means a multiplier of 0 — the deal scores nothing, exactly
  as in tuppi. With four deals per blind, one mistake doesn't end the run
- A shop between deals: 23 jokers, 7 card enhancements, 5 one-shot tricks, 6 permanent
  vouchers. An offer that does not fit a full storage is bought by picking what it replaces —
  the replaced item is destroyed and pays nothing back
- Calculation order: card additions → joker additions → card multipliers → joker multipliers

## The side deck (_tuppipakka_)

Tuppi deals all 52 cards, so there is no draw pile to mutate — which leaves no room for
Balatro-style deckbuilding. So the deckbuilding lives in a **side deck** outside those 52:
cards bought in the shop persist for the whole run, and at the start of each deal you may
swap two of them into your hand. The swap happens **before the declaration**, so it also
decides whether rami is worth showing.

**A swap needs the same card: same suit, same rank.** A side-deck ace of spades upgrades the
ace of spades in your hand and nothing else. So the side deck never changes _which_ cards you
hold, only what they do — and a card is worth nothing in a deal where its twin went to
someone else. That makes each purchase a bet on the deal rather than a way to fix a bad hand:
a card fires in one deal in four, and five distinct cards give a 76% chance that at least one
of them lands.

Which card in your hand is replaced is therefore never a choice — the twin is unique. Whether
to spend the swap at all is, so a click on a tuppipakka card only selects it: the panel then
shows what the enhancement does, which card in your hand it would upgrade and, for a dimmed
card, why it cannot be taken. Swap performs the exchange, Cancel takes the selection back.

Swaps are a rationed resource in the same way Balatro's discards are. Without a limit the
side deck would be a toolbox rather than a decision.

| Enhancement           | Effect                                                                   | Rule it bends                    |
| --------------------- | ------------------------------------------------------------------------ | -------------------------------- |
| ◼ Kivikortti (stone)  | No suit and no rank: playable on any trick, can never win one. +50 chips | follow-suit **and** trick winner |
| ✦ Villi kortti (wild) | Counts as every suit                                                     | follow-suit                      |
| ▮ Teräskortti (steel) | ×1.5 mult on every trick for as long as it stays in your hand            | timing                           |
| ◇ Lasikortti (glass)  | ×2 chips, but a 1-in-4 chance of shattering permanently                  | risk                             |
| + Bonuskortti         | +40 chips                                                                | —                                |
| ! Multikortti         | +5 mult                                                                  | —                                |
| $ Kultakortti (gold)  | +$3 when its trick scores                                                | economy                          |

The stone card bends two rules at once: having no suit it ignores the follow-suit
obligation, and having no rank it cannot take a trick — making it a **guaranteed duck**.
Excellent in nolo, a dead card in rami.

## Parties and support

Every card also belongs to a **party**, and the emblem is printed in the card's bottom-left
corner — in your hand, on the felt and in the tuppipakka, a stone card included: it hides its
suit and rank outside the tuppipakka, but a party is not a suit and nothing can be followed with
it. The party is **not** a function of the suit: the 52 cards split over **13 parties, four
cards each, one card per suit**. That split is the only even one available — the party count has to divide both 52 and the 13
cards of a suit, and only 1 and 13 do — and it is what makes the emblem carry information:
knowing a card's suit or rank tells you nothing about its party.

The emblem abbreviates the party's name, so it is **localised** like every other player-facing
string: it lives in the catalogue as `party.<id>.g`, not as data in `content.ts`. A Finnish
player reads `KH` for _Kahvipuolue_ and an English player `CF` for _Coffee Party_ — an emblem
that abbreviated a word the player never sees would be a lookup rather than a mnemonic. All
thirteen are one or two letters in each language, distinct within it, and none of them is a
real Finnish party's abbreviation.

The mapping is rolled from the run's seed at the start of the run and then fixed. It is not
hardcoded globally, so the emblems cannot be memorised between runs, and it is not rerolled
between deals, so it stays readable within one. Each suit gets its own permutation of the 13
parties, which is why "all the aces are one party" is never the case.

The party lives on the card **type**, not on the individual card: `partyOf(g, c)` looks the
party up by suit and rank, so a shop offer, a tuppipakka twin and the hand card it swaps for
always show the same emblem, and `Card` gains no field. There is no fallback for a card the
map has missed: a default would misattribute support, so the lookup returns nothing and each
caller decides — the card prints no emblem, and the tally credits nobody.

**Every trick your own pair collects brings in support.** Each of the cards in it gives one
support to its own party — one per card, or two to one party if two of the cards share it.
The running total of all 13 parties sits at the bottom of the left rail for the whole run — on a
phone, on the fourth of the rail's five swipeable pages — in a fixed order so it never reorders
itself mid-deal.

Support is read as tricks _won_, not tricks that _score_: those differ, because in nolo and
sooli the game scores the tricks you dodge. A nolo deal therefore collects very little
support, and a collapsed one collects a lot. A sooli trick holds three cards, so it brings in
three — the rule is per card, not a flat four. In sooli your partner sits out, so the only
trick your side can collect is the one that breaks the sooli.

**Support is a counter and nothing else.** It does not touch chips, mult, money, the shop or
any tuppi rule, so no balance figure below changes. It is per run and resets with a new one; it
has no key of its own in `localStorage`, but it does ride along in the run's saved snapshot, so
a refresh does not lose it.

## The challenges: Tuppi-Rummikub

**Single player** on the menu lists this rule set beside the three match modes, and it is a
standalone run with **none of the roguelike shell**: no antes, no blinds, no targets, no shop, no money, no jokers, no vouchers, no
consumables and no tuppipakka. A challenge is **four deals**, and every one of them is a forced
rami — no declaration, no nolo, no sooli and no ryöstö.

The tricks score nothing. They exist to deal the hands for what comes after: when the thirteenth
trick is over, **each side's won cards become that side's hand**, and the two partnerships play a
laydown, Rummikub-style, turn about. The side that won the rami — the one with at least seven of
the thirteen tricks, and with thirteen exactly one side always has it — goes first.

- A **set** is 3 or 4 cards of one rank in different suits. A **run** is 3 or more cards of one
  suit with consecutive ranks.
- A run does not wrap through the ace. An ace is always 14, so Q-K-A is a run and A-2-3 is not —
  ranks are only ever 2 to 14, so there is nothing to wrap.
- A row already on the table takes **one new card per turn**. A row of entirely new cards may be
  three or more.
- The table may be rearranged freely, but nothing may be taken off it.
- A turn lasts **60 seconds**, drawn as a bar rather than counted down. Running out passes.
- A turn that places nothing is a pass, and **two passes in a row end the laydown**.
- The deal scores **the pips laid minus the cards still in hand**: an ace 14, the courts 11 to 13,
  everything else its number. It is not clamped, so a deal — and a run — may end below zero.

The four deals' scores add up to the run's, and it goes on the **challenge's own top-ten board**
under a key of its own, `tupatro-challenge-rummikub-v1`. Nothing about it is measured against the
main game's ante thresholds and its numbers are not comparable with them: a challenge run scores
in the hundreds where a main-game blind scores thousands.

Two more things worth knowing. Starting a challenge **parks the run you were in**, whole and
mid-deal if that is where you were, and the result screen's **Back to your run** gives it back
exactly; nothing is written to `tupatro-run-v1` at any point during one, so the save on disk is the
main run's throughout. That button is the only way back to the parked run specifically, and the
single-player screen's new-run button begins a fresh run over the parked one — after a
confirmation, which is where that confirmation now lives. **The challenge itself is saved too now**,
on a slot of its own, at the same deal boundaries the main run saves at — so leaving it any other
way (the single-player screen's own Back, or a reload) does not lose it: its row draws its own
**Continue**, at the deal it last reached. What still does not happen is booting straight back into
it — a reload always opens the start menu over the main run, exactly as before — so a challenge in
progress is one click away on its own row rather than resumed automatically.

The opponents play the laydown by the same rules with a deliberately simpler search: they extend
each row on the table by one card and then lay whatever fresh sets and runs the rest of the hand
affords, dearest first. They never split a combination and never merge two. That is a weaker
opponent, not a different rule set.

## The challenges: Tuppi Race

The second alternate rule set is **ordinary tuppi**, and that is the point of it: the declaration,
rami, nolo, sooli and _ryöstö_ are all there and thirteen tricks are played exactly as the main
game plays them. What is gone is the roguelike shell — no antes, no blinds, no blind targets, no
shop, no money, no jokers, no vouchers, no consumables and no tuppipakka, so no swap phase either.
Two partnerships play deal after deal until one pair's running total reaches **12,000**. That pair
wins the match and the other has been put _tuppeen_.

The shape is tuppi's own. korttipeliopas.fi: _"Peli päättyy, kun toinen joukkueista pääsee 52
pisteeseen. Silloin vastajoukkue on pantu tuppeen."_ A tuppi match is a race to a point total with
no fixed number of deals, and this is that.

- Every deal is scored by **exactly the arithmetic the main game uses**: the trick types,
  chips × mult, and the tuppi multiplier over the top.
- **One pair scores a deal and the other gets nothing.** That is not a new rule — it falls out of
  the existing functions. With thirteen tricks one side always holds at least seven, so in rami
  only one side clears the multiplier's floor and in nolo only one side is at six or fewer.
  Match totals are cumulative for each pair; a loss does not erase its earlier score.
  A busted sooli is the exception: neither pair scores.
- **A collapsed sooli scores for nobody.** This one knowingly departs from the source, which gives
  the declarers 24 points when the soloist takes a trick. Tupatro's multiplier is 0 on a busted
  sooli and the race keeps the main game's behaviour rather than changing its scoring; correcting
  it is a change of its own. The consequence is that a busted sooli advances the race by nothing.
- **Any seat may be a person or the game**, chosen chair by chair in the lobby that
  [Multiplayer](#playing-with-other-people) opens: a person in another browser or the game. One to
  four people, and because the table is named a chair at a time, two of them may sit **as partners**
  or **across the table as opponents**.

**The 12,000 is this game's own measured number, not tuppi's.** Real tuppi plays to 52 points of
its own table — 4 a trick over six, 24 for a sooli — and this mode does not use it, because
Tupatro's deal score is chips × mult and its tuppi multiplier already _is_ that table (rami 7
tricks ×1, 9 ×3, a _ryöstö_ doubling, a sooli ×6). The two scales are not convertible, so the
target was measured instead. See [Balance](#the-race) below.

A race is a challenge in every mechanical sense, so everything the Tuppi-Rummikub section says
about parking and saving still holds: starting one **parks the run you were in** whole and gives it
back exactly on the result screen's **Back to your run**, nothing is written to `tupatro-run-v1` at
any point during one, and a race now saves **its own** slot at the same deal boundaries — so a
reload no longer loses a match in progress, and its row on the single-player screen draws its own
**Continue** with the deal reached and both pairs' totals so far. Its result board is a **third
key**, `tupatro-race-v1`, and it keeps won matches first, then the **fewest
deals**, then the higher score. A lost match files a row too, unlike a challenge's: the mode has an
opponent, so losing is a result.

## The challenges: Traditional Tuppi

The third alternate rule set is the same thirteen tricks as the race — the declaration, rami, nolo,
sooli and _ryöstö_, none of the roguelike shell — scored by **tuppi's own point table** and played
to **52**. It is the game the rules panel's "What comes from tuppi" section has always described,
and it is started from either door: **Single player**, against three bots, or **Multiplayer**,
where the chairs say who plays and a picker beside them — four modes wide now that Rock-Paper-
Scissors sits alongside the three match modes — says which they are playing; it opens on
Multiplayer Tupatro, so reaching this one means picking it.

The raw deal value, per pair, straight from korttipeliopas.fi. Banking it follows the match's
reset rule below; a deal's value is not always awarded:

| Deal                                   | Points to                       | Value         |
| -------------------------------------- | ------------------------------- | ------------- |
| rami, the declaring pair takes `w` ≥ 7 | the declaring pair              | `(w − 6) × 4` |
| _ryöstö_: the other pair takes `w` ≥ 7 | the defending pair              | `(w − 6) × 8` |
| nolo, a pair takes `w` ≤ 6             | that pair                       | `(7 − w) × 4` |
| sooli held, the soloist takes no trick | the soloist's pair              | `24`          |
| sooli busted, the soloist takes one    | the declaring pair (_ramaajat_) | `24`          |

_"Kuudella kasalla joukkue saa neljä pistettä ja jokainen kasa vähemmän lisää pisteitä neljällä."_ —
_"Ramissa voittoon tarvitaan seitsemän kasaa. Seitsemästä kasasta saa neljä pistettä, sen jälkeen
jokainen ylimääräinen kasa on neljän pisteen arvoinen."_ — _"Ryöstetty rami on arvoltaan
kaksinkertainen."_ — _"Jos soolaaja selviää tikeittä, pari saa 24 pistettä. Jos soolaaja ottaa
yhdenkin tikin, ramaajat saavat 24 pistettä."_ — _"Peli päättyy, kun toinen joukkueista pääsee 52
pisteeseen."_

- **The 52 is tuppi's number, not this game's.** Unlike the race's 12,000 it was neither measured
  nor chosen: choosing another figure would be inventing scoring. What was measured is the match
  length that falls out of it — see [Balance](#traditional-tuppi) below — and it is reported rather
  than tuned.
- **Away from sooli the table is exactly four times the tuppi multiplier** the main game already
  carries, which is the whole reason the race could not use it: the race's deal score is chips ×
  mult _times_ that multiplier, so the two scales are not convertible. `points.test.ts` asserts the
  identity for every trick count, so the two cannot drift apart.
- **A busted sooli pays the declaring pair 24 here and nobody in the other two modes.** This is the
  deal's value before the reset rule below: the main game and the race keep Tupatro's multiplier
  of 0, and this mode follows the source's point table.
- **Only one pair can hold match points.** From 0–0 a winning pair banks the deal's value; winning
  again adds to that total. If the pair currently up loses, **both totals reset to 0–0** and the
  winning pair banks nothing for that deal. For example, a pair leading 20–0 loses rami 6–7:
  the result is **0–0, not 20–8 or 0–8**. This applies to sooli and ryöstö too. The next deal
  starts a new rise. The deal-end screen explains a reset and shows zero awarded points.
  Keeping independent cumulative totals is the sources' optional faster variant, which this
  mode no longer uses; Tuppi Race is unchanged. Deals still run to thirteen tricks except on a
  busted sooli — stopping a lost lead early is a separate, unimplemented rule.
  Network version 3 introduced this reset; version 4 now also requires the shared match-sooli
  rules. Older builds cannot join; all players should refresh before connecting.
- **The tricks are worth nothing while they are played.** No chips, no poker trick types and no
  score pop on the felt, because there is no per-trick number for one to carry. The rail plate
  carries the deal's running points for the viewing pair instead.
- Everything the Tuppi Race section says about the chairs, parking and saving holds here
  unchanged — its own saved slot is `tupatro-run-tuppi-v1`. Its result board is a **fifth key**,
  `tupatro-tuppi-v1`, deliberately not the race's: one row shape over two scales, and a 52-point
  match filed on the race's board would be outranked by every chip-scale row there.

## The challenges: Multiplayer Tupatro

The fourth alternate rule set is Traditional Tuppi in every respect — the same deal, the same
declaration, sooli and _ryöstö_, the same point table, the same 52, the same lost-lead reset — with
one thing added: the roguelike's own **temput** (one-shot trick cards). Nothing else of the shell
comes with them: still no money, no shop, no jokers, no vouchers, no tuppipakka, no blinds and no
bosses. It is started the same two ways as the other match modes, the mode picker on the lobby's
host page carries a third button for it, and that button is the one the picker opens on — a host
who never touches it starts this mode.

**Neither tuppi source knows a one-shot item a player spends mid-deal.** The temput are this game's
own Balatro shell laid over a traditional deal, not part of tuppi, and the rules panel's own
Multiplayer Tupatro section says so in as many words — the "What comes from tuppi" section stays free of them.
Two of the five even break tuppi's own rules: _Kannanvaihto_ changes a declaration already made,
and _Tikkivarkaus_ hands a trick to a side that did not win it.

- **The supply is a draw, because there is no money to buy one with.** At the start of every deal
  each of the four seats draws one temppu, in seat order — always, whatever a box already holds. A
  `"human"` seat with room in its box (the existing cap of 2) keeps the draw; an AI seat's, or a
  full box's, is discarded. A second site draws the same way (below): playing the ♣K in a Multiplayer Tupatro
  deal. Both take the draw before testing whether to keep it, so a discarded draw costs the same
  randomness as a kept one — what does **not** hold any more is that a deal costs a _fixed_ amount
  of randomness, since whether the ♣K reaches a trick varies. What survives is the narrower, true
  claim: what a seat is _holding_ can never change what the _next_ deal deals.
- **Ikiliikkuja: the ♣K draws an extra temppu for whoever plays it.** "He leaves, but he always
  comes back with something." Neither source gives any card an effect — in tuppi the ♣K is an
  ordinary king, and it still wins or loses its trick exactly as one — so this changes no trick, no
  suit, no rank, no declaration and no score. The seat that plays it into a trick draws one more
  temppu by exactly the rule above: kept only for a `"human"` seat with room, discarded otherwise,
  and told to that seat alone (`toast.ikiliikkuja` / `toast.ikiliikkujaFull`) — nobody else's window
  draws either toast. `isKingOfClubs(c)` (suit and rank, not `uid`) is the one face test, shared with
  the portrait itself. Bots never spend a temppu but do trigger this draw when they play the ♣K,
  since the effect is about the card leaving the hand, not about a decision.
- **A temppu acts for the seat that spends it, in every mode now — Multiplayer Tupatro included.** This is the
  one delivered behaviour the feature changes outside the new mode: `useConsumable` used to act for
  the run owner always, the single-human shortcut the per-seat economy left in one place. A mode
  where four people can hold and spend temput cannot keep that shortcut, so _Kannanvaihto_'s
  declarer, _Vaihtokauppa_'s "worst card" and _Tikkivarkaus_'s theft are all the spender's own now.
  The main roguelike run is unaffected in practice — its one human still is the owner — except for
  the theft's target, which is a real correction: it used to pick the first trick card that was not
  the owner's, which in a sooli could be the soloist's own partner and so steal nothing that
  mattered. It now names the soloist by the table below.
- **The theft's target, read from what each side is trying to do rather than from a rule sheet,
  since no source knows the move:**

  | Mode  | The spender is | The trick goes to             |
  | ----- | -------------- | ----------------------------- |
  | rami  | anyone         | the spender's own side        |
  | nolo  | anyone         | the other side                |
  | sooli | a defender     | the soloist (busts the sooli) |
  | sooli | the soloist    | anyone else                   |

- **The peek and the theft are addressed, not broadcast.** `revealTo` and `stealFor` each carry the
  spending seat rather than a bare flag: the other hands turn face up only on the spender's own
  screen, and the toast that arms the theft (`toast.theftArmed`) is drawn only there too — telling
  the opponents "the next trick is stolen" would defeat the trick outright. A shared table sees and
  spends none of a Multiplayer Tupatro rail's box, exactly like the main game's wallet.
- **Bots never spend a temppu.** Teaching `chooseAI` to would need a new `auto` action, a
  `nextTick` arm, a `SCOPE` entry and a heuristic of its own — the obvious next spec, and the honest
  fix for what this means for balance: **a Multiplayer Tupatro match against bots is lopsided in the humans'
  favour by construction.** The measurement below reports how lopsided; the mode is built for four
  people. Since the lobby's picker now opens on this mode, a host who clicks Start without touching
  the picker plays the lopsided version by default, against whatever chairs are left empty, unless
  they pick another mode first.
- Everything the Traditional Tuppi section says about the chairs, parking, saving and the network
  version holds here too — its own saved slot is `tupatro-run-tupatro-v1`, its own result board is
  a **sixth key**, `tupatro-tupatro-v1`, and `NET_VERSION` moved to **9** for the mode itself: a v8
  peer's `parseMsg` does not validate challenge ids, so it would run _main-game_ rules against a
  numbered `startChallenge {id: "tupatro"}` rather than refusing it. `hashState`'s wallet line now
  also hashes each seat's consumable ids, so a box that diverges between two peers raises the
  banner instead of hiding behind `rngState`. **`NET_VERSION` moved again, to 10, for Ikiliikkuja**:
  a v9 peer's reducer draws nothing when the ♣K is played, so the first one played in a Multiplayer Tupatro
  match diverges `rngState` and one wallet's box on that peer alone — the wire shape is unchanged,
  the same case v3, v6, v7 and v9 itself already set. **And to 24 for the swap**: when two cards tie
  on rank, `vaihtokauppa` trades the one whose uid sorts first, where a v23 peer took whichever
  its own window had first in the hand.

## The challenges: Nami

The fifth and sixth alternate rule sets are the same ordinary tuppi trick play as the race and
Traditional Tuppi — thirteen tricks, no trump, follow suit, ace high — but **nothing else is
decided**: there is no declaration, no rami, no nolo, no sooli and no _ryöstö_, because winning a
trick is neither good nor bad here in itself. What a deal is worth is **the point value of the
cards each pair actually captured**, so winning the wrong tricks costs a pair points rather than
winning them.

**Nami is not one of tuppi's own rules.** It is a house rule from the project's own GitHub issue
#7, quoted verbatim below; a search turned up no published card game of that name, so the rules
panel and this README present it as this game's own custom mode, next to Tuppi-Rummikub, rather
than as anything from the Oulunsalo club sheet or korttipeliopas.fi.

Two point tables, one per variant, each ship as a separate row and a separate saved match:

| Rank              | Easy rules | Hard rules           |
| ----------------- | ---------- | -------------------- |
| A                 | +4         | −1                   |
| K                 | +3         | +13                  |
| Q                 | +2         | +12                  |
| J                 | +1         | +11                  |
| 10                | −1         | +10                  |
| 9 down to 2       | −1 each    | −(its own rank) each |
| **The full deck** | **+4**     | **+4**               |

> _"Helpot säännöt: Pistekortit: A = +4, K = +3, Q = +2, J = +1. Kaikki muut (2–10, myös kymppi):
> −1 kukin. Kun 13 tikkiä on pelattu, laske parisi keräämien korttien pisteet yhteen → se on jaon
> tulos eli tulos = pistekorttien summa − muiden korttien lukumäärä."_
>
> _"Vaikeat säännöt: Miinus (vältä): A = −1, 2 = −2, 3 = −3, … 9 = −9. Plus (kerää): 10 = +10, J =
> +11, Q = +12, K = +13. Parin tulos = keräämiesi korttien arvot yhteen etumerkkeineen."_

- **The ace's value and its place in the trick are different questions.** It is worth +4 in the
  easy table and **−1** in the hard one, and in both it is still the highest card and still wins
  the trick it is played to — the mode keeps ordinary tuppi's rank order throughout. There is no
  sooli to turn the ace low here.
- **The game does every sum.** A card shows its own signed Nami value in its corner in place of a
  chip count, the rail plate shows the running deal and both match totals, and the deal-end and
  result screens show both pairs' numbers. The only decision left to the player is which card to
  play.
- **Both point tables sum to exactly +4 over the whole deck**, which is the reason a target works
  at all on a scale that runs negative: every card in the deck is captured across a deal's thirteen
  tricks, so after `n` deals the two pairs' totals always sum to `4n` and the leader can never be
  below `2n`. A Nami match is always guaranteed to end.
- **Match totals bank cumulatively, like the race's, never Traditional Tuppi's "only one pair may
  be up" reset** — that rule is tuppi's own point table's, and Nami plays neither of tuppi's
  tables.
- **The targets are measured, not tuppi's and not guessed:** the easy variant plays to **40**, the
  hard one to **140**. See [Balance](#nami) below for the figures and for why the hard variant's
  target moved from its own starting guess.
- **Single player only.** Nami is not offered in the multiplayer lobby's mode picker, and hosting
  it or sharing it over a table is out of scope for this mode.

Everything the Tuppi Race and Traditional Tuppi sections say about parking, saving and the result
screen holds here too: starting a Nami match **parks the run you were in** and gives it back
exactly on **Back to your run**; each variant saves its own slot (`tupatro-run-nami-v1` /
`tupatro-run-namihard-v1`) at the same deal boundaries; and each variant's finished matches file on
a **board of its own** — `tupatro-nami-v1` and `tupatro-namihard-v1` — never the race's or the
traditional match's, because a ±40 or ±140 signed total has nothing to do with either scale.

## The challenges: Rock-Paper-Scissors

The seventh alternate rule set's player-facing name is **Rock - Paper - Scissors - Aluminium
Foil** — spelled out because foil is a fourth throw now, not a footnote — though this document
keeps calling it by its short name, the way the code does. It is not tuppi at all: no trick, no
deal, no declaration — but it is played with cards. You and the opponent are dealt **twelve cards
each** from the ordinary 52, and over **exactly twelve rounds** you each reveal one. A card's
**suit is its throw**:

| Suit | Throw          | Beats       |
| ---- | -------------- | ----------- |
| ♥    | paper          | rock        |
| ♠    | rock           | scissors    |
| ♦    | scissors       | paper, foil |
| ♣    | aluminium foil | rock, paper |

Two cards of the **same suit no longer tie** the round: the higher card wins, ace high — the
deck holds one of each card, so every round in a real match now has a winner. Three cards stand
outside the table (and the rank tie-break) altogether: the **♣K beats every card**, the **♣Q beats
every card but the ♣K**, and the **♥Q always loses her round**, whatever she meets — even another
heart of higher rank than her own, which the tie-break would otherwise hand her. Rank means nothing
anywhere else in this mode. Whoever wins more of the twelve rounds wins the match, and **equal wins
is a drawn match** — the only draw in the whole game, and the tie-break does not touch it: it
breaks a _round_, never the match.

**Neither tuppi source knows this mode**, and that is the finding rather than an oversight: the
Oulunsalo senior tuppi club rule sheet (Antti Auer, 9 September 2022) and korttipeliopas.fi both
describe a four-handed, no-trump trick-taking game built on the rami/nolo declaration. This mode
ships the way Tuppi-Rummikub's laydown and Nami's point tables do — as the game's own side mode,
named as such in the rules panel. Only the three-way cycle has a source: **Official WRPSA Rock
Paper Scissors Rules v1.0** (<https://wrpsa.com/rules>). Everything else — the suit mapping,
aluminium foil as a fourth throw, the three honours (including the ♥Q losing rather than winning),
twelve rounds, the draw, and the higher-rank tie-break within a same-throw pairing — is this game's
own invention, and it overrules WRPSA's replayed tie and first-to-two match outright.

- **Four throws cannot be equally strong, and that is arithmetic rather than an oversight.** Six
  pairings over four throws is 1.5 wins each, so a table where every pair of different throws is
  decided cannot give them equal strength — and the fair alternative, a four-cycle whose two
  diagonals tie, cannot keep WRPSA's three edges, because those three already close a cycle of
  their own. So the edges stay: scissors and foil each take two pairings, rock and paper one. The
  imbalance is **between throws, never between players** — both sides reveal from the same deck, and
  [Balance](#rock-paper-scissors) measures that it really is even.
- **Two players, not four — and now the second one can be a person.** Played alone, you play the
  seat you own and the opponent is the seat to your left, exactly as before. Played through the
  lobby, one player opens a room and a second joins, and the pair the match seats is chairs 0 and
  1 specifically — `rpsCards`/`rpsWins` are team-indexed, and two humans on the same team would
  both write the same slot, so the room offers only those two chairs while this mode is chosen.
  Either way the other two chairs sit out entirely, and the remaining cards are never dealt.
- **Both cards are committed blind, and — against a second person — hidden from both players until
  both have committed.** Against the game the opponent's card is drawn at the _start_ of the
  round, before you can act at all, so it can never be a reaction to your choice, even in
  principle; against a person, each of you chooses for yourself, and **neither card is visible to
  anybody — not even to whoever chose it — until both are in**, WRPSA's own simultaneity rule
  carried into a turn-based reducer. A committed card sits **face down** on the felt until then;
  both cards turn **together**, a beat after the second commit. Every hand in this project is
  readable in devtools, this one included, and that is accepted.
- **The game's own opponent does not save its honours.** It reveals uniformly from what it still
  holds, so a player who keeps the ♣K for a round that matters has an edge the bot never takes. A
  bot that saves its trump is the obvious next spec. Against a person there is no such lever —
  each of you plays your own hand.
- **Twelve rounds always, even once the winner cannot be caught.** Every card dealt is spent; the
  hand and the match end together, so a round nobody has a card for cannot be asked for. Each round
  sits for a two-second delay after its own reveal before the next one begins, so the outcome has
  time to register.
- **The queen of hearts has her own portrait**, exactly like the two club honours', drawn in every
  mode she is dealt into but one: Traditional Tuppi is played with a plain deck, and the ♣K, ♣Q and
  ♥Q carry no face there. Her face is a small photo, colour- and sharpness-matched by
  hand to the king and queen of clubs' own portraits so all three read as one set.
- **Whichever card does not stand alone as the round's winner spins and flies off the felt once it
  turns.** The losing card, on an ordinary round — the winning card just sits there — and the code
  still carries a both-fly-off path for a tie, though the higher-rank tie-break means no two
  distinct cards in the deck can actually tie any more, so a real match cannot reach it. It started
  as an effect for the queen of hearts alone, since she always loses her own round, and is now
  every non-winning card's: she is simply the losing side most reliably, not a special case any
  more.
- **The suit legend, the foil rule and the honours' rule stay on screen every round, not only the
  first.** They used to read once and drop out from round two onward, on the theory that repeating
  the full explanation twelve times over was worth fixing — but the face-down opponent card already
  shows for itself that the throw is drawn but hidden, which was the one thing the legend used to
  spell out in words, and the suit mapping and the honours' rules are exactly the reference a player
  still wants on round eleven. There is no separate decision panel: the felt is the whole of the
  mode's own screen, and the hand below it is the decision.
- **The last round waits before the result screen covers it.** The match's own arithmetic settles
  immediately, exactly like every other round, but the screen itself opens a few seconds later, so
  the felt has time to show the final round's own two cards and its outcome before the overlay
  arrives.
- **No wallet, no shop, no jokers, no tuppipakka, no blinds.** The shell is as absent here as it is
  in every other alternate rule set, and the card's chip corner is hidden, because the mode adds up
  no chips.
- **Its own result screen and its own board**, `tupatro-rps-v1` — the result and the two round
  counts, never merged with any other board. Rows are sorted won, then drawn, then lost; then most
  rounds won, fewest lost, earliest.
- **The mode is not resumable.** It reaches no screen at all before its result, and the run's own
  save is only ever written at a screen boundary — so a match abandoned through the menu is lost,
  the same seconds-long cost as any other in-progress state this project does not persist mid-step.
  Networked, a match reaches the wire but is still never saved for the same reason.
- **Playable alone or from the lobby.** The single-player screen still offers it against the game,
  and the lobby's mode picker offers it beside Multiplayer Tupatro, the Race and Traditional Tuppi
  for a match against a second person. The mode seats **two** chairs and says so: whichever route
  the host takes, only the first two chairs are offered, and picking this mode after the chairs are
  already settled frees the two it cannot use rather than seating people the match never deals to.
  A shared display that joins a Rock-Paper-Scissors match sees the round, both slots and the score,
  same as any other mode — and, being on neither side, reads the two players' names in place of
  "You" and "Opponent". **A networked match still files no board row on either browser** — the same
  gap the race's own networked matches have — so `tupatro-rps-v1` only ever gains a row from a match
  played against the game.

**[Balance](#rock-paper-scissors)'s measured throw-share sweep covers the solo path only.** It
reveals uniformly over a seeded `Rng`; a second person's throws are the person's own, and there is
no lever to tune or measure there.

## The challenges: Politiikka

The eighth alternate rule set is ordinary tuppi trick play — thirteen tricks, no trump, follow
suit, the highest card of the led suit wins, ace high — with **no declaration at all**. Instead the
deal type is decided by a fixed rotation: deal 1 is a **hallituspeli** (a rami, "the government's
game", where both pairs want tricks), deal 2 an **oppositiopeli** (a nolo, "the opposition's game",
where both pairs dodge them), alternating for as long as the match lasts. There is no _näyttö_, no
_ryöstö_ and no sooli, because there is no declaration for any of them to hang off.

At the start of the match, **3–5 of the game's thirteen existing parties are drawn into a
government**, which holds for **four deals — the four-year term joke made mechanical** — after which
a fresh one is drawn and play goes on. The government is listed on its own rail page while it stands,
and a government party's own emblem in a card's corner is picked out in gold — the four suit colours
are otherwise untouched. **All four suits' own big centre pip are a stylised icon in this mode
alone**: a four-leaf clover for clubs, a bold V for hearts, a cornflower for diamonds and a P+S
monogram for spades — a second, purely visual joke sitting beside the
government's own thirteen fictional parties rather than part of them, since none of the four real
parties these evoke is ever actually in government here; a card's own party (the gold emblem
above) still comes from the fictional list regardless of its suit's icon. **The King of Diamonds
and Queen of Spades carry the same joke one step further**, as caricatures — hand-drawn cartoons,
not photographs — of two of those same real parties' own leaders, in this mode alone; every other
mode draws the ordinary suit pip for all four suits, this mode's own ♦K and ♠Q included. **A
deal's worth is the parties of the cards a
pair captured, not its trick count** — a different measure from every other mode's, tuppi's own point
table included. In a hallituspeli every captured government-party card pays; every captured
opposition-party card in that same deal pays nothing. In an oppositiopeli every captured
opposition-party card costs; every captured government-party card in that deal costs nothing.

One card is the mode's own joke made mechanical: the **Sofia card**, the ♥Q, **wins every trick she
is played into**, whatever was led and whatever outranks her — she still has to follow suit like any
other card, and she is an ordinary card for the party scoring above: her value comes from her own
party like any other card's, with no exemption and no bonus. Because every card is played over the
deal's thirteen tricks, the side holding her always takes exactly one extra trick, whatever it is
worth under that deal's own government and mode.

**Both pairs bank cumulatively, and the total never resets.** Traditional Tuppi and Multiplayer
Tupatro knock a leading pair back to 0–0 when it loses a deal, because that is tuppi's own rule for a
pair that _declared_ a rami and then lost it. Nobody declares here, so there is no lead to knock down
— the reset would have been the easiest bug to introduce by accident, since it lives inside the very
branch this mode's scoring otherwise resembles. The total can go negative, and it is shown that way;
the first pair to a measured target wins the match, exactly the shape the race, Traditional Tuppi and
Nami already have.

**Politiikka is not one of tuppi's own rules.** It comes from two of the project's own GitHub
issues — #49, the rotation and the Sofia card, and #63, the government and its party-capture
scoring, the team's own unfinished chat idea ("ööö...") — merged into this one mode on 2026-09-20,
having shipped one day apart as two separate rows. Neither the Oulunsalo senior tuppi club's rule
sheet (Antti Auer, 9 September 2022) nor korttipeliopas.fi knows a forced rotation, a government, a
four-deal term, or a card that overrides the trick winner or scores by party rather than by suit or
rank. What this mode keeps from those sources is the ordinary trick play alone — no trump, follow
suit, the ace high — and it presents the rotation, the government and the Sofia card as this game's
own invention throughout, the way Tuppi-Rummikub's laydown, Nami's point tables and
Rock-Paper-Scissors' two clubs already do.

- **The issue's own literal ±1 government scoring does not terminate**, so `GOV_POINT` and
  `OPP_POINT` are separate, measured constants rather than a ±1 pair — see [Balance](#politiikka)
  below for the proof and the candidate table.
- **The government is derived from the run's seed, not stored.** `governmentFor(seed, term)` uses the
  same salted-hash trick the party split itself does, so a resumed match keeps its government with no
  new saved field and no `SAVE_VERSION` bump.
- **The target is `POLITIIKKA_TARGET`, re-measured for the combined mode rather than inherited from
  either half** — see [Balance](#politiikka) below for the candidate table. Sofia changes which pair
  captures a trick and so feeds the party-capture scale directly, so neither half's own previous
  target could simply carry over; 100, the same number, clears the band again.
- **Its own board**, `tupatro-politiikka-v2` (moved up from v1 on 2026-09-20, since a v1 row was
  played on tuppi's own point table against the old target and cannot be compared against a
  party-point row), and its own saved slot at the same deal boundaries every other challenge uses — no
  other board moves.
- **No part of the roguelike shell**: no ante, no blind, no money, no shop, no jokers, no vouchers,
  no tuppipakka and no temput.
- **The bots keep the two clauses each half already had, and learn nothing new.** `chooseAI` treats a
  trick already holding Sofia as unwinnable and ducks accordingly, and separately reads whether the
  cards already on the table are worth taking under the deal's own government and mode, recomputed
  trick by trick with no randomness spent — no sense of _when_ to spend Sofia ahead of time, which
  government cards are still out, or of the term ahead. Every measured figure below is a bot
  measuring that bot, in the sense the balance section above explains generally.
- **Single player only.** Politiikka is not offered in the multiplayer lobby, cannot reach the wire,
  and a shared table never sees it.

The mode merged what had shipped as two separate rows one day apart — see
[`2026-09-19-politics-challenge-variant`](docs/specs/2026-09-19-politics-challenge-variant.md) and
[`2026-09-19-puoluepeli-party-mode`](docs/specs/2026-09-19-puoluepeli-party-mode.md), both now
`superseded` by
[`2026-09-20-combine-politics-modes`](docs/specs/2026-09-20-combine-politics-modes.md) — into the one
row above, under the name the owner and issue #49 both used for the whole idea.

## The challenges: Politix

**Politix is the ninth alternate rule set, and it is not tuppi at all.** It is ported from the
rule sheet of Touko Tahkokallio's _Politix_ (Onni Games, 2009), which the game credits in its rules
panel; neither tuppi source knows it. **Two, three or four players** compete in the Right (SUV), the
Centre (tractor) and the Left (bus): two players are two parties of one, three players (the default)
are three parties of one, and four players are two parties of two, the two parties drawn from the
three. Chairs left over sit out. Parties, politicians and the starting seat are drawn by lot, and in
a four-player game the partners' seats are drawn too, so partners sit side by side or across the
table at random (`2026-11-06-politix-show-played-cards-parties`; the sheet's p. 2 seats them side
by side, and this is the requester's own rule against it). Partners share their party's symbol and
counts and may not show each other their hands; only the viewing seat's hand is drawn. There are no tricks, no `Card` and no tuppi deck: its own action
cards, its own voter-group cards and a politician each.

- **Every turn begins with an automatic draw of three action cards (two when burnt out); then you
  play cards. Each play is either politicking cards (a take) or special cards, never both at once
  (the requester's own rule). Special cards may be played one play after another, before and after
  a take; voters
  can be won once a turn, and the turn ends only with End turn (the game ends on the End turn of the player who won
  the last voter card, the requester's rule; the sheet ends it at once); when burnt out you may rest, but only before
  anything has been played that turn.** The automatic draw is the
  requester's own house rule (`2026-11-06-politix-side-piles-refill-deck`): the sheet makes drawing
  and playing alternatives. The hand limit is ten, checked at the end of every turn, and a human
  past it chooses what to throw away in a visible step. The felt scales to its own box and lays the
  seats beside the voter cards on a wide felt and above them otherwise, so every seat's pile fits.
- **Eight voter-group cards lie face up**, refilled to eight when the turn ends rather than right after a take (the requester's own rule; the sheet refills at once, p. 4), so an event that surfaces acts from the next turn. The hand blocks mixing politicking cards with specials at selection. Choose one group and one tactic (argue, evade, charm,
  growl), play cards of that tactic plus wild coffee cards (Pullakahvit), and your power is the
  cards played plus your politician's skill, the active event's change, minus one per scandal of
  that group lying in front of you, plus the party symbol's +1 if the group is its own (SUV:
  white-collar, tractor: farmers, bus: workers). Power at least the group's need takes a card, and
  each further point takes one more of the same group. Only the cards the take needs are spent:
  the surplus (coffees first) goes back to the hand, the requester's own rule, since the sheet
  discards every played politicking card.
- **The 54-card action deck:** 9 of each of the four tactics, 6 coffees, 4 burnouts, 4 yesterday's
  news (Eilisen uutiset) and 4 scandals (Skandaali: two against hippies, one against blondes, one
  against youth). Specials can be played on a turn that takes nothing, one play after another (End turn ends it), and a take may come before or after them, once a turn. **Burnout** goes onto a seat
  of another party, never doubled, and is shed by resting or by news. **Scandal** goes in front of a
  seat of another party, stacks, and permanently takes one power off that seat's pull toward its
  group under every tactic. **News** removes one burnout or scandal in front of any playing seat,
  your own included; a party symbol is not such a card and can never be removed.
- **Four events**, each +1 to one tactic for everybody: beauty pageant (charm), age of reason
  (argue), recession (growl), doping scandal (evade).
- **The game ends on End turn after the last voter card is won** (none left on the table or in the voter deck; the requester's rule, the sheet ends it at once). The result table lists parties left, centre, right and circles the count that decided the game (p. 6). Each party's six group counts
  (zeros included) are sorted ascending and compared; the party whose weakest group is strongest
  wins, a full tie goes to the party with fewer turns, and equal turns is a draw (between the
  tied parties).

**What is the sheet's, the user's and this game's.** The sheet gives the taking
rule, the burnout and news rules, the scandal precedent (p. 5's "-1 toward hippies") and the scoring
(its worked examples are tests, the p. 4 one rebuilt without the +1 special this deck no longer
holds); blondes 3 charm, youth 3 growl, the recession's +1 growl and the party symbols' vehicles are
the sheet's. The 54-card split, the three specials' counts, tractor to farmers and hippies as the
argue-sensitive group are the requester's notes, which cite no source. Everything else is this
game's own and is constrained and tested: every group's four needs are a permutation of 3–6 with
the 3 on its home tactic (blondes charm, youth growl, hippies argue, white-collar argue, farmers
evade, workers growl), nine original politicians (three a party) with skills in 0–2 summing to 3,
the SUV's and the bus's groups, the +1 symbol bonus, the scandal groups, and three of the four
events' sizes. 42 voter cards (7 per group) are inferred from the sheet's scoring example. **Not
supported:** the sheet's five-player special rule (it needs a fifth seat). Every card lying in front
of a seat is drawn whole, in a wrapping pile, and the party symbols lie side by side at the bottom of
the felt's left column. This reworks `2026-11-03-add-politix-card-game-mode` and wins where they differ.

**Not resumable; playable from the lobby with up to four people.** No screen precedes its result,
so no snapshot is written and `rehydrate` refuses a payload naming the mode. It is a `LobbyId`
(`2026-11-04-politix-multiplayer-lobby`): the host picks 2, 3 or 4 players and seats them in chairs 0 to 1, 0 to 2 or 0 to 3 on the
room route or the code swap, the game's own `pxMove` AI plays any playing chair nobody takes, each
player sees only their own hand, and a shared display shows the public board. A networked game files
no board row. `NET_VERSION` is 24 (v14 seated the mode; v15 added the automatic draw and `pxPass`; v16 added the player count; v17 keeps the turn after a special-only play; v18 spends only the cards a take needs, keeps the turn after a take and refuses a play mixing politicking cards with specials; v19 refills the table at the end of the turn rather than after a take; v20 ends the game on End turn; v21 to v23 are tuppi's, see [How the bots play tuppi](#how-the-bots-play-tuppi) and [What comes from tuppi](#what-comes-from-tuppi), and v24 is [Multiplayer Tupatro](#the-challenges-multiplayer-tupatro)'s); every other mode's saves and boards are byte-identical.
The 200-game sweep below stays an all-AI measurement. Its board is `tupatro-politix-v1` at version 3 (turns under the automatic draw are not comparable with the old ones) — a result (won, drawn, lost) and
your party's turns, fewest first; rows from the two-party game are discarded by the version gate —
and the single-player screen reads it. See
[`2026-11-04-rework-politix-three-parties`](docs/specs/2026-11-04-rework-politix-three-parties.md).

## Seeds

Every run has a seed, shown at the top of the left rail — on a phone, on the game page the rail's
swipe ends on. The same seed and the same decisions produce the same run: identical deals, bosses and shop stock. Click the seed to change it;
the end screens offer a rerun of the run you just played.

Any string works as a seed. Generated ones are 8 characters and avoid the confusable
`O/0/I/1`. All game randomness runs through a generator derived from the seed, which also
makes the balance simulations reproducible.

## Saved runs

Closing the tab no longer throws the run away. The whole state is saved to `localStorage` under
`tupatro-run-v1` and the run resumes where it left off: the same seed, ante, money, jokers,
tuppipakka, support and shop stock.

The snapshot is taken **at screen boundaries only** — the blind select, the end of a deal, the
cash-out and the shop — so a reload resumes at the last of those, never in the middle of a
trick. Reloading mid-deal therefore rewinds to that screen, and since the generator's state is
part of the snapshot, the deal comes out exactly the same. Game over and victory clear the save,
so the next visit starts a new run; so does entering a seed of your own.

A visit lands on the start menu, and **Single player** then **Continue** is what resumes the saved
run — the boot already loaded it into the store, so the click only lowers the menu. Nothing is
written to `tupatro-run-v1` while the menu is up: a new run may still replace it, so what is on
disk stays what was on disk until the player has chosen. The menu itself is never saved.

Each of the seven alternate rule sets that reaches a screen before its result now saves the same
way, on a slot of its own (`tupatro-run-rummikub-v1`, `tupatro-run-race-v1`, `tupatro-run-tuppi-v1`,
`tupatro-run-tupatro-v1`, `tupatro-run-nami-v1`, `tupatro-run-namihard-v1`,
`tupatro-run-politiikka-v2`) at the same screen boundaries — Politiikka's own slot moved to v2 on
2026-09-20 alongside its board, when the mode merged with the retired Puoluepeli and started banking
a scale a v1 slot's mid-deal state cannot be read back into.
Rock-Paper-Scissors is the one exception: it reaches no screen at all before its result, so it has no
run slot to save. A row on the single-player screen draws its own **Continue** whenever its slot —
or the game this window is already in — has something to resume, with a line above the best result
saying where: the deal reached for Tuppi-Rummikub, or the deal and both pairs' totals for a match.
**Booting still only ever resumes the main run**: a reload opens the start menu over it exactly as
before, and a challenge in progress waits on its own row rather than resuming itself. **Play** on a
row with something saved asks first, since starting over would lose it; a row with nothing saved
starts straight away. A two-human offline board saves and resumes nothing, on any of the seven
keys — the roguelike shell and every alternate rule set alike belong to one seat.

A finished run still leaves a trace. The best ten are kept under a second key,
`tupatro-scores-v1`, which the run snapshot's clearing never touches: game over wipes
`tupatro-run-v1` and the board stands. A row holds the seed, the ante and blind the run reached,
the total of every blind score it banked at cash-out, and whether it was won — the blind a run
dies on banks nothing, so it counts nothing. The board is drawn on the game-over and victory
screens, sorted won runs first, then by ante, then by score, and the **seed is shown so a run
worth having is replayable**: type it into the seed dialog and the same deals come back. The same
board is one button away from anywhere else: the rail's SCORES button opens it while a deal is
running, and the blind select, the shop, the deal end and the cash-out each carry the same button,
because their overlay covers the rail. Away from a game it is behind **Single player** on the start
menu, with the run it records. Opened mid-run it lists finished runs only, since the run
in progress has no result yet; closing it gives back whatever was underneath.

The save format carries a version, and **a run saved by an older version is discarded, not
migrated** — the next visit starts a new run instead. That has now happened twice. The first time
the state stopped counting tricks as "ours" and "theirs" and started counting them by partnership:
two fields went away, so an old snapshot describes a shape the game no longer has, and loading it
would report 0–0 for a deal already half played. The second time the money, the jokers, the
vouchers and the tuppipakka stopped being the run's and became a _seat's_, so seventeen fields
moved into a record of their own — a snapshot from before that carries a purse and an inventory
under names nothing reads any more, and a run resumed from it would start over at six dollars with
none of the jokers it had bought.

Both of those older saves are **discarded now**, so the rule above holds with no exception. Each
change did ship a temporary upgrade that carried the runs already in flight across — the money and
the jokers folded into the seat that was playing them, which is exactly the wallet those values
belonged to — but an upgrade like that buys a few days of grace, not a permanent home, and both
have since been deleted. Every run still saved by either older version is gone with them: that is
the loss the upgrades postponed rather than prevented. Only ever one such upgrade existed at a
time, so no chain of them ever formed, and none exists today.

Before that the version had deliberately _not_ been bumped three times over, because each of
those changes only ever _added_ a field and a missing field simply arrives at the value a fresh
run would give it. The most visible of the three: a run saved before the scoreboard shipped
resumes intact but with its running total at `0`, so it under-reports itself once on the board.
Throwing every save in flight away for that would have been the worse of the two.

## Balance

Measured, not guessed. Simulation runs the real game headlessly — see `src/test/bot.ts` — and the
figures below were re-measured over **600 seeded runs** (`SEED0`…`SEED599`) of `basicPolicy`, a bot
that plays mediocre tuppi and buys nothing at all: **1,831 blinds**. The main run, the laydown, the
race and Traditional Tuppi were re-measured on 29 December 2026, when the opponents and the partner
learned to look ahead ([`2026-12-29-bots-look-ahead`](docs/specs/2026-12-29-bots-look-ahead.md)),
and all but the laydown once more when they learned to count the whole hand before they declare
([`2026-12-29-rami-nolo-choice`](docs/specs/2026-12-29-rami-nolo-choice.md)).
The other modes and the side deck carry the date or the spec they were measured for; Nami,
Politiikka, Politix and Rock-Paper-Scissors were checked that day to play out identically before
and after.

| Figure                                                    | Measured              |
| --------------------------------------------------------- | --------------------- |
| Median blind score                                        | 1,344                 |
| Mean blind score                                          | 1,740                 |
| Blinds scoring nothing at all                             | 24%                   |
| Clear rate by blind (small / big / small boss / big boss) | 77% / 67% / 59% / 51% |

**For this bot the main run hardly changed, because the partner got better too.** With the old bots,
measured by the same script on the same day: 1,973 blinds, median 1,436, mean 1,845, 22% scoring
nothing, cleared 79% / 70% / 64% / 53%.

**For a better player it got clearly harder.** The same run with three kinds of player, nobody buying
anything: first against the old bots, then with bots that look ahead, then with bots that also count
the whole hand:

| The player                    | Blinds cleared per run | Clear rate      | Median blind          |
| ----------------------------- | ---------------------- | --------------- | --------------------- |
| `basicPolicy` (600 runs)      | 2.29 → 2.17 → 2.05     | 70% → 68% → 67% | 1,438 → 1,353 → 1,344 |
| Plays like the old bots (300) | 5.26 → 2.81 → 2.70     | 84% → 74% → 73% | 2,292 → 1,559 → 1,539 |
| Plays like the new bots (300) | 8.67 → 5.31 → 5.04     | 90% → 84% → 83% | 2,831 → 2,292 → 2,241 |

Looking ahead changed that by −0.12 ± 0.22, −2.44 ± 0.47 and −3.37 ± 0.69 blinds a run, and the new
count by −0.12 ± 0.11, −0.11 ± 0.23 and −0.27 ± 0.39. For the two stronger players nearly all of it is
the looking ahead; for `basicPolicy` both steps are small, and only the second is clear of zero. The last player declares as the bots do, so in its last step its own choice changed too.

A weak player is carried by the partner; a strong one gains less from that than it loses to two
better opponents. **No ante threshold was moved for it**, so the ladder is steeper than it was for
anybody who plays well, and whether to lower it is an open question.

Per ante, and how far the bot gets:

| Ante          | 1     | 2   | 3   | 4–10        |
| ------------- | ----- | --- | --- | ----------- |
| Blinds played | 1,574 | 245 | 12  | 0           |
| Cleared       | 68%   | 60% | 50% | not reached |

All 600 runs ended in game over, the furthest at ante 3, so **antes 4 to 10 are unmeasured**: a
bot that never buys a joker does not reach them. The two top thresholds, 16,000 and 25,000 at
antes 9 and 10, therefore stand as set rather than as measured — which is a fact about the bot,
not a claim that the top of the ladder is tuned. Measuring it needs a policy that shops.

Mean blind score per boss, from the same runs. The samples are 28–64 blinds each, so read them as
a sanity check on the pools rather than as a ranking:

| Boss                        | Blind      | Blinds | Mean  | Cleared |
| --------------------------- | ---------- | ------ | ----- | ------- |
| Mean Multiplier (`kitsas`)  | small boss | 59     | 1,404 | 46%     |
| Forced Rami (`pakkorami`)   | small boss | 64     | 1,512 | 56%     |
| Forced Nolo (`pakkonolo`)   | small boss | 59     | 1,371 | 46%     |
| Spade Ban (`patakielto`)    | small boss | 61     | 1,766 | 64%     |
| Court Collapse (`kuvakato`) | small boss | 62     | 1,769 | 65%     |
| Taxman (`verokarhu`)        | small boss | 59     | 2,541 | 78%     |
| Red Ban (`punainen`)        | big boss   | 37     | 1,366 | 54%     |
| Handbrake (`kasijarru`)     | big boss   | 28     | 1,503 | 61%     |
| At Random (`umpimahka`)     | big boss   | 35     | 829   | 26%     |
| Rush (`kiire`)              | big boss   | 36     | 1,012 | 36%     |
| Grey Spell (`harmaus`)      | big boss   | 32     | 1,792 | 56%     |
| Trick Ban (`temppukielto`)  | big boss   | 47     | 2,220 | 68%     |

Taxman costs money rather than score, and Grey Spell costs a side deck this bot barely uses, so
both score high here; a player who has bought cards feels them where the bot does not.

**Trick Ban's row is not a measurement of Trick Ban.** `basicPolicy` buys nothing, so it never
holds a consumable, and a boss that stops consumables from firing takes nothing from it: the 2,220
above is the draw of the seeds and no more, which is why the boss reads as the mildest of the harsh
pool. Its real cost is **unmeasured**, and measuring it needs a policy that
shops — the same gap Grey Spell's row has.

**The two forcing bosses are the clearest case of a bot measuring the bot.** Both take the
declaration away, and `basicPolicy` declares by counting court cards — so what they remove from it
is nearly nothing. Forced Nolo still lands at the hard end of the mild pool, because it hands rami
to an opponent, and the opponents play one well now; that is also what puts sooli on the table more
often than any other blind. A player who reads a hand and picks the line loses more than the bot
does.

### The challenge

Measured the same way, over **200 seeded runs** of `playChallenge` with `basicPolicy` — which
plays the trick phase as it plays any rami and lays out with `chooseLaydown`, the **same greedy
search the opponents use**. That is the caveat on every number here: a player who splits and
merges combinations scores more than this, so read the table as a floor rather than as par.

| Over 200 seeded runs | Median | Mean  | 10th–90th | Min | Max   |
| -------------------- | ------ | ----- | --------- | --- | ----- |
| Run (four deals)     | 612    | 630.8 | 408–862   | 282 | 1,040 |
| One deal (800 total) | 150    | 157.7 | —         | 0   | 416   |

The build before the bots looked ahead measures a median of 654 and a mean of 643.0 by the same
script. The difference is about the size of its own error (−12 ± 22), so it is not evidence of a
harder mode.

**No run scored below zero, and no deal did either** — the bot always finds something to lay, and
the pips of a hand of 24 or 28 cards outweigh what is left over. A negative score is reachable
(nothing clamps it) but it takes a hand that cannot move, which the greedy search almost never
has.

### The race

**The target remains 12,000; scoring remains cumulative, with zero for both pairs on a bust.**
The original target study is historical: two policies over `RACE0`…`RACE399`, 60 deals each
(48,000 total), with no accepted sooli, gave the AI-style policy a median of seven deals at
12,000 versus ten at 15,000. That supported choosing 12,000 then; it is not current pace or a
termination guarantee. The old accept-every-offer sample (median 11, maximum 27) is historical
too. Current measurements below include bot offers in both match modes, and bots that look ahead.

**Measured 29 December 2026, with bots that look ahead and count the whole hand.** Each row is 400
seeds `TRAD0`…`TRAD399`, using `playRace(seed, policy, 1, 1000, mode)` with `mode` equal to
`"race"` or `"tuppi"`, one human and three AI seats. Percentiles use nearest rank. Policies:

- **A:** `basicPolicy`, with declaration from `aiDeclare` and
  `chooseCard: (g, p) => chooseAI(g, p, makeRng(g.rngState)).uid`; the human declines sooli.
- **B:** unchanged `basicPolicy`; the human declines sooli.
- **C:** `basicPolicy` accepting every human sooli offer.

Bots use the conservative acceptance rule in all three. **A is not fully symmetric sooli
play:** the human always declines while bots may accept. Owner wins means the run owner's pair.

| Mode        | Policy | Total deals | Median | Mean    | p10–p90 | Min–max | ≥15 deals | Owner wins |
| ----------- | ------ | ----------- | ------ | ------- | ------- | ------- | --------- | ---------- |
| Race        | A      | 3,129       | 8      | 7.8225  | 4–11    | 1–15    | 0.25%     | 47.5%      |
| Race        | B      | 2,509       | 6      | 6.2725  | 3–9     | 1–14    | 0%        | 5%         |
| Race        | C      | 4,323       | 10     | 10.8075 | 5–18    | 1–25    | 21.5%     | 25%        |
| Traditional | A      | 11,787      | 22     | 29.4675 | 5–65    | 2–203   | 65.5%     | 49.25%     |
| Traditional | B      | 4,864       | 9      | 12.16   | 3–25    | 1–62    | 28.75%    | 2.25%      |
| Traditional | C      | 3,008       | 5      | 7.52    | 3–15    | 1–33    | 10.25%    | 1.25%      |

Bot decisions, excluding human offers and attempts:

| Mode        | Policy | Offers | Attempts | Held | Bust |
| ----------- | ------ | ------ | -------- | ---- | ---- |
| Race        | A      | 3,934  | 48       | 32   | 16   |
| Race        | B      | 3,317  | 33       | 25   | 8    |
| Race        | C      | 4,102  | 41       | 25   | 16   |
| Traditional | A      | 15,018 | 154      | 88   | 66   |
| Traditional | B      | 6,402  | 65       | 42   | 23   |
| Traditional | C      | 2,911  | 28       | 21   | 7    |

The heuristic still accepts rarely, and it holds more often than it used to: **88 of 154 accepted
bot soolis held** in Traditional A (57%), against 72 of 170 (42%) before the partner chose the card
it gives back and the soloist learned to duck high. All **2,400 matches / 29,620 deals** completed
without stalls. This proves completion for these seeds and policies, not a bound on every match or
a human play-time estimate.

**The new count did not move the pace.** The build before it, by the same script on the same day: Race A
3,151 deals and median 8, Traditional A 11,659 deals and median 22. **Looking ahead did**, in
Traditional Tuppi: 15,706 deals and median 30 with the old bots. A deal had come to be worth more,
12.3 points on average against 11.1, so fewer won deals reach 52. The race kept its pace and its
target through both. A lead is lost back as often as ever: 32% of deals reset one in all three
builds.

### How much better the bots play

Measured by dealing every hand twice in the real game with the two pairs swapped, so that the cards
cancel out, on 2,400 deals that no rule was tuned on. Every ± in this section is a 95% interval. The unit is the difference between the pairs
in tuppi's own points, for a deal that is typically worth four to twelve.

| New bots against the ones they replace | Points a deal | Tricks in rami | Tricks in nolo |
| -------------------------------------- | ------------- | -------------- | -------------- |
| Card play alone                        | +7.09 ± 0.24  | +1.10          | −1.87          |
| Card play and declaration              | +7.05 ± 0.25  | +1.13          | −2.06          |

The declaration in that table was the first one, 8.5 points of court cards. The one the bots use now
adds a little: **+0.25 ± 0.09 points a deal** over it on 7,387 mirrored deals.

Over whole Traditional matches the new pair beat the old one in **359 of 360**. That says how weak
the old play was — it opened with every ace it held and ducked an ace with the two — and not how
strong the new one is against a person, which nothing here measures. A second script written
separately, on other seeds, agrees: +7.01 ± 0.24, +7.11 ± 0.25 and 358 of 360.

How each part was chosen, against the best version without it:

- **Rules written by hand came first**, and were worth about +4.6 on the old bots. The look-ahead
  beat those by a further 2.1 in its first version and replaced them.
- **200 imagined deals.** From 50 to 100 was worth 0.7, from 100 to 200 another 0.6, from 200 to 400
  0.35 ± 0.35. Dropping the worse half of the cards every 50 deals halves the thinking time, to about
  a millisecond a card, and costs −0.01 ± 0.15.
- **How the imagined players lead matters more than how they follow.** Teaching them to keep an ace
  as the way back in was worth 0.86 ± 0.28. Forbidding the bot itself to lead an ace was worth
  nothing (−0.29 ± 0.25), so it is free to: it opens a rami
  with one from about one hand in eight that holds one, where the old bots always did.
- **Not worth their code, and left out:** guessing at hands from the declarations (+0.05 ± 0.36),
  and declaring by playing the deal out (+0.24 ± 0.19).
- **10 points of the whole hand for a rami.** 39,535 real decisions were played out both ways, once as
  rami and once as nolo, to see what a hand is worth. With the same court cards, three or more tens
  and nines made rami three points better than none or one, and a missing suit made it worse than a
  hand with three cards in its shortest. Against the old 8.5 points of court cards, on mirrored
  deals: a limit of 9.5 is worth +0.03 ± 0.08, **10 +0.25 ± 0.09**, 10.5 +0.22 ± 0.10 and 11
  +0.02 ± 0.13.
- **What else a player looks at is already in that count.** Points of their own for a long suit, for
  two honours together, for a stopper or against a bare honour measured no better than leaving them
  out, and some of them worse. A formula fitted to every rank and the shape, and playing 200 imagined deals
  both ways, came out level with the rule, so the one a person can be told was kept.
- **Rami is called on 26% of hands**, 62% of those with exactly two aces, and 74% of the ramis hold.
  Nolo is played in 15% of deals. The first look-ahead build had 27%, 69%, 73% and 13%, and the old
  bots 23%, 59%, 76% and 21%.

### Traditional Tuppi

**The target stays 52, with the same reset banking and 24/24 raw sooli outcomes.** A reset
awards neither pair points. The samples above recorded **3,798 / 1,301 / 745 resets**
for A / B / C. Traditional A's median is **22 deals**, much longer than Race A's eight;
B and C are lopsided losses, not evidence that the rule itself became a quick match.

**Historical comparison, not current pace:** before this feature, baseline `4863da9` on the
same A seeds measured Race mean **8.0725**, median **8**, and Traditional mean **41.835**,
median **30.5**, maximum **225**. With both defenders offered a sooli the Traditional mean was
39.265 and the maximum **284**, until the bots learned to look ahead. The still earlier eight-deal
Traditional median measured cumulative banking, not the current reset rule. Intermediate
measurements before the UID-canonical return are superseded and are not used here.

**In the main roguelike run bot defenders may solo too, and only the soloist's pair banks a sooli**
(`2026-09-16-ai-takes-sooli-when-sensible`). Over the **200 seeds `SEED0`…`SEED199`,
`playRun(seed, basicPolicy)`**, with bots that look ahead and count the whole hand:
**1,534 deals, mean deal score 720.659061**. By the same script on the same day the build before
gave 1,519 deals at mean 739.877551, and the old bots 1,440 at 763.928472; steps this size are
within the noise of a sample this small. Blind clear rate by ante: **69% (374/540) at ante 1, 62%
(53/86) at ante 2, 2 of 3 at ante 3**; no run in the sample reached ante 4, and all 200 ended in game over.
`playRun` leaves the deal that ends a run out of its deal list, so the whole sample is 1,734 deals:
they hold **19 accepted bot soolis, 6 of them busted**. `basicPolicy` never accepts a sooli itself.

**A "before" figure has to be measured in the tree it names**, on the same day, by the same script
as the "after" — quoting a number from an earlier README is how a change gets credited with an
effect it did not have, and an earlier version of this paragraph did exactly that. These are
headless results; the
[feature verification record](docs/specs/2026-09-09-both-defenders-sooli.md#implementation-and-verification-record)
for the both-defenders spec documents that spec's own gates, mutations and browser checks.

### Multiplayer Tupatro

**The target stays 52, unchanged from Traditional Tuppi — this mode adds no new arithmetic, and
Ikiliikkuja does not move it either.** Re-measured 18 September 2026, in this tree, for
`2026-09-18-king-of-clubs-ikiliikkuja`: 200 seeds `TUPATRO0`…`TUPATRO199`, `humans: 4` (every seat
human, since bots never spend a temppu but do trigger the ♣K's draw), `playRace(seed, basicPolicy,
4, 2000, "tupatro")`, run twice on the identical seeds — once with the ♣K an ordinary king (the
_before_ row, this deal's own supply loop with the new draw site reverted) and once with
Ikiliikkuja live (the _after_ row) — plus the Traditional Tuppi baseline, unaffected by this
change and left at its 16 September figure. Every match in both Multiplayer Tupatro runs finished.

| Mode                    | Deals | Median | Mean   | p10–p90 | Min–max | Deals with a temppu spent |
| ----------------------- | ----- | ------ | ------ | ------- | ------- | ------------------------- |
| MP Tupatro — before ♣K  | 4,025 | 15     | 20.125 | 4–43    | 2–111   | 95.03% (3,825/4,025)      |
| MP Tupatro — after ♣K   | 4,015 | 14.5   | 20.075 | 4–45    | 2–97    | 99.03% (3,976/4,015)      |
| Traditional (unchanged) | 3,137 | 12     | 15.69  | 4–29    | 2–74    | n/a                       |

**The before row does not match the 16 September figure this table used to carry (3,825 deals,
94.77% spent), and the gap is the counting method, not the game.** That figure came from an
external script not kept in the tree; this one is a `describe`/`it` block written for this spec,
reverted and rerun on the identical code path to produce the before row, then restored to measure
the after row — see this file's Balance intro on re-measuring in the tree the claim is about
rather than trusting an old number. The comparison that matters is the two rows here, taken the
same way on the same day.

**Ikiliikkuja moves the pace only a little, and moves the spend rate more.** The median drops half
a deal and the mean two hundredths — noise at this sample size — while the maximum falls from 111
to 97: a fourth source of temput gives `basicPolicy`'s box one more way to refill after a
Kannanvaihto or Tikkivarkaus empties a slot, which is also why the share of deals spending one
climbs from 95.03% to 99.03%. **This measures the bot, not the mechanic** — see this file's
Balance intro on that point generally, and CLAUDE.md's note on the side deck specifically:
`basicPolicy.useTrick` is one stated rule (first legal, box full), not a considered choice of
_which_ temppu or _when_, and it does not decide whether to play the ♣K for its draw at all — a
thinking player's pace, and the ♣K's own value, could differ either way.

**A four-human Traditional Tuppi baseline is new here too**, and it is not the same figure as the
one-human, three-bot Traditional row in the previous section (median 22, mean 29.4675): with every
seat human, `basicPolicy` never accepts a sooli and the game runs faster — median 12, mean 15.69,
on the identical 200 seeds. The two rows in this table are therefore comparable to each other and
to nothing above.

### Nami

Both variants' targets were measured the same way the race's and Traditional Tuppi's were: 200
seeded matches per variant, `NAMIM0`…`NAMIM199` (easy) and `NAMIHM0`…`NAMIHM199` (hard), all four
seats AI, walked with `chooseAI`'s Nami branch (see `game/ai.ts`) and no human offers to complicate
sooli — there is no sooli in this mode at all. Because `matchOver`/`raceWinner` only ever ask
`max(raceScores) >= target`, one simulation per seed answers every candidate target at once: each
seed was played to a target far past any candidate (100,000), and every round-number target's
crossing deal was read back off that one trajectory.

| Candidate target | Easy median | Easy mean | Easy p90 | Easy max | Hard median | Hard mean | Hard p90 | Hard max |
| ---------------- | ----------- | --------- | -------- | -------- | ----------- | --------- | -------- | -------- |
| 40               | 10          | 10.91     | 16       | 20       | 3           | 3.02      | 5        | 12       |
| 100              | 34          | 33.48     | 44       | 50       | 9           | 10.04     | 17       | 36       |
| 120              | 43          | 41.87     | 52       | 58       | 12          | 13.35     | 23       | 36       |
| 140              | 51.5        | 50.34     | 63       | 68       | 15          | 16.64     | 31       | 52       |
| 160              | 58          | 57.99     | 72       | 80       | 17          | 20.59     | 36       | 54       |
| 180              | 67          | 65.97     | 82       | 89       | 21          | 23.80     | 42       | 67       |

(The full candidate sweep tried 15, 20, 25, 30, 35, 40, 50, 60, 70, 80, 90, 100, 120, 140, 160,
180, 200 and 220; every one of the 200 seeded matches finished at every candidate in both
variants, which is the `sum = 4n` termination proof holding in practice as well as in
`nami.test.ts`.)

**The spec's band is a median between 8 and 20 deals with a 90th percentile at 35 or fewer.** The
easy variant's own starting guess, **40**, already clears both (median 10, p90 16) and ships
unchanged. The hard variant's starting guess, **180**, does not: its median is 21, one deal past
the band's top. The next candidate down, 160, fixes the median (17) but not the 90th percentile
(36, one over the ceiling). **140** is the closest round number to the original guess that clears
both bars — median 15, p90 31 — so it ships in place of 180.

**A bot measures the bot, and Nami's is a deliberately simple one.** `chooseAI`'s Nami branch asks
only "is the trick on the table worth taking right now", under the deal's own point table, and
reuses the existing win/duck card-picking machinery with that answer — it does not look ahead to
cards not yet played, does not read its own hand's shape, and does not know the hard variant's
10-is-a-prize trap. It draws no random number, so a Nami deal replays identically from its seed.
Tuning the heuristic, or measuring a stronger one, is a balance change of its own.

### Rock-Paper-Scissors

`RPS_ROUNDS` and `RPS_HAND` are both 12, the requirement's own numbers rather than measured ones —
they are one number twice, since a hand is spent one card per round. The throw table is not a lever
either: it is asymmetric by arithmetic (above), not by tuning. What _is_ measured, headlessly
through `drive.ts`'s `act`/`advance` and no browser, is that the **asymmetry is between the throws
and not between the players**, that the opponent reveals uniformly, and that the honours — the two
club honours and Sofia alike — are absolute.

**500 seeded matches**, `RPSM0`…`RPSM499`, every one settled in exactly 12 rounds — 6,000 rounds and
12,000 revealed cards, re-measured after `2026-09-25-rps-draw-higher-card-wins` broke a same-throw
round by rank instead of tying it (every figure below reflects that). Both sides reveal uniformly
at random from what they hold (the player's choice comes from a second seeded generator, so the
sweep is reproducible):

| Result | Matches | Share  |
| ------ | ------- | ------ |
| Won    | 197     | 39.40% |
| Lost   | 186     | 37.20% |
| Drawn  | 117     | 23.40% |

383 matches were decided, so a fair table puts the won/lost split at 191.5 ± 3σ = ±29.4. The
observed gap is **11** — inside it, which is the assertion, not the prediction: with both sides
drawing uniformly from the same deck any real asymmetry would be a bug. **0 of the 6,000 rounds
tied (0.00%)**, down from the pre-tie-break sweep's 20.07% — the deck holds one of each card, and
a same-throw pairing is now broken by rank rather than left equal, so no round can tie any more; a
drawn match is still possible and did happen 117 times, since two round tallies can still land
equal after twelve decided rounds.

Revealed suit shares came to ♠ 24.73%, ♥ 25.03%, ♦ 25.12%, ♣ 25.13% against the deck's own 25% each
— the opponent is not over-drawing a suit. What the table's asymmetry costs is visible in the same
sweep, as the share of rounds a throw won when it was revealed — every round now has a winner, so
these are all higher than the pre-tie-break sweep's, which credited nothing to either throw on a
same-suit tie:

| Throw          | Wins when revealed |
| -------------- | ------------------ |
| Rock           | 40.24%             |
| Paper          | 37.17%             |
| Scissors       | 58.53%             |
| Aluminium foil | 60.75%             |

And the honours are absolute, as the rule says: across 226 rounds in which a ♣K was revealed it
**never** lost one, across 236 ♣Q rounds it never lost to anything but the ♣K, and across 233
rounds in which Sofia herself was revealed she **never won a single one** — the mirror image of the
same guarantee. 360 of the 500 matches (72.0%) dealt at least one club honour into the twenty-four
cards, so a match is usually a match with a trump in it somewhere; Sofia, dealt from the same
52-card deck, appears about as often.

**This whole sweep covers the solo path only.** A second human at the lobby's other chair reveals
its own choice rather than drawing uniformly from a seeded `Rng`, so there is no distribution here
to re-measure against a person — the throw table's own asymmetry (between throws, never between
players) is the only claim that still holds against either kind of opponent.

### Politiikka

The issue's own literal reading of the government scoring — a government card worth +1, an
opposition card worth −1 — does not terminate: every one of the 52 cards is captured exactly once a
deal, so a government of `k` parties (`4k` cards, one per suit per party) makes a hallituspeli's two
pairs sum to exactly `4k` and an oppositiopeli's to exactly `-(52 - 4k)`, and a whole term (two of
each) to `16k - 104`. At `k = 3`, the smallest legal government, that is **−56**: the two pairs'
combined total drifts downward and a match against a positive target can never end. Generalised to
separate weights, a term sums to `8k·GOV_POINT - 2(52 - 4k)·OPP_POINT`, strictly positive at every
legal `k` iff **`3·GOV_POINT > 10·OPP_POINT`** (the worst case is `k = 3`), which is this mode's
termination proof and is pinned in `puolue.test.ts` over the real deck for `k = 3, 4, 5`. Sofia does
not break it: she redistributes which pair a trick's value goes to, but every card is still captured
by exactly one pair exactly once, so the deal's two-pair sum is unaffected by her rule —
`reducer.test.ts` re-confirms the same inequality with her rule live, on top of the static proof.

`(GOV_POINT, OPP_POINT) = (4, 1)` were measured, unchanged, before Politiikka and its own government
half merged into one mode: `3 × 4 = 12 > 10`, while `3 × 3 = 9` does not clear `10`, so `(4, 1)` is
the smallest integer pair that satisfies the inequality at all.

`POLITIIKKA_TARGET` was **re-measured from scratch on 2026-09-20**, when the mode's two halves
merged: Sofia changes which pair captures a trick, so she feeds the party-capture scale directly,
and the target either half shipped under (both were 100, on two different scales) could not simply
be assumed to survive combining them. Measured the same way the race's and Nami's targets were:
**200 seeded matches**, `POLIMEASURE0`…`POLIMEASURE199`, all four seats AI, with both rule clauses
live (`chooseAI`'s Sofia clause — a trick already holding her cannot be won — and its
party-capture `wantsTricks` reading). Because `endHand` never resets here, `raceScores` grows
without bound deal after deal, so one simulation per seed, played far past any candidate target,
answers every candidate at once by reading back the deal at which each candidate's target was first
crossed.

| Candidate target | Median | Mean   | p90 | Max | Unfinished |
| ---------------- | ------ | ------ | --- | --- | ---------- |
| 70               | 5      | 5.480  | 9   | 15  | 0/200      |
| 80               | 5      | 6.560  | 11  | 17  | 0/200      |
| 90               | 7      | 7.820  | 13  | 17  | 0/200      |
| 100              | 9      | 9.120  | 13  | 21  | 0/200      |
| 110              | 11     | 10.550 | 15  | 23  | 0/200      |
| 120              | 11     | 11.870 | 17  | 25  | 0/200      |
| 130              | 13     | 13.000 | 19  | 25  | 0/200      |

**The spec's band is a median between 8 and 20 deals with a 90th percentile at 36 or fewer.** 70, 80
and 90 miss it (median under 8 — the government's own free trick and Sofia together pay out faster
than either half did alone). **100** is the smallest candidate that clears the band — median 9, p90
13 — every one of the 200 matches finishing at every candidate tried, which is the termination proof
above holding in practice as well as on paper. It ships at the same number Politiikka's own half
shipped under before the merge, which is coincidence rather than a carried-over reading: this run
measured the combined mode from scratch, with both rule clauses live.

**A bot measures the bot, and this mode combines the shallowest clause from each half.** `chooseAI`
learns only that a trick already holding Sofia cannot be won, and separately, whether the cards
already on the table are worth taking under the deal's own government and mode; it never counts
which government cards are still out, never reads the rotation or a term ahead, and does not weigh
a government deal's free trick against an opposition deal's forced one or against timing Sofia. An
oppositiopeli is never worth taking at all under this reading, so both sides duck every trick in
one. Teaching either clause to plan ahead is a balance change of its own, and every figure above is
this bot's pace, not a claim about how a thinking pair would play the mode.

The issue's own literal reading of the government scoring — a government card worth +1, an
opposition card worth −1 — does not terminate: every one of the 52 cards is captured exactly once a
deal, so a government of `k` parties (`4k` cards, one per suit per party) makes a hallituspeli's two
pairs sum to exactly `4k` and an oppositiopeli's to exactly `-(52 - 4k)`, and a whole term (two of
each) to `16k - 104`. At `k = 3`, the smallest legal government, that is **−56**: the two pairs'
combined total drifts downward and a match against a positive target can never end. Generalised to
separate weights, a term sums to `8k·GOV_POINT - 2(52 - 4k)·OPP_POINT`, strictly positive at every
legal `k` iff **`3·GOV_POINT > 10·OPP_POINT`** (the worst case is `k = 3`), which is this mode's
termination proof and is pinned in `puolue.test.ts` over the real deck for `k = 3, 4, 5`. Sofia does
not break it: she redistributes which pair a trick's value goes to, but every card is still captured
by exactly one pair exactly once, so the deal's two-pair sum is unaffected by her rule —
`reducer.test.ts` re-confirms the same inequality with her rule live, on top of the static proof.

`(GOV_POINT, OPP_POINT) = (4, 1)` were measured, unchanged, before Politiikka and its own government
half merged into one mode: `3 × 4 = 12 > 10`, while `3 × 3 = 9` does not clear `10`, so `(4, 1)` is
the smallest integer pair that satisfies the inequality at all.

`POLITIIKKA_TARGET` was **re-measured from scratch on 2026-09-20**, when the mode's two halves
merged: Sofia changes which pair captures a trick, so she feeds the party-capture scale directly,
and the target either half shipped under (both were 100, on two different scales) could not simply
be assumed to survive combining them. Measured the same way the race's and Nami's targets were:
**200 seeded matches**, `POLIMEASURE0`…`POLIMEASURE199`, all four seats AI, with both rule clauses
live (`chooseAI`'s Sofia clause — a trick already holding her cannot be won — and its
party-capture `wantsTricks` reading). Because `endHand` never resets here, `raceScores` grows
without bound deal after deal, so one simulation per seed, played far past any candidate target,
answers every candidate at once by reading back the deal at which each candidate's target was first
crossed.

| Candidate target | Median | Mean   | p90 | Max | Unfinished |
| ---------------- | ------ | ------ | --- | --- | ---------- |
| 70               | 5      | 5.480  | 9   | 15  | 0/200      |
| 80               | 5      | 6.560  | 11  | 17  | 0/200      |
| 90               | 7      | 7.820  | 13  | 17  | 0/200      |
| 100              | 9      | 9.120  | 13  | 21  | 0/200      |
| 110              | 11     | 10.550 | 15  | 23  | 0/200      |
| 120              | 11     | 11.870 | 17  | 25  | 0/200      |
| 130              | 13     | 13.000 | 19  | 25  | 0/200      |

**The spec's band is a median between 8 and 20 deals with a 90th percentile at 36 or fewer.** 70, 80
and 90 miss it (median under 8 — the government's own free trick and Sofia together pay out faster
than either half did alone). **100** is the smallest candidate that clears the band — median 9, p90
13 — every one of the 200 matches finishing at every candidate tried, which is the termination proof
above holding in practice as well as on paper. It ships at the same number Politiikka's own half
shipped under before the merge, which is coincidence rather than a carried-over reading: this run
measured the combined mode from scratch, with both rule clauses live.

**A bot measures the bot, and this mode combines the shallowest clause from each half.** `chooseAI`
learns only that a trick already holding Sofia cannot be won, and separately, whether the cards
already on the table are worth taking under the deal's own government and mode; it never counts
which government cards are still out, never reads the rotation or a term ahead, and does not weigh
a government deal's free trick against an opposition deal's forced one or against timing Sofia. An
oppositiopeli is never worth taking at all under this reading, so both sides duck every trick in
one. Teaching either clause to plan ahead is a balance change of its own, and every figure above is
this bot's pace, not a claim about how a thinking pair would play the mode.

### Politix

200 seeded games, all three parties and the sitting-out chair played by the AI (the default three players;
the other counts follow) (`playPolitix` in
`src/test/bot.ts`; seeds `PXM0`…`PXM199`), every one finishing well inside `PX_TURN_CAP` (600) with
the table and voter deck empty and all 42 voter cards taken:

| Figure                          | Measured             |
| ------------------------------- | -------------------- |
| Median turns (all seats summed) | 26                   |
| 25th / 75th / 90th percentile   | 24 / 27 / 28         |
| Shortest / longest              | 20 / 34              |
| Mean                            | 25.8                 |
| Right / Centre / Left wins      | 62 / 61 / 77         |
| Drawn                           | 0                    |
| Share of decided games          | 31.0 / 30.5 / 38.5 % |

**These figures are measured under the automatic draw of
`2026-11-06-politix-side-piles-refill-deck`.** Drawing every turn roughly triples the pace, so the
games are short: the spec's first band (a median of 30 to 150 turns) was written for the old turn
and the median came out at 26. A human lowered the floor to 20 rather than re-tune needs, deck
counts or the AI; the spread is tight (20 to 34) and the parties' shares of 20 to 47 % hold, so
nothing else was changed. This replaces the two-party game's figures (median 67 turns, party 0 at 50.8 %). **A bot
measures the bot**: `pxMove` takes the play that wins the most cards, then plays news on its own
burnout or scandal, rests under burnout, and otherwise burns out or scandalises the opponent whose
party currently ranks higher, and draws — it never reasons about hidden hands, so these are this
AI's pace, not a claim about how a thinking player would play. The Centre's lead is the largest
spread; it was left, being inside the band, rather than tuned by guesswork.

The same sweep at the other two counts (`playPolitix(seed, cap, players)`; seeds `PXN2-0`…`PXN2-199`
and `PXN4-0`…`PXN4-199`). A party's share is its wins over the decided games it played in; at four
players a party's turns are both partners' summed. Every game finished with all 42 cards taken, and
nothing was retuned.

| Figure                        | 2 players            | 4 players            |
| ----------------------------- | -------------------- | -------------------- |
| Median turns                  | 27                   | 25                   |
| 25th / 75th / 90th percentile | 25 / 29 / 31         | 24 / 26 / 28         |
| Shortest / longest            | 22 / 38              | 21 / 32              |
| Mean                          | 27.4                 | 25.3                 |
| Right / Centre / Left wins    | 53 / 59 / 76         | 61 / 61 / 74         |
| Drawn                         | 12                   | 4                    |
| Share of games played in      | 41.7 / 47.6 / 60.8 % | 50.4 / 45.9 / 53.6 % |

### The side deck

The side deck was measured on the earlier eight-ante ladder and nothing in the four-blind ante
touches it (150 runs per row, ~510 blinds, no jokers bought):

| Side deck            | Median blind | Mean  | Change (median) | Deals with a swap available |
| -------------------- | ------------ | ----- | --------------- | --------------------------- |
| none                 | 1,444        | 1,836 | —               | —                           |
| 2 stone cards        | 1,492        | 1,904 | +3%             | 46%                         |
| 5 mixed enhancements | 1,563        | 2,013 | +8%             | 77%                         |

The same-card rule costs the side deck most of its power: measured against a side deck that
could replace _any_ card, a full mixed set fell from +49% to +8%. Two figures explain it. A
card only reaches the hand it was dealt to, so a single card fires in a quarter of deals, and
the measured 46% and 77% sit near `1 − (3/4)^n` for two and five distinct cards. And an
enhancement alone is a smaller edge than a better card was: swapping a seven for an ace
changed which tricks you could take.

Stone cards still add little (+3%) because they only pay off in nolo — but they are at least
all usable now. Every stone card the shop offered used to be the fixed **2♠**, which made a
second one dead weight: both queued for the one card in the deck. Rolling stone a suit and a
rank like every other enhancement doubled how often a two-stone side deck has a swap to make,
from 24% of deals to 46%, and the swaps actually taken from 342 to 719 over the same runs.
A stone card plays with no suit and no rank either way; the pair now only says which card it
upgrades, and the tuppipakka prints it in the card's top-left corner. The party emblem is not
behind that gate: it names no suit, so it cannot be mistaken for one the card could follow, and
it is read from the catalogue, so it abbreviates the party name in the language on screen.

## Files

| Path                                   | What                                                      |
| -------------------------------------- | --------------------------------------------------------- |
| `src/game/`                            | Rules, scoring, AI, the store and the scheduler           |
| `src/net/`                             | The relay, the invitation codec and the QR encoder        |
| `src/components/`                      | React components: rail, table, hand, panels, screens      |
| `src/hooks/`                           | The store provider, the game clock, hand drag             |
| `src/i18n/`                            | The two catalogues and `t()`                              |
| `src/test/`                            | Render harness, card factories, the headless bot          |
| `index.html`, `src/index.css`          | Page shell and the stylesheet                             |
| `dist/`                                | Build output. Gitignored                                  |
| `CLAUDE.md`                            | Project conventions (loaded automatically by Claude Code) |
| `vite.config.ts`, `tsconfig*.json`     | Build and TypeScript config                               |
| `eslint.config.js`, `.prettierrc.json` | Lint and format rules                                     |
| `.claude/launch.json`                  | Claude Code preview server config                         |

## Licence

MIT, see [LICENSE](LICENSE).
