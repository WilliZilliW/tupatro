import { useState } from "react";
import { SEATS } from "../../game/constants";
import { CHALLENGES } from "../../game/content";
import { readPolitixScores, readRaceScores, readRpsScores } from "../../game/storage";
import { useDispatch, useGameState } from "../../hooks/useGame";
import { useNet } from "../../hooks/useNet";
import { useI18n } from "../../i18n/useI18n";
import { playsChair } from "../../net/seating";
import { codeInHash } from "../../net/signal";
import { cx } from "../cx";
import { MoveButton } from "../MoveButton";
import { Overlay } from "../Overlay";
import { QrCode } from "../net/QrCode";
import type { ChairState, Net, NetChair, SdpProblem } from "../../hooks/netContext";
import type { LobbyId, MatchId, Seat } from "../../game/types";
import type { LocaleKey } from "../../i18n";
import { PLAYER_NAME_MAX, type GuestRole, type RoomPlayer } from "../../net/protocol";

/* The lobby, which is where a game with other people is configured: the
   Tuppikilpa race and Traditional Tuppi, the two match modes. It is
   multiplayer-only. The roguelike left it with the door that used to open it —
   the start menu's Multiplayer button is what raises it now, and everything
   played against nobody but the game is behind Single player instead. That is
   why there is no roguelike gate here any more and no line explaining one: the
   mode the gate refused cannot be picked, cannot be typed and cannot be sent.

   The four chairs are the whole of who plays: each of them is this window's
   own player, an open chair a peer connects to, or the game. Start turns the
   chairs into `seats` and dispatches `startChallenge`, which offline goes
   straight to the reducer and in a session is numbered and broadcast like any
   other flow action.

   Nobody picks a chair by hand any more, and the first page no longer offers
   to. In a room the chairs follow the roster: devices enter by name, the host
   places every one of them, and Start freezes that map. On the code swap
   there is no roster to place anybody from, so taking a chair opens the other
   three and whichever nobody answers is played by the game. A You / Open / AI
   table drawn before either of those happened decided nothing on the room
   route — openRoom() throws every kind away — and stood on the same page as
   the line saying the host places the players once they have joined.

   Who sits where is not a rule of tuppi — the club's sheet and korttipeliopas
   both state every positional rule relative to the dealer or the elder hand,
   and neither names a seat for anybody. What the seat changes is which hand a
   given seed deals and where the rotating deal puts you.

   The chair rows are the seats in engine order, not the deal order: the
   dealer rotates on every startBlind and nextDeal, so "you declare first
   here" would be false after one deal.

   Everything the exchange needs is component-local useState or the net
   context. None of it is on GameState and none of it is in the save: the run
   this configures does not exist until Start is clicked, and a session is a
   property of the window.

   Like the end screens and the single-player screen, this reads a board while
   it renders — a mode's best result is not part of GameState — and it reads it
   through game/storage.ts, which is the one door. */

const WHY: Record<SdpProblem, LocaleKey> = {
  empty: "net.bad.empty",
  format: "net.bad.format",
  version: "net.bad.version",
  kind: "net.bad.kind",
  decode: "net.bad.decode",
  refused: "net.bad.refused",
};

/* An invitation that has been answered, whichever thing answered it. Both are
   the end of the exchange: the device is here, and a chair claimed by the
   shared display is as settled as one a player took — the game plays it.
   Drawing the code, the QR, the answer box and a live Connect after that is a
   control that lies, and clicking it hands a second answer to a connection
   that is already stable, which the browser rejects. */
const settled = (s: ChairState): boolean => s === "connected" || s === "table";

/* A named player in the room's roster who is not this window. `openLobby` puts
   the host itself in `players` under ROOM_HOST_ID, so every question about
   company has to exclude it: `players.length` is 1 on a room nobody has
   answered. */
const isOther = (player: RoomPlayer): boolean => player.id !== "host";

/* How many other people are in the room: the number the host compares against
   the people they are on a call with. A welcomed display is not a player — it
   holds no chair and lobby.tableSeated is its own line — so it is not counted
   here. */
const othersInRoom = (net: Net): number => net.players.filter(isOther).length;

const CHAIR_STATE: Record<NetChair["state"], LocaleKey> = {
  idle: "lobby.chairIdle",
  inviting: "lobby.chairInviting",
  waiting: "lobby.chairWaiting",
  connected: "lobby.chairConnected",
  failed: "lobby.chairFailed",
  table: "lobby.chairTable",
};

/* Which of the two things a joining device is. The suggestion is a plain width
   read on the first render — not a media query and not a device class — with
   900 putting a landscape phone (844) under it and a tablet or a laptop over
   it. It is a suggestion the player can override in either direction, and
   nothing in the game reads it again. */
const TABLE_WIDTH = 900;

/* Which side of the code swap a window is on: starting one, or holding a code
   somebody sent. It is the player's own answer — see the switch in OtherWays —
   and it is component state, never GameState and never in the save, like every
   other thing this screen configures before a session exists. */
type SwapSide = "host" | "join";

const SIDE_LABEL: Record<SwapSide, LocaleKey> = {
  host: "lobby.sideHost",
  join: "lobby.sideJoin",
};

const SIDE_DEK: Record<SwapSide, LocaleKey> = {
  host: "lobby.sideHostDek",
  join: "lobby.sideJoinDek",
};

const AS_LABEL: Record<GuestRole, LocaleKey> = {
  player: "lobby.asPlayer",
  table: "lobby.asTable",
};

const AS_DEK: Record<GuestRole, LocaleKey> = {
  player: "lobby.asPlayerDek",
  table: "lobby.asTableDek",
};

