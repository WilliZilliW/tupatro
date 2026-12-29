import { isStone, isWild, matchesSuit, partyOf, rv } from "./cards";
import { comboOk, isRun, isSet, pipTotal } from "./laydown";
import { lookahead, type LookState } from "./lookahead";
import { NAMI_VARIANT, namiTrick } from "./nami";
import { sofiaIn } from "./politics";
import { governmentFor, puolueTrick, termOf } from "./puolue";
import { pick, type Rng } from "./rng";
import { SUITS, partnerOf } from "./constants";
import { currentWinner, leadSuit, legalCards, ownerSeat, trickSize } from "./rules";
import type { Card, GameState, Seat, Suit } from "./types";

/* ============================ the opponents ============================
   This is heuristics, not optimal play. Randomness arrives as a parameter, so
   the functions stay pure and the run stays reproducible. */

/* What a hand is worth when choosing between rami and nolo: the cards that take
   tricks, less the suits the others can run. Weights are rounded from a fit on
   40,000 real decisions, each played out both as rami and as nolo.

   The middle cards are what the older count missed: once the ace and the king
   have drawn the others' high cards, a queen, a ten or a nine takes a trick. A
   short suit costs, because there is nothing left in it to stop a long one
   with. A long suit needs no points of its own: its cards are counted already,
   and thirteen cards with a long suit have a short one too. */
const POWER: Partial<Record<number, number>> = { 14: 3, 13: 2, 12: 1.5, 11: 1, 10: 0.5, 9: 0.5 };

export function handPower(g: Pick<GameState, "hands">, p: Seat): number {
  const hand = g.hands[p];
  const cards = hand.reduce((s, c) => s + (isStone(c) ? 0 : (POWER[c.r] ?? 0)), 0);
  const holes = SUITS.reduce((s, suit) => {
    const held = hand.filter((c) => matchesSuit(c, suit)).length;
    return s + (held === 0 ? 1 : held <= 2 ? 0.5 : 0);
  }, 0);
  return cards - holes;
}

/* Measured against the limit it replaced and against stricter and looser ones,
   on the same deals from both sides — see the README. */
export const RAMI_POWER = 10;

export function aiDeclare(g: Pick<GameState, "hands">, p: Seat): "rami" | "nolo" {
  return handPower(g, p) >= RAMI_POWER ? "rami" : "nolo";
}

type AiState = Pick<
  GameState,
  | "hands"
  | "trick"
  | "sooli"
  | "sooliSeat"
  | "sooliOrder"
  | "tricks"
  | "mode"
  | "boss"
  | "seats"
  | "challenge"
  | "partyMap"
  | "seed"
  | "raceDeal"
> &
  LookState;

const maxBy = (cards: Card[], value: (c: Card) => number): Card =>
  cards.reduce((best, c) => (value(c) > value(best) ? c : best));

/* The soloist against two defenders. The partner's hand has left the table and
   nobody has seen what was in it, so counting the cards still out would be
   peeking: this reads its own hand only. Ducks with the biggest card that
   ducks, and throws away high cards that have no small one to hide behind. */
function playSoloist(g: AiState, legal: Card[]): Card {
  const rank = (c: Card) => rv(g, c);
  /* Two cards can be worth exactly the same, and maxBy keeps the first. A
     player's hand is laid out differently from a bot's, so the first is
     settled here and not by the layout. */
  const cards = legal
    .slice()
    .sort((a, b) => SUITS.indexOf(a.s) - SUITS.indexOf(b.s) || (a.uid < b.uid ? -1 : 1));
  const w = currentWinner(g);
  const ls = leadSuit(g);
  const following = cards.filter((c) => !isStone(c) && matchesSuit(c, ls));
  if (!w || !following.length)
    return maxBy(cards, (c) =>
      isStone(c)
        ? -100
        : rank(c) - 3 * cards.filter((x) => x.s === c.s && rank(x) < rank(c)).length,
    );
  const under = isStone(w.card) ? [] : following.filter((c) => rank(c) <= rank(w.card));
  if (under.length) return maxBy(under, rank);
  return cards.find(isStone) ?? maxBy(following, (c) => -rank(c));
}

