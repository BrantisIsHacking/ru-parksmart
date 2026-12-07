import { describe, expect, it } from "vitest";
import { ASK_FEEDBACK_CHANCE, shouldAskFeedback } from "./chatFeedback";

describe("shouldAskFeedback", () => {
  it("asks about 1 in 3 answers", () => {
    expect(ASK_FEEDBACK_CHANCE).toBeCloseTo(1 / 3);
    expect(shouldAskFeedback(false, 0.1)).toBe(true);
    expect(shouldAskFeedback(false, 0.5)).toBe(false);
  });

  it("asks at most once per conversation", () => {
    expect(shouldAskFeedback(true, 0)).toBe(false);
  });
});
