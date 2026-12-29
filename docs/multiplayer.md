# Multiplayer: where it stands, and what is left

Two browsers play the same game by running the same reducer over the same ordered stream of
actions from the same seed. There is no server of ours: `src/net/` carries the actions over
WebRTC, the host numbers them, and every peer applies what it is handed. The architecture of that
relay is described in [CLAUDE.md](../CLAUDE.md); this file is the player-visible shape of it and
the one limitation that is deliberately unbuilt.

## One door: the lobby

A game with other people is configured in one place. **Multiplayer** on the start menu opens the
lobby, and the lobby's own **Join a game** opens it from the guest's side. The start menu's other
door, **Single player**, leads nowhere near it: everything played against nobody but the game lives
behind that one, and while a session is live it asks before it opens — a **hang up multiplayer?**
confirmation, since going through it ends this window's session. The lobby holds:

- **Four chairs.** Each one is you, a person in another browser, or the game. The table opens with
  you at your own chair and the game at the other three, so a chair is only ever handed out on
  purpose.
- **A mode picker with five entries**: Multiplayer Tupatro, the Tuppi Race, Traditional Tuppi,
  Rock-Paper-Scissors and Politix (up to three people in chairs 0 to 2, the game playing any empty one). The first three are the same traditional deal, Multiplayer Tupatro with one
  thing added, a one-shot trick card (temppu) drawn for each seat every deal. The roguelike is not
  among them and cannot be — it is a game for one, one wallet at the run's owner seat and result
  screens written in the second person, so it lives behind Single player and `net.match` is typed
  `LobbyId` rather than filtered — and it is the roguelike, Tupatro itself, that the mode named for
  it borrows nothing but temput from, which is why that mode is **Multiplayer Tupatro** and its id
  stays `"tupatro"`. Its own temput are the first piece of the roguelike economy a match mode has:
  everything else of it — money, the shop, jokers, vouchers, the tuppipakka, blinds, bosses,
  cash-out — stays unbuilt for every match mode, Multiplayer Tupatro included, exactly as the
  roguelike economy this file's Known limitations section describes below. **Rock-Paper-Scissors is
  the odd one of the four, deliberately**: it is not `MatchId` at all — `LobbyId = MatchId |
"rps"` — since it banks no scale and files its own `RpsRow`, and it seats only two of the four
  chairs (0 and 1, on different teams, since its two team-indexed slots could not tell two same-team
  humans apart): the room offers those two chairs alone while it is chosen, and the code swap opens
  chair 1's invitation and no other's. Both of its cards stay hidden from **both** players — not
  only from the opponent — until both are committed, then turn together; see the README's own
  Rock-Paper-Scissors section for the mode's rules in full.
- **Hosting, joining and Hang up.** A room's eight characters, the code swap one level down under
  _Other ways to connect_, and Hang up wherever a session is live — on the host, a guest and the
  shared table alike.

- **An honest count of who is in the room.** The room host page reports how many players other
  than the host have been admitted, in every state, and a room of one is never described as
  "Everyone is here." — that sentence waits for somebody else. Starting alone stays the host's to
  choose and Start is not gated on a second peer; it simply says **Start alone** and states the
  consequence, because the first numbered action locks the room for the rest of the match. A
  welcomed shared display is not counted as a player: it holds no chair and has its own line.
  `net.canStart` answers seating only — every admitted player holds a chair — and the host is in
  its own roster, so it can never answer whether anybody else is here.

Start is the one site that turns the chairs and the picker into an action, and it sends exactly
one: `startChallenge` for whichever of the five modes the picker holds, carrying the chair
plan as `seats`. There is no roguelike branch left to take — `net.match` is typed `LobbyId`, so
`"run"` is a compile error rather than an option the lobby filters out — and the restart
confirmation left with it, back to the destructive click it belongs to: the new-run button on the
single-player screen, which is the one place `newRun` is dispatched from a menu.