export function chooseAI(g: AiState, p: Seat, rng: Rng): Card {
  const legal = legalCards(g, p);
  /* Umpimahka blinds the run owner's partner — the one seat whose play the
     owner would otherwise be able to count on. */
  if (g.boss && g.boss.id === "umpimahka" && p === partnerOf(ownerSeat(g)) && !g.sooli)
    return pick(rng, legal);

  /* Tuppi proper is played by looking ahead. Nami and Politiikka price the
     cards rather than the count and were measured with the rules below, and a
     sooli's defenders keep the slack documented there, so those three stay on
     them — and so does the odd position the look-ahead cannot imagine, such as
     a trick led with a stone card. */
  const pricesCards =
    g.challenge === "nami" || g.challenge === "namihard" || g.challenge === "politiikka";
  if (!pricesCards) {
    if (g.sooli && p === g.sooliSeat) return playSoloist(g, legal);
    const card = lookahead(g, p);
    if (card) return card;
  }

  const low = (a: Card[]) => a.slice().sort((x, y) => rv(g, x) - rv(g, y))[0];
  const high = (a: Card[]) => a.slice().sort((x, y) => rv(g, y) - rv(g, x))[0];
  /* In rami an opponent wants tricks; in nolo they dodge them. Against a
     sooli the rami side plays low: the aim is to force the sooli player to
     take a trick.

     Nami has no rami and no sooli: what a side wants is per-trick, not
     per-deal, so "wants this trick" is recomputed from the cards already on
     the table under the deal's own variant — positive means worth taking,
     and there is nothing to evaluate yet on a lead, which reuses the same
     dodge-and-lead-low branch below rather than a new one. This consumes no
     randomness, so a Nami deal replays identically from its seed; the
     heuristic ignores the cards not yet played and the hard variant's
     10-is-a-prize trap on purpose — tuning it is a balance spec of its own. */
  const namiVariant =
    g.challenge === "nami" || g.challenge === "namihard" ? NAMI_VARIANT[g.challenge] : null;
  /* Politiikka's party-capture clause, the same shape as Nami's: "wants this
     trick" is recomputed from the cards already on the table under the
     deal's own government and mode — positive means worth taking, nothing to
     evaluate yet on a lead, which reuses the same dodge-and-lead-low branch
     below. No randomness consumed, so a Politiikka deal replays identically
     from its seed; the heuristic knows nothing about which government cards
     are still out and does not plan a term ahead — a balance spec of its
     own, exactly like Nami's own caveat above. */
  const puolueGov = g.challenge === "politiikka" ? governmentFor(g.seed, termOf(g.raceDeal)) : null;
  const wantsTricks = namiVariant
    ? g.trick.length > 0 &&
      namiTrick(
        namiVariant,
        g.trick.map((t) => t.card),
      ) > 0
    : puolueGov
      ? g.trick.length > 0 &&
        puolueTrick(
          puolueGov,
          g.mode,
          g.trick.map((t) => partyOf(g, t.card)),
        ) > 0
      : g.sooli
        ? false
        : g.mode === "rami";

  if (!g.trick.length) {
    /* Leading low against a sooli is lethal, but a club player does not find
       it every time. Do not "fix" this to be optimal — without the slack a
       sooli would succeed about 4% of the time. */
    if (g.sooli) return rng.next() < 0.35 ? low(legal) : pick(rng, legal);
    if (!wantsTricks) return low(legal);
    const aces = legal.filter((c) => rv(g, c) === 14);
    if (aces.length) return aces[0];
    const bySuit: Partial<Record<Suit, Card[]>> = {};
    legal.forEach((c) => {
      if (!isStone(c)) (bySuit[c.s] = bySuit[c.s] ?? []).push(c);
    });
    const suits = Object.keys(bySuit) as Suit[];
    if (!suits.length) return legal[0];
    suits.sort((a, b) => (bySuit[b]?.length ?? 0) - (bySuit[a]?.length ?? 0));
    return (bySuit[suits[0]] ?? []).slice().sort((a, b) => rv(g, b) - rv(g, a))[0];
  }

  const w = currentWinner(g);
  if (!w) return legal[0];
  const ls = leadSuit(g);
  const partner = partnerOf(p);
  const last = g.trick.length === trickSize(g) - 1;
  const wStone = isStone(w.card);
  /* Politiikka's one clause: a trick already holding Sofia cannot be won —
     she takes it whatever the rank comparison says — so the filter is empty
     and the existing win/duck machinery below takes over unchanged. Consumes
     no randomness, so a Politiikka deal still replays identically. */
  const canWin =
    g.challenge === "politiikka" && sofiaIn(g.trick)
      ? []
      : legal.filter((c) => matchesSuit(c, ls) && (wStone || rv(g, c) > rv(g, w.card)));

  if (!wantsTricks) {
    /* nolo: a stone card is a guaranteed duck, otherwise stay under */
    const stones = legal.filter(isStone);
    if (stones.length) return stones[0];
    const under = legal.filter((c) => matchesSuit(c, ls) && !wStone && rv(g, c) < rv(g, w.card));
    if (under.length) return under[under.length - 1];
    if (legal.every((c) => !matchesSuit(c, ls)))
      return high(legal); /* void in the suit: throw the rubbish */
    return low(legal);
  }
  if (w.p === partner && !g.sooli && (last || rv(g, w.card) >= 13)) return low(legal);
  if (canWin.length) return low(canWin);
  return low(legal);
}

