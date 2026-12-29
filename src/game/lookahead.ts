import { SUITS, partnerOf, teamOf } from "./constants";
import { isStone, isWild } from "./cards";
import { dealPoints } from "./points";
import { makeRng, type Rng } from "./rng";
import { currentWinner, leadSuit, legalCards } from "./rules";
import type { Card, GameState, Seat, Suit } from "./types";

/* ==================== choosing a card by playing the deal out ====================
   Perfect-information Monte Carlo sampling, the standard method for programs
   that play bridge and skat (Long, Sturtevant, Buro & Furtak, "Understanding
   the Success of Perfect Information Monte Carlo Sampling in Game Tree Search",
   AAAI 2010): deal the cards nobody has seen in many random ways, play each
   deal to its end once for every card that could be played now, and take the
   card that came out best on average.

   What a bot may know is what a player who counts cards knows, and the
   sampling is where that is enforced: the other three hands go into one pool
   and are dealt again before anything is looked at. All that survives of the
   true deal is how many cards each seat holds and which suits it has failed to
   follow (`g.voids`).

   The run's own generator is read, never advanced: every peer has the same
   `rngState`, so every peer samples the same deals and reaches the same card,
   and a deal costs the same randomness whoever is playing it. For the same
   reason the arithmetic is whole numbers throughout. */

/* Measured, in points a deal: going from 50 deals to 100 was worth 0.7, from
   100 to 200 another 0.6, and from 200 to 400 nothing that could be told from
   noise. */
const WORLDS = 200;
/* After each round of this many deals the worse half of the cards is dropped:
   most of a hand is out of the running long before the best two are told
   apart. */
const ROUND = 50;
/* Attempts at a deal that respects every void before the voids are let go. */
const TRIES = 20;
const RANKS = 13;

export type LookState = Pick<
  GameState,
  | "hands"
  | "trick"
  | "trickNo"
  | "tricks"
  | "mode"
  | "ramTeam"
  | "voids"
  | "rngState"
  | "boss"
  | "challenge"
  | "sooli"
  | "sooliOrder"
>;

/* ==================== a table of bit masks ====================
   A few thousand deals are played out for one card, so an imagined table is
   sixteen numbers — `held[seat * 4 + suit]`, bit 0 the two and bit 12 the
   ace — rather than four lists of cards. */
type Table = {
  held: number[];
  turn: Seat;
  /* The trick on the table: how many cards, the suit led, the best rank so
     far and whose it is. */
  laid: number;
  led: number;
  best: number;
  winner: Seat;
  tricks: [number, number];
};

const cell = (p: number, suit: number) => p * 4 + suit;
const topOf = (mask: number) => 31 - Math.clz32(mask);
const lowOf = (mask: number) => 31 - Math.clz32(mask & -mask);
const under = (rank: number) => (1 << rank) - 1;
const over = (rank: number) => ~((2 << rank) - 1);

/* How many cards a mask holds, looked up: it is asked several times a card. */
const COUNTS = Uint8Array.from({ length: 1 << RANKS }, (_, mask) => {
  let n = 0;
  for (let m = mask; m; m &= m - 1) n++;
  return n;
});
const countOf = (mask: number): number => COUNTS[mask];

const othersIn = (held: number[], p: number, suit: number): number =>
  held[cell((p + 1) % 4, suit)] | held[cell((p + 2) % 4, suit)] | held[cell((p + 3) % 4, suit)];

/* A card is `suit * RANKS + rank`. */
function lay(t: Table, card: number): void {
  const p = t.turn;
  const rank = card % RANKS;
  const suit = (card - rank) / RANKS;
  t.held[cell(p, suit)] &= ~(1 << rank);
  if (t.laid === 0 || (suit === t.led && rank > t.best)) {
    t.led = suit;
    t.best = rank;
    t.winner = p;
  }
  t.laid++;
  t.turn = ((p + 1) % 4) as Seat;
  if (t.laid < 4) return;
  t.tricks[teamOf(t.winner)]++;
  t.laid = 0;
  t.turn = t.winner;
}

const cardOf = (suit: number, rank: number) => suit * RANKS + rank;

/* The lead in an imagined rami. An ace takes its trick whenever it is played,
   so leading it first only clears the suit for whoever holds the next cards:
   it is kept as the way back in while small cards work the longest suit, and
   cashed once the sure tricks reach the seven that decide the deal, or once
   the rest of its suit runs behind it. Worth 0.9 points a deal against leading
   every sure card at once, which is what makes a real ace look cheap. */
