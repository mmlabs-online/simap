import { describe, expect, it } from "vitest";
import { isCanonicalUuid } from "@/lib/validate/uuid";
import { uploadTrackId } from "./upload-id";

const O = "11111111-1111-4111-8111-111111111111";
const S = "22222222-2222-4222-8222-222222222222";
const R = "33333333-3333-4333-8333-333333333333";

describe("uploadTrackId", () => {
  it("deterministic; differs by org, sub and requestId; isCanonicalUuid (version 8)", () => {
    const id = uploadTrackId(O, S, R);
    expect(id).toBe(uploadTrackId(O, S, R));
    expect(isCanonicalUuid(id)).toBe(true);
    expect(id[14]).toBe("8");
    expect("89ab").toContain(id[19]);
    expect(uploadTrackId(S, S, R)).not.toBe(id);
    expect(uploadTrackId(O, O, R)).not.toBe(id);
    expect(uploadTrackId(O, S, O)).not.toBe(id);
  });
});
