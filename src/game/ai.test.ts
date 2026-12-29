/* What a bot plays in tuppi proper. The first three describes are a player's
   own complaints turned into hands: a table that ducked an ace with the two,
   three and four, that led every ace it held, and that called rami on two aces
   and nothing else.

   A card is chosen by sampling, so each position is asked under several
   generator states and has to be answered the same way under all of them. */
import { describe, expect, it } from "vitest";
import { RAMI_POWER, aiDeclare, chooseAI, chooseSooliReturn, handPower } from "./ai";
import { shuffle, makeRng } from "./rng";
import { card as C, st } from "../test/factories";
import type { Card, ChallengeId, GameState, Mode, Seat, Suit } from "./types";

/* The acting seat; its partner is seat 1. */
const ME: Seat = 3;
const SUIT_LIST: Suit[] = ["S", "H", "D", "C"];
const RANK: Record<string, number> = { A: 14, K: 13, Q: 12, J: 11, T: 10 };

/* "SA74 HQ2" is the ace, seven and four of spades and the queen and two of
   hearts. */
const cards = (text: string): Card[] =>
  text
    .split(" ")
    .filter(Boolean)
    .flatMap((x) => [...x.slice(1)].map((r) => C(x[0] as Suit, RANK[r] ?? Number(r))));
const name = (c: Card) => c.s + ("TJQKA"[c.r - 10] ?? c.r);

type Table = {
  mode: Mode;
  hand: string;
  /* In playing order, ending with the seat to the acting seat's right. */
  trick?: string;
  /* The cards still out; all the rest of the deck when left unsaid. */
  out?: string;
  over?: Partial<GameState>;
};

function table({ mode, hand, trick = "", out, over = {} }: Table): GameState {
  const mine = cards(hand);
  const laid = cards(trick);
  const known = new Set([...mine, ...laid].map((c) => c.id));
  const deck = SUIT_LIST.flatMap((s) => Array.from({ length: 13 }, (_, i) => C(s, i + 2)));
  const rest = out ? cards(out) : deck.filter((c) => !known.has(c.id));
  const hands: GameState["hands"] = [[], [], [], mine];
  for (const q of [0, 1, 2] as Seat[]) {
    const played = q >= ME - laid.length ? 1 : 0;
    hands[q] = rest.splice(0, mine.length - played);
  }
  if (rest.length || hands[2].length + (laid.length ? 1 : 0) !== mine.length)
    throw new Error("the cards do not make a deal");
  return st({
    mode,
    hands,
    trick: laid.map((card, i) => ({ p: (ME - laid.length + i) as Seat, card })),
    ...over,
  });
}

function played(g: GameState): string[] {
  const seen = new Set<string>();
  for (let k = 1; k <= 8; k++) {
    const rng = makeRng(1);
    const before = rng.state;
    seen.add(name(chooseAI({ ...g, rngState: k * 7919 }, ME, rng)));
    expect(rng.state, "rami and nolo draw nothing from the run").toBe(before);
  }
  return [...seen].sort();
}

describe("nolo: a big card on the table is the moment to be rid of one", () => {
  it.each([
    ["the king under an ace, not the two", "SA", "SK42 HA753 D862 C742", "SK"],
    ["the biggest card that still ducks", "SJ", "SKT82 HA753 D86 C742", "ST"],
    ["the ace on the partner's king", "SK S6", "SA72 HJ753 D862 C742", "SA"],
    [
      "the biggest card when the trick is lost to it anyway",
      "S3 S4 S2",
      "SK9 HA753 D8632 C742",
      "SK",
    ],
  ])("throws %s", (_, trick, hand, want) => {
    expect(played(table({ mode: "nolo", trick, hand }))).toEqual([want]);
  });
});

describe("nolo: the lead", () => {
  /* A trick it cannot help taking is best taken while the others still hold
     high cards of the suit to throw on it. */
  it("gets rid of a lone ace at once", () => {
    expect(played(table({ mode: "nolo", hand: "SA HAJ9876 DQ82 C982" }))).toEqual(["SA"]);
  });
});

