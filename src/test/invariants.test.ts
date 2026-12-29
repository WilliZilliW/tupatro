/* The boundaries that no single file shows. These keep the core testable
   without a browser and the timers in one place. */
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

import { PX_TABLE } from "../game/constants";

const ROOT = join(import.meta.dirname, "..", "..");
const SRC = join(ROOT, "src");

function filesUnder(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) filesUnder(p, out);
    else if (/\.tsx?$/.test(e.name)) out.push(p);
  }
  return out;
}

const ALL = filesUnder(SRC);
const APP = ALL.filter((f) => !/\.test\.tsx?$/.test(f) && !f.includes(`${"/"}test${"/"}`));
const read = (f: string) => readFileSync(f, "utf8");
const rel = (f: string) => relative(ROOT, f).split("\\").join("/");
const stripComments = (body: string) =>
  body.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");

/* The pure core: takes state as a parameter, knows neither React nor the DOM.
   This is the boundary that lets the rule tests run without a browser. */
const PURE_CORE = [
  "src/game/cards.ts",
  "src/game/constants.ts",
  "src/game/content.ts",
  "src/game/rng.ts",
  "src/game/economy.ts",
  "src/game/rules.ts",
  "src/game/scoring.ts",
  "src/game/laydown.ts",
  "src/game/race.ts",
  "src/game/points.ts",
  "src/game/nami.ts",
  "src/game/rps.ts",
  "src/game/politix.ts",
  "src/game/politics.ts",
  "src/game/puolue.ts",
  "src/game/ai.ts",
  "src/game/lookahead.ts",
  "src/game/shop.ts",
  "src/game/schedule.ts",
  "src/game/save.ts",
  "src/game/scores.ts",
  "src/game/types.ts",
  "src/game/actions.ts",
];

