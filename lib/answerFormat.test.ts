import { describe, expect, it } from "vitest";
import { parseAnswer, type Block, type Line } from "./answerFormat";

const text = (line: Line) => line.spans.map((s) => s.text).join("");
const para = (b: Block): Line => {
  if (b.kind !== "para") throw new Error(`expected para, got ${b.kind}`);
  return b.line;
};
const list = (b: Block): Line[] => {
  if (b.kind !== "list") throw new Error(`expected list, got ${b.kind}`);
  return b.items;
};

const EXAMPLE = [
  "For your Tuesday 8:30 AM class at the Science & Engineering Resource Center (SERC) on Busch, your permit allows you to park at **Lot 103** on Livingston [Rule]. ",
  "",
  "* **Recommendation:** Park at Lot 103 [Rule]. ",
  "* **Congestion:** Lot 103 is likely open, though confidence in this estimate is low [Prediction].",
  "* **Bus / Transit:** Catch the **B (Livingston ↔ Busch)** bus from the Quads stop by 8:13 AM to arrive on time [Schedule]. ",
  "* **Park by:** Aim to park by 8:08 AM [Prediction].",
  "",
  "Rules shown are a pilot draft — confirm on rudots.rutgers.edu.",
].join("\r\n");

describe("parseAnswer: real Gemini example", () => {
  const blocks = parseAnswer(EXAMPLE);

  it("produces para, list, note", () => {
    expect(blocks.map((b) => b.kind)).toEqual(["para", "list", "note"]);
  });

  it("lead paragraph has bold lot, rule source and no label", () => {
    const line = para(blocks[0]);
    expect(line.label).toBeUndefined();
    expect(line.sources).toEqual(["rule"]);
    expect(line.spans).toEqual([
      {
        text: "For your Tuesday 8:30 AM class at the Science & Engineering Resource Center (SERC) on Busch, your permit allows you to park at ",
      },
      { text: "Lot 103", bold: true },
      { text: " on Livingston." },
    ]);
  });

  it("list items have labels, cleaned text and sources", () => {
    const items = list(blocks[1]);
    expect(items.map((i) => i.label)).toEqual(["Recommendation", "Congestion", "Bus / Transit", "Park by"]);
    expect(items.map((i) => i.sources)).toEqual([["rule"], ["prediction"], ["schedule"], ["prediction"]]);
    expect(text(items[0])).toBe("Park at Lot 103.");
    expect(text(items[1])).toBe("Lot 103 is likely open, though confidence in this estimate is low.");
    expect(items[2].spans).toEqual([
      { text: "Catch the " },
      { text: "B (Livingston ↔ Busch)", bold: true },
      { text: " bus from the Quads stop by 8:13 AM to arrive on time." },
    ]);
    expect(text(items[3])).toBe("Aim to park by 8:08 AM.");
  });

  it("ends with the pilot-draft note", () => {
    expect(blocks[2]).toEqual({
      kind: "note",
      text: "Rules shown are a pilot draft — confirm on rudots.rutgers.edu.",
    });
  });
});