function Copy({ text }: { text: string }) {
  const { t } = useI18n();
  const [done, setDone] = useState(false);
  return (
    <button
      className="btn small"
      onClick={() => {
        void navigator.clipboard?.writeText(text);
        setDone(true);
      }}
    >
      {t(done ? "btn.copied" : "btn.copy")}
    </button>
  );
}

/* One side's code in the swap, three ways to move it: read it, copy it, or
   point a camera at it. The QR carries the page's own address with the code in
   the fragment, so a phone's camera app opens the game with the box already
   filled. */
function CodeBlock({ code, label }: { code: string; label: string }) {
  const { t } = useI18n();
  return (
    <div className="codeblock">
      <textarea className="codebox" readOnly value={code} rows={3} aria-label={label} />
      <QrCode text={joinUrl(code)} label={t("lobby.qrAlt")} />
      <div className="row">
        <Copy text={code} />
      </div>
    </div>
  );
}

const joinUrl = (code: string): string =>
  `${window.location.origin}${window.location.pathname}#j=${code}`;

/* The room's code, which is the whole invitation on that route: eight
   characters, read out loud. No QR and no answer to carry back — the point of
   a room is that nothing has to be moved between the players but this. */
function RoomCode({ code }: { code: string }) {
  const { t } = useI18n();
  return (
    <div className="roomcode">
      <span className="netlabel">{t("lobby.roomCode")}</span>
      <strong className="roomchars">{code}</strong>
      <Copy text={code} />
    </div>
  );
}

