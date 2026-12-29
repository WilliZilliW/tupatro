import { act, advance } from "../game/drive";
import { chooseLaydown, chooseSooliReturn } from "../game/ai";
import { econOf } from "../game/economy";
import { dealPoints } from "../game/points";
import { dealScores } from "../game/race";
import { pxMove } from "../game/politix";
import { gameReducer } from "../game/reducer";
import { anySwapAvailable, legalCards, ownerSeat, swapTargets } from "../game/rules";
import { waitingSeat } from "../game/schedule";
import { teamOf } from "../game/constants";
import { createRun } from "../game/state";
import { rv } from "../game/cards";
import type { ChallengeId, GameState, MatchId, Mode, Seat } from "../game/types";

/* The bot plays the game through with no browser and no timers. Used both by
   the determinism tests and for measuring balance.

   Remember: a bot measures the bot. If a mechanic's value lies in a decision,
   the bot has to make that decision — the first side-deck measurement made the
   mechanic look harmful only because the bot swapped blindly and dumped its
   highest card, which is right in nolo and wrong in rami. */
/* Every method is told which seat it is acting for: the state is
   seat-absolute, so a policy that read hands[0] would play somebody else's
   cards the moment the human sat anywhere but seat 0. */
export type Policy = {
  declare: (g: GameState, p: Seat) => Mode;
  /* Returns the uid of the card to play. */
  chooseCard: (g: GameState, p: Seat) => string;
  playSooli: (g: GameState, p: Seat) => boolean;
  /* The card to give away in sooli; the highest by default. */
  sooliGive: (g: GameState, p: Seat) => string;
  /* The card this seat gives a partner who is playing a sooli. */
  sooliReturn: (g: GameState, p: Seat) => string;
  /* The tuppipakka swap: the side-deck card to bring in, or null to stop.
     Only a card whose twin is in hand can be brought in, so the policy has to
     look at the hand — a bot that swaps blindly measures nothing. */
  swap: (g: GameState, p: Seat) => string | null;
  /* The laydown: the proposed table as rows of uids, or null to pass. */
  laydown: (g: GameState, p: Seat) => string[][] | null;
  /* Tupatro only: whether to spend a temppu before this seat's next play, and
     which one — an index into its own box, or null to play a card instead.
     Only ever asked on the seat's own turn in the play phase, the one phase a
     temppu may be spent in. */
  useTrick: (g: GameState, p: Seat) => number | null;
};

/* Decides the line before playing: lowest in nolo, highest in rami. */
export const basicPolicy: Policy = {
  declare: (g, p) => (g.hands[p].filter((c) => c.r >= 12).length >= 4 ? "rami" : "nolo"),
  chooseCard: (g, p) => {
    const legal = legalCards(g, p);
    const sorted = legal.slice().sort((a, b) => rv(g, a) - rv(g, b));
    const wantHigh = g.mode === "rami" && !g.sooli;
    return (wantHigh ? sorted[sorted.length - 1] : sorted[0]).uid;
  },
  playSooli: () => false,
  sooliGive: (g, p) => g.hands[p].slice().sort((a, b) => rv(g, b) - rv(g, a))[0].uid,
  /* The bots' own rule, so a measured sooli gets the same help from either
     kind of partner. */
  sooliReturn: (g, p) => (chooseSooliReturn(g, p) ?? g.hands[p][0]).uid,
  /* Takes every enhancement it can: with the twin rule there is no card to
     give up, so a possible swap is never a bad one. */
  swap: (g, p) => {
    const { sideDeck, usedSide } = econOf(g, p);
    return (
      sideDeck.find((c) => !usedSide.includes(c.uid) && swapTargets(g, p, c).length > 0)?.uid ??
      null
    );
  },
  /* The same greedy search the opponents use. Written down because it is the
     caveat on every challenge measurement: this measures the bot's laydown,
     not the best one — a thinking player who splits and merges combinations
     scores more. */
  laydown: (g, p) => chooseLaydown(g, teamOf(p)),
  /* Spends the first legal temppu in the box once the box is full — the one
     stated rule this measures — and never before, so a Tupatro deal's supply
     always fills before anything is spent. "Legal" mirrors useConsumable's
     own guards: kannanvaihto and uusijako only before the first trick,
     kannanvaihto never during a sooli. */
  useTrick: (g, p) => {
    const e = econOf(g, p);
    if (e.consumables.length < e.consSlots) return null;
    const idx = e.consumables.findIndex((c) => {
      if ((c.id === "uusijako" || c.id === "kannanvaihto") && g.trickNo > 0) return false;
      if (c.id === "kannanvaihto" && g.sooli) return false;
      return true;
    });
    return idx >= 0 ? idx : null;
  },
};

/* Plays from the current phase until some screen opens: the end of a deal,
   the cash-out, or game over. */
