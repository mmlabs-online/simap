# Consult — ux-architect (BUG-026)

**Findings**
- The open rules in PTS-14 "When it opens" are about where the member is, not how the check was triggered. They are sufficient for a notification-triggered open: visible tab, no modal dialog, no editable field focused, What's new first, never stacked. The "waits, opens when the blocking dialog closes or on next navigation" clause covers a credit that lands mid-typing.
- Wording gap: the spec justifies opening in an open tab with "natural breaks" (navigation, page load, end of own check-in). A notification arrival is not a natural break, so "it never opens in the middle of other work" now rests only on the focus/dialog guards. Still adequate, but the rationale text must be amended, not just the trigger list.
- The "next navigation" fallback and the "opens when the dialog closes" wake-up remain the only retry points. No timer.

**Recommendations**
1. Keep every guard; no extra delay or debounce beyond the single balance re-read.
2. A trigger that lands while typing must not be lost: the pending state stays, and the existing wait path opens it later. Test: arrival with an editable field focused opens after blur or navigation, not never. Do not widen the spec's wake-up list in BUG-026; follow-up if there is no blur wake-up.
3. A burst of notifications gives one re-read per rise of the unread count; "never stacked" and "joins the next celebration" cover the rest.
4. Amend PTS-14 "When it checks" with a fourth bullet (new unread notification → balance re-read once → a rise runs the check), the OQ-213 default and the "natural breaks" sentence; record the decision in `work/decisions.md`.
5. Filtering to the three cookie kinds is optional: a balance that did not rise causes no history read.

**Bell item stays unread: yes.** The celebration has its own marker (OQ-215); it must not mark the bell item read (the bell keeps the full kudos text / reason and is the durable record).

**Risks**
- Mid-click focus: the pop-up may open as the member is about to press a button; not caught by the guards; acceptable (dismissible), known low risk.
- Re-read racing a navigation re-read: the "last seen balance" comparison dedupes it.
- A failed re-read has no retry; consistent with "no re-read on a failed refresh".

**Open questions**
- None blocking. Optional follow-up: wake the waiting pop-up when an editable field loses focus.
