import { useI18n } from "../../i18n/useI18n";
import { Rich } from "../Rich";

/* The partner's half of the exchange: they choose which card goes to the
   soloist. The card coming the other way is already in sooliExchange and is
   deliberately not drawn here — the exchange is blind on both sides. */
export function SooliReturn() {
  const { t } = useI18n();
  return (
    <>
      <h3>{t("sooliReturn.title")}</h3>
      <div className="ln">
        <span>{t("sooliGive.pick")}</span>
        <b>{t("sooliReturn.sitOut")}</b>
      </div>
      <p className="fine">
        <Rich text={t("sooliReturn.fine")} />
      </p>
    </>
  );
}
