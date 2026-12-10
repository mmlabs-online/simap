import { Button } from "../Button";
import { cookieNumber, cookieWord } from "../copy/cookies";
import { musicCopy } from "../copy/music";
import { CookieIcon } from "../CookieIcon";
import type { LoungeCost } from "./lounge-cost";

const copy = musicCopy.lounge;

/** "Add · 1 cookie" with the icon before the amount, or "Add · free" (PTS-11). */
export function PricedText({ lead, price }: { lead: string; price: number }) {
  if (price === 0) return <>{copy.priced(lead, 0)}</>;
  return (
    <>
      {lead} ·{" "}
      <span className="inline-flex items-center gap-1 whitespace-nowrap align-middle">
        <CookieIcon className="shrink-0" />
        {cookieNumber(price)} {cookieWord(price)}
      </span>
    </>
  );
}

/** "Your balance: 12 cookies", or the loading or failed text with Try again. Plain text, not a live region. */
export function BalanceLine({ cost, onRetry }: { cost: LoungeCost; onRetry: () => void }) {
  if (cost.kind === "off") return null;
  const failed = cost.kind === "failed" || (cost.kind === "on" && cost.balance === "failed");
  if (failed) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-label text-danger">
          {cost.kind === "failed" ? copy.costFailed : copy.balanceFailed}
        </p>
        <Button variant="tonal" className="min-h-11" onClick={onRetry}>
          {copy.retryCost}
        </Button>
      </div>
    );
  }
  if (cost.kind === "loading" || cost.spend === null) {
    return <p className="text-label text-text-secondary">{copy.balanceLoading}</p>;
  }
  return (
    <p className="flex flex-wrap items-center gap-1 text-label text-text-secondary">
      {copy.balance}
      <span className="inline-flex items-center gap-1 font-semibold text-text-primary">
        <CookieIcon className="shrink-0" />
        {cookieNumber(cost.spend)} {cookieWord(cost.spend)}
      </span>
    </p>
  );
}
