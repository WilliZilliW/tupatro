/* The flow. Phases are data and the bot plays through them, so a whole deal
   can be tested without a browser and without a timer. */
import { describe, expect, it } from "vitest";
import { act, advance } from "./drive";
import { pxMove } from "./politix";
import { isKingOfClubs, isSofia, partyOf } from "./cards";
import { econOf } from "./economy";
import { declOrder, gameReducer } from "./reducer";
import { dealPoints } from "./points";
import { governmentFor, puolueTrick, termOf } from "./puolue";
import { dehydrate } from "./save";
import { dealScores } from "./race";
import {
  anySwapAvailable,
  declarationOver,
  declaredUp,
  legalCards,
  ownerSeat,
  ownerTeam,
  trickSize,
} from "./rules";
import { createRun, newEconomy } from "./state";
import { withEcon, withOver, type StateOver } from "../test/factories";
import { makeRng, seedHash } from "./rng";
import { rollCardOffer } from "./shop";
import {
  ANTES,
  GOV_POINT,
  HAND_SUITS,
  NAMI_HARD_TARGET,
  NAMI_TARGET,
  OPP_POINT,
  POLITIIKKA_TARGET,
  PX_BURNOUT_DRAW,
  PX_DRAW,
  PX_START_HAND,
  PX_TABLE,
  RACE_TARGET,
  RPS_HAND,
  RPS_ROUNDS,
  TUPPI_TARGET,
  teamOf,
} from "./constants";
import {
  BIG_BOSSES,
  CONSUMABLES,
  JOKERS,
  PARTY_IDS,
  PX_GROUP_IDS,
  SMALL_BOSSES,
  VOUCHERS,
} from "./content";
import { chooseLaydown } from "./ai";
import { comboOk } from "./laydown";
import { NAMI_VARIANT, namiTrick } from "./nami";
import { rpsCompare, rpsFoe, rpsSeats, rpsWinner } from "./rps";
import { nextTick, waitingSeat } from "./schedule";
import {
  basicPolicy,
  playBlind,
  playChallenge,
  playRace,
  playRun,
  playToScreen,
} from "../test/bot";
import { card as C } from "../test/factories";
import type { Action } from "./actions";
import type { Card, GameState, Mode, PlayerEconomy, PxCard, Seat, ShopItem, Suit } from "./types";

const start = (seed = "FLOW") => gameReducer(createRun(seed), { type: "startBlind" });

describe("a deal runs to a result", () => {
  it("deals thirteen cards to each seat", () => {
    const g = start();
    expect(g.hands.map((h) => h.length)).toEqual([13, 13, 13, 13]);
    expect(g.phase).toBe("declare");
  });

  it("reaches a screen and plays all thirteen tricks", () => {
    const g = playBlind(createRun("FLOW"));
    expect(g.screen).not.toBeNull();
    expect(["dealend", "cashout", "gameover"]).toContain(g.screen?.kind);
    expect(g.tricks[0] + g.tricks[1]).toBe(13);
    expect(g.hands[0]).toHaveLength(0);
  });

  it("stops ticking once the result is on screen", () => {
    const g = playBlind(createRun("FLOW"));
    expect(nextTick(g)).toBeNull();
  });
});

describe("the declaration round", () => {
  /* Nobody's choice is seen before everybody has made one, so nobody has to
     wait for anybody else's either. */
  describe("everybody chooses before the cards are turned", () => {
    const table = (dealer: Seat) => {
      const g = start("SECRET");
      return {
        ...g,
        dealer,
        declSeq: declOrder(dealer),
        seats: ["human", "human", "human", "human"] as GameState["seats"],
      };
    };
    const choose = (g: GameState, p: Seat, decl: Mode) =>
      gameReducer(g, { type: "declare", p, decl });

    it("takes the four choices in any order", () => {
      let g = table(0);
      for (const p of [0, 3, 1, 2] as Seat[]) {
        expect(g.shows[p]).toBeNull();
        g = choose(g, p, "nolo");
        expect(g.shows[p]?.decl).toBe("nolo");
      }
      expect(g.declIdx).toBe(4);
    });

    it("lets nobody choose twice", () => {
      const g = choose(table(0), 2, "nolo");
      expect(choose(g, 2, "rami")).toBe(g);
    });

    /* The clock's own steps, one card at a time. */
    const turn = (g: GameState) => {
      const tick = nextTick(g);
      expect(tick?.action.type).toBe("turnDeclared");
      return gameReducer(g, tick!.action);
    };
    const all = (g: GameState, decl: (p: Seat) => Mode, order: Seat[] = [0, 1, 2, 3]) =>
      order.reduce((s, p) => choose(s, p, decl(p)), g);

    it("asks all four before the first card is turned, whatever they choose", () => {
      let g: GameState = table(0);
      for (const p of [1, 2, 3, 0] as Seat[]) {
        for (const type of ["turnDeclared", "finishDeclare"] as const)
          expect(gameReducer(g, { type })).toBe(g);
        expect(nextTick(g)).toBeNull();
        g = choose(g, p, "rami");
      }
      expect(turn(g).declUp).toBe(1);
    });

    it("turns the cards one at a time from the dealer's left", () => {
      let g = all(table(1), () => "nolo", [3, 0, 2, 1]);
      const up = (s: GameState) => ([0, 1, 2, 3] as Seat[]).filter((p) => declaredUp(s, p));
      expect(up(g)).toEqual([]);
      for (const seen of [[2], [2, 3], [0, 2, 3], [0, 1, 2, 3]]) {
        expect(gameReducer(g, { type: "finishDeclare" })).toBe(g);
        g = turn(g);
        expect(up(g)).toEqual(seen);
      }
      expect(gameReducer(g, { type: "turnDeclared" })).toBe(g);
      g = gameReducer(g, { type: "finishDeclare" });
      expect(g.mode).toBe("nolo");
      expect(g.shows.every((x) => x?.decl === "nolo")).toBe(true);
    });

    /* Seats 1 and 3 both chose rami, and neither the quickest nor the lowest
       number declares: the first one turned does. */
    it.each([
      [0, 1, [2, 3, 0]],
      [1, 3, [0, 1]],
      [2, 3, [0, 1, 2]],
      [3, 1, [2, 3]],
    ] as [Seat, Seat, Seat[]][])(
      "with dealer %i stops at seat %i, and the rest stay unseen",
      (dealer, want, unseen) => {
        for (const order of [
          [0, 1, 2, 3],
          [3, 2, 1, 0],
        ] as Seat[][]) {
          let g = all(table(dealer), (p) => (p === 1 || p === 3 ? "rami" : "nolo"), order);
          while (!declarationOver(g)) g = turn(g);
          expect(gameReducer(g, { type: "turnDeclared" })).toBe(g);
          for (const p of unseen) expect(declaredUp(g, p)).toBe(false);

          g = gameReducer(g, { type: "finishDeclare" });
          expect(g.mode).toBe("rami");
          expect(g.ramSeat).toBe(want);
          expect(g.leader).toBe((want + 3) % 4);
          for (const p of [0, 1, 2, 3] as Seat[])
            expect(g.shows[p] === null, `seat ${p}`).toBe(unseen.includes(p));
        }
      },
    );

    it("leaves the last turned card up for a moment before play", () => {
      let g = all(table(0), () => "rami");
      g = turn(g);
      const tick = nextTick(g);
      expect(tick?.action.type).toBe("finishDeclare");
      expect(tick?.delay).toBeGreaterThanOrEqual(1000);
    });

    it("turns the same cards whoever was quicker and however a hand is arranged", () => {
      const seen = (["Q1", "Q2", "Q3", "Q4"] as const).map((seed) => {
        const g: GameState = { ...table(0), hands: start(seed).hands };
        const other: GameState = {
          ...g,
          hands: g.hands.map((h) => h.slice().reverse()) as GameState["hands"],
        };
        const [a, b] = [all(g, () => "nolo", [0, 1, 2, 3]), all(other, () => "nolo", [2, 3, 0, 1])];
        expect(b.shows).toEqual(a.shows);
        expect(b.rngState).toBe(a.rngState);
        for (const p of [0, 1, 2, 3] as Seat[])
          expect(g.hands[p].map((c) => c.uid)).toContain(a.shows[p]!.card!.uid);
        return a.shows.map((x) => x!.card!.id).join(" ");
      });
      expect(new Set(seen).size).toBeGreaterThan(1);
    });

    it("draws no card before the last choice is in", () => {
      const g = all(table(0), () => "nolo", [0, 1, 2]);
      expect(g.shows.map((x) => x?.card)).toEqual([null, null, null, undefined]);
    });

    it("ignores a second finishSwap once the choosing has begun", () => {
      const g = choose({ ...table(0) }, 2, "rami");
      expect(gameReducer(g, { type: "finishSwap", p: 0 })).toBe(g);
    });

    it("starts the next deal with no card turned", () => {
      const g = { ...table(0), declUp: 3, phase: "swap" as const };
      expect(gameReducer(g, { type: "finishSwap", p: 0 }).declUp).toBe(0);
    });
  });

  it("plays rami if anyone shows rami, and seats the leader to the declarer's right", () => {
    let g = start("DECL");
    /* The player declares rami, so rami is certain to be played. */
    while (g.phase === "declare") {
      g = g.shows[0] === null ? act(g, { type: "declare", p: 0, decl: "rami" }) : advance(g);
    }
    expect(g.mode).toBe("rami");
    expect(g.ramSeat).not.toBeNull();
    expect(g.leader).toBe(((g.ramSeat ?? 0) + 3) % 4);
  });

  it("plays nolo when nobody shows rami", () => {
    let g = start("DECL");
    /* Weaken every hand, so the AI declares nolo. */
    const weak = g.hands.map((h) => h.map((c) => ({ ...c, r: 2 }))) as GameState["hands"];
    g = { ...g, hands: weak };
    while (g.phase === "declare") {
      g = g.shows[0] === null ? act(g, { type: "declare", p: 0, decl: "nolo" }) : advance(g);
    }
    expect(g.mode).toBe("nolo");
    expect(g.ramSeat).toBeNull();
    expect(g.leader).toBe((g.dealer + 1) % 4);
  });

  it("forces rami under the Pakkorami boss", () => {
    let g = start("DECL");
    g = { ...g, boss: { id: "pakkorami", key: "boss.pakkorami" } };
    g = gameReducer(g, { type: "declare", p: 0, decl: "nolo" });
    expect(g.shows[0]?.decl).toBe("rami");
  });

  it("forces nolo under the Pakkonolo boss", () => {
    let g = start("DECL");
    g = { ...g, boss: { id: "pakkonolo", key: "boss.pakkonolo" } };
    g = gameReducer(g, { type: "declare", p: 0, decl: "rami" });
    expect(g.shows[0]?.decl).toBe("nolo");
  });

  /* Pakkonolo binds the player only: an opponent taking rami is what
     makes the blind playable at all. Every hand is aces, so handPower puts
     every AI seat over the rami threshold. */
  it("leaves the opponents free to show rami under Pakkonolo", () => {
    let g = start("DECL");
    const strong = g.hands.map((h) => h.map((c) => ({ ...c, r: 14 }))) as GameState["hands"];
    g = { ...g, hands: strong, boss: { id: "pakkonolo", key: "boss.pakkonolo" } };
    if (g.shows[0] === null) g = gameReducer(g, { type: "declare", p: 0, decl: "rami" });
    while (g.declIdx < 4) g = gameReducer(g, nextTick(g)!.action);
    expect(g.shows.map((s) => s?.decl)).toEqual(["nolo", "rami", "rami", "rami"]);
    g = advance(g);
    expect(g.mode).toBe("rami");
  });
});

describe("maantuntopakko is enforced by the reducer", () => {
  it("refuses an illegal card and says why", () => {
    let g = start("LEGAL");
    g = {
      ...g,
      phase: "play",
      turn: 0,
      mode: "rami",
      trick: [{ p: 1, card: C("H", 13) }],
      hands: [[C("H", 5), C("C", 9)], [], [], []],
    };
    const after = gameReducer(g, { type: "playCard", p: 0, uid: "does-not-matter" });
    expect(after.trick).toHaveLength(1);

    const illegal = gameReducer(g, { type: "playCard", p: 0, uid: g.hands[0][1].uid });
    expect(illegal.trick).toHaveLength(1);
    expect(illegal.toast?.key).toBe("toast.mustFollow");
    expect(illegal.toast?.suit).toBe("H");

    const legal = gameReducer(g, { type: "playCard", p: 0, uid: g.hands[0][0].uid });
    expect(legal.trick).toHaveLength(2);
  });

  /* What everybody at the table saw happen, kept for the opponents' memory. */
  it("remembers which suits a seat has failed to follow", () => {
    const playing = (hand: Card[], led = C("H", 13)): GameState => ({
      ...start("LEGAL"),
      phase: "play",
      turn: 0,
      mode: "rami",
      trick: [{ p: 3, card: led }],
      hands: [hand, [C("C", 2)], [C("C", 3)], [C("C", 4)]],
    });
    const after = (hand: Card[], led?: Card) =>
      gameReducer(playing(hand, led), { type: "playCard", p: 0, uid: hand[0].uid }).voids[0];

    expect(after([C("C", 9), C("D", 9)])).toEqual(["H"]);
    expect(after([C("H", 5), C("C", 9)])).toEqual([]);
    /* A stone card may be played with the suit in hand, a wild one is the suit,
       and a trick led with a stone has no suit to follow. */
    expect(after([C("C", 9, "stone"), C("H", 5)])).toEqual([]);
    expect(after([C("C", 9, "wild"), C("D", 9)])).toEqual([]);
    expect(after([C("C", 9), C("D", 9)], C("H", 13, "stone"))).toEqual([]);

    const twice = { ...playing([C("C", 9), C("D", 9)]), voids: [["H"], [], [], []] } as GameState;
    expect(
      gameReducer(twice, { type: "playCard", p: 0, uid: twice.hands[0][0].uid }).voids[0],
    ).toEqual(["H"]);
  });

  it("forgets them when the next deal is dealt", () => {
    const g = { ...start("LEGAL"), voids: [["H"], ["S"], [], ["D"]] } as GameState;
    const next = gameReducer({ ...g, phase: "handend" }, { type: "nextDeal" });
    expect(next.hands[0]).toHaveLength(13);
    expect(next.voids).toEqual([[], [], [], []]);
  });

  it("ignores a card played out of turn", () => {
    let g = start("LEGAL");
    g = { ...g, phase: "play", turn: 1 };
    const uid = g.hands[0][0].uid;
    expect(gameReducer(g, { type: "playCard", p: 0, uid }).trick).toHaveLength(0);
  });
});

describe("the tuppipakka swap needs the same card", () => {
  /* Suit and rank have to agree, so the side deck upgrades a card that was
     dealt to you rather than changing which cards you hold. */
  const swapState = (over: StateOver = {}): GameState => {
    const g = start("SWAP");
    return withOver(g, {
      phase: "swap",
      hands: [[C("S", 14), C("H", 7), C("D", 3)], [], [], []],
      sideDeck: [C("S", 14, "steel"), C("C", 12, "mult")],
      swaps: 2,
      swapsLeft: 2,
      usedSide: [],
      ...over,
    });
  };

  it("swaps the twin and keeps the enhancement in one pick", () => {
    const g = swapState();
    const done = gameReducer(g, { type: "pickSideCard", p: 0, uid: econOf(g, 0).sideDeck[0].uid });
    const twin = done.hands[0].find((c) => c.s === "S" && c.r === 14);
    expect(twin?.enh).toBe("steel");
    expect(twin?.srcUid).toBe(econOf(g, 0).sideDeck[0].uid);
    expect(done.hands[0]).toHaveLength(3);
    expect(econOf(done, 0).swapsLeft).toBe(1);
  });

  it("leaves every other hand card alone: only the twin changes", () => {
    const g = swapState();
    const done = gameReducer(g, { type: "pickSideCard", p: 0, uid: econOf(g, 0).sideDeck[0].uid });

    /* The 7H would be the natural card to dump, which is exactly what the
       rule forbids — the swap never reaches it. */
    const rest = done.hands[0].filter((c) => c.s !== "S" || c.r !== 14);
    expect(rest.map((c) => `${c.s}${c.r}`).sort()).toEqual(["D3", "H7"]);
    expect(rest.every((c) => c.enh === null && !c.srcUid)).toBe(true);
  });

  it("refuses a side-deck card whose twin was not dealt", () => {
    const g = swapState();
    /* The QC is in nobody's hand here. */
    const picked = gameReducer(g, {
      type: "pickSideCard",
      p: 0,
      uid: econOf(g, 0).sideDeck[1].uid,
    });
    expect(picked.toast?.key).toBe("toast.swapNoMatch");
    expect(econOf(picked, 0).swapsLeft).toBe(2);
    expect(econOf(picked, 0).usedSide).toEqual([]);
  });

  /* The swap panel disables its confirm button once the swaps are spent, and
     the bot checks swapsLeft before dispatching, so nothing in the project can
     reach this guard any more. The rule still lives in the reducer, so it is
     tested where it lives. */
  it("refuses a swap once the deal's swaps are spent", () => {
    const g = swapState({ swapsLeft: 0 });
    const picked = gameReducer(g, {
      type: "pickSideCard",
      p: 0,
      uid: econOf(g, 0).sideDeck[0].uid,
    });
    expect(picked.toast?.key).toBe("toast.noSwapsLeft");
    expect(econOf(picked, 0).usedSide).toEqual([]);
    expect(picked.hands[0]).toEqual(g.hands[0]);
  });

  it("does not offer a second swap for a card already swapped in", () => {
    const g = swapState({ sideDeck: [C("S", 14, "steel"), C("S", 14, "glass")] });
    const after = gameReducer(g, { type: "pickSideCard", p: 0, uid: econOf(g, 0).sideDeck[0].uid });
    expect(econOf(after, 0).swapsLeft).toBe(1);

    /* The steel card is in hand now; the glass card must not trade it away. */
    const again = gameReducer(after, {
      type: "pickSideCard",
      p: 0,
      uid: econOf(g, 0).sideDeck[1].uid,
    });
    expect(again.toast?.key).toBe("toast.swapNoMatch");
    expect(econOf(again, 0).swapsLeft).toBe(1);
    expect(after.hands[0].find((c) => c.s === "S" && c.r === 14)?.enh).toBe("steel");
  });

  it("skips the swap phase when the side deck matches nothing in hand", () => {
    let g = createRun("SKIPSWAP");
    g = withOver(g, { sideDeck: [C("S", 14, "steel")] });
    g = gameReducer(g, { type: "startBlind" });
    /* The AS went to exactly one of the four hands. */
    const mine = g.hands[0].some((c) => c.s === "S" && c.r === 14);
    expect(g.phase).toBe(mine ? "swap" : "declare");
  });
});

/* Sooli is offered only when the other side is the one playing rami. Shared
   with the seat-guard tests below, which need the same phase. */
const soolioffer = (): GameState => {
  for (const seed of ["SOOLI", "SOOLI2", "SOOLI3", "SOOLI4", "SOOLI5", "SOOLI6"]) {
    let g = start(seed);
    while (g.phase === "declare") {
      g = g.shows[0] === null ? act(g, { type: "declare", p: 0, decl: "nolo" }) : advance(g);
    }
    if (g.phase === "soolioffer") return g;
  }
  throw new Error("no seed produced a sooli offer");
};

describe("sooli", () => {
  const toOffer = soolioffer;

  it("sits the partner out and shrinks the trick to three", () => {
    let g = toOffer();
    g = gameReducer(g, { type: "acceptSooli", p: 0 });
    expect(g.sooli).toBe(true);
    expect(g.phase).toBe("sooligive");

    const give = g.hands[0][0].uid;
    g = gameReducer(g, { type: "sooliGive", p: 0, uid: give });
    expect(g.phase).toBe("soolireturn");
    g = gameReducer(g, nextTick(g)!.action);
    expect(g.phase).toBe("sooliready");
    expect(g.hands[2]).toHaveLength(0);
    expect(g.hands[0]).toHaveLength(13);
    expect(g.sooliExchange?.gave.uid).toBe(give);
    expect(trickSize(g)).toBe(3);
    /* The sooli player always plays last. */
    expect(g.sooliOrder?.[2]).toBe(0);
  });

  it("can be declined, and then plays as a normal ryosto", () => {
    /* The human's decline advances to the next candidate now — its own AI
       partner — rather than falling straight to play, so this drives the
       automatic steps that follow with act() rather than dispatching bare. */
    const g = act(toOffer(), { type: "declineSooli", p: 0 });
    expect(g.sooli).toBe(false);
    expect(g.phase).toBe("play");
    expect(g.ramTeam).toBe(1);
  });

  it("records the seat the offer went to", () => {
    expect(toOffer().sooliSeat).toBe(0);
  });

  /* The sooli player is a seat, not the literal 0. Seated at 1, the partner
     that sits out is 3 and the trailing seat of sooliOrder is 1 — with the
     sit-out hardcoded to hands[2] the wrong partner would be emptied and
     thirteen cards would be unaccounted for. */
  it("sits the right partner out with the sooli at seat 1", () => {
    const offer = toOffer();
    const at1: GameState = {
      ...offer,
      seats: ["ai", "human", "ai", "ai"],
      /* The declaration was team 1's under this seeding; a sooli at seat 1
         needs the rami on the other side. */
      ramSeat: 0,
      ramTeam: 0,
      sooliSeat: 1,
    };
    let g = gameReducer(at1, { type: "acceptSooli", p: 1 });
    expect(g.sooli).toBe(true);
    const give = g.hands[1][0].uid;
    g = gameReducer(g, { type: "sooliGive", p: 1, uid: give });
    g = gameReducer(g, nextTick(g)!.action);

    expect(g.hands[3]).toHaveLength(0);
    expect(g.hands[2]).toHaveLength(13);
    expect(g.hands[1]).toHaveLength(13);
    expect(g.sooliOrder).toEqual([0, 2, 1]);
    expect(g.sooliOrder?.[2]).toBe(1);
    expect(g.leader).toBe(0);
  });

  /* Every seat's cards are still on the table: the sit-out is one hand, not
     one plus a stray. */
  it("leaves exactly one hand empty whichever seat plays the sooli", () => {
    const offer = toOffer();
    for (const [seat, ram, ramTeam] of [
      [0, 1, 1],
      [1, 0, 0],
      [2, 1, 1],
      [3, 0, 0],
    ] as Array<[Seat, Seat, 0 | 1]>) {
      const seats: GameState["seats"] = ["ai", "ai", "ai", "ai"];
      seats[seat] = "human";
      const base: GameState = { ...offer, seats, sooliSeat: seat, ramSeat: ram, ramTeam };
      let g = gameReducer(base, { type: "acceptSooli", p: seat });
      g = gameReducer(g, { type: "sooliGive", p: seat, uid: g.hands[seat][0].uid });
      g = gameReducer(g, nextTick(g)!.action);
      expect(g.hands.map((h) => h.length).filter((n) => n === 0)).toHaveLength(1);
      expect(g.hands.reduce((a, h) => a + h.length, 0)).toBe(39);
      expect(g.sooliOrder?.[2]).toBe(seat);
    }
  });
});

/* The main run offers sooli to a bot defender too now — see
   2026-09-16-ai-takes-sooli-when-sensible, which reverses the "main game
   retains its single human-defender offer" criterion the both-defenders spec
   shipped. */
describe("AI sooli in the main run", () => {
  const highHand: GameState["hands"][number] = [C("S", 13), C("H", 13), C("D", 12), C("C", 12)];
  const lowHand: GameState["hands"][number] = (["S", "H", "C", "D"] as Suit[]).flatMap((s) =>
    (s === "S" ? [14, 2, 4, 5] : [14, 2, 4]).map((r) => C(s, r)),
  );

  it("both AI defenders can decline, reaching play with no soloist and no RNG spent", () => {
    const g: GameState = {
      ...createRun("MAINSOOLIDECLINE"),
      screen: null,
      challenge: null,
      phase: "soolioffer",
      dealer: 0,
      mode: "rami",
      ramSeat: 0,
      ramTeam: 0,
      seats: ["human", "ai", "ai", "ai"],
      sooliSeat: 1,
      hands: [[], highHand, [], highHand] as GameState["hands"],
    };
    const before = g.rngState;
    const after = advance(g);
    expect(after.phase).toBe("play");
    expect(after.sooliSeat).toBeNull();
    expect(after.sooli).toBe(false);
    expect(after.rngState).toBe(before);
  });

  it("an AI defender that passes shouldSooli runs the whole exchange through nextTick alone", () => {
    const g: GameState = {
      ...createRun("MAINSOOLIACCEPT"),
      screen: null,
      challenge: null,
      phase: "soolioffer",
      dealer: 0,
      mode: "rami",
      ramSeat: 0,
      ramTeam: 0,
      seats: ["human", "ai", "ai", "ai"],
      sooliSeat: 1,
      hands: [[], lowHand, [], lowHand] as GameState["hands"],
    };
    const after = advance(g);
    expect(after.sooli).toBe(true);
    expect(after.sooliSeat).toBe(1);
    expect(after.seats[after.sooliSeat!]).toBe("ai");
    expect(after.phase).toBe("play");
    /* Waiting on the run owner's own first card, not on a further tick. */
    expect(nextTick(after)).toBeNull();
  });
});

/* In a sooli only the soloist's pair banks. The main run can now reach the
   case the race's dealScores already restricted: the run owner's pair as the
   *declaring*, non-soloist side. */
describe("a sooli the other pair played banks nothing for this pair", () => {
  it("adds nothing to base, scored or the owner's wallet when an opponent soloed", () => {
    /* King beats the nines under sooli's ace-low order, so the run owner
       (seat 0, team 0) wins this trick — which is exactly the case that used
       to score for the owner regardless of who was soloing, since scoresFor's
       sooli branch is team-blind (winnerSeat !== sooliSeat) by design. */
    const trick: GameState["trick"] = [
      { p: 0, card: C("S", 13) },
      { p: 2, card: C("S", 9) },
      { p: 1, card: C("S", 8) },
    ];
    const g: GameState = {
      ...createRun("OTHERPAIRSSOOLI"),
      screen: null,
      phase: "resolve",
      mode: "rami",
      ramSeat: 0,
      ramTeam: 0,
      sooli: true,
      sooliSeat: 1,
      sooliBust: false,
      leader: 0,
      turn: 0,
      trick,
      base: 0,
      scored: 0,
    };
    const before = econOf(g, 0).money;
    const after = gameReducer(g, { type: "resolveTrick" } as Action);
    expect(after.winSeat).toBe(0);
    expect(after.sooliBust).toBe(false);
    expect(after.base).toBe(0);
    expect(after.scored).toBe(0);
    expect(econOf(after, 0).money).toBe(before);
  });
});

/* ==================== the seat guards ====================
   Every player action names the seat it acts for, and the reducer refuses one
   the state does not mark "human". Without the guard a dispatch naming an
   opponent would show their card, spend their swap or lay their hand. */