describe("parseAnswer: basics", () => {
  it("returns [] for empty input", () => {
    expect(parseAnswer("")).toEqual([]);
    expect(parseAnswer("   \n\n  ")).toEqual([]);
  });

  it("joins consecutive lines into one paragraph", () => {
    const blocks = parseAnswer("Park at Lot 48.\nIt is usually open.");
    expect(blocks).toHaveLength(1);
    expect(text(para(blocks[0]))).toBe("Park at Lot 48. It is usually open.");
  });

  it("splits paragraphs on blank lines", () => {
    expect(parseAnswer("One.\n\nTwo.").map((b) => b.kind)).toEqual(["para", "para"]);
  });

  it("ends a list when a non-bullet line follows", () => {
    const blocks = parseAnswer("- a\n- b\nAfter.");
    expect(blocks.map((b) => b.kind)).toEqual(["list", "para"]);
    expect(list(blocks[0]).map(text)).toEqual(["a", "b"]);
    expect(text(para(blocks[1]))).toBe("After.");
  });

  it("supports all bullet markers in one list", () => {
    const blocks = parseAnswer("* one\n- two\n• three\n+ four");
    expect(list(blocks[0]).map(text)).toEqual(["one", "two", "three", "four"]);
  });

  it("parses numbered lists", () => {
    const blocks = parseAnswer("Steps:\n\n1. Park at **Lot 105** [Rule].\n2) Take the **LX** [Schedule].");
    expect(blocks.map((b) => b.kind)).toEqual(["para", "list"]);
    const items = list(blocks[1]);
    expect(items.map(text)).toEqual(["Park at Lot 105.", "Take the LX."]);
    expect(items[1].spans[1]).toEqual({ text: "LX", bold: true });
    expect(items.map((i) => i.sources)).toEqual([["rule"], ["schedule"]]);
  });

  it("appends indented continuation lines to the previous bullet", () => {
    const blocks = parseAnswer("- Park at Lot 48\n  near the stadium [Rule].\n- Bus: LX");
    const items = list(blocks[0]);
    expect(items).toHaveLength(2);
    expect(text(items[0])).toBe("Park at Lot 48 near the stadium.");
    expect(items[0].sources).toEqual(["rule"]);
    expect(items[1].label).toBe("Bus");
  });

  it("turns headings into bold paragraphs", () => {
    const blocks = parseAnswer("## Your plan\nPark at Lot 103.");
    expect(blocks).toHaveLength(2);
    expect(para(blocks[0])).toEqual({ spans: [{ text: "Your plan", bold: true }], sources: [] });
    expect(text(para(blocks[1]))).toBe("Park at Lot 103.");
  });

  it("strips horizontal rules", () => {
    const blocks = parseAnswer("Above.\n---\nBelow.\n\n***\n");
    expect(blocks.map((b) => (b.kind === "para" ? text(b.line) : b.kind))).toEqual(["Above.", "Below."]);
  });
});

describe("parseAnswer: source tags", () => {
  it("handles combined tag forms and dedupes in first-seen order", () => {
    const [b] = parseAnswer("Lot 103 is open [Rule, Prediction]. Bus at 8:13 [Rule; Schedule].");
    const line = para(b);
    expect(line.sources).toEqual(["rule", "prediction", "schedule"]);
    expect(text(line)).toBe("Lot 103 is open. Bus at 8:13.");
  });

  it("handles adjacent brackets, case and extra spaces", () => {
    const [b] = parseAnswer("Go to Lot 48 [ rule ][SCHEDULE] [ Student   Reports ].");
    expect(para(b).sources).toEqual(["rule", "schedule", "reports"]);
    expect(text(para(b))).toBe("Go to Lot 48.");
  });

  it("maps reports and maps tags", () => {
    const [b] = parseAnswer("Filling fast [Reports]. Entrance on Hospital Rd [Maps].");
    expect(para(b).sources).toEqual(["reports", "maps"]);
    expect(text(para(b))).toBe("Filling fast. Entrance on Hospital Rd.");
  });

  it("removes comma-separated bracket tags without leaving debris", () => {
    const [b] = parseAnswer("Likely open [Prediction], [Student reports].");
    expect(text(para(b))).toBe("Likely open.");
    expect(para(b).sources).toEqual(["prediction", "reports"]);
  });

  it("accepts parenthesised tags only when exactly a known tag", () => {
    const [b] = parseAnswer("Park at Lot 103 (Rule). Near the gym (SERC).");
    expect(para(b).sources).toEqual(["rule"]);
    expect(text(para(b))).toBe("Park at Lot 103. Near the gym (SERC).");
  });

  it("drops brackets from unknown bracketed words", () => {
    const [b] = parseAnswer("Park at [Lot 103] by [note] 9 AM.");
    expect(text(para(b))).toBe("Park at Lot 103 by note 9 AM.");
    expect(para(b).sources).toEqual([]);
  });

  it("does not treat mixed known/unknown brackets as tags", () => {
    const [b] = parseAnswer("See [Rule, footnote].");
    expect(para(b).sources).toEqual([]);
    expect(text(para(b))).toBe("See Rule, footnote.");
  });
});