export function Lobby() {
  const dispatch = useDispatch();
  const { runStarted, challenge } = useGameState();
  const net = useNet();
  const { t, fmt, seatName } = useI18n();
  const fromLink = codeInHash(window.location.hash);
  /* Which page of the lobby is showing. The table is where every visit starts
     and the other three are its own buttons away, except for one case: a #j=
     link carries a code only the code swap can use, so a window opened from
     somebody's QR lands on that page instead of walking to it. "open" is the
     host-setup step: the name field, the mode picker and the real Open a
     room action, none of which the table itself asks for any more. */
  const [view, setView] = useState<"pick" | "open" | "join" | "more">(
    fromLink !== null ? "more" : "pick",
  );
  /* Which side of the swap this window is on. The link seeds it — a #j= code
     is a code somebody sent you, and pasting it is the only thing it is for —
     and the page's own switch is what changes it afterwards. It was inferred
     before, from the link and the door the lobby was opened by, and the
     inference was wrong in both directions: every route that is not a link
     reaches the page by button, so a player handed a raw code had nowhere to
     paste it, while a window opened from somebody's QR could only be the
     joining side until it left the page. A situation the player can state in
     one click is not a thing to guess at. */
  const [side, setSide] = useState<SwapSide>(fromLink !== null ? "join" : "host");
  const [hostCode, setHostCode] = useState(fromLink ?? "");
  const [roomCode, setRoomCode] = useState("");
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [tableAnswer, setTableAnswer] = useState("");
  const [joinAs, setJoinAs] = useState<GuestRole>(() =>
    window.innerWidth >= TABLE_WIDTH ? "table" : "player",
  );

  const mine = (net.chairs.find((c) => c.kind === "me") ?? net.chairs[0]).seat;
  /* Rock-Paper-Scissors plays chairs 0 and 1 and nobody else, so a chair the
     mode does not seat is neither offered a code nor waited on. planFor builds
     the one-chair plan when the mode is already chosen, but the picker is drawn
     beside Start as well, so a host can arrive here with a three-chair plan and
     then choose this mode: those two invitations belong to no seat the match
     will use, and gating Start on them would leave it disabled for ever.
     seatsFor() in useNetGame answers the same question on the click — the mode
     decides which chairs a match seats, wherever the plan came from. */
  const plays = (c: NetChair) => playsChair(net.match, c.seat, net.pxPlayers);
  const sitsOutKey = net.match === "politix" ? "lobby.pxSitsOut" : "lobby.rpsSitsOut";
  const open = net.chairs.filter((c) => c.kind === "open" && plays(c));
  /* A chair an actual peer or the shared table already answered, but the
     mode just chosen does not seat — planFor built its invitation before this
     mode was picked, and nothing closes a live connection on a mode switch,
     the same "gating Start would leave it disabled for ever" argument above
     for the opposite case: an unanswered chair the mode drops is nobody's
     problem, but an answered one is a person, and hiding their block from
     `open` — which switching plays() out from under them would do on its own
     — would start the match with them still connected, silently refused by
     every action they send with no line anywhere saying why. Gated on Start
     instead: rendered alongside the ordinary chairs so the host is told, and
     `ready` below refuses until the host resolves it — by hanging up and
     inviting fresh, since this route has no "unassign and carry on" the room
     route's roster affords. */
  const stray = net.chairs.filter((c) => c.kind === "open" && !plays(c) && settled(c.state));
  /* A chair answered by the shared table is settled too: the device is here,
     it holds no chair, and the game plays that one. Waiting for it to become
     "connected" would leave Start disabled for ever.

     The display's own invitation gates nothing, and cannot: it is built for
     every code-swap host now, so an unanswered one says only that nobody has
     answered a code most hosts never hand out — gating on it would leave every
     one of them with a Start that never enables. Connected before Start is
     still the display's one precondition, since there is no reconnect and the
     host refuses a late arrival, and lobby.tableDek in its own block is what
     says so. */
  const ready =
    (open.length > 0 || net.tableInvite !== null) &&
    open.every((c) => settled(c.state)) &&
    stray.length === 0;
  /* How many other people are in the room, for the room-first page's own
     lines. It is the roster and not an open data channel: a RoomPlayer other
     than the host exists only once hostSession's `hello` case admitted it,
     which is the same honest signal onGuest gives the other route. */
  const others = othersInRoom(net);
  /* And the code swap's own version of that question, kept separate because
     the two pages count different things: a room has no chair invitations and
     no tableInvite of its own, while here a settled display *is* a device that
     turned up — it just holds no chair. Sharing one predicate would count a
     display on the room page, where a display is not a player. */
  const nobodyAnswered =
    !net.chairs.some((c) => settled(c.state)) &&
    !(net.tableInvite !== null && settled(net.tableInvite.state));
  /* The code swap's alone state: the exchange has nothing left to wait for and
     no device turned up, so the click starts a match of one. It is what the
     consequence line and the Start label are both drawn from, because a button
     that says one thing while the line above it says another is the untruth
     this page had, moved one element down. While a chair is still unanswered
     the label stays btn.startMatch: that Start is disabled, and naming the
     alone case there would promise an outcome the button cannot deliver. */
  const startsAlone = ready && nobodyAnswered;
  /* Back goes to the start menu, which is the only door left: Hang up lives
     in this footer now, so leaving the lobby no longer has to pass a view that
     held it. */
  const back = () => dispatch({ type: "showMenu", view: "start" });
  /* Hang up, wherever a session is live: the host's two pages, the guest's and
     the shared table's. It was behind the Multiplayer door, which is gone, and
     a player with no way to leave a session is a player who has to reload. */
  const hangUp = net.live && (
    <button className="btn ghost" onClick={net.hangUp}>
      {t("btn.hangUp")}
    </button>
  );
  /* The way back onto the felt from a menu opened mid-session, moved here from
     the start menu: the label reads the game already behind the menu, never
     the session, so an open room with no match started yet still reads "Back
     to game" rather than "Back to match". Gated on net.live even though every
     page below already branches on net.role — role !== "off" is exactly what
     live means, but the clause is written out so a live-gated control reads
     as one at the call site rather than depending on which page it sits on. */
  const returnLabel =
    challenge === "rummikub"
      ? "lobby.returnChallenge"
      : challenge !== null
        ? "lobby.returnMatch"
        : "lobby.returnGame";
  const returnBtn = net.live && runStarted && (
    <button className="btn ghost" onClick={() => dispatch({ type: "closeMenu" })}>
      {t(returnLabel)}
    </button>
  );
  /* Both modes park the run behind the menu rather than destroying it, so
     neither Start confirms anything — the same reason the alternate rule sets
     have never confirmed. */
  const start = () => net.start();
  /* Neither route has a timeout — useGameLoop is the only timer — so a blocked
     relay and a host who has not started yet look exactly alike: silence. The
     escape is therefore offered for the whole wait rather than after a failure
     nobody can detect, and it hangs up on the way out, because a room session
     is live from the moment it is opened or entered. */
  const toOtherWays = () => {
    net.hangUp();
    setView("more");
  };
  /* Offered only while somebody could still arrive. With every chair taken by
     me, a player at this screen or the game there is nothing to wait for and
     no room that can fill, and lobby.noChairs already says what to do about
     that — "if nothing is happening" would suggest something might still be
     coming. */
  const waiting = open.length > 0 && !ready;
  const roomEscape = (
    <div className="netescape">
      <p className="dek">{t("lobby.roomTrouble")}</p>
      <div className="row">
        <button className="btn small ghost" onClick={toOtherWays}>
          {t("btn.otherWays")}
        </button>
      </div>
    </div>
  );

  const validName = net.name.trim().length > 0 && net.name.trim().length <= PLAYER_NAME_MAX;

  /* ==================== the room-first host lobby ==================== */
  if (net.role === "host" && net.room)
    return (
      <Overlay>
        <h2>{t("lobby.roomTitle")}</h2>
        <p className="dek">{t("lobby.roomDek")}</p>
        <RoomCode code={net.room} />
        {/* Who is actually here, drawn above the roster and the picker rather
            than beside the button. The panel scrolls on a 500px window and
            these three lines are the ones the click needs — drawn after the
            chair selects and the mode's own prose they sat ~140px below the
            fold, unread, on the page whose whole point is that the host stops
            being told the opposite. "Most important content first", the same
            rule the declaration panel and the shop's replace picker each
            learned the hard way.

            Four paragraphs and no wrapper: a div with no rule of its own is
            the trap `.railpage` recorded, and these lines need no box that
            `.dek` and `.warn` do not already give them. */}
        {/* The number, in all three states. The roster below is a list of one
            while nobody has answered, and net.canStart cannot tell the host
            the difference: it answers seating only, and the host seating
            itself satisfies it. */}
        <p className="dek">{t("lobby.othersHere", { n: fmt(others) })}</p>
        {/* Starting alone stays the host's to choose — Start is not gated on a
            second peer — but it is not a choice to make by accident: the first
            numbered action takes seq.n to 1 and hostSession refuses every
            later arrival for the rest of the match, with no reconnect and no
            catch-up. So the consequence is stated, and "Everyone is here." is
            withheld until somebody else actually is. */}
        {others === 0 && <p className="warn">{t("lobby.alone")}</p>}
        {net.canStart ? (
          others > 0 && <p className="dek">{t("lobby.allHere")}</p>
        ) : (
          <p className="dek">{t("lobby.needAssignments")}</p>
        )}
        {/* The display is not a player and does not turn the alone line off,
            but it is here, so it is read with the rest of who is here rather
            than under the mode picker. lobby.tableSeated is the display's own
            second-person line ("this device is..."); the host needs a line
            about the display, not one written as if it were reading its own
            screen.

            Read from net.tableHere, the flag onTables sets and lowers, rather
            than net.tableInvite — the room writes no invitation of its own,
            and a value that only ever goes true is not an indication. */}
        {net.tableHere && <p className="dek">{t("lobby.tableJoined")}</p>}
        <h3>{t("lobby.players")}</h3>
        <div className="seatpicks">
          {net.players.map((player) => (
            <div key={player.id} className="seatpick">
              <span className="who">{player.name}</span>
              <span className="dek">
                {player.seat === null ? t("lobby.unassigned") : seatName(player.seat, net.seat)}
              </span>
              {player.id !== "host" && (
                <button className="btn small ghost" onClick={() => net.removePlayer(player.id)}>
                  {t("lobby.removePlayer")}
                </button>
              )}
            </div>
          ))}
          {/* The display, read with the rest of who is here rather than only
              in the prose above. No button: it holds no chair, and
              net.removePlayer takes a RoomPlayer id the lobby never receives
              for it — a button that cannot act is the control MoveButton.tsx
              exists to forbid. */}
          {net.tableHere && (
            <div className="seatpick tablerow">
              <span className="who">{t("lobby.tableWho")}</span>
              <span className="dek">{t("lobby.tableNoChair")}</span>
            </div>
          )}
        </div>
        {/* Rock-Paper-Scissors seats only rpsSeats' own pair — chairs 2 and 3
            play nobody, since rpsCards/rpsWins are team-indexed and both
            chairs would write the same slot for any humans placed there — so
            while that mode is chosen the list offers only chairs 0 and 1, and
            lobby.rpsTwo says why net.canStart still refuses a third
            unassigned player: canStart is unchanged, seating only, and a
            player this list cannot seat anywhere simply never satisfies it. */}
        {net.match === "rps" && <p className="dek">{t("lobby.rpsTwo")}</p>}
        {net.match === "politix" && <PxChairsLine />}
        <div className="seatpicks">
          {net.chairs
            .filter((chair) => playsChair(net.match, chair.seat, net.pxPlayers))
            .map((chair) => {
              const assigned = net.players.find((player) => player.seat === chair.seat);
              return (
                <label key={chair.seat} className="seatpick">
                  <span className="av">{SEATS[chair.seat].short}</span>
                  <span className="who">{seatName(chair.seat, net.seat)}</span>
                  <span className="netlabel">{t("lobby.assignSeat")}</span>
                  <select
                    value={assigned?.id ?? ""}
                    onChange={(event) => {
                      if (event.target.value) net.assignPlayer(event.target.value, chair.seat);
                      else if (assigned) net.assignPlayer(assigned.id, null);
                    }}
                  >
                    <option value="">{t("lobby.emptyChair")}</option>
                    {net.players.map((player) => (
                      <option key={player.id} value={player.id}>
                        {player.name}
                      </option>
                    ))}
                  </select>
                </label>
              );
            })}
        </div>
        <ModePick />
        {/* The connection explanation, moved here from the first page: it is
            true of a session that exists, not of a chair table nobody has
            opened yet, and a room that exists is exactly what this branch is.
            Drawn under the roster and the mode picker for the same reason
            those sit above roomEscape — the click needs the readiness lines,
            the roster and the chair assignment first, and an explanation
            above them is the #declpanel mistake again. lobby.roomRelay names
            the room specifically (Nostr, public relays), which is honest
            here because net.room is truthy in this branch by construction. */}
        <p className="dek">{t("lobby.readable")}</p>
        <p className="dek">{t("lobby.roomRelay")}</p>
        {roomEscape}
        <div className="row lobbyfoot">
          {/* The same button and the same enablement; only the label says
              which of the two things the click does. */}
          <MoveButton className="btn" disabled={!net.canStart} onClick={start}>
            {t(others > 0 ? "btn.startMatch" : "btn.startAlone")}
          </MoveButton>
          {returnBtn}
          {hangUp}
          <button className="btn ghost" onClick={back}>
            {t("btn.back")}
          </button>
        </div>
      </Overlay>
    );

  /* ==================== the host's table ==================== */
  if (net.role === "host")
    return (
      <Overlay>
        <h2>{t(net.room ? "lobby.roomTitle" : "lobby.hostTitle")}</h2>
        {/* The character's name, not seatName's "You": "sitting in You\'s chair"
            says nothing, and which chair the host took is the one fact this
            line carries. */}
        <p className="dek">
          {t(net.room ? "lobby.roomDek" : "lobby.hostDek", { who: SEATS[mine].name })}
        </p>
        {net.room && <RoomCode code={net.room} />}
        {/* Why there is one chair's code here and not three — the same line the
            room host's chair list carries, for the same reason. */}
        {net.match === "rps" && <p className="dek">{t("lobby.rpsTwo")}</p>}
        {net.match === "politix" && <PxChairsLine />}
        {open.length === 0 && <p className="dek">{t("lobby.noChairs")}</p>}
        {/* Every open chair has answered — or there was none to answer — but
            that is not the same as somebody being here: with no chair open and
            nothing but an unanswered display invitation, "Everyone is here."
            is a claim about an empty table. Start stays enabled either way;
            the sentence is what changes.

            Drawn above the chairs rather than above the footer, for the reason
            the room page's block is: one code, one QR and one answer box per
            chair is 662px of panel in a 500px window, so a line after them is
            a line the host scrolls past on the way to a sticky Start. The
            consequence carries .warn here exactly as it does there — the same
            sentence drawn as quiet prose on one page and a warning on the
            other says the two pages disagree about how much it matters. */}
        {stray.length > 0 ? (
          <p className="warn">{t(sitsOutKey)}</p>
        ) : ready ? (
          startsAlone ? (
            <p className="warn">{t("lobby.alone")}</p>
          ) : (
            <p className="dek">{t("lobby.allHere")}</p>
          )
        ) : (
          <p className="dek">{t("lobby.needAll")}</p>
        )}
        {/* stray chairs first: a person who is actually here and cannot play
           belongs ahead of the invitations still being offered, not lost
           among them. */}
        {[...stray, ...open].map((c) => (
          <div key={c.seat} className={cx("netchair", settled(c.state) && "on")}>
            <h3>
              {SEATS[c.seat].short} {seatName(c.seat, mine)} — {t(CHAIR_STATE[c.state])}
            </h3>
            {!plays(c) && <p className="dek">{t(sitsOutKey)}</p>}
            {/* A room has one code for the whole table, so a chair on that
                route carries nothing to move: only its state. */}
            {!net.room && !settled(c.state) && c.code && (
              <>
                <p className="dek">
                  {c.complete
                    ? t("lobby.inviteReady")
                    : t("lobby.inviteGathering", { n: c.candidates })}
                </p>
                <CodeBlock code={c.code} label={t("lobby.yourCode")} />
                <label className="netlabel" htmlFor={`ans${c.seat}`}>
                  {t("lobby.theirCode")}
                </label>
                <textarea
                  id={`ans${c.seat}`}
                  className="codebox"
                  rows={3}
                  value={answers[c.seat] ?? ""}
                  onChange={(e) => setAnswers((a) => ({ ...a, [c.seat]: e.target.value }))}
                />
                <div className="row">
                  <button
                    className="btn small"
                    onClick={() => net.connect(c.seat, answers[c.seat] ?? "")}
                  >
                    {t("btn.connect")}
                  </button>
                </div>
              </>
            )}
          </div>
        ))}
        {/* One invitation more, belonging to no chair: the shared display. Its
            own block, because it is not a seat at the table and reading it as
            one is the whole confusion this mode has to avoid. */}
        {net.tableInvite && (
          <div className={cx("netchair", settled(net.tableInvite.state) && "on")}>
            <h3>
              {t("lobby.tableChair")} — {t(CHAIR_STATE[net.tableInvite.state])}
            </h3>
            {/* Whose code this is, and the one thing Start no longer says. The
                code is always offered now, so a player may well paste it — the
                host refuses that with `nochair` — and the display cannot join
                a match already under way, which nothing else on the page
                would tell the host in time. */}
            {!settled(net.tableInvite.state) && <p className="dek">{t("lobby.tableDek")}</p>}
            {!settled(net.tableInvite.state) && net.tableInvite.code && (
              <>
                <p className="dek">
                  {net.tableInvite.complete
                    ? t("lobby.inviteReady")
                    : t("lobby.inviteGathering", { n: net.tableInvite.candidates })}
                </p>
                <CodeBlock code={net.tableInvite.code} label={t("lobby.yourCode")} />
                <label className="netlabel" htmlFor="anstable">
                  {t("lobby.theirCode")}
                </label>
                <textarea
                  id="anstable"
                  className="codebox"
                  rows={3}
                  value={tableAnswer}
                  onChange={(e) => setTableAnswer(e.target.value)}
                />
                <div className="row">
                  <button className="btn small" onClick={() => net.connect("table", tableAnswer)}>
                    {t("btn.connect")}
                  </button>
                </div>
              </>
            )}
          </div>
        )}
        {net.problem && <p className="warn">{t(WHY[net.problem])}</p>}
        {/* The picker is drawn wherever Start is, so the mode can still be
            changed after the codes have been built — and so the roguelike's
            refusal is read next to the button that refuses it. */}
        <ModePick />
        {/* Deliberately no lobby.readable or lobby.roomRelay here. This branch
            is the code swap, not a room, and it has no relay to name. The one
            line that still applies — every machine holds every hand — is read
            in the rules panel instead; the spec that moved the two lines off
            the first page is
            docs/specs/2026-09-15-move-lobby-connection-texts-into-room.md, and
            it names leaving this page without them as the loss it accepts.
            The next line is dead as written: net.room is falsy here, because
            the room case returned above. It predates this comment and is left
            alone rather than deleted in a text move. */}
        {net.room && waiting && roomEscape}
        {/* Sticky, like every other footer in the lobby, and this is the page
            that proved the rule: one code, one QR and one box for the other
            player's code per open chair is 662px of panel in a 500px window
            with a single chair, and an ordinary footer sat at top 560 — below
            the fold, returning nothing from elementFromPoint, with Start the
            match and Back reachable only at the very end of the scroll. What
            it costs is a code box passing underneath mid-scroll, which is the
            trade #declpanel already takes. Measured in src/index.css. */}
        <div className="row lobbyfoot">
          <MoveButton className="btn" disabled={!ready} onClick={start}>
            {t("btn.startMatch")}
          </MoveButton>
          {returnBtn}
          {hangUp}
          <button className="btn ghost" onClick={back}>
            {t("btn.back")}
          </button>
        </div>
      </Overlay>
    );

  /* ==================== a guest, or the shared table, waiting ============ */
  if (net.role === "guest" || net.role === "table")
    return (
      <Overlay>
        <h2>{t("lobby.joinTitle")}</h2>
        <p className="dek">{t(net.room ? "lobby.roomWait" : "lobby.answerHint")}</p>
        {net.room ? (
          <RoomCode code={net.room} />
        ) : (
          net.answer && <CodeBlock code={net.answer} label={t("lobby.yourCode")} />
        )}
        {/* A table's seat is null exactly as an unwelcomed guest's is, so the
            role is what tells the two apart — without this branch a shared
            display would sit on "waiting for the host" for the whole match. */}
        <p className="dek">
          {net.role === "table"
            ? net.status === "live"
              ? t("lobby.tableSeated")
              : t("lobby.tableWaiting")
            : net.seat === null
              ? t("lobby.waitingHost")
              : t("lobby.seated", { who: SEATS[net.seat].name })}
        </p>
        {/* The connection explanation, moved here from the first page: it is
            true once a session exists and this window is in it, whichever of
            the two routes brought it here. lobby.roomRelay names the room's
            own relay and is false of the code swap, so it is guarded on
            net.room — a page that named a relay for an exchange with none
            would be a control that lies. Drawn after the status line, which
            is what this window needs to read first, and before roomEscape so
            the troubleshooting offer stays the last thing before the
            footer, as it does on the host's room page. */}
        <p className="dek">{t("lobby.readable")}</p>
        {net.room && <p className="dek">{t("lobby.roomRelay")}</p>}
        {net.room && net.seat === null && roomEscape}
        {/* No Start, no chairs and no mode picker: a guest is seated by the
            host and the shared table holds no chair at all, so the only thing
            either configures is whether it stays. That is what makes the table
            branch the useSpectating() answer for this whole screen — a table's
            role always lands here, never on the pages that pick. */}
        <div className="row lobbyfoot">
          {returnBtn}
          {hangUp}
          <button className="btn ghost" onClick={back}>
            {t("btn.back")}
          </button>
        </div>
      </Overlay>
    );

  /* ==================== other ways to connect ==================== */
  if (view === "more")
    return (
      <OtherWays
        side={side}
        setSide={setSide}
        mine={mine}
        code={hostCode}
        setCode={setHostCode}
        joinAs={joinAs}
        setJoinAs={setJoinAs}
        onBack={() => setView("pick")}
      />
    );

  /* ==================== opening a room: the setup step ==================== */
  /* Open a room stopped acting from the landing page and started navigating
     here instead: this is where the name and the mode live now, and where the
     real net.openRoom() call is made once the name is valid. */
  if (view === "open")
    return (
      <Overlay>
        <h2>{t("lobby.openTitle")}</h2>
        <p className="dek">{t("lobby.openDek")}</p>
        <NameField />
        <ModePick />
        <div className="row lobbyfoot">
          <button className="btn" disabled={!validName} onClick={() => net.openRoom()}>
            {t("btn.openRoom")}
          </button>
          <button className="btn ghost" onClick={() => setView("pick")}>
            {t("btn.back")}
          </button>
        </div>
      </Overlay>
    );

  /* ==================== joining: the room, and nothing else ============== */
  if (view === "join")
    return (
      <Overlay>
        <h2>{t("lobby.joinTitle")}</h2>
        <p className="dek">{t("lobby.roomHint")}</p>
        {joinAs === "player" && <NameField />}
        <label className="netlabel" htmlFor="roomcode">
          {t("lobby.roomCode")}
        </label>
        <input
          id="roomcode"
          className="codebox roominput"
          value={roomCode}
          onChange={(e) => setRoomCode(e.target.value)}
        />
        <JoinAs as={joinAs} setAs={setJoinAs} />
        {/* Two buttons: the room this page is for, and the way out. Other
            ways to connect is not among them — this page asks for a room's
            eight characters, and a second route offered beside the field is a
            second question asked before the first is answered. The swap is
            reached from the table's own Other ways to connect, where the
            swap's switch asks which side you are on — the button that stood
            here led to the hosting side, which is not what a player holding a
            code wants. A #j= link or its QR still lands on the swap directly,
            with the code in the box and that side already picked.

            The footer is sticky here as it is on every other page of the
            lobby, and this is the page that needs it least: one route is a
            heading, a line, a label and a one-line box, so it does not
            scroll at all. Measured over CDP — 251px of panel in 500px at
            1280x500 and 291px in 844px at 390x844, an overlay that cannot
            scroll at either, and elementFromPoint returning each button at
            its own centre. */}
        <div className="row lobbyfoot">
          <button
            className="btn"
            disabled={joinAs === "player" && !validName}
            onClick={() => net.enterRoom(roomCode, joinAs)}
          >
            {t("btn.joinRoom")}
          </button>
          {/* Back to the table, not out of the lobby: this page is one step
              inside it — the table's own Join a game is what opens it — so the
              step back is the step that was taken. Leaving is the table's own
              Back, one further out. A window raised straight into this view
              lands on the table too, which is the page it would have come
              from. */}
          <button className="btn ghost" onClick={() => setView("pick")}>
            {t("btn.back")}
          </button>
        </div>
      </Overlay>
    );

  /* ==================== the table, before anyone is invited ============== */
  /* The landing page now asks one question — which route — and nothing else.
     The name field, the mode picker and the mode's best line all moved one
     step down: onto the host-setup page ("open") for the name and the mode,
     which is the only route that needs either. No chair is picked here any
     more either. Who sits where is the room's question and the room's alone:
     the host opens a room, the others enter it by name, and the host places
     every one of them from the roster on the page below. A table of
     You / Open / AI drawn before any of that happened decided nothing on this
     route — openRoom() throws every kind away — and a page whose own line
     says the host places the players while offering to place them itself is
     the control that lies. The code swap has no roster to place anybody
     from, so it opens every chair but the host's and the game plays whichever
     nobody answers.

     No Start here either, and none reachable by one click any more: Open a
     room is navigation now, gated on nothing, because a button disabled by a
     field that is not on this page would be unexplainable. The real action —
     what used to dispatch straight to the reducer and begin a match against
     three bots — moved to the setup page along with the field it is gated
     on. Playing alone is behind Single player. The two Starts that remain are
     the hosts' own, on the pages where a session exists and peers can be
     waiting on it. */
  return (
    <Overlay size="narrow">
      <h2>{t("lobby.title")}</h2>
      <p className="dek">{t("lobby.dek")}</p>
      <div className="row lobbyfoot">
        <button className="btn" onClick={() => setView("open")}>
          {t("btn.openRoom")}
        </button>
        {/* The room is the way to connect, and the second route is named for
            what it is one level down. Joining is on this page too, because the
            menu no longer has a view between itself and here: a player who
            opened New game and then remembered they were the guest would
            otherwise have to go back for it. */}
        <button className="btn ghost" onClick={() => setView("join")}>
          {t("btn.joinGame")}
        </button>
        {/* Drawn as a text link rather than a third full-weight button: the
            code swap is the fallback for when the room route isn't usable,
            not a peer of Open a room / Join a game, and a button of the same
            weight was steering players toward it anyway. */}
        <button className="linkbtn" onClick={() => setView("more")}>
          {t("btn.otherWays")}
        </button>
        <button className="btn ghost" onClick={back}>
          {t("btn.back")}
        </button>
      </div>
    </Overlay>
  );
}