describe("an action for a seat that is not human", () => {
  const unchanged = (before: GameState, after: GameState) => expect(after).toEqual(before);

  const swapReady = (): GameState =>
    withOver(start("SWAPGUARD"), {
      phase: "swap",
      hands: [[C("S", 14), C("H", 7), C("D", 3)], [], [], []],
      sideDeck: [C("S", 14, "steel")],
      swaps: 2,
      swapsLeft: 2,
      usedSide: [],
    });

  const laydownReady = (): GameState => ({
    ...createRun("LAYGUARD"),
    challenge: "rummikub",
    mode: "rami",
    phase: "laydown",
    screen: null,
    tricks: [7, 6],
    layTurn: 0,
    layHands: [
      [C("S", 9), C("H", 9), C("C", 9), C("D", 4)],
      [C("S", 5), C("H", 5), C("C", 5), C("D", 2)],
    ],
  });

  it("refuses a declare for an opponent's seat", () => {
    const g = start("GUARD");
    expect(g.phase).toBe("declare");
    /* Seats 1 and 3 are "ai" in the default seating. */
    unchanged(g, gameReducer(g, { type: "declare", p: 1, decl: "rami" }));
    unchanged(g, gameReducer(g, { type: "declare", p: 3, decl: "nolo" }));
    /* the human seat's own declare does move the state */
    expect(gameReducer(g, { type: "declare", p: 0, decl: "rami" }).shows[0]).not.toBeNull();
  });

  it("refuses a pickSideCard for an opponent's seat", () => {
    const g = swapReady();
    const uid = econOf(g, 0).sideDeck[0].uid;
    unchanged(g, gameReducer(g, { type: "pickSideCard", p: 2, uid }));
    unchanged(g, gameReducer(g, { type: "pickSideCard", p: 1, uid }));
    expect(econOf(gameReducer(g, { type: "pickSideCard", p: 0, uid }), 0).swapsLeft).toBe(1);
  });

  it("refuses a sooliGive for an opponent's seat", () => {
    const g = gameReducer(soolioffer(), { type: "acceptSooli", p: 0 });
    expect(g.phase).toBe("sooligive");
    unchanged(g, gameReducer(g, { type: "sooliGive", p: 2, uid: g.hands[2][0].uid }));
    unchanged(g, gameReducer(g, { type: "sooliGive", p: 1, uid: g.hands[1][0].uid }));
    expect(gameReducer(g, { type: "sooliGive", p: 0, uid: g.hands[0][0].uid }).phase).toBe(
      "soolireturn",
    );
  });

  it("refuses an acceptSooli and a startSooliPlay for an opponent's seat", () => {
    const g = soolioffer();
    unchanged(g, gameReducer(g, { type: "acceptSooli", p: 1 }));
    unchanged(g, gameReducer(g, { type: "declineSooli", p: 2 }));
    const given = gameReducer(gameReducer(g, { type: "acceptSooli", p: 0 }), {
      type: "sooliGive",
      p: 0,
      uid: g.hands[0][0].uid,
    });
    const ready = gameReducer(given, nextTick(given)!.action);
    expect(ready.phase).toBe("sooliready");
    unchanged(ready, gameReducer(ready, { type: "startSooliPlay", p: 3 }));
  });

  it("refuses a layCards and a passLaydown for an opponent's seat", () => {
    const g = laydownReady();
    const set = g.layHands[0].slice(0, 3).map((c) => c.uid);
    unchanged(g, gameReducer(g, { type: "layCards", p: 1, combos: [set] }));
    unchanged(g, gameReducer(g, { type: "passLaydown", p: 3 }));
    expect(gameReducer(g, { type: "layCards", p: 0, combos: [set] }).layTurn).toBe(1);
  });

  it("refuses a hand reorder for an opponent's seat", () => {
    const g = start("ORDERGUARD");
    const theirs = g.hands[1].map((c) => c.uid).reverse();
    unchanged(g, gameReducer(g, { type: "reorderHand", p: 1, uids: theirs }));
    unchanged(g, gameReducer(g, { type: "moveCard", p: 2, uid: g.hands[2][0].uid, dir: 1 }));
    unchanged(g, gameReducer(g, { type: "setSortMode", p: 3, mode: "rank" }));
  });

  /* The five economy actions are guarded like every other seat-carrying one,
     and silently: seat 1 is an AI, so a dispatch naming it is a bug in the
     sender rather than something to tell the player about. The guard sits
     ahead of every toast, temppukielto's included. */
  it("refuses every economy action for an opponent's seat", () => {
    /* The opponent's wallet is stocked too, so the seat guard is the only
       thing in the way: against an empty wallet every one of the five would
       return on its own and the guard would be untested. */
    const stock: Partial<PlayerEconomy> = {
      money: 50,
      jokers: [JOKERS[1]],
      consumables: [CONSUMABLES[0]],
      sideDeck: [C("S", 14, "steel")],
      shop: [{ kind: "joker", data: JOKERS[0], price: 5, sold: false }],
    };
    const g = withEcon(
      withOver(createRun("ECONGUARD"), { phase: "play", screen: null, ...stock }),
      1,
      stock,
    );
    expect(g.seats[1]).toBe("ai");
    /* And each of the five does move seat 0's own wallet, so the refusals
       below are the guard's doing and not a fixture nothing can act on. */
    for (const action of [
      { type: "buy", p: 0, index: 0 },
      { type: "reroll", p: 0 },
      { type: "sellJoker", p: 0, index: 0 },
      { type: "sellSideCard", p: 0, index: 0 },
      { type: "useConsumable", p: 0, index: 0 },
    ] as Action[])
      expect(econOf(gameReducer(g, action), 0), `${action.type} did nothing`).not.toEqual(
        econOf(g, 0),
      );
    for (const action of [
      { type: "buy", p: 1, index: 0 },
      { type: "reroll", p: 1 },
      { type: "sellJoker", p: 1, index: 0 },
      { type: "sellSideCard", p: 1, index: 0 },
      { type: "useConsumable", p: 1, index: 0 },
    ] as Action[]) {
      const after = gameReducer(g, action);
      unchanged(g, after);
      expect(after.toast, `${action.type} toasted`).toBeNull();
    }
  });

  /* Under the trick ban the toast comes first for a human — the boss shuts the
     tricks, and the player is told which. For an AI seat there is nobody to
     tell, so the seat guard has to stay ahead of it. */
  it("says nothing about the trick ban to an opponent's seat", () => {
    const ban = BIG_BOSSES.find((b) => b.id === "temppukielto")!;
    /* The opponent holds the same trick, so the seat guard is what silences
       the boss's toast rather than an empty box. */
    const g = withEcon(
      withOver(start("BANGUARD"), { phase: "play", boss: ban, consumables: [CONSUMABLES[0]] }),
      1,
      { consumables: [CONSUMABLES[0]] },
    );
    expect(gameReducer(g, { type: "useConsumable", p: 0, index: 0 }).toast?.key).toBe(
      "toast.tricksBanned",
    );
    unchanged(g, gameReducer(g, { type: "useConsumable", p: 1, index: 0 }));
  });

  /* One wallet moves, and only one. A reducer that wrote to economies[0]
     regardless of action.p would pass every assertion in this file that only
     ever shops from seat 0 — hence the second half, which shops from a human
     seated at 1 and watches seat 0's purse. */
  const shelf = (seat: Seat, over: Partial<GameState> = {}): GameState =>
    withEcon(
      {
        ...createRun("ECONWALLET"),
        phase: "shop",
        screen: { kind: "shop" },
        ...over,
      },
      seat,
      { money: 50, shop: [{ kind: "joker", data: JOKERS[0], price: 5, sold: false }] },
    );

  it("charges the acting seat's wallet and leaves the other three alone", () => {
    const g = shelf(0);
    const after = gameReducer(g, { type: "buy", p: 0, index: 0 });
    expect(econOf(after, 0).money).toBe(45);
    expect(econOf(after, 0).jokers).toEqual([JOKERS[0]]);
    for (const p of [1, 2, 3] as const) expect(econOf(after, p)).toEqual(newEconomy());
  });

  it("charges the wallet of a human seated anywhere but 0", () => {
    const g = shelf(1, { seats: ["ai", "human", "ai", "ai"] });
    const after = gameReducer(g, { type: "buy", p: 1, index: 0 });
    expect(econOf(after, 1).money).toBe(45);
    expect(econOf(after, 1).jokers).toEqual([JOKERS[0]]);
    for (const p of [0, 2, 3] as const) expect(econOf(after, p)).toEqual(newEconomy());
  });
});

/* ==================== the clock reads `seats`, not seat 0 ====================
   nextTick plays a seat marked "ai" and waits for one marked "human". Reverted
   to a `=== 0` test, the clock would play the human's own cards from any seat
   but 0 and never move at all from seat 0's opponents. */
describe("the clock's gates", () => {
  const humanAt = (g: GameState, p: 0 | 1 | 2 | 3): GameState => {
    const seats: GameState["seats"] = ["ai", "ai", "ai", "ai"];
    seats[p] = "human";
    return { ...g, seats };
  };

  it("waits for a human declaration and plays an ai one, at any seat", () => {
    const g = start("TICKDECL");
    expect(g.phase).toBe("declare");
    for (const p of [0, 1, 2, 3] as Seat[]) {
      let s = humanAt(g, p);
      /* The other three choose without waiting for the human. */
      for (let i = 0; i < 3; i++) {
        expect(nextTick(s)?.action.type).toBe("aiDeclare");
        s = gameReducer(s, { type: "aiDeclare" });
      }
      expect(s.shows[p]).toBeNull();
      expect(waitingSeat(s)).toBe(p);
      expect(nextTick(s)).toBeNull();
      expect(gameReducer(s, { type: "aiDeclare" })).toBe(s);
    }
  });

  it("waits for a human turn and plays an ai one, at any seat", () => {
    const base = { ...start("TICKPLAY"), phase: "play" as const, turn: 2 as const, screen: null };
    expect(nextTick(humanAt(base, 2))).toBeNull();
    expect(nextTick(humanAt(base, 0))?.action.type).toBe("aiPlay");
    expect(nextTick(humanAt(base, 1))?.action.type).toBe("aiPlay");
  });

  it("waits for a laydown turn either seat of whose team is human", () => {
    const base: GameState = {
      ...createRun("TICKLAY"),
      challenge: "rummikub",
      phase: "laydown",
      screen: null,
      layTurn: 1,
    };
    /* Team 1 is seats 1 and 3: a human in either of them owns the turn. */
    expect(nextTick(humanAt(base, 1))).toBeNull();
    expect(nextTick(humanAt(base, 3))).toBeNull();
    expect(nextTick(humanAt(base, 0))?.action.type).toBe("aiLaydown");
    expect(nextTick(humanAt(base, 2))?.action.type).toBe("aiLaydown");
  });
});

describe("cash-out", () => {
  /* The reward is worked out in the state transition, so a redraw cannot pay
     it twice. */
  it("awards the reward exactly once", () => {
    let g = createRun("CASH");
    g = {
      ...g,
      screen: null,
      blindScore: 99999,
      target: 1,
      phase: "handend",
      handScore: 500,
      dealsLeft: 2,
    };
    const once = gameReducer(g, { type: "showHandResult" });
    expect(once.screen?.kind).toBe("cashout");
    const money = econOf(once, 0).money;
    /* The same action again does nothing, because the step is already done. */
    const again = gameReducer(once, { type: "showHandResult" });
    expect(econOf(again, 0).money).toBe(money);
    expect(money).toBeGreaterThan(econOf(g, 0).money);
  });

  it("banks the blind score into the run total exactly once", () => {
    const g: GameState = {
      ...createRun("CASH"),
      screen: null,
      blindScore: 4200,
      target: 1,
      phase: "handend",
      handScore: 500,
      dealsLeft: 2,
    };
    const once = gameReducer(g, { type: "showHandResult" });
    expect(once.runScore).toBe(4200);
    /* The same action again opens no second cash-out, so it banks nothing. */
    expect(gameReducer(once, { type: "showHandResult" }).runScore).toBe(4200);
  });

  it("reports the breakdown that the screen shows", () => {
    let g = createRun("CASH");
    g = withOver(g, {
      screen: null,
      blindScore: 99999,
      target: 1,
      phase: "handend",
      handScore: 500,
      dealsLeft: 2,
      money: 20,
    });
    const s = gameReducer(g, { type: "showHandResult" }).screen;
    if (s?.kind !== "cashout") throw new Error("expected a cash-out screen");
    expect(s.reward + s.bonus + s.interest + s.spare).toBe(s.bank - 20);
  });

  /* The $6 sooli bonus belongs to the soloist's pair alone (see
     2026-09-16-ai-takes-sooli-when-sensible): today it is only ever the run
     owner's pair that has ever been able to solo, but a bot defender can now
     solo against the owner's own declaring pair instead. */
  it("pays the sooli bonus to the soloist's pair only", () => {
    const base: GameState = {
      ...createRun("CASHSOOLI"),
      screen: null,
      blindScore: 99999,
      target: 1,
      phase: "handend",
      handScore: 500,
      dealsLeft: 2,
      sooli: true,
    };
    const opponentSoloed = gameReducer({ ...base, sooliSeat: 1 }, { type: "showHandResult" });
    if (opponentSoloed.screen?.kind !== "cashout") throw new Error("expected a cash-out screen");
    expect(opponentSoloed.screen.bonus).toBe(0);
    const ownerSoloed = gameReducer({ ...base, sooliSeat: 0 }, { type: "showHandResult" });
    if (ownerSoloed.screen?.kind !== "cashout") throw new Error("expected a cash-out screen");
    expect(ownerSoloed.screen.bonus).toBe(6);
  });
});

describe("the shop", () => {
  const openShop = (seed = "SHOP") =>
    gameReducer(withOver(createRun(seed), { money: 50 }), { type: "toShop" });

  it("charges for a purchase and marks the item sold", () => {
    const g = openShop();
    const item = (econOf(g, 0).shop ?? [])[0];
    const after = gameReducer(g, { type: "buy", p: 0, index: 0 });
    expect(econOf(after, 0).money).toBe(econOf(g, 0).money - item.price);
    expect(econOf(after, 0).shop?.[0].sold).toBe(true);
  });

  it("refuses a purchase you cannot afford", () => {
    const g = withOver(openShop(), { money: 0 });
    const after = gameReducer(g, { type: "buy", p: 0, index: 0 });
    expect(econOf(after, 0).money).toBe(0);
    expect(econOf(after, 0).shop?.[0].sold).toBe(false);
  });

  it("raises the reroll cost by two each time", () => {
    let g = openShop();
    const first = econOf(g, 0).rerollCost;
    g = gameReducer(g, { type: "reroll", p: 0 });
    expect(econOf(g, 0).rerollCost).toBe(first + 2);
    g = gameReducer(g, { type: "reroll", p: 0 });
    expect(econOf(g, 0).rerollCost).toBe(first + 4);
  });

  /* Every card offer names a card, stone included: under the same-card swap
     rule the suit and rank are which card it upgrades, so a stone offer fixed
     at 2S would make a second stone card unusable. */
  it("gives every card offer a suit, a rank and a label", () => {
    const rng = makeRng(seedHash("OFFERS"));
    const offers = Array.from({ length: 300 }, () => rollCardOffer(rng));
    for (const o of offers) {
      expect(o.card.s).toMatch(/^[SHDC]$/);
      expect(o.card.r).toBeGreaterThanOrEqual(2);
      expect(o.card.r).toBeLessThanOrEqual(14);
      expect(o.cardLabel).toBeTruthy();
    }
    const stones = offers.filter((o) => o.card.enh === "stone");
    expect(stones.length).toBeGreaterThan(0);
    expect(new Set(stones.map((o) => o.card.s + o.card.r)).size).toBeGreaterThan(1);
  });

  /* One voucher shop per ante, which is now the shop after the big boss and no
     other. A `>= 2` guard would offer vouchers twice an ante against a table of
     six, and an `=== 2` one would move them to the small boss. */
  it("stocks vouchers only in the shop that follows the big boss", () => {
    const shopsAt = (blindIdx: number) =>
      Array.from({ length: 20 }, (_, i) =>
        gameReducer(withOver(createRun(`VOUCHER${i}`), { money: 50, blindIdx }), {
          type: "toShop",
        }),
      );
    const flags = [0, 1, 2, 3].map((i) => shopsAt(i).every((g) => econOf(g, 0).shopAfterBoss));
    expect(flags).toEqual([false, false, false, true]);
    const anyVoucher = (blindIdx: number) =>
      shopsAt(blindIdx).some((g) => (econOf(g, 0).shop ?? []).some((it) => it.kind === "voucher"));
    expect([0, 1, 2].map(anyVoucher)).toEqual([false, false, false]);
    expect(anyVoucher(3)).toBe(true);
  });

  /* Buying into a full inventory. `replace` is an index into that inventory,
     and every case below names a non-zero one on purpose: a hard-coded
     splice(0, 1) would pass a test that only ever replaced the first item. */
  const shopWith = (item: ShopItem, over: StateOver = {}): GameState =>
    withOver(createRun("REPLACE"), {
      money: 50,
      phase: "shop",
      screen: { kind: "shop" },
      shop: [item],
      /* Past anything the shared card factory has minted, so a bought card can
       never be handed a uid a fixture card already holds. */
      uidSeq: 5000,
      ...over,
    });
  const jokerOffer: ShopItem = { kind: "joker", data: JOKERS[0], price: 5, sold: false };
  const consOffer: ShopItem = { kind: "consumable", data: CONSUMABLES[0], price: 4, sold: false };
  const cardOffer: ShopItem = {
    kind: "card",
    data: {
      id: "card-goldH7",
      key: "enh.gold",
      g: "$",
      p: 5,
      cardLabel: "7H",
      card: { s: "H", r: 7, enh: "gold" },
    },
    price: 5,
    sold: false,
  };
  const fullJokers = () =>
    shopWith(jokerOffer, {
      jokers: [JOKERS[1], JOKERS[2], JOKERS[3], JOKERS[4]],
      jokerSlots: 4,
    });
  const fullSideDeck = () =>
    shopWith(cardOffer, {
      sideDeck: [C("S", 3, "bonus"), C("D", 9, "wild"), C("C", 11, "steel")],
      sideSlots: 3,
    });
  const fullConsumables = () =>
    shopWith(consOffer, { consumables: [CONSUMABLES[1], CONSUMABLES[2]], consSlots: 2 });

  it("replaces the named joker and charges the full price", () => {
    const g = fullJokers();
    const after = gameReducer(g, { type: "buy", p: 0, index: 0, replace: 2 });
    expect(econOf(after, 0).jokers).toHaveLength(econOf(g, 0).jokerSlots);
    expect(econOf(after, 0).jokers.map((j) => j.id)).toEqual([
      JOKERS[1].id,
      JOKERS[2].id,
      JOKERS[4].id,
      JOKERS[0].id,
    ]);
    expect(econOf(after, 0).money).toBe(econOf(g, 0).money - jokerOffer.price);
    expect(econOf(after, 0).shop?.[0].sold).toBe(true);
    expect(after.toast).toBeNull();
  });

  /* Asserted by uid rather than by length: a pop() instead of a splice would
     keep the count and throw away the wrong card. */
  it("replaces the named tuppipakka card", () => {
    const g = fullSideDeck();
    const after = gameReducer(g, { type: "buy", p: 0, index: 0, replace: 1 });
    expect(econOf(after, 0).sideDeck).toHaveLength(econOf(g, 0).sideSlots);
    const uids = econOf(after, 0).sideDeck.map((c) => c.uid);
    expect(uids).toContain(econOf(g, 0).sideDeck[0].uid);
    expect(uids).not.toContain(econOf(g, 0).sideDeck[1].uid);
    expect(uids).toContain(econOf(g, 0).sideDeck[2].uid);
    const bought = econOf(after, 0).sideDeck[econOf(after, 0).sideDeck.length - 1];
    expect([bought.s, bought.r, bought.enh]).toEqual(["H", 7, "gold"]);
    expect(econOf(after, 0).money).toBe(econOf(g, 0).money - cardOffer.price);
    expect(econOf(after, 0).shop?.[0].sold).toBe(true);
    expect(after.toast).toBeNull();
  });

  it("replaces the named trick", () => {
    const g = fullConsumables();
    const after = gameReducer(g, { type: "buy", p: 0, index: 0, replace: 1 });
    expect(econOf(after, 0).consumables).toHaveLength(econOf(g, 0).consSlots);
    expect(econOf(after, 0).consumables.map((c) => c.id)).toEqual([
      CONSUMABLES[1].id,
      CONSUMABLES[0].id,
    ]);
    expect(econOf(after, 0).money).toBe(econOf(g, 0).money - consOffer.price);
    expect(econOf(after, 0).shop?.[0].sold).toBe(true);
    expect(after.toast).toBeNull();
  });

  /* An index nothing named must cost nothing: splice(-1, 1) would quietly
     drop the last joker, so the whole list is compared, not just its length. */
  it.each([-1, 4])("refuses a replace index of %i and keeps every joker", (replace) => {
    const g = fullJokers();
    const after = gameReducer(g, { type: "buy", p: 0, index: 0, replace });
    expect(econOf(after, 0).jokers.map((j) => j.id)).toEqual(econOf(g, 0).jokers.map((j) => j.id));
    expect(econOf(after, 0).money).toBe(econOf(g, 0).money);
    expect(econOf(after, 0).shop?.[0].sold).toBe(false);
    expect(after.toast?.key).toBe("toast.jokerSlotsFull");
  });

  it("discards nothing when the storage has room", () => {
    const g = shopWith(jokerOffer, { jokers: [JOKERS[1]], jokerSlots: 4 });
    const after = gameReducer(g, { type: "buy", p: 0, index: 0, replace: 0 });
    expect(econOf(after, 0).jokers.map((j) => j.id)).toEqual([JOKERS[1].id, JOKERS[0].id]);
    expect(econOf(after, 0).money).toBe(econOf(g, 0).money - jokerOffer.price);
    expect(econOf(after, 0).shop?.[0].sold).toBe(true);
  });

  /* The three guards stay the rule's authority even though the shop now offers
     the picker instead of reaching them, exactly as the swap panel no longer
     reaches toast.swapNoMatch. */
  const FULL: Array<[string, () => GameState, string, (g: GameState) => unknown]> = [
    ["toast.jokerSlotsFull", fullJokers, "toast.jokerSlotsFull", (g) => econOf(g, 0).jokers.length],
    ["toast.sideDeckFull", fullSideDeck, "toast.sideDeckFull", (g) => econOf(g, 0).sideDeck.length],
    [
      "toast.trickSlotsFull",
      fullConsumables,
      "toast.trickSlotsFull",
      (g) => econOf(g, 0).consumables.length,
    ],
  ];

  it.each(FULL)("raises %s for a buy with no replace", (_label, make, key, count) => {
    const g = make();
    const after = gameReducer(g, { type: "buy", p: 0, index: 0 });
    expect(after.toast?.key).toBe(key);
    expect(count(after)).toBe(count(g));
    expect(econOf(after, 0).money).toBe(econOf(g, 0).money);
    expect(econOf(after, 0).shop?.[0].sold).toBe(false);
  });

  it("pays out when selling a joker", () => {
    let g = withOver(createRun("SELL"), { money: 0 });
    const shop = gameReducer(withOver(g, { money: 50 }), { type: "toShop" });
    const jokerIdx = (econOf(shop, 0).shop ?? []).findIndex((i) => i.kind === "joker");
    if (jokerIdx < 0) return;
    g = gameReducer(shop, { type: "buy", p: 0, index: jokerIdx });
    const beforeSale = econOf(g, 0).money;
    g = gameReducer(g, { type: "sellJoker", p: 0, index: 0 });
    expect(econOf(g, 0).jokers).toHaveLength(0);
    expect(econOf(g, 0).money).toBeGreaterThan(beforeSale);
    expect(g.toast?.key).toBe("toast.soldJoker");
  });
});

/* ==================== the other three wallets stay empty ====================
   Only the owner's wallet is ever spent, and only its shop is rolled: rolling
   four shelves would draw four times the randomness and move every literal in
   seats.test.ts, and a shop for an AI seat has no buyer. */
describe("a blind and its shop leave the other seats' wallets untouched", () => {
  it("holds economies[1..3] at newEconomy() through a blind and a shop", () => {
    let s = playBlind(createRun("EMPTYWALLETS"), basicPolicy);
    while (s.screen?.kind === "dealend")
      s = playToScreen(advance(gameReducer(s, { type: "nextDeal" })), basicPolicy);
    expect(s.screen?.kind).toBe("cashout");
    /* The owner's purse moved, so the assertion below is about the other
       three and not about a run that never earned anything. */
    expect(econOf(s, 0).money).not.toBe(newEconomy().money);
    s = advance(gameReducer(s, { type: "toShop" }));
    expect(econOf(s, 0).shop).not.toBeNull();
    for (const p of [1, 2, 3] as const) expect(econOf(s, p)).toEqual(newEconomy());
  });
});

/* ==================== whose wallet the reducer banks from ====================
   resolveTrick hands scoreTrick the *owner's* seat, which in nolo and sooli is
   not the trick's winner: the game scores the tricks a side dodged. The
   golden run in seats.test.ts cannot see this decision, because basicPolicy
   never buys and so every wallet in it is empty and indistinguishable — this
   is where a wallet resolved from the winner instead of the owner shows up in
   a banked score rather than only in a unit-level call. */
describe("a dodged trick banks from the owner's wallet", () => {
  const jokerBy = (id: string) => {
    const j = JOKERS.find((x) => x.id === id);
    if (!j) throw new Error("no such joker: " + id);
    return j;
  };
  /* Nolo, seat 1 leads the ace and takes the trick, so team 0 scores it. */
  const trick: GameState["trick"] = [
    { p: 1, card: C("S", 14) },
    { p: 2, card: C("H", 5) },
    { p: 0, card: C("D", 7) },
    { p: 3, card: C("C", 9) },
  ];
  const resolve = (g: GameState) =>
    gameReducer({ ...g, phase: "resolve", leader: 1, turn: 1, mode: "nolo", trick }, {
      type: "resolveTrick",
    } as Action);

  const bare = createRun("WHOSEWALLET");
  /* nolomestari fires on any nolo trick, and the chip bonus is per card. */
  const owner = withEcon(bare, 0, { jokers: [jokerBy("nolomestari")], chipBonus: 4 });
  /* herttaherra scores a heart, and there is exactly one heart in the trick,
     so a wallet resolved from the winner (seat 1) or from either opponent
     gives a different base than one resolved from the owner. */
  const others = ([1, 2, 3] as const).reduce(
    (g, p) => withEcon(g, p, { jokers: [jokerBy("herttaherra")], chipBonus: 40 }),
    owner,
  );

  it("scores the owner's jokers and chip bonus, not the winner's", () => {
    expect(resolve(owner).base).toBeGreaterThan(resolve(bare).base);
    expect(resolve(owner).pop?.mult).toBe((resolve(bare).pop?.mult ?? 0) + 6);
    expect(resolve(owner).pop?.chips).toBe((resolve(bare).pop?.chips ?? 0) + 4 * trick.length);
  });

  it("banks the same score when the other three seats hold different wallets", () => {
    expect(resolve(others).base).toBe(resolve(owner).base);
    expect(resolve(others).pop).toEqual(resolve(owner).pop);
  });
});

/* The run total is a sum of blind scores the game already computed, so the
   test adds up the same numbers from the outside and compares. */
describe("the run total", () => {
  /* Plays whole blinds, collecting each blind score as cash-out banks it. */
  const bankBlinds = (seed: string, limit: number) => {
    let s = createRun(seed);
    const banked: number[] = [];
    for (let i = 0; i < limit; i++) {
      s = playBlind(s, basicPolicy);
      while (s.screen?.kind === "dealend") {
        s = playToScreen(advance(gameReducer(s, { type: "nextDeal" })), basicPolicy);
      }
      if (s.screen?.kind !== "cashout") break;
      banked.push(s.blindScore);
      s = advance(gameReducer(s, { type: "toShop" }));
      s = advance(gameReducer(s, { type: "nextBlind" }));
      if (s.screen?.kind === "victory") break;
    }
    return { state: s, banked };
  };

  const sum = (ns: number[]) => ns.reduce((a, b) => a + b, 0);

  it("adds up the blinds the run cleared", () => {
    const { state, banked } = bankBlinds("TOTALS", 2);
    expect(banked).toHaveLength(2);
    expect(banked.every((b) => b > 0)).toBe(true);
    expect(state.runScore).toBe(sum(banked));
  });

  /* A different seed from the test above, because this one needs a run that
     dies on a blind it scored something on. Which seeds do that moves whenever
     the opponents play differently or a boss row is added, so it has to be
     looked for again then; the blindScore assertion is what keeps the seed
     honest. */
  it("counts nothing for the blind the run dies on", () => {
    const { state, banked } = bankBlinds("RUNEND17", 60);
    expect(state.screen?.kind).toBe("gameover");
    expect(banked.length).toBeGreaterThan(0);
    /* The failed blind scored something and none of it is banked: the total is
       exactly what cash-out took. */
    expect(state.blindScore).toBeGreaterThan(0);
    expect(state.runScore).toBe(sum(banked));
    expect(state.runScore).not.toBe(sum(banked) + state.blindScore);
  });

  it("starts a new run at zero", () => {
    const g = { ...createRun("TOTAL"), runScore: 12345 };
    expect(gameReducer(g, { type: "newRun" }).runScore).toBe(0);
  });
});

describe("a run", () => {
  it("keeps the best ante across a restart", () => {
    const g = { ...createRun("BEST"), bestAnte: 5 };
    expect(gameReducer(g, { type: "newRun" }).bestAnte).toBe(5);
    expect(gameReducer(g, { type: "newRun" }).ante).toBe(1);
  });

  it("plays several blinds without stalling", () => {
    const run = playRun("RUN", basicPolicy, 6);
    expect(["victory", "gameover", "limit"]).toContain(run.outcome);
    expect(run.deals.length).toBeGreaterThan(0);
    expect(run.deals.every((d) => d >= 0)).toBe(true);
  });

  it("never leaves a legal move undiscoverable in the play phase", () => {
    let g = advance(gameReducer(createRun("MOVES"), { type: "startBlind" }));
    while (g.phase === "declare") {
      g = g.shows[0] === null ? act(g, { type: "declare", p: 0, decl: "nolo" }) : advance(g);
    }
    if (g.phase === "soolioffer") g = act(g, { type: "declineSooli", p: 0 });
    let guard = 0;
    while (g.phase === "play" && guard++ < 20) {
      expect(legalCards(g, 0).length).toBeGreaterThan(0);
      g = act(g, { type: "playCard", p: 0, uid: legalCards(g, 0)[0].uid });
      if (g.screen) break;
    }
  });
});

/* ==================== the ante ladder ====================
   Four blinds to an ante — small, big, small boss, big boss — and ten antes to
   a run. The boss is rolled inside startBlind, so a state under a named boss
   has to be found rather than written: a hand-set boss would be overwritten by
   the action itself. */
const openedUnder = (id: string, blindIdx: number, over: Partial<GameState> = {}): GameState => {
  for (let i = 0; i < 400; i++) {
    const g = gameReducer({ ...createRun(`BOSS${i}`), blindIdx, ...over }, { type: "startBlind" });
    if (g.boss?.id === id) return g;
  }
  throw new Error(`no seed in 400 rolled the boss ${id}`);
};

const seedUnder = (id: string, blindIdx: number): string => {
  for (let i = 0; i < 400; i++) {
    const seed = `BOSS${i}`;
    if (gameReducer({ ...createRun(seed), blindIdx }, { type: "startBlind" }).boss?.id === id)
      return seed;
  }
  throw new Error(`no seed in 400 rolled the boss ${id}`);
};

describe("an ante is four blinds", () => {
  it("walks 0 to 3 and rolls the ante over only from the last blind", () => {
    let g: GameState = createRun("LADDER");
    const walked: number[] = [];
    for (let i = 0; i < 3; i++) {
      walked.push(g.blindIdx);
      g = gameReducer(g, { type: "nextBlind" });
      expect(g.ante).toBe(1);
    }
    walked.push(g.blindIdx);
    expect(walked).toEqual([0, 1, 2, 3]);
    expect(g.beaten).toEqual([true, true, true, false]);

    const rolled = gameReducer(g, { type: "nextBlind" });
    expect(rolled.ante).toBe(2);
    expect(rolled.blindIdx).toBe(0);
    expect(rolled.beaten).toEqual([false, false, false, false]);
    expect(rolled.screen).toEqual({ kind: "blindselect" });
  });

  it("draws the two bosses from different pools and scales the four targets", () => {
    let g: GameState = createRun("ANTEONE");
    const bosses: Array<string | null> = [];
    const targets: number[] = [];
    for (let i = 0; i < 4; i++) {
      const opened = gameReducer(g, { type: "startBlind" });
      expect(opened.blindIdx).toBe(i);
      bosses.push(opened.boss?.id ?? null);
      targets.push(opened.target);
      g = gameReducer(opened, { type: "nextBlind" });
    }
    expect(bosses[0]).toBeNull();
    expect(bosses[1]).toBeNull();
    expect(SMALL_BOSSES.map((b) => b.id)).toContain(bosses[2]);
    expect(BIG_BOSSES.map((b) => b.id)).toContain(bosses[3]);
    /* Disjoint pools, so the ante's two bosses cannot be the same one. */
    expect(bosses[2]).not.toBe(bosses[3]);

    const a = ANTES[0];
    expect(targets).toEqual([a, Math.round(a * 1.5), a * 2, Math.round(a * 2.5)]);
  });

  it("opens victory on the big boss of the tenth ante and not before", () => {
    const at = (ante: number, blindIdx: number) => ({ ...createRun("WIN"), ante, blindIdx });

    const last = gameReducer(at(10, 2), { type: "nextBlind" });
    expect(last.blindIdx).toBe(3);
    expect(last.ante).toBe(10);
    expect(last.screen).toEqual({ kind: "blindselect" });

    const won = gameReducer(at(10, 3), { type: "nextBlind" });
    expect(won.screen).toEqual({ kind: "victory" });
    expect(won.bestAnte).toBeGreaterThanOrEqual(11);

    /* The ninth ante's big boss is a rollover, not a win. */
    const ninth = gameReducer(at(9, 3), { type: "nextBlind" });
    expect(ninth.ante).toBe(10);
    expect(ninth.blindIdx).toBe(0);
    expect(ninth.screen).toEqual({ kind: "blindselect" });
  });

  it.each([2, 3])("refuses to skip the boss blind at index %i", (blindIdx) => {
    const g = withOver(createRun("SKIP"), { blindIdx, money: 12 });
    const after = gameReducer(g, { type: "skipBlind" });
    expect(after.blindIdx).toBe(blindIdx);
    expect(econOf(after, 0).money).toBe(12);
    expect(after.beaten).toEqual(g.beaten);
  });

  it.each([0, 1])("still skips the ordinary blind at index %i", (blindIdx) => {
    const g = withOver(createRun("SKIP"), { blindIdx, money: 12 });
    const after = gameReducer(g, { type: "skipBlind" });
    expect(after.blindIdx).toBe(blindIdx + 1);
    expect(econOf(after, 0).money).toBe(14);
    expect(after.beaten[blindIdx]).toBe(true);
  });
});

