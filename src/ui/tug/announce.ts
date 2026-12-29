/** What the sheet says to a screen reader (GAM-21 *Accessibility*). Pure text. */
import { TUG_MATCH_TICKS, TUG_TICK_MS } from "@/lib/tug/rules";
import { tugCue } from "@/lib/tug/schedule";
import { tugSheetCopy as copy } from "../copy/tug";
import type { TugState } from "./play-flow";
import { tugFailureWords } from "./refusals";

/** The heading and the line under it of a finished play (GAM-20 *Result*): the server's answer, never a local one. */
export function resultWords(state: TugState): { title: string; detail: string | null } | null {
  const { phase, result, failure } = state;
  if (phase === "failed") return tugFailureWords(failure!);
  if (phase !== "result" || !result) return null;
  if (result.status === "lost") return { title: copy.lost(result.opponent), detail: copy.spent };
  return result.rewardPaid
    ? { title: copy.wonReward(result.reward), detail: null }
    : { title: copy.won, detail: copy.wonNothing(result.opponent) };
}

/** "Go" is kept for this long; a warning takes its place. */
const GO_TICKS = 20;

/**
 * The text of the live region: it changes only when there is something to say, once. The empty string says nothing and
 * lets the same warning be said again.
 */
export function announceTug(state: TugState): string {
  const { phase, game, net } = state;
  // The question is a dialog of its own and is read as it opens.
  if (state.leaving) return "";
  if (phase === "paying")
    return net === "retrying" ? copy.unconfirmedStart : net === "stuck" ? copy.payOnce : "";
  if (phase === "sending" && net === "retrying")
    return `${copy.sendingAgain.title} ${copy.sendingAgain.detail}`;
  // A result is read from its heading, which takes the focus: saying it here too would say it twice.
  if (phase !== "playing" || !game) return "";
  if (game.countdown > 0) return copy.getReady;
  const cue = tugCue(game.match.schedule, game.match.tick);
  if (cue) return cue.stage === "warn" ? copy.cue[game.mode][cue.kind].warn : "";
  return game.match.tick < GO_TICKS ? copy.announceGo((TUG_MATCH_TICKS * TUG_TICK_MS) / 1000) : "";
}
