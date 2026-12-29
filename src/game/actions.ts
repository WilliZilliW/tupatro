import type {
  ChallengeId,
  MenuView,
  Modal,
  Mode,
  PxGroup,
  PxSpecial,
  PxTactic,
  Seat,
  SeatKind,
  SortMode,
} from "./types";

/* Every state change goes through one of these. The ones marked "auto" are
   dispatched by the clock itself (see schedule.ts); the player never sends
   them.

   A player action names the seat it acts for. The reducer checks that seat is
   marked "human" in g.seats and, where the phase is turn-based, that it is
   that seat's turn — the state is seat-absolute, so nothing may assume the
   sender is seat 0. The five economy actions carry a seat for the same reason:
   the wallet they charge is economies[p], not the run's. */

export type Action =
  /* the run */
  /* `seat` is the chair the lobby seated the player in; omitted it is 0, which
     is where every run started before the lobby existed. `seats` is the whole
     table, which only a hosted game has an opinion about: it names every
     chair at once, so one to four of them can be human. Given both, `seats`
     wins — it is the more specific statement. */
  | { type: "newRun"; seed?: string; seat?: Seat; seats?: [SeatKind, SeatKind, SeatKind, SeatKind] }
  | { type: "startBlind" }
  | { type: "skipBlind" }
  /* challenges */
  /* `seats` is the whole table at once, which is what the lobby's four chairs
     say: one kind per chair, so any number of people from one to four, and
     partners as well as opponents. Omitted, the reducer seats one human in the
     parked run's own chair — which is the board Tuppi-Rummikub has always had.
     An all-AI table is expressible here and refused by a runtime guard in the
     reducer, because nextTick would stall on it at the first player-gated
     phase and never deal a card. */
  | {
      type: "startChallenge";
      id: ChallengeId;
      seed?: string;
      seats?: [SeatKind, SeatKind, SeatKind, SeatKind];
      /* Politix only: how many play. Anything but 2, 3 or 4 is read as 3. */
      players?: 2 | 3 | 4;
    }
  | { type: "leaveChallenge" }
  /* Rock-Paper-Scissors: the player's own card, revealed by uid out of its
     own hand, and the auto step that reveals both and moves the match on.
     showRpsOver is a second auto step for the final round alone: resolveRps
     leaves the match decided with the last round still on the felt, and this
     is what opens the result screen a few seconds later, so the player sees
     how the match actually ended before it is covered. */
  | { type: "revealRps"; p: Seat; uid: string }
  | { type: "resolveRps" } /* auto */
  | { type: "showRpsOver" } /* auto */
  /* Politix: every turn begins with an automatic draw; a seat then passes,
     rests (shedding burnout) or plays, and a human past the hand limit at the
     end of the turn discards down to it. aiPolitix is the
     clock's, one action for whatever pxMove decides. */
  | { type: "pxPass"; p: Seat }
  | { type: "pxRest"; p: Seat }
  | {
      type: "pxPlay";
      p: Seat;
      group: PxGroup | null;
      tactic: PxTactic | null;
      cards: string[];
      specials: PxSpecial[];
    }
  | { type: "pxDiscard"; p: Seat; uids: string[] }
  | { type: "aiPolitix"; p: Seat } /* auto */
  /* Resumes a saved slot — the main run's own key, or one of the three
     challenge slots. `saved` is `unknown` because it is exactly what
     save.ts's `rehydrate`/`resumable` takes, read raw off disk by the
     single-player screen, and it never crosses the wire: what it restores is
     this window's own storage, a different game on every peer. */
  | { type: "resumeGame"; saved: unknown }
  /* the laydown */
  | { type: "layCards"; p: Seat; combos: string[][] }
  | { type: "passLaydown"; p: Seat }
  | { type: "aiLaydown" } /* auto */
  /* the side deck */
  | { type: "pickSideCard"; p: Seat; uid: string }
  | { type: "finishSwap"; p: Seat }
  /* the declaration */
  | { type: "aiDeclare" } /* auto */
  | { type: "declare"; p: Seat; decl: Mode }
  | { type: "turnDeclared" } /* auto */
  | { type: "finishDeclare" } /* auto */
  /* sooli */
  | { type: "acceptSooli"; p: Seat }
  | { type: "declineSooli"; p: Seat }
  | { type: "sooliGive"; p: Seat; uid: string }
  /* `p` is the soloist's partner, choosing the card that goes back. */
  | { type: "sooliReturn"; p: Seat; uid: string }
  | { type: "startSooliPlay"; p: Seat }
  | {
      type: "aiSooli";
      p: Seat;
      phase: "soolioffer" | "sooligive" | "soolireturn" | "sooliready";
    } /* auto */
  /* tricks */
  | { type: "playCard"; p: Seat; uid: string }
  | { type: "aiPlay" } /* auto */
  | { type: "resolveTrick" } /* auto */
  | { type: "endTrick" } /* auto */
  | { type: "showHandResult" } /* auto */
  | { type: "nextDeal" }
  /* the shop */
  | { type: "toShop" }
  | { type: "buy"; p: Seat; index: number; replace?: number }
  | { type: "reroll"; p: Seat }
  | { type: "sellJoker"; p: Seat; index: number }
  | { type: "sellSideCard"; p: Seat; index: number }
  | { type: "nextBlind" }
  /* consumables */
  | { type: "useConsumable"; p: Seat; index: number }
  /* the hand */
  | { type: "setSortMode"; p: Seat; mode: SortMode }
  | { type: "reorderHand"; p: Seat; uids: string[] }
  | { type: "moveCard"; p: Seat; uid: string; dir: -1 | 1 }
  /* the interface */
  | { type: "showMenu"; view: MenuView }
  | { type: "closeMenu" }
  | { type: "openModal"; modal: Modal }
  | { type: "closeModal" }
  | { type: "dismissToast"; id: number }
  | { type: "clearPop" };
