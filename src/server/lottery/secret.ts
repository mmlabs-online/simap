import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { commitmentInput, pickNumber } from "@/lib/lottery/commit";

/**
 * GAM-02 *Commit-reveal*: a draw's number (uniform 000..999, Node's crypto RNG), a random 32-byte salt and the
 * SHA-256 commitment. The caller stores all three; the number and salt never leave the server before the draw time.
 * Never logs.
 */
export function newDrawSecret(
  orgId: string,
  drawNo: number,
): { number: number; salt: Buffer; commitment: Buffer } {
  const number = pickNumber(() => randomBytes(2).readUInt16BE(0));
  const salt = randomBytes(32);
  const commitment = createHash("sha256")
    .update(commitmentInput({ orgId, drawNo, number, saltHex: salt.toString("hex") }))
    .digest();
  return { number, salt, commitment };
}