describe("parseAnswer: inline formatting", () => {
  it("turns markdown links into spans with href (http/https only)", () => {
    const [b] = parseAnswer("See [the DOTS map](https://example.com/map) or [this](javascript:alert(1)).");
    const spans = para(b).spans;
    expect(spans).toContainEqual({ text: "the DOTS map", href: "https://example.com/map" });
    expect(spans.some((s) => s.href?.startsWith("javascript"))).toBe(false);
  });

  it("links bare rudots.rutgers.edu", () => {
    const [b] = parseAnswer("Check rudots.rutgers.edu for updates.");
    expect(para(b).spans).toEqual([
      { text: "Check " },
      { text: "rudots.rutgers.edu", href: "https://rudots.rutgers.edu" },
      { text: " for updates." },
    ]);
  });

  it("supports __bold__ and merges adjacent same-format spans", () => {
    const [b] = parseAnswer("Use __Lot 48__**, gate B** today.");
    expect(para(b).spans).toEqual([
      { text: "Use " },
      { text: "Lot 48, gate B", bold: true },
      { text: " today." },
    ]);
  });

  it("strips italics without breaking snake_case or 8*3", () => {
    const [b] = parseAnswer("This is *very* _likely_ fine for my_var and 8*3.");
    expect(para(b).spans).toEqual([{ text: "This is very likely fine for my_var and 8*3." }]);
  });

  it("removes stray asterisks and backticks", () => {
    const [b] = parseAnswer("**Lot 103 is open* and `code` ** here");
    const line = para(b);
    expect(text(line)).not.toMatch(/[*`]/);
    expect(text(line)).toBe("Lot 103 is open and code here");
  });
});

describe("parseAnswer: labels", () => {
  it("accepts **Label**: form", () => {
    const [b] = parseAnswer("- **Park at**: Lot 103 [Rule]");
    const [item] = list(b);
    expect(item.label).toBe("Park at");
    expect(text(item)).toBe("Lot 103");
  });

  it("accepts short plain labels", () => {
    const [b] = parseAnswer("- Park by: 8:08 AM [Prediction]\n- Lot status: likely open");
    expect(list(b).map((i) => i.label)).toEqual(["Park by", "Lot status"]);
    expect(text(list(b)[0])).toBe("8:08 AM");
  });

  it("does not label times like 8:30", () => {
    const [b] = parseAnswer("8:30 AM class: park at Lot 103.");
    expect(para(b).label).toBeUndefined();
    expect(text(para(b))).toBe("8:30 AM class: park at Lot 103.");
  });

  it("rejects long, lowercase or digit plain labels", () => {
    expect(para(parseAnswer("This is a long sentence: with a colon.")[0]).label).toBeUndefined();
    expect(para(parseAnswer("note: lowercase start")[0]).label).toBeUndefined();
    expect(para(parseAnswer("Lot 103: open")[0]).label).toBeUndefined();
  });
});

describe("parseAnswer: pilot-draft note", () => {
  it("moves a mid-answer disclaimer to the end and dedupes it", () => {
    const blocks = parseAnswer(
      [
        "Rules shown are a pilot draft — confirm on rudots.rutgers.edu.",
        "",
        "- Park at: **Lot 103** [Rule]",
        "- *Rules shown are a pilot draft — confirm on rudots.rutgers.edu.*",
        "",
        "Leave by 8 AM.",
      ].join("\n"),
    );
    expect(blocks.map((b) => b.kind)).toEqual(["list", "para", "note"]);
    expect(list(blocks[0])).toHaveLength(1);
    expect(blocks[2]).toEqual({ kind: "note", text: "Rules shown are a pilot draft — confirm on rudots.rutgers.edu." });
  });

  it("splits a disclaimer sentence out of a paragraph", () => {
    const blocks = parseAnswer(
      "Park at Lot 103 [Rule]. Rules shown are a pilot draft — confirm on **rudots.rutgers.edu**. Leave early.",
    );
    expect(blocks.map((b) => b.kind)).toEqual(["para", "note"]);
    expect(text(para(blocks[0]))).toBe("Park at Lot 103. Leave early.");
    expect(blocks[1]).toEqual({ kind: "note", text: "Rules shown are a pilot draft — confirm on rudots.rutgers.edu." });
  });

  it("does not treat a plain rudots mention as the note", () => {
    const blocks = parseAnswer("Lot not found — check rudots.rutgers.edu.");
    expect(blocks.map((b) => b.kind)).toEqual(["para"]);
  });
});
