import { sooliActor } from "../../game/rules";
import { useGameState } from "../../hooks/useGame";
import { useSpectating } from "../../hooks/useNet";
import { useViewSeat } from "../../hooks/useSeat";
import { DeclPanel } from "../DeclPanel";
import { DeclarePanel } from "./DeclarePanel";
import { LaydownPanel } from "./LaydownPanel";
import { SooliGive } from "./SooliGive";
import { SooliOffer } from "./SooliOffer";
import { SooliReady } from "./SooliReady";
import { SooliReturn } from "./SooliReturn";
import { SwapPanel } from "./SwapPanel";

/* The decision panel for the current phase. These are not modal: your own
   hand stays visible and rearrangeable while you decide. */
export function Panels() {
  const { phase, shows, layNo, sooliSeat, seats } = useGameState();
  const you = useViewSeat();
  const spectating = useSpectating();

  /* Every panel is one seat's decision, and the shared table holds no seat:
     one return covers all six phases, so a phase added later cannot arrive
     with a live button on a board nobody is playing from. */
  if (spectating) return null;

  /* Keyed on the turn, so a new turn remounts the panel with it — the
     workspace is component state and must not survive the turn that built
     it. */
  if (phase === "laydown")
    return (
      <DeclPanel>
        <LaydownPanel key={layNo} />
      </DeclPanel>
    );
  if (phase === "swap")
    return (
      <DeclPanel>
        <SwapPanel />
      </DeclPanel>
    );
  /* Rock-Paper-Scissors draws no panel at all: the felt (RpsTable) is the
     whole of it, legend and rules included on the first round, so a
     #declpanel box centred over it would only cover it. The decision itself
     is a card click in Hand.tsx. */
  if (phase === "rpsthrow") return null;
  /* Politix likewise: the felt shows the table and the hand's own bar holds
     the controls. */
  if (phase === "pxturn" || phase === "pxdiscard") return null;
  /* Up from the start of the round until this seat has chosen: nobody waits for
     anybody else's choice. */
  if (phase === "declare" && shows[you] === null)
    return (
      <DeclPanel>
        <DeclarePanel />
      </DeclPanel>
    );
  /* Sooli offers move between defenders in every mode — the main run included,
     since a bot may take one there now — so a window must never see another
     seat's choice or its private exchange, an AI's turn included.
     The partner's own choice is theirs in the same way. sooliActor is null
     outside the sooli phases, so no panel drawn below this is blanked. */
  const actor = sooliActor({ phase, sooliSeat });
  if (actor !== null && (actor !== you || seats[you] !== "human")) return null;
  if (phase === "soolioffer")
    return (
      <DeclPanel>
        <SooliOffer />
      </DeclPanel>
    );
  if (phase === "sooligive")
    return (
      <DeclPanel>
        <SooliGive />
      </DeclPanel>
    );
  if (phase === "soolireturn")
    return (
      <DeclPanel>
        <SooliReturn />
      </DeclPanel>
    );
  if (phase === "sooliready")
    return (
      <DeclPanel>
        <SooliReady />
      </DeclPanel>
    );
  return null;
}