function NameField() {
  const net = useNet();
  const { t } = useI18n();
  return (
    <label className="netlabel">
      <span>{t("lobby.name")}</span>
      <input
        className="codebox roominput"
        maxLength={PLAYER_NAME_MAX}
        value={net.name}
        onChange={(event) => net.setName(event.target.value)}
      />
      <span className="dek">{t("lobby.nameHint")}</span>
    </label>
  );
}

/* The second way to connect, one level down and named for the one thing a
   room never asks for: two players swapping two codes. One component for both
   sides of that swap, because the page differs by a label and a button and the
   route is the same route — and one row, written as a literal, because a
   second method is what would introduce a shape for a list of them.

   Which side this is, is now the player's own answer rather than something
   the page works out: the switch below the prose asks whether they are
   starting a swap or holding a code somebody sent them, which is a fact they
   have and the page does not. */
function OtherWays({
  side,
  setSide,
  mine,
  code,
  setCode,
  joinAs,
  setJoinAs,
  onBack,
}: {
  side: SwapSide;
  setSide: (s: SwapSide) => void;
  mine: Seat;
  code: string;
  setCode: (s: string) => void;
  joinAs: GuestRole;
  setJoinAs: (as: GuestRole) => void;
  onBack: () => void;
}) {
  const net = useNet();
  const { t } = useI18n();
  const joining = side === "join";
  return (
    <Overlay>
      <h2>{t("lobby.moreTitle")}</h2>
      <div className="methods">
        <div className="method">
          <h3>{t("lobby.swapTitle")}</h3>
          <p className="dek">{t("lobby.swapWhy")}</p>
          {/* Above the box and the buttons, because it decides which of them
              the page draws: most important content first, the rule the
              declaration panel and the shop's replace picker each learned the
              hard way. */}
          <SwapSidePick side={side} setSide={setSide} />
          {/* The joining side pastes what it was given; the hosting side has
              nothing to paste, because its own codes are built one per open
              chair once the swap has started. */}
          {joining && (
            <>
              <label className="netlabel" htmlFor="hostcode">
                {t("lobby.theirCode")}
              </label>
              <textarea
                id="hostcode"
                className="codebox"
                rows={4}
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </>
          )}
          {/* Only the joining side is asked what it is. The hosting side is
              asked nothing: every code swap builds the display's invitation
              beside the chairs', and whether a screen turns up is answered by
              the screen. */}
          {joining && <JoinAs as={joinAs} setAs={setJoinAs} />}
          {/* The hosting side picks the mode *before* the codes are built, for
              the reason the room's host-setup page does: how many chairs the
              match seats is a fact about the mode, and planFor reads it once,
              on the Start a swap click below. Without this the only picker on
              this route sat on the page after the invitations — so a host who
              wanted Rock-Paper-Scissors got three chairs' codes for a
              two-player match. The picker beside Start stays, and that page's
              own `plays` filter is what keeps a change made there honest. The
              joining side has no picker on any route: the mode arrives in the
              host's own numbered action. */}
          {!joining && <ModePick />}
          {/* The switch belongs to this route and only to it: a room's
              signalling crosses a public relay whatever it is set to, so on a
              room's page the label would promise privacy it cannot give. */}
          <LanSwitch />
          {net.problem && <p className="warn">{t(WHY[net.problem])}</p>}
          <div className="row">
            {joining ? (
              <button className="btn" onClick={() => net.join(code, joinAs)}>
                {t("btn.swapCodes")}
              </button>
            ) : (
              <button className="btn" onClick={() => net.invite(mine)}>
                {t("btn.swapHost")}
              </button>
            )}
          </div>
        </div>
      </div>
      {/* Back to the page this was reached from, whichever side is showing:
          the chair table, or the room's code box for a window the lobby was
          raised into as a guest. The side is not reset on the way out — it is
          a fact about the player, not about the page, and the switch is where
          it changes. */}
      <div className="row lobbyfoot">
        <button className="btn ghost" onClick={onBack}>
          {t("btn.back")}
        </button>
      </div>
    </Overlay>
  );
}

