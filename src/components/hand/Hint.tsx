import { teamOf } from "../../game/constants";
import { leadSuit, sooliActor } from "../../game/rules";
import { useGameState } from "../../hooks/useGame";
import { useSpectating } from "../../hooks/useNet";
import { useViewSeat } from "../../hooks/useSeat";
import { useI18n } from "../../i18n/useI18n";

/* One line on what is expected of the player. Every new phase belongs here. */
export function Hint() {
  const g = useGameState();
  const you = useViewSeat();
  const spectating = useSpectating();
  const { t, seatName } = useI18n();

  const text = (): string => {
    const actor = sooliActor(g);
    if (actor !== null && (spectating || actor !== you || g.seats[you] !== "human"))
      return t(g.phase === "soolireturn" ? "hint.sooliReturnWait" : "hint.sooliWait", {
        who: seatName(actor, spectating || g.seats[you] !== "human" ? null : you),
      });
    /* Nami has no declaration to read g.mode against — it is forced to "rami"
       so every other path has a defined value — so the play line is the
       mode's own rather than a claim about winning or dodging a rami/nolo
       bet it never made. */
    const isNami = g.challenge === "nami" || g.challenge === "namihard";
    if (g.phase === "play" && g.turn === you) {
      const ls = leadSuit(g);
      if (isNami) return ls ? t("hint.namiFollow", { suit: t(`suit.${ls}`) }) : t("hint.namiLead");
      if (ls)
        return t(g.mode === "nolo" ? "hint.followDodge" : "hint.followWin", {
          suit: t(`suit.${ls}`),
        });
      return t(g.mode === "nolo" ? "hint.leadLow" : "hint.lead");
    }
    if (g.phase === "play") return t("hint.thinking", { who: seatName(g.turn, you) });
    if (g.phase === "laydown")
      return g.layTurn === teamOf(you) ? t("hint.laydown") : t("hint.laydownWait");
    if (g.phase === "rpsthrow") {
      /* Committed and waiting on the other side is a state of its own now
         that either side can be the one still deciding — not the same as
         "choose one" and not the reveal line either, since the phase has
         not flipped yet. */
      return g.rpsCards[teamOf(you)] !== null ? t("hint.rpsWait") : t("hint.rpsThrow");
    }
    if (g.phase === "rpsreveal") return t("hint.rpsReveal");
    if (g.phase === "pxturn" || g.phase === "pxdiscard") {
      const turn = g.politix?.turn ?? you;
      if (turn !== you) return t("hint.pxWait", { who: seatName(turn, you) });
      if (g.phase === "pxdiscard") return t("hint.pxDiscard");
      if (g.politix?.tookThisTurn) {
        const last = g.politix.table.length === 0 && !g.politix.voterDeck.some((v) => v.group);
        return t(last ? "hint.pxLastTaken" : "hint.pxTook");
      }
      return t(g.politix?.playedThisTurn ? "hint.pxMore" : "hint.pxTurn");
    }
    if (g.phase === "swap") return t("hint.swapPickSide");
    if (g.phase === "sooligive") return t("hint.sooliGive");
    if (g.phase === "soolireturn") return t("hint.sooliReturn");
    if (g.phase === "sooliready") return t("hint.sooliStart");
    if (g.phase === "declare" && g.declIdx >= 4) return t("hint.declareTurn");
    if (g.phase === "declare" && g.shows[you] !== null) return t("hint.declareWait");
    if (g.phase === "declare" || g.phase === "soolioffer") return t("hint.declare");
    return "";
  };

  return <div className="hint">{text()}</div>;
}
