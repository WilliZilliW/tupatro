import type { Action } from "../game/actions";
import { PX_PARTIES } from "../game/content";
import type { GameState, Seat } from "../game/types";

/* ============================ the wire's rules ============================
   The transport carries *actions*, not state: every peer runs the same
   reducer over the same ordered stream from the same seed, which is what the
   seat-absolute state and the per-seat economy were built for.

   Nothing here knows about WebRTC, React or the DOM. The whole of what a peer
   is allowed to do is decided in this file, so it can be read in one sitting
   and tested without a browser. */

/* Carried in `hello` and in every signalling code. Compatibility covers the
  reducer too, not just the wire shape: v2 accumulates traditional match
  points, v3 resets a lost lead but offers sooli to only one human, v4 offers
  both defenders with automatic AI decisions in Traditional Tuppi and Tuppi
  Race, v5 names room players before the host assigns chairs, v6 changes
  no message shape at all and still has to refuse v5, because the two builds
  disagree about who resolves `leaveChallenge`: a v5 host numbers and
  broadcasts it, and a v6 peer would apply it against its own private
  `parked` run — the desync this classification fixed. The other direction is
  as bad and quieter: a v5 guest's `req` carrying it is now ignored, leaving
  that window stuck on the result screen with no answer coming. A reducer-rule
  bump with an unchanged wire shape, the same as v3's and v4's. v7 offers
  sooli to bot defenders in the main run too, and only the soloist's pair
  banks it there — a reducer rule change with no wire shape, `SCOPE` entry,
  `hashState` field or `guestMay` clause touched, the same habit as every
  bump above. v8 does change the wire: a new `table` message tells every peer
  whether a shared display is in the room, so a v7 host never sends it and a
  v8 player would otherwise sit on the full board for a match a display is
  showing, with no way to learn better. v9 adds a fourth challenge id,
  "tupatro", which a v8 peer's `parseMsg` accepts without complaint — it does
  not validate challenge ids — and would then run *main-game* rules against,
  not the traditional deal it is meant to be. `hashState`'s `purses` line also
  gains each wallet's consumable ids, so a box that diverges between peers
  raises the banner instead of hiding behind `rngState`. v10 adds a second
  Tupatro draw site: playing the ♣K ("Ikiliikkuja") in a Tupatro deal draws an
  extra temppu for the seat that played it. A v9 peer's reducer draws nothing
  there, so the first ♣K played in a Tupatro match diverges `rngState` and one
  wallet's box on that peer alone — the wire shape is unchanged, the same case
  v3, v6 and v7 already set. v11 lets a guest whose link drops rejoin the
  same match: a v10 host has no `resume` case, so a v11 guest asking one
  would be a question that build can never answer, and the guest would sit
  on `dropped` for ever rather than reading `stale` and knowing why. v12 lets
  a second human play Rock-Paper-Scissors: a v11 peer's `revealRps` case
  refuses a reveal from the opponent seat and draws that opponent's card
  from the run's own `Rng` instead, so the first round of a two-human match
  diverges `rngState`, one hand and `rpsWins` on that peer alone — the wire
  shape is unchanged, the same case v3, v6, v7 and v10 already set. v13
  breaks a same-throw Rock-Paper-Scissors round by rank instead of tying it:
  a v12 peer's `rpsCompare` still answers 0 for two cards of the same throw,
  so it counts that round for neither side while a v13 peer credits the
  higher rank, diverging `rpsWins` at the first such round in a two-human
  match — again no wire shape, `SCOPE`, `hashState` or `guestMay` change.
  v14 lets people hold Politix's playing chairs: a v13 peer's lobby cannot
  seat the mode, its `hashState` has no Politix input and its session never
  compares a hash after a Politix action, so a v13 peer in a Politix match
  diverges with no banner. v15 draws Politix's cards automatically at the
  start of every turn and replaces the draw action with a pass: a v14 peer
  draws nothing at a turn's start and knows no `pxPass`, so the first Politix
  turn change would diverge the hands. v16 reads `players` on Politix's
  `startChallenge`: a v15 peer ignores it and deals three parties, so a 2- or
  4-player game diverges on action one. v17 keeps the turn after a human's
  special-only Politix play: a v16 peer's reducer ends the turn there, so it
  would pass the turn and draw for the next seat where a v17 peer does not — a
  reducer-rule bump with no message shape, SCOPE, guestMay or parseMsg change.
  v18 spends only the cards a Politix take needs and keeps the turn after a
  human's take, and refuses a play mixing politicking cards with specials: a
  v17 peer's reducer accepts that mix, discards every selected card and ends the
  turn there, so its hand, discard pile and turn diverge on the first
  overshooting or human take — again a reducer-rule bump with no message
  shape, SCOPE, guestMay or parseMsg change.
  v19 refills the Politix table at the end of the turn rather than after a
  take: a v18 peer's reducer refills right after a human's take, so its table,
  voterDeck and event differ and the hash compared after pxPlay diverges — a
  reducer-rule bump with no message shape, SCOPE, guestMay, parseMsg or
  politixHash change.
  v20 ends a Politix game on the End turn after the last voter card is won
  rather than in the take: a v19 peer opens the result in the take's own
  transition — a reducer-rule bump with no message shape, SCOPE, guestMay,
  parseMsg or politixHash change.
  v21 teaches the bots tuppi and lets the soloist's partner choose the card
  that goes back in a sooli: every peer runs chooseAI for itself on an aiPlay,
  so a v20 peer plays a different card at the first bot turn, and it draws the
  returned card from `rngState` where v21 has a `soolireturn` phase and a
  `sooliReturn` action it does not know.
  v22 changes the count a bot declares rami by. Every peer runs aiDeclare for
  itself on that tick, so a v21 peer shows another card on some hands and the
  deal has another declarer from there on.
  v23 takes the declarations in any order and turns them up by an action of its
  own, `turnDeclared`. A v22 peer refuses a choice that comes before its seat's
  turn and does not know the action, so it stays behind from there on.
  v24 settles a tie in the temppu vaihtokauppa by uid. A v23 peer takes the
  first of two equal cards in the order its own window has the hand in, so it
  can trade another card than the others do — a reducer-rule bump with no
  message shape, SCOPE, hashState or guestMay change.
  Reject older engines before their rules diverge. */
