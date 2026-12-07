// When an Ask answer shows the "Was this helpful?" question. Like Claude: every answer
// keeps small thumbs icons, but the question itself appears only sometimes.

/** Share of answers that show the question. */
export const ASK_FEEDBACK_CHANCE = 1 / 3;

/**
 * Decide once, when an answer arrives, whether it shows the question.
 * At most once per conversation; `rand` is Math.random() (injected for tests).
 */
export function shouldAskFeedback(askedThisConversation: boolean, rand: number): boolean {
  return !askedThisConversation && rand < ASK_FEEDBACK_CHANCE;
}