## A guest can come back; nobody new joins a match already under way

**A guest whose link drops mid-match can rejoin the same match, on the room route.**
`2026-09-19-guest-reconnect-mid-match` built this on top of the session model below, and it is
narrower than it sounds: it is reconnect for a window that is still open and was already welcomed,
not late joining by a peer that was never in the match, and not a host coming back either. Both of
those stay refused exactly as before.

1. **`hostSession.receive`'s `hello` case refuses any peer once `seq.n > 0`** (`src/net/session.ts`).
   It replies `bye`, drops the peer and raises `late`. The numbered stream starts at 1, and a peer
   that missed part of it would desync on its first applied action — unless it is asking to
   `resume`, which is a different message from `hello` and answered differently, below.
2. **The host now keeps a bounded action log.** `sequence()` still applies and broadcasts, but it
   also pushes `{ n, a }` onto a ring buffer capped at `RESUME_LOG_MAX` (2000, `src/net/protocol.ts`
   — about 21 deals of measured history), and an `enrolled` map remembers the chair (or the shared
   table's `null`) every peer was ever welcomed to, pruned only while the lobby is still open
   (`seq.n === 0`).
3. **A guest's stream still begins at action one, and a gap still stops it — but the gap is not
   fatal any more.** `guestSession.receive`'s `act` case is unchanged: `m.n === stream.next`,
   stopping on the first gap. What is new is `resume()`, sent when the link re-opens on a session
   that was already `welcomed()` (`guestSeating.onPeer`, replacing the one-armed `if` that used to
   call `hello()` only): it names the next action number this peer needs, the host answers with
   `catchup` carrying exactly the actions from there to `seq.n`, and `guestSession` replays them
   through the same path `act` uses, then clears `stream.stopped`.

**A `resume` the host cannot honour reads as `stale`, not `late`.** Four reasons: no match has
started yet (`seq.n === 0`), this peer was never welcomed into this one at all, the action it wants
has already fallen off the retained log, or it is asking for something not yet sequenced. All four
are `bye` plus the new `SessionStatus` member `stale` — distinct from `late` (this peer really was
in the match) and from `dropped` (the door said no, not the link).

**The shared table gets this too, for free.** It is a `GuestSession` with `as: "table"` on the
identical path, so a display's link dropping and reopening in a room resumes exactly like a
player's, and the host puts it back into `tables` and calls `notifyTables()` the same way a welcome
does.

**The code-swap route gets none of this.** `guestSeating`/`hostSeating` know nothing about which
route a peer arrived on — the mechanism works for any peer whose messages reach the host again —
but only the room route can re-establish a link by itself, through Trystero's `onPeerJoin` firing
again for the same `selfId`. A manual `RTCPeerConnection` closing is terminal: nothing re-offers an
invitation, so a dropped link there still ends the game exactly as before.

**Also still out of scope**: a guest that reloaded the page (no `stream.next`, no `GameState`, and
a new peer id — it would need a persisted identity and a replay from action one, which the bounded
log cannot promise), a state-snapshot message as the alternative to the retained log, announcing a
departure or a return to the other guests (the relay is a star and no `bye` is broadcast — see
Known limitations), an AFK timer or an AI takeover for an absent seat, and queueing a guest's own
`req` messages sent while it was away.

**What already shipped for the cases this does not cover**, and it is honest rather than complete:

- **The room's code stays on screen while the game is played.** `NetBanner` draws `net.room` as
  text while a session is live, so a latecomer can read it off any window — over the felt and over
  a result screen alike, since the banner is the one element outside `.overlay`. The code is for
  the _next_ match. The code-swap route has no room code, and then the banner draws nothing extra.
- **A window refused at the door is told which door refused it.** `SessionStatus` has a `refused`
  member: a `bye` arriving before `guestSession`'s `welcomed()` is the host saying no, and one
  arriving after it is a session that ended. The banner says the host refused the connection and
  names an already-started match as the likeliest reason, in place of "The link dropped."

## The shared table

A peer may hold no chair at all. It types the room code like everybody else and says **Shared
table**, or it answers the chairless invitation the code swap builds for every host. It draws the
felt, the trick and the score, and nothing that belongs to one player: `guestMay` refuses every
action for a seat-less peer, `guestSession` with `as: "table"` sends nothing, and `MoveButton`
draws no control that would move the game. In the lobby it sees no Start, no chair controls and no
mode picker — there is nothing for it to configure.

One table per session, and the same precondition as everybody else: connected before Start.

**The host is told the display is here, and told when it leaves.** `net.tableHere` is read on the
room's own lobby page as well as by the felt below: the room host branch of `Lobby.tsx` draws
`lobby.tableJoined` while it is true, and a row beside the roster — no chair, no button, since the
host has no id to remove a display by — for exactly as long as it is. Both follow the live flag
rather than a value written once at the welcome and never lowered, so a display closing its tab
takes the line and the row down with it, the same `leave` path a dropped player's does.

**A player's own device notices, and draws less while a table is watching.** The host broadcasts a
new message, `{ t: "table", on }`, the moment a display is welcomed or leaves — and once more after
every later welcome, so a player admitted after the display still hears it — which is the wire
change that took `NET_VERSION` to **8**: a v7 host never sends it, so a v8 build would otherwise sit
on the full felt for a match a display is already showing, with no way to learn better. Every
window that holds a chair reads the fact as `net.tableHere`, a property of the session exactly like
the role and the viewing seat, and never of `GameState`. While it is true and the window is not
itself the shared table, `App.tsx` swaps the felt for a small private zone — the declaration box
and the phase's decision panel — and draws the player's own hand, sort tools and hint line **inside
that same frame**, in the area the felt normally occupies, rather than beneath it
(`2026-09-19-private-table-layout-hand-placement`, issue #57). The cards keep their size and the
panel keeps essentially the room it had on the felt; only the frame around them changed shape. The
rail, the wallet, the shop and the overlay screens are untouched. A bar of the zone's own carries a
window-local toggle to bring the board back on that one screen; it dispatches nothing, is not
remembered, and reads no differently from a curtain over the felt — every peer still holds every
hand, in devtools, exactly as before.

`NET_VERSION` has moved three times since: **9** added Multiplayer Tupatro as a fourth challenge id,
which an older peer's `parseMsg` would otherwise accept without complaint and then run main-game
rules against; **10** was for the ♣K's own effect in Multiplayer Tupatro (Ikiliikkuja — see the
README's Multiplayer Tupatro section) drawing a card an older peer's reducer does not know to draw.
Neither bump changed a message shape; both are reducer-rule bumps of the kind this file's
`NET_VERSION` line has moved for before. **11** changed the wire: a v10 host has no `resume` case,
so a v11 guest reconnecting to one would ask a question that build can never answer. **12** was for a second human playing Rock-Paper-Scissors: a v11 peer's reducer refuses a
reveal from the opponent seat and draws that opponent's card from the run's own `Rng` instead, so
the first round of a two-human match diverges `rngState`, one hand and the running score on that
peer alone — a reducer-rule bump with no message shape changed, the same case 9 and 10 already are. **13** breaks a same-throw Rock-Paper-Scissors round by rank,
again a reducer-rule bump. **14** put Politix in the lobby: a v13 peer cannot
seat the mode, its `hashState` has no Politix input and it never compares a hash after a Politix
action, so it would diverge with no banner. **15** draws Politix's cards automatically at the start of every turn and replaces `pxDraw` with `pxPass`: a v14 peer draws nothing there and knows no `pxPass`, so the first Politix turn change would diverge the hands. **16** reads `players` on a Politix `startChallenge` (2, 3 or 4 politicians, partners drawn by lot): a v15 peer ignores it and deals three parties, so a 2- or 4-player game diverges on action one. **17** keeps the turn after a human's special-only Politix play: a v16 peer's reducer ends the turn there, so it would pass the turn and draw for the next seat where a v17 peer does not — a reducer-rule bump with no message shape, `SCOPE`, `guestMay` or `parseMsg` change; `playedThisTurn` is hashed. **18** spends only the cards a Politix take needs (the surplus returns to the hand, coffees first) and keeps a human's turn after a take, refusing a second take in the turn and a play mixing politicking cards with specials: a v17 peer discards every selected card and ends the turn there, so its hand, discard pile and turn diverge on the first overshooting or human take — a reducer-rule bump with no message shape, `SCOPE`, `guestMay` or `parseMsg` change; `tookThisTurn` is hashed. **19** refills the Politix table at the end of the turn rather than after a take: a v18 peer's reducer refills right after a human's take, so its `table`, `voterDeck` and `event` differ and the hash compared after `pxPlay` diverges — a reducer-rule bump with no message shape, `SCOPE`, `guestMay`, `parseMsg` or `politixHash` change. **20** ends a Politix game on the End turn after the last voter card is won rather than in the take: a v19 peer opens the result in the take's own transition — a reducer-rule bump with no message shape, `SCOPE`, `guestMay`, `parseMsg` or `politixHash` change. **21** is for the bots choosing their tuppi cards by looking ahead and declaring rami by court cards alone, and for a sooli's partner choosing the card it gives back (`soolireturn`, `sooliReturn`) where a v20 peer draws it from `rngState`. Every peer runs `chooseAI` for itself on an `aiPlay`, so a v20 peer would play a different card at the first bot turn; `sooliReturn` is a new seat-scoped action, and `parseMsg` accepts `soolireturn` as an `aiSooli` phase. **22** is for the count a bot declares rami by: a bot counts its whole hand when it declares, and every peer runs `aiDeclare` for itself, so a v21 peer would show another card on some hands and have another declarer from there on. **23** is for the secret declaration: the four declarations are taken in any order and turned up by an action of their own, `turnDeclared`. A v22 peer refuses a choice that comes before its seat's turn and does not know the action, so it stays in the declaration while the others play on. **24** is the current version: when two cards tie on rank, the temppu `vaihtokauppa` trades the one whose uid sorts first. A v23 peer takes the one its own window happens to have first, and the order of a hand is never sent, so two peers could trade different cards on the same action — a reducer-rule bump with no message shape, `SCOPE`, `hashState` or `guestMay` change.

## Known limitations

- **Reconnect covers one route only.** A guest whose link drops in a room can resume the same
  match; the same drop on a code swap is still the end, and late joining by a peer that was never
  in the match, or a host coming back, is still refused. No AFK timer, no AI takeover for an absent
  seat, and no replay of a guest's own clicks sent while it was away.
- **A departure is announced in one direction only.** The host leaving closes every link and every
  peer raises `dropped`. A guest leaving reaches the host in a room; on the code swap the host's
  chair goes to `"failed"` and the other guests hear nothing, because the relay is a star and no
  `bye` is broadcast.
- **Every peer holds every hand**, in devtools, because there is no server. It is a game to play
  with people you know, and the rules panel says so.
- A networked run is never saved and files no board row.
- **A hosted main-game roguelike is not offered, but it is still reachable**, and saying otherwise
  would be saying something false. The lobby cannot start one, and the start menu's Single player
  door now hangs the session up before it opens rather than refusing outright — so the way in
  without leaving the session is still the rail's **seed chip**: `newRun` is a `flow` action, so
  the confirmation inside `SeedDialog` puts every peer into a roguelike run with one economy at
  the run owner's seat and second-person strings on its result screens. What is guarded is the
  consequence rather than the door — every rail control that would spend that wallet is a
  `MoveButton`, so a shared table stays read-only — and the result screens are the part still
  open.