/* In sooli the ace is lowest, so the dangerous cards are 10..K. The verdict
   is a key, not a finished sentence. */
export type SooliRisk = { high: number; lowGuards: number; verdictKey: string };

export function sooliRisk(g: Pick<GameState, "hands">, p: Seat): SooliRisk {
  const h = g.hands[p];
  /* A stone card can never win a trick (matchesSuit is always false for it,
     so currentWinner never picks it) and has no suit to guard either —
     legalCards always lets it through regardless of the led suit — so it
     counts as neither a danger nor a guard here. */
  const high = h.filter((c) => !isStone(c) && c.r >= 10 && c.r <= 13).length;
  const bySuit: Partial<Record<Suit, Card[]>> = {};
  h.forEach((c) => (bySuit[c.s] = bySuit[c.s] ?? []).push(c));
  /* A wild card follows every suit (matchesSuit is true for it whatever the
     led suit is), so a low wild guards every suit the hand holds, not only
     the one it happens to be printed in. */
  const wildGuard = h.some((c) => isWild(c) && (c.r === 14 || c.r <= 3));
  let lowGuards = 0;
  for (const k of Object.keys(bySuit) as Suit[])
    if (wildGuard || (bySuit[k] ?? []).some((c) => !isStone(c) && (c.r === 14 || c.r <= 3)))
      lowGuards++;
  return {
    high,
    lowGuards,
    verdictKey: high <= 2 ? "sooli.best" : high <= 4 ? "sooli.weak" : "sooli.hopeless",
  };
}

/* Conservative acceptance policy, not optimal play: at most one
   10..K and an A/2/3 in every occupied suit. Only this seat's hand is read;
  neither the decision nor the discard consumes randomness. Measured outcomes
  are in the README; conservative entry does not guarantee a successful sooli. */
export function shouldSooli(g: Pick<GameState, "hands">, p: Seat): boolean {
  const hand = g.hands[p];
  if (!hand.length) return false;
  const risk = sooliRisk(g, p);
  /* The denominator drops stone cards for the same reason lowGuards does: a
     stone has no suit the engine can see, so legalCards never forces it and
     currentWinner never picks it. Counting its printed suit as occupied would
     demand a low guard the hand can never supply, so a hand whose only diamond
     is a stone would be declined — and that stone is the safest card in a
     sooli, not a liability. */
  const occupied = new Set(hand.filter((c) => !isStone(c)).map((c) => c.s));
  return risk.high <= 1 && risk.lowGuards === occupied.size;
}