function leadForTricks(t: Table, p: Seat): number {
  let sure = 0;
  /* Suits, -1 for none: the longest, the longest with a sure card in it, and
     the longest that runs. */
  let longest = -1;
  let cash = -1;
  let running = -1;
  const longer = (suit: number, than: number) =>
    than < 0 || countOf(t.held[cell(p, suit)]) > countOf(t.held[cell(p, than)]);
  for (let suit = 0; suit < 4; suit++) {
    const mine = t.held[cell(p, suit)];
    if (!mine) continue;
    const length = countOf(mine);
    const theirs = othersIn(t.held, p, suit);
    const masters = theirs ? countOf(mine & over(topOf(theirs))) : length;
    /* The masters draw what is left, two a round, and the rest follows. */
    const runs = masters * 2 >= countOf(theirs) && masters > 0;
    sure += runs ? length : masters;
    if (longer(suit, longest)) longest = suit;
    if (masters && longer(suit, cash)) cash = suit;
    if (runs && longer(suit, running)) running = suit;
  }
  const need = 7 - t.tricks[teamOf(p)];
  const from = cash >= 0 && need > 0 && sure >= need ? cash : running;
  if (from >= 0) return cardOf(from, topOf(t.held[cell(p, from)]));
  return cardOf(longest, lowOf(t.held[cell(p, longest)]));
}

/* The lead in an imagined nolo: the smallest card in the hand. */
function leadToDuck(t: Table, p: Seat): number {
  let choice = -1;
  for (let suit = 0; suit < 4; suit++) {
    const mine = t.held[cell(p, suit)];
    if (mine && (choice < 0 || lowOf(mine) < choice % RANKS)) choice = cardOf(suit, lowOf(mine));
  }
  return choice;
}

/* How everybody plays in an imagined deal. Deliberately plain: it only has to
   be sensible, since the same play answers every card being compared. */
function playOut(t: Table, wantsTricks: boolean): number {
  const p = t.turn;
  if (t.laid === 0) return wantsTricks ? leadForTricks(t, p) : leadToDuck(t, p);

  const follow = t.held[cell(p, t.led)];
  if (!follow) {
    let choice = -1;
    let best = -1;
    for (let s = 0; s < 4; s++) {
      const mine = t.held[cell(p, s)];
      if (!mine) continue;
      const rank = wantsTricks ? lowOf(mine) : topOf(mine);
      const value = wantsTricks ? RANKS - rank : rank;
      if (value <= best) continue;
      best = value;
      choice = cardOf(s, rank);
    }
    return choice;
  }

  const last = t.laid === 3;
  if (!wantsTricks) {
    const ducks = follow & under(t.best);
    if (ducks) return cardOf(t.led, topOf(ducks));
    return cardOf(t.led, last ? topOf(follow) : lowOf(follow));
  }
  const wins = follow & over(t.best);
  const small = cardOf(t.led, lowOf(follow));
  if (!wins) return small;
  const partners = t.winner === partnerOf(p);
  if (last) return partners ? small : cardOf(t.led, lowOf(wins));
  /* The partner's jack or better is left to do its own work. */
  if (partners && t.best >= 9) return small;
  const sure = topOf(wins) > topOf(othersIn(t.held, p, t.led));
  return sure || t.laid === 2 ? cardOf(t.led, topOf(wins)) : small;
}

/* ==================== the cards nobody has seen ==================== */

type Unseen = {
  /* The unseen cards, those the fewest seats can hold first, and how far each
     group of equals reaches — a shuffle stays inside its group. */
  cards: number[];
  groups: number[];
  seats: Seat[];
  room: number[];
  /* `out[i][suit]`: the i:th seat has shown it holds none of the suit. */
  out: boolean[][];
};

function unseenBy(g: LookState, p: Seat, held: number[]): Unseen {
  const seats = [1, 2, 3].map((k) => ((p + k) % 4) as Seat);
  const out = seats.map((q) => SUITS.map((s) => g.voids[q].includes(s)));
  const bySeats: number[][] = [[], [], [], []];
  for (let s = 0; s < 4; s++) {
    const holders = out.filter((o) => !o[s]).length;
    let mask = seats.reduce<number>((m, q) => m | held[cell(q, s)], 0);
    for (; mask; mask &= mask - 1) bySeats[holders].push(s * RANKS + lowOf(mask));
  }
  let reach = 0;
  const groups = bySeats.map((cards) => (reach += cards.length));
  return { cards: bySeats.flat(), groups, seats, room: seats.map((q) => g.hands[q].length), out };
}

/* One way the unseen cards could lie. A deal that cannot be finished inside
   the voids is started over, and after enough of those the voids are ignored:
   what is never done is fall back on the hands as they are. */
function dealUnseen(u: Unseen, held: number[], p: Seat, rng: Rng): number[] {
  for (let attempt = 0; ; attempt++) {
    const strict = attempt < TRIES;
    let from = 0;
    for (const to of u.groups) {
      for (let i = to - 1; i > from; i--) {
        const j = from + Math.floor(rng.next() * (i - from + 1));
        const swap = u.cards[i];
        u.cards[i] = u.cards[j];
        u.cards[j] = swap;
      }
      from = to;
    }
    const dealt: number[] = new Array(16).fill(0);
    for (let s = 0; s < 4; s++) dealt[cell(p, s)] = held[cell(p, s)];
    const room = u.room.slice();
    let stuck = false;
    for (const c of u.cards) {
      const rank = c % RANKS;
      const suit = (c - rank) / RANKS;
      const a = strict && u.out[0][suit] ? 0 : room[0];
      const b = strict && u.out[1][suit] ? 0 : room[1];
      const total = a + b + (strict && u.out[2][suit] ? 0 : room[2]);
      if (!total) {
        stuck = true;
        break;
      }
      const at = rng.next() * total;
      const i = at < a ? 0 : at < a + b ? 1 : 2;
      room[i]--;
      dealt[cell(u.seats[i], suit)] |= 1 << rank;
    }
    if (!stuck) return dealt;
  }
}

