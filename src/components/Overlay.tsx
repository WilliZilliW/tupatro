import type { ReactNode } from "react";
import { cx } from "./cx";

/* Overlay is for the views that do not need your hand: blind select, the
   shop, the rules, the results. Decision panels do not use it — see
   DeclPanel.

   The default width suits a row of cards or a page of prose. A view that is
   only a column of buttons looks abandoned in it — the buttons sit at the
   left edge of a mostly empty box — so such a view asks for `narrow`, and a
   list of one-line-and-a-button rows for `medium`. */
export function Overlay({ size, children }: { size?: "narrow" | "medium"; children: ReactNode }) {
  return (
    <div className="overlay">
      <div className={cx("panel", size)}>{children}</div>
    </div>
  );
}