export function playToScreen(state: GameState, policy: Policy = basicPolicy): GameState {
  let s = state;
  for (let guard = 0; guard < 2000; guard++) {
    if (s.screen) return s;
    /* Whichever seat the run's human is in. The clock plays every other seat,
       so a phase that is still waiting is waiting for this one. */
    const me = ownerSeat(s);
    switch (s.phase) {
      case "swap": {
        const econ = econOf(s, me);
        const uid = econ.swapsLeft > 0 && anySwapAvailable(s, me) ? policy.swap(s, me) : null;
        if (uid === null) {
          s = act(s, { type: "finishSwap", p: me });
          break;
        }
        const src = econ.sideDeck.find((c) => c.uid === uid);
        if (!src || !swapTargets(s, me, src).length)
          throw new Error("policy.swap named a card it cannot swap in");
        s = act(s, { type: "pickSideCard", p: me, uid });
        break;
      }
      case "declare":
        s = act(s, { type: "declare", p: me, decl: policy.declare(s, me) });
        break;
      case "soolioffer":
        s = act(
          s,
          policy.playSooli(s, me)
            ? { type: "acceptSooli", p: me }
            : { type: "declineSooli", p: me },
        );
        break;
      case "sooligive":
        s = act(s, { type: "sooliGive", p: me, uid: policy.sooliGive(s, me) });
        break;
      case "soolireturn":
        s = act(s, { type: "sooliReturn", p: me, uid: policy.sooliReturn(s, me) });
        break;
      case "sooliready":
        s = act(s, { type: "startSooliPlay", p: me });
        break;
      case "play":
        if (s.turn !== me) throw new Error("play phase stalled on an opponent's turn");
        s = act(s, { type: "playCard", p: me, uid: policy.chooseCard(s, me) });
        break;
      default:
        throw new Error(`bot has no move for phase ${s.phase}`);
    }
  }
  throw new Error("playToScreen did not settle");
}

/* Plays a blind from the start of its first deal. */
export function playBlind(state: GameState, policy: Policy = basicPolicy): GameState {
  return playToScreen(advance(gameReducer(state, { type: "startBlind" })), policy);
}

/* Plays blinds until the run ends or the limit is reached. Also returns each
   deal's score, so balance can be measured. */
/* Forty blinds: ten antes of four, so a run that clears them all is not cut
   short by the limit. */
export function playRun(seed: string, policy: Policy = basicPolicy, maxBlinds = 40) {
  let s = createRun(seed);
  const deals: number[] = [];

  for (let i = 0; i < maxBlinds; i++) {
    s = playBlind(s, policy);

    /* From the end of a deal, carry on to the next until the blind resolves. */
    while (s.screen?.kind === "dealend") {
      deals.push(s.screen.score);
      s = playToScreen(advance(gameReducer(s, { type: "nextDeal" })), policy);
    }

    if (s.screen?.kind === "cashout") {
      deals.push(s.screen.score);
      s = advance(gameReducer(s, { type: "toShop" }));
      s = advance(gameReducer(s, { type: "nextBlind" }));
      if (s.screen?.kind === "victory") return { state: s, deals, outcome: "victory" as const };
      continue;
    }
    if (s.screen?.kind === "gameover") return { state: s, deals, outcome: "gameover" as const };
  }
  return { state: s, deals, outcome: "limit" as const };
}

/* ============================ challenges ============================
   A challenge run skips the whole roguelike flow — no startBlind, no toShop,
   no nextBlind — so it needs a loop of its own rather than an extension of
   playToScreen, whose switch has no move for the laydown and whose callers
   walk the ante ladder. */
export function playChallenge(
  seed: string,
  policy: Policy = basicPolicy,
  id: ChallengeId = "rummikub",
) {
  let s = advance(gameReducer(createRun(seed), { type: "startChallenge", id, seed }));
  const deals: number[] = [];

  for (let guard = 0; guard < 4000; guard++) {
    if (s.screen?.kind === "challengeover") {
      deals.push(s.handScore);
      return { state: s, deals, score: s.screen.score };
    }
    if (s.screen?.kind === "dealend") {
      deals.push(s.screen.score);
      s = act(s, { type: "nextDeal" });
      continue;
    }
    if (s.screen) throw new Error(`a challenge opened ${s.screen.kind}`);
    const me = ownerSeat(s);
    if (s.phase === "play") {
      if (s.turn !== me) throw new Error("play phase stalled on an opponent's turn");
      s = act(s, { type: "playCard", p: me, uid: policy.chooseCard(s, me) });
      continue;
    }
    if (s.phase === "laydown") {
      if (s.layTurn !== teamOf(me)) throw new Error("laydown stalled on the opponents' turn");
      const combos = policy.laydown(s, me);
      const turn = s.layNo;
      s = act(s, combos ? { type: "layCards", p: me, combos } : { type: "passLaydown", p: me });
      /* A rejected lay toasts and leaves the turn where it was, which would
         loop forever. Fail loudly instead: the policy proposed something the
         rule refuses. */
      if (s.phase === "laydown" && s.layNo === turn)
        throw new Error("policy.laydown proposed a table validateLay rejects");
      continue;
    }
    throw new Error(`bot has no move for phase ${s.phase}`);
  }
  throw new Error("playChallenge did not settle");
}