/* The mode the lobby starts, picked where it is started. All four are
   alternate rule sets, so their name and description come from their own
   CHALLENGES row and one catalogue entry names them everywhere they are
   offered.

   The roguelike is not among them and cannot be: it is a one-player game, the
   lobby is multiplayer-only, and `LobbyId` makes the roguelike a compile
   error here rather than an option to filter out. It is started from the
   single-player screen instead. `LobbyId` rather than `MatchId`:
   Rock-Paper-Scissors banks no scale, has no target and files an `RpsRow`
   rather than a `RaceRow`, so it is not a `MatchId` at all and widening that
   type would make matchModeOf, readRaceScores and every other MatchId reader
   silently treat it as a race.

   The best line reads the chosen mode's own board, since the scales are
   separate keys, and a board whose best row is a loss reads as no result yet
   — the line is about a match won. Rock-Paper-Scissors' board carries no
   score at all, so it reads its own `RpsRow` and its own `rps.bestWon` line
   instead of `readRaceScores`/`race.bestWon` — passing "rps" to
   `readRaceScores` is a compile error, which is the point of keeping it out
   of `MatchId`.

   The choice lives on the net context beside the chair plan, never on
   GameState and never in a save: what Start dispatches is a property of the
   window that is hosting, and a guest learns the mode from the host's numbered
   action. */
