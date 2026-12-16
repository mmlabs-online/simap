/** GAM-02 *Commit-reveal*: the commitment is SHA-256(`<org id>:<draw no.>:<number as 3 digits>:<salt hex>`). */

export function formatNumber(n: number): string {
  return String(n).padStart(3, "0");
}

export function commitmentInput(p: {
  orgId: string;
  drawNo: number;
  number: number;
  saltHex: string;
}): string {
  return `${p.orgId.toLowerCase()}:${p.drawNo}:${formatNumber(p.number)}:${p.saltHex.toLowerCase()}`;
}

/** Uniform 0..999 from 16-bit values: values of 64000 and above are rejected (64000 = 64 x 1000). */
export function pickNumber(nextUint16: () => number): number {
  for (;;) {
    const u = nextUint16();
    if (u < 64000) return u % 1000;
  }
}

/** True when the revealed number and salt match the published commitment. Web Crypto only (Node 22 and browsers). */
export async function verifyDraw(p: {
  orgId: string;
  drawNo: number;
  number: number;
  saltHex: string;
  commitmentHex: string;
}): Promise<boolean> {
  const digest = await globalThis.crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(commitmentInput(p)),
  );
  const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return hex === p.commitmentHex.toLowerCase();
}