/* ============================ the race ============================
   A race skips the roguelike flow like any challenge, and unlike playToScreen
   and playChallenge it may be seated with more than one human — so it cannot
   act for a fixed `ownerSeat`. The acting seat is resolved per iteration from
   waitingSeat, which is the same function useSeatSync follows in the browser:
   a loop with a fixed seat would stall the moment the game waited on another
   one, and that stall is exactly the bug this mode can have.

   `maxDeals` is a test's ceiling, not a rule: the mode itself has no maximum
   number of deals, and one in the reducer would mask a match that cannot end
   rather than catch it.

   `humans` is a count here and a seat table on the action: the reducer stopped
   seating people itself when the lobby's chairs became what say who plays, so
   the clockwise table lives here instead. createRun(seed) seats the owner at
   0, so the count walks 0, 1, 2, 3 — two people are opponents, which is the
   seating every measured figure in the README was taken under.

   `mode` defaults to "race", so no existing call site or README recipe moves.
   It is not only the id on the action: the deal a match banks is dealScores in
   a race and dealPoints in a traditional match, and there are two call sites
   below that need the same branch. Measuring one scale against the other's
   target measures nothing. */
export function playRace(
  seed: string,
  policy: Policy = basicPolicy,
  humans: 1 | 2 | 3 | 4 = 1,
  maxDeals = 60,
  mode: MatchId = "race",
) {
  const seats = [0, 1, 2, 3].map((p) => (p < humans ? "human" : "ai")) as GameState["seats"];
  /* A per-mode branch, not a two-way ternary: Nami's own value is already
     raceBase, with nothing further to apply — unlike the race's chips × mult
     or the traditional table's trick count, neither of which describes what
     a Nami deal is worth. */
  const dealOf = (g: GameState): [number, number] =>
    mode === "tuppi" || mode === "tupatro"
      ? dealPoints(g)
      : mode === "race"
        ? dealScores(g)
        : g.raceBase;
  let s = advance(gameReducer(createRun(seed), { type: "startChallenge", id: mode, seed, seats }));
  const deals: Array<[number, number]> = [];

  for (let guard = 0; guard < 40_000; guard++) {
    if (s.screen?.kind === "raceover") {
      deals.push(dealOf(s));
      return { state: s, deals, winner: s.screen.winner, dealCount: s.screen.deals };
    }
    if (s.screen?.kind === "dealend") {
      deals.push(dealOf(s));
      if (deals.length >= maxDeals) throw new Error(`playRace: ${maxDeals} deals and no winner`);
      s = act(s, { type: "nextDeal" });
      continue;
    }
    if (s.screen) throw new Error(`a match opened ${s.screen.kind}`);
    const me = waitingSeat(s);
    if (me === null) throw new Error(`match stalled in ${s.phase} with nobody to act`);
    switch (s.phase) {
      case "declare":
        s = act(s, { type: "declare", p: me, decl: policy.declare(s, me) });
        break;
      case "soolioffer":
        s = act(
          s,
          policy.playSooli(s, me)
            ? { type: "acceptSooli", p: me }
            : { type: "declineSooli", p: me },
        );
        break;
      case "sooligive":
        s = act(s, { type: "sooliGive", p: me, uid: policy.sooliGive(s, me) });
        break;
      case "soolireturn":
        s = act(s, { type: "sooliReturn", p: me, uid: policy.sooliReturn(s, me) });
        break;
      case "sooliready":
        s = act(s, { type: "startSooliPlay", p: me });
        break;
      case "play": {
        /* Tupatro only: every other mode's box is always empty, so useTrick
           returns null immediately and this is a no-op there. */
        const idx = policy.useTrick(s, me);
        if (idx !== null) {
          s = act(s, { type: "useConsumable", p: me, index: idx });
          break;
        }
        s = act(s, { type: "playCard", p: me, uid: policy.chooseCard(s, me) });
        break;
      }
      default:
        throw new Error(`bot has no move for phase ${s.phase}`);
    }
  }
  throw new Error("playRace did not settle");
}

/* Politix: a whole game with pxMove deciding for the human seat as well as
   the three AI seats, so a headless game measures the AI against itself. It
   stops at the result screen, or at the turn cap (returned as is, so a test
   can assert the cap was never needed). */
export function playPolitix(seed: string, cap = 600, players: 2 | 3 | 4 = 3): GameState {
  let g = gameReducer(createRun(seed), {
    type: "startChallenge",
    id: "politix",
    seed,
    players,
  });
  g = advance(g);
  while (!g.screen && g.politix && g.politix.turnNo <= cap) {
    const seat = g.politix.turn;
    const move = pxMove(g, seat);
    g = act(g, move);
    /* The AI's play ends its turn in one step; a human's keeps it (a take
       included), so press End turn straight after it and the two paths agree. */
    if (move.type === "pxPlay" && g.phase === "pxturn" && g.politix?.turn === seat && !g.screen)
      g = act(g, { type: "pxPass", p: seat });
  }
  return g;
}
