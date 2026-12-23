/**
 * Decides when an `org_maintenance` refusal starts a re-check of the current org (SHL-08). Only while the app is open,
 * and one at a time: a burst of refused calls gives one re-check, and the re-check's own refusal cannot start another.
 * The gate applies the re-check's answer, so a late refusal from a previous org never moves the current one.
 */
export function createMaintenanceRecheck({
  isReady,
  recheck,
}: {
  isReady: () => boolean;
  recheck: () => unknown;
}): () => void {
  let running = false;
  const done = () => {
    running = false;
  };
  return () => {
    if (running || !isReady()) return;
    running = true;
    new Promise((resolve) => resolve(recheck())).then(done, done);
  };
}