describe("the pure core", () => {
  it.each(PURE_CORE)("%s touches no DOM and no React", (f) => {
    const body = read(join(ROOT, f));
    expect(body).not.toMatch(/\bdocument\.|\bwindow\.|\blocalStorage\b/);
    expect(body).not.toMatch(/from "react/);
  });

  it.each(PURE_CORE)("%s does not import the store or the UI", (f) => {
    const body = read(join(ROOT, f));
    expect(body).not.toMatch(/from "\.\.?\/(hooks|components)/);
    expect(body).not.toMatch(/from "\.\/reducer"/);
  });

  it("keeps i18n out of the game logic", () => {
    /* Scoring returns a key rather than a finished sentence, so the core
       need not know any languages. */
    for (const f of filesUnder(join(SRC, "game"))) {
      if (/\.test\.tsx?$/.test(f)) continue;
      expect(read(f), `${rel(f)} imports i18n`).not.toMatch(/from "\.\.\/i18n/);
    }
  });

  /* ==================== one challenge is not every challenge ====================
     Every `if (d.challenge)` in the reducer was written when there was one
     alternate rule set, and each meant "rummikub". With two, two of them would
     silently give a race deal a forced rami with no declaration and turn its
     thirteenth trick into a laydown. Each tests the id now, and this is what
     stops the truthiness test coming back — including on whatever third mode
     arrives next.

     Only the reducer: `GameContext.tsx`'s no-write guard, `Menu.tsx`'s Leave
     button and `Rail.tsx`'s page list are correct for *any* challenge, and
     narrowing those to an id would be the same mistake in reverse. */
  it("tests the challenge's id in the reducer, never the field for truth", () => {
    const body = stripComments(read(join(ROOT, "src/game/reducer.ts")));
    const bare = [...body.matchAll(/\bd\.challenge\s*(\)|\?|&&)/g)].map((m) => m[0]);
    expect(bare).toEqual([]);
    /* And the branches are actually there: a reducer that stopped reading the
       field at all would pass the check above vacuously. */
    expect(body.match(/d\.challenge === "/g)?.length ?? 0).toBeGreaterThan(3);
  });

  it("keeps the game layer free of component imports", () => {
    for (const f of filesUnder(join(SRC, "game"))) {
      if (/\.test\.tsx?$/.test(f)) continue;
      expect(read(f), `${rel(f)} imports a component`).not.toMatch(/from "\.\.\/components/);
    }
  });
});

/* ==================== the transport ====================
   The relay knows the game; the game must not know the relay. Everything
   under src/net/ is reachable from a component and from the hooks, and from
   nowhere inside the pure core — a rule of tuppi that depended on whether a
   peer was connected would be a rule that differed between peers.

   The other half is the same shape as storage.ts: one file may name
   RTCPeerConnection, so a second door cannot open quietly. */
describe("the transport", () => {
  const NET_PURE = [
    "src/net/protocol.ts",
    "src/net/session.ts",
    "src/net/signal.ts",
    "src/net/qr.ts",
    "src/net/seating.ts",
  ];

  it("is not imported by the game layer", () => {
    for (const f of filesUnder(join(SRC, "game"))) {
      if (/\.test\.tsx?$/.test(f)) continue;
      expect(read(f), `${rel(f)} imports the transport`).not.toMatch(/from "\.\.\/net/);
    }
  });

  it("creates an RTCPeerConnection in exactly one module", () => {
    const sites = APP.filter((f) => /RTCPeerConnection/.test(read(f)));
    expect(sites.map(rel)).toEqual(["src/net/rtc.ts"]);
  });

  /* The room route's door, and the same rule: Trystero owns a peer mesh and a
     relay socket, so a second importer would be a second transport nobody
     could see from the lobby. */
  it("imports trystero in exactly one module", () => {
    const sites = APP.filter((f) => /from "trystero"/.test(read(f)));
    expect(sites.map(rel)).toEqual(["src/net/room.ts"]);
  });

  it.each(NET_PURE)("%s needs no browser", (f) => {
    /* These five are the reason a whole blind can be played over the relay in
       a unit test, and a room's seating checked with no room at all: no DOM,
       no React, no timers of their own.

       Comments are stripped first: an English sentence ending in "the window."
       is not a DOM access, and the prose here says "window" constantly. */
    const body = stripComments(read(join(ROOT, f)));
    expect(body).not.toMatch(/\bdocument\.|\bwindow\.|\blocalStorage\b/);
    expect(body).not.toMatch(/from "react/);
    expect(body).not.toMatch(/setTimeout|setInterval/);
  });

  it("finds those five files at all", () => {
    /* A renamed module would make the sweep above vacuous. */
    for (const f of NET_PURE) expect(() => read(join(ROOT, f))).not.toThrow();
  });
});

/* Persistence has one door on the game side, so a component cannot start
   writing storage of its own. src/i18n/index.ts is the other, unrelated site:
   it holds the locale preference, which is not part of a run and is not moved
   here. */
describe("persistence", () => {
  it("touches localStorage from storage.ts alone", () => {
    /* components/ is scanned too: the end screens read the scoreboard, and
       they read it through storage.ts like everything else. */
    const sites = APP.filter(
      (f) => /\/(game|hooks|components)\//.test(rel(f)) && /localStorage/.test(read(f)),
    );
    expect(sites.map(rel)).toEqual(["src/game/storage.ts"]);
  });

  it("removes a key from clearRun and clearChallengeRun alone, and only the runs'", () => {
    /* The scoreboard and the three challenge boards are second keys on
       purpose: a run that ends clears its own snapshot and leaves its board.
       A stray removeItem is how that promise would break. */
    const sites = APP.filter((f) => /removeItem\(/.test(read(f)));
    expect(sites.map(rel)).toEqual(["src/game/storage.ts"]);
    const body = stripComments(read(join(ROOT, "src/game/storage.ts")));
    /* Any argument, not just an identifier: an inlined "tupatro-scores-v1"
       slipped straight past a \w+ capture, which then saw no call at all and
       compared an empty list against nothing. The count check below is what
       makes the capture's blindness impossible to repeat. One level of nested
       parens is tolerated too, now that challengeRunKey(id) is an argument in
       its own right — a plain [^)]* would stop at that inner ')' and truncate
       the capture. */
    const calls = [...body.matchAll(/removeItem\(\s*((?:[^()]|\([^()]*\))*)\)/g)].map((m) =>
      m[1].trim(),
    );
    expect(calls).toHaveLength((body.match(/removeItem\(/g) ?? []).length);
    expect(calls).toEqual(["RUN_KEY", "challengeRunKey(id)"]);
    expect(body).toMatch(/export function clearRun[\s\S]*?removeItem\(RUN_KEY\)/);
  });
});

/* Two fixed counts, not one: where `leaveChallenge` is dispatched, and where a
   session is hung up. A grep rather than a click, because a dead dispatch no
   button reaches is still drift.

   `leaveChallenge` has four sites now — a challenge's own three result
   screens (Tuppi-Rummikub's, a match's, and Rock-Paper-Scissors' own) and the
   single-player screen's Continue, for a *parked* run — and the second `it`
   below holds `net.hangUp`'s own count, which grew from one site to five with
   the shared table and the two result screens, to a sixth the door itself,
   and now to a seventh with RpsOver's own defensive copy (a live session can
   never actually reach it, since this mode is single-player only, but two
   result screens that disagreed about what their identical button does would
   be worse). Its comment explains why each of those seven is not a second way
   of doing the same thing.

   The single-player screen is the fourth `leaveChallenge` site, and it is not
   a second way of doing the same thing: its Continue is the only route back to
   a *parked* run before the challenge has produced a result, and without it
   the only offer to a player mid-challenge was a new run, which destroys the
   one they came for. */
describe("the ways out", () => {
  it("dispatches leaveChallenge from the two result screens and single player alone", () => {
    const sites = APP.filter(
      (f) => /\/components\//.test(rel(f)) && /type: "leaveChallenge"/.test(stripComments(read(f))),
    );
    expect(sites.map(rel).sort()).toEqual([
      "src/components/screens/ChallengeOver.tsx",
      "src/components/screens/PolitixOver.tsx",
      "src/components/screens/RaceOver.tsx",
      "src/components/screens/RpsOver.tsx",
      "src/components/screens/SinglePlayer.tsx",
    ]);
  });

  /* resumeGame's only sender. It restores this window's own localStorage, a
     different game on every peer, so it could never be broadcast — and unlike
     leaveChallenge it does not have to hang a session up itself, because it
     cannot be reached inside one at all: the start menu's Single player door
     hangs the session up through the "hangup" modal's confirm before the
     single-player screen opens, so this window has already stopped being a
     peer by the time it can reach Continue. This list is what makes that
     door's confirmation load-bearing rather than cosmetic. */
  it("dispatches resumeGame from the single-player screen alone", () => {
    const sites = APP.filter(
      (f) => /\/components\//.test(rel(f)) && /type: "resumeGame"/.test(stripComments(read(f))),
    );
    expect(sites.map(rel)).toEqual(["src/components/screens/SinglePlayer.tsx"]);
  });

  /* Six sites now, and none of them is a second way of doing the same thing.
     Leaving a room for the code swap *is* hanging up, because a room session
     is live from the moment it is opened or entered; the banner's is the
     shared table's only way off the table, since its rail draws no New game
     button and its screens no Continue; and the door was, until this file,
     the only place a player went to end a session on purpose without also
     naming what it would cost.

     The three result screens are the ones that own the hang-up rather than
     offer it: `leaveChallenge` is `local`, so the parked run it restores is
     this window's own and nothing about it can be broadcast — a window that
     went back to its own roguelike while still sequencing would number its
     own run's ticks into a match the others are still playing. `RpsOver.tsx`
     can never actually reach a live session — Rock-Paper-Scissors is single-
     player only — so its copy is defence in depth, the same reason
     `ChallengeOver.tsx`'s is: two result screens disagreeing about what their
     identical button does is the worse outcome. `SinglePlayer.tsx` is the
     fourth `leaveChallenge` site and deliberately *not* an eighth site here:
     it holds no session state at all, and by the time Continue is reachable
     the door's own confirmation has already ended the session.

     `HangUpConfirm.tsx` is the door's own: this comment used to predict it as
     "a sixth site is either that door opening, or the two-click route coming
     back" — the door's own greyed-out button fired no click at all, so the
     question this file asks could only be asked from a dialog raised behind
     it, and that dialog is what calls `net.hangUp`. */
  it("hangs up from the door, the room, the table's banner and the four result screens", () => {
    const sites = APP.filter(
      (f) => /\/components\//.test(rel(f)) && /net\.hangUp/.test(stripComments(read(f))),
    );
    expect(sites.map(rel).sort()).toEqual([
      "src/components/net/NetBanner.tsx",
      "src/components/screens/ChallengeOver.tsx",
      "src/components/screens/HangUpConfirm.tsx",
      "src/components/screens/Lobby.tsx",
      "src/components/screens/PolitixOver.tsx",
      "src/components/screens/RaceOver.tsx",
      "src/components/screens/RpsOver.tsx",
    ]);
  });
});

/* One choke point for timers: the effect's cleanup cancels the timer when the
   step changes, so cancellation is not a separate concern. A second call site
   would mean a timer nothing cancels. */
describe("timers", () => {
  const sites = APP.filter((f) => /setTimeout\(/.test(read(f)));

  it("calls setTimeout from exactly one module", () => {
    expect(sites.map(rel)).toEqual(["src/hooks/useGameLoop.ts"]);
  });

  it("and that module cleans up after itself", () => {
    const body = read(join(ROOT, "src/hooks/useGameLoop.ts"));
    expect((body.match(/window\.setTimeout\(/g) ?? []).length).toBe(
      (body.match(/window\.clearTimeout\(/g) ?? []).length,
    );
  });
});

/* All randomness in the game logic goes through the seeded generator, so the
   same seed replays the same run. makeSeed is the one exception. */
describe("randomness", () => {
  it("uses Math.random in exactly one place", () => {
    const sites = APP.filter((f) => /Math\.random/.test(read(f)));
    expect(sites.map(rel)).toEqual(["src/game/rng.ts"]);
  });

  it("and only to draw a new seed", () => {
    const body = stripComments(read(join(ROOT, "src/game/rng.ts")));
    expect(body).toMatch(/export function makeSeed[\s\S]*?Math\.random/);
    expect((body.match(/Math\.random/g) ?? []).length).toBe(1);
  });

  it("does not consume randomness while rendering", () => {
    for (const f of APP.filter((f) => f.includes(`${"/"}components${"/"}`)))
      expect(read(f), `${rel(f)} draws randomness while rendering`).not.toMatch(
        /makeRng|\.next\(\)|Math\.random/,
      );
  });
});

/* The hand's raise is transform-only on purpose. #app gives the felt row
   minmax(0,1fr), so anything that grows .handrow takes height straight off the
   felt and the table jumps while the player is only looking at a card.
   filesUnder walks .ts/.tsx, so the stylesheet is read by path. */
describe("the hand card raise", () => {
  /* Properties that cannot reflow a sibling or a parent. */
  const SAFE = new Set([
    "transform",
    "transform-origin",
    "z-index",
    "box-shadow",
    "filter",
    "opacity",
    "outline",
    "cursor",
    "transition",
    "animation",
    "will-change",
  ]);
  const css = read(join(ROOT, "src/index.css")).replace(/\/\*[\s\S]*?\*\//g, "");
  /* [^{}] never crosses a brace, so an @media wrapper is skipped and the rules
     inside it are matched on their own. */
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
    sel: m[1].trim(),
    decls: m[2],
  }));
  const raises = rules.filter(
    (r) => r.sel.includes(".hcard") && /:hover|:focus-visible|\.dragging/.test(r.sel),
  );

  it("finds the raise rules at all", () => {
    /* A vacuous pass would be worse than no test: the hover, the keyboard
       focus and the drag are three separate rules today. */
    expect(raises.length).toBeGreaterThan(1);
  });

  it.each(raises.map((r) => [r.sel, r.decls]))(
    "%s declares nothing that reflows",
    (_sel, decls) => {
      const props = decls
        .split(";")
        .map((d) => d.split(":")[0].trim().toLowerCase())
        .filter(Boolean);
      expect(props.length).toBeGreaterThan(0);
      expect(props.filter((pr) => !SAFE.has(pr))).toEqual([]);
    },
  );

  /* Reuses the same parse: four suits, four colours. A palette that pairs two
     suits back together (or a rule that goes missing) fails here rather than
     in the browser. */
  it("gives each of the four suits a distinct colour", () => {
    const root = rules.find((r) => r.sel === ":root");
    expect(root).toBeDefined();
    const vars = new Map(
      [...root!.decls.matchAll(/--([\w-]+):\s*([^;]+);?/g)].map((m) => [m[1], m[2].trim()]),
    );
    const colours = (["S", "H", "D", "C"] as const).map((s) => {
      const rule = rules.find((r) => r.sel === `.card.s-${s}`);
      expect(rule, `.card.s-${s} exists`).toBeDefined();
      const varName = /color:\s*var\(--([\w-]+)\)/.exec(rule!.decls)?.[1];
      expect(varName, `.card.s-${s} sets color from a variable`).toBeTruthy();
      const value = vars.get(varName!);
      expect(value, `--${varName} is declared in :root`).toBeDefined();
      return value;
    });
    expect(new Set(colours).size).toBe(4);
  });

  /* Traditional Tuppi and the Tuppi Race are dealt from a physical deck: two
     colours, not four. A traditional ♦ reuses ♥'s hex and a traditional ♣
     reuses ♠'s, so the two-colour deck never gains a third colour by way of
     a stray new token. */
  it("gives the traditional deck exactly two colours, paired with hearts and spades", () => {
    const root = rules.find((r) => r.sel === ":root");
    expect(root).toBeDefined();
    const vars = new Map(
      [...root!.decls.matchAll(/--([\w-]+):\s*([^;]+);?/g)].map((m) => [m[1], m[2].trim()]),
    );
    const colourOf = (sel: string) => {
      const rule = rules.find((r) => r.sel === sel);
      expect(rule, `${sel} exists`).toBeDefined();
      const varName = /color:\s*var\(--([\w-]+)\)/.exec(rule!.decls)?.[1];
      expect(varName, `${sel} sets color from a variable`).toBeTruthy();
      const value = vars.get(varName!);
      expect(value, `--${varName} is declared in :root`).toBeDefined();
      return value;
    };
    const spades = colourOf(".card.s-S");
    const hearts = colourOf(".card.s-H");
    const tradD = colourOf(".card.trad.s-D");
    const tradC = colourOf(".card.trad.s-C");
    expect(new Set([spades, hearts, tradD, tradC]).size).toBe(2);
    expect(tradD).toBe(hearts);
    expect(tradC).toBe(spades);
  });
});

/* Politix's four aspects: one token each, four different colours, never a
   suit's, and every .pxt-<aspect> rule reads its own token and no other. */
describe("Politix's four aspects have four distinct colours", () => {
  const css = read(join(ROOT, "src/index.css")).replace(/\/\*[\s\S]*?\*\//g, "");
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
    sel: m[1].trim(),
    decls: m[2],
  }));
  const root = rules.find((r) => r.sel === ":root");
  const vars = new Map(
    [...(root?.decls ?? "").matchAll(/--([\w-]+):\s*([^;]+);?/g)].map((m) => [m[1], m[2].trim()]),
  );
  const ASPECTS = ["argue", "evade", "charm", "growl"] as const;

  it("declares four tokens with four distinct values, none a suit colour", () => {
    const values = ASPECTS.map((a) => vars.get(`px-${a}`));
    for (const v of values) expect(v).toBeDefined();
    expect(new Set(values).size).toBe(4);
    const suits = ["s", "h", "d", "c"].map((x) => vars.get(`suit-${x}`));
    for (const v of values) expect(suits).not.toContain(v);
  });

  it.each(ASPECTS)(".pxt-%s reads its own token and no other aspect's", (a) => {
    const rule = rules.find((r) => r.sel === `.pxt-${a}`);
    expect(rule).toBeDefined();
    expect(rule!.decls).toContain(`--px-${a})`);
    for (const other of ASPECTS.filter((o) => o !== a))
      expect(rule!.decls).not.toContain(`--px-${other}`);
  });

  it("paints coffee with all four aspects", () => {
    const decls = rules
      .filter((r) => r.sel === ".pxk-coffee")
      .map((r) => r.decls)
      .join(";");
    for (const a of ASPECTS) expect(decls).toContain(`--px-${a}`);
  });
});

/* Sofia's rampage, the RPS explosion and reduced motion. [^{}] cannot tell a
   rule inside a @media block from one outside it, so this reuses the same
   parse but extracts the reduced-motion block's own substring first, by
   brace counting rather than a non-greedy regex (which cannot express "the
   matching close brace" once the block holds more than one rule). */
describe("reduced motion covers Sofia's rampage and her RPS explosion", () => {
  const css = read(join(ROOT, "src/index.css")).replace(/\/\*[\s\S]*?\*\//g, "");
  const parse = (text: string) =>
    [...text.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim(), decls: m[2] }));

  /* Every "@media (prefers-reduced-motion:reduce){...}" block, found by
     counting braces from its opening one rather than assuming there is
     exactly one rule inside — both the block's inner text (to check what it
     turns off) and its full text with the wrapper (to strip out of the
     stylesheet, for what is left running outside it). */
  const reducedMotionInner: string[] = [];
  const reducedMotionWhole: string[] = [];
  const marker = "@media (prefers-reduced-motion:reduce)";
  for (let i = css.indexOf(marker); i !== -1; i = css.indexOf(marker, i + marker.length)) {
    const open = css.indexOf("{", i + marker.length);
    let depth = 1;
    let j = open + 1;
    while (depth > 0 && j < css.length) {
      if (css[j] === "{") depth++;
      else if (css[j] === "}") depth--;
      j++;
    }
    reducedMotionInner.push(css.slice(open + 1, j - 1));
    reducedMotionWhole.push(css.slice(i, j));
  }
  const reducedRules = reducedMotionInner.flatMap(parse);
  const cssOutsideReducedMotion = reducedMotionWhole.reduce(
    (text, block) => text.replace(block, ""),
    css,
  );

  it("finds at least one reduced-motion block", () => {
    expect(reducedMotionInner.length).toBeGreaterThan(0);
  });

  it.each([
    ".sofiarampage",
    ".sofiahit",
    ".rpshair",
    ".rpsshard",
    ".sofiaquake",
    ".rpsflash",
    ".rpsshock",
  ])("has a reduced-motion rule naming %s", (needle) => {
    expect(reducedRules.some((r) => r.sel.includes(needle))).toBe(true);
  });

  /* Every @keyframes this spec introduced is referenced by an ordinary rule
     outside the reduced-motion block — the block itself turns those
     animations off rather than replacing them, so a name that only ever
     appeared inside it would mean the feature never actually animates. */
  it.each([
    "sofiarampage",
    "sofiahit",
    "rpshair",
    "rpsshard",
    "rpsexplode",
    "sofiaquake",
    "rpsflash",
    "rpsshock",
  ])("keyframes %s is referenced by a rule outside the reduced-motion block", (name) => {
    expect(new RegExp(`\\banimation:\\s*${name}\\b`).test(cssOutsideReducedMotion)).toBe(true);
  });
});

/* The 16 RPS explosion shards each fly on their own fixed path
   (2026-09-25-sofia-explosion-screen-shake), and at least one of them
   travels 80px or more — "the fragments fly far". Parsed the same way the
   reduced-motion describe above parses index.css: comments stripped, then
   the same `([^{}]+)\{([^{}]*)\}` rule split. Rendering may consume no
   randomness, so the directions have to be fixed in CSS rather than drawn —
   this is the test that would fail if a future change moved them back into
   a component. */
describe("the RPS explosion's 16 shards fly on distinct, far-flying paths", () => {
  const css = read(join(ROOT, "src/index.css")).replace(/\/\*[\s\S]*?\*\//g, "");
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .map((m) => ({ sel: m[1].trim(), decls: m[2] }))
    .filter((r) => r.sel.includes(".rpsshard") && r.sel.includes("nth-child"));

  it("defines 16 distinct (--dx, --dy) pairs, one per .rpsshard rule", () => {
    expect(rules).toHaveLength(16);
    const pairs = rules.map((r) => r.decls.replace(/\s+/g, ""));
    expect(new Set(pairs).size).toBe(16);
  });

  it("sends at least one shard 80px or more from the card", () => {
    const distances = rules.map((r) => {
      const dx = Number(/--dx:(-?\d+(?:\.\d+)?)px/.exec(r.decls)?.[1]);
      const dy = Number(/--dy:(-?\d+(?:\.\d+)?)px/.exec(r.decls)?.[1]);
      return Math.hypot(dx, dy);
    });
    expect(distances.some((d) => d >= 80)).toBe(true);
  });
});

/* Politix's pile faces fan inside one grid cell: a face never leaves the cell
   and no step is ever negative. */
describe("Politix's bonus-card pile fans without leaving its cell", () => {
  const css = read(join(ROOT, "src/index.css")).replace(/\/\*[\s\S]*?\*\//g, "");
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
    sel: m[1].trim(),
    decls: m[2].replace(/\s+/g, ""),
  }));
  const naming = (name: string) =>
    rules.filter((r) => r.sel.split(",").some((x) => x.includes(name)));

  it("declares no negative inline-start margin on a rule naming .pxpile", () => {
    expect(naming(".pxpile").length).toBeGreaterThan(0);
    for (const r of naming(".pxpile")) expect(r.decls).not.toMatch(/margin(-left|-inline-start):-/);
  });

  it("fans the pile inside its own cell", () => {
    expect(rules.some((r) => r.sel === ".pxpile" && r.decls.includes("display:grid"))).toBe(true);
    expect(
      rules.some(
        (r) =>
          r.sel.includes(".pxpile") &&
          r.sel.includes(".pxcard") &&
          /margin-left:[^;]*var\(--i\)/.test(r.decls) &&
          r.decls.includes("max(0px") &&
          r.decls.includes("min(3.5em"),
      ),
    ).toBe(true);
  });

  it("pins the symbols row to the bottom of the left column", () => {
    expect(rules.some((r) => r.sel === ".pxsymbols" && r.decls.includes("margin-top:auto"))).toBe(
      true,
    );
  });
});

/* Politix's felt: two columns, voter cards in two rows, seats in one column. */
describe("Politix's felt layout", () => {
  const css = read(join(ROOT, "src/index.css")).replace(/\/\*[\s\S]*?\*\//g, "");
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m, i) => ({
    i,
    sel: m[1].trim(),
    decls: m[2].replace(/\s+/g, ""),
  }));
  const of = (sel: string) => rules.filter((r) => r.sel.split(",").some((x) => x.trim() === sel));

  it("lays the voter cards in a grid of PX_TABLE / 2 columns, copies adjacent", () => {
    expect(of(".pxgroups").some((r) => r.decls.includes("display:grid"))).toBe(true);
    expect(
      of(".pxgroups").some((r) => r.decls.includes(`grid-template-columns:repeat(${PX_TABLE / 2}`)),
    ).toBe(true);
    expect(of(".pxvgroup").some((r) => r.decls.includes("display:contents"))).toBe(true);
  });

  it("stacks the seats in one column", () => {
    expect(of(".pxseats").some((r) => r.decls.includes("flex-direction:column"))).toBe(true);
    expect(of(".pxseats").some((r) => r.decls.includes("auto-fit"))).toBe(false);
  });

  it("gives the event banner an opaque background of its own", () => {
    /* A later background-image in the same rule once replaced the cream
       gradient and left dark text on dark felt. */
    const ev = of(".pxevcard").find((r) => r.decls.includes("border-left:.5em"));
    expect(ev).toBeDefined();
    expect((ev as { decls: string }).decls).toMatch(/background-color:#[0-9a-fA-F]{6};/);
  });

  it("chooses the layout by the felt's own shape", () => {
    expect(of(".pxfelt").some((r) => r.decls.includes("container:pxfelt/size"))).toBe(true);
    expect(css.replace(/\s+/g, "")).toContain("@containerpxfelt(min-aspect-ratio:2/1)");
    const base = css.indexOf(".pxfelt{");
    expect(base).toBeGreaterThanOrEqual(0);
    const blocks = [...css.matchAll(/@container pxfelt/g)];
    expect(blocks.length).toBeGreaterThan(0);
    for (const m of blocks) expect(m.index as number).toBeGreaterThan(base);
    /* No phone media block may hold a Politix selector: the felt's own shape
       decides, not the window's width. */
    for (const m of css.matchAll(/@media\s*\(max-width:560px\)\s*\{/g)) {
      let depth = 1;
      let i = (m.index as number) + m[0].length;
      const start = i;
      for (; i < css.length && depth > 0; i++) {
        if (css[i] === "{") depth++;
        else if (css[i] === "}") depth--;
      }
      expect(css.slice(start, i)).not.toMatch(/(^|[},\s])\.px/);
    }
    for (const r of rules) {
      if (r.sel.includes(".px")) expect(r.decls).not.toContain("overflow-wrap:anywhere");
    }
  });
});

/* The viewport meta is the other half of the phone layout: the media queries
   are measured in CSS pixels, and without width=device-width a phone renders
   the page at 980px wide and scales it down, so none of them ever match.
   viewport-fit=cover is what makes env(safe-area-inset-*) report anything.
   filesUnder walks .ts/.tsx, so the document is read by path. */
describe("the viewport meta", () => {
  const html = read(join(ROOT, "index.html"));
  const content = /<meta name="viewport" content="([^"]*)"/.exec(html)?.[1] ?? "";

  it("declares the device width, no zoom of its own, and the safe area", () => {
    expect(content).toBe("width=device-width, initial-scale=1, viewport-fit=cover");
  });

  it("never blocks pinch zoom", () => {
    /* Blocking the browser's own zoom is an accessibility regression, and it
       is the cheap way out of every layout problem on a phone. */
    expect(content).not.toMatch(/user-scalable|maximum-scale/);
  });
});

describe("state", () => {
  it("has no module-level mutable state outside the store", () => {
    /* Everything mutable lives in the game state. A module-level `let` would
       be state the reducer cannot see and StrictMode does not tolerate. */
    for (const f of APP) {
      const body = stripComments(read(f));
      expect(body, `${rel(f)} declares module-level let`).not.toMatch(/^let\s/m);
    }
  });

  /* The viewing seat is a property of the window, not of the game. Under
     lockstep multiplayer every peer runs the same reducer over the same
     actions and every peer's state has to be byte-identical, so a "which seat
     am I" field would be the one field that differed — and the one that could
     desync a replay. It lives in a React context instead, which is why the
     pure core must not be able to reach it either.

     `localSeat` is on the list because it is the name that will actually be
     tried: the abandoned per-seat branch called it that and put it on the
     state, and its increments are what get ported onto this shape. A blocklist
     that misses the one name someone reaches for guards nothing. */
  const VIEW_SEAT_FIELDS = ["you", "viewSeat", "self", "me", "mySeat", "localSeat"];

  /* The session is a property of the window for exactly the reason the
     viewing seat is: under lockstep every peer's state has to be
     byte-identical, and "who am I connected to" is the one thing that could
     never be. It lives in a React context beside the seat, and a GameState
     field named after any part of it would undo that.

     "spectator" and "spectating" are on the list for the same reason: which
     window is the shared table is a property of the window, exactly like the
     seat and the session. "table" cannot join them — GameState.table is
     Tuppi-Rummikub's laydown table, and the three meanings never meet in one
     file. */
  const SESSION_FIELDS = [
    "net",
    "peer",
    "peers",
    "conn",
    "channel",
    "session",
    "host",
    "spectator",
    "spectating",
    /* Whether a shared display is in the room is a fact about the session,
       exactly like whether this window is the table itself. */
    "tableHere",
  ];

  it("names no viewing seat and no session in GameState, and keeps both out of the core", () => {
    const types = read(join(ROOT, "src/game/types.ts"));
    const block = types.slice(types.indexOf("export type GameState = {"));
    const fields = [...block.matchAll(/^ {2}(\w+):/gm)].map((m) => m[1]);
    /* The scan has to find the fields at all: a types.ts whose GameState block
       moved or reindented would make the filter below vacuously empty. */
    expect(fields.length).toBeGreaterThan(30);
    expect(fields.filter((f) => VIEW_SEAT_FIELDS.includes(f))).toEqual([]);
    expect(fields.filter((f) => SESSION_FIELDS.includes(f))).toEqual([]);

    for (const f of filesUnder(join(SRC, "game"))) {
      if (/\.test\.tsx?$/.test(f)) continue;
      expect(read(f), `${rel(f)} imports the seat context`).not.toMatch(
        /from "\.\.\/hooks\/(seatContext|useSeat|SeatProvider|netContext|useNet)"/,
      );
    }
  });

  it("defines every state field in createRun", () => {
    /* No field is ever undefined. */
    const types = read(join(ROOT, "src/game/types.ts"));
    const block = types.slice(types.indexOf("export type GameState = {"));
    const fields = [...block.matchAll(/^ {2}(\w+):/gm)].map((m) => m[1]);
    const created = read(join(ROOT, "src/game/state.ts"));
    /* Shorthand (bestAnte,) counts as well as bestAnte: 0. */
    const missing = fields.filter((f) => !new RegExp(`\\b${f}\\s*[:,]`).test(created));
    expect(missing).toEqual([]);
    expect(fields.length).toBeGreaterThan(40);
  });

  /* ==================== the wallet is a seat's ====================
     The seventeen economy fields live in PlayerEconomy, one record per seat.
     Left at the top level of GameState they would be the run's again, and
     every pure function that now takes a seat could quietly stop needing
     one. */
  const ECONOMY_FIELDS = [
    "money",
    "jokers",
    "consumables",
    "vouchers",
    "jokerSlots",
    "consSlots",
    "shopSlots",
    "chipBonus",
    "tuppiBonus",
    "sideDeck",
    "sideSlots",
    "swaps",
    "swapsLeft",
    "usedSide",
    "shop",
    "shopAfterBoss",
    "rerollCost",
  ];

  /* PlayerEconomy is declared *before* GameState, so slicing from GameState's
     own declaration keeps the two blocks apart — the field scans below would
     otherwise read one another's fields. */
  const typesFile = () => read(join(ROOT, "src/game/types.ts"));
  const blockOf = (body: string, decl: string) => {
    const from = body.indexOf(decl);
    expect(from, `${decl} not found in types.ts`).toBeGreaterThan(-1);
    const rest = body.slice(from);
    return rest.slice(0, rest.indexOf("\n};"));
  };

  it("names no economy field at the top level of GameState", () => {
    const block = blockOf(typesFile(), "export type GameState = {");
    const fields = [...block.matchAll(/^ {2}(\w+):/gm)].map((m) => m[1]);
    expect(fields.length).toBeGreaterThan(30);
    expect(fields).toContain("economies");
    expect(fields.filter((f) => ECONOMY_FIELDS.includes(f))).toEqual([]);
  });

  /* The seventeen would otherwise leave the createRun invariant's reach
     entirely: it scans the GameState block, which no longer holds them.
     Scoped to newEconomy's own body rather than to the whole file, so a field
     mentioned anywhere else in state.ts cannot pass for an initialised one. */
  it("defines every economy field in newEconomy", () => {
    const declared = [
      ...blockOf(typesFile(), "export type PlayerEconomy = {").matchAll(/^ {2}(\w+):/gm),
    ].map((m) => m[1]);
    expect(declared.slice().sort()).toEqual(ECONOMY_FIELDS.slice().sort());

    const state = read(join(ROOT, "src/game/state.ts"));
    const from = state.indexOf("export function newEconomy()");
    expect(from).toBeGreaterThan(-1);
    const body = state.slice(from, state.indexOf("export function createRun("));
    const missing = declared.filter((f) => !new RegExp(`\\b${f}\\s*[:,]`).test(body));
    expect(missing).toEqual([]);
  });

  /* A wallet is resolved from a *seat*, never from whoever is looking: under
     lockstep multiplayer a wallet read from the window would be the one value
     that differed between peers. `myEcon` is the name the abandoned per-seat
     branch used for exactly that, and `localSeat`, `seatKind` and the
     usTricks/themTricks pair are the other three things main replaced — a
     blocklist that misses the name someone reaches for guards nothing.

     Every file under src/ is scanned, tests and fixtures included: the names
     the spec forbids are exactly the ones a fixture would reach for first, so
     a helper in test/factories.ts or test/harness.tsx has to fail here too.
     This file is the one exception, because the blocklist has to spell them;
     comments are stripped everywhere else, since the history of the four is
     worth recording. */
  it("ports none of the four names main replaced", () => {
    const banned = ["myEcon", "localSeat", "seatKind", "usTricks", "themTricks"];
    for (const f of ALL.filter((x) => x !== import.meta.filename)) {
      const body = stripComments(read(f));
      for (const name of banned)
        expect(body, `${rel(f)} names ${name}`).not.toMatch(new RegExp(`\\b${name}\\b`));
    }
  });

  /* The opposing team's trick count has been deleted from ScoreContext twice:
     first as `themBefore`, which the seat-absolute change renamed rather than
     dropped, and then as `lostBefore`, which no joker ever read either. A
     scoring-context field nothing consumes is a trap for the next joker
     author, who finds it already computed and assumes it means something the
     engine maintains. It is one expression away — g.tricks[1 - team] — so the
     name is banned rather than merely removed, the same way the five names
     above are.

     Same shape as that case: every file under src/, this one excepted because
     the blocklist has to spell the names, and comments stripped so the history
     stays writable. */
  it("recomputes the other team's tricks rather than carrying them on ScoreContext", () => {
    const banned = ["lostBefore", "themBefore"];
    for (const f of ALL.filter((x) => x !== import.meta.filename)) {
      const body = stripComments(read(f));
      for (const name of banned)
        expect(body, `${rel(f)} names ${name}`).not.toMatch(new RegExp(`\\b${name}\\b`));
    }
  });
});

describe("the retired Puoluepeli mode", () => {
  /* Politiikka and Puoluepeli merged into one mode on 2026-09-20, under the
     surviving "politiikka" id — see
     docs/specs/2026-09-20-combine-politics-modes.md. The retired id string is
     banned outright, comments included: unlike the myEcon-style checks above,
     which guard against a live reference reappearing, this one guards
     against the id itself surviving anywhere it could be read as still
     meaning something. A capitalised mention of the retired mode's old
     display name in prose (e.g. explaining the merge's own history) is not
     the id and is not what this bans — the regex is case-sensitive and only
     the lowercase id string is checked. Catalogues (`.ts`) and CSS are both
     scanned, not just application code: a leaked key or a stale class
     comment would be exactly the kind of drift a case-sensitive id string
     search is for.

     One further exception, spelled out here rather than silently: this file
     (which has to spell the banned string itself) and
     `game/save.test.ts`'s own regression case, which the spec's own
     acceptance criteria require to construct a payload literally naming
     `challenge: "puoluepeli"` so `rehydrate`'s rejection of it is pinned
     directly rather than only through the generic "unknown id" case. That
     one literal is deliberate evidence the id is gone from `ChallengeId`,
     not a leftover live reference — the two readings this test exists to
     tell apart. */
  it("names puoluepeli nowhere under src/, catalogues, tests and CSS included", () => {
    const EXCEPT = [import.meta.filename, join(SRC, "game/save.test.ts")];
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (/\.(tsx?|css)$/.test(e.name)) files.push(p);
      }
    };
    walk(SRC);
    for (const f of files.filter((x) => !EXCEPT.includes(x))) {
      expect(read(f), rel(f)).not.toMatch(/puoluepeli/);
    }
  });
});