describe("the new bosses", () => {
  it("takes a deal off the blind under Kiire", () => {
    const g = openedUnder("kiire", 3);
    expect(g.deals).toBe(4);
    expect(g.blindDeals).toBe(Math.max(1, g.deals - 1));
    expect(g.blindDeals).toBe(3);
    expect(g.dealsLeft).toBe(3);

    /* Every other blind is still the run's full allowance. */
    expect(openedUnder("harmaus", 3).blindDeals).toBe(4);
    expect(gameReducer(createRun("PLAIN"), { type: "startBlind" }).blindDeals).toBe(4);

    let s = playToScreen(advance(g), basicPolicy);
    let played = 1;
    while (s.screen?.kind === "dealend") {
      s = playToScreen(advance(gameReducer(s, { type: "nextDeal" })), basicPolicy);
      played++;
    }
    expect(played).toBeLessThanOrEqual(3);
    expect(s.dealsLeft).toBe(g.blindDeals - played);
    expect(["cashout", "gameover"]).toContain(s.screen?.kind);
  });

  /* Harmaus closes the tuppipakka. The side deck below holds the twin of a card
     actually dealt, so the swap phase would open without the boss — asserted
     through anySwapAvailable rather than assumed. */
  it("closes the side deck under Harmaus, on every deal of the blind", () => {
    const seed = seedUnder("harmaus", 3);
    const pre = { ...createRun(seed), blindIdx: 3 };
    const dealt = gameReducer(pre, { type: "startBlind" });
    const twin = dealt.hands[0][0];
    const g = gameReducer(withOver(pre, { sideDeck: [C(twin.s, twin.r, "wild")] }), {
      type: "startBlind",
    });

    expect(g.boss?.id).toBe("harmaus");
    expect(econOf(g, 0).swapsLeft).toBe(0);
    /* anySwapAvailable reads the hand and the side deck, not the swaps left,
       so it says the deal would otherwise have had a swap to make. */
    expect(anySwapAvailable(g, 0)).toBe(true);
    expect(g.phase).not.toBe("swap");
    expect(g.hands[0].every((c) => !c.enh)).toBe(true);

    /* The swaps are refilled at every deal, not at every blind, so the second
       deal of the blind is where a gate placed in startBlind alone falls
       through. The target is pushed out of reach so the blind cannot end on
       its first deal, and the side deck is armed with a twin of the second
       deal's hand as well — otherwise the phase assertion would pass on a deal
       that had no swap to make anyway. The extra card changes no roll: under
       this boss nothing is ever swapped. */
    const far = { ...g, target: 10 ** 9 };
    const probe = gameReducer(playToScreen(advance(far), basicPolicy), { type: "nextDeal" });
    const twin2 = probe.hands[0][0];
    const armed = withOver(far, {
      sideDeck: [...econOf(far, 0).sideDeck, C(twin2.s, twin2.r, "wild")],
    });

    const first = playToScreen(advance(armed), basicPolicy);
    expect(first.screen?.kind).toBe("dealend");
    const second = gameReducer(first, { type: "nextDeal" });
    expect(anySwapAvailable(second, 0)).toBe(true);
    expect(econOf(second, 0).swapsLeft).toBe(0);
    expect(second.phase).not.toBe("swap");
    expect(second.hands[0].every((c) => !c.enh)).toBe(true);
  });

  it("pays no interest at the cash-out under Verokarhu", () => {
    const opened = openedUnder("verokarhu", 2);
    /* Enough money that the interest would be the full $5 without the boss:
       a poor purse would score 0 interest either way and prove nothing. */
    const at = withOver(opened, {
      phase: "handend" as const,
      screen: null,
      money: 40,
      blindScore: opened.target,
      handScore: opened.target,
      dealsLeft: 2,
    });

    const taxed = gameReducer(at, { type: "showHandResult" });
    expect(taxed.screen?.kind).toBe("cashout");
    if (taxed.screen?.kind !== "cashout") return;
    expect(taxed.screen.interest).toBe(0);
    expect(econOf(taxed, 0).money).toBe(
      40 + taxed.screen.reward + taxed.screen.bonus + taxed.screen.spare,
    );

    const free = gameReducer({ ...at, boss: null }, { type: "showHandResult" });
    if (free.screen?.kind !== "cashout") throw new Error("no cash-out without the boss");
    expect(free.screen.interest).toBe(5);
    expect(econOf(free, 0).money).toBe(econOf(taxed, 0).money + 5);
  });
});

/* The board is reachable from every screen and from the rail mid-deal, so
   opening and closing it happens far more often than the rules panel ever did.
   The two fields exist so the view underneath survives it. */
describe("a modal the player opens", () => {
  /* A deal-end screen with something already banked into blindScore: a blind
     the bot clears in one deal never shows one, and a wasted deal leaves the
     score at 0, so both are played past. */
  const toDealEnd = (): GameState => {
    /* The seed is one that reaches a scored deal-end inside the guard below, and
       it has to be found again whenever the opponents play differently: the
       last time for 2026-12-29-bots-look-ahead. */
    let g = playBlind(createRun("MODAL4"), basicPolicy);
    for (let guard = 0; guard < 20; guard++) {
      if (g.screen?.kind === "dealend" && g.blindScore > 0) return g;
      if (g.screen?.kind === "dealend") {
        g = playToScreen(advance(gameReducer(g, { type: "nextDeal" })), basicPolicy);
        continue;
      }
      if (g.screen?.kind !== "cashout") break;
      g = advance(gameReducer(g, { type: "toShop" }));
      g = advance(gameReducer(g, { type: "nextBlind" }));
      g = playBlind(g, basicPolicy);
    }
    throw new Error(`no deal-end screen with a score: ${g.screen?.kind}`);
  };

  /* Into the second deal of the blind: the first deal's score is on
     blindScore and a trick has been played, so the named checks below are on
     fields that are not at their defaults. A state fresh from startBlind has
     blindScore 0 and screen null, and a check on a default cannot fail. */
  const midDeal = (): GameState => {
    let g = advance(gameReducer(toDealEnd(), { type: "nextDeal" }));
    for (let guard = 0; guard < 200 && !g.screen && g.trickNo === 0; guard++) {
      if (g.phase === "swap") g = act(g, { type: "finishSwap", p: 0 });
      else if (g.phase === "declare")
        g = act(g, { type: "declare", p: 0, decl: basicPolicy.declare(g, 0) });
      else if (g.phase === "soolioffer") g = act(g, { type: "declineSooli", p: 0 });
      else if (g.phase === "sooligive")
        g = act(g, { type: "sooliGive", p: 0, uid: basicPolicy.sooliGive(g, 0) });
      else if (g.phase === "soolireturn")
        g = act(g, { type: "sooliReturn", p: 0, uid: basicPolicy.sooliReturn(g, 0) });
      else if (g.phase === "sooliready") g = act(g, { type: "startSooliPlay", p: 0 });
      else g = act(g, { type: "playCard", p: 0, uid: basicPolicy.chooseCard(g, 0) });
    }
    return g;
  };

  /* Mid-deal the rail opens it; from a screen the screen's own button does,
     and that is the case where g.screen has something to lose. */
  const cases = (): Array<[string, GameState]> => {
    const mid = midDeal();
    return [
      ["mid-deal", mid],
      ["over the deal-end screen", toDealEnd()],
    ];
  };

  it.each(cases())(
    "leaves the rest of the state alone when the board opens and closes: %s",
    (_label, before) => {
      const opened = gameReducer(before, { type: "openModal", modal: "scores" });
      expect(opened.modal).toBe("scores");
      const closed = gameReducer(opened, { type: "closeModal" });
      expect(closed.modal).toBeNull();
      expect(closed).toEqual(before);
      /* Named as well as deep-equalled: a deep comparison that started
         passing for the wrong reason would not say which field moved. */
      expect(closed.screen).toEqual(before.screen);
      expect(closed.phase).toBe(before.phase);
      expect(closed.blindScore).toBe(before.blindScore);
      expect(closed.rngState).toBe(before.rngState);
      expect(closed.uidSeq).toBe(before.uidSeq);
    },
  );

  /* The guard on the two states above: a field at its default is a check that
     cannot fail, which is how the first version of this test passed while
     asserting null against null and 0 against 0. */
  it("opens and closes over states where those fields carry something", () => {
    const [[, mid], [, onScreen]] = cases();
    expect(mid.screen).toBeNull();
    expect(mid.phase).toBe("play");
    expect(mid.trickNo).toBeGreaterThan(0);
    expect(mid.blindScore).toBeGreaterThan(0);
    expect(onScreen.screen).not.toBeNull();
    expect(onScreen.blindScore).toBeGreaterThan(0);
  });
});

describe("the start menu", () => {
  /* A deal with cards on the table and a trick already under way: a check on
     a field at its default cannot fail. */
  const midTrick = (): GameState => {
    let g = advance(start("MENU"));
    for (let guard = 0; guard < 100; guard++) {
      if (g.screen) break;
      if (g.phase === "play" && g.trick.length > 0) return g;
      if (g.phase === "swap") g = act(g, { type: "finishSwap", p: 0 });
      else if (g.phase === "declare")
        g = act(g, { type: "declare", p: 0, decl: basicPolicy.declare(g, 0) });
      else if (g.phase === "soolioffer") g = act(g, { type: "declineSooli", p: 0 });
      else if (g.phase === "sooligive")
        g = act(g, { type: "sooliGive", p: 0, uid: basicPolicy.sooliGive(g, 0) });
      else if (g.phase === "soolireturn")
        g = act(g, { type: "sooliReturn", p: 0, uid: basicPolicy.sooliReturn(g, 0) });
      else if (g.phase === "sooliready") g = act(g, { type: "startSooliPlay", p: 0 });
      else g = act(g, { type: "playCard", p: 0, uid: basicPolicy.chooseCard(g, 0) });
    }
    throw new Error(`no trick under way: ${g.phase}`);
  };

  it("raises and lowers over a deal without touching it", () => {
    const before = midTrick();
    expect(before.menu).toBeNull();
    const opened = gameReducer(before, { type: "showMenu", view: "start" });
    expect(opened.menu).toBe("start");
    /* Named as well as deep-equalled: a deep comparison that broke would not
       say which field the menu moved. */
    expect(opened.phase).toBe(before.phase);
    expect(opened.hands).toEqual(before.hands);
    expect(opened.trick).toEqual(before.trick);
    expect(opened).toEqual({ ...before, menu: "start" });
    expect(gameReducer(opened, { type: "closeMenu" })).toEqual(before);
  });

  it("carries the single-player view in the same field", () => {
    const g = gameReducer(createRun("MENU"), { type: "showMenu", view: "single" });
    expect(g.menu).toBe("single");
    expect(gameReducer(g, { type: "closeMenu" }).menu).toBeNull();
  });

  /* A run started from the menu leaves it, and is one the menu will offer a
     Continue back to when it is raised again. */
  it("leaves the menu and becomes continuable when a run starts", () => {
    const g = gameReducer({ ...createRun("MENU"), menu: "start" }, { type: "newRun" });
    expect(g.menu).toBeNull();
    expect(g.runStarted).toBe(true);
    expect(createRun("MENU").runStarted).toBe(false);
  });

  /* The rail raises the menu mid-deal, where g.screen is null and every
     automatic step still has a tick to give. The opponents must not play on
     behind it. */
  it("stops the clock while it is up", () => {
    const mid = midTrick();
    /* One card played and deliberately not advanced, so a step is pending:
       the state midTrick returns is one the clock has already settled. */
    const g = gameReducer(mid, { type: "playCard", p: 0, uid: basicPolicy.chooseCard(mid, 0) });
    expect(g.screen).toBeNull();
    expect(nextTick(g)).not.toBeNull();
    expect(nextTick({ ...g, menu: "start" })).toBeNull();
    expect(nextTick({ ...g, menu: "single" })).toBeNull();
    /* The lobby is a third view of the same field, so the blanket guard covers
       it — narrowing that guard to a list of views is what this would catch. */
    expect(nextTick({ ...g, menu: "lobby" })).toBeNull();
  });
});

/* ==================== the seat the run is played from ====================
   The lobby picks it; createRun builds `seats` from it. Nothing else in the
   engine may learn who is looking. */
describe("a run is started at a seat", () => {
  it("keeps createRun's default at seat 0, exactly as it was", () => {
    expect(createRun("X")).toEqual(createRun("X", 0, 0));
    expect(createRun("X").seats).toEqual(["human", "ai", "ai", "ai"]);
  });

  it.each([0, 1, 2, 3] as const)("puts the one human seat at %s", (seat) => {
    const g = createRun("SEATED", 0, seat);
    expect(g.seats.filter((k) => k === "human")).toHaveLength(1);
    expect(g.seats[seat]).toBe("human");
    expect(ownerSeat(g)).toBe(seat);
  });

  it("carries the seat through newRun and leaves the menu", () => {
    const g = gameReducer({ ...createRun("LOBBY"), menu: "lobby" }, { type: "newRun", seat: 2 });
    expect(g.seats).toEqual(["ai", "ai", "human", "ai"]);
    expect(ownerSeat(g)).toBe(2);
    expect(g.runStarted).toBe(true);
    expect(g.menu).toBeNull();
    /* Every wallet starts empty, the owner's included: the seat decides whose
       purse the shell will be, not how much is in it. */
    for (const p of [0, 1, 2, 3] as const) expect(econOf(g, p)).toEqual(newEconomy());
  });

  it("seats the human at 0 when newRun names no seat", () => {
    const g = gameReducer(createRun("LOBBY"), { type: "newRun" });
    expect(g.seats).toEqual(["human", "ai", "ai", "ai"]);
  });

  /* What the lobby's Start sends for the solo roguelike, spelled out: the
     chair table opens on me at my own chair and the game at the other three,
     so the run it begins has to be the run the menu's bare newRun began before
     the lobby stood in front of it. The seed is not compared — neither action
     carries one, and the reducer draws its own. */
  it("builds the same run from the lobby's solo plan as from a bare newRun", () => {
    const base = createRun("LOBBY");
    const bare = gameReducer(base, { type: "newRun" });
    const lobby = gameReducer(base, { type: "newRun", seats: ["human", "ai", "ai", "ai"] });
    expect(lobby.seats).toEqual(bare.seats);
    expect(ownerSeat(lobby)).toBe(ownerSeat(bare));
    expect(lobby.runStarted).toBe(true);
    expect(lobby.menu).toBeNull();
    expect(lobby.screen?.kind).toBe("blindselect");
  });

  /* Entering a challenge from a run seated at 2 must not move the player back
     to seat 0 — the deal would then be played by an AI in their own chair. */
  it("plays a challenge from the seat the parked run was played at", () => {
    const running = { ...createRun("PARKSEAT", 0, 2), runStarted: true };
    const chal = gameReducer(running, { type: "startChallenge", id: "rummikub" });
    expect(chal.seats).toEqual(["ai", "ai", "human", "ai"]);
    expect(ownerSeat(chal)).toBe(2);

    const back = gameReducer(chal, { type: "leaveChallenge" });
    expect(back.challenge).toBeNull();
    expect(back.seed).toBe(running.seed);
    expect(back.seats).toEqual(["ai", "ai", "human", "ai"]);
    expect(ownerSeat(back)).toBe(2);
  });
});

describe("tricks (consumables)", () => {
  it("refuses to fire outside the play phase", () => {
    const g = withOver(createRun("CONS"), {
      consumables: [{ id: "kurkistus", key: "cons.kurkistus", g: "◉", p: 3 }],
    });
    const after = gameReducer(g, { type: "useConsumable", p: 0, index: 0 });
    expect(econOf(after, 0).consumables).toHaveLength(1);
    expect(after.toast?.key).toBe("toast.waitForDeal");
  });

  it("reveals the opponents' hands with Kurkistus", () => {
    const base = start("CONS");
    const g = withOver(base, {
      phase: "play" as const,
      consumables: [{ id: "kurkistus", key: "cons.kurkistus", g: "◉", p: 3 }],
    });
    const after = gameReducer(g, { type: "useConsumable", p: 0, index: 0 });
    expect(after.revealTo).toBe(0);
    expect(econOf(after, 0).consumables).toHaveLength(0);
  });

  it("flips the declaration with Kannanvaihto only before the first trick", () => {
    const base = start("CONS");
    const cons = { id: "kannanvaihto", key: "cons.kannanvaihto", g: "↕", p: 5 };
    const early = gameReducer(
      withOver(base, { phase: "play", mode: "rami" as Mode, trickNo: 0, consumables: [cons] }),
      { type: "useConsumable", p: 0, index: 0 },
    );
    expect(early.mode).toBe("nolo");

    const late = gameReducer(
      withOver(base, { phase: "play", mode: "rami" as Mode, trickNo: 3, consumables: [cons] }),
      { type: "useConsumable", p: 0, index: 0 },
    );
    expect(late.mode).toBe("rami");
    expect(econOf(late, 0).consumables).toHaveLength(1);
  });
});

/* Temppukielto shuts the tricks for its whole blind. The reducer is the
   authority: the buttons are disabled too, but the guard is what the rule
   lives in, exactly as with toast.swapNoMatch. */
describe("the trick ban (temppukielto)", () => {
  const BAN = BIG_BOSSES[BIG_BOSSES.length - 1];
  const banned = (over: StateOver = {}): GameState =>
    withOver(start("BAN"), {
      phase: "play",
      boss: BAN,
      consumables: [CONSUMABLES[1], CONSUMABLES[0]],
      ...over,
    });

  it("names temppukielto as the last big boss", () => {
    expect(BAN.id).toBe("temppukielto");
  });

  it("refuses a trick in the play phase and keeps it", () => {
    const g = banned();
    const after = gameReducer(g, { type: "useConsumable", p: 0, index: 0 });
    expect(econOf(after, 0).consumables.map((c) => c.id)).toEqual(
      econOf(g, 0).consumables.map((c) => c.id),
    );
    expect(after.toast?.key).toBe("toast.tricksBanned");
  });

  /* The boss guard sits ahead of the phase guard, so the player hears about the
     boss rather than about the phase — the phase will pass, the boss will not. */
  it("blames the boss and not the phase outside the play phase", () => {
    const after = gameReducer(banned({ phase: "trickend" }), {
      type: "useConsumable",
      p: 0,
      index: 0,
    });
    expect(after.toast?.key).toBe("toast.tricksBanned");
    expect(after.toast?.key).not.toBe("toast.waitForDeal");
  });

  /* Every trick, not only the two that already carry guards of their own: a
     guard scoped to uusijako and kannanvaihto would let the other three fire. */
  it.each(CONSUMABLES.map((c) => [c.id, c] as const))("refuses %s", (_id, cons) => {
    const g = banned({ consumables: [cons], mode: "rami", trickNo: 0 });
    const after = gameReducer(g, { type: "useConsumable", p: 0, index: 0 });
    expect(econOf(after, 0).consumables.map((c) => c.id)).toEqual([cons.id]);
    expect(after.revealTo).toBe(g.revealTo);
    expect(after.stealFor).toBe(g.stealFor);
    expect(after.mode).toBe(g.mode);
    expect(after.hands[0].map((c) => c.uid)).toEqual(g.hands[0].map((c) => c.uid));
  });

  /* The boss binds the deals, not the shop, and d.boss is still set while the
     shop after the big boss blind is open. */
  it("still sells a trick in the shop", () => {
    const g = withOver(createRun("BANSHOP"), {
      money: 50,
      phase: "shop",
      screen: { kind: "shop" },
      boss: BAN,
      consumables: [],
      shop: [{ kind: "consumable", data: CONSUMABLES[0], price: 4, sold: false }],
    });
    const after = gameReducer(g, { type: "buy", p: 0, index: 0 });
    expect(econOf(after, 0).consumables.map((c) => c.id)).toEqual([CONSUMABLES[0].id]);
    expect(econOf(after, 0).consSlots).toBe(econOf(g, 0).consSlots);
    expect(econOf(after, 0).money).toBe(econOf(g, 0).money - 4);
    expect(after.toast).toBeNull();
  });

  /* Nothing armed before the boss blind leaks into it. startDeal already does
     the reset; this pins it so a refactor cannot open a back door. BAN1 is a
     seed whose big boss blind draws temppukielto, and the assertion on the id
     keeps the test from passing vacuously if the pool ever changes. */
  it("arrives with kurkistus and tikkivarkaus disarmed", () => {
    const g = gameReducer(
      { ...createRun("BAN1"), blindIdx: 3, revealTo: 0, stealFor: 0 },
      { type: "startBlind" },
    );
    expect(g.boss?.id).toBe("temppukielto");
    expect(g.revealTo).toBeNull();
    expect(g.stealFor).toBeNull();
  });
});

/* Support: a counter over the tricks the player's pair collects. "Collected"
   means won, not scored — those differ in nolo and sooli, so both directions
   are asserted here, and together they pin the hook to the winner rather than
   to the scoring branch. */
describe("party support", () => {
  const g0 = createRun("PARTY");
  const total = (s: Record<string, number>) => Object.values(s).reduce((a, b) => a + b, 0);
  const cardOf = (id: string) => C(id[0] as Suit, Number(id.slice(1)));
  const idsIn = (suit: string) => Object.keys(g0.partyMap).filter((id) => id[0] === suit);
  const partyIn = (suit: string, not: string[]) => {
    const id = idsIn(suit).find((x) => !not.includes(g0.partyMap[x]));
    if (!id) throw new Error("no spare party in " + suit);
    return id;
  };

  /* Seat 0 leads the only card of the led suit, so it takes the trick
     whatever the other three play. */
  const resolving = (over: Partial<GameState>) =>
    gameReducer({ ...g0, phase: "resolve", leader: 0, turn: 0, ...over } as GameState, {
      type: "resolveTrick",
    });

  it("gives one support per card of a trick our side wins", () => {
    /* One party twice, so a per-distinct-party tally would come to three, and
       a winner-only tally to one. */
    const P = g0.partyMap["S14"];
    const twin = idsIn("H").find((id) => g0.partyMap[id] === P);
    const dId = partyIn("D", [P]);
    const cId = partyIn("C", [P, g0.partyMap[dId]]);
    expect(twin).toBeDefined();

    const after = resolving({
      mode: "rami",
      ramTeam: 0,
      /* Non-zero to start with, so writing 1 instead of adding 1 fails. */
      support: { ...g0.support, [P]: 5 },
      trick: [
        { p: 0, card: cardOf("S14") },
        { p: 1, card: cardOf(twin as string) },
        { p: 2, card: cardOf(dId) },
        { p: 3, card: cardOf(cId) },
      ],
    });

    expect(after.winSeat).toBe(0);
    expect(total(after.support) - 5).toBe(4);
    expect(after.support[P]).toBe(7);
    expect(after.support[g0.partyMap[dId]]).toBe(1);
    expect(after.support[g0.partyMap[cId]]).toBe(1);
  });

  /* In nolo the opponents' trick is the one that scores, so this is where a
     hook hung off the scoring branch instead of the winner shows up. */
  it("gives nothing for a trick the opponents win, even when it scores", () => {
    const seeded = Object.fromEntries(PARTY_IDS.map((p, i) => [p, i + 1]));
    const after = resolving({
      mode: "nolo",
      support: seeded,
      leader: 1,
      trick: [
        { p: 1, card: cardOf("S14") },
        { p: 2, card: cardOf("H5") },
        { p: 0, card: cardOf("D7") },
        { p: 3, card: cardOf("C9") },
      ],
    });

    expect(after.winSeat).toBe(1);
    expect(after.support).toEqual(seeded);
    expect(after.base).toBeGreaterThan(0);
  });

  it("gives support for a trick we win in nolo, which scores nothing", () => {
    const after = resolving({
      mode: "nolo",
      trick: [
        { p: 0, card: cardOf("S14") },
        { p: 1, card: cardOf("H5") },
        { p: 2, card: cardOf("D7") },
        { p: 3, card: cardOf("C9") },
      ],
    });

    expect(after.winSeat).toBe(0);
    expect(total(after.support)).toBe(4);
    expect(after.base).toBe(0);
    expect(after.pop).toBeNull();
  });

  it("follows the winner the theft consumable installs", () => {
    const after = resolving({
      mode: "rami",
      ramTeam: 0,
      stealFor: 0,
      leader: 1,
      trick: [
        { p: 1, card: cardOf("S14") },
        { p: 0, card: cardOf("S3") },
        { p: 2, card: cardOf("H5") },
        { p: 3, card: cardOf("D7") },
      ],
    });

    expect(after.winSeat).toBe(0);
    expect(total(after.support)).toBe(4);
  });

  it("accumulates across deals and starts over only on a new run", () => {
    const P = g0.partyMap["S14"];
    const carried = gameReducer(
      { ...g0, support: { ...g0.support, [P]: 7 } },
      { type: "nextDeal" },
    );
    expect(carried.support[P]).toBe(7);

    const more = resolving({
      mode: "rami",
      ramTeam: 0,
      support: carried.support,
      trick: [
        { p: 0, card: cardOf("S14") },
        { p: 1, card: cardOf("H5") },
        { p: 2, card: cardOf("D7") },
        { p: 3, card: cardOf("C9") },
      ],
    });
    expect(more.support[P]).toBeGreaterThan(7);
    expect(total(more.support)).toBe(11);

    const fresh = gameReducer(more, { type: "newRun", seed: "PARTY2" });
    expect(Object.keys(fresh.support).sort()).toEqual(PARTY_IDS.slice().sort());
    expect(Object.values(fresh.support).every((n) => n === 0)).toBe(true);
  });

  /* startBlind zeroes blindScore and refills dealsLeft, so it is the natural
     place for a reset of support to be added by mistake — and nextDeal alone
     would not catch it. Both boundaries are crossed here: blind to blind, and
     the last blind of the ante to the next ante. */
  it("survives a blind boundary and an ante boundary", () => {
    const P = g0.partyMap["S14"];
    const seeded = { ...g0.support, [P]: 9 };

    const nextB = gameReducer({ ...g0, support: seeded }, { type: "nextBlind" });
    expect(nextB.blindIdx).toBe(1);
    const opened = gameReducer(nextB, { type: "startBlind" });
    expect(opened.blindScore).toBe(0);
    expect(opened.support[P]).toBe(9);
    expect(total(opened.support)).toBe(9);

    const nextA = gameReducer({ ...g0, support: seeded, blindIdx: 3 }, { type: "nextBlind" });
    expect(nextA.ante).toBe(2);
    expect(nextA.blindIdx).toBe(0);
    expect(gameReducer(nextA, { type: "startBlind" }).support[P]).toBe(9);

    /* Skipping a blind crosses the same boundary without a screen. */
    const skipped = gameReducer({ ...g0, support: seeded }, { type: "skipBlind" });
    expect(skipped.blindIdx).toBe(1);
    expect(gameReducer(skipped, { type: "startBlind" }).support[P]).toBe(9);
  });

  /* The aggregate that catches every miscount at once. Pinned to a non-sooli
     deal on purpose: a sooli trick holds three cards and the partner sits out,
     so the four-per-trick identity below is false there and would fail
     confusingly the first time this seed dealt one. */
  it("collects one per card of every collected trick over a whole deal", () => {
    const g = playBlind(createRun("PARTYSUM"));
    expect(g.sooli).toBe(false);
    const n = trickSize(g);
    expect(n).toBe(4);
    expect(g.tricks[0] + g.tricks[1]).toBe(13);
    expect(total(g.support)).toBe(n * g.tricks[0]);
    expect(total(g.support) + n * g.tricks[1]).toBe(13 * n);
  });

  /* The sooli case the identity above cannot cover: three cards to a trick,
     and our side's only collected trick is the one that breaks the sooli. */
  it("collects three from a sooli trick, not four", () => {
    const after = resolving({
      mode: "rami",
      ramTeam: 0,
      sooli: true,
      sooliSeat: 0,
      sooliOrder: [1, 3, 0],
      trick: [
        { p: 0, card: cardOf("S14") },
        { p: 1, card: cardOf("H5") },
        { p: 3, card: cardOf("D7") },
      ],
    });

    expect(after.winSeat).toBe(0);
    expect(after.sooliBust).toBe(true);
    expect(total(after.support)).toBe(3);
  });

  /* The bust reads sooliSeat, not seat 0. Every other sooli fixture seats the
     soloist at 0, where `w.p === d.sooliSeat` and `w.p === 0` cannot be told
     apart — a mutation check found the pair indistinguishable and this is what
     separates them. Seat 1 is the soloist here, and the seat that must not
     bust is 0: the old code busted on exactly that trick. */
  it("busts the sooli seated somewhere other than seat 0", () => {
    const soloWins = resolving({
      mode: "rami",
      ramTeam: 1,
      sooli: true,
      sooliSeat: 1,
      sooliOrder: [0, 2, 1],
      leader: 1,
      turn: 1,
      trick: [
        { p: 1, card: cardOf("S14") },
        { p: 2, card: cardOf("H5") },
        { p: 0, card: cardOf("D7") },
      ],
    });
    expect(soloWins.winSeat).toBe(1);
    expect(soloWins.sooliBust).toBe(true);

    const soloDodges = resolving({
      mode: "rami",
      ramTeam: 1,
      sooli: true,
      sooliSeat: 1,
      sooliOrder: [0, 2, 1],
      trick: [
        { p: 0, card: cardOf("S14") },
        { p: 2, card: cardOf("H5") },
        { p: 1, card: cardOf("D7") },
      ],
    });
    expect(soloDodges.winSeat).toBe(0);
    expect(soloDodges.sooliBust).toBe(false);
  });
});

/* ============================ the challenge ============================ */

/* A state parked in the laydown, so the turn cycle can be driven by hand
   without playing thirteen tricks first. */