export const NET_VERSION = 24;

export const PLAYER_NAME_MAX = 20;

/* The host's bounded memory of what it has already sequenced, so a guest
   whose link drops mid-match can be handed the block it missed rather than
   turned away as late. Measured, not guessed: driving a race and a
   traditional match headlessly through nextTick and basicPolicy over twelve
   seeds each and counting every action SCOPE does not classify "local"
   gives ~95.1 and ~96.3 actions per deal, at ~22.4 bytes of JSON each — so
   2000 is roughly 21 deals of history, and ~45 kB of serialised actions
   retained. */
export const RESUME_LOG_MAX = 2000;

/* What a joining device says it is. A "player" takes a chair and acts for it;
   a "table" is a shared display that holds no chair at all — it draws the
   board, sends nothing, and is refused every action by guestMay below. The
   role travels in `hello` because it is the joining device's answer, not the
   host's guess, which is why version 1 could not carry it. */
export type GuestRole = "player" | "table";

export type RoomPlayer = {
  id: string;
  name: string;
  seat: Seat | null;
};

/* What happens to an action when a session is live.

   local — never leaves the window. Nine of the eleven are exactly the
     actions that touch no field hashState reads, which is asserted rather
     than assumed: the open modal, the toast, the hand's order and the sort
     mode are properties of a window, and relaying a drag would let one player
     reorder another's hand (sortMode and customOrder are single fields, not
     per-seat ones). `leaveChallenge` and `resumeGame` are the two named
     exceptions, and both move the hash — each because the window that sends
     it restores a game that is that window's own and nobody else's, so
     nothing about it could be broadcast; see each one's own comment below.
     The list of exceptions has length two, and protocol.test.ts fails if a
     third joins it with no argument of its own.
   seat — relayed, and carries the seat it acts for. A guest may send one only
     for its own seat.
   flow — relayed, carries no seat. Any human may click Continue.
   auto — the clock's. The host is the only peer whose nextTick reaches the
     reducer; a guest's timer fires, this table drops it, and the numbered
     action comes back from the host instead. That is what lets useGameLoop run
     unchanged everywhere. */
export type Scope = "local" | "seat" | "flow" | "auto";

/* A Record, not a partial map: adding a member to the Action union is a
   compile error until it is classified. The race mode's actions will land here
   the day they exist, rather than being discovered on the wire. */
