import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { raceWinner } from "../game/race";
import { ownerTeam } from "../game/rules";
import { SAVE_VERSION, dehydrate } from "../game/save";
import { nextTick, waitingSeat } from "../game/schedule";
import { writeScores } from "../game/storage";
import { createRun } from "../game/state";
import { basicPolicy } from "../test/bot";
import { GameProvider } from "./GameContext";
import { useNet } from "./useNet";
import { useNetGame } from "./useNetGame";
import { NET_VERSION, encodeMsg } from "../net/protocol";
import { packSdp, unpackSdp } from "../net/signal";
import { hostSession, type HostSession } from "../net/session";
import { gameReducer } from "../game/reducer";
import { ANSWER_SDP, OFFER_SDP } from "../net/sdp.fixture";
import type { Net } from "./netContext";
import { SeatProvider } from "./SeatProvider";
import { useDispatch, useGameState } from "./useGame";
import { useViewSeat } from "./useSeat";
import { useGameLoop } from "./useGameLoop";
import type { Action } from "../game/actions";
import type { ScoreRow } from "../game/scores";
import type { GameState, MatchId, Seat } from "../game/types";

/* The key is part of the contract, so the tests name it rather than importing
   it: renaming it would orphan every save already written. */
const RUN_KEY = "tupatro-run-v1";
const SCORES_KEY = "tupatro-scores-v1";

/* Reads the store the way a reload would: whatever is on disk right now. */
const stored = () => {
  const raw = localStorage.getItem(RUN_KEY);
  return raw === null ? null : (JSON.parse(raw) as Record<string, unknown>);
};

function Probe() {
  const g = useGameState();
  const dispatch = useDispatch();
  return (
    <div>
      <span data-testid="seed">{g.seed}</span>
      <span data-testid="ante">{g.ante}</span>
      <span data-testid="screen">{g.screen?.kind ?? "none"}</span>
      <span data-testid="menu">{g.menu ?? "none"}</span>
      <span data-testid="runStarted">{String(g.runStarted)}</span>
      <button onClick={() => dispatch({ type: "startBlind" })}>startBlind</button>
      <button onClick={() => dispatch({ type: "openModal", modal: "rules" })}>openRules</button>
      <button onClick={() => dispatch({ type: "closeMenu" })}>closeMenu</button>
      <button onClick={() => dispatch({ type: "newRun" })}>newRun</button>
    </div>
  );
}

const read = (id: string) => screen.getByTestId(id).textContent;

/* runStarted is what a real save carries: writeRun only ever fires with the
   menu down, which is a run the player is in. */
const save = (over: Partial<GameState>): void => {
  const g: GameState = { ...createRun("SAVED"), ante: 3, runStarted: true, ...over };
  localStorage.setItem(RUN_KEY, JSON.stringify(dehydrate(g)));
};

/* jsdom here provides no Storage at all — which is why storage.ts guards
   every call, and why the game runs without one. These tests are about what
   is written, so they install a minimal in-memory store. */
function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, String(v)),
    removeItem: (k) => void map.delete(k),
    clear: () => map.clear(),
  };
}