const layingDown = (over: Partial<GameState> = {}): GameState => ({
  ...createRun("LAYTEST"),
  challenge: "rummikub",
  mode: "rami",
  phase: "laydown",
  screen: null,
  tricks: [7, 6],
  layHands: [[], []],
  ...over,
});

/* The thirteenth trick of a challenge deal, so startLaydown decides layTurn
   from the split rather than a test writing it. */
const laydownFrom = (us: number, them: number): GameState =>
  gameReducer(
    {
      ...createRun("LAYTURN"),
      challenge: "rummikub",
      mode: "rami",
      phase: "trickend",
      screen: null,
      trickNo: 12,
      tricks: [us, them],
      layHands: [[C("S", 9)], [C("H", 3)]],
      winSeat: 0,
    },
    { type: "endTrick" },
  );

/* A real challenge deal played to the moment the laydown opens, and no
   further: `advance` would run the opponents' turns too. */
function toLaydown(seed: string): GameState {
  let s = gameReducer(createRun(seed), { type: "startChallenge", id: "rummikub" });
  for (let guard = 0; guard < 3000; guard++) {
    if (s.phase === "laydown") return s;
    if (s.phase === "play" && s.turn === 0) {
      s = gameReducer(s, { type: "playCard", p: 0, uid: basicPolicy.chooseCard(s, 0) });
      continue;
    }
    const tick = nextTick(s);
    if (!tick) throw new Error(`stuck in ${s.phase}`);
    s = gameReducer(s, tick.action);
  }
  throw new Error("did not reach the laydown");
}

describe("a challenge run", () => {
  const start = (seed = "CHAL1", over: StateOver = {}) =>
    advance(
      gameReducer(withOver(createRun(seed), over), { type: "startChallenge", id: "rummikub" }),
    );

  it("drops the whole roguelike shell", () => {
    const loaded: StateOver = {
      money: 42,
      jokers: [JOKERS[0], JOKERS[1]],
      consumables: [CONSUMABLES[0]],
      vouchers: [VOUCHERS[0].id],
      sideDeck: [C("S", 14, "wild")],
      boss: SMALL_BOSSES[0],
      target: 5000,
      runStarted: true,
    };
    const g = start("CHAL1", loaded);

    expect(g.challenge).toBe("rummikub");
    expect(g.runStarted).toBe(true);
    expect(g.menu).toBeNull();
    expect(econOf(g, 0).money).toBe(0);
    expect(g.target).toBe(0);
    expect(econOf(g, 0).jokers).toEqual([]);
    expect(econOf(g, 0).consumables).toEqual([]);
    expect(econOf(g, 0).vouchers).toEqual([]);
    expect(econOf(g, 0).sideDeck).toEqual([]);
    expect(g.boss).toBeNull();
    expect(g.deals).toBe(4);
    expect(g.blindDeals).toBe(4);
    expect(g.dealsLeft).toBe(4);
    /* Dealt already: no blind select to click through. */
    expect(g.screen).toBeNull();
    expect(g.hands[0]).toHaveLength(13);
  });

  it("forces rami and leads with the elder hand", () => {
    const g = start();
    expect(g.mode).toBe("rami");
    expect(g.ramSeat).toBeNull();
    expect(g.ramTeam).toBeNull();
    expect(g.phase).toBe("play");
    /* createRun's dealer is 3, so the elder hand is seat 0. */
    expect(g.leader).toBe(0);
    expect(g.turn).toBe(0);
  });

  it("visits exactly play, resolve, trickend, laydown and handend", () => {
    const seen = new Set<string>();
    let s = start("CHALPHASE");
    for (let guard = 0; guard < 3000 && !s.screen; guard++) {
      seen.add(s.phase);
      if (s.phase === "play" && s.turn === 0) {
        s = gameReducer(s, { type: "playCard", p: 0, uid: basicPolicy.chooseCard(s, 0) });
      } else if (s.phase === "laydown" && s.layTurn === 0) {
        const combos = basicPolicy.laydown(s, 0);
        s = gameReducer(
          s,
          combos ? { type: "layCards", p: 0, combos } : { type: "passLaydown", p: 0 },
        );
      } else {
        const tick = nextTick(s);
        if (!tick) throw new Error(`nothing to do in ${s.phase}`);
        s = gameReducer(s, tick.action);
      }
      seen.add(s.phase);
    }
    expect([...seen].sort()).toEqual(["handend", "laydown", "play", "resolve", "trickend"]);
  });

  it("never turns on a sooli, a shop or a blind", () => {
    const r = playChallenge("CHALFLOW");
    expect(r.state.sooli).toBe(false);
    expect(econOf(r.state, 0).shop).toBeNull();
    expect(r.state.blindIdx).toBe(0);
    expect(r.state.ante).toBe(1);
    expect(r.state.screen?.kind).toBe("challengeover");
  });

  it("scores nothing in the tricks and never touches the money", () => {
    let s = start("CHALSCORE");
    for (let guard = 0; guard < 3000 && s.phase !== "laydown"; guard++) {
      if (s.phase === "play" && s.turn === 0) {
        s = gameReducer(s, { type: "playCard", p: 0, uid: basicPolicy.chooseCard(s, 0) });
      } else {
        const tick = nextTick(s);
        if (!tick) throw new Error(`nothing to do in ${s.phase}`);
        s = gameReducer(s, tick.action);
      }
      expect(s.base).toBe(0);
      expect(s.scored).toBe(0);
      expect(s.pop).toBeNull();
      expect(econOf(s, 0).money).toBe(0);
    }
    expect(s.phase).toBe("laydown");
  });

  it("hands every card of the deal to the side that won it", () => {
    const s = toLaydown("CHALHANDS");
    const all = [...s.layHands[0], ...s.layHands[1]];
    expect(all).toHaveLength(52);
    expect(new Set(all.map((c) => c.uid)).size).toBe(52);
    expect(s.layHands[0]).toHaveLength(s.tricks[0] * 4);
    expect(s.layHands[1]).toHaveLength(s.tricks[1] * 4);
    expect(s.tricks[0] + s.tricks[1]).toBe(13);
    expect(s.table).toEqual([]);
    expect(s.layNo).toBe(0);
    expect(s.layPassed).toBe(0);
    expect(s.layScores).toEqual([0, 0]);
  });

  it("sorts both laydown hands by suit then rank", () => {
    const s = toLaydown("CHALSORT");
    for (const hand of s.layHands) {
      const order = hand.map((c) => [HAND_SUITS.indexOf(c.s), -c.r]);
      const sorted = order.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      expect(order).toEqual(sorted);
    }
  });

  /* The 6-7 case is the one an inverted boundary gets wrong: 7-6 leads with
     side 0 under both `>= 7` and `> 7`. */
  it.each([
    [7, 6, 0],
    [6, 7, 1],
  ])("gives the laydown to the side with %i tricks against %i", (us, them, turn) => {
    expect(laydownFrom(us, them).layTurn).toBe(turn);
  });
});

describe("the laydown's turn cycle", () => {
  /* A table nobody can extend and a hand that can lay one set, so the turn
     cycle can be driven by hand. */
  const setup = () => {
    const mine = [C("S", 9), C("H", 9), C("C", 9), C("D", 4)];
    const theirs = [C("S", 5), C("H", 5), C("C", 5), C("D", 2)];
    return layingDown({ layHands: [mine, theirs], layTurn: 0 });
  };

  /* The same, with opponents who cannot move: their turn is an aiLaydown that
     passes, which is the only way their turn is ever spent. layCards and
     passLaydown are the player's own dispatches and the reducer refuses them
     on the opponents' turn. */
  const stuck = () =>
    layingDown({
      layHands: [
        [C("S", 9), C("H", 9), C("C", 9), C("D", 4)],
        [C("D", 2), C("S", 7)],
      ],
      layTurn: 0,
    });

  it("flips the turn and clears the pass count after a lay", () => {
    const g = setup();
    const set = g.layHands[0].slice(0, 3).map((c) => c.uid);
    const after = gameReducer(g, { type: "layCards", p: 0, combos: [set] });

    expect(after.layTurn).toBe(1);
    expect(after.layNo).toBe(1);
    expect(after.layPassed).toBe(0);
    expect(after.layScores).toEqual([27, 0]);
    expect(after.layHands[0]).toHaveLength(1);
    expect(after.table.map((r) => r.map((c) => c.uid))).toEqual([set]);
    expect(after.phase).toBe("laydown");
  });

  it("counts a pass and keeps the laydown open", () => {
    const after = gameReducer(setup(), { type: "passLaydown", p: 0 });
    expect(after.layPassed).toBe(1);
    expect(after.layTurn).toBe(1);
    expect(after.phase).toBe("laydown");
  });

  it("ends the laydown on two passes in a row", () => {
    const g = gameReducer(stuck(), { type: "passLaydown", p: 0 });
    const after = gameReducer(g, { type: "aiLaydown" });
    expect(after.phase).toBe("handend");
    /* Nothing laid, four cards left: the score is allowed below zero. */
    expect(after.handScore).toBe(-4);
    expect(after.blindScore).toBe(-4);
    expect(after.dealsLeft).toBe(3);
  });

  /* The mutation this guards: leaving layPassed alone after a lay. Two lays
     in a row would then end the laydown. */
  it("does not end the laydown on a lay after a pass", () => {
    const g = gameReducer(setup(), { type: "passLaydown", p: 0 });
    expect(g.layTurn).toBe(1);
    /* The opponents hold three fives and lay them. */
    const after = gameReducer(g, { type: "aiLaydown" });
    expect(after.layScores[1]).toBe(15);
    expect(after.layPassed).toBe(0);
    expect(after.phase).toBe("laydown");
    const passed = gameReducer(after, { type: "passLaydown", p: 0 });
    expect(passed.phase).toBe("laydown");
    expect(passed.layPassed).toBe(1);
  });

  it("scores pips laid minus cards left, and does not clamp it", () => {
    const g = stuck();
    const set = g.layHands[0].slice(0, 3).map((c) => c.uid);
    let s = gameReducer(g, { type: "layCards", p: 0, combos: [set] });
    s = gameReducer(s, { type: "aiLaydown" });
    s = gameReducer(s, { type: "passLaydown", p: 0 });
    expect(s.phase).toBe("handend");
    /* 27 pips laid, one card left in hand. */
    expect(s.handScore).toBe(26);
  });

  /* The reducer re-runs validateLay rather than trusting the panel, so every
     refusal is reachable from a dispatch. */
  it("reaches every one of validateLay's six refusals through the reducer", () => {
    const g = setup();
    const mine = g.layHands[0];
    const run = [C("H", 3), C("H", 4), C("H", 5)];
    const rowUids = run.map((c) => c.uid);
    const six = C("H", 6);
    const seven = C("H", 7);
    const withTable = layingDown({ table: [run], layHands: [mine, []] });
    const extendable = layingDown({ table: [run], layHands: [[six, seven], []] });

    const refuse = (state: GameState, combos: string[][]) =>
      gameReducer(state, { type: "layCards", p: 0, combos }).toast?.key;

    expect(refuse(g, [["nosuchuid"]])).toBe("toast.layUnknownCard");
    expect(refuse(g, [[mine[0].uid, mine[1].uid, mine[2].uid, mine[0].uid]])).toBe(
      "toast.layDuplicate",
    );
    expect(refuse(withTable, [[mine[0].uid, mine[1].uid, mine[2].uid]])).toBe(
      "toast.layTableCardMissing",
    );
    expect(refuse(g, [[mine[0].uid, mine[1].uid, mine[3].uid]])).toBe("toast.layIllegalCombo");
    expect(refuse(extendable, [[...rowUids, six.uid, seven.uid]])).toBe("toast.layOneCard");
    expect(refuse(withTable, [rowUids])).toBe("toast.layNothing");
  });

  it("leaves the state alone when it refuses", () => {
    const g = setup();
    const after = gameReducer(g, { type: "layCards", p: 0, combos: [["nosuchuid"]] });
    expect(after.layNo).toBe(g.layNo);
    expect(after.layTurn).toBe(g.layTurn);
    expect(after.layHands[0]).toHaveLength(4);
    expect(after.table).toEqual([]);
  });

  it("passes for the opponents rather than throwing on a hand that cannot move", () => {
    const stuck = layingDown({
      layHands: [
        [C("S", 9), C("H", 9), C("C", 9)],
        [C("D", 2), C("S", 7)],
      ],
      layTurn: 1,
    });
    expect(chooseLaydown(stuck, 1)).toBeNull();
    const after = gameReducer(stuck, { type: "aiLaydown" });
    expect(after.layPassed).toBe(1);
    expect(after.layTurn).toBe(0);
  });

  /* An empty hand is not the same path as a hand that cannot move: the
     search runs out of pool rather than out of combinations, and on the
     player's side validateLay refuses for having laid nothing. */
  it("passes for a side whose hand is empty", () => {
    const theirs = layingDown({
      table: [[C("H", 3), C("H", 4), C("H", 5)]],
      layHands: [[C("S", 9)], []],
      layTurn: 1,
    });
    expect(chooseLaydown(theirs, 1)).toBeNull();
    const afterThem = gameReducer(theirs, { type: "aiLaydown" });
    expect(afterThem.layPassed).toBe(1);
    expect(afterThem.layTurn).toBe(0);
    expect(afterThem.phase).toBe("laydown");

    const table = [C("H", 3), C("H", 4), C("H", 5)];
    const mine = layingDown({ table: [table], layHands: [[], [C("S", 9)]], layTurn: 0 });
    expect(
      gameReducer(mine, { type: "layCards", p: 0, combos: [table.map((c) => c.uid)] }).toast?.key,
    ).toBe("toast.layNothing");
    const afterMe = gameReducer(mine, { type: "passLaydown", p: 0 });
    expect(afterMe.layPassed).toBe(1);
    expect(afterMe.layTurn).toBe(1);
  });

  /* The panel disables its footer on the opponents' turn, but the rule is
     the reducer's: a stray dispatch must not spend their turn or lay their
     cards. */
  it("ignores layCards and passLaydown on the opponents' turn", () => {
    const g = layingDown({
      layHands: [
        [C("S", 9), C("H", 9), C("C", 9)],
        [C("S", 5), C("H", 5), C("C", 5)],
      ],
      layTurn: 1,
    });
    const theirSet = g.layHands[1].map((c) => c.uid);

    const laid = gameReducer(g, { type: "layCards", p: 0, combos: [theirSet] });
    expect(laid.table).toEqual([]);
    expect(laid.layScores).toEqual([0, 0]);
    expect(laid.layHands[1]).toHaveLength(3);
    expect(laid.layNo).toBe(0);
    expect(laid.layTurn).toBe(1);

    const passed = gameReducer(g, { type: "passLaydown", p: 0 });
    expect(passed.layPassed).toBe(0);
    expect(passed.layNo).toBe(0);
    expect(passed.layTurn).toBe(1);
  });
});

describe("the opponents' laydown search", () => {
  it("extends a run on the table with a card it holds", () => {
    const run = [C("H", 3), C("H", 4), C("H", 5)];
    const g = layingDown({
      table: [run],
      layHands: [[], [C("H", 6), C("D", 2)]],
      layTurn: 1,
    });
    const after = gameReducer(g, { type: "aiLaydown" });
    expect(after.table[0].map((c) => c.uid).sort()).toEqual(
      [...run, g.layHands[1][0]].map((c) => c.uid).sort(),
    );
    expect(after.layScores[1]).toBe(6);
  });

  it("lays a fresh set", () => {
    const g = layingDown({
      table: [],
      layHands: [[], [C("S", 12), C("H", 12), C("C", 12), C("D", 2)]],
      layTurn: 1,
    });
    const after = gameReducer(g, { type: "aiLaydown" });
    expect(after.layScores[1]).toBe(36);
    expect(after.table).toHaveLength(1);
    expect(after.layHands[1]).toHaveLength(1);
  });

  it("only ever proposes legal combinations, over twenty seeded runs", () => {
    for (let i = 0; i < 20; i++) {
      const r = playChallenge(`CHALAI${i}`);
      for (const row of r.state.table) expect(comboOk(row)).toBe(true);
    }
  }, 60_000);
});

describe("a whole challenge run", () => {
  it("settles over twenty seeded runs and totals its four deals", () => {
    for (let i = 0; i < 20; i++) {
      const r = playChallenge(`CHALRUN${i}`);
      expect(r.deals).toHaveLength(4);
      expect(r.state.screen).toEqual({ kind: "challengeover", score: r.score });
      expect(r.state.runScore).toBe(r.score);
      expect(r.deals.reduce((a, b) => a + b, 0)).toBe(r.score);
      expect(econOf(r.state, 0).money).toBe(0);
      expect(r.state.base).toBe(0);
      expect(r.state.pop).toBeNull();
    }
  }, 60_000);

  it("opens a deal-end screen while deals remain and challengeover at the last", () => {
    const r = playChallenge("CHALEND");
    expect(r.state.dealsLeft).toBe(0);
    expect(r.state.blindScore).toBe(r.score);
  });
});

describe("leaving a challenge", () => {
  it("gives the parked run back exactly", () => {
    const mid = playToScreen(advance(gameReducer(createRun("PARKED"), { type: "startBlind" })));
    const running = { ...mid, runStarted: true };
    const chal = advance(gameReducer(running, { type: "startChallenge", id: "rummikub" }));
    const played = playChallenge("PARKED2").state;
    /* Finish a challenge from the parked state, then leave it. */
    const finished = { ...played, parked: chal.parked };
    const back = gameReducer(finished, { type: "leaveChallenge" });

    expect(back.challenge).toBeNull();
    expect(back.menu).toBe("start");
    expect(back.seed).toBe(running.seed);
    expect(econOf(back, 0).jokers).toEqual(econOf(running, 0).jokers);
    expect(econOf(back, 0).consumables).toEqual(econOf(running, 0).consumables);
    expect(back.boss).toBe(running.boss);
    expect(econOf(back, 0).shop).toEqual(econOf(running, 0).shop);
    expect(back.hands).toEqual(running.hands);
    expect(back.rngState).toBe(running.rngState);
    expect(back.blindScore).toBe(running.blindScore);
  });

  it("falls back to a fresh unstarted run when there is nothing parked", () => {
    const chal = advance(
      gameReducer(createRun("NOPARK"), { type: "startChallenge", id: "rummikub" }),
    );
    const back = gameReducer({ ...chal, parked: null }, { type: "leaveChallenge" });
    expect(back.challenge).toBeNull();
    expect(back.menu).toBe("start");
    expect(back.runStarted).toBe(false);
    expect(back.screen).toEqual({ kind: "blindselect" });
  });

  it("carries the parked run across a Play again rather than losing it", () => {
    const running = { ...createRun("MAINRUN"), runStarted: true };
    const first = advance(gameReducer(running, { type: "startChallenge", id: "rummikub" }));
    const again = gameReducer(first, { type: "startChallenge", id: "rummikub" });
    expect(again.parked?.seed).toBe("MAINRUN");
    expect(gameReducer(again, { type: "leaveChallenge" }).seed).toBe("MAINRUN");
  });
});

/* resumeGame is the reducer's own authority over a saved slot: the screen
   that dispatches it already ran the payload through resumable, but the
   reducer rehydrates again rather than trusting the caller. */
describe("resumeGame", () => {
  it("leaves the state alone, silently, when the payload does not rehydrate", () => {
    const prev = { ...createRun("RESUME1"), runStarted: true, menu: "single" as const };
    const result = gameReducer(prev, { type: "resumeGame", saved: { v: 999 } });
    expect(result).toEqual(prev);
  });

  it("lowers the menu on a save that does rehydrate", () => {
    const other = createRun("RESUME2");
    const prev = { ...createRun("RESUME3"), menu: "single" as const };
    const result = gameReducer(prev, { type: "resumeGame", saved: dehydrate(other) });
    expect(result.menu).toBeNull();
    expect(result.seed).toBe("RESUME2");
  });

  /* The park is taken from the live argument the reducer was actually
     called with, not re-read from disk — there is no disk read in
     resumeGame at all, so a stale snapshot cannot leak in here. Mid-deal
     (the declaration phase, not blindselect) is what makes "live" provable:
     a disk copy taken at the last screen boundary would never carry it. */
  it("parks the live state, mid-deal, when the resumed game is a challenge", () => {
    const live = advance(gameReducer(createRun("RESUME4"), { type: "startBlind" }));
    expect(live.phase).toBe("declare");
    const liveMidDeal = { ...live, menu: "single" as const };
    const rummikub = gameReducer(createRun("STASH"), { type: "startChallenge", id: "rummikub" });

    const result = gameReducer(liveMidDeal, { type: "resumeGame", saved: dehydrate(rummikub) });
    expect(result.challenge).toBe("rummikub");
    expect(result.parked).toEqual(dehydrate(liveMidDeal));
  });

  it("sets parked to null when the resumed game is the roguelike", () => {
    const chal = gameReducer(createRun("RESUME5"), { type: "startChallenge", id: "race" });
    const chalWithParked = {
      ...chal,
      parked: dehydrate(createRun("OLDPARK")),
      menu: "single" as const,
    };
    const roguelike = createRun("RESUME6");

    const result = gameReducer(chalWithParked, { type: "resumeGame", saved: dehydrate(roguelike) });
    expect(result.challenge).toBeNull();
    expect(result.parked).toBeNull();
  });

  it("carries the park across rather than nesting it when resuming a second challenge", () => {
    const firstChallenge = gameReducer(createRun("RESUME7"), {
      type: "startChallenge",
      id: "rummikub",
    });
    const originalPark = firstChallenge.parked;
    expect(originalPark).not.toBeNull();
    const secondSaved = gameReducer(createRun("STASH2"), { type: "startChallenge", id: "race" });

    const result = gameReducer(
      { ...firstChallenge, menu: "single" as const },
      { type: "resumeGame", saved: dehydrate(secondSaved) },
    );
    expect(result.challenge).toBe("race");
    expect(result.parked).toEqual(originalPark);
  });
});

describe("the laydown on the clock", () => {
  it("ticks for the opponents and waits for the player", () => {
    const mine = layingDown({ layTurn: 0 });
    expect(nextTick(mine)).toBeNull();
    const theirs = layingDown({ layTurn: 1, layNo: 3 });
    expect(nextTick(theirs)).toEqual({
      key: "lay:3",
      action: { type: "aiLaydown" },
      delay: 900,
    });
  });
});

/* ==================== the race ====================
   A second alternate rule set, and the first one that seats more than one
   human. What is asserted here is the flow: what startChallenge builds, that a
   race deal is ordinary tuppi, that the tricks score for both pairs and pay
   nobody, and that endHand banks a match rather than a blind. */
describe("starting a race", () => {
  const startRace = (seed = "RACE1", over: StateOver = {}, seats?: GameState["seats"]) =>
    advance(
      gameReducer(withOver(createRun(seed), over), {
        type: "startChallenge",
        id: "race",
        ...(seats === undefined ? {} : { seats }),
      }),
    );

  it("drops the whole roguelike shell and keeps the match target", () => {
    const g = startRace("RACE1", {
      money: 42,
      jokers: [JOKERS[0], JOKERS[1]],
      consumables: [CONSUMABLES[0]],
      vouchers: [VOUCHERS[0].id],
      sideDeck: [C("S", 14, "wild")],
      boss: SMALL_BOSSES[0],
      target: 5000,
      runStarted: true,
    });

    expect(g.challenge).toBe("race");
    expect(g.runStarted).toBe(true);
    expect(g.menu).toBeNull();
    expect(g.screen).toBeNull();
    expect(g.boss).toBeNull();
    expect(g.target).toBe(RACE_TARGET);
    expect(g.raceDeal).toBe(1);
    expect(g.raceScores).toEqual([0, 0]);
    expect(g.deals).toBe(0);
    expect(g.blindDeals).toBe(0);
    expect(g.dealsLeft).toBe(0);
    for (const p of [0, 1, 2, 3] as Seat[]) {
      const e = econOf(g, p);
      expect(e.money).toBe(0);
      expect(e.jokers).toEqual([]);
      expect(e.consumables).toEqual([]);
      expect(e.vouchers).toEqual([]);
      expect(e.sideDeck).toEqual([]);
    }
    /* Dealt already, and into an ordinary declaration rather than a swap or a
       forced rami. */
    expect(g.phase).toBe("declare");
    expect(g.mode).toBeNull();
    expect(g.hands[0]).toHaveLength(13);
  });

  it("parks the main run whole", () => {
    const running = { ...createRun("MAINRACE"), runStarted: true };
    const g = advance(gameReducer(running, { type: "startChallenge", id: "race" }));
    expect(g.parked?.seed).toBe("MAINRACE");
    expect(gameReducer(g, { type: "leaveChallenge" }).seed).toBe("MAINRACE");
  });

  /* A race started from inside the rummikub challenge must carry the park
     across rather than dehydrating the challenge, which would drop it. */
  it("carries the park across from another challenge", () => {
    const running = { ...createRun("MAINBOTH"), runStarted: true };
    const chal = advance(gameReducer(running, { type: "startChallenge", id: "rummikub" }));
    const race = gameReducer(chal, { type: "startChallenge", id: "race" });
    expect(race.parked?.seed).toBe("MAINBOTH");
    expect(gameReducer(race, { type: "leaveChallenge" }).seed).toBe("MAINBOTH");
  });

  it("seats one human by default", () => {
    expect(startRace().seats).toEqual(["human", "ai", "ai", "ai"]);
  });

  /* The table the lobby's chairs picked, taken whole and in order. Seats 0 and
     2 are the same pair, which the clockwise seating this replaced could not
     reach: two people can now be partners as well as opponents. */
  it("takes a table of two partners verbatim", () => {
    const table: GameState["seats"] = ["human", "ai", "human", "ai"];
    const g = startRace("RACEPAIR", {}, table);
    expect(g.seats).toEqual(table);
    expect(teamOf(0)).toBe(teamOf(2));
    expect(waitingSeat(g)).not.toBeNull();
  });

  it("takes a table of two opponents verbatim", () => {
    const g = startRace("RACE2", {}, ["human", "human", "ai", "ai"]);
    expect(g.seats).toEqual(["human", "human", "ai", "ai"]);
    expect(teamOf(0)).not.toBe(teamOf(1));
  });

  it("leaves no AI seat with a table of four humans", () => {
    expect(startRace("RACE3", {}, ["human", "human", "human", "human"]).seats).toEqual([
      "human",
      "human",
      "human",
      "human",
    ]);
  });

  /* An all-AI board is expressible in the type now, and nextTick would stall
     on it at the first player-gated phase. The guard is the reducer's: one
     human in the chair the parked run was played in, which is *not* seat 0 —
     a fallback hardcoded to 0 would pass at seat 0 and strand this run. */
  it("refuses an all-AI table and seats the owner's own chair instead", () => {
    const g = advance(
      gameReducer(createRun("RACEALLAI", 0, 2), {
        type: "startChallenge",
        id: "race",
        seats: ["ai", "ai", "ai", "ai"],
      }),
    );
    expect(g.seats).toEqual(["ai", "ai", "human", "ai"]);
    expect(ownerSeat(g)).toBe(2);
    expect(waitingSeat(g)).not.toBeNull();
  });

  /* The regression guard for the whole change: a challenge dispatched with no
     table at all is the single-human board it has always been, field for
     field, and not the all-AI one the missing fallback would give. */
  it("builds the same board with no table as with the single-human one", () => {
    /* The seed is explicit on both: omitted, the reducer draws a fresh one and
       the two boards would differ in every card for a reason this test is not
       about. */
    const bare = gameReducer(createRun("RACEBARE"), {
      type: "startChallenge",
      id: "rummikub",
      seed: "RACEBARE",
    });
    const named = gameReducer(createRun("RACEBARE"), {
      type: "startChallenge",
      id: "rummikub",
      seed: "RACEBARE",
      seats: ["human", "ai", "ai", "ai"],
    });
    expect(bare.seats).toEqual(["human", "ai", "ai", "ai"]);
    expect(bare).toEqual(named);
    expect(bare.challenge).toBe("rummikub");
    expect(bare.deals).toBe(4);
    expect(bare.blindDeals).toBe(4);
    expect(bare.dealsLeft).toBe(4);
    expect(bare.target).toBe(0);
  });
});

describe("a race deal is ordinary tuppi with no shell", () => {
  /* Every seat AI, so `advance` walks the whole deal with no decision to
     make: the declaration, the tricks and the hand's end all come from the
     clock. A race started this way is not reachable in the UI — the reducer
     refuses an all-AI table — but it is the state that makes a whole deal
     observable. */
  const dealt = (seed: string): GameState => {
    const g = gameReducer(createRun(seed), { type: "startChallenge", id: "race" });
    return { ...g, seats: ["ai", "ai", "ai", "ai"] };
  };

  /* Stepped rather than advanced, so every phase on the way is recorded: an
     `advance` first would leave only the last one. */
  const walk = (seed: string) => {
    let s = dealt(seed);
    const seen = new Set<GameState["phase"]>([s.phase]);
    for (let guard = 0; guard < 4000 && !s.screen; guard++) {
      const tick = nextTick(s);
      if (!tick) break;
      s = gameReducer(s, tick.action);
      seen.add(s.phase);
    }
    return { s, seen };
  };

  it("visits only the phases a tuppi deal has, and never swap or laydown", () => {
    const { s, seen } = walk("RACEPHASE");
    expect(s.screen?.kind).toBe("dealend");
    for (const phase of ["declare", "play", "resolve", "trickend", "handend"] as const)
      expect(seen).toContain(phase);
    for (const phase of ["swap", "laydown", "shop", "blindselect"] as const)
      expect(seen).not.toContain(phase);
    expect(s.table).toEqual([]);
    expect(s.layHands).toEqual([[], []]);
  });

  it("scores its tricks for both pairs and pays nobody", () => {
    const { s } = walk("RACEPAY");
    expect(s.raceBase[0] + s.raceBase[1]).toBeGreaterThan(0);
    for (const p of [0, 1, 2, 3] as Seat[]) expect(econOf(s, p).money).toBe(0);
    /* base and scored belong to the main game's one-sided accounting and stay
       where startDeal left them. */
    expect(s.base).toBe(0);
    expect(s.scored).toBe(0);
  });

  /* The declaration is real, so a sooli offer is reachable — which is what
     makes the mode ordinary tuppi rather than a forced rami. */
  it("offers a sooli to a human defender", () => {
    const offered = Array.from({ length: 40 }, (_, i) => {
      /* The one human seat has to make its own declaration before the round
         can finish; nolo leaves the rami to an opponent, which is what puts
         the offer on the table. */
      const g = advance(
        gameReducer(createRun(`RACESOOLI${i}`), { type: "startChallenge", id: "race" }),
      );
      return g.phase === "declare" ? act(g, { type: "declare", p: 0, decl: "nolo" }) : g;
    }).filter((g) => g.phase === "soolioffer");
    expect(offered.length).toBeGreaterThan(0);

    const seat = offered[0].sooliSeat;
    expect(seat).not.toBeNull();
    const taken = act(offered[0], { type: "acceptSooli", p: seat as Seat });
    expect(taken.sooli).toBe(true);
    expect(taken.phase).toBe("sooligive");
  });
});

