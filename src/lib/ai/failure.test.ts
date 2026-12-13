import { describe, expect, it } from "vitest";
import { API_ERROR_CODES } from "@/lib/api/error";
import { AI_FAILURE_CODES, aiFailureStatus } from "./failure";

describe("aiFailureStatus", () => {
  it("maps the table", () => {
    expect(aiFailureStatus("ai_key_invalid")).toBe(422);
    expect(aiFailureStatus("ai_quota")).toBe(422);
    expect(aiFailureStatus("invalid_model")).toBe(422);
    expect(aiFailureStatus("ai_image_unsupported")).toBe(422);
    expect(aiFailureStatus("ai_unavailable")).toBe(502);
    expect(aiFailureStatus("ai_bad_output")).toBe(502);
  });
  it("every AI failure code maps to 422 or 502; none to 401/403", () => {
    for (const c of AI_FAILURE_CODES) {
      expect([422, 502]).toContain(aiFailureStatus(c));
      expect(API_ERROR_CODES).toContain(c);
    }
  });
});