/* ==================== the choice ==================== */

/* Null when the position is not one it can imagine, and the caller has rules
   for those: a sooli has three hands and an unseen fourth, and a stone or a
   wild card in the hand — or a stone holding the trick — is not a card of its
   suit and rank. An enhanced card in somebody else's hand is simply taken at
   its face. */
export function lookahead(g: LookState, p: Seat): Card | null {
  if (g.sooli || g.hands[p].some((c) => isStone(c) || isWild(c))) return null;
  const legal = legalCards(g, p);
  if (legal.length === 1) return legal[0];
  const winning = currentWinner(g);
  const led = leadSuit(g);
  if (g.trick.length && (!winning || !led || isStone(winning.card))) return null;

  const suitNo = (s: Suit) => SUITS.indexOf(s);
  const held: number[] = new Array(16).fill(0);
  const twins = g.hands.some((hand, q) =>
    hand.some((c) => {
      const at = cell(q, suitNo(c.s));
      const bit = 1 << (c.r - 2);
      const seen = [0, 1, 2, 3].some((other) => held[cell(other, suitNo(c.s))] & bit);
      held[at] |= bit;
      return seen;
    }),
  );
  if (twins) return null;
  /* Every seat still holds a card for every trick left. */
  const left = g.hands[p].length;
  const short = g.hands.some(
    (h, q) => h.length !== left - (g.trick.some((t) => t.p === q) ? 1 : 0),
  );
  if (short) return null;

  const wantsTricks = g.mode === "rami";
  const best = winning ? winning.card.r - 2 : -1;

  /* Touching cards are one choice: with nothing between them still out, or on
     the table, they take and lose exactly the same tricks. Which of them is
     played is manners: the top one when leading and in nolo, the bottom one
     when following in rami. */
  const topFirst = !wantsTricks || !g.trick.length;
  const options: Array<{ card: Card; code: number; score: number }> = [];
  for (let s = 0; s < 4; s++) {
    const cards = legal
      .filter((c) => suitNo(c.s) === s)
      .sort((a, b) => (topFirst ? b.r - a.r : a.r - b.r));
    const apart = othersIn(held, p, s) | (led && suitNo(led) === s && best >= 0 ? 1 << best : 0);
    let previous: number | null = null;
    for (const card of cards) {
      const rank = card.r - 2;
      const between =
        previous === null
          ? 1
          : apart & under(Math.max(rank, previous)) & over(Math.min(rank, previous));
      previous = rank;
      if (between) options.push({ card, code: s * RANKS + rank, score: 0 });
    }
  }
  if (options.length === 1) return options[0].card;

  /* What each possible count of tricks is worth to this side, on tuppi's own
     table — which is where a robbed rami counts double. A trick is worth a
     hundredth of a point beyond that, so a deal already decided is still
     played properly. */
  const team = teamOf(p);
  const total = g.tricks[0] + g.tricks[1] + left;
  const worth = Array.from({ length: total + 1 }, (_, mine) => {
    const tricks: [number, number] = team === 0 ? [mine, total - mine] : [total - mine, mine];
    const points = dealPoints({ ...g, tricks, sooliBust: false, sooliSeat: null });
    return 100 * (points[team] - points[1 - team]) + (wantsTricks ? mine : -mine);
  });

  /* Mixed with the position, so that two decisions of one deal are not made
     on the same imagined hands. */
  const position = g.trickNo * 16 + g.trick.length * 4 + p + 1;
  const rng = makeRng((g.rngState ^ Math.imul(position, 0x9e3779b1)) | 0);
  const unseen = unseenBy(g, p, held);
  const byScore = (a: { score: number }, b: { score: number }) => b.score - a.score;
  let running = options;
  for (let world = 0; world < WORLDS; world++) {
    if (world > 0 && world % ROUND === 0 && running.length > 2)
      running = running
        .slice()
        .sort(byScore)
        .slice(0, Math.ceil(running.length / 2));
    const dealt = dealUnseen(unseen, held, p, rng);
    for (const option of running) {
      const t: Table = {
        held: dealt.slice(),
        turn: p,
        laid: g.trick.length,
        led: led ? suitNo(led) : 0,
        best,
        winner: winning ? winning.p : p,
        tricks: [g.tricks[0], g.tricks[1]],
      };
      lay(t, option.code);
      while (t.tricks[0] + t.tricks[1] < total) lay(t, playOut(t, wantsTricks));
      option.score += worth[t.tricks[team]];
    }
  }
  return running.slice().sort(byScore)[0].card;
}
