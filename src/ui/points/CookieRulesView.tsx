import Link from "next/link";
import { apiErrorMessage } from "../copy/api";
import { cookieRulesCopy as copy } from "../copy/cookie-rules";
import { Button } from "../Button";
import { Card } from "../Card";
import { CookieIcon } from "../CookieIcon";
import type { CookieRules, RuleAmount, RuleRow } from "./cookie-rules-rows";
import type { PointsGate } from "./points-gate-state";

export type CookieRulesViewProps = {
  gate: PointsGate;
  status: "loading" | "error" | "ready";
  rules: CookieRules | null;
  errorCode: string | null;
  onRetry: () => void;
};

const LINK_CLASS =
  "inline-flex min-h-11 items-center text-label font-semibold text-text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2";

function Amount({ amount }: { amount: RuleAmount }) {
  if (amount.kind === "free") {
    return (
      <>
        <span className="sr-only">{copy.priceLabel}</span>
        {copy.free}
      </>
    );
  }
  const reward = amount.kind === "reward";
  const text = reward
    ? copy.reward(amount.n)
    : amount.kind === "price"
      ? copy.price(amount.n)
      : copy.priceRange(amount.min, amount.max);
  return (
    <>
      <span className="sr-only">{reward ? copy.rewardLabel : copy.priceLabel}</span>
      <CookieIcon className="shrink-0" />
      {text}
    </>
  );
}

function Row({ row }: { row: RuleRow }) {
  return (
    <li className="flex min-w-0 items-start gap-3">
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="text-label text-text-primary">{row.label}</span>
        {row.details.map((d) => (
          <span key={d} className="text-caption text-text-secondary">
            {d}
          </span>
        ))}
        {row.link && (
          <Link href={row.link.href} className={`${LINK_CLASS} self-start`}>
            {row.link.label}
          </Link>
        )}
      </div>
      {row.amount && (
        <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-right font-mono text-label text-text-primary">
          <Amount amount={row.amount} />
        </span>
      )}
    </li>
  );
}

function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <Card className="flex min-w-0 flex-col gap-3 p-4">
      <section aria-labelledby={id} className="flex min-w-0 flex-col gap-3">
        <h2 id={id} className="text-subtitle text-text-primary">
          {title}
        </h2>
        {children}
      </section>
    </Card>
  );
}

/** The Cookie rules page body (PTS-13): earn, costs, fair play. One column, no table. Pure. */
export function CookieRulesView(p: CookieRulesViewProps) {
  const heading = <h1 className="text-display text-text-primary">{copy.title}</h1>;
  const off = p.gate === "off" || (p.status === "ready" && p.rules === null);
  if (off) {
    return (
      <div className="page-content flex flex-col gap-4">
        {heading}
        <Card className="flex flex-col gap-1 p-4">
          <h2 className="text-title text-text-primary">{copy.off.title}</h2>
          <p className="text-body text-text-secondary">{copy.off.body}</p>
        </Card>
      </div>
    );
  }
  const loading = p.gate === "unknown" || p.status === "loading";
  const rules = !loading && p.status === "ready" ? p.rules : null;
  return (
    <div className="page-content flex flex-col gap-4" aria-busy={loading}>
      {heading}
      {loading && (
        <Card className="h-48 animate-pulse">
          <div aria-busy="true" className="h-full" />
        </Card>
      )}
      {!loading && p.status === "error" && (
        <Card className="flex flex-col items-start gap-3 p-4">
          <p role="alert" className="text-label font-semibold text-danger">
            {apiErrorMessage(p.errorCode ?? "internal")}
          </p>
          <Button variant="tonal" size="sm" onClick={p.onRetry}>
            {copy.retry}
          </Button>
        </Card>
      )}
      {rules && (
        <>
          <p className="text-caption text-text-secondary">{copy.intro}</p>
          <Section id="rules-earn" title={copy.sections.earn}>
            {rules.earnEmpty && (
              <p className="text-label text-text-secondary">{copy.noAutoRules}</p>
            )}
            <ul aria-labelledby="rules-earn" className="flex min-w-0 flex-col gap-3">
              {rules.earn.map((r) => (
                <Row key={r.key} row={r} />
              ))}
            </ul>
          </Section>
          <Section id="rules-costs" title={copy.sections.costs}>
            <ul aria-labelledby="rules-costs" className="flex min-w-0 flex-col gap-3">
              {rules.costs.map((r) => (
                <Row key={r.key} row={r} />
              ))}
            </ul>
            {rules.refunds.length > 0 && (
              <ul aria-label={copy.refunds.label} className="flex min-w-0 flex-col gap-1">
                {rules.refunds.map((t) => (
                  <li key={t} className="text-caption text-text-secondary">
                    {t}
                  </li>
                ))}
              </ul>
            )}
          </Section>
          <Section id="rules-fair" title={copy.sections.fairPlay}>
            <ul aria-labelledby="rules-fair" className="flex min-w-0 flex-col gap-1">
              {rules.fairPlay.map((t) => (
                <li key={t} className="text-caption text-text-secondary">
                  {t}
                </li>
              ))}
            </ul>
          </Section>
        </>
      )}
    </div>
  );
}