describe("rami: an ace is a way back in, not an opening lead", () => {
  /* The bots used to open with an ace from every hand that held one. */
  it("rarely opens with an ace it holds", () => {
    const rng = makeRng(20261229);
    let held = 0;
    let led = 0;
    for (let i = 0; i < 60; i++) {
      const deck = shuffle(
        SUIT_LIST.flatMap((s) => Array.from({ length: 13 }, (_, r) => C(s, r + 2))),
        rng,
      );
      const hands = [0, 1, 2, 3].map((q) => deck.slice(q * 13, q * 13 + 13)) as GameState["hands"];
      if (!hands[ME].some((c) => c.r === 14)) continue;
      held++;
      const g = st({ mode: "rami", hands, trick: [], rngState: i, ramTeam: 0, ramSeat: 0 });
      if (chooseAI(g, ME, makeRng(1)).r === 14) led++;
    }
    expect(held).toBeGreaterThan(30);
    expect(led / held).toBeLessThan(0.35);
  });

  it("beats an opponent's king with the ace, and leaves the partner's king alone", () => {
    const hand = "SA3 HA9753 D862 CK42";
    expect(played(table({ mode: "rami", trick: "SK", hand }))).toEqual(["SA"]);
    expect(played(table({ mode: "rami", trick: "SK S2", hand }))).toEqual(["S3"]);
  });

  it("wins as cheaply as it can when last", () => {
    const hand = "SAT4 HA9753 D86 CK42";
    expect(played(table({ mode: "rami", trick: "S5 S8 S9", hand }))).toEqual(["ST"]);
  });

  it("runs a suit nobody can stop", () => {
    const g = table({
      mode: "rami",
      hand: "HAKQ8 S5 D4",
      out: "H32 SAKQJ98 DAKQJ98 CAKQ5",
      over: { tricks: [4, 3] },
    });
    for (const c of played(g)) expect(c[0]).toBe("H");
  });
});

/* Two tricks left and both are needed. The king of whichever suit both
   opponents have run out of has to lie with the partner. */
describe("a bot remembers who has run out of what", () => {
  const both = (s: Suit): Partial<GameState> => ({
    tricks: [6, 5],
    voids: [[s], [], [s], []],
  });
  it.each([
    ["H", "HQ"],
    ["S", "SQ"],
  ] as [Suit, string][])("leads %s when neither opponent holds any", (s, want) => {
    const g = table({ mode: "rami", hand: "SQ HQ", out: "HK SK D2345", over: both(s) });
    expect(played(g)).toEqual([want]);
  });
});

describe("the declaration weighs the whole hand", () => {
  const power = (hand: Card[]) => handPower(st({ hands: [[], [], [], hand] }), ME);
  const declare = (hand: string) => aiDeclare(st({ hands: [[], [], [], cards(hand)] }), ME);

  it("does not call rami on two aces and small cards, however short the suits", () => {
    expect(declare("SA HA D53 CT98765432")).toBe("nolo");
    expect(declare("SA HA DQ CT987654322")).toBe("nolo");
    expect(declare("SAQ HAQ D3 C98765432")).toBe("nolo");
  });

  it("calls it from the limit up, and the last half point can be a nine", () => {
    expect(power(cards("SAQ5 HK93 DA842 C763"))).toBe(RAMI_POWER);
    expect(declare("SAQ5 HK93 DA842 C763")).toBe("rami");
    expect(declare("SAQ5 HK83 DA842 C763")).toBe("nolo");
  });

  it.each([
    ["SA", 3],
    ["SK", 2],
    ["SQ", 1.5],
    ["SJ", 1],
    ["ST", 0.5],
    ["S9", 0.5],
    ["S8", 0],
  ])("counts %s as %d", (one, worth) => {
    const rest = " H234 D234 C234";
    expect(power(cards(one + "32" + rest))).toBe(worth);
  });

  it("takes off half a point for one or two cards in a suit, and one for none", () => {
    expect(power(cards("SAQ5 HK93 DA842 C763"))).toBe(10);
    expect(power(cards("SAQ53 HK93 DA842 C76"))).toBe(9.5);
    expect(power(cards("SAQ53 HK973 DA842 C6"))).toBe(9.5);
    expect(power(cards("SAQ53 HK9763 DA842"))).toBe(9);
  });

  it("gives a long suit nothing beyond its cards", () => {
    expect(power(cards("SA234 H234 D234 C234"))).toBe(3);
    expect(power(cards("SA2345678 H234 D234 C234"))).toBe(3);
  });

  it("lets a wild card stop every suit and a stone card none", () => {
    const three = cards("S234 H234 D234 C23");
    expect(power(three)).toBe(-0.5);
    expect(power([...three, { ...C("S", 5), enh: "wild" }])).toBe(0);
    expect(power([...three, { ...C("C", 5), enh: "stone" }])).toBe(-0.5);
  });
});