export function chooseSooliGive(g: Pick<GameState, "hands">, p: Seat): Card | null {
  return g.hands[p].reduce<Card | null>(
    (best, c) => (!best || rv({ sooli: true }, c) > rv({ sooli: true }, best) ? c : best),
    null,
  );
}

/* The partner's half of the exchange. They choose from their own hand and are
   shown neither the soloist's hand nor the card coming the other way, so the
   best they can do is the card least likely to take a trick: a stone card,
   which never can, and otherwise the lowest one, the ace being lowest here.
   A tie goes to the first in hand order, which is safe only because the
   reducer asks this for a bot's seat alone: no window can rearrange a bot's
   hand, so it reads the same on every peer. */
export function chooseSooliReturn(g: Pick<GameState, "hands">, p: Seat): Card | null {
  const cost = (c: Card) => (isStone(c) ? 0 : rv({ sooli: true }, c));
  return g.hands[p].reduce<Card | null>(
    (best, c) => (!best || cost(c) < cost(best) ? c : best),
    null,
  );
}

/* ==================== the laydown ====================
   Deliberately the simple subset of the Rummikub search: extend each row on
   the table by one card, then lay whatever fresh sets and runs the rest of the
   hand affords, dearest first. It never splits a combination and never merges
   two, so it is a weaker opponent than a thinking player — not a different
   rule set. Whatever it proposes goes through the same validateLay the player
   does, and the reducer passes for it rather than throwing if it is rejected.

   Returns the whole proposed table as rows of uids, or null to pass. */
export function chooseLaydown(
  g: Pick<GameState, "table" | "layHands">,
  side: 0 | 1,
): string[][] | null {
  const rows = g.table.map((r) => r.slice());
  const pool = g.layHands[side].slice();
  const take = (c: Card) =>
    pool.splice(
      pool.findIndex((x) => x.uid === c.uid),
      1,
    );
  let laid = 0;

  /* One card per row, the dearest that fits: isRun sorts, so a row extends at
     either end without the caller knowing which. */
  for (const row of rows) {
    const cand = pool
      .slice()
      .sort((a, b) => b.r - a.r)
      .find((c) => comboOk([...row, c]));
    if (!cand) continue;
    row.push(cand);
    take(cand);
    laid++;
  }

  for (let guard = 0; guard < 18; guard++) {
    const best = bestCombo(pool);
    if (!best) break;
    rows.push(best);
    for (const c of best) take(c);
    laid++;
  }

  if (!laid) return null;
  return rows.map((r) => r.map((c) => c.uid));
}

/* The dearest legal combination the pool affords: every rank with three or
   more cards is a set, and every maximal consecutive stretch of a suit is a
   run. Greedy by pip total, which is what the turn actually scores. */
function bestCombo(pool: Card[]): Card[] | null {
  const cands: Card[][] = [];

  const byRank = new Map<number, Card[]>();
  for (const c of pool) byRank.set(c.r, [...(byRank.get(c.r) ?? []), c]);
  for (const group of byRank.values()) if (isSet(group)) cands.push(group);

  const bySuit = new Map<Suit, Card[]>();
  for (const c of pool) bySuit.set(c.s, [...(bySuit.get(c.s) ?? []), c]);
  for (const group of bySuit.values()) {
    const sorted = group.slice().sort((a, b) => a.r - b.r);
    let run: Card[] = [];
    for (const c of sorted) {
      if (run.length && c.r - run[run.length - 1].r !== 1) {
        if (isRun(run)) cands.push(run);
        run = [];
      }
      run.push(c);
    }
    if (isRun(run)) cands.push(run);
  }

  if (!cands.length) return null;
  return cands.sort((a, b) => pipTotal(b) - pipTotal(a))[0];
}