export const SCOPE: Record<Action["type"], Scope> = {
  /* the window's own */
  showMenu: "local",
  closeMenu: "local",
  openModal: "local",
  closeModal: "local",
  dismissToast: "local",
  clearPop: "local",
  setSortMode: "local",
  reorderHand: "local",
  moveCard: "local",
  /* The one local action that moves the hash, and the only reason it may be
     one: `leaveChallenge` restores *this* window's own parked run —
     `rehydrate(prev.parked) ?? createRun(undefined, prev.bestAnte)` — which is
     a different run on every peer, and a fresh random seed where nothing is
     parked. Broadcast, one click put every peer on a state of its own with no
     hash comparison left to notice: `hashing.due` is set by `endTrick` alone,
     and every peer then sits on `menu: "start"`, where nextTick returns null
     and no further trick ever resolves. So the two result screens that offer
     it hang the session up in the same click, and the window that goes back to
     its own roguelike stops being a peer instead of sequencing its own run's
     ticks into a race the others are still playing. */
  leaveChallenge: "local",
  /* The second local action that moves the hash, argued rather than cited —
     protocol.test.ts pins the exception list at length two and fails if a
     third joins it with no argument of its own. `resumeGame` restores this
     window's own localStorage slot: a different game on every peer, and a
     fresh unstarted one on a peer whose slot is empty, so it could never be
     broadcast. Unlike `leaveChallenge` it does not have to hang the session
     up itself, because it cannot be reached inside one at all — the start
     menu's Single player door hangs the session up in the same click that
     opens the single-player screen, through the "hangup" modal's confirm, so
     the window has stopped being a peer before the screen that dispatches
     `resumeGame` is drawn — and every dispatch site is a `MoveButton` too, so
     no chair-holder ever sends it and `guestMay` is never asked to admit
     it. */
  resumeGame: "local",

  /* a seat's own decisions */
  declare: "seat",
  finishSwap: "seat",
  pickSideCard: "seat",
  acceptSooli: "seat",
  declineSooli: "seat",
  sooliGive: "seat",
  sooliReturn: "seat",
  startSooliPlay: "seat",
  playCard: "seat",
  layCards: "seat",
  passLaydown: "seat",
  buy: "seat",
  reroll: "seat",
  sellJoker: "seat",
  sellSideCard: "seat",
  useConsumable: "seat",
  revealRps: "seat",
  pxPass: "seat",
  pxRest: "seat",
  pxPlay: "seat",
  pxDiscard: "seat",

  /* the run's flow */
  newRun: "flow",
  startBlind: "flow",
  skipBlind: "flow",
  startChallenge: "flow",
  nextDeal: "flow",
  toShop: "flow",
  nextBlind: "flow",

  /* the clock's */
  aiDeclare: "auto",
  aiSooli: "auto",
  turnDeclared: "auto",
  finishDeclare: "auto",
  aiPlay: "auto",
  resolveTrick: "auto",
  endTrick: "auto",
  showHandResult: "auto",
  aiLaydown: "auto",
  resolveRps: "auto",
  showRpsOver: "auto",
  aiPolitix: "auto",
};

export const scopeOf = (a: Action): Scope => SCOPE[a.type];

/* The host's admission test, and the only place a peer's authority is
   decided. A guest is a person you know, not a threat model — but a build one
   version out of step, or a stale timer, is a mistake worth refusing at the
   door rather than applying. */
export function guestMay(a: Action, seat: Seat | null): boolean {
  const scope = SCOPE[a.type];
  /* A peer with no chair may do nothing at all, and this clause has to come
     first: a shared table is a human at a screen and would otherwise pass the
     flow test below, click Continue and move a match it is only watching.
     One branch in one pure function is the whole of the read-only rule on the
     host's side. */
  if (seat === null) return false;
  if (scope === "flow") return true;
  if (scope !== "seat") return false;
  /* Every seat action carries `p`; the union guarantees it, and reading it
     through a narrow shape keeps this function free of the fifteen cases. */
  return (a as { p?: Seat }).p === seat;
}

/* ============================ the desync hash ============================
   A divergence caught late is unattributable, so every peer hashes the state
   at the end of each trick and the host compares.

   A hand's uids are *sorted* before hashing: reorderHand is local, so a
   guest's own drag must not read as a divergence. Everything else is compared
   in the order the game keeps it in. */