describe("the soloist", () => {
  const over: Partial<GameState> = { sooli: true, sooliSeat: ME, sooliOrder: [0, 2, ME] };
  const solo = (hand: string, trick: string, others: string) =>
    st({
      mode: "rami",
      hands: [cards(others), [], [], cards(hand)],
      trick: cards(trick).map((card, i) => ({ p: ([0, 2] as Seat[])[i], card })),
      ...over,
    });

  it("ducks with its biggest card, the ace being the lowest", () => {
    expect(played(solo("S9 S4 SA", "S6 ST", ""))).toEqual(["S9"]);
    expect(played(solo("S9 S4 SA", "S3 S2", ""))).toEqual(["SA"]);
  });

  it("throws the high card with no small one to hide behind", () => {
    expect(played(solo("HK32 DJ", "C6 CT", ""))).toEqual(["DJ"]);
  });

  it("does not count cards: its partner's hand left the table unseen", () => {
    const hand = "H9 DT2";
    expect(played(solo(hand, "S6 ST", "H23456"))).toEqual(played(solo(hand, "S6 ST", "DA3")));
  });

  it("breaks a tie the same way however the hand is laid out", () => {
    expect(played(solo("H9 S9 D9", "C6 CT", ""))).toEqual(played(solo("D9 S9 H9", "C6 CT", "")));
  });
});

/* Nami and Politiikka price the captured cards and were measured on the older
   play, so the tuppi rules must not leak into them. */
describe("the modes that price their cards keep their own play", () => {
  it.each(["nami", "namihard", "politiikka"] as ChallengeId[])("%s leads low", (challenge) => {
    const g = table({ mode: "nolo", hand: "SAT3 HJ954 D864 C976", over: { challenge } });
    expect(played(g)).toEqual(["S3"]);
  });
});

/* Every peer chooses for itself, and a hand's layout is local to a window. */
describe("a bot sees what a card counter sees, and nothing else", () => {
  const spots: Table[] = [
    { mode: "rami", hand: "SA94 HQ973 DT86 CK42" },
    { mode: "nolo", hand: "SA94 HQ973 DT86 CK42" },
    { mode: "rami", hand: "SA94 HQ973 DT86 CK42", trick: "SJ" },
    { mode: "nolo", hand: "SA94 HQ973 DT86 CK42", trick: "H5 HK" },
  ];

  it.each(spots)("plays the same card however the others' cards lie ($mode, $trick)", (spot) => {
    const g = table(spot);
    const sizes = [0, 1, 2].map((q) => g.hands[q].length);
    const pool = shuffle([...g.hands[0], ...g.hands[1], ...g.hands[2]], makeRng(5));
    const hands = [...sizes.map((n) => pool.splice(0, n)), g.hands[3]] as GameState["hands"];
    expect(played({ ...g, hands })).toEqual(played(g));
    expect(chooseAI({ ...g, hands }, ME, makeRng(1)).id).toBe(chooseAI(g, ME, makeRng(1)).id);
  });

  it.each(spots)("plays the same card however its own hand is laid out ($mode, $trick)", (spot) => {
    const g = table(spot);
    const mine = g.hands[ME].slice().reverse();
    const hands = [g.hands[0], g.hands[1], g.hands[2], mine] as GameState["hands"];
    expect(chooseAI({ ...g, hands }, ME, makeRng(1)).id).toBe(chooseAI(g, ME, makeRng(1)).id);
  });
});

/* A stone card holds no rank and no suit, so a trick led with one has no suit
   to follow, and the look-ahead leaves the position to the older rules. */