const LOBBY_MODES: LobbyId[] = ["tupatro", "race", "tuppi", "rps", "politix"];

const rowFor = (m: LobbyId) => CHALLENGES.find((c) => c.id === m) ?? null;

function ModePick() {
  const net = useNet();
  const { t, fmt, nameOf, descOf } = useI18n();
  const row = rowFor(net.match);
  return (
    <div className="lobbymode">
      <h3>{t("lobby.mode")}</h3>
      <div className="modepicks">
        {LOBBY_MODES.map((m) => {
          const r = rowFor(m);
          return (
            r && (
              <button
                key={m}
                className={cx("kind", net.match === m && "on")}
                data-mode={m}
                onClick={() => net.setMatch(m)}
              >
                {nameOf(r)}
              </button>
            )
          );
        })}
      </div>
      {row && <p className="dek">{descOf(row)}</p>}
      {net.match === "politix" && (
        <div className="pxplayers">
          <span className="lbl">{t("px.playersLabel")}</span>
          <span className="kinds">
            {([2, 3, 4] as const).map((n) => (
              <button
                key={n}
                type="button"
                className={cx("kind", net.pxPlayers === n && "on")}
                data-players={n}
                onClick={() => net.setPxPlayers(n)}
              >
                {fmt(n)}
              </button>
            ))}
          </span>
          <p className="dek">{t(`px.players${net.pxPlayers}`)}</p>
        </div>
      )}
      <p className="dek">
        {net.match === "rps" ? (
          <RpsBestLine />
        ) : net.match === "politix" ? (
          <PolitixBestLine />
        ) : (
          <RaceBestLine mode={net.match} />
        )}
      </p>
    </div>
  );
}