/* ==================== whose wallet a race trick banks from ====================
   resolveTrick's race branch scores every trick twice, once per pair, and each
   call has to be given *that pair's own* seat — seatOfTeam(t) — rather than the
   run owner's or the trick winner's. Every wallet in a race is empty, so a
   wrong seat gives the right number by accident and nothing else in the suite
   can see it: race.test.ts guards dealScores, which is a different call site,
   and the golden in seats.test.ts holds four indistinguishable purses.

   So this drives the reducer's own branch with exactly one non-empty wallet,
   and it is deliberately the *non-owner's* pair's: the deal is a nolo the run
   owner's side won, so the pair that scores the trick is team 1, whose own seat
   is neither the winner (seat 0) nor the owner (seat 0). */
describe("a race trick banks from the scoring pair's own wallet", () => {
  const jokerBy = (id: string) => {
    const j = JOKERS.find((x) => x.id === id);
    if (!j) throw new Error("no such joker: " + id);
    return j;
  };

  /* Four suits, four ranks: a high-card trick, chips 15 and mult 1, so the
     arithmetic below is exact with no rounding of its own. Seat 0 leads the
     only spade and takes it. */
  const trick: GameState["trick"] = [
    { p: 0, card: C("S", 14) },
    { p: 1, card: C("H", 5) },
    { p: 2, card: C("D", 7) },
    { p: 3, card: C("C", 9) },
  ];
  const resolve = (g: GameState) =>
    gameReducer({ ...g, phase: "resolve", leader: 0, turn: 0, mode: "nolo", trick }, {
      type: "resolveTrick",
    } as Action);

  const bare = gameReducer(createRun("RACEWALLET"), { type: "startChallenge", id: "race" });
  /* nolomestari fires on any nolo trick (+6 mult) and the chip bonus is per
     card, so a wallet of 4 adds 16 chips across the four of them. */
  const loaded = { jokers: [jokerBy("nolomestari")], chipBonus: 4 };
  const scoringSeat = withEcon(bare, 1, loaded);
  /* Every seat *except* the scoring pair's own: the winner, the run owner and
     the scoring pair's partner all hold the same purse, and none of them may
     reach the number team 1 banks. */
  const everyOtherSeat = ([0, 2, 3] as const).reduce((g, p) => withEcon(g, p, loaded), bare);

  it("scores the pair that dodged the trick and not the pair that won it", () => {
    const s = resolve(bare);
    expect(s.raceBase[0]).toBe(0);
    expect(s.raceBase[1]).toBeGreaterThan(0);
  });

  it("reads the scoring pair's own jokers and chip bonus", () => {
    const base = resolve(bare).raceBase[1];
    expect(resolve(scoringSeat).raceBase[1]).toBe((base + 16) * 7);
    expect(resolve(scoringSeat).raceBase[0]).toBe(0);
  });

  it("reads no other seat's wallet, the winner's and the owner's included", () => {
    expect(resolve(everyOtherSeat).raceBase).toEqual(resolve(bare).raceBase);
  });
});

describe("endHand in a race banks the match, not a blind", () => {
  /* The two deals are driven all the way through the clock, so what is read
     is what the reducer actually did rather than a hand-made state. */
  const twoDeals = (seed: string) => {
    const first = (() => {
      let s = advance({
        ...gameReducer(createRun(seed), { type: "startChallenge", id: "race" }),
        seats: ["ai", "ai", "ai", "ai"] as GameState["seats"],
      });
      for (let guard = 0; guard < 4000 && !s.screen; guard++) {
        const tick = nextTick(s);
        if (!tick) break;
        s = gameReducer(s, tick.action);
      }
      return s;
    })();
    return [first, advance(gameReducer(first, { type: "nextDeal" }))] as const;
  };

  it("leaves dealsLeft and blindScore alone across two deals", () => {
    const [first, second] = twoDeals("RACEBANK");
    expect(first.dealsLeft).toBe(0);
    expect(first.blindScore).toBe(0);
    expect(second.dealsLeft).toBe(0);
    expect(second.blindScore).toBe(0);
    /* And the run's other shell counters are exactly where startChallenge
       left them. */
    expect(second.deals).toBe(0);
    expect(second.blindDeals).toBe(0);
    expect(second.ante).toBe(1);
    expect(second.blindIdx).toBe(0);
    expect(second.beaten).toEqual([false, false, false, false]);
    expect(second.boss).toBeNull();
  });

  it("adds each deal's per-pair score to the match total and counts the deal", () => {
    const [first] = twoDeals("RACEBANK2");
    expect(first.raceDeal).toBe(1);
    expect(first.raceScores).toEqual(dealScores(first));
    expect(first.handScore).toBe(first.raceScores[ownerTeam(first)]);

    /* Read before the clock plays the second deal: `advance` would leave
       raceBase holding that deal's own tricks. */
    const started = gameReducer(first, { type: "nextDeal" });
    expect(started.raceDeal).toBe(2);
    expect(started.raceBase).toEqual([0, 0]);
    /* The first deal's totals are still banked, untouched by the new deal. */
    expect(started.raceScores).toEqual(first.raceScores);
  });
});

describe("showHandResult in a race always opens a screen", () => {
  const atHandEnd = (over: StateOver = {}): GameState =>
    withOver(createRun("RACEEND"), {
      challenge: "race",
      phase: "handend",
      screen: null,
      menu: null,
      target: RACE_TARGET,
      raceDeal: 3,
      handScore: 1234,
      ...over,
    });

  /* nextTick's handend case returns a tick whenever the screen is null, so a
     branch that opened none would fire showHandResult forever. */
  it("gives exactly one showHandResult tick and none after it", () => {
    const g = atHandEnd({ raceScores: [4000, 3000] });
    const tick = nextTick(g);
    expect(tick?.action).toEqual({ type: "showHandResult" });
    const after = gameReducer(g, { type: "showHandResult" });
    expect(after.screen).toEqual({ kind: "dealend", score: 1234 });
    expect(nextTick(after)).toBeNull();
  });

  it("opens raceover once a pair is at the target, with both totals", () => {
    const g = atHandEnd({ raceScores: [RACE_TARGET + 500, 3000] });
    const after = gameReducer(g, { type: "showHandResult" });
    expect(after.screen).toEqual({
      kind: "raceover",
      winner: 0,
      scores: [RACE_TARGET + 500, 3000],
      deals: 3,
    });
    expect(after.runScore).toBe(RACE_TARGET + 500);
    expect(nextTick(after)).toBeNull();
  });

  it("names the other pair when it is the one across the line", () => {
    const g = atHandEnd({ raceScores: [3000, RACE_TARGET] });
    const after = gameReducer(g, { type: "showHandResult" });
    expect(after.screen).toMatchObject({ kind: "raceover", winner: 1 });
    /* runScore is the run owner's pair's, win or lose. */
    expect(after.runScore).toBe(3000);
  });
});

/* ==================== the traditional match ====================
   Same thirteen tricks as a race and a different scale entirely: no chips, no
   score pop, and a deal worth tuppi's own points. What these hold is that the
   two arithmetics never leak into each other. */