function fnv1a(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

export function hashState(g: GameState): string {
  const hands = g.hands.map((h) =>
    h
      .map((c) => c.uid)
      .slice()
      .sort()
      .join(","),
  );
  const purses = g.economies.map(
    (e) =>
      `${e.money}:${e.jokers.map((j) => j.id).join("+")}:${e.consumables.map((c) => c.id).join("+")}`,
  );
  return fnv1a(
    [
      g.seed,
      g.rngState,
      g.uidSeq,
      /* Who is human decides whose clock ticks — nextTick returns null for a
         "human" seat — so a peer that thinks a chair is AI runs a step no
         other peer ever sends. It is the sharpest field here. */
      g.seats.join(","),
      g.challenge ?? "-",
      g.raceDeal,
      g.raceScores.join("/"),
      g.phase,
      g.turn,
      g.leader,
      g.trickNo,
      g.tricks.join("/"),
      g.dealsLeft,
      g.ante,
      g.blindIdx,
      g.mode ?? "-",
      g.declIdx,
      g.declUp,
      g.sooliSeat ?? "-",
      g.trick.map((t) => `${t.p}${t.card.uid}`).join(","),
      hands.join("|"),
      purses.join("|"),
      /* Rock-Paper-Scissors carries no state anywhere above — mode, phase
         and hands are already covered — but this mode's whole outcome lives
         in three fields none of the lines above reach. */
      g.rpsRound,
      g.rpsWins.join("/"),
      g.rpsCards.map((c) => c?.uid ?? "-").join(","),
      /* Appended only for a Politix state, so the input for every other mode
         is byte-identical to what it was before the mode could be hosted. */
      ...(g.politix ? [politixHash(g.politix)] : []),
    ].join(";"),
  );
}

function politixHash(px: NonNullable<GameState["politix"]>): string {
  const uids = (cs: readonly { uid: string }[]) => cs.map((c) => c.uid).join(",");
  return [
    px.turn,
    px.turnNo,
    px.event ?? "-",
    px.party.map((p) => p ?? "-").join(","),
    px.politicians.map((p) => p ?? "-").join(","),
    px.hands.map((h) => uids(h.slice().sort((a, b) => (a.uid < b.uid ? -1 : 1)))).join("|"),
    uids(px.draw),
    uids(px.discard),
    uids(px.voterDeck),
    uids(px.table),
    px.scandals.map(uids).join("|"),
    px.burn.map((c) => c?.uid ?? "-").join(","),
    PX_PARTIES.map((id) => px.collected[id].join(",")).join("/"),
    PX_PARTIES.map((id) => px.turns[id]).join("/"),
    px.playedThisTurn ? 1 : 0,
    px.tookThisTurn ? 1 : 0,
  ].join("~");
}

/* Which actions ask the peers to compare hashes afterwards. A refused action
   leaves every peer in the same state, so comparing after one costs a message
   and says nothing false. */
const HASH_AFTER = new Set<Action["type"]>([
  "endTrick",
  "resolveRps",
  "pxPass",
  "pxRest",
  "pxPlay",
  "pxDiscard",
  "aiPolitix",
]);
export const hashAfter = (a: Action): boolean => HASH_AFTER.has(a.type);

/* ============================ the messages ============================ */

export type NetMsg =
  /* a guest, at the door, saying which of the two things it is */
  | { t: "hello"; v: number; as: GuestRole; name?: string }
  /* the host, naming the guest's seat — or `null` for the shared table, which
     holds none */
  | { t: "welcome"; v: number; seat: Seat | null; id?: string }
  /* the host's authoritative pre-game roster */
  | { t: "lobby"; players: readonly RoomPlayer[] }
  /* the host, numbering an action. This is the only thing that moves a
     guest's state. */
  | { t: "act"; n: number; a: Action }
  /* a guest, asking for one */
  | { t: "req"; a: Action }
  | { t: "hash"; n: number; h: string }
  /* The host, saying whether a shared display is in the room — raised the
     moment one is welcomed, lowered the moment it is gone, and repeated after
     every welcome so a player admitted later hears it too. A property of the
     session, never of GameState: see Net.tableHere. */
  | { t: "table"; on: boolean }
  /* A guest whose link just re-opened, naming the next action number it
     needs. Not an action itself — it moves nothing on either side until the
     host's `catchup` answers it — so hashState, SCOPE, scopeOf and guestMay
     are untouched by it. */
  | { t: "resume"; v: number; from: number }
  /* The host's ordered answer: exactly the actions numbered `from`..`seq.n`,
     for the guest to replay through the same path `act` uses. */
  | { t: "catchup"; from: number; acts: readonly Action[] }
  | { t: "bye" };

const isSeat = (x: unknown): x is Seat => x === 0 || x === 1 || x === 2 || x === 3;
/* Both new messages name an action number, and zero is never a valid one:
   the numbered stream starts at one. */
const isPosInt = (x: unknown): x is number =>
  typeof x === "number" && Number.isInteger(x) && x >= 1;

/* Only `welcome` may carry no seat, so the null-accepting variant is its own
   rather than a widening of the test every other field uses. */
const isChair = (x: unknown): x is Seat | null => x === null || isSeat(x);

const isPeerId = (x: unknown): x is string =>
  typeof x === "string" && x.length > 0 && x.length <= 128;

const isRoomPlayer = (x: unknown): x is RoomPlayer => {
  if (typeof x !== "object" || x === null) return false;
  const p = x as Record<string, unknown>;
  return (
    isPeerId(p.id) &&
    typeof p.name === "string" &&
    normalizePlayerName(p.name) === p.name &&
    isChair(p.seat)
  );
};

export function normalizePlayerName(name: string): string | null {
  const normalized = name.trim();
  return normalized.length > 0 && normalized.length <= PLAYER_NAME_MAX ? normalized : null;
}

/* An action off the wire is a stranger's object: it is accepted only if its
   type is one this build classifies. The reducer's own guards do the rest —
   every seat-carrying case already refuses a seat that is not "human". */
const isAction = (x: unknown): x is Action => {
  if (typeof x !== "object" || x === null) return false;
  const a = x as Record<string, unknown>;
  if (typeof a.type !== "string" || !Object.hasOwn(SCOPE, a.type)) return false;
  if (a.type === "aiSooli")
    return (
      isSeat(a.p) &&
      (a.phase === "soolioffer" ||
        a.phase === "sooligive" ||
        a.phase === "soolireturn" ||
        a.phase === "sooliready")
    );
  return true;
};

/* Never throws, for any string. A dropped frame, a truncated write or an old
   build is not something the app may die on, and a peer's message is the one
   input here that nothing in this project produced. */
export function parseMsg(text: string): NetMsg | null {
  const raw: unknown = safeJson(text);
  if (typeof raw !== "object" || raw === null) return null;
  const m = raw as Record<string, unknown>;
  switch (m.t) {
    case "hello":
      /* A version 1 hello carries no `as` at all and meant a player every
         time, so it reads as one here rather than being refused — the version
         gate is the host's job and this function's job is never to throw. */
      if (typeof m.v !== "number") return null;
      if (m.as === "table")
        return m.name === undefined ? { t: "hello", v: m.v, as: "table" } : null;
      if (m.name === undefined) return { t: "hello", v: m.v, as: "player" };
      if (typeof m.name !== "string") return null;
      {
        const name = normalizePlayerName(m.name);
        return name === null ? null : { t: "hello", v: m.v, as: "player", name };
      }
    case "welcome":
      if (typeof m.v !== "number" || !isChair(m.seat)) return null;
      if (m.id === undefined) return { t: "welcome", v: m.v, seat: m.seat };
      return isPeerId(m.id) ? { t: "welcome", v: m.v, seat: m.seat, id: m.id } : null;
    case "lobby":
      return Array.isArray(m.players) && m.players.every(isRoomPlayer)
        ? { t: "lobby", players: m.players }
        : null;
    case "act":
      return typeof m.n === "number" && isAction(m.a) ? { t: "act", n: m.n, a: m.a } : null;
    case "req":
      return isAction(m.a) ? { t: "req", a: m.a } : null;
    case "hash":
      return typeof m.n === "number" && typeof m.h === "string"
        ? { t: "hash", n: m.n, h: m.h }
        : null;
    case "table":
      return typeof m.on === "boolean" ? { t: "table", on: m.on } : null;
    case "resume":
      return typeof m.v === "number" && isPosInt(m.from)
        ? { t: "resume", v: m.v, from: m.from }
        : null;
    case "catchup":
      return isPosInt(m.from) &&
        Array.isArray(m.acts) &&
        m.acts.length <= RESUME_LOG_MAX &&
        m.acts.every(isAction)
        ? { t: "catchup", from: m.from, acts: m.acts }
        : null;
    case "bye":
      return { t: "bye" };
    default:
      return null;
  }
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

export const encodeMsg = (m: NetMsg): string => JSON.stringify(m);