/* Which chairs Politix uses at the chosen count, said where the roster is. */
function PxChairsLine() {
  const net = useNet();
  const { t, fmt } = useI18n();
  return (
    <p className="dek">
      {net.pxPlayers === 4
        ? t("lobby.pxAllChairs")
        : t("lobby.pxChairs", { n: fmt(net.pxPlayers) })}
    </p>
  );
}

/* Rock-Paper-Scissors' own board carries no score at all, only a result and a
   round count — readRaceScores(m) expects a MatchId, and "rps" is deliberately
   not one, so its best line is its own component rather than one more branch
   inside readRaceScores's caller. */
function RpsBestLine() {
  const { t, fmt } = useI18n();
  const best = readRpsScores()[0];
  return best?.result === "won" ? (
    <>{t("rps.bestWon", { wins: fmt(best.wins), losses: fmt(best.losses) })}</>
  ) : (
    <>{t("challenges.noBest")}</>
  );
}

function PolitixBestLine() {
  const { t, fmt } = useI18n();
  const best = readPolitixScores()[0];
  return best?.result === "won" ? (
    <>{t("px.best", { turns: fmt(best.turns) })}</>
  ) : (
    <>{t("challenges.noBest")}</>
  );
}

function RaceBestLine({ mode }: { mode: MatchId }) {
  const { t, fmt } = useI18n();
  const best = readRaceScores(mode)[0];
  return best?.won ? (
    <>{t("race.bestWon", { deals: fmt(best.deals) })}</>
  ) : (
    <>{t("challenges.noBest")}</>
  );
}