describe("a position the look-ahead cannot imagine", () => {
  it.each(["rami", "nolo"] as Mode[])("still gets a legal card in %s", (mode) => {
    const g = table({ mode, hand: "SAT3 HJ954 D864 C976", trick: "S5" });
    const stone = { ...g.trick[0].card, enh: "stone" as const };
    /* The older rules see nothing worth beating and play their lowest. */
    expect(played({ ...g, trick: [{ p: 2, card: stone }] })).toEqual(["S3"]);
    const wild = { ...g.hands[ME][5], enh: "wild" as const };
    const hands = [
      ...g.hands.slice(0, 3),
      [wild, ...g.hands[ME].slice(0, 5)],
    ] as GameState["hands"];
    expect(hands[ME]).toContain(chooseAI({ ...g, hands }, ME, makeRng(1)));
  });

  /* The look-ahead leads low from this hand; the older rules lead the ace. */
  it.each(["wild", "stone"] as const)("leaves a hand with a %s card to the older rules", (enh) => {
    const g = table({ mode: "rami", hand: "SAT3 HJ954 D864 C976" });
    const mine = g.hands[ME].map((c) => (c.s === "D" && c.r === 4 ? { ...c, enh } : c));
    const hands = [g.hands[0], g.hands[1], g.hands[2], mine] as GameState["hands"];
    expect(played(g)).not.toEqual(["SA"]);
    expect(played({ ...g, hands })).toEqual(["SA"]);
  });

  /* Three seats that may not hold a heart, and hearts left to hold. */
  it("still gets a legal card when no deal fits what the seats have shown", () => {
    const voids: GameState["voids"] = [["H"], ["H"], ["H"], []];
    const g = table({ mode: "rami", hand: "SAT3 HJ954 D864 C976", over: { voids } });
    expect(g.hands[ME]).toContain(chooseAI(g, ME, makeRng(1)));
  });

  /* The slack a sooli's defenders keep is a draw from the run's generator. */
  it("leaves a sooli's defender to the older rules", () => {
    const over: Partial<GameState> = { sooli: true, sooliSeat: 0, sooliOrder: [1, 3, 0] };
    const g = table({ mode: "rami", hand: "SAT3 HJ954 D864 C976", over });
    const hands = [g.hands[0], g.hands[1], [], g.hands[ME]] as GameState["hands"];
    const rng = makeRng(1);
    const before = rng.state;
    chooseAI({ ...g, hands }, ME, rng);
    expect(rng.state).not.toBe(before);
  });

  /* A duplicate from the tuppipakka, wherever it is, makes one place in the
     pack hold two cards. */
  it("still gets a legal card when the same card is in the deal twice", () => {
    const g = table({ mode: "rami", hand: "SAT3 HJ954 D864 C976" });
    const hands = [...g.hands] as GameState["hands"];
    hands[0] = [C("H", 11), ...hands[0].slice(1)];
    expect(played({ ...g, hands })).toEqual(["SA"]);
  });
});

/* Three cards from the end the deal is small enough to work out by hand, and
   each of these is a card that counting tricks alone would not choose. */
describe("what a deal is worth decides, not how many tricks it takes", () => {
  type End = [mode: Mode, hand: string, out: string, tricks: GameState["tricks"]];
  it.each([
    ["the table in nolo", ["nolo", "S5 CA S3", "C3 C9 CT S8 HK DT H4 CK D5", [5, 5]], "CA"],
    ["a robbery in rami", ["rami", "S2 SQ H8", "S9 H9 S5 H3 SK D7 S4 S6 S8", [6, 4]], "SQ"],
    [
      "what the other pair gets",
      ["nolo", "D4 DQ CQ HQ D3", "H2 CK C6 CT SQ DK H8 SA DT C5 DA C7 C4 S5 S4", [2, 6]],
      "CQ",
    ],
  ] as Array<[string, End, string]>)("counts %s", (_, [mode, hand, out, tricks], want) => {
    const over: Partial<GameState> = { tricks, ramTeam: 0, ramSeat: 0 };
    expect(played(table({ mode, hand, out, over }))).toEqual([want]);
  });
});

describe("cards that touch", () => {
  it("follows with the lowest of them in rami", () => {
    const g = table({ mode: "rami", trick: "S5 S8 S9", hand: "SJT4 HA9753 D86 CK42" });
    expect(played(g)).toEqual(["ST"]);
  });

  it("does not count two cards as touching around the card to beat", () => {
    const g = table({ mode: "nolo", trick: "ST", hand: "SJ9 HA753 D8642 C742" });
    expect(played(g)).toEqual(["S9"]);
  });
});

describe("a stone card", () => {
  const stone = (s: Suit, r: number) => C(s, r, "stone");
  const soloist = (hand: Card[], trick: Card[]) =>
    st({
      mode: "rami",
      sooli: true,
      sooliSeat: ME,
      sooliOrder: [0, 2, ME],
      hands: [[], [], [], hand],
      trick: trick.map((card, i) => ({ p: ([0, 2] as Seat[])[i], card })),
    });
  const seven = stone("D", 7);
  const hand = [C("S", 13), seven];

  it("is worth nothing to a rami", () => {
    const power = (hand: Card[]) => handPower(st({ hands: [[], [], [], hand] }), ME);
    expect(power([stone("S", 14), C("H", 14)])).toBe(power([C("H", 14)]));
  });

  it("is the first a partner gives a soloist", () => {
    const king = stone("S", 13);
    expect(chooseSooliReturn(st({ hands: [[C("S", 14), king], [], [], []] }), 0)).toBe(king);
  });

  it.each([
    ["when every card that follows would take the trick", cards("S3 S2")],
    ["under two stone leads", [stone("C", 13), stone("H", 13)]],
  ])("saves the soloist %s", (_, trick) => {
    expect(chooseAI(soloist(hand, trick), ME, makeRng(1))).toBe(seven);
  });

  it("is kept when the soloist may throw anything", () => {
    expect(chooseAI(soloist(hand, cards("C6 CT")), ME, makeRng(1))).toBe(hand[0]);
  });
});