beforeEach(() => {
  vi.stubGlobal("localStorage", memoryStorage());
  /* The clock is data (schedule.ts), so a still clock is enough here: no tick
     may fire between the render and the assertion. */
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("GameProvider picks up a saved run", () => {
  it("resumes it when no seed is given", () => {
    save({ screen: { kind: "blindselect" } });
    render(
      <GameProvider>
        <Probe />
      </GameProvider>,
    );
    expect(read("seed")).toBe("SAVED");
    expect(read("ante")).toBe("3");
  });

  it("opens on the start menu, offering a Continue back into the save", () => {
    save({ screen: { kind: "shop" }, phase: "shop" });
    render(
      <GameProvider>
        <Probe />
      </GameProvider>,
    );
    expect(read("seed")).toBe("SAVED");
    expect(read("ante")).toBe("3");
    expect(read("menu")).toBe("start");
    expect(read("runStarted")).toBe("true");
  });

  it("opens on the start menu with no Continue when there is no save", () => {
    render(
      <GameProvider>
        <Probe />
      </GameProvider>,
    );
    expect(read("menu")).toBe("start");
    expect(read("runStarted")).toBe("false");
  });

  /* An explicit seed is a run the player already chose, so it skips the menu
     the way it skips the save. */
  it("shows no menu when a seed is given", () => {
    render(
      <GameProvider seed="FRESH">
        <Probe />
      </GameProvider>,
    );
    expect(read("menu")).toBe("none");
    expect(read("runStarted")).toBe("true");
  });

  it("prefers an explicit seed and never reads the run key", () => {
    save({ screen: { kind: "blindselect" } });
    const getItem = vi.spyOn(localStorage, "getItem");
    render(
      <GameProvider seed="FRESH">
        <Probe />
      </GameProvider>,
    );
    expect(read("seed")).toBe("FRESH");
    expect(read("ante")).toBe("1");
    expect(getItem.mock.calls.map((c) => c[0])).not.toContain(RUN_KEY);
    getItem.mockRestore();
  });

  it("starts a fresh run when the save cannot be read", () => {
    localStorage.setItem(RUN_KEY, "{ not json");
    render(
      <GameProvider>
        <Probe />
      </GameProvider>,
    );
    expect(read("seed")).not.toBe("SAVED");
    expect(read("ante")).toBe("1");
  });
});

describe("GameProvider writes at screen boundaries", () => {
  it("saves the run it resumed onto a shop screen", () => {
    save({ screen: { kind: "shop" }, phase: "shop" });
    render(
      <GameProvider>
        <Probe />
      </GameProvider>,
    );
    /* Boot lands on the menu and nothing is written while it is up, so the
       snapshot below is the one Continue put the player back into. */
    fireEvent.click(screen.getByText("closeMenu"));
    expect(read("menu")).toBe("none");
    expect(read("screen")).toBe("shop");
    const out = stored()!;
    expect(out.v).toBe(SAVE_VERSION);
    expect(out.ante).toBe(3);
    expect((out.screen as { kind: string }).kind).toBe("shop");
  });

  /* The menu is up over a run the player has not returned to yet, and New
     Game may still replace it: what is on disk stays what was on disk. */
  it("writes nothing while the start menu is up", () => {
    render(
      <GameProvider>
        <Probe />
      </GameProvider>,
    );
    expect(read("menu")).toBe("start");
    expect(localStorage.getItem(RUN_KEY)).toBeNull();
    fireEvent.click(screen.getByText("newRun"));
    expect(read("menu")).toBe("none");
    expect((stored()!.screen as { kind: string }).kind).toBe("blindselect");
  });

  it("does not write once the deal is under way", () => {
    save({ screen: { kind: "blindselect" } });
    render(
      <GameProvider>
        <Probe />
      </GameProvider>,
    );
    fireEvent.click(screen.getByText("closeMenu"));
    fireEvent.click(screen.getByText("startBlind"));
    /* The deal is running: no screen, so the snapshot must still be the one
       taken at the blind select. */
    expect(read("screen")).toBe("none");
    expect((stored()!.screen as { kind: string }).kind).toBe("blindselect");
  });

  it("clears the save when the run is over", () => {
    save({ screen: { kind: "gameover" }, phase: "handend" });
    render(
      <GameProvider>
        <Probe />
      </GameProvider>,
    );
    expect(read("screen")).toBe("gameover");
    expect(localStorage.getItem(RUN_KEY)).toBeNull();
  });

  it("clears the save when the run is won", () => {
    save({ screen: { kind: "victory" }, phase: "handend" });
    render(
      <GameProvider>
        <Probe />
      </GameProvider>,
    );
    expect(read("screen")).toBe("victory");
    expect(localStorage.getItem(RUN_KEY)).toBeNull();
  });
});

/* The board is a second key, written by the same effect that clears the run.
   It is deliberately not cleared with it: a run that ends leaves a trace. */
describe("GameProvider files the finished run on the board", () => {
  const board = () => {
    const raw = localStorage.getItem(SCORES_KEY);
    return raw === null ? null : (JSON.parse(raw) as { v: number; rows: ScoreRow[] });
  };

  it("records a lost run and leaves the board behind the cleared save", () => {
    save({ screen: { kind: "gameover" }, phase: "handend", blindIdx: 2, runScore: 8400 });
    render(
      <GameProvider>
        <Probe />
      </GameProvider>,
    );
    expect(localStorage.getItem(RUN_KEY)).toBeNull();
    expect(board()!.rows).toEqual([
      { seed: "SAVED", ante: 3, blindIdx: 2, runScore: 8400, won: false, at: expect.any(Number) },
    ]);
  });

  it("records a won run as won", () => {
    save({ screen: { kind: "victory" }, phase: "handend", blindIdx: 1, runScore: 51000 });
    render(
      <GameProvider>
        <Probe />
      </GameProvider>,
    );
    const rows = board()!.rows;
    expect(rows).toHaveLength(1);
    expect(rows[0].won).toBe(true);
    expect(rows[0].runScore).toBe(51000);
  });

  it("files it once however often the effect runs again", () => {
    save({ screen: { kind: "gameover" }, phase: "handend", runScore: 1234 });
    render(
      <GameProvider>
        <Probe />
      </GameProvider>,
    );
    /* A state change the screen survives: the effect depends on the whole
       state, so it runs again and addScore must collapse the same row. */
    fireEvent.click(screen.getByText("openRules"));
    expect(read("screen")).toBe("gameover");
    expect(board()!.rows).toHaveLength(1);
  });
});

/* A challenge is never saved and never clears the save: the main run's
   snapshot and the main board stand untouched through one, byte for byte.
   The whole challenge is driven through the real provider — no timers, the
   same way drive.ts does it — so what is asserted is the effect the app runs,
   not a headless copy of it. */
describe("GameProvider leaves the run's own keys alone during a challenge", () => {
  const CHAL_KEY = "tupatro-challenge-rummikub-v1";

  /* The provider owns its state, so the probe hands it back and takes the
     next action through a holder rather than a prop: a prop would need a
     re-render between every step. */
  const holder: { g: GameState | null } = { g: null };
  const pending: { action: Action | null } = { action: null };

  function ChallengeProbe() {
    const g = useGameState();
    const dispatch = useDispatch();
    holder.g = g;
    return (
      <div>
        <span data-testid="challenge">{g.challenge ?? "none"}</span>
        <span data-testid="screen">{g.screen?.kind ?? "none"}</span>
        <button onClick={() => pending.action && dispatch(pending.action)}>send</button>
      </div>
    );
  }

  const send = (action: Action) => {
    pending.action = action;
    fireEvent.click(screen.getByText("send"));
  };

  /* Plays a whole challenge from the start menu to its own end screen. */
  function playThrough() {
    send({ type: "startChallenge", id: "rummikub" });
    for (let guard = 0; guard < 6000; guard++) {
      const g = holder.g!;
      if (g.screen?.kind === "challengeover") return g;
      if (g.screen?.kind === "dealend") {
        send({ type: "nextDeal" });
        continue;
      }
      if (g.phase === "play" && g.turn === 0) {
        send({ type: "playCard", p: 0, uid: basicPolicy.chooseCard(g, 0) });
        continue;
      }
      if (g.phase === "laydown" && g.layTurn === 0) {
        const combos = basicPolicy.laydown(g, 0);
        send(combos ? { type: "layCards", p: 0, combos } : { type: "passLaydown", p: 0 });
        continue;
      }
      const tick = nextTick(g);
      if (!tick) throw new Error(`stuck in ${g.phase}`);
      send(tick.action);
    }
    throw new Error("the challenge did not finish");
  }

  it("writes nothing to the run key while a challenge is up", () => {
    save({ screen: { kind: "shop" }, phase: "shop" });
    const before = localStorage.getItem(RUN_KEY);

    render(
      <GameProvider>
        <ChallengeProbe />
      </GameProvider>,
    );
    send({ type: "startChallenge", id: "rummikub" });
    expect(read("challenge")).toBe("rummikub");
    /* A state change the challenge survives: the effect depends on the whole
       state, so this is exactly where a missing guard would write. */
    send({ type: "openModal", modal: "rules" });
    expect(localStorage.getItem(RUN_KEY)).toBe(before);
  });

  it("leaves the run and the main board byte-identical across a whole challenge", () => {
    save({ screen: { kind: "blindselect" } });
    writeScores([{ seed: "OLD", ante: 3, blindIdx: 1, runScore: 900, won: false, at: 5 }]);
    const runBefore = localStorage.getItem(RUN_KEY);
    const boardBefore = localStorage.getItem(SCORES_KEY);
    expect(runBefore).not.toBeNull();
    expect(boardBefore).not.toBeNull();

    render(
      <GameProvider>
        <ChallengeProbe />
      </GameProvider>,
    );
    const done = playThrough();
    expect(done.screen?.kind).toBe("challengeover");

    expect(localStorage.getItem(RUN_KEY)).toBe(runBefore);
    expect(localStorage.getItem(SCORES_KEY)).toBe(boardBefore);
  });

  it("files the run on the challenge's own board instead", () => {
    save({ screen: { kind: "blindselect" } });
    render(
      <GameProvider>
        <ChallengeProbe />
      </GameProvider>,
    );
    expect(localStorage.getItem(CHAL_KEY)).toBeNull();
    const done = playThrough();

    const board = JSON.parse(localStorage.getItem(CHAL_KEY)!) as {
      v: number;
      rows: Array<{ seed: string; score: number }>;
    };
    expect(board.rows).toHaveLength(1);
    expect(board.rows[0].seed).toBe(done.seed);
    expect(board.rows[0].score).toBe(done.runScore);
  });

  it("gives the parked run back on leaveChallenge, and only then writes again", () => {
    save({ screen: { kind: "blindselect" } });
    render(
      <GameProvider>
        <ChallengeProbe />
      </GameProvider>,
    );
    /* Continue first: the menu-up guard would otherwise hide the write. */
    send({ type: "closeMenu" });
    send({ type: "startChallenge", id: "rummikub" });
    expect(holder.g!.seed).not.toBe("SAVED");
    send({ type: "leaveChallenge" });
    expect(holder.g!.challenge).toBeNull();
    expect(holder.g!.seed).toBe("SAVED");
    expect(holder.g!.menu).toBe("start");
  });
});

/* A challenge now writes a slot of its own, at exactly the boundaries the
   main run already uses: cleared instead of written on the two result
   screens, right before the board row is filed, and gated on soloBoard the
   same way the write and the clear both are. */
describe("GameProvider writes a challenge to its own run slot", () => {
  const CHAL_RUN_KEY = "tupatro-run-rummikub-v1";
  const RACE_RUN_KEY = "tupatro-run-race-v1";
  const TUPPI_RUN_KEY = "tupatro-run-tuppi-v1";
  const ALL_SLOTS = [RUN_KEY, CHAL_RUN_KEY, RACE_RUN_KEY, TUPPI_RUN_KEY];

  const holder: { g: GameState | null } = { g: null };
  const pending: { action: Action | null } = { action: null };

  function Probe2() {
    const g = useGameState();
    const dispatch = useDispatch();
    holder.g = g;
    return (
      <div>
        <span data-testid="screen2">{g.screen?.kind ?? "none"}</span>
        <button onClick={() => pending.action && dispatch(pending.action)}>send2</button>
      </div>
    );
  }

  const send = (action: Action) => {
    pending.action = action;
    fireEvent.click(screen.getByText("send2"));
  };

  const mount = () =>
    render(
      <GameProvider>
        <Probe2 />
      </GameProvider>,
    );

  it("writes nothing while the challenge's screen is null, right after starting", () => {
    mount();
    send({ type: "startChallenge", id: "rummikub" });
    expect(holder.g!.challenge).toBe("rummikub");
    expect(holder.g!.screen).toBeNull();
    expect(localStorage.getItem(CHAL_RUN_KEY)).toBeNull();
  });

  it("writes the mode's slot at the first dealend, and none of the other three keys", () => {
    mount();
    send({ type: "startChallenge", id: "rummikub" });
    for (let guard = 0; guard < 6000; guard++) {
      if (holder.g!.screen?.kind === "dealend") break;
      if (holder.g!.phase === "play" && holder.g!.turn === 0) {
        send({ type: "playCard", p: 0, uid: basicPolicy.chooseCard(holder.g!, 0) });
        continue;
      }
      if (holder.g!.phase === "laydown" && holder.g!.layTurn === 0) {
        const combos = basicPolicy.laydown(holder.g!, 0);
        send(combos ? { type: "layCards", p: 0, combos } : { type: "passLaydown", p: 0 });
        continue;
      }
      const tick = nextTick(holder.g!);
      if (!tick) throw new Error(`stuck in ${holder.g!.phase}`);
      send(tick.action);
    }
    expect(holder.g!.screen?.kind).toBe("dealend");

    const slot = JSON.parse(localStorage.getItem(CHAL_RUN_KEY)!) as {
      v: number;
      challenge: string;
    };
    expect(slot.challenge).toBe("rummikub");
    for (const k of [RUN_KEY, RACE_RUN_KEY, TUPPI_RUN_KEY])
      expect(localStorage.getItem(k)).toBeNull();
  });

  it("writes the race's own slot at its first dealend, and none of the other three keys", () => {
    mount();
    send({ type: "startChallenge", id: "race", seed: "MATCH4" });
    for (let guard = 0; guard < 60_000; guard++) {
      const g = holder.g!;
      if (g.screen?.kind === "dealend" || g.screen?.kind === "raceover") break;
      const me = waitingSeat(g);
      if (me !== null) {
        if (g.phase === "declare") {
          send({ type: "declare", p: me, decl: basicPolicy.declare(g, me) });
          continue;
        }
        if (g.phase === "play") {
          send({ type: "playCard", p: me, uid: basicPolicy.chooseCard(g, me) });
          continue;
        }
        if (g.phase === "soolioffer") {
          send({ type: "declineSooli", p: me });
          continue;
        }
        if (g.phase === "soolireturn") {
          send({ type: "sooliReturn", p: me, uid: basicPolicy.sooliReturn(g, me) });
          continue;
        }
        throw new Error(`no move for ${g.phase}`);
      }
      const tick = nextTick(g);
      if (!tick) throw new Error(`stuck in ${g.phase}`);
      send(tick.action);
    }
    expect(["dealend", "raceover"]).toContain(holder.g!.screen?.kind);

    const slot = JSON.parse(localStorage.getItem(RACE_RUN_KEY)!) as {
      v: number;
      challenge: string;
    };
    expect(slot.challenge).toBe("race");
    for (const k of [RUN_KEY, CHAL_RUN_KEY, TUPPI_RUN_KEY])
      expect(localStorage.getItem(k)).toBeNull();
  });

  it("writes nothing while a menu is open over the challenge", () => {
    mount();
    send({ type: "startChallenge", id: "rummikub" });
    for (let guard = 0; guard < 6000 && holder.g!.screen?.kind !== "dealend"; guard++) {
      if (holder.g!.phase === "play" && holder.g!.turn === 0) {
        send({ type: "playCard", p: 0, uid: basicPolicy.chooseCard(holder.g!, 0) });
        continue;
      }
      if (holder.g!.phase === "laydown" && holder.g!.layTurn === 0) {
        const combos = basicPolicy.laydown(holder.g!, 0);
        send(combos ? { type: "layCards", p: 0, combos } : { type: "passLaydown", p: 0 });
        continue;
      }
      const tick = nextTick(holder.g!);
      if (!tick) throw new Error(`stuck in ${holder.g!.phase}`);
      send(tick.action);
    }
    const before = localStorage.getItem(CHAL_RUN_KEY);
    expect(before).not.toBeNull();

    send({ type: "showMenu", view: "single" });
    expect(holder.g!.menu).toBe("single");
    expect(localStorage.getItem(CHAL_RUN_KEY)).toBe(before);
  });

  /* soloBoard gates both the write and the clear: a two-human board has no
     single seat to hand a resumed game back to. */
  it("writes and clears nothing for a two-human board", () => {
    mount();
    send({ type: "startChallenge", id: "race", seats: ["human", "human", "ai", "ai"] });
    expect(holder.g!.seats).toEqual(["human", "human", "ai", "ai"]);
    for (let guard = 0; guard < 60_000; guard++) {
      const g = holder.g!;
      if (g.screen?.kind === "raceover" || g.screen?.kind === "dealend") break;
      const me = waitingSeat(g);
      if (me !== null) {
        if (g.phase === "declare") {
          send({ type: "declare", p: me, decl: basicPolicy.declare(g, me) });
          continue;
        }
        if (g.phase === "play") {
          send({ type: "playCard", p: me, uid: basicPolicy.chooseCard(g, me) });
          continue;
        }
        if (g.phase === "soolioffer") {
          send({ type: "declineSooli", p: me });
          continue;
        }
        if (g.phase === "soolireturn") {
          send({ type: "sooliReturn", p: me, uid: basicPolicy.sooliReturn(g, me) });
          continue;
        }
        throw new Error(`no move for ${g.phase}`);
      }
      const tick = nextTick(g);
      if (!tick) throw new Error(`stuck in ${g.phase}`);
      send(tick.action);
    }
    expect(["raceover", "dealend"]).toContain(holder.g!.screen?.kind);
    for (const k of ALL_SLOTS) expect(localStorage.getItem(k)).toBeNull();
  });

  it("clears the slot at challengeover, and still files the board row", () => {
    mount();
    send({ type: "startChallenge", id: "rummikub" });
    for (let guard = 0; guard < 6000; guard++) {
      const g = holder.g!;
      if (g.screen?.kind === "challengeover") break;
      if (g.screen?.kind === "dealend") {
        send({ type: "nextDeal" });
        continue;
      }
      if (g.phase === "play" && g.turn === 0) {
        send({ type: "playCard", p: 0, uid: basicPolicy.chooseCard(g, 0) });
        continue;
      }
      if (g.phase === "laydown" && g.layTurn === 0) {
        const combos = basicPolicy.laydown(g, 0);
        send(combos ? { type: "layCards", p: 0, combos } : { type: "passLaydown", p: 0 });
        continue;
      }
      const tick = nextTick(g);
      if (!tick) throw new Error(`stuck in ${g.phase}`);
      send(tick.action);
    }
    expect(holder.g!.screen?.kind).toBe("challengeover");
    expect(localStorage.getItem(CHAL_RUN_KEY)).toBeNull();
    const board = JSON.parse(localStorage.getItem("tupatro-challenge-rummikub-v1")!) as {
      rows: Array<{ seed: string }>;
    };
    expect(board.rows).toHaveLength(1);
  });

  it("clears the slot at raceover, and still files the board row", () => {
    mount();
    send({ type: "startChallenge", id: "race", seed: "MATCH4" });
    for (let guard = 0; guard < 60_000; guard++) {
      const g = holder.g!;
      if (g.screen?.kind === "raceover") break;
      if (g.screen?.kind === "dealend") {
        send({ type: "nextDeal" });
        continue;
      }
      const me = waitingSeat(g);
      if (me !== null) {
        if (g.phase === "declare") {
          send({ type: "declare", p: me, decl: basicPolicy.declare(g, me) });
          continue;
        }
        if (g.phase === "play") {
          send({ type: "playCard", p: me, uid: basicPolicy.chooseCard(g, me) });
          continue;
        }
        if (g.phase === "soolioffer") {
          send({ type: "declineSooli", p: me });
          continue;
        }
        if (g.phase === "soolireturn") {
          send({ type: "sooliReturn", p: me, uid: basicPolicy.sooliReturn(g, me) });
          continue;
        }
        throw new Error(`no move for ${g.phase}`);
      }
      const tick = nextTick(g);
      if (!tick) throw new Error(`stuck in ${g.phase}`);
      send(tick.action);
    }
    expect(holder.g!.screen?.kind).toBe("raceover");
    expect(localStorage.getItem(RACE_RUN_KEY)).toBeNull();
    const board = JSON.parse(localStorage.getItem("tupatro-race-v1")!) as {
      rows: Array<{ seed: string }>;
    };
    expect(board.rows).toHaveLength(1);
  });
});

/* g.seats is saved and the viewing seat is not, so the window has to follow
   the run back. Without it a run resumed at seat 2 would leave every panel
   dispatching for a seat marked "ai": every guard refuses and the deal never
   advances.

   The probe renders useViewSeat() inside a real SeatProvider wrapped around a
   real GameProvider, which is the mounting main.tsx uses. */
describe("the window follows the run's own seats", () => {
  function SeatProbe() {
    const you = useViewSeat();
    const dispatch = useDispatch();
    return (
      <div>
        <span data-testid="you">{you}</span>
        <button onClick={() => dispatch({ type: "newRun", seat: 3 })}>newRunAt3</button>
      </div>
    );
  }

  const mount = () =>
    render(
      <SeatProvider>
        <GameProvider>
          <SeatProbe />
        </GameProvider>
      </SeatProvider>,
    );

  it("resumes a run seated at 2 with the window at 2", () => {
    save({ screen: { kind: "blindselect" }, seats: ["ai", "ai", "human", "ai"] });
    mount();
    expect(read("you")).toBe("2");
  });

  /* The delivered save seats the human at 0, which is the default: a hook that
     moved the seat unconditionally would show up here. */
  it("leaves a run seated at 0 alone", () => {
    save({ screen: { kind: "blindselect" } });
    mount();
    expect(read("you")).toBe("0");
  });

  it("follows a newRun that seats the player at 3", () => {
    mount();
    expect(read("you")).toBe("0");
    fireEvent.click(screen.getByText("newRunAt3"));
    expect(read("you")).toBe("3");
  });
});

/* ==================== offline multi-human seats ====================
   With two humans on one board the window has to follow the seat the game is
   waiting on: the panels dispatch for useViewSeat() and the reducer refuses an
   action for a seat whose turn it is not, so without this a two-human race
   stalls in silence with no error at all.

   The clause has to sit *ahead* of the single-human "already human, leave it
   alone" early return, because with two humans the window can be looking at a
   human seat and still at the wrong one. That is what the first case below
   catches: seat 0 is human, so the old guard would have returned. */
describe("the window follows the acting seat with multiple offline humans", () => {
  const holder: { g: GameState | null } = { g: null };
  const pending: { action: Action | null } = { action: null };

  function HotProbe() {
    const g = useGameState();
    const you = useViewSeat();
    const dispatch = useDispatch();
    holder.g = g;
    return (
      <div>
        <span data-testid="you">{you}</span>
        <span data-testid="phase">{g.phase}</span>
        <button onClick={() => pending.action && dispatch(pending.action)}>send</button>
      </div>
    );
  }

  const send = (action: Action) => {
    pending.action = action;
    fireEvent.click(screen.getByText("send"));
  };

  const mount = () =>
    render(
      <SeatProvider>
        <GameProvider>
          <HotProbe />
        </GameProvider>
      </SeatProvider>,
    );

  it("moves to the clockwise opponent once seat 0 has declared", () => {
    mount();
    send({ type: "startChallenge", id: "race", seats: ["human", "human", "ai", "ai"] });
    expect(holder.g!.seats).toEqual(["human", "human", "ai", "ai"]);
    /* createRun's dealer is 3, so the elder hand is seat 0 and it declares
       first. The window is already there. */
    expect(read("you")).toBe("0");
    expect(holder.g!.declSeq[holder.g!.declIdx]).toBe(0);

    send({ type: "declare", p: 0, decl: "nolo" });
    /* Seat 1 is the other human, so the clock stops for it and the window
       follows. A `seats[you] === "human"` early return ahead of this clause
       would leave the view at 0 and the match would never advance. */
    expect(holder.g!.seats[Number(read("you")) as 0 | 1 | 2 | 3]).toBe("human");
    expect(read("you")).toBe("1");
  });

  it("walks all four seats through a declaration round", () => {
    mount();
    send({ type: "startChallenge", id: "race", seats: ["human", "human", "human", "human"] });
    for (const seat of [0, 1, 2, 3]) {
      expect(read("you")).toBe(String(seat));
      send({ type: "declare", p: seat as 0 | 1 | 2 | 3, decl: "nolo" });
    }
    /* All four are in, but the cards are turned and the round closed by the
       clock: four cards and the finish, one timer after another. */
    expect(holder.g!.declIdx).toBe(4);
    for (let i = 0; i < 5; i++) {
      expect(holder.g!.phase).toBe("declare");
      act(() => void vi.advanceTimersByTime(1500));
    }
    expect(holder.g!.phase).toBe("play");
    expect(Number(read("you"))).toBe(holder.g!.turn);
  });

  /* Single player is unchanged: nothing moves the seat when only one is
     human, in a race or in a main-game run. */
  it("moves no seat in a single-human race", () => {
    mount();
    send({ type: "startChallenge", id: "race", seats: ["human", "ai", "ai", "ai"] });
    expect(read("you")).toBe("0");
    send({ type: "declare", p: 0, decl: "nolo" });
    expect(read("you")).toBe("0");
  });

  it("moves no seat in a single-human main run", () => {
    mount();
    send({ type: "newRun" });
    send({ type: "startBlind" });
    expect(read("you")).toBe("0");
    send({ type: "declare", p: 0, decl: "rami" });
    expect(read("you")).toBe("0");
  });
});

/* A match writes its own board and nothing else: the main run's snapshot, the
   main board, the rummikub board and the *other* mode's board all stand
   untouched through one. */
describe("a match writes only its own board", () => {
  const RACE_KEY = "tupatro-race-v1";
  const TUPPI_KEY = "tupatro-tuppi-v1";
  const CHAL_KEY = "tupatro-challenge-rummikub-v1";

  const holder: { g: GameState | null } = { g: null };
  const pending: { action: Action | null } = { action: null };

  function RaceProbe() {
    const g = useGameState();
    const dispatch = useDispatch();
    holder.g = g;
    return (
      <div>
        <span data-testid="screen">{g.screen?.kind ?? "none"}</span>
        <button onClick={() => pending.action && dispatch(pending.action)}>send</button>
      </div>
    );
  }

  const send = (action: Action) => {
    pending.action = action;
    fireEvent.click(screen.getByText("send"));
  };

  /* Plays a whole race through the real provider — no timers, the same way
     drive.ts does it — so what is asserted is the effect the app runs. */
  function playThrough(id: MatchId = "race") {
    /* A named seed, because a random one may take thirty deals or more and run
       into the test's time limit on a slow machine. This one takes ten at most. */
    send({ type: "startChallenge", id, seed: "MATCH4" });
    for (let guard = 0; guard < 60_000; guard++) {
      const g = holder.g!;
      if (g.screen?.kind === "raceover") return g;
      if (g.screen?.kind === "dealend") {
        send({ type: "nextDeal" });
        continue;
      }
      const me = waitingSeat(g);
      if (me !== null) {
        if (g.phase === "declare") {
          send({ type: "declare", p: me, decl: basicPolicy.declare(g, me) });
          continue;
        }
        if (g.phase === "play") {
          send({ type: "playCard", p: me, uid: basicPolicy.chooseCard(g, me) });
          continue;
        }
        if (g.phase === "soolioffer") {
          send({ type: "declineSooli", p: me });
          continue;
        }
        if (g.phase === "soolireturn") {
          send({ type: "sooliReturn", p: me, uid: basicPolicy.sooliReturn(g, me) });
          continue;
        }
        throw new Error(`no move for ${g.phase}`);
      }
      const tick = nextTick(g);
      if (!tick) throw new Error(`stuck in ${g.phase}`);
      send(tick.action);
    }
    throw new Error("the match did not finish");
  }

  it("leaves the run key and both other boards byte-identical", () => {
    save({ screen: { kind: "blindselect" } });
    writeScores([{ seed: "OLD", ante: 3, blindIdx: 1, runScore: 900, won: false, at: 5 }]);
    localStorage.setItem(
      CHAL_KEY,
      JSON.stringify({ v: 1, rows: [{ seed: "C", score: 9, at: 1 }] }),
    );
    const runBefore = localStorage.getItem(RUN_KEY);
    const boardBefore = localStorage.getItem(SCORES_KEY);
    const chalBefore = localStorage.getItem(CHAL_KEY);

    render(
      <GameProvider>
        <RaceProbe />
      </GameProvider>,
    );
    const done = playThrough();
    expect(done.screen?.kind).toBe("raceover");

    expect(localStorage.getItem(RUN_KEY)).toBe(runBefore);
    expect(localStorage.getItem(SCORES_KEY)).toBe(boardBefore);
    expect(localStorage.getItem(CHAL_KEY)).toBe(chalBefore);
  });

  it("files the match on tupatro-race-v1", () => {
    save({ screen: { kind: "blindselect" } });
    render(
      <GameProvider>
        <RaceProbe />
      </GameProvider>,
    );
    expect(localStorage.getItem(RACE_KEY)).toBeNull();
    const done = playThrough();

    const board = JSON.parse(localStorage.getItem(RACE_KEY)!) as {
      v: number;
      rows: Array<{ seed: string; won: boolean; deals: number; score: number }>;
    };
    /* One row, not two: addRaceScore collapses the provider's write and the
       screen's own merge, which differ only in the timestamp. */
    expect(board.rows).toHaveLength(1);
    expect(board.rows[0].seed).toBe(done.seed);
    expect(board.rows[0].deals).toBe(done.raceDeal);
    expect(board.rows[0].score).toBe(done.runScore);
    expect(board.rows[0].won).toBe(raceWinner(done) === ownerTeam(done));
    /* The other mode's board is a key of its own, and a race never touches
       it: the two scales are not comparable, so a row on the wrong board
       would be sorted against numbers it has nothing to do with. */
    expect(localStorage.getItem(TUPPI_KEY)).toBeNull();
  });

  it("files a traditional match on tupatro-tuppi-v1 and leaves the race's key alone", () => {
    save({ screen: { kind: "blindselect" } });
    render(
      <GameProvider>
        <RaceProbe />
      </GameProvider>,
    );
    const done = playThrough("tuppi");
    expect(done.challenge).toBe("tuppi");

    const board = JSON.parse(localStorage.getItem(TUPPI_KEY)!) as {
      v: number;
      rows: Array<{ seed: string; won: boolean; deals: number; score: number }>;
    };
    expect(board.rows).toHaveLength(1);
    expect(board.rows[0].seed).toBe(done.seed);
    expect(board.rows[0].deals).toBe(done.raceDeal);
    expect(board.rows[0].score).toBe(done.runScore);
    expect(localStorage.getItem(RACE_KEY)).toBeNull();
  });

  it("files a Tupatro match on tupatro-tupatro-v1 and on neither other match board", () => {
    save({ screen: { kind: "blindselect" } });
    render(
      <GameProvider>
        <RaceProbe />
      </GameProvider>,
    );
    const done = playThrough("tupatro");
    expect(done.challenge).toBe("tupatro");

    const TUPATRO_KEY = "tupatro-tupatro-v1";
    const board = JSON.parse(localStorage.getItem(TUPATRO_KEY)!) as {
      v: number;
      rows: Array<{ seed: string; won: boolean; deals: number; score: number }>;
    };
    expect(board.rows).toHaveLength(1);
    expect(board.rows[0].seed).toBe(done.seed);
    expect(board.rows[0].deals).toBe(done.raceDeal);
    expect(board.rows[0].score).toBe(done.runScore);
    expect(localStorage.getItem(RACE_KEY)).toBeNull();
    expect(localStorage.getItem(TUPPI_KEY)).toBeNull();
  });
});

/* Rock-Paper-Scissors reaches no screen before its result, so it never has a
   run slot to write in the first place — unlike every other challenge, whose
   own describe block above pins the slot it *does* write at the first
   dealend. */
describe("Rock-Paper-Scissors writes no run slot and files only its own board", () => {
  const RPS_KEY = "tupatro-rps-v1";
  const RPS_RUN_KEY = "tupatro-run-rps-v1";
  const CHAL_KEY = "tupatro-challenge-rummikub-v1";
  const RACE_KEY = "tupatro-race-v1";
  const TUPPI_KEY = "tupatro-tuppi-v1";
  const TUPATRO_KEY = "tupatro-tupatro-v1";
  const NAMI_KEY = "tupatro-nami-v1";
  const NAMIHARD_KEY = "tupatro-namihard-v1";

  const holder: { g: GameState | null } = { g: null };
  const pending: { action: Action | null } = { action: null };

  function RpsProbe() {
    const g = useGameState();
    const dispatch = useDispatch();
    holder.g = g;
    return (
      <div>
        <span data-testid="screen">{g.screen?.kind ?? "none"}</span>
        <button onClick={() => pending.action && dispatch(pending.action)}>send</button>
      </div>
    );
  }

  const send = (action: Action) => {
    pending.action = action;
    fireEvent.click(screen.getByText("send"));
  };

  function playThrough() {
    send({ type: "startChallenge", id: "rps" });
    for (let guard = 0; guard < 200; guard++) {
      const g = holder.g!;
      if (g.screen?.kind === "rpsover") return g;
      /* No run slot exists at any point along the way: the mode reaches no
         screen before its result. */
      expect(localStorage.getItem(RPS_RUN_KEY)).toBeNull();
      const me = waitingSeat(g);
      if (me !== null && g.phase === "rpsthrow") {
        send({ type: "revealRps", p: me, uid: g.hands[me][0].uid });
        continue;
      }
      const tick = nextTick(g);
      if (!tick) throw new Error(`stuck in ${g.phase}`);
      send(tick.action);
    }
    throw new Error("the match did not finish");
  }

  it("never writes tupatro-run-rps-v1, and files the result on tupatro-rps-v1 alone", () => {
    save({ screen: { kind: "blindselect" } });
    writeScores([{ seed: "OLD", ante: 3, blindIdx: 1, runScore: 900, won: false, at: 5 }]);
    localStorage.setItem(
      CHAL_KEY,
      JSON.stringify({ v: 1, rows: [{ seed: "C", score: 9, at: 1 }] }),
    );
    for (const [key, mode] of [
      [RACE_KEY, "race"],
      [TUPPI_KEY, "tuppi"],
      [TUPATRO_KEY, "tupatro"],
      [NAMI_KEY, "nami"],
      [NAMIHARD_KEY, "namihard"],
    ] as const)
      localStorage.setItem(
        key,
        JSON.stringify({ v: 1, rows: [{ seed: mode, won: true, deals: 1, score: 1, at: 1 }] }),
      );
    const runBefore = localStorage.getItem(RUN_KEY);
    const boardBefore = localStorage.getItem(SCORES_KEY);
    const chalBefore = localStorage.getItem(CHAL_KEY);
    const matchBefore = [RACE_KEY, TUPPI_KEY, TUPATRO_KEY, NAMI_KEY, NAMIHARD_KEY].map((k) =>
      localStorage.getItem(k),
    );

    render(
      <GameProvider>
        <RpsProbe />
      </GameProvider>,
    );
    const done = playThrough();
    expect(done.screen?.kind).toBe("rpsover");

    expect(localStorage.getItem(RPS_RUN_KEY)).toBeNull();
    expect(localStorage.getItem(RPS_KEY)).not.toBeNull();
    expect(localStorage.getItem(RUN_KEY)).toBe(runBefore);
    expect(localStorage.getItem(SCORES_KEY)).toBe(boardBefore);
    expect(localStorage.getItem(CHAL_KEY)).toBe(chalBefore);
    [RACE_KEY, TUPPI_KEY, TUPATRO_KEY, NAMI_KEY, NAMIHARD_KEY].forEach((k, i) =>
      expect(localStorage.getItem(k)).toBe(matchBefore[i]),
    );
  });
});

/* The one piece of timing in the project that is not data: a real-time cap on
   a human's thinking, so it lives in useGameLoop and not in nextTick. */
describe("the laydown's sixty seconds", () => {
  function Loop({ g, send }: { g: GameState; send: (a: Action) => void }) {
    useGameLoop(g, send);
    return null;
  }

  const lay = (over: Partial<GameState> = {}): GameState => ({
    ...createRun("LAYCLOCK"),
    challenge: "rummikub",
    phase: "laydown",
    screen: null,
    menu: null,
    layTurn: 0,
    layNo: 0,
    ...over,
  });

  it("passes the turn at sixty seconds, and not before", () => {
    const send = vi.fn();
    render(<Loop g={lay()} send={send} />);
    act(() => void vi.advanceTimersByTime(59_000));
    expect(send).not.toHaveBeenCalledWith({ type: "passLaydown", p: 0 });
    act(() => void vi.advanceTimersByTime(1_000));
    expect(send).toHaveBeenCalledWith({ type: "passLaydown", p: 0 });
  });

  /* The dependency is the turn's number, not the state: a rejected lay toasts
     and leaves the turn where it was, and it must not hand the player another
     minute. */
  it("does not restart on a state change within the same turn", () => {
    const send = vi.fn();
    const { rerender } = render(<Loop g={lay()} send={send} />);
    act(() => void vi.advanceTimersByTime(50_000));
    rerender(<Loop g={lay({ toast: { id: 1, key: "toast.layOneCard" } })} send={send} />);
    act(() => void vi.advanceTimersByTime(10_000));
    expect(send).toHaveBeenCalledWith({ type: "passLaydown", p: 0 });
  });

  it("is gone once it is the opponents' turn", () => {
    const send = vi.fn();
    const { rerender } = render(<Loop g={lay()} send={send} />);
    rerender(<Loop g={lay({ layTurn: 1, layNo: 1 })} send={send} />);
    act(() => void vi.advanceTimersByTime(120_000));
    expect(send).not.toHaveBeenCalledWith({ type: "passLaydown", p: 0 });
  });

  it("is not set at all outside the laydown", () => {
    const send = vi.fn();
    render(<Loop g={lay({ phase: "shop", screen: { kind: "shop" } })} send={send} />);
    act(() => void vi.advanceTimersByTime(120_000));
    expect(send).not.toHaveBeenCalledWith({ type: "passLaydown", p: 0 });
  });

  /* Nothing advances behind the start menu — the law nextTick states on its
     first line — and the laydown's minute is no exception: the menu covers
     the panel, so a turn spent behind it is a turn the player was not allowed
     to take. */
  it("does not run while the start menu is up", () => {
    const send = vi.fn();
    render(<Loop g={lay({ menu: "start" })} send={send} />);
    act(() => void vi.advanceTimersByTime(120_000));
    expect(send).not.toHaveBeenCalledWith({ type: "passLaydown", p: 0 });
  });

  /* The rules modal is where the laydown's own rules are read. */
  it("does not run while a modal is up, and starts over when it closes", () => {
    const send = vi.fn();
    const { rerender } = render(<Loop g={lay({ modal: "rules" })} send={send} />);
    act(() => void vi.advanceTimersByTime(120_000));
    expect(send).not.toHaveBeenCalledWith({ type: "passLaydown", p: 0 });

    rerender(<Loop g={lay()} send={send} />);
    act(() => void vi.advanceTimersByTime(59_000));
    expect(send).not.toHaveBeenCalledWith({ type: "passLaydown", p: 0 });
    act(() => void vi.advanceTimersByTime(1_000));
    expect(send).toHaveBeenCalledWith({ type: "passLaydown", p: 0 });
  });
});

/* ============================ a session ============================
   jsdom has no WebRTC, so the door in net/rtc.ts is given a stand-in. What is
   under test here is not the connection — the relay itself is tested in
   src/net/, where no browser is involved — but the two things GameProvider
   owes a session: the run is not written to disk, and the window sits in the
   chair the host took. */
/* The listeners are recorded rather than dropped so a test can play the other
   side of the connection: the guest's channel arrives on a "datachannel"
   event, which only the peer can raise. */
class Listeners {
  readonly on = new Map<string, Array<(e: never) => void>>();
  addEventListener(type: string, fn: (e: never) => void) {
    this.on.set(type, [...(this.on.get(type) ?? []), fn]);
  }
  fire(type: string, e: unknown = {}) {
    for (const fn of this.on.get(type) ?? []) fn(e as never);
  }
}

class FakeChannel extends Listeners {
  readyState = "connecting";
  /* Replaced by the table's own test, which carries what the window sends to
     the host session standing in for the other end. */
  send: (text: string) => void = () => {};
  close() {}
}

class FakePeer extends Listeners {
  static made: FakePeer[] = [];
  iceGatheringState = "complete";
  connectionState = "new";
  localDescription = { sdp: OFFER_SDP };
  readonly channels: FakeChannel[] = [];
  constructor() {
    super();
    FakePeer.made.push(this);
  }
  createDataChannel() {
    const ch = new FakeChannel();
    this.channels.push(ch);
    return ch;
  }
  createOffer() {
    return Promise.resolve({ type: "offer", sdp: OFFER_SDP });
  }
  createAnswer() {
    return Promise.resolve({ type: "answer", sdp: ANSWER_SDP });
  }
  setLocalDescription() {
    return Promise.resolve();
  }
  setRemoteDescription() {
    return Promise.resolve();
  }
  close() {}
}

/* The seed the run is built from. Offline the reducer draws one and nothing
   has to be said about it; on the wire it has to be drawn once, by the window
   that clicked, or every peer calls normalizeSeed(undefined) and builds a
   different deal from action number one. useNetGame is rendered on its own
   here, with a spy for a reducer, because what is under test is the action
   itself and not the state it produces. */
describe("the seed a session stamps", () => {
  const seen: { net: Net | null } = { net: null };

  function SeedProbe({ dispatch }: { dispatch: (a: Action) => void }) {
    seen.net = useNetGame(createRun("STAMP"), dispatch);
    return <span data-testid="role">{seen.net.role}</span>;
  }

  beforeEach(() => {
    seen.net = null;
    vi.stubGlobal("RTCPeerConnection", FakePeer);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("adds none offline, so the action reaches the reducer unchanged", () => {
    const dispatch = vi.fn<(a: Action) => void>();
    render(<SeedProbe dispatch={dispatch} />);
    act(() => {
      seen.net?.dispatch({ type: "startChallenge", id: "race" });
      seen.net?.dispatch({ type: "newRun" });
    });
    expect(dispatch).toHaveBeenCalledWith({ type: "startChallenge", id: "race" });
    expect(dispatch).toHaveBeenCalledWith({ type: "newRun" });
    for (const [a] of dispatch.mock.calls) expect(a).not.toHaveProperty("seed");
  });

  it("stamps one on the action the host numbers and broadcasts", async () => {
    const dispatch = vi.fn<(a: Action) => void>();
    render(<SeedProbe dispatch={dispatch} />);
    await act(async () => {
      seen.net?.invite(0);
    });
    expect(seen.net?.role).toBe("host");
    /* Two acts, because the picker's click and Start's are two clicks: start
       reads the mode through a ref written while rendering, so a setMatch that
       has not been rendered yet is a mode the button cannot see. */
    act(() => {
      seen.net?.setMatch("race");
    });
    act(() => {
      seen.net?.start();
    });
    /* The host applies exactly what it sends, so the action the spy sees is
       the action every peer will build its race from. */
    const [sent] = dispatch.mock.calls.at(-1) ?? [];
    expect(sent?.type).toBe("startChallenge");
    const seed = sent && "seed" in sent ? sent.seed : undefined;
    expect(typeof seed).toBe("string");
    expect(seed).not.toBe("");
  });

  /* newRun is stamped too, and for the same reason: it draws its own seed in
     the reducer, so two peers left to do it would build two different runs on
     action number one. The lobby cannot start a roguelike any more — it is
     multiplayer-only — but `newRun` is still a `flow` action and the rail's
     seed chip still reaches one, which is the hosted-main-game gap in Known
     gaps, so the stamp is asserted on the dispatch rather than on Start. */
  it("stamps one on a newRun that reaches the relay from anywhere", async () => {
    const dispatch = vi.fn<(a: Action) => void>();
    render(<SeedProbe dispatch={dispatch} />);
    await act(async () => {
      seen.net?.invite(0);
    });
    act(() => {
      seen.net?.dispatch({ type: "newRun" });
    });
    const [sent] = dispatch.mock.calls.at(-1) ?? [];
    expect(sent?.type).toBe("newRun");
    const seed = sent && "seed" in sent ? sent.seed : undefined;
    expect(typeof seed).toBe("string");
    expect(seed).not.toBe("");
  });

  /* The mode the lobby's picker chose rides in start()'s own action, and
     nothing else carries it: a guest learns it from the numbered action, the
     same route the seed and the seats take. start is a callback made once, so
     the value on the click has to be the one the picker shows and not the one
     it showed when the callback was built. */
  it("starts the mode the picker last chose, not a literal race", async () => {
    const dispatch = vi.fn<(a: Action) => void>();
    render(<SeedProbe dispatch={dispatch} />);
    await act(async () => {
      seen.net?.invite(0);
    });
    /* Multiplayer Tupatro is the default: nothing flips the picker when a
       peer connects, because a mode that changed itself under the host would
       be worse than one click. */
    expect(seen.net?.match).toBe("tupatro");
    act(() => {
      seen.net?.setMatch("tuppi");
    });
    expect(seen.net?.match).toBe("tuppi");
    act(() => {
      seen.net?.start("MINE");
    });
    expect(dispatch).toHaveBeenCalledWith({
      type: "startChallenge",
      id: "tuppi",
      seed: "MINE",
      seats: ["human", "ai", "ai", "ai"],
    });
  });

  it("leaves a seed the caller gave alone", async () => {
    const dispatch = vi.fn<(a: Action) => void>();
    render(<SeedProbe dispatch={dispatch} />);
    await act(async () => {
      seen.net?.invite(0);
    });
    act(() => {
      seen.net?.setMatch("race");
    });
    act(() => {
      seen.net?.start("MINE");
    });
    expect(dispatch).toHaveBeenCalledWith({
      type: "startChallenge",
      id: "race",
      seed: "MINE",
      seats: ["human", "ai", "ai", "ai"],
    });
  });
});

describe("a hosted session", () => {
  const seen: { net: Net | null } = { net: null };

  function NetProbe() {
    const net = useNet();
    const g = useGameState();
    const dispatch = useDispatch();
    seen.net = net;
    return (
      <div>
        <span data-testid="live">{String(net.live)}</span>
        <span data-testid="netseat">{net.seat === null ? "none" : String(net.seat)}</span>
        <span data-testid="view">{String(useViewSeat())}</span>
        <span data-testid="screen">{g.screen?.kind ?? "none"}</span>
        <span data-testid="challenge">{g.challenge ?? "none"}</span>
        <span data-testid="seats">{g.seats.join(",")}</span>
        <button onClick={() => dispatch({ type: "openModal", modal: "rules" })}>openRules</button>
      </div>
    );
  }

  const host = async (seat: Seat) => {
    await act(async () => {
      seen.net?.invite(seat);
    });
  };

  beforeEach(() => {
    seen.net = null;
    /* Counted, not just inspected: how many connections one invite() builds is
       what the always-built chairless link changed. */
    FakePeer.made = [];
    vi.stubGlobal("RTCPeerConnection", FakePeer);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("writes nothing to the run key while a session is live", async () => {
    save({ screen: { kind: "shop" }, phase: "shop" });
    expect(localStorage.getItem(RUN_KEY)).not.toBeNull();

    render(
      <SeatProvider seat={0}>
        <GameProvider>
          <NetProbe />
        </GameProvider>
      </SeatProvider>,
    );
    /* Down off the menu first, which is the state that writes. */
    act(() => {
      seen.net?.dispatch({ type: "closeMenu" });
    });
    await host(1);
    expect(read("live")).toBe("true");

    /* Watching the writes rather than comparing the bytes: a resumed run
       written again produces the identical string, so a byte comparison
       cannot tell a guarded effect from an unguarded one. It was written this
       way first, and the mutation walked straight through it. */
    const writes = vi.spyOn(localStorage, "setItem");
    fireEvent.click(screen.getByText("openRules"));
    expect(writes.mock.calls.map((c) => c[0]).filter((k) => k === RUN_KEY)).toEqual([]);
    /* Vacuity guard: the same click without a session does write. */
    writes.mockRestore();
    act(() => {
      seen.net?.hangUp();
    });
    const after = vi.spyOn(localStorage, "setItem");
    act(() => {
      seen.net?.dispatch({ type: "closeModal" });
    });
    expect(after.mock.calls.map((c) => c[0]).filter((k) => k === RUN_KEY)).not.toEqual([]);
    after.mockRestore();
  });

  it("seats the window in the chair the host took", async () => {
    render(
      <SeatProvider seat={0}>
        <GameProvider>
          <NetProbe />
        </GameProvider>
      </SeatProvider>,
    );
    expect(read("view")).toBe("0");
    await host(2);
    expect(read("netseat")).toBe("2");
    /* useSeatSync is still the only writer of the viewing seat; a session
       hands it a fact instead of leaving it to the single-human guess. */
    expect(read("view")).toBe("2");
    expect(seen.net?.chairs[2].kind).toBe("me");
  });

  /* The code swap opens every chair but the host's, because nothing on this
     route knows in advance how many people are coming: there is no roster to
     place anybody from, so three invitations are built and the ones nobody
     answers are played by the game. */
  it("builds one invitation per chair but the host's", async () => {
    render(
      <SeatProvider seat={0}>
        <GameProvider>
          <NetProbe />
        </GameProvider>
      </SeatProvider>,
    );
    await host(1);
    const chairs = seen.net?.chairs ?? [];
    expect(chairs.filter((c) => c.code !== null).map((c) => c.seat)).toEqual([0, 2, 3]);
    for (const c of chairs.filter((x) => x.code !== null)) {
      expect(unpackSdp("H", c.code ?? "").ok).toBe(true);
      expect(c.state).toBe("waiting");
    }
    /* The host's own chair is the only human until somebody answers. */
    expect(seen.net?.seatsFor()).toEqual(["ai", "human", "ai", "ai"]);
  });

  /* A chair is a person or the game, and only a connection can make an open
      chair a person: an invitation nobody answered is a chair the AI plays. */
  it("keeps a disconnected open chair as an AI seat", async () => {
    render(
      <SeatProvider seat={0}>
        <GameProvider>
          <NetProbe />
        </GameProvider>
      </SeatProvider>,
    );
    /* Before the invitations are built there is one chair and it is mine. */
    expect(seen.net?.seatsFor()).toEqual(["human", "ai", "ai", "ai"]);

    /* And an open chair stays AI through every state short of connected —
       inviting and waiting are an invitation nobody has answered. */
    await host(0);
    expect(seen.net?.chairs[2].state).toBe("waiting");
    expect(seen.net?.seatsFor()).toEqual(["human", "ai", "ai", "ai"]);
  });

  /* The joining device's answer is authoritative in both directions: a device
     that took a chair's invitation and said "table" holds no chair, so the
     lobby hands that chair back to the game rather than waiting for clicks
     that will never come. */
  it("gives a chair back to the game when its invitation is answered by a table", async () => {
    render(
      <SeatProvider seat={0}>
        <GameProvider>
          <NetProbe />
        </GameProvider>
      </SeatProvider>,
    );
    await host(0);
    expect(seen.net?.chairs[1].state).toBe("waiting");

    /* The chairs are walked in engine order and the display's link is built
       last, so the first connection is chair 1's — the first chair that is
       not the host's. */
    const channel = FakePeer.made[0].channels[0];
    act(() => {
      channel.fire("message", {
        data: encodeMsg({ t: "hello", v: NET_VERSION, as: "table" }),
      });
    });
    expect(seen.net?.chairs[1].state).toBe("table");
    /* And the chair is the game's: a "table" chair is nobody's seat. */
    expect(seen.net?.seatsFor()).toEqual(["human", "ai", "ai", "ai"]);
  });

  /* Built for every code-swap host, with nothing to ask for first: a screen
     could always answer a chair's code and say "table", so the switch decided
     only whether the host was shown a code reserving no chair. The cost is one
     peer connection beyond the chairs', and this is where "one" is held. */
  it("builds the chairless invitation, and exactly one connection for it", async () => {
    render(
      <SeatProvider seat={0}>
        <GameProvider>
          <NetProbe />
        </GameProvider>
      </SeatProvider>,
    );
    await host(0);
    expect(seen.net?.tableInvite?.state).toBe("waiting");
    expect(unpackSdp("H", seen.net?.tableInvite?.code ?? "").ok).toBe(true);
    /* Three chairs and the display, and no second display: the chairless link
       is built once, after the chairs. */
    expect(FakePeer.made.length).toBe(4);
    /* And it reserves nothing: every chair the host did not take is still the
       game's until a device answers its own code. */
    expect(seen.net?.seatsFor()).toEqual(["human", "ai", "ai", "ai"]);
  });

  it("hangs up back to a window with no session", async () => {
    render(
      <SeatProvider seat={0}>
        <GameProvider>
          <NetProbe />
        </GameProvider>
      </SeatProvider>,
    );
    await host(3);
    expect(read("live")).toBe("true");
    act(() => {
      seen.net?.hangUp();
    });
    expect(read("live")).toBe("false");
    expect(read("netseat")).toBe("none");
  });
});

/* The host's own window is bound by exactly the same `if (net.live) return;`
   as any other peer's: `net.dispatch` for a host is the numbered, broadcast
   apply, but it is still the window the effect runs in, and a challenge's
   own slot must be as untouched as the main run's. This is the host half of
   "a networked match leaves nothing behind on any peer"; the table's half is
   below, in "the shared table's window". */
describe("a hosted race writes nothing to any save slot", () => {
  const RUN_KEYS = [
    "tupatro-run-v1",
    "tupatro-run-rummikub-v1",
    "tupatro-run-race-v1",
    "tupatro-run-tuppi-v1",
  ];
  const seen: { net: Net | null } = { net: null };
  const holder: { g: GameState | null } = { g: null };

  function HostProbe() {
    seen.net = useNet();
    holder.g = useGameState();
    return null;
  }

  beforeEach(() => {
    seen.net = null;
    holder.g = null;
    FakePeer.made = [];
    vi.stubGlobal("RTCPeerConnection", FakePeer);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("leaves all four save keys byte-identical across a hosted race played to raceover", async () => {
    save({ screen: { kind: "blindselect" } });
    const before = RUN_KEYS.map((k) => localStorage.getItem(k));

    render(
      <SeatProvider seat={0}>
        <GameProvider>
          <HostProbe />
        </GameProvider>
      </SeatProvider>,
    );
    await act(async () => {
      seen.net?.invite(0);
    });
    expect(seen.net?.role).toBe("host");
    act(() => {
      seen.net?.setMatch("race");
    });
    act(() => {
      seen.net?.start("HOSTSAVE");
    });

    for (let guard = 0; guard < 60_000; guard++) {
      const g = holder.g!;
      if (g.screen?.kind === "raceover") break;
      if (g.screen?.kind === "dealend") {
        act(() => void seen.net?.dispatch({ type: "nextDeal" }));
        continue;
      }
      const me = waitingSeat(g);
      if (me !== null) {
        if (g.phase === "declare") {
          act(
            () =>
              void seen.net?.dispatch({ type: "declare", p: me, decl: basicPolicy.declare(g, me) }),
          );
          continue;
        }
        if (g.phase === "play") {
          act(
            () =>
              void seen.net?.dispatch({
                type: "playCard",
                p: me,
                uid: basicPolicy.chooseCard(g, me),
              }),
          );
          continue;
        }
        if (g.phase === "soolioffer") {
          act(() => void seen.net?.dispatch({ type: "declineSooli", p: me }));
          continue;
        }
        if (g.phase === "soolireturn") {
          const uid = basicPolicy.sooliReturn(g, me);
          act(() => void seen.net?.dispatch({ type: "sooliReturn", p: me, uid }));
          continue;
        }
        throw new Error(`no move for ${g.phase}`);
      }
      const tick = nextTick(g);
      if (!tick) throw new Error(`stuck in ${g.phase}`);
      act(() => void seen.net?.dispatch(tick.action));
    }
    expect(holder.g!.screen?.kind).toBe("raceover");

    /* No key moved: not the main run's, and none of the three challenge
       slots either, even though this browser is the one sequencing every
       action in the match. */
    expect(RUN_KEYS.map((k) => localStorage.getItem(k))).toEqual(before);
  });
});

/* ==================== a window that is the shared table ====================
   A whole match, watched. The host is a plain hostSession in the test — the
   relay is where it is tested, so what is under test here is the *window*: it
   applies the numbered stream, it writes nothing to disk, and its felt does
   not swing round between turns.

   The other side of the connection is played by hand, because the guest's
   channel arrives on an event only the peer can raise. */
describe("the shared table's window", () => {
  const RACE_KEY = "tupatro-race-v1";
  const seen: { net: Net | null } = { net: null };
  const holder: { g: GameState | null } = { g: null };
  /* Every viewing seat this window has ever drawn. useSeatSync writes through
     an effect, so a seat that moved and moved back would still be in here. */
  const drawn = new Set<string>();

  function TableProbe() {
    const g = useGameState();
    seen.net = useNet();
    holder.g = g;
    drawn.add(String(useViewSeat()));
    return (
      <div>
        <span data-testid="role">{seen.net.role}</span>
        <span data-testid="live">{String(seen.net.live)}</span>
        <span data-testid="netseat">{seen.net.seat === null ? "none" : String(seen.net.seat)}</span>
        <span data-testid="you">{String(useViewSeat())}</span>
        <span data-testid="screen">{g.screen?.kind ?? "none"}</span>
        <span data-testid="seats">{g.seats.join(",")}</span>
      </div>
    );
  }

  /* The host's half: a real session, its own reducer, and a channel that
     carries its messages into the window under test. */
  type Wired = {
    host: HostSession;
    state: () => GameState;
    /* Numbered by the host and applied inside act(), so the window re-renders
       once per action rather than once per batch — a seat that moved and moved
       back within a batch would otherwise never be drawn. */
    intent: (a: Action) => void;
  };

  async function connect(): Promise<Wired> {
    render(
      <SeatProvider seat={0}>
        <GameProvider>
          <TableProbe />
        </GameProvider>
      </SeatProvider>,
    );
    await act(async () => {
      seen.net?.join(packSdp("H", OFFER_SDP), "table");
    });
    expect(read("role")).toBe("table");
    expect(read("live")).toBe("true");

    const peer = FakePeer.made.at(-1)!;
    const channel = new FakeChannel();
    channel.readyState = "open";
    const at: { host: HostSession | null } = { host: null };
    const mine = { g: createRun("BOOT") };

    /* The window's own outgoing traffic. A table sends a hello and its hashes
       and nothing else, which the relay's own tests pin; here it is simply
       carried to the host so the welcome comes back. */
    channel.send = (text: string) => at.host?.receive("t1", text);
    const host = hostSession({
      send: (_peer, text) => channel.fire("message", { data: text }),
      apply: (a) => {
        mine.g = gameReducer(mine.g, a);
      },
      onStatus: () => {},
      onGuest: () => {},
    });
    at.host = host;

    act(() => {
      peer.fire("datachannel", { channel });
      channel.fire("open");
    });
    /* Welcomed with no chair at all, which is what makes it the table. */
    expect(read("netseat")).toBe("none");

    return {
      host,
      state: () => mine.g,
      intent: (a) =>
        act(() => {
          host.intent(a);
        }),
    };
  }

  beforeEach(() => {
    seen.net = null;
    holder.g = null;
    drawn.clear();
    FakePeer.made = [];
    vi.stubGlobal("RTCPeerConnection", FakePeer);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /* Two humans, so the waiting-seat fallback is live: without the table clause useSeatSync
     would follow waitingSeat from chair to chair, and the board four people
     are watching from one side of the room would turn round between turns. */
  const HOT: GameState["seats"] = ["human", "human", "ai", "ai"];

  /* Plays the match on the host's side, routing each human seat's own decision
     for it — the table is asked for nothing, because it holds no chair. */
  function playThrough(w: Wired, seats: Set<Seat>): GameState {
    w.intent({ type: "startChallenge", id: "race", seed: "WATCHED", seats: HOT });
    for (let guard = 0; guard < 60_000; guard++) {
      const g = w.state();
      if (g.screen?.kind === "raceover") return g;
      if (g.screen?.kind === "dealend") {
        w.intent({ type: "nextDeal" });
        continue;
      }
      const me = waitingSeat(g);
      if (me !== null) {
        seats.add(me);
        if (g.phase === "declare") {
          w.intent({ type: "declare", p: me, decl: basicPolicy.declare(g, me) });
          continue;
        }
        if (g.phase === "play") {
          w.intent({ type: "playCard", p: me, uid: basicPolicy.chooseCard(g, me) });
          continue;
        }
        if (g.phase === "soolioffer") {
          w.intent({ type: "declineSooli", p: me });
          continue;
        }
        if (g.phase === "soolireturn") {
          w.intent({ type: "sooliReturn", p: me, uid: basicPolicy.sooliReturn(g, me) });
          continue;
        }
        throw new Error(`no move for ${g.phase}`);
      }
      const tick = nextTick(g);
      if (!tick) throw new Error(`stuck in ${g.phase}`);
      w.intent(tick.action);
    }
    throw new Error("the race did not finish");
  }

  it("watches a whole match without moving its seat or writing a byte", async () => {
    save({ screen: { kind: "blindselect" } });
    const runBefore = localStorage.getItem(RUN_KEY);
    const raceRunBefore = localStorage.getItem("tupatro-run-race-v1");
    const w = await connect();

    const acting = new Set<Seat>();
    const done = playThrough(w, acting);

    /* The window really did follow the stream: same match, same screen. */
    expect(read("seats")).toBe(HOT.join(","));
    expect(read("screen")).toBe("raceover");
    expect(holder.g?.raceScores).toEqual(done.raceScores);
    /* Vacuity guard: the waiting seat moved, so a window that followed it would
       have drawn more than one. */
    expect(acting.size).toBeGreaterThan(1);
    expect([...drawn]).toEqual(["0"]);

    /* No save, and no board row: the run underneath is the byte it was, and
       so is the race's own slot — this window is the "guest" half of "a
       networked match leaves nothing behind on any peer"; the host's half is
       in "a hosted race writes nothing to any save slot". */
    expect(localStorage.getItem(RUN_KEY)).toBe(runBefore);
    expect(localStorage.getItem(RACE_KEY)).toBeNull();
    expect(localStorage.getItem("tupatro-run-race-v1")).toBe(raceRunBefore);
  });

  /* The window's own actions still work — the rules panel is local — and none
     of them reaches the wire or the disk. */
  it("opens its own modal and still writes nothing", async () => {
    save({ screen: { kind: "shop" }, phase: "shop" });
    const w = await connect();
    w.intent({ type: "startChallenge", id: "race", seed: "MODAL", seats: HOT });

    const writes = vi.spyOn(localStorage, "setItem");
    act(() => {
      seen.net?.dispatch({ type: "openModal", modal: "rules" });
    });
    expect(holder.g?.modal).toBe("rules");
    expect(writes.mock.calls.map((c) => c[0]).filter((k) => k === RUN_KEY)).toEqual([]);
    writes.mockRestore();
  });

  /* Leaving is the one route off the table, and it goes through the start
     menu — which covers the screen rather than replacing it. The session ends
     on the same click, so `if (net.live) return;` stops covering the window
     exactly when the race's result is still on it: the row would be filed for
     a pair this display never played, over a match nobody at this screen was
     in. */
  it("files no row when it leaves from the race-over screen", async () => {
    save({ screen: { kind: "blindselect" } });
    const runBefore = localStorage.getItem(RUN_KEY);
    const w = await connect();
    playThrough(w, new Set<Seat>());
    expect(read("screen")).toBe("raceover");

    const net = seen.net!;
    act(() => {
      /* The banner's Leave, in the order NetBanner does it. */
      net.hangUp();
      net.dispatch({ type: "showMenu", view: "start" });
    });

    expect(read("live")).toBe("false");
    /* The precondition of the bug: the menu is up *over* the result. */
    expect(holder.g?.menu).toBe("start");
    expect(holder.g?.screen?.kind).toBe("raceover");
    expect(localStorage.getItem(RACE_KEY)).toBeNull();
    expect(localStorage.getItem(RUN_KEY)).toBe(runBefore);
  });
});
