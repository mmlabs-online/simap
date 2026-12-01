/** Runs one async job at a time. The busy flag is set before the first `await`, so a double Enter runs once. */
export function createSendGuard() {
  let busy = false;
  return {
    async run<T>(fn: () => Promise<T>): Promise<T | null> {
      if (busy) return null;
      busy = true;
      try {
        return await fn();
      } finally {
        busy = false;
      }
    },
  };
}

/** The draft after a send: cleared only when it sent fine and was not edited meanwhile. */
export function draftAfterSend({
  current,
  sent,
  ok,
}: {
  current: string;
  sent: string;
  ok: boolean;
}): string {
  return ok && current === sent ? "" : current;
}