describe("a traditional deal plays like a race and scores no chips", () => {
  /* Every seat AI, so `advance` and the clock walk the whole deal with no
     decision to make — the same shape the race's own walk uses. */
  const walk = (seed: string) => {
    let s: GameState = {
      ...gameReducer(createRun(seed), { type: "startChallenge", id: "tuppi" }),
      seats: ["ai", "ai", "ai", "ai"],
    };
    const seen = new Set<GameState["phase"]>([s.phase]);
    for (let guard = 0; guard < 4000 && !s.screen; guard++) {
      const tick = nextTick(s);
      if (!tick) break;
      s = gameReducer(s, tick.action);
      seen.add(s.phase);
    }
    return { s, seen };
  };

  it("takes the target off the CHALLENGES row and keeps none of the shell", () => {
    const g = gameReducer(createRun("TRADSTART"), { type: "startChallenge", id: "tuppi" });
    expect(g.challenge).toBe("tuppi");
    expect(g.target).toBe(TUPPI_TARGET);
    expect(g.deals).toBe(0);
    expect(g.dealsLeft).toBe(0);
    expect(g.raceDeal).toBe(1);
    expect(g.raceScores).toEqual([0, 0]);
    expect(g.boss).toBeNull();
    for (const p of [0, 1, 2, 3] as Seat[]) {
      expect(econOf(g, p).money).toBe(0);
      expect(econOf(g, p).jokers).toEqual([]);
      expect(econOf(g, p).sideDeck).toEqual([]);
    }
  });

  it("visits only the phases a tuppi deal has, and never swap or laydown", () => {
    const { s, seen } = walk("TRADPHASE");
    expect(s.screen?.kind).toBe("dealend");
    for (const phase of ["declare", "play", "resolve", "trickend", "handend"] as const)
      expect(seen).toContain(phase);
    for (const phase of ["swap", "laydown", "shop", "blindselect"] as const)
      expect(seen).not.toContain(phase);
  });

  /* The whole of the mode's resolveTrick arm: no scoreTrick, so no chips into
     raceBase, no money and no score pop for a felt that has nothing to pop. */
  it("banks no chips, pays nobody and shows no score pop", () => {
    const { s } = walk("TRADCHIPS");
    expect(s.raceBase).toEqual([0, 0]);
    expect(s.base).toBe(0);
    expect(s.scored).toBe(0);
    expect(s.pop).toBeNull();
    for (const p of [0, 1, 2, 3] as Seat[]) expect(econOf(s, p).money).toBe(0);
  });

  /* Party support is the one tally every mode keeps: it is counted above the
     id branches, so the traditional arm must not have taken it with it. */
  it("still tallies party support", () => {
    const { s } = walk("TRADPARTY");
    expect(Object.values(s.support).reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
  });

  it("banks exactly dealPoints, and never dealScores", () => {
    const { s } = walk("TRADBANK");
    expect(s.raceScores).toEqual(dealPoints(s));
    expect(s.handScore).toBe(s.raceScores[ownerTeam(s)]);
    /* dealScores over the same state is the race's arithmetic, and with an
       empty raceBase it is zero — which is exactly the wrong answer to bank
       and the one a conflated branch would have given. */
    expect(dealScores(s)).toEqual([0, 0]);
    expect(s.raceScores).not.toEqual([0, 0]);
    expect(s.dealsLeft).toBe(0);
    expect(s.blindScore).toBe(0);
  });
});

/* Both sooli outcomes, on a state where ramTeam and the soloist's team are
   deliberately *different* pairs: a fixture where they coincide proves nothing
   about which of the two the busted branch reads. */
describe("endHand in a traditional match scores a sooli by tuppi's table", () => {
  const played = (over: StateOver): GameState =>
    withOver(createRun("TRADSOOLI"), {
      challenge: "tuppi",
      phase: "trickend",
      screen: null,
      menu: null,
      target: TUPPI_TARGET,
      raceDeal: 1,
      raceScores: [0, 0],
      sooli: true,
      mode: "rami",
      ramTeam: 0,
      sooliSeat: 1,
      trickNo: 13,
      seats: ["ai", "ai", "ai", "ai"],
      ...over,
    });

  it("pays the soloist's pair 24 when the sooli holds", () => {
    const s = gameReducer(played({ sooliBust: false, tricks: [13, 0] }), { type: "endTrick" });
    expect(s.phase).toBe("handend");
    expect(s.raceScores).toEqual([0, 24]);
  });

  /* The deliberate disagreement: a race scores a busted sooli for nobody and
     this mode pays the declaring pair 24, which is the source's rule. */
  it("pays the declaring pair 24 when the sooli busts, where a race pays nobody", () => {
    const g = played({ sooliBust: true, tricks: [12, 1] });
    expect(gameReducer(g, { type: "endTrick" }).raceScores).toEqual([24, 0]);
    expect(dealScores({ ...g, raceBase: [4000, 4000] })).toEqual([0, 0]);
  });
});

describe("traditional match points reset when the pair up loses", () => {
  const cases: Array<[string, StateOver, number]> = [
    ["rami", { mode: "rami", ramTeam: 0, tricks: [10, 3] }, 16],
    ["ryosto", { mode: "rami", ramTeam: 1, tricks: [13, 0] }, 56],
    ["nolo", { mode: "nolo", ramTeam: null, tricks: [3, 10] }, 16],
    ["held sooli", { mode: "rami", ramTeam: 1, tricks: [0, 13], sooli: true, sooliSeat: 0 }, 24],
    [
      "busted sooli",
      { mode: "rami", ramTeam: 0, tricks: [12, 1], sooli: true, sooliSeat: 1, sooliBust: true },
      24,
    ],
  ];
  const played = (over: StateOver): GameState =>
    withOver(createRun("RESET"), {
      challenge: "tuppi",
      target: TUPPI_TARGET,
      raceDeal: 1,
      phase: "trickend",
      screen: null,
      menu: null,
      trickNo: 12,
      handScore: 32,
      ...over,
    });

  describe.each([0, 1] as const)("winning team %i", (winner) => {
    const pair = (a: number, b: number): [number, number] => (winner === 0 ? [a, b] : [b, a]);
    const rotate = (over: StateOver): StateOver => ({
      ...over,
      tricks: pair(...over.tricks!),
      ramTeam: over.ramTeam === null ? null : (((over.ramTeam! + winner) % 2) as 0 | 1),
      sooliSeat:
        over.sooliSeat === undefined || over.sooliSeat === null
          ? null
          : (((over.sooliSeat + winner) % 2) as Seat),
    });

    it.each(cases)("banks %s from the table and extends a winning rise", (_name, over, points) => {
      for (const previous of [0, 12]) {
        const g = played({ ...rotate(over), raceScores: pair(previous, 0) });
        const s = act(g, { type: "endTrick" });
        expect(s.raceScores).toEqual(pair(previous + points, 0));
        expect(s.handScore).toBe(winner === 0 ? points : 0);
        expect(s.screen?.kind).toBe(previous + points >= TUPPI_TARGET ? "raceover" : "dealend");
      }
    });

    it.each(cases)(
      "%s knocks a lead down without banking the winning deal",
      (_name, over, points) => {
        const g = played({ ...rotate(over), raceScores: pair(0, 48) });
        expect(dealPoints(g)).toEqual(pair(points, 0));
        const s = act(g, { type: "endTrick" });
        expect(s.raceScores).toEqual([0, 0]);
        expect(s.handScore).toBe(0);
        /* Even a 56-point ryosto only knocks this lead down, not into raceover. */
        expect(s.screen).toEqual({ kind: "dealend", score: 0 });
        expect(nextTick(s)).toBeNull();
        expect(gameReducer(s, { type: "endTrick" })).toEqual(s);

        const next = gameReducer(s, { type: "nextDeal" });
        expect(next.raceScores).toEqual([0, 0]);
        expect(next.raceDeal).toBe(2);
        const wonAgain = act(
          withOver(next, {
            ...rotate(over),
            phase: "trickend",
            screen: null,
            trickNo: 12,
          }),
          { type: "endTrick" },
        );
        expect(wonAgain.raceScores).toEqual(pair(points, 0));
      },
    );
  });

  it("reaches exactly 52 on a continuing rise", () => {
    const s = act(played({ mode: "rami", ramTeam: 0, tricks: [7, 6], raceScores: [48, 0] }), {
      type: "endTrick",
    });
    expect(s.raceScores).toEqual([52, 0]);
    expect(s.screen).toMatchObject({ kind: "raceover", winner: 0, scores: [52, 0] });
  });

  it("leaves the race's independent cumulative scores alone", () => {
    const g = played({
      challenge: "race",
      target: RACE_TARGET,
      mode: "rami",
      ramTeam: 0,
      tricks: [6, 7],
      raceScores: [2000, 3000],
      raceBase: [100, 200],
    });
    const points = dealScores(g);
    expect(points[1]).toBeGreaterThan(0);
    const s = act(g, { type: "endTrick" });
    expect(s.raceScores).toEqual([2000, 3000 + points[1]]);
  });
});

describe("showHandResult in a traditional match always opens a screen", () => {
  const atHandEnd = (over: StateOver = {}): GameState =>
    withOver(createRun("TRADEND"), {
      challenge: "tuppi",
      phase: "handend",
      screen: null,
      menu: null,
      target: TUPPI_TARGET,
      raceDeal: 5,
      handScore: 16,
      ...over,
    });

  it("gives exactly one showHandResult tick and none after it", () => {
    const g = atHandEnd({ raceScores: [20, 0] });
    expect(nextTick(g)?.action).toEqual({ type: "showHandResult" });
    const after = gameReducer(g, { type: "showHandResult" });
    expect(after.screen).toEqual({ kind: "dealend", score: 16 });
    expect(nextTick(after)).toBeNull();
  });

  it("opens raceover once a pair is at 52, with both totals", () => {
    const g = atHandEnd({ raceScores: [TUPPI_TARGET + 4, 0] });
    const after = gameReducer(g, { type: "showHandResult" });
    expect(after.screen).toEqual({
      kind: "raceover",
      winner: 0,
      scores: [TUPPI_TARGET + 4, 0],
      deals: 5,
    });
    expect(after.runScore).toBe(TUPPI_TARGET + 4);
    expect(nextTick(after)).toBeNull();
  });

  /* advance throws "advance: did not settle" on a handend that opens no
     screen, which is the loop nextTick warns about. It is the headless
     driver's job because React's dep-keyed effect hides it. */
  it.each([
    ["short of the target", [20, 0] as [number, number]],
    ["across the target", [TUPPI_TARGET, 0] as [number, number]],
  ])("settles under advance %s", (_label, raceScores) => {
    const s = advance(atHandEnd({ raceScores }));
    expect(s.screen).not.toBeNull();
  });
});

/* ==================== Tupatro ====================
   Traditional Tuppi's own deal and point table, unchanged, with one thing
   added: each seat's wallet draws a temppu at the start of every deal and may
   spend it during play — and that spend acts for whoever made it, not always
   the run owner. */
describe("Tupatro plays a traditional deal and deals the temput", () => {
  const walk = (seed: string) => {
    let s: GameState = {
      ...gameReducer(createRun(seed), { type: "startChallenge", id: "tupatro" }),
      seats: ["ai", "ai", "ai", "ai"],
    };
    const seen = new Set<GameState["phase"]>([s.phase]);
    for (let guard = 0; guard < 4000 && !s.screen; guard++) {
      const tick = nextTick(s);
      if (!tick) break;
      s = gameReducer(s, tick.action);
      seen.add(s.phase);
    }
    return { s, seen };
  };

  it("takes the target off the CHALLENGES row and keeps the shell empty", () => {
    const g = gameReducer(createRun("TUPATROSTART"), { type: "startChallenge", id: "tupatro" });
    expect(g.challenge).toBe("tupatro");
    expect(g.target).toBe(TUPPI_TARGET);
    expect(g.deals).toBe(0);
    expect(g.raceDeal).toBe(1);
    expect(g.raceScores).toEqual([0, 0]);
    expect(g.boss).toBeNull();
    for (const p of [0, 1, 2, 3] as Seat[]) {
      expect(econOf(g, p).money).toBe(0);
      expect(econOf(g, p).jokers).toEqual([]);
      expect(econOf(g, p).sideDeck).toEqual([]);
    }
  });

  /* The whole point of the widened branches: raceBase never fills, there is
     no pop for a felt with no per-trick number, and the bank is exactly
     dealPoints. Every seat is AI here, so this is the point-table behaviour
     alone, with no temppu spent. */
  it("banks exactly dealPoints and shows no score pop", () => {
    const { s } = walk("TUPATROBANK");
    expect(s.raceBase).toEqual([0, 0]);
    expect(s.pop).toBeNull();
    expect(s.raceScores).toEqual(dealPoints(s));
  });

  /* The lost-lead reset is inherited whole: a Tupatro deal that knocks a
     leading pair down resets both totals to 0–0 and awards nobody, exactly
     the branch a traditional deal takes. */
  it("resets a knocked-down lead to 0-0, exactly as a traditional deal does", () => {
    const g = withOver(createRun("TUPATRORESET"), {
      challenge: "tupatro",
      target: TUPPI_TARGET,
      raceDeal: 1,
      phase: "trickend",
      screen: null,
      menu: null,
      trickNo: 12,
      mode: "rami",
      ramTeam: 0,
      tricks: [10, 3],
      raceScores: [0, 48],
    });
    expect(dealPoints(g)).toEqual([16, 0]);
    const s = act(g, { type: "endTrick" });
    expect(s.raceScores).toEqual([0, 0]);
    expect(s.handScore).toBe(0);
    expect(s.screen).toEqual({ kind: "dealend", score: 0 });
  });

  /* Four draws every deal, seat order, whatever the boxes hold: a human seat
     with room keeps its draw and an AI seat's is discarded, but the
     randomness is spent regardless of which. */
  it("draws one temppu for every human seat and none for an AI seat", () => {
    const seats: GameState["seats"] = ["human", "ai", "human", "ai"];
    const g = gameReducer(createRun("TUPATRODRAW"), {
      type: "startChallenge",
      id: "tupatro",
      seats,
    });
    expect(econOf(g, 0).consumables).toHaveLength(1);
    expect(econOf(g, 1).consumables).toHaveLength(0);
    expect(econOf(g, 2).consumables).toHaveLength(1);
    expect(econOf(g, 3).consumables).toHaveLength(0);
  });

  /* A full box wastes its draw rather than growing past consSlots. */
  it("caps a human seat's box at consSlots on the next deal's draw", () => {
    const started = gameReducer(createRun("TUPATROFULL"), {
      type: "startChallenge",
      id: "tupatro",
      seed: "TUPATROFULL",
    });
    const full = withEcon(started, 0, { consumables: [CONSUMABLES[0], CONSUMABLES[1]] });
    const next = gameReducer(full, { type: "nextDeal" });
    expect(econOf(next, 0).consumables.map((c) => c.id)).toEqual([
      CONSUMABLES[0].id,
      CONSUMABLES[1].id,
    ]);
  });

  /* The pinned goldens in seats.test.ts, and every race/traditional/rummikub
     figure the bot measured, stay unmoved: no other mode draws a temppu, so
     none of them spends a single extra RNG draw. seats.test.ts's own suite
     passing unchanged (it is not re-run here) is the guard on that. */
});

/* A spent temppu acts for the seat that spent it, in every mode — driven
   here from seat 2 in a Tupatro match, the seat that never used to be the
   one useConsumable read (ownerSeat(d) was). */
describe("a Tupatro temppu acts for the spending seat", () => {
  const playing = (over: StateOver = {}): GameState =>
    withOver(createRun("TUPATROSPEND"), {
      challenge: "tupatro",
      phase: "play",
      trickNo: 0,
      mode: "nolo",
      ramSeat: null,
      ramTeam: null,
      seats: ["human", "human", "human", "human"],
      ...over,
    });

  it("kannanvaihto makes the spender the declarer, not the run owner", () => {
    const g = withEcon(playing(), 2, { consumables: [CONSUMABLES[0]] });
    const after = gameReducer(g, { type: "useConsumable", p: 2, index: 0 });
    expect(after.mode).toBe("rami");
    expect(after.ramSeat).toBe(2);
    expect(after.ramTeam).toBe(teamOf(2));
    expect(after.toast?.p).toBe(2);
  });

  it("kurkistus arms the peek for the spender's own seat", () => {
    const g = withEcon(playing(), 2, { consumables: [CONSUMABLES[1]] });
    const after = gameReducer(g, { type: "useConsumable", p: 2, index: 0 });
    expect(after.revealTo).toBe(2);
    expect(after.toast?.p).toBe(2);
  });

  it("vaihtokauppa trades the spender's worst card, not the run owner's", () => {
    const g = withEcon(
      {
        ...playing({ mode: "rami", ramSeat: 0, ramTeam: 0 }),
        hands: [[C("D", 10), C("C", 14)], [], [C("S", 3), C("H", 9)], []] as GameState["hands"],
        voids: [["S"], ["H"], ["C"], ["D"]] as GameState["voids"],
      },
      2,
      { consumables: [CONSUMABLES[2]] },
    );
    const after = gameReducer(g, { type: "useConsumable", p: 2, index: 0 });
    /* Either hand may hold a suit it had run out of; the other two did not move. */
    expect(after.voids).toEqual([[], ["H"], [], ["D"]]);
    /* Seat 2's worst (S3) went to seat 0 (its partner); seat 2 kept the C14
       it got in return. */
    expect(after.hands[2].some((c) => c.id === "C14")).toBe(true);
    expect(after.hands[2].some((c) => c.id === "S3")).toBe(false);
    expect(after.hands[0].some((c) => c.id === "S3")).toBe(true);
    expect(after.toast?.p).toBe(2);
  });

  /* A window lays its own player's hand out as it likes and tells nobody, so
     two peers reach this action with the same cards in another order. Both
     hands hold a tie on the rank that is traded, and each is turned round on
     its own: a choice settled by the layout trades another card in one of
     them. */
  it.each<[Mode, string[], string[]]>([
    ["rami", ["S3", "D3", "H9"], ["C14", "H14", "S5"]],
    ["nolo", ["S13", "D13", "H9"], ["C2", "H2", "S5"]],
  ])("vaihtokauppa trades the same cards however a hand is arranged, in %s", (mode, own, other) => {
    const hand = (ids: string[]) => ids.map((id) => C(id[0] as Suit, Number(id.slice(1))));
    const [mine, mate] = [hand(own), hand(other)];
    const g = withEcon(
      { ...playing({ mode }), hands: [mate, [], mine, []] as GameState["hands"] },
      2,
      { consumables: [CONSUMABLES[2]] },
    );
    const turned = (from: GameState, p: Seat) =>
      gameReducer(from, {
        type: "reorderHand",
        p,
        uids: from.hands[p].map((c) => c.uid).reverse(),
      });
    const traded = (from: GameState) => {
      const after = gameReducer(from, { type: "useConsumable", p: 2, index: 0 });
      const arrived = (p: Seat) =>
        after.hands[p].filter((c) => !g.hands[p].some((x) => x.uid === c.uid)).map((c) => c.uid);
      return { given: arrived(0), got: arrived(2) };
    };
    const first = traded(g);
    expect(mine.slice(0, 2).map((c) => [c.uid])).toContainEqual(first.given);
    expect(mate.slice(0, 2).map((c) => [c.uid])).toContainEqual(first.got);
    expect(traded(turned(g, 2))).toEqual(first);
    expect(traded(turned(g, 0))).toEqual(first);
    expect(traded(turned(turned(g, 0), 2))).toEqual(first);
  });

  it("uusijako redeals for the spender and still addresses the toast to them", () => {
    const g = withEcon(playing({ voids: [["S"], [], [], []] }), 2, {
      consumables: [CONSUMABLES[3]],
    });
    const after = gameReducer(g, { type: "useConsumable", p: 2, index: 0 });
    expect(after.voids).toEqual([[], [], [], []]);
    expect(after.hands.map((h) => h.length)).toEqual([13, 13, 13, 13]);
    expect(after.toast?.key).toBe("toast.redealt");
    expect(after.toast?.p).toBe(2);
  });

  it("tikkivarkaus arms the theft for the spender's own seat", () => {
    const g = withEcon(playing(), 2, { consumables: [CONSUMABLES[4]] });
    const after = gameReducer(g, { type: "useConsumable", p: 2, index: 0 });
    expect(after.stealFor).toBe(2);
    expect(after.toast?.p).toBe(2);
  });
});

/* resolveTrick's theft table, read from what each side is trying to do in
   that deal: rami keeps it for the spender's own side, nolo pushes it to the
   other side, and sooli sends it to the soloist from a defender or away from
   the soloist when the soloist is the one who spent it. */
describe("resolveTrick's theft table", () => {
  const base = (over: StateOver): GameState =>
    withOver(createRun("TUPATROTHEFT"), {
      challenge: "tupatro",
      phase: "resolve",
      leader: 0,
      turn: 0,
      ...over,
    });

  it("rami: the spender's own side takes the trick", () => {
    const g = base({
      mode: "rami",
      sooli: false,
      stealFor: 2,
      trick: [
        { p: 0, card: C("S", 14) },
        { p: 1, card: C("H", 5) },
        { p: 2, card: C("D", 7) },
        { p: 3, card: C("C", 9) },
      ],
    });
    const after = gameReducer(g, { type: "resolveTrick" });
    expect(after.winSeat).toBe(2);
    expect(after.stealFor).toBeNull();
  });

  it("nolo: it is pushed onto the other side", () => {
    const g = base({
      mode: "nolo",
      sooli: false,
      stealFor: 2,
      trick: [
        { p: 0, card: C("S", 14) },
        { p: 1, card: C("H", 5) },
        { p: 2, card: C("D", 7) },
        { p: 3, card: C("C", 9) },
      ],
    });
    const after = gameReducer(g, { type: "resolveTrick" });
    expect(after.winSeat).not.toBeNull();
    expect(teamOf(after.winSeat!)).toBe(1 - teamOf(2));
  });

  it("sooli: a defender pushes it onto the soloist, busting the sooli", () => {
    const g = base({
      mode: "rami",
      sooli: true,
      sooliSeat: 1,
      stealFor: 2,
      trick: [
        { p: 0, card: C("S", 14) },
        { p: 1, card: C("H", 5) },
        { p: 2, card: C("D", 7) },
      ],
    });
    const after = gameReducer(g, { type: "resolveTrick" });
    expect(after.winSeat).toBe(1);
    expect(after.sooliBust).toBe(true);
  });

  it("sooli: the soloist pushes it onto anyone else", () => {
    const g = base({
      mode: "rami",
      sooli: true,
      sooliSeat: 2,
      stealFor: 2,
      trick: [
        { p: 1, card: C("H", 5) },
        { p: 2, card: C("S", 14) },
        { p: 3, card: C("C", 9) },
      ],
    });
    const after = gameReducer(g, { type: "resolveTrick" });
    expect(after.winSeat).not.toBe(2);
    expect(after.sooliBust).toBe(false);
  });
});

/* Ikiliikkuja: playing the ♣K in a Tupatro deal draws its player an extra
   temppu, by exactly TUPATRO_DRAW's own rule. Neither source gives any card
   an effect — this is the roguelike shell's own addition, gated to Tupatro
   alone. */
describe("Ikiliikkuja: the ♣K draws an extra temppu in Tupatro", () => {
  const KING = C("C", 13);

  const playing = (over: StateOver = {}): GameState =>
    withOver(createRun("IKI"), {
      challenge: "tupatro",
      phase: "play",
      trickNo: 0,
      mode: "rami",
      ramSeat: 0,
      ramTeam: 0,
      turn: 0,
      trick: [],
      leader: 0,
      hands: [[KING, C("S", 2)], [C("H", 4)], [C("D", 5)], [C("C", 6)]] as GameState["hands"],
      seats: ["human", "ai", "ai", "ai"],
      ...over,
    });

  it("draws one more temppu for a human seat that plays it", () => {
    const g = playing();
    const before = econOf(g, 0).consumables.length;
    const after = gameReducer(g, { type: "playCard", p: 0, uid: KING.uid });
    expect(econOf(after, 0).consumables).toHaveLength(before + 1);
    expect(after.toast?.key).toBe("toast.ikiliikkuja");
    expect(after.toast?.p).toBe(0);
  });

  it("draws nothing for an AI seat that plays it", () => {
    const g = playing({
      turn: 1,
      trick: [{ p: 0, card: C("H", 9) }],
      hands: [[C("S", 2)], [KING], [C("D", 5)], [C("C", 6)]] as GameState["hands"],
    });
    const after = gameReducer(g, { type: "aiPlay" });
    expect(econOf(after, 1).consumables).toHaveLength(0);
    expect(after.toast).toBeNull();
  });

  it("wastes the draw and says so when a human seat's box is already full", () => {
    const full = withEcon(playing(), 0, {
      consumables: [CONSUMABLES[0], CONSUMABLES[1]],
      consSlots: 2,
    });
    const after = gameReducer(full, { type: "playCard", p: 0, uid: KING.uid });
    expect(econOf(after, 0).consumables).toHaveLength(2);
    expect(after.toast?.key).toBe("toast.ikiliikkujaFull");
    expect(after.toast?.p).toBe(0);
  });

  /* Every other mode, and the main game, keep the ♣K a plain king: no draw,
     no toast, and rngState moves by nothing this branch would have spent —
     the same play of an ordinary card is the control, since neither should
     touch the cursor at all. */
  it.each([
    ["tuppi", "tuppi"],
    ["race", "race"],
    ["nami", "nami"],
    ["namihard", "namihard"],
    ["rummikub", "rummikub"],
    ["the main roguelike run", null],
  ] as const)("does not fire in %s", (_label, challenge) => {
    const g = playing({ challenge, seats: ["human", "ai", "ai", "ai"] });
    const before = econOf(g, 0).consumables.length;
    const after = gameReducer(g, { type: "playCard", p: 0, uid: KING.uid });
    expect(econOf(after, 0).consumables).toHaveLength(before);
    expect(after.rngState).toBe(g.rngState);
    expect(after.toast).toBeNull();
  });

  it("still spends the randomness when the draw is discarded, so the deal replays", () => {
    const ai = playing({
      turn: 1,
      trick: [{ p: 0, card: C("H", 9) }],
      hands: [[C("S", 2)], [KING], [C("D", 5)], [C("C", 6)]] as GameState["hands"],
    });
    const once = gameReducer(ai, { type: "aiPlay" });
    const twice = gameReducer(ai, { type: "aiPlay" });
    expect(once.rngState).toBe(twice.rngState);
    expect(once.rngState).not.toBe(ai.rngState);
  });

  /* A whole Tupatro match, driven twice through game/drive.ts from the same
     seed: every ♣K played along the way spends the same randomness both
     times, so the match ends byte-identical — rngState, every hand and every
     box — exactly as a Tupatro deal with no King of Clubs already replays. */
  it("replays a whole Tupatro match identically, King of Clubs draws included", () => {
    const once = playRace("IKIREPLAY", basicPolicy, 4, 2000, "tupatro");
    const twice = playRace("IKIREPLAY", basicPolicy, 4, 2000, "tupatro");
    expect(once.state.rngState).toBe(twice.state.rngState);
    expect(once.state.hands).toEqual(twice.state.hands);
    expect(once.state.economies.map((e) => e.consumables)).toEqual(
      twice.state.economies.map((e) => e.consumables),
    );
    expect(once.deals).toEqual(twice.deals);
  });
});

/* The human seat the game is waiting on. */
describe("waitingSeat", () => {
  const at = (over: StateOver): GameState => withOver(createRun("WAIT"), { screen: null, ...over });

  it.each([
    ["declare", { phase: "declare", declSeq: [1, 2, 3, 0], declIdx: 0 } as StateOver, 1],
    ["play", { phase: "play", turn: 2 } as StateOver, 2],
    ["soolioffer", { phase: "soolioffer", sooliSeat: 3 } as StateOver, 3],
    ["sooligive", { phase: "sooligive", sooliSeat: 3 } as StateOver, 3],
    ["soolireturn", { phase: "soolireturn", sooliSeat: 3 } as StateOver, 1],
    ["sooliready", { phase: "sooliready", sooliSeat: 3 } as StateOver, 3],
    ["swap", { phase: "swap" } as StateOver, 0],
    ["laydown", { phase: "laydown", layTurn: 1 } as StateOver, 1],
  ])("names the acting seat in the %s phase", (_label, over, want) => {
    const g = at({ ...over, seats: ["human", "human", "human", "human"] });
    expect(waitingSeat(g)).toBe(want);
  });

  it("returns each of the four seats for a board seated accordingly", () => {
    for (const p of [0, 1, 2, 3] as Seat[]) {
      const seats = ["ai", "ai", "ai", "ai"] as GameState["seats"];
      seats[p] = "human";
      expect(waitingSeat(at({ phase: "play", turn: p, seats }))).toBe(p);
    }
  });

  /* A team is a seat and its partner, and either of them being human makes
     the laydown turn a decision. */
  it("finds the human partner of an AI seat in the laydown", () => {
    const g = at({ phase: "laydown", layTurn: 0, seats: ["ai", "ai", "human", "ai"] });
    expect(waitingSeat(g)).toBe(2);
  });

  it.each([
    ["a menu", { phase: "play", turn: 0, menu: "start" } as StateOver],
    ["a screen", { phase: "play", turn: 0, screen: { kind: "dealend", score: 1 } } as StateOver],
    ["an automatic phase", { phase: "resolve" } as StateOver],
    [
      "a finished declaration",
      {
        phase: "declare",
        declSeq: [1, 2, 3, 0],
        declIdx: 4,
        shows: Array(4).fill({ decl: "nolo", card: null }),
      } as StateOver,
    ],
    ["an AI seat", { phase: "play", turn: 0, seats: ["ai", "ai", "ai", "ai"] } as StateOver],
  ])("returns null under %s", (_label, over) => {
    expect(waitingSeat(at(over))).toBeNull();
  });

  /* The two halves of the same question. One direction holds everywhere: a
     phase waiting for a person has no tick, or the clock would play over the
     top of them. Every phase a race visits, both sooli branches included. */
  const PHASE_CASES: Array<[string, StateOver]> = [
    ["declare", { phase: "declare", declSeq: [1, 2, 3, 0], declIdx: 0 }],
    ["play", { phase: "play", turn: 2 }],
    ["soolioffer", { phase: "soolioffer", sooliSeat: 3 }],
    ["sooligive", { phase: "sooligive", sooliSeat: 3 }],
    ["soolireturn", { phase: "soolireturn", sooliSeat: 3 }],
    ["sooliready", { phase: "sooliready", sooliSeat: 3 }],
    ["swap", { phase: "swap" }],
    ["laydown", { phase: "laydown", layTurn: 1 }],
    ["resolve", { phase: "resolve" }],
    ["trickend", { phase: "trickend" }],
    ["handend", { phase: "handend" }],
  ];

  it.each(PHASE_CASES)("never names a seat the clock would play over in %s", (_label, over) => {
    for (const seats of [
      ["human", "human", "human", "human"],
      ["ai", "ai", "ai", "ai"],
    ] as GameState["seats"][]) {
      const g = at({ ...over, seats });
      if (waitingSeat(g) !== null) expect(nextTick(g), `${g.phase} ${seats.join()}`).toBeNull();
    }
  });

  /* In the main game the reverse direction holds for declare, play, laydown
     and — since 2026-09-16-ai-takes-sooli-when-sensible — the three sooli
     phases too: every mode that runs a declaration now clocks a bot
     defender's sooli decision, not just the two match modes. */
  it.each(
    PHASE_CASES.filter(([label]) =>
      [
        "declare",
        "play",
        "laydown",
        "soolioffer",
        "sooligive",
        "soolireturn",
        "sooliready",
      ].includes(label),
    ),
  )("answers exactly where nextTick declines to, in %s", (_label, over) => {
    const humans = at({ ...over, seats: ["human", "human", "human", "human"] });
    const ai = at({ ...over, seats: ["ai", "ai", "ai", "ai"] });
    expect(waitingSeat(humans)).not.toBeNull();
    expect(nextTick(humans)).toBeNull();
    expect(waitingSeat(ai)).toBeNull();
    expect(nextTick(ai)).not.toBeNull();
  });

  /* The swap is the one player-gated phase sooli's change does not touch:
     nextTick has no automatic action for it at all, in any mode, because the
     tuppipakka belongs to the run owner alone. */
  it.each(PHASE_CASES.filter(([label]) => label === "swap"))(
    "has no automatic AI tick to fall back on in %s",
    (_label, over) => {
      const ai = at({ ...over, challenge: null, seats: ["ai", "ai", "ai", "ai"] });
      expect(waitingSeat(ai)).toBeNull();
      expect(nextTick(ai)).toBeNull();
    },
  );
});

/* ==================== Nami, both variants ====================
   Ordinary tuppi trick play with no declaration at all, scored by the point
   value of the cards a pair captured — never a bet on their count. Both ids
   share every branch, so the tests below run for each. */
describe.each(["nami", "namihard"] as const)("a %s deal is forced plain play", (id) => {
  const target = id === "nami" ? NAMI_TARGET : NAMI_HARD_TARGET;
  const variant = NAMI_VARIANT[id];

  /* Every seat AI, so `advance` and the clock walk the whole deal with no
     decision to make — the same shape the race's and the traditional match's
     own walks use. Every resolved trick is also recorded, cards and winning
     team both, so a test can check raceScores against an independent count
     over what was actually captured rather than trusting the same arithmetic
     that produced it. */
  const walk = (seed: string) => {
    let s: GameState = {
      ...gameReducer(createRun(seed), { type: "startChallenge", id }),
      seats: ["ai", "ai", "ai", "ai"],
    };
    const seen = new Set<GameState["phase"]>([s.phase]);
    const captured: Array<{ team: 0 | 1; cards: GameState["trick"] }> = [];
    for (let guard = 0; guard < 4000 && !s.screen; guard++) {
      const tick = nextTick(s);
      if (!tick) break;
      if (tick.action.type === "resolveTrick") {
        const trick = s.trick;
        s = gameReducer(s, tick.action);
        if (s.winSeat !== null) captured.push({ team: teamOf(s.winSeat), cards: trick });
      } else {
        s = gameReducer(s, tick.action);
      }
      seen.add(s.phase);
    }
    return { s, seen, captured };
  };

  it("takes the target off the CHALLENGES row and keeps none of the shell", () => {
    const g = gameReducer(createRun(`${id}START`), { type: "startChallenge", id });
    expect(g.challenge).toBe(id);
    expect(g.target).toBe(target);
    expect(g.deals).toBe(0);
    expect(g.dealsLeft).toBe(0);
    expect(g.raceDeal).toBe(1);
    expect(g.raceBase).toEqual([0, 0]);
    expect(g.raceScores).toEqual([0, 0]);
    expect(g.boss).toBeNull();
    expect(g.ramSeat).toBeNull();
    expect(g.ramTeam).toBeNull();
    for (const p of [0, 1, 2, 3] as Seat[]) {
      expect(econOf(g, p).money).toBe(0);
      expect(econOf(g, p).jokers).toEqual([]);
      expect(econOf(g, p).sideDeck).toEqual([]);
    }
  });

  it("never runs a declaration, an offer or a laydown, and plays thirteen tricks", () => {
    const { s, seen } = walk(`${id}PHASE`);
    expect(s.screen?.kind).toBe("dealend");
    for (const phase of ["play", "resolve", "trickend", "handend"] as const)
      expect(seen).toContain(phase);
    for (const phase of [
      "declare",
      "soolioffer",
      "sooligive",
      "soolireturn",
      "sooliready",
      "swap",
      "laydown",
      "shop",
      "blindselect",
    ] as const)
      expect(seen).not.toContain(phase);
    expect(s.sooli).toBe(false);
    expect(s.sooliBust).toBe(false);
    expect(s.shows).toEqual([null, null, null, null]);
    expect(s.tricks[0] + s.tricks[1]).toBe(13);
    expect(s.table).toEqual([]);
    expect(s.layHands).toEqual([[], []]);
  });

  /* No scoreTrick, no tuppi multiplier, no money and no score pop: the whole
     of resolveTrick's Nami arm is namiTrick straight into raceBase. */
  it("scores no chips, pays nobody and shows no score pop", () => {
    const { s } = walk(`${id}CHIPS`);
    expect(s.base).toBe(0);
    expect(s.scored).toBe(0);
    expect(s.pop).toBeNull();
    for (const p of [0, 1, 2, 3] as Seat[]) expect(econOf(s, p).money).toBe(0);
  });

  it("still tallies party support", () => {
    const { s } = walk(`${id}PARTY`);
    expect(Object.values(s.support).reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
  });

  /* The termination proof, played rather than argued: the two banked numbers
     always sum to 4, and each equals an independent count over the cards
     each pair actually captured across the deal's thirteen tricks. */
  it("banks raceBase into raceScores, and the two pairs sum to exactly 4", () => {
    const { s, captured } = walk(`${id}BANK`);
    expect(captured).toHaveLength(13);
    expect(s.raceScores[0] + s.raceScores[1]).toBe(4);
    expect(s.handScore).toBe(s.raceScores[ownerTeam(s)]);
    expect(s.dealsLeft).toBe(0);
    expect(s.blindScore).toBe(0);
    /* The independent count: sum namiTrick over the cards each pair actually
       won, from the recorded tricks rather than from raceBase itself. */
    const expected: [number, number] = [0, 0];
    for (const { team, cards } of captured) {
      expected[team] += namiTrick(
        variant,
        cards.map((t) => t.card),
      );
    }
    expect(s.raceScores).toEqual(expected);
  });

  it("never applies Traditional Tuppi's reset, even across a losing deal", () => {
    /* Two deals played back to back: whatever the first pair banks, the
       second deal must add to it rather than zero it out the way a leading
       pair's loss does in the traditional match. */
    let s = walk(`${id}NORESET`).s;
    const afterOne = s.raceScores;
    expect(afterOne[0] + afterOne[1]).toBe(4);
    s = { ...gameReducer(s, { type: "nextDeal" }), seats: ["ai", "ai", "ai", "ai"] };
    for (let guard = 0; guard < 4000 && !s.screen; guard++) {
      const tick = nextTick(s);
      if (!tick) break;
      s = gameReducer(s, tick.action);
    }
    expect(s.raceScores[0] + s.raceScores[1]).toBe(8);
    /* Never reset to 0-0 the way the traditional match would on a knocked
       down lead. */
    expect(s.raceScores).not.toEqual([0, 0]);
  });

  /* A match ends the way a race does: matchOver and raceWinner read raceScores
     and target with no id test of their own, and showHandResult opens
     raceover the moment they agree — the same tick loop schedule.ts warns
     against otherwise fires forever. */
  it("ends the match in raceover once a pair reaches the target", () => {
    const seed = `${id}MATCH`;
    /* Overriding seats after construction, exactly as walk() does: passing an
       all-AI table to the action itself is dropped by startChallenge's own
       guard (a table naming no "human" falls back to the single-human
       board), so the override has to happen on the state instead. */
    let s: GameState = advance({
      ...gameReducer(createRun(seed), { type: "startChallenge", id, seed }),
      seats: ["ai", "ai", "ai", "ai"],
    });
    for (
      let guard = 0;
      guard < Math.ceil(target / 2) + 5 && s.screen?.kind !== "raceover";
      guard++
    ) {
      if (s.screen?.kind === "dealend") s = act(s, { type: "nextDeal" });
    }
    expect(s.screen?.kind).toBe("raceover");
    if (s.screen?.kind === "raceover") {
      expect(Math.max(...s.screen.scores)).toBeGreaterThanOrEqual(target);
      expect(s.runScore).toBe(s.raceScores[ownerTeam(s)]);
    }
  });
});

/* namiTrick's own value goes straight into raceBase, with nothing further
   applied — resolveTrick's Nami arm, driven directly rather than through a
   whole deal. */
describe("resolveTrick banks a Nami trick's namiTrick value into raceBase", () => {
  const trick: GameState["trick"] = [
    { p: 0, card: C("S", 14) }, // ace: +4 easy, -1 hard
    { p: 1, card: C("H", 5) },
    { p: 2, card: C("D", 13) }, // king: +3 easy, +13 hard
    { p: 3, card: C("C", 9) },
  ];
  const resolve = (challenge: "nami" | "namihard") =>
    gameReducer(
      {
        ...gameReducer(createRun("NAMITRICK"), { type: "startChallenge", id: challenge }),
        phase: "resolve",
        leader: 0,
        turn: 0,
        trick,
      },
      { type: "resolveTrick" } as Action,
    );

  it("banks the easy table's namiTrick value for the winning pair", () => {
    const s = resolve("nami");
    const won = namiTrick(
      "easy",
      trick.map((t) => t.card),
    );
    expect(s.raceBase[teamOf(0)]).toBe(won);
    expect(s.raceBase[1 - teamOf(0)]).toBe(0);
    expect(s.pop).toBeNull();
  });

  it("banks the hard table's namiTrick value for the winning pair", () => {
    const s = resolve("namihard");
    const won = namiTrick(
      "hard",
      trick.map((t) => t.card),
    );
    expect(s.raceBase[teamOf(0)]).toBe(won);
    expect(s.raceBase[1 - teamOf(0)]).toBe(0);
  });
});

/* ==================== Politiikka ====================
   Ordinary tuppi trick play with no declaration at all: the deal type is a
   fixed rotation off raceDeal, a government of 3-5 parties (drawn from the
   seed) holds for a four-deal term, a trick's worth is the parties of the
   cards captured under that government and the deal's own mode, and Sofia,
   the ♥Q, wins whatever trick she is played into. This mode used to be two
   ("politiikka" had the rotation and Sofia, the other had the government and
   its scale); they merged into this one on 2026-09-20 — see
   docs/specs/2026-09-20-combine-politics-modes.md. */
describe("a Politiikka deal declares nothing, banks party points and shares one rotation", () => {
  /* Every seat AI, so the tick loop walks the whole deal with no decision to
     make. Every resolved trick is recorded too, so a test can check the
     winner against the trick that was actually played rather than trusting
     the same code path that produced it. */
  const walk = (seed: string, over: Partial<GameState> = {}) => {
    let s: GameState = {
      ...gameReducer(createRun(seed), { type: "startChallenge", id: "politiikka" }),
      seats: ["ai", "ai", "ai", "ai"],
      ...over,
    };
    const seen = new Set<GameState["phase"]>([s.phase]);
    const captured: Array<{ team: 0 | 1; trick: GameState["trick"] }> = [];
    let tricksPlayed = 0;
    for (let guard = 0; guard < 4000 && !s.screen; guard++) {
      const tick = nextTick(s);
      if (!tick) break;
      if (tick.action.type === "resolveTrick") {
        const trick = s.trick;
        s = gameReducer(s, tick.action);
        if (s.winSeat !== null) captured.push({ team: teamOf(s.winSeat), trick });
      } else {
        if (tick.action.type === "endTrick") tricksPlayed++;
        s = gameReducer(s, tick.action);
      }
      seen.add(s.phase);
    }
    return { s, seen, captured, tricksPlayed };
  };

  it("takes the target off the CHALLENGES row and keeps none of the shell", () => {
    const g = gameReducer(createRun("POLISTART"), { type: "startChallenge", id: "politiikka" });
    expect(g.challenge).toBe("politiikka");
    expect(g.target).toBe(POLITIIKKA_TARGET);
    expect(g.deals).toBe(0);
    expect(g.dealsLeft).toBe(0);
    expect(g.raceDeal).toBe(1);
    expect(g.raceBase).toEqual([0, 0]);
    expect(g.raceScores).toEqual([0, 0]);
    expect(g.boss).toBeNull();
    for (const p of [0, 1, 2, 3] as Seat[]) {
      expect(econOf(g, p).money).toBe(0);
      expect(econOf(g, p).jokers).toEqual([]);
      expect(econOf(g, p).consumables).toEqual([]);
    }
  });

  /* Five consecutive whole deals, driven with the walk() helper above so the
     rotation, the government and the Sofia rule are all exercised in the
     same run. */
  it("plays five whole deals as rami, nolo, rami, nolo, rami, never declares, and redraws the government at deal 5", () => {
    let s: GameState = {
      ...gameReducer(createRun("POLIFIVE"), { type: "startChallenge", id: "politiikka" }),
      seats: ["ai", "ai", "ai", "ai"],
    };
    const modes: Mode[] = [];
    const seenPhases = new Set<GameState["phase"]>();
    const govPerDeal: string[][] = [];
    for (let dealNo = 1; dealNo <= 5; dealNo++) {
      govPerDeal.push(governmentFor(s.seed, termOf(s.raceDeal)));
      let tricksPlayed = 0;
      for (let guard = 0; guard < 4000 && !s.screen; guard++) {
        const tick = nextTick(s);
        if (!tick) break;
        if (tick.action.type === "endTrick") tricksPlayed++;
        s = gameReducer(s, tick.action);
        seenPhases.add(s.phase);
      }
      modes.push(s.mode!);
      expect(tricksPlayed).toBe(13);
      expect(s.sooli).toBe(false);
      expect(s.sooliBust).toBe(false);
      expect(s.shows).toEqual([null, null, null, null]);
      if (dealNo < 5) {
        s = { ...gameReducer(s, { type: "nextDeal" }), seats: ["ai", "ai", "ai", "ai"] };
      }
    }
    expect(modes).toEqual(["rami", "nolo", "rami", "nolo", "rami"]);
    for (const phase of [
      "declare",
      "soolioffer",
      "sooligive",
      "soolireturn",
      "sooliready",
      "laydown",
    ] as const)
      expect(seenPhases).not.toContain(phase);
    /* governmentFor answers the same list for deals 1-4 (term 1) and a
       redrawn one for deal 5 (term 2) — the government the deal was actually
       drawn under is fixed to what termOf(raceDeal) says at the time. */
    expect(govPerDeal[0]).toEqual(govPerDeal[1]);
    expect(govPerDeal[1]).toEqual(govPerDeal[2]);
    expect(govPerDeal[2]).toEqual(govPerDeal[3]);
    expect(govPerDeal[4]).not.toEqual(govPerDeal[0]);
  });

  /* Checked right after each nextDeal, before any trick of the new deal has
     had a chance to fire Sofia's own toast — the merged mode toasts twice a
     deal now (a government one at most once a term, a Sofia one on whatever
     trick she lands in), so this cannot check "the toast field did not
     change since deal 1" the way a rotation with only one toast source
     could: her toast is expected to overwrite it mid-deal, every deal. What
     is checked instead is the one thing that must still be true — the very
     first toast of a new deal is toast.newGov only at a term rollover. */
  it("fires toast.newGov exactly at each term rollover, deal 1 and deal 5 included, and never the deals between", () => {
    let s: GameState = {
      ...gameReducer(createRun("POLITOAST"), { type: "startChallenge", id: "politiikka" }),
      seats: ["ai", "ai", "ai", "ai"],
    };
    const newGovAtDeal = [s.toast?.key === "toast.newGov"];
    for (let dealNo = 2; dealNo <= 5; dealNo++) {
      for (let guard = 0; guard < 4000 && !s.screen; guard++) {
        const tick = nextTick(s);
        if (!tick) break;
        s = gameReducer(s, tick.action);
      }
      s = { ...gameReducer(s, { type: "nextDeal" }), seats: ["ai", "ai", "ai", "ai"] };
      newGovAtDeal.push(s.toast?.key === "toast.newGov");
    }
    /* Deal 5 starts a new term (term 2). */
    expect(newGovAtDeal).toEqual([true, false, false, false, true]);
  });

  it("the pair holding the ♥Q wins the trick she is played into", () => {
    const { captured } = walk("POLISOFIA");
    const sofiaTrick = captured.find((c) => c.trick.some((t) => isSofia(t.card)));
    expect(sofiaTrick).toBeDefined();
    const play = sofiaTrick!.trick.find((t) => isSofia(t.card))!;
    expect(sofiaTrick!.team).toBe(teamOf(play.p));
  });

  it("scores a trick by the parties of its cards under the deal's own government and mode", () => {
    let s: GameState = {
      ...gameReducer(createRun("POLISCORE"), { type: "startChallenge", id: "politiikka" }),
      seats: ["ai", "ai", "ai", "ai"],
    };
    const gov = governmentFor(s.seed, termOf(s.raceDeal));
    let firstTrickChecked = false;
    for (let guard = 0; guard < 4000 && !s.screen && !firstTrickChecked; guard++) {
      const tick = nextTick(s);
      if (!tick) break;
      if (tick.action.type === "resolveTrick") {
        const cards = s.trick.map((t) => t.card);
        const before = s.raceBase;
        s = gameReducer(s, tick.action);
        const expected = puolueTrick(
          gov,
          s.mode,
          cards.map((c) => partyOf(s, c)),
        );
        expect(s.raceBase[teamOf(s.winSeat!)]).toBe(before[teamOf(s.winSeat!)] + expected);
        firstTrickChecked = true;
        continue;
      }
      s = gameReducer(s, tick.action);
    }
    expect(firstTrickChecked).toBe(true);
    expect(s.pop).toBeNull();
  });

  it("still tallies party support and scores no chips or money, but toasts why Sofia won", () => {
    const { s } = walk("POLIPARTY");
    expect(Object.values(s.support).reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
    expect(s.base).toBe(0);
    expect(s.scored).toBe(0);
    for (const p of [0, 1, 2, 3] as Seat[]) expect(econOf(s, p).money).toBe(0);
  });

  /* The ♣K's Ikiliikkuja draw is gated on d.challenge === "tupatro" alone, so
     playing it into a Politiikka trick must draw nothing beyond the ordinary
     rank comparison and the party-capture scoring every other trick gets. */
  it("gives the king of clubs no special effect beyond the ordinary rank comparison", () => {
    const g = withOver(
      { ...gameReducer(createRun("POLINOSPECIAL"), { type: "startChallenge", id: "politiikka" }) },
      {
        phase: "resolve",
        leader: 0,
        trick: [
          { p: 0, card: C("C", 13) }, // king of clubs: Ikiliikkuja in Tupatro alone
          { p: 1, card: C("C", 5) },
          { p: 2, card: C("D", 12) },
          { p: 3, card: C("C", 9) },
        ],
      },
    );
    const after = gameReducer(g, { type: "resolveTrick" });
    expect(after.winSeat).toBe(0);
    for (const p of [0, 1, 2, 3] as Seat[]) expect(econOf(after, p).consumables).toEqual([]);
  });

  it("banks both pairs cumulatively, with no reset on a knocked-down lead", () => {
    let s: GameState = {
      ...gameReducer(createRun("POLIBANK"), { type: "startChallenge", id: "politiikka" }),
      seats: ["ai", "ai", "ai", "ai"],
    };
    for (let guard = 0; guard < 4000 && !s.screen; guard++) {
      const tick = nextTick(s);
      if (!tick) break;
      s = gameReducer(s, tick.action);
    }
    const afterOne = s.raceScores;
    expect(afterOne).toEqual(s.raceBase);
    s = { ...gameReducer(s, { type: "nextDeal" }), seats: ["ai", "ai", "ai", "ai"] };
    for (let guard = 0; guard < 4000 && !s.screen; guard++) {
      const tick = nextTick(s);
      if (!tick) break;
      s = gameReducer(s, tick.action);
    }
    expect(s.raceScores).toEqual([afterOne[0] + s.raceBase[0], afterOne[1] + s.raceBase[1]]);
    expect(s.handScore).toBe(s.raceBase[ownerTeam(s)]);
  });

  /* A direct unit test of the sharpest trap the spec names: endHand's
     race/tuppi/tupatro branch also carries the lost-lead reset, and
     Politiikka must not inherit it — there is no declaration here, so there
     is no lead to knock down. */
  it("endHand's Politiikka arm is not the race/tuppi/tupatro reset branch", () => {
    const g = withOver(
      { ...gameReducer(createRun("POLIRESET"), { type: "startChallenge", id: "politiikka" }) },
      {
        phase: "trickend",
        trickNo: 12,
        raceBase: [-6, 0],
        raceScores: [0, 40],
        winSeat: 0,
      },
    );
    const after = gameReducer(g, { type: "endTrick" });
    expect(after.raceScores).toEqual([-6, 40]);
  });

  it("ends the match in raceover once a pair reaches the target, with a negative total surviving fmt", () => {
    const seed = "POLIMATCH";
    let s: GameState = advance({
      ...gameReducer(createRun(seed), { type: "startChallenge", id: "politiikka", seed }),
      seats: ["ai", "ai", "ai", "ai"],
    });
    for (let guard = 0; guard < 400 && s.screen?.kind !== "raceover"; guard++) {
      if (s.screen?.kind === "dealend") s = act(s, { type: "nextDeal" });
    }
    expect(s.screen?.kind).toBe("raceover");
    if (s.screen?.kind === "raceover") {
      expect(Math.max(...s.screen.scores)).toBeGreaterThanOrEqual(POLITIIKKA_TARGET);
      expect(s.runScore).toBe(s.raceScores[ownerTeam(s)]);
    }
  });

  it("skips the swap phase and every temppu draw — no shell at all", () => {
    const s: GameState = {
      ...gameReducer(createRun("POLINOSHELL"), { type: "startChallenge", id: "politiikka" }),
      seats: ["ai", "ai", "ai", "ai"],
    };
    expect(s.phase).not.toBe("swap");
    for (const p of [0, 1, 2, 3] as Seat[]) expect(econOf(s, p).consumables).toEqual([]);
  });

  /* The termination proof re-confirmed with Sofia in play: every one of the
     52 cards is captured exactly once a deal (thirteen tricks x four cards,
     no sooli), so a deal's two-pair sum is a sum over the whole deck and is
     blind to who won each trick — Sofia decides which pair a trick's value
     goes to, never how much value there is. Checked two ways: the sum moves
     by exactly the trick's own party value on every single trick, Sofia's
     included, and the deal's final sum matches the closed form for its own
     government size k. Walked over five seeds so k (3..5) varies. */
  it("re-confirms the termination inequality with Sofia in play: the deal's two-pair sum ignores who won each trick", () => {
    for (const seed of ["POLITERM1", "POLITERM2", "POLITERM3", "POLITERM4", "POLITERM5"]) {
      let s: GameState = {
        ...gameReducer(createRun(seed), { type: "startChallenge", id: "politiikka" }),
        seats: ["ai", "ai", "ai", "ai"],
      };
      const gov = governmentFor(s.seed, termOf(s.raceDeal));
      const k = gov.length;
      let sawSofiaTrick = false;
      for (let guard = 0; guard < 4000 && !s.screen; guard++) {
        const tick = nextTick(s);
        if (!tick) break;
        if (tick.action.type === "resolveTrick") {
          const cards = s.trick.map((t) => t.card);
          const hadSofia = s.trick.some((t) => isSofia(t.card));
          const before = s.raceBase[0] + s.raceBase[1];
          const expectedTrickValue = puolueTrick(
            gov,
            s.mode,
            cards.map((c) => partyOf(s, c)),
          );
          s = gameReducer(s, tick.action);
          const after = s.raceBase[0] + s.raceBase[1];
          expect(after - before).toBe(expectedTrickValue);
          if (hadSofia) sawSofiaTrick = true;
          continue;
        }
        s = gameReducer(s, tick.action);
      }
      expect(sawSofiaTrick).toBe(true);
      const sum = s.raceBase[0] + s.raceBase[1];
      const expected = s.mode === "rami" ? 4 * k * GOV_POINT : -(52 - 4 * k) * OPP_POINT;
      expect(sum).toBe(expected);
    }
  });
});

/* Plays a whole Rock-Paper-Scissors match, revealing by a fixed rule — the
   hand's first card, or its last — and returns the raw sequence of the cards
   the opponent revealed, one per round, in the order the seeded Rng drew them.
   Driven entirely through drive.ts: no timer and no browser. */
function playRps(seed: string, pick: "first" | "last") {
  const foeCards: Card[] = [];
  const myCards: Card[] = [];
  let g = act(createRun(seed), { type: "startChallenge", id: "rps", seed });
  const foeTeam = teamOf(rpsFoe(g));
  const ownTeam = ownerTeam(g);
  const rounds: Array<1 | 0 | -1> = [];
  while (g.screen === null) {
    foeCards.push(g.rpsCards[foeTeam]!);
    const hand = g.hands[ownerSeat(g)];
    const mine = pick === "first" ? hand[0] : hand[hand.length - 1];
    myCards.push(mine);
    /* gameReducer rather than act: act runs the automatic steps too, and
       resolveRps clears both slots — so the two cards of the round can only be
       read between the reveal and the resolve. */
    const shown = gameReducer(g, { type: "revealRps", p: ownerSeat(g), uid: mine.uid });
    rounds.push(rpsCompare(shown.rpsCards[ownTeam]!, shown.rpsCards[foeTeam]!));
    g = advance(shown);
  }
  return { g, foeCards, myCards, rounds, foeTeam, ownTeam };
}

describe("Rock-Paper-Scissors", () => {
  const startRps = (seed: string) =>
    gameReducer(createRun(seed), { type: "startChallenge", id: "rps", seed });

  /* Two humans, on different teams — chairs 0 and 1, exactly the lobby's own
     rpsSeats(d) fallback. */
  const startRpsTwo = (seed: string) =>
    gameReducer(createRun(seed), {
      type: "startChallenge",
      id: "rps",
      seed,
      seats: ["human", "human", "ai", "ai"],
    });

  it("deals RPS_HAND cards to the two seats that play and to nobody else", () => {
    const g = act(createRun("RPSDEAL"), { type: "startChallenge", id: "rps", seed: "RPSDEAL" });
    const own = ownerSeat(g);
    const foe = rpsFoe(g);
    expect(g.hands[own]).toHaveLength(RPS_HAND);
    /* One of the foe's is already on the felt, drawn before the player can
       act — see startDeal's own arm. */
    expect(g.hands[foe]).toHaveLength(RPS_HAND - 1);
    for (const p of [0, 1, 2, 3] as const) {
      if (p === own || p === foe) continue;
      expect(g.hands[p]).toEqual([]);
    }
  });

  it("deals distinct cards from the ordinary deck and nothing else of a deal", () => {
    const g = act(createRun("RPSDEAL2"), { type: "startChallenge", id: "rps", seed: "RPSDEAL2" });
    const dealt = [...g.hands.flat(), g.rpsCards[teamOf(rpsFoe(g))]!];
    expect(dealt).toHaveLength(RPS_HAND * 2);
    expect(new Set(dealt.map((c) => c.uid)).size).toBe(RPS_HAND * 2);
    expect(dealt.every((c) => c.enh === null)).toBe(true);
    expect(g.uidSeq).toBe(52);
    expect(g.trick).toEqual([]);
    expect(g.trickNo).toBe(0);
    expect(g.mode).toBeNull();
    expect(g.ramSeat).toBeNull();
    expect(g.ramTeam).toBeNull();
    expect(g.sooli).toBe(false);
    expect(g.sooliBust).toBe(false);
    expect(g.shows).toEqual([null, null, null, null]);
    expect(g.phase).toBe("rpsthrow");
  });

  it("deals the same hands for the same seed, uid for uid", () => {
    const a = act(createRun("RPSSAME"), { type: "startChallenge", id: "rps", seed: "RPSSAME" });
    const b = act(createRun("RPSSAME"), { type: "startChallenge", id: "rps", seed: "RPSSAME" });
    expect(a.hands).toEqual(b.hands);
    expect(a.rpsCards).toEqual(b.rpsCards);
  });

  /* The whole point of this spec: a human opponent's card is never drawn by
     the game, in the opening deal or any round after, so a match between two
     people consumes no randomness at all past the initial shuffle. */
  it("draws neither seat's card from the Rng when both playing seats are human", () => {
    const g0 = startRpsTwo("RPSHUMANFOE");
    expect(g0.rpsCards).toEqual([null, null]);
    const rngAfterDeal = g0.rngState;
    let g = g0;
    for (let round = 0; round < RPS_ROUNDS; round++) {
      const [a, b] = rpsSeats(g);
      g = gameReducer(g, { type: "revealRps", p: a, uid: g.hands[a][0].uid });
      expect(g.phase).toBe("rpsthrow");
      g = gameReducer(g, { type: "revealRps", p: b, uid: g.hands[b][0].uid });
      expect(g.phase).toBe("rpsreveal");
      g = gameReducer(g, { type: "resolveRps" });
    }
    expect(g.rngState).toBe(rngAfterDeal);
  });

  /* The other half of the same guard: against the game the opponent's card
     is still drawn exactly as before this spec, in the opening deal and
     every round after — the human-only gate must not swallow the AI path. */
  it("still draws the opponent's card when it is the game, spending the Rng as before", () => {
    const g0 = startRps("RPSAIFOE");
    const foe = rpsFoe(g0);
    expect(g0.rpsCards[teamOf(foe)]).not.toBeNull();
    const rngAfterDeal = g0.rngState;
    const own = ownerSeat(g0);
    const revealed = gameReducer(g0, { type: "revealRps", p: own, uid: g0.hands[own][0].uid });
    expect(revealed.phase).toBe("rpsreveal");
    const resolved = gameReducer(revealed, { type: "resolveRps" });
    expect(resolved.rpsCards[teamOf(foe)]).not.toBeNull();
    expect(resolved.rngState).not.toBe(rngAfterDeal);
  });

  /* WRPSA's own simultaneity rule: the phase may not move until both playing
     seats have committed, whichever order they commit in. */
  it.each([
    ["the lower seat first", 0],
    ["the higher seat first", 1],
  ] as const)("stays at rpsthrow after one of two humans commits — %s", (_label, firstIdx) => {
    const g0 = startRpsTwo(`RPSORDER${firstIdx}`);
    const [a, b] = rpsSeats(g0);
    const first = firstIdx === 0 ? a : b;
    const second = firstIdx === 0 ? b : a;
    const afterFirst = gameReducer(g0, {
      type: "revealRps",
      p: first,
      uid: g0.hands[first][0].uid,
    });
    expect(afterFirst.phase).toBe("rpsthrow");
    expect(afterFirst.rpsCards[teamOf(first)]).not.toBeNull();
    expect(afterFirst.rpsCards[teamOf(second)]).toBeNull();
    const afterSecond = gameReducer(afterFirst, {
      type: "revealRps",
      p: second,
      uid: afterFirst.hands[second][0].uid,
    });
    expect(afterSecond.phase).toBe("rpsreveal");
    expect(afterSecond.rpsCards[0]).not.toBeNull();
    expect(afterSecond.rpsCards[1]).not.toBeNull();
  });

  it("never enters the swap or declare phase on the way in", () => {
    const seen: string[] = [];
    let g = act(createRun("RPSPHASE"), { type: "startChallenge", id: "rps", seed: "RPSPHASE" });
    seen.push(g.phase);
    while (g.screen === null) {
      const hand = g.hands[ownerSeat(g)];
      const shown = gameReducer(g, { type: "revealRps", p: ownerSeat(g), uid: hand[0].uid });
      seen.push(shown.phase);
      g = advance(shown);
      seen.push(g.phase);
    }
    expect(seen).not.toContain("swap");
    expect(seen).not.toContain("declare");
    expect(new Set(seen)).toEqual(new Set(["rpsthrow", "rpsreveal"]));
  });

  it("drives a whole match through advance and settles rather than looping", () => {
    const { g } = playRps("RPSMATCH", "first");
    expect(g.screen?.kind).toBe("rpsover");
  });

  it("moves the revealed card out of the hand and into the felt's own slot", () => {
    const g = startRps("RPSMOVE");
    const own = ownerSeat(g);
    const mine = g.hands[own][0];
    const s = gameReducer(g, { type: "revealRps", p: own, uid: mine.uid });
    expect(s.rpsCards[ownerTeam(s)]).toEqual(mine);
    expect(s.hands[own].map((c) => c.uid)).not.toContain(mine.uid);
    expect(s.hands[own]).toHaveLength(RPS_HAND - 1);
    expect(s.phase).toBe("rpsreveal");
  });

  it("clears both slots before the next round and leaves both hands empty at the end", () => {
    const { g } = playRps("RPSCLEAR", "first");
    expect(g.rpsRound).toBe(RPS_ROUNDS);
    expect(g.hands[ownerSeat(g)]).toEqual([]);
    expect(g.hands[rpsFoe(g)]).toEqual([]);
  });

  /* The opponent's card is drawn before the player acts, at the start of the
     round — startDeal's own RPS arm and resolveRps's next-round branch — so it
     is a pure function of the seed and the round number, never of what the
     player reveals. Revealing in a different order is the sharpest test of
     that: both runs play all twelve rounds, so the whole sequence is
     comparable rather than a prefix of one. */
  it("draws the opponent's cards identically whatever order the player reveals in", () => {
    const first = playRps("RPSDET", "first");
    const last = playRps("RPSDET", "last");
    expect(first.foeCards).toHaveLength(RPS_ROUNDS);
    expect(first.foeCards).toEqual(last.foeCards);
    /* And the player really did play different cards, or the case is vacuous. */
    expect(first.myCards.map((c) => c.uid)).not.toEqual(last.myCards.map((c) => c.uid));
  });

  it("plays every round, counts only the decided ones, and files the result the arithmetic gives", () => {
    const { g, rounds, ownTeam } = playRps("RPSSCORE", "first");
    if (g.screen?.kind !== "rpsover") throw new Error("unreachable");
    expect(g.rpsRound).toBe(RPS_ROUNDS);
    expect(rounds).toHaveLength(RPS_ROUNDS);
    const won = rounds.filter((r) => r > 0).length;
    const lost = rounds.filter((r) => r < 0).length;
    expect(g.rpsWins[ownTeam]).toBe(won);
    expect(g.rpsWins[1 - ownTeam]).toBe(lost);
    expect(g.rpsWins[0] + g.rpsWins[1]).toBeLessThanOrEqual(RPS_ROUNDS);
    const winner = rpsWinner(g.rpsWins);
    expect(g.screen.winner).toBe(winner);
    expect(g.screen.wins).toEqual(g.rpsWins);
  });

  it("does not stop early once one side cannot be caught", () => {
    /* A hand-built state one round from the end with the match already
       decided: the round is still played, the counter still moves, and only
       then does the result screen open. */
    const base = startRps("RPSNOSTOP");
    const own = ownerSeat(base);
    const g = { ...base, rpsRound: RPS_ROUNDS - 2, rpsWins: [RPS_ROUNDS, 0] as [number, number] };
    const mid = gameReducer(g, { type: "revealRps", p: own, uid: g.hands[own][0].uid });
    expect(mid.screen).toBeNull();
    const after = gameReducer(mid, { type: "resolveRps" });
    expect(after.rpsRound).toBe(RPS_ROUNDS - 1);
    expect(after.screen).toBeNull();
    expect(after.phase).toBe("rpsthrow");
  });

  /* The final round is the one place resolveRps does not open the result
     screen itself — see its own comment. showRpsOver is the second half of
     that same transition, and nextTick is what schedules it, on its own
     longer delay, once resolveRps has left the match decided. */
  describe("the final round waits before the result screen opens", () => {
    const finalRoundReveal = (seed: string) => {
      const base = startRps(seed);
      const own = ownerSeat(base);
      const g = { ...base, rpsRound: RPS_ROUNDS - 1, rpsWins: [3, 3] as [number, number] };
      return gameReducer(g, { type: "revealRps", p: own, uid: g.hands[own][0].uid });
    };

    it("resolveRps settles the match but leaves the screen null and the cards on the felt", () => {
      const revealed = finalRoundReveal("RPSFINAL1");
      const settled = gameReducer(revealed, { type: "resolveRps" });
      expect(settled.rpsRound).toBe(RPS_ROUNDS);
      expect(settled.screen).toBeNull();
      expect(settled.phase).toBe("rpsreveal");
      const ownTeam = ownerTeam(settled);
      expect(settled.rpsCards[ownTeam]).not.toBeNull();
      expect(settled.rpsCards[1 - ownTeam]).not.toBeNull();
    });

    it("nextTick asks for resolveRps before the round is decided, and for showRpsOver once it is", () => {
      const revealed = finalRoundReveal("RPSFINAL2");
      expect(nextTick(revealed)?.action.type).toBe("resolveRps");
      const settled = gameReducer(revealed, { type: "resolveRps" });
      const tick = nextTick(settled);
      expect(tick?.action.type).toBe("showRpsOver");
      /* Longer than the ordinary reveal delay: the player just watched the
         match decide itself and gets a beat to read it before the screen
         covers the felt. */
      expect(tick?.delay).toBeGreaterThan(1400);
    });

    it("showRpsOver opens the screen from the wins resolveRps already settled, and only then", () => {
      const revealed = finalRoundReveal("RPSFINAL3");
      const settled = gameReducer(revealed, { type: "resolveRps" });
      const shown = gameReducer(settled, { type: "showRpsOver" });
      const winner = rpsWinner(settled.rpsWins);
      expect(shown.screen).toEqual({
        kind: "rpsover",
        winner,
        wins: settled.rpsWins,
      });
      expect(nextTick(shown)).toBeNull();
    });

    it("refuses showRpsOver before the match is actually decided", () => {
      const g = startRps("RPSFINAL4");
      const s = gameReducer(g, { type: "showRpsOver" });
      expect(s).toEqual(g);
    });

    it("refuses a second showRpsOver once the screen is already open", () => {
      const revealed = finalRoundReveal("RPSFINAL5");
      const settled = gameReducer(revealed, { type: "resolveRps" });
      const shown = gameReducer(settled, { type: "showRpsOver" });
      const again = gameReducer(shown, { type: "showRpsOver" });
      expect(again).toEqual(shown);
    });
  });

  it("gives a same-throw round to the higher rank rather than tying it", () => {
    const base = startRps("RPSTIE");
    const foeTeam = teamOf(rpsFoe(base));
    const ownTeam = ownerTeam(base);
    /* Two hearts: the same suit is the same throw, and the ♥9 outranks the
       ♥4 — see 2026-09-25-rps-draw-higher-card-wins. The ♥9 sits at the
       run owner's own team slot either way, since foeTeam and ownTeam are
       the two complementary team indices. */
    const cards: GameState["rpsCards"] =
      foeTeam === 0 ? [C("H", 4), C("H", 9)] : [C("H", 9), C("H", 4)];
    const g = { ...base, phase: "rpsreveal" as const, rpsCards: cards };
    const s = gameReducer(g, { type: "resolveRps" });
    expect(s.rpsWins[ownTeam]).toBe(1);
    expect(s.rpsWins[foeTeam]).toBe(0);
    expect(s.rpsRound).toBe(1);
    expect(s.phase).toBe("rpsthrow");
    expect(s.rpsCards[ownTeam]).toBeNull();
  });

  it("refuses a reveal outside the rpsthrow phase", () => {
    const g = { ...startRps("RPSGUARD1"), phase: "play" as const };
    const s = gameReducer(g, {
      type: "revealRps",
      p: ownerSeat(g),
      uid: g.hands[ownerSeat(g)][0].uid,
    });
    expect(s).toEqual(g);
  });

  it("refuses a reveal from a seat that is not human", () => {
    const g = startRps("RPSGUARD2");
    const foe = rpsFoe(g);
    /* Nothing changes at all: the foe's team already carries the card
       startDeal drew for it, and the guard must not let a non-human seat
       overwrite it or move the phase on. */
    const s = gameReducer(g, { type: "revealRps", p: foe, uid: g.hands[foe][0].uid });
    expect(s).toEqual(g);
  });

  /* Reverses 2026-09-19-card-based-rock-paper-scissors's own criterion 7 on
     purpose — see this spec's Prior specs section. A second human at
     rpsSeats(d)'s other chair may reveal too; only a seat outside that pair
     (or a repeat commit) is refused. */
  it("lets the seat rpsFoe is reveal too, when that seat is human and part of rpsSeats", () => {
    const base = startRps("RPSGUARD3");
    const g = { ...base, seats: ["human", "human", "ai", "ai"] as GameState["seats"] };
    const foe = rpsFoe(g);
    const s = gameReducer(g, { type: "revealRps", p: foe, uid: g.hands[foe][0].uid });
    expect(s.rpsCards[teamOf(foe)]).not.toBeNull();
  });

  /* The membership guard, reached for real: the deal only ever hands cards to
     the two seats rpsSeats names, so a third seat's dispatch is refused by the
     uid test long before the membership test unless the fixture gives that
     seat a card of its own. It does — the case that matters is a room whose
     host seated a third player, and teamOf(2) is 0, so without the guard seat
     2's card would land in seat 0's own slot and steal the round from it. */
  it("refuses a reveal from a human seat outside rpsSeats(d)", () => {
    const base = startRpsTwo("RPSGUARDOUT");
    const intruder = C("S", 5);
    const hands = base.hands.map((h, p) => (p === 2 ? [intruder] : h)) as GameState["hands"];
    /* rpsSeats(g) is [0, 1] here — three humans is not the exactly-two the
       pairing needs — so seat 2 is not part of the match even though nothing
       marks it non-human in this hand-built state. */
    const g = {
      ...base,
      seats: ["human", "human", "human", "ai"] as GameState["seats"],
      hands,
    };
    expect(rpsSeats(g)).toEqual([0, 1]);
    expect(teamOf(2)).toBe(teamOf(0));
    const s = gameReducer(g, { type: "revealRps", p: 2, uid: intruder.uid });
    expect(s).toEqual(g);
    /* Spelled out as well as compared whole: this is the assertion that fails
       if the membership guard is deleted. */
    expect(s.rpsCards).toEqual([null, null]);
    expect(s.hands[2]).toEqual([intruder]);
    expect(s.phase).toBe("rpsthrow");
  });

  it("refuses a second reveal once a seat has already revealed", () => {
    const base = startRps("RPSGUARD4");
    const own = ownerSeat(base);
    const g = gameReducer(base, { type: "revealRps", p: own, uid: base.hands[own][0].uid });
    expect(g.phase).toBe("rpsreveal");
    const s = gameReducer(g, { type: "revealRps", p: own, uid: g.hands[own][0].uid });
    expect(s).toEqual(g);
  });

  it("refuses a uid that is not in that seat's hand", () => {
    const g = startRps("RPSGUARD5");
    const own = ownerSeat(g);
    /* A real card of the deal, but the opponent's — identity is uid, so a
       card's face is not what is checked. */
    const theirs = g.hands[rpsFoe(g)][0];
    expect(gameReducer(g, { type: "revealRps", p: own, uid: theirs.uid })).toEqual(g);
    expect(gameReducer(g, { type: "revealRps", p: own, uid: "nosuchuid" })).toEqual(g);
  });

  it("does nothing outside the rpsreveal phase", () => {
    const g = startRps("RPSGUARD6");
    const s = gameReducer(g, { type: "resolveRps" });
    expect(s).toEqual(g);
  });

  /* Single player is untouched — pinned so a regression in the human-gate or
     the phase-flip rewrite would move a literal here rather than pass
     silently. The AI foe's own draw still happens every round exactly as it
     did before this spec, so this golden is byte-identical to what the same
     seed produced before rpsSeats/the both-commit flip existed. */
  it("pins a whole single-human match's final wins, round and rngState for a fixed seed", () => {
    const { g } = playRps("RPSGOLDEN", "first");
    expect(g.rpsWins[0] + g.rpsWins[1]).toBe(RPS_ROUNDS);
    expect(g.rpsWins).toEqual([5, 7]);
    expect(g.rpsRound).toBe(RPS_ROUNDS);
    /* Unmoved: this change draws no extra randomness, so a moved rngState
       here is a bug, not something to re-pin. */
    expect(g.rngState).toBe(-639918860);
  });
});

/* A headless sweep, the same shape balance.ts measurements use: no browser,
   no timer, driven entirely through drive.ts's act/advance. */
describe("Rock-Paper-Scissors, measured over many seeded matches", () => {
  const N = 300;
  const sweep = Array.from({ length: N }, (_, i) => playRps(`RPSSWEEP${i}`, "first"));

  it("settles every match, each playing exactly RPS_ROUNDS rounds", () => {
    for (const { g, rounds } of sweep) {
      expect(g.screen?.kind).toBe("rpsover");
      expect(g.rpsRound).toBe(RPS_ROUNDS);
      expect(rounds).toHaveLength(RPS_ROUNDS);
      expect(g.hands[ownerSeat(g)]).toEqual([]);
      expect(g.hands[rpsFoe(g)]).toEqual([]);
      /* Since 2026-09-25-rps-draw-higher-card-wins the deck's one-of-each-card
         rule means no round can tie: every round goes to one side or the
         other, so the two win counts always sum to the whole match. */
      expect(g.rpsWins[0] + g.rpsWins[1]).toBe(RPS_ROUNDS);
      expect(rounds.every((r) => r !== 0)).toBe(true);
    }
  });

  /* The mode's own termination proof needs no measurement, but the draw does:
     a result the sweep never produced would be a screen nobody can reach. */
  it("produces every one of the three results somewhere in the sweep", () => {
    const results = new Set(
      sweep.map(({ g }) => (g.screen?.kind === "rpsover" ? g.screen.winner : "none")),
    );
    expect(results).toContain(0);
    expect(results).toContain(1);
    expect(results).toContain("draw");
  });

  /* The one measured claim about the opponent: it reveals uniformly over the
     suits it holds, so no suit is over- or under-drawn against the deck's own
     13-in-52. Each suit lands within a fifth of its expected share. */
  it("reveals the opponent's cards uniformly across the four suits", () => {
    const counts: Record<string, number> = { S: 0, H: 0, D: 0, C: 0 };
    let n = 0;
    for (const { foeCards } of sweep) {
      for (const c of foeCards) {
        counts[c.s]++;
        n++;
      }
    }
    expect(n).toBe(N * RPS_ROUNDS);
    for (const s of ["S", "H", "D", "C"]) {
      expect(counts[s]).toBeGreaterThan((n / 4) * 0.8);
      expect(counts[s]).toBeLessThan((n / 4) * 1.2);
    }
  });

  /* Whoever reveals the king of clubs takes that round, over the whole sweep:
     the honour is the mode's one card that cannot be answered. */
  it("gives the round to the king of clubs every time it is revealed", () => {
    let seen = 0;
    for (const { rounds, myCards, foeCards } of sweep) {
      for (let i = 0; i < rounds.length; i++) {
        if (isKingOfClubs(myCards[i])) {
          expect(rounds[i]).toBe(1);
          seen++;
        }
        if (isKingOfClubs(foeCards[i])) {
          expect(rounds[i]).toBe(-1);
          seen++;
        }
      }
    }
    expect(seen).toBeGreaterThan(0);
  });
});

/* Politiikka's Sofia rampage needs a longer trickend linger than the plain
   650ms an unscored trick otherwise gets — see schedule.ts's own comment on
   why. Built directly rather than through withOver's createRun default mode,
   since Politiikka never declares. */
describe("nextTick lingers a Politiikka trickend that Sofia (the ♥Q) is in", () => {
  const trickWith = (challenge: GameState["challenge"], mid: Card) =>
    withOver(createRun("SOFIATIMING"), {
      challenge,
      phase: "trickend",
      screen: null,
      pop: null,
      winSeat: 1,
      trick: [
        { p: 0, card: C("S", 5) },
        { p: 1, card: mid },
        { p: 2, card: C("D", 9) },
        { p: 3, card: C("C", 7) },
      ],
    });

  it("gives a Politiikka trickend with Sofia in the trick the scored-trick 1250ms linger", () => {
    expect(nextTick(trickWith("politiikka", C("H", 12)))?.delay).toBe(1250);
  });

  it("gives an ordinary Politiikka trickend 650ms — a ♥J in her place", () => {
    expect(nextTick(trickWith("politiikka", C("H", 11)))?.delay).toBe(650);
  });

  it("does not lengthen a Traditional Tuppi trickend holding the ♥Q, with pop null", () => {
    expect(nextTick(trickWith("tuppi", C("H", 12)))?.delay).toBe(650);
  });
});

/* ==================== politix ==================== */
describe("Politix", () => {
  type PS = NonNullable<GameState["politix"]>;
  type PC = PS["hands"][0][number];
  let n = 0;
  const pc = (over: Partial<PC>): PC => ({
    uid: `x${++n}`,
    kind: "tactic",
    tactic: "growl",
    group: null,
    ...over,
  });
  const vt = (group: "youth" | "workers" | "farmers") => ({
    uid: `w${++n}`,
    group,
    event: null,
  });
  const base = (over: Partial<PS> = {}, top: Partial<GameState> = {}): GameState => {
    const g = gameReducer(createRun("PXR"), { type: "startChallenge", id: "politix", seed: "PXR" });
    const px = g.politix as PS;
    return {
      ...g,
      phase: "pxturn",
      ...top,
      politix: {
        ...px,
        turn: 0,
        /* Seat 3 sits out; seat 0 is the Right's orator, whatever the lot drew. */
        party: ["right", "centre", "left", null],
        politicians: ["orator", "slippery", "smiler", null],
        ...over,
      },
    };
  };
  const px = (g: GameState) => g.politix as PS;

  it("starts a game with no tuppi hands, the elder human seat, and the mode's own phase", () => {
    const g = gameReducer(createRun("PXS"), { type: "startChallenge", id: "politix", seed: "PXS" });
    expect(g.hands.every((h) => h.length === 0)).toBe(true);
    expect(g.phase).toBe("pxturn");
    expect(g.challenge).toBe("politix");
  });

  it("ignores every action from a seat that is not the one to move, or not human", () => {
    const g = base();
    expect(gameReducer(g, { type: "pxPass", p: 1 })).toBe(g); // ai seat
    const t = base({}, {});
    const other = { ...t, politix: { ...px(t), turn: 2 as const } };
    expect(gameReducer(other, { type: "pxPass", p: 0 })).toBe(other); // not its turn
    expect(gameReducer(g, { type: "aiPolitix", p: 0 })).toBe(g); // human seat
    const notThis = { ...g, challenge: null };
    expect(gameReducer(notThis, { type: "pxPass", p: 0 })).toBe(notThis);
  });

  it("starts with the draw: the starting seat holds seven, the others four, the sitting-out none", () => {
    const g = gameReducer(createRun("PXS"), { type: "startChallenge", id: "politix", seed: "PXS" });
    const p = px(g);
    p.hands.forEach((h, s) => {
      const want = p.party[s] === null ? 0 : s === p.turn ? PX_START_HAND + PX_DRAW : PX_START_HAND;
      expect(h).toHaveLength(want);
    });
  });

  it("draws three for the next seat when a turn ends, two under burnout, and not for the one that ended it", () => {
    const g = base({
      hands: [[pc({})], [], [], []],
      draw: Array.from({ length: 10 }, () => pc({})),
    });
    const after = gameReducer(g, { type: "pxPass", p: 0 });
    expect(px(after).hands[0]).toHaveLength(1);
    expect(px(after).hands[1]).toHaveLength(PX_DRAW);
    expect(px(after).turn).toBe(1);
    expect(px(after).turns).toEqual({ right: 1, centre: 0, left: 0 });
    expect(px(after).last).toMatchObject({ p: 0, what: "pass" });
    const burnt = base({
      hands: [[], [], [], []],
      draw: Array.from({ length: 10 }, () => pc({})),
      burn: [null, pc({ kind: "burnout", tactic: null }), null, null],
    });
    expect(px(gameReducer(burnt, { type: "pxPass", p: 0 })).hands[1]).toHaveLength(PX_BURNOUT_DRAW);
  });

  it("takes what there is when both piles are empty, without throwing", () => {
    const g = base({ hands: [[], [], [], []], draw: [], discard: [] });
    const after = gameReducer(g, { type: "pxPass", p: 0 });
    expect(px(after).hands[1]).toHaveLength(0);
    expect(px(after).turn).toBe(1);
  });

  it("tells a human seat what it drew, and an AI seat nothing", () => {
    const draw = () => Array.from({ length: 10 }, () => pc({}));
    const humans = base(
      { hands: [[], [], [], []], draw: draw() },
      {
        seats: ["human", "human", "ai", "ai"],
      },
    );
    const told = gameReducer(humans, { type: "pxPass", p: 0 });
    expect(told.toast).toMatchObject({ key: "toast.pxDrew", p: 1, vars: { n: PX_DRAW } });
    const ai = gameReducer(base({ hands: [[], [], [], []], draw: draw() }), {
      type: "pxPass",
      p: 0,
    });
    expect(ai.toast?.key).not.toBe("toast.pxDrew");
  });

  it("parks a human past the hand limit in pxdiscard until exactly ten are kept", () => {
    const hand = Array.from({ length: 12 }, () => pc({}));
    const g = base({ hands: [hand, [], [], []], draw: Array.from({ length: 5 }, () => pc({})) });
    let s = gameReducer(g, { type: "pxPass", p: 0 });
    expect(s.phase).toBe("pxdiscard");
    expect(px(s).turn).toBe(0);
    const two = px(s)
      .hands[0].slice(0, 2)
      .map((c) => c.uid);
    const wrong = gameReducer(s, { type: "pxDiscard", p: 0, uids: two.slice(0, 1) });
    expect(wrong).toBe(s);
    expect(gameReducer(s, { type: "pxDiscard", p: 0, uids: [two[0], two[0]] })).toBe(s);
    expect(gameReducer(s, { type: "pxDiscard", p: 0, uids: ["nope", two[1]] })).toBe(s);
    s = gameReducer(s, { type: "pxDiscard", p: 0, uids: two });
    expect(px(s).hands[0]).toHaveLength(10);
    expect(px(s).discard.map((c) => c.uid)).toEqual(expect.arrayContaining(two));
    expect(s.phase).toBe("pxturn");
    expect(px(s).turn).toBe(1);
  });

  it("parks a human in pxdiscard at End turn, not after a specials-only play that leaves eleven", () => {
    const burn = pc({ kind: "burnout", tactic: null });
    const hand = [burn, ...Array.from({ length: 11 }, () => pc({}))];
    let s = gameReducer(base({ hands: [hand, [], [], []] }), {
      type: "pxPlay",
      p: 0,
      group: null,
      tactic: null,
      cards: [],
      specials: [{ uid: burn.uid, target: 1 }],
    });
    expect(px(s).hands[0]).toHaveLength(11);
    expect(s.phase).toBe("pxturn");
    s = gameReducer(s, { type: "pxPass", p: 0 });
    expect(s.phase).toBe("pxdiscard");
    expect(px(s).turn).toBe(0);
    s = gameReducer(s, {
      type: "pxDiscard",
      p: 0,
      uids: [px(s).hands[0][0].uid],
    });
    expect(px(s).turn).toBe(1);
    expect(s.phase).toBe("pxturn");
  });

  describe("the turn after a special-only play", () => {
    const only = (c: PxCard, target: Seat): Action => ({
      type: "pxPlay",
      p: 0,
      group: null,
      tactic: null,
      cards: [],
      specials: [{ uid: c.uid, target }],
    });

    it("keeps the turn, changes no counter and draws nothing, then accepts another special", () => {
      const scandal = pc({ kind: "scandal", tactic: null, group: "youth" });
      const burn = pc({ kind: "burnout", tactic: null });
      const g = base({ hands: [[scandal, burn], [], [], []], draw: [pc({})] });
      const a = gameReducer(g, only(scandal, 1));
      expect(a.phase).toBe("pxturn");
      expect(px(a).turn).toBe(0);
      expect(px(a).turnNo).toBe(px(g).turnNo);
      expect(px(a).turns).toEqual(px(g).turns);
      expect(px(a).playedThisTurn).toBe(true);
      expect(px(a).hands[1]).toHaveLength(0);
      expect(a.rngState).toBe(g.rngState);
      const b = gameReducer(a, only(burn, 2));
      expect(px(b).burn[2]?.uid).toBe(burn.uid);
      expect(px(b).turn).toBe(0);
      expect(px(b).turnNo).toBe(px(g).turnNo);
    });

    it("lets a take follow and end the turn, counting one turn", () => {
      const scandal = pc({ kind: "scandal", tactic: null, group: "youth" });
      const g1 = pc({ tactic: "growl" });
      const g2 = pc({ tactic: "growl" });
      const g = base({
        hands: [[scandal, g1, g2], [], [], []],
        table: [vt("youth"), vt("youth"), vt("youth")],
        voterDeck: [vt("farmers"), vt("farmers")],
        draw: Array.from({ length: 5 }, () => pc({})),
        politicians: ["bulldog", "slippery", "smiler", null],
      });
      const a = gameReducer(g, only(scandal, 1));
      const b = gameReducer(a, {
        type: "pxPlay",
        p: 0,
        group: "youth",
        tactic: "growl",
        cards: [g1.uid, g2.uid],
        specials: [],
      });
      /* A take keeps a human's turn; End turn passes it. */
      expect(px(b).turn).toBe(0);
      expect(px(b).playedThisTurn).toBe(true);
      expect(px(b).last).toMatchObject({ what: "take" });
      const c = gameReducer(b, { type: "pxPass", p: 0 });
      expect(px(c).turn).toBe(1);
      expect(px(c).turns.right).toBe(1);
      expect(px(c).playedThisTurn).toBe(false);
      expect(px(c).last).toMatchObject({ what: "take" });
    });

    it("writes px.last as a play with n accumulating, and End turn leaves it", () => {
      const scandal = pc({ kind: "scandal", tactic: null, group: "youth" });
      const burn = pc({ kind: "burnout", tactic: null });
      const news = pc({ kind: "news", tactic: null });
      const g = base({
        hands: [[scandal, burn, news], [], [], []],
        draw: Array.from({ length: 5 }, () => pc({})),
      });
      const a = gameReducer(g, only(scandal, 1));
      expect(px(a).last).toEqual({ p: 0, what: "play", group: null, n: 1 });
      const b = gameReducer(a, only(burn, 2));
      expect(px(b).last).toEqual({ p: 0, what: "play", group: null, n: 2 });
      const c = gameReducer(b, { type: "pxPass", p: 0 });
      expect(px(c).turn).toBe(1);
      expect(px(c).last).toEqual({ p: 0, what: "play", group: null, n: 2 });
      const plain = gameReducer(g, { type: "pxPass", p: 0 });
      expect(px(plain).last).toEqual({ p: 0, what: "pass", group: null, n: 0 });
    });

    it("refuses Rest once something has been played, and allows it before", () => {
      const scandal = pc({ kind: "scandal", tactic: null, group: "youth" });
      const own = pc({ kind: "burnout", tactic: null });
      const g = base({
        hands: [[scandal], [], [], []],
        burn: [own, null, null, null],
        draw: Array.from({ length: 5 }, () => pc({})),
      });
      const a = gameReducer(g, only(scandal, 1));
      expect(gameReducer(a, { type: "pxRest", p: 0 })).toBe(a);
      const rested = gameReducer(g, { type: "pxRest", p: 0 });
      expect(px(rested).burn[0]).toBeNull();
      expect(px(rested).turn).toBe(1);
      const none = gameReducer(base(), { type: "pxRest", p: 0 });
      expect(none.toast?.key).toBe("toast.pxNoBurnout");
    });

    it("still ends an AI seat's turn on its own special-only play", () => {
      const scandal = pc({ kind: "scandal", tactic: null, group: "youth" });
      const g = base(
        {
          hands: [[], [scandal], [], []],
          turn: 1,
          table: [vt("youth")],
          draw: Array.from({ length: 5 }, () => pc({})),
        },
        {},
      );
      const s = gameReducer(g, { type: "aiPolitix", p: 1 });
      expect(px(s).turn).not.toBe(1);
      expect(px(s).playedThisTurn).toBe(false);
    });
  });

  it("refills the table when an AI seat's take ends its turn", () => {
    const growls = Array.from({ length: 4 }, () => pc({ tactic: "growl" }));
    const g = base(
      {
        hands: [[], growls, [], []],
        turn: 1,
        table: [vt("youth"), vt("workers")],
        voterDeck: [vt("farmers"), vt("farmers")],
        draw: Array.from({ length: 5 }, () => pc({})),
      },
      {},
    );
    const s = gameReducer(g, { type: "aiPolitix", p: 1 });
    expect(px(s).last?.what).toBe("take");
    expect(px(s).turn).not.toBe(1);
    expect(px(s).table).toHaveLength(Math.min(PX_TABLE, px(g).table.length + 2 - px(s).last!.n));
  });

  it("rests only under burnout, which costs the turn and goes to the discard", () => {
    const g = base();
    const refused = gameReducer(g, { type: "pxRest", p: 0 });
    expect(refused.toast?.key).toBe("toast.pxNoBurnout");
    expect(px(refused).turn).toBe(0);
    const b = pc({ kind: "burnout", tactic: null });
    const s = gameReducer(base({ burn: [b, null, null, null] }), { type: "pxRest", p: 0 });
    expect(px(s).burn[0]).toBeNull();
    expect(px(s).discard.map((c) => c.uid)).toContain(b.uid);
    expect(px(s).turn).toBe(1);
  });

  describe("every refusal of a play, reached directly", () => {
    const growl = pc({ tactic: "growl" });
    const coffee = pc({ kind: "coffee", tactic: null });
    const burn = pc({ kind: "burnout", tactic: null });
    const news = pc({ kind: "news", tactic: null });
    const scandal = pc({ kind: "scandal", tactic: null, group: "youth" });
    const hold = () =>
      base({
        hands: [[growl, coffee, burn, news, scandal], [], [], []],
        table: [vt("youth"), vt("workers")],
      });
    const none = { group: null, tactic: null, cards: [], specials: [] };
    it.each([
      ["toast.pxEmpty", { ...none }],
      [
        "toast.pxMixed",
        {
          ...none,
          cards: [growl.uid],
          group: "youth",
          tactic: "growl",
          specials: [{ uid: scandal.uid, target: 1 }],
        },
      ],
      ["toast.pxBadCards", { ...none, cards: ["nope"], group: "youth", tactic: "growl" }],
      ["toast.pxNoTactic", { ...none, cards: [coffee.uid], group: "youth", tactic: "growl" }],
      ["toast.pxNoGroup", { ...none, cards: [growl.uid], group: "hippies", tactic: "growl" }],
      ["toast.pxWeak", { ...none, cards: [growl.uid], group: "workers", tactic: "growl" }],
      ["toast.pxBadBurnout", { ...none, specials: [{ uid: burn.uid, target: 0 }] }],
      ["toast.pxBadBurnout", { ...none, specials: [{ uid: burn.uid, target: 3 }] }],
      ["toast.pxBadScandal", { ...none, specials: [{ uid: scandal.uid, target: 0 }] }],
      ["toast.pxBadScandal", { ...none, specials: [{ uid: scandal.uid, target: 3 }] }],
      ["toast.pxBadNews", { ...none, specials: [{ uid: news.uid, target: 0, remove: "x" }] }],
    ] as const)("%s", (key, play) => {
      const g = hold();
      const s = gameReducer(g, {
        type: "pxPlay",
        p: 0,
        ...play,
        specials: [...play.specials],
      } as never);
      expect(s.toast?.key).toBe(key);
      expect(px(s).turn).toBe(0);
      expect(px(s).hands[0]).toHaveLength(5);
    });
  });

  it("puts a scandal and a burnout in front of an opposing seat, and news removes them", () => {
    const scandal = pc({ kind: "scandal", tactic: null, group: "youth" });
    const burn = pc({ kind: "burnout", tactic: null });
    const news = pc({ kind: "news", tactic: null });
    const s = gameReducer(base({ hands: [[scandal, burn, news], [], [], []] }), {
      type: "pxPlay",
      p: 0,
      group: null,
      tactic: null,
      cards: [],
      specials: [
        { uid: scandal.uid, target: 1 },
        { uid: burn.uid, target: 2 },
      ],
    });
    expect(px(s).scandals[1].map((c) => c.uid)).toEqual([scandal.uid]);
    expect(px(s).burn[2]?.uid).toBe(burn.uid);
    expect(px(s).hands[0].map((c) => c.uid)).toEqual([news.uid]);
    expect(px(s).turn).toBe(0); // a human's specials-only play keeps the turn
    expect(px(s).hands[0]).toHaveLength(1);
    const gone = gameReducer(s, {
      type: "pxPlay",
      p: 0,
      group: null,
      tactic: null,
      cards: [],
      specials: [{ uid: news.uid, target: 0, remove: scandal.uid }],
    });
    expect(px(gone).scandals[1]).toEqual([]);
    expect(px(gone).burn[2]?.uid).toBe(burn.uid);
    expect(px(gone).discard.map((c) => c.uid)).toEqual(
      expect.arrayContaining([news.uid, scandal.uid]),
    );
  });

  it("passes the turn past the sitting-out seat", () => {
    const g = base({ hands: [[], [], [], []], draw: Array.from({ length: 10 }, () => pc({})) });
    const at2 = { ...g, politix: { ...px(g), turn: 2 as const } };
    const withAi = { ...at2, seats: ["human", "human", "human", "ai"] as GameState["seats"] };
    expect(px(gameReducer(withAi, { type: "pxPass", p: 2 })).turn).toBe(0);
  });

  it("takes the affordable voter cards, banks them for the party and refills the table at End turn", () => {
    const g1 = pc({ tactic: "growl" });
    const g2 = pc({ tactic: "growl" });
    const state = base({
      hands: [[g1, g2], [], [], []],
      table: [vt("youth"), vt("youth"), vt("youth")],
      voterDeck: [vt("farmers"), vt("farmers")],
      politicians: ["bulldog", "slippery", "smiler", null], // growl +2
      event: "recession",
    });
    const s = gameReducer(state, {
      type: "pxPlay",
      p: 0,
      group: "youth",
      tactic: "growl",
      cards: [g1.uid, g2.uid],
      specials: [],
    });
    // two cards + skill 2 + recession 1 = 5 against 3: three cards
    expect(px(s).collected.right[3]).toBe(3);
    expect(px(s).table.filter((v) => v.group === "youth")).toHaveLength(0);
    expect(px(s).table.filter((v) => v.group === "farmers")).toHaveLength(0);
    expect(px(s).voterDeck).toHaveLength(2);
    expect(px(s).discard.map((c) => c.uid)).toContain(g1.uid);
    expect(px(s).last).toMatchObject({ p: 0, what: "take", group: "youth", n: 3 });
    expect(px(s).turn).toBe(0);
    const ended = gameReducer(s, { type: "pxPass", p: 0 });
    expect(px(ended).table.filter((v) => v.group === "farmers")).toHaveLength(2);
    expect(px(ended).turn).toBe(1);
  });

  describe("a take spends what it needs and keeps the turn", () => {
    const growls = (k: number) => Array.from({ length: k }, () => pc({ tactic: "growl" }));
    const take = (cards: PC[], group: "youth" | "workers" = "youth"): Action => ({
      type: "pxPlay",
      p: 0,
      group,
      tactic: "growl",
      cards: cards.map((c) => c.uid),
      specials: [],
    });
    const none = { group: null, tactic: null, cards: [] as string[] };

    it("returns the surplus to the hand, tells the seat, and keeps the turn", () => {
      const four = growls(4); // orator growl skill 0: power 4, need 3, one youth: take 1
      const g = base({
        hands: [four, [], [], []],
        table: [vt("youth"), vt("workers")],
        voterDeck: [vt("farmers"), vt("youth")], // no youth is back: the refill waits for End turn
      });
      const s = gameReducer(g, take(four));
      const back = four[3].uid;
      expect(px(s).hands[0].map((c) => c.uid)).toEqual([back]);
      expect(px(s).discard.map((c) => c.uid)).not.toContain(back);
      expect(px(s).discard.map((c) => c.uid)).toEqual(four.slice(0, 3).map((c) => c.uid));
      expect(px(s).collected.right[3]).toBe(1);
      expect(s.toast).toMatchObject({ key: "toast.pxReturned", vars: { n: 1 }, p: 0 });
      expect(s.phase).toBe("pxturn");
      expect([px(s).turn, px(s).turnNo, px(s).turns.right]).toEqual([0, 0, 0]);
      expect(px(s).tookThisTurn).toBe(true);
      expect(s.rngState).toBe(g.rngState);

      const again = gameReducer(s, take([four[3]]));
      expect(again.toast?.key).toBe("toast.pxOneTake");
      expect(px(again).hands[0]).toEqual(px(s).hands[0]);

      const sc = pc({ kind: "scandal", tactic: null, group: "youth" });
      const withSc = {
        ...s,
        politix: { ...px(s), hands: [[sc, four[3]], [], [], []] as PS["hands"] },
      };
      const sp = gameReducer(withSc, {
        type: "pxPlay",
        p: 0,
        ...none,
        specials: [{ uid: sc.uid, target: 1 }],
      });
      expect(px(sp).scandals[1]).toHaveLength(1);
      expect(px(sp).turn).toBe(0);
      expect(px(sp).last).toMatchObject({ what: "take" });

      const done = gameReducer(sp, { type: "pxPass", p: 0 });
      expect(px(done).turns.right).toBe(1);
      expect(px(done).turn).toBe(1);
      expect(px(done).tookThisTurn).toBe(false);
    });

    it("plays a special, then a take, then another special, as separate plays in one turn", () => {
      const three = growls(3);
      const sc = pc({ kind: "scandal", tactic: null, group: "youth" });
      const burn = pc({ kind: "burnout", tactic: null });
      const g = base({
        hands: [[sc, ...three, burn], [], [], []],
        table: [vt("youth"), vt("workers")],
      });
      const a = gameReducer(g, {
        type: "pxPlay",
        p: 0,
        ...none,
        specials: [{ uid: sc.uid, target: 1 }],
      });
      expect([a.phase, px(a).turn]).toEqual(["pxturn", 0]);
      const b = gameReducer(a, take(three));
      expect(px(b).tookThisTurn).toBe(true);
      expect(px(b).turn).toBe(0);
      const c = gameReducer(b, {
        type: "pxPlay",
        p: 0,
        ...none,
        specials: [{ uid: burn.uid, target: 1 }],
      });
      expect(px(c).burn[1]?.uid).toBe(burn.uid);
      expect(px(c).turn).toBe(0);
      expect(px(gameReducer(c, { type: "pxPass", p: 0 })).turn).toBe(1);
    });

    it("ends the game on End turn when the take empties the table", () => {
      const three = growls(3);
      const g = base({ hands: [three, [], [], []], table: [vt("youth")], voterDeck: [] });
      const s = gameReducer(g, take(three));
      expect(s.screen).toBeNull();
      expect(s.phase).toBe("pxturn");
      expect(px(s).turn).toBe(0);
      expect(px(s).tookThisTurn).toBe(true);
      expect(px(s).table).toHaveLength(0);
      expect(gameReducer(s, { type: "pxRest", p: 0 })).toBe(s);
      const ended = gameReducer(s, { type: "pxPass", p: 0 });
      expect(ended.screen?.kind).toBe("politixover");
      if (ended.screen?.kind === "politixover") expect(ended.screen.turns.right).toBe(1);
    });

    it("a special played after the final take cannot change the result", () => {
      const three = growls(3);
      const burn = pc({ kind: "burnout", tactic: null });
      const g = base({
        hands: [[...three, burn], [], [], []],
        table: [vt("youth")],
        voterDeck: [],
      });
      const s = gameReducer(g, take(three));
      const counts = JSON.parse(JSON.stringify(px(s).collected));
      const after = gameReducer(s, {
        type: "pxPlay",
        p: 0,
        group: null,
        tactic: null,
        cards: [],
        specials: [{ uid: burn.uid, target: 1 }],
      } as never);
      expect(after.screen).toBeNull();
      const ended = gameReducer(after, { type: "pxPass", p: 0 });
      expect(ended.screen?.kind).toBe("politixover");
      if (ended.screen?.kind === "politixover") expect(ended.screen.counts).toEqual(counts);
    });

    it("keeps the turn with an empty table while a voter card is still in the deck", () => {
      const three = growls(3);
      const g = base({
        hands: [three, [], [], []],
        table: [vt("youth")],
        voterDeck: [vt("farmers")],
      });
      const s = gameReducer(g, take(three));
      expect(s.screen).toBeNull();
      expect(s.phase).toBe("pxturn");
      expect(px(s).turn).toBe(0);
      expect(px(s).table).toHaveLength(0);
      const ended = gameReducer(s, { type: "pxPass", p: 0 });
      expect(px(ended).table).toHaveLength(1);
      expect(px(ended).turn).toBe(1);
    });

    it("ends the game on End turn when only an event is left in the deck", () => {
      const three = growls(3);
      const ev = { uid: "ev9", group: null, event: "recession" as const };
      const g = base({ hands: [three, [], [], []], table: [vt("youth")], voterDeck: [ev] });
      const s = gameReducer(g, take(three));
      expect(s.screen).toBeNull();
      const ended = gameReducer(s, { type: "pxPass", p: 0 });
      expect(ended.screen?.kind).toBe("politixover");
      expect(px(ended).event).toBe("recession");
    });

    it("refills a gapped table when Rest ends a fresh turn", () => {
      const burn = pc({ kind: "burnout", tactic: null });
      const g = base({
        hands: [[], [], [], []],
        table: [vt("youth")],
        voterDeck: [vt("farmers"), vt("workers")],
        burn: [burn, null, null, null],
      });
      const s = gameReducer(g, { type: "pxRest", p: 0 });
      expect(px(s).table).toHaveLength(3);
    });

    it("refuses Rest after a take", () => {
      const three = growls(3);
      const burn = pc({ kind: "burnout", tactic: null });
      const g = base({
        hands: [three, [], [], []],
        table: [vt("youth"), vt("workers")],
        burn: [burn, null, null, null],
      });
      const s = gameReducer(g, take(three));
      expect(gameReducer(s, { type: "pxRest", p: 0 })).toBe(s);
    });

    it("checks the hand limit at End turn, not after the take", () => {
      const three = growls(3);
      const g = base({
        hands: [[...three, ...growls(8)], [], [], []],
        table: [vt("youth"), vt("workers")],
      });
      const s = gameReducer(g, take(three));
      expect(px(s).hands[0].length).toBe(8);
      const big = {
        ...s,
        politix: {
          ...px(s),
          hands: [[...px(s).hands[0], ...growls(3)], [], [], []] as PS["hands"],
        },
      };
      expect(big.phase).toBe("pxturn");
      expect(gameReducer(big, { type: "pxPass", p: 0 }).phase).toBe("pxdiscard");
    });
  });

  it("refills the table to eight at End turn, an event on the way going to the event slot", () => {
    const g1 = pc({ tactic: "growl" });
    const g2 = pc({ tactic: "growl" });
    const ev = { uid: "ev1", group: null, event: "recession" as const };
    const state = base({
      hands: [[g1, g2], [], [], []],
      table: [
        vt("youth"),
        vt("youth"),
        vt("youth"),
        vt("workers"),
        vt("workers"),
        vt("workers"),
        vt("farmers"),
        vt("farmers"),
      ],
      voterDeck: [vt("farmers"), vt("farmers"), vt("workers"), vt("workers"), ev],
      politicians: ["bulldog", "slippery", "smiler", null],
      event: null,
    });
    const s = gameReducer(state, {
      type: "pxPlay",
      p: 0,
      group: "youth",
      tactic: "growl",
      cards: [g1.uid, g2.uid],
      specials: [],
    });
    expect(px(s).table).toHaveLength(PX_TABLE - px(s).last!.n);
    expect(px(s).event).toBeNull();
    const ended = gameReducer(s, { type: "pxPass", p: 0 });
    expect(px(ended).table).toHaveLength(PX_TABLE);
    expect(px(ended).event).toBe("recession");
    expect(px(ended).table.some((v) => v.uid === "ev1")).toBe(false);
  });

  it("ends the game on End turn after the last voter card leaves, naming the winner", () => {
    const g1 = pc({ tactic: "growl" });
    const state = base({
      hands: [[g1], [], [], []],
      table: [vt("youth")],
      voterDeck: [],
      politicians: ["bulldog", "slippery", "smiler", null],
      collected: {
        right: [1, 0, 0, 0, 0, 0],
        centre: [0, 0, 0, 0, 0, 0],
        left: [0, 0, 0, 0, 0, 0],
      },
    });
    const taken = gameReducer(state, {
      type: "pxPlay",
      p: 0,
      group: "youth",
      tactic: "growl",
      cards: [g1.uid],
      specials: [],
    });
    expect(taken.screen).toBeNull();
    const s = gameReducer(taken, { type: "pxPass", p: 0 });
    expect(s.screen?.kind).toBe("politixover");
    if (s.screen?.kind === "politixover") {
      expect(s.screen.winners).toEqual(["right"]);
      expect(s.screen.turns).toEqual({ right: 1, centre: 0, left: 0 });
      expect(s.screen.parties).toEqual(["right", "centre", "left", null]);
    }
    expect(nextTick(s)).toBeNull();
  });

  const started = (seats: GameState["seats"]) =>
    gameReducer(createRun("PXL"), { type: "startChallenge", id: "politix", seed: "PXL", seats });

  it("sits out the seat after the owner's three, for every seating the lobby can make", () => {
    const three = px(started(["human", "human", "human", "ai"]));
    expect(three.party.map((p) => p === null)).toEqual([false, false, false, true]);
    const shifted = started(["ai", "human", "human", "ai"]);
    expect(px(shifted).party.map((p) => p === null)).toEqual([true, false, false, false]);
    /* The game's seat 3 plays, and the clock schedules it on its turn. */
    const at3 = { ...shifted, politix: { ...px(shifted), turn: 3 as const } };
    expect(nextTick(at3)?.action).toEqual({ type: "aiPolitix", p: 3 });
    for (let mask = 1; mask < 8; mask++) {
      const seats = [0, 1, 2, 3].map((i) =>
        i < 3 && mask & (1 << i) ? "human" : "ai",
      ) as GameState["seats"];
      const g = px(started(seats));
      seats.forEach((k, i) => {
        if (k === "human") expect(g.party[i]).not.toBeNull();
      });
    }
  });

  it("treats partners in a four-player game as one party, never as foes", () => {
    const pairs: Partial<PS> = {
      party: ["right", "centre", "right", "centre"],
      politicians: ["orator", "slippery", "orator", "slippery"],
    };
    const scandal = pc({ kind: "scandal", tactic: null, group: "youth" });
    const burn = pc({ kind: "burnout", tactic: null });
    const news = pc({ kind: "news", tactic: null });
    const hold = base({ ...pairs, hands: [[scandal, burn, news], [], [], []] });
    const none = { group: null, tactic: null, cards: [] as string[] };
    const aim = (uid: string, target: Seat) =>
      gameReducer(hold, { type: "pxPlay", p: 0, ...none, specials: [{ uid, target }] });
    expect(aim(scandal.uid, 2).toast?.key).toBe("toast.pxBadScandal");
    expect(aim(burn.uid, 2).toast?.key).toBe("toast.pxBadBurnout");
    for (const target of [1, 3] as const) {
      expect(px(aim(scandal.uid, target)).scandals[target]).toHaveLength(1);
      expect(px(aim(burn.uid, target)).burn[target]).not.toBeNull();
    }
    /* Yesterday's news may name any seat, a partner's included. */
    const marked = base({
      ...pairs,
      hands: [[news], [], [], []],
      scandals: [[], [], [scandal], []],
    });
    const cleared = gameReducer(marked, {
      type: "pxPlay",
      p: 0,
      ...none,
      specials: [{ uid: news.uid, target: 2, remove: scandal.uid }],
    });
    expect(px(cleared).scandals[2]).toHaveLength(0);

    /* A take by either partner, and either partner's turn, count for the one party. */
    const idx = PX_GROUP_IDS.indexOf("workers");
    const growls = (k: number) =>
      Array.from({ length: 6 }, () => pc({ tactic: "growl" })).slice(0, k);
    const h0 = growls(6);
    const h2 = growls(6);
    const two = base(
      {
        ...pairs,
        hands: [h0, [], h2, []],
        table: [...Array.from({ length: 8 }, () => vt("workers")), vt("youth")],
        voterDeck: [vt("youth")],
      },
      { seats: ["human", "ai", "human", "ai"] },
    );
    const play = (g: GameState, p: Seat, hand: PC[]) =>
      gameReducer(
        gameReducer(g, {
          type: "pxPlay",
          p,
          group: "workers",
          tactic: "growl",
          cards: hand.map((c) => c.uid),
          specials: [],
        }),
        { type: "pxPass", p },
      );
    const a = play(two, 0, h0);
    expect(px(a).collected.right[idx]).toBeGreaterThan(0);
    const seen = px(a).collected.right[idx];
    const turnsAfterFirst = px(a).turns.right;
    const b = play({ ...a, phase: "pxturn", politix: { ...px(a), turn: 2 } }, 2, h2);
    expect(px(b).collected.centre.every((x) => x === 0)).toBe(true);
    expect(px(b).collected.right[idx]).toBeGreaterThan(seen);
    expect(turnsAfterFirst).toBe(1);
    expect(px(b).turns.right).toBe(2);
  });

  it("addresses a refused play to the seat that made it", () => {
    const refused = gameReducer(base(), {
      type: "pxPlay",
      p: 0,
      group: null,
      tactic: null,
      cards: [],
      specials: [],
    });
    expect(refused.toast?.p).toBe(0);
    const noBurn = gameReducer(base(), { type: "pxRest", p: 0 });
    expect(noBurn.toast).toMatchObject({ key: "toast.pxNoBurnout", p: 0 });
  });

  /* Single player is untouched by the lobby work: pxMove decides for the human
     seat too, and the figures are re-pinned for 2026-11-06-politix-side-piles-refill-deck's
     automatic draw, which moved every Politix game. */
  const playPolitix = (seed: string): GameState => {
    let g = advance(gameReducer(createRun(seed), { type: "startChallenge", id: "politix", seed }));
    for (let i = 0; i < 5000 && !g.screen; i++) {
      const seat = g.politix?.turn ?? 0;
      const move = pxMove(g, seat);
      g = advance(gameReducer(g, move));
      /* Mirror the AI: its play ends the turn in one step, a human's does
         not, so press End turn straight after it. */
      if (move.type === "pxPlay" && g.phase === "pxturn" && g.politix?.turn === seat && !g.screen)
        g = advance(gameReducer(g, { type: "pxPass", p: seat }));
    }
    return g;
  };

  it("plays a whole single-human game for a fixed seed to the pinned result", () => {
    const g = playPolitix("PXGOLD");
    expect(g.screen?.kind).toBe("politixover");
    const p = px(g);
    expect(p.turnNo).toBe(24);
    expect(p.collected).toEqual({
      right: [2, 1, 3, 4, 1, 0],
      centre: [3, 0, 2, 3, 3, 4],
      left: [2, 6, 2, 0, 3, 3],
    });
    expect(p.turns).toEqual({ right: 8, centre: 8, left: 8 });
    expect(g.rngState).toBe(-1103298496);
  });
});
