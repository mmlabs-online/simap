const CODE_RE = /^[a-z0-9_]{1,64}$/;

/** The report error code for a route error: the (server-made) digest if it fits the code pattern, else a fixed code. */
export function routeErrorCode(digest: string | undefined): string {
  const code = digest?.toLowerCase();
  return code !== undefined && CODE_RE.test(code) ? code : "render_error";
}