/* Which of the two things this device is, asked before it connects on every
   route into a session: the room's eight characters, a pasted code, and the QR
   deep link that fills the box for you. The host cannot tell a phone from a
   television, and a display seated as a player is a chair the match would wait
   on for ever.

   The room is the way people will actually join, so it is the way a display
   joins too: `hostSeating` sets a chair aside on the hello rather than on the
   arrival, which is what lets a device say it wants none. */
/* Starting a swap or joining one somebody started. The same two-button shape
   JoinAs uses, for the same reason: the answer is a fact the player has, and a
   page that infers it instead is a page that is wrong for half of them. */
function SwapSidePick({ side, setSide }: { side: SwapSide; setSide: (s: SwapSide) => void }) {
  const { t } = useI18n();
  return (
    <div className="swapside">
      <span className="netlabel">{t("lobby.swapSide")}</span>
      <span className="kinds">
        {(["host", "join"] as SwapSide[]).map((k) => (
          <button
            key={k}
            className={cx("kind", side === k && "on")}
            data-side={k}
            onClick={() => setSide(k)}
          >
            {t(SIDE_LABEL[k])}
          </button>
        ))}
      </span>
      <span className="dek">{t(SIDE_DEK[side])}</span>
    </div>
  );
}

function JoinAs({ as, setAs }: { as: GuestRole; setAs: (as: GuestRole) => void }) {
  const { t } = useI18n();
  return (
    <div className="joinas">
      <span className="netlabel">{t("lobby.joinAs")}</span>
      <span className="kinds">
        {(["player", "table"] as GuestRole[]).map((k) => (
          <button
            key={k}
            className={cx("kind", as === k && "on")}
            data-as={k}
            onClick={() => setAs(k)}
          >
            {t(AS_LABEL[k])}
          </button>
        ))}
      </span>
      <span className="dek">{t(AS_DEK[as])}</span>
    </div>
  );
}

/* STUN is a third party: with it the invitation carries the player's public
   address, and without it the two browsers can only meet on one network. That
   is a choice a player is entitled to make, so it is a switch and not a
   constant. */
function LanSwitch() {
  const net = useNet();
  const { t } = useI18n();
  return (
    <label className="lanswitch">
      <input type="checkbox" checked={net.lan} onChange={(e) => net.setLan(e.target.checked)} />
      <span>{t("lobby.lan")}</span>
      <span className="dek">{net.lan ? t("lobby.lanOn") : t("lobby.lanOff")}</span>
    </label>
  );
}
