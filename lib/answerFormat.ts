// Turns the Ask assistant's lightly-formatted text into structured blocks the
// chat UI can render: paragraphs, bullet lists, an optional label per line,
// bold/link spans, and source tags ([Rule], [Prediction], ...) pulled out so
// the UI can show them as chips. Pure and dependency-free so it runs anywhere.

export type SourceTag = "rule" | "prediction" | "reports" | "schedule" | "traffic" | "maps";
export interface Span { text: string; bold?: boolean; href?: string }
export interface Line { label?: string; spans: Span[]; sources: SourceTag[] }
export type Block =
  | { kind: "para"; line: Line }
  | { kind: "list"; items: Line[] }
  | { kind: "note"; text: string };

const TAG_MAP: Record<string, SourceTag> = {
  rule: "rule",
  rules: "rule",
  prediction: "prediction",
  predictions: "prediction",
  "student reports": "reports",
  "student report": "reports",
  reports: "reports",
  schedule: "schedule",
  traffic: "traffic",
  maps: "maps",
  "google maps": "maps",
};

const SENTINEL = "\u0000";
const RUDOTS_HREF = "https://rudots.rutgers.edu";

function normTag(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, " ");
}

/** Every comma/semicolon-separated part must be a known tag, or this isn't a tag group. */
function tagsFrom(inner: string): SourceTag[] | null {
  const parts = inner
    .split(/\s*(?:[,;/&|+]|\band\b)\s*/i)
    .map(normTag)
    .filter(Boolean);
  if (parts.length === 0) return null;
  const out: SourceTag[] = [];
  for (const p of parts) {
    const t = TAG_MAP[p];
    if (!t) return null;
    out.push(t);
  }
  return out;
}

/** Remove spacing/punctuation debris left after stripping tags. */
function tidy(s: string): string {
  return s
    .replace(/[ \t ]+/g, " ")
    .replace(/ +([.,;:!?)\]])/g, "$1")
    .replace(/\( +/g, "(")
    .replace(/\(\)/g, "")
    .replace(/([,;:])(?=[.!?])/g, "")
    .replace(/ {2,}/g, " ")
    .trim();
}

function extractSources(text: string): { text: string; sources: SourceTag[] } {
  const sources: SourceTag[] = [];
  const add = (ts: SourceTag[]) => {
    for (const t of ts) if (!sources.includes(t)) sources.push(t);
  };
  let s = text.replace(
    /\[([^[\]\n]*)\](?!\()|\(([^()[\]\n]*)\)/g,
    (m, bracket: string | undefined, paren: string | undefined) => {
      if (bracket !== undefined) {
        const ts = tagsFrom(bracket);
        if (ts) {
          add(ts);
          return SENTINEL;
        }
        return m;
      }
      const t = TAG_MAP[normTag(paren ?? "")];
      if (t) {
        add([t]);
        return SENTINEL;
      }
      return m;
    },
  );
  if (s.includes(SENTINEL)) {
    // "[Rule], [Prediction]" or "[Rule] and [Schedule]" collapse to one removal.
    s = s.replace(/\u0000(?:\s*(?:[,;&]|and)?\s*\u0000)+/g, SENTINEL);
    s = s.split(SENTINEL).join(" ");
    s = tidy(s).replace(/^[,;:]\s*/, "");
  }
  return { text: s, sources };
}

function labelOk(label: string, maxLen: number, maxWords: number): boolean {
  if (!label || label.length > maxLen) return false;
  if (/\d/.test(label)) return false;
  const words = label.split(/\s+/).filter((w) => /[A-Za-z]/.test(w));
  return words.length >= 1 && words.length <= maxWords;
}

function extractLabel(s: string): { label?: string; rest: string } {
  // **Label:** rest   /   __Label:__ rest
  let m = s.match(/^(\*\*|__)\s*([^*_\n]+?)\s*:\s*\1\s*([\s\S]*)$/);
  // **Label**: rest
  if (!m) m = s.match(/^(\*\*|__)\s*([^*_\n]+?)\s*\1\s*:\s*([\s\S]*)$/);
  if (m) {
    const label = m[2].trim();
    if (labelOk(label, 40, 5)) return { label, rest: m[3] };
  }
  // Plain "Label: rest" — capitalised, at most 3 words / 24 chars, no digits.
  const p = s.match(/^([A-Z][A-Za-z'&/ -]*?)\s*:\s+([\s\S]*)$/);
  if (p) {
    const label = p[1].trim();
    if (labelOk(label, 24, 3)) return { label, rest: p[2] };
  }
  return { rest: s };
}

/** Strip markdown that has no visual meaning here (italics, code, stray markers, unknown brackets). */
function plainClean(s: string): string {
  let t = s.replace(/\[([^[\]\n]*)\]/g, "$1");
  t = t.replace(/`+/g, "");
  // *italic*  — not when glued to word characters (e.g. 8*3)
  t = t.replace(/(^|[^\w*])\*(?![\s*])([^*\n]+?)(?<!\s)\*(?![\w*])/g, "$1$2");
  // _italic_ — not inside snake_case words
  t = t.replace(/(^|[^\w])_(?![\s_])([^_\n]+?)(?<!\s)_(?!\w)/g, "$1$2");
  // Stray asterisks: keep only a single * between two word chars (8*3).
  t = t.replace(/\*+/g, (m: string, off: number, str: string) => {
    const before = str[off - 1] ?? "";
    const after = str[off + m.length] ?? "";
    return m.length === 1 && /\w/.test(before) && /\w/.test(after) ? m : "";
  });
  // Stray double underscores at word edges.
  t = t.replace(/(?<!\w)__+|__+(?!\w)/g, "");
  return t;
}

const RUDOTS_RE = /(?:https?:\/\/)?(?:www\.)?rudots\.rutgers\.edu(?:\/[^\s)\]]*[^\s)\].,;:!?])?\/?/gi;

function pushSpan(out: Span[], text: string, bold: boolean, href?: string) {
  if (!text) return;
  const span: Span = { text };
  if (bold) span.bold = true;
  if (href) span.href = href;
  out.push(span);
}

function plainSpans(seg: string, bold: boolean, out: Span[]) {
  const s = plainClean(seg);
  let last = 0;
  for (const m of s.matchAll(RUDOTS_RE)) {
    const idx = m.index ?? 0;
    pushSpan(out, s.slice(last, idx), bold);
    const raw = m[0];
    const href = /^https?:\/\//i.test(raw)
      ? raw
      : raw.replace(/\/$/, "") === "rudots.rutgers.edu" || raw.replace(/\/$/, "") === "www.rudots.rutgers.edu"
        ? RUDOTS_HREF
        : `https://${raw}`;
    pushSpan(out, raw, bold, href);
    last = idx + raw.length;
  }
  pushSpan(out, s.slice(last), bold);
}

const TOKEN_RE = /\[([^[\]\n]+)\]\(([^()\s]+)\)|\*\*(?=\S)([\s\S]+?)\*\*|(?<!\w)__(?=\S)([\s\S]+?)__(?!\w)/g;

function tokenize(text: string, bold: boolean, out: Span[]) {
  let last = 0;
  for (const m of text.matchAll(TOKEN_RE)) {
    const idx = m.index ?? 0;
    if (idx > last) plainSpans(text.slice(last, idx), bold, out);
    if (m[1] !== undefined) {
      const linkText = plainClean(m[1]);
      const url = m[2];
      pushSpan(out, linkText, bold, /^https?:\/\//i.test(url) ? url : undefined);
    } else {
      const inner = m[3] ?? m[4] ?? "";
      if (bold) plainSpans(inner, true, out);
      else tokenize(inner, true, out);
    }
    last = idx + m[0].length;
  }
  if (last < text.length) plainSpans(text.slice(last), bold, out);
}

function sameFormat(a: Span, b: Span): boolean {
  return !!a.bold === !!b.bold && a.href === b.href;
}

function merge(spans: Span[]): Span[] {
  const out: Span[] = [];
  for (const s of spans) {
    const prev = out[out.length - 1];
    if (prev && sameFormat(prev, s)) prev.text += s.text;
    else out.push({ ...s });
  }
  return out;
}

function normaliseSpans(spans: Span[]): Span[] {
  let list = merge(spans).map((s) => ({ ...s, text: s.text.replace(/\s+/g, " ") }));
  for (let i = 0; i < list.length; i++) {
    const cur = list[i];
    const prev = list[i - 1];
    if (prev && /\s$/.test(prev.text) && /^\s/.test(cur.text)) cur.text = cur.text.replace(/^\s+/, "");
    const next = list[i + 1];
    if (next && /\s$/.test(cur.text) && /^[.,;:!?)]/.test(next.text)) cur.text = cur.text.replace(/\s+$/, "");
  }
  if (list.length) {
    list[0].text = list[0].text.replace(/^\s+/, "");
    list[list.length - 1].text = list[list.length - 1].text.replace(/\s+$/, "");
  }
  list = list.filter((s) => s.text.length > 0);
  return merge(list);
}

function inline(text: string): Span[] {
  const out: Span[] = [];
  tokenize(text, false, out);
  return normaliseSpans(out);
}

function flatten(text: string): string {
  return tidy(inline(extractSources(text).text).map((s) => s.text).join(""));
}

function parseLine(raw: string, heading: boolean): Line | null {
  const { text, sources } = extractSources(raw);
  let label: string | undefined;
  let rest = text;
  if (!heading) {
    const l = extractLabel(text);
    if (l.label) {
      label = tidy(plainClean(l.label)).replace(/:$/, "");
      rest = l.rest;
    }
  }
  let spans = inline(tidy(rest));
  if (heading) spans = merge(spans.map((s) => ({ ...s, bold: true })));
  if (!label && spans.length === 0) return null;
  const line: Line = { spans, sources };
  if (label) line.label = label;
  return line;
}

const PILOT_RE = /pilot draft/i;
const RUDOTS_TEST = /rudots\.rutgers\.edu/i;
const DISCLAIMER_RE =
  /(^|[.!?]["')\]]*\s+)([^.!?]*?pilot draft[\s\S]*?rudots\.rutgers\.edu(?:\/[^\s)\]]*)?[*_]*(?:\s*\[[^\]\n]*\])*[*_]*[.!]?[*_]*)/i;

/** Pull a pilot-draft disclaimer sentence out of a paragraph/item. */
function splitDisclaimer(raw: string): { rest: string; note?: string } {
  if (!PILOT_RE.test(raw) || !RUDOTS_TEST.test(raw)) return { rest: raw };
  const m = raw.match(DISCLAIMER_RE);
  if (!m || m.index === undefined) return { rest: "", note: flatten(raw) };
  const rest = (raw.slice(0, m.index) + m[1] + raw.slice(m.index + m[0].length)).trim();
  return { rest, note: flatten(m[2]) };
}

type Pending = { kind: "para"; lines: string[] } | { kind: "list"; items: string[] };

const HR_RE = /^\s*([-*_])(?:\s*\1){2,}\s*$/;
const HEADING_RE = /^\s{0,3}#{1,6}\s+(.*?)\s*#*\s*$/;
const BULLET_RE = /^(\s*)(?:[*\-•+]|\d{1,3}[.)])\s+(.*)$/;

export function parseAnswer(text: string): Block[] {
  if (!text || !text.trim()) return [];
  const blocks: Block[] = [];
  let note: string | undefined;
  let cur: Pending | null = null;

  const finalize = (raw: string, heading = false): Line | null => {
    const { rest, note: n } = splitDisclaimer(raw);
    if (n && note === undefined) note = n;
    if (!rest.trim()) return null;
    return parseLine(rest, heading);
  };

  const flush = () => {
    if (!cur) return;
    if (cur.kind === "para") {
      const line = finalize(cur.lines.join(" "));
      if (line) blocks.push({ kind: "para", line });
    } else {
      const items = cur.items.map((i) => finalize(i)).filter((l): l is Line => l !== null);
      if (items.length) blocks.push({ kind: "list", items });
    }
    cur = null;
  };

  for (const rawLine of text.replace(/\r\n?/g, "\n").split("\n")) {
    if (!rawLine.trim()) {
      flush();
      continue;
    }
    if (HR_RE.test(rawLine)) {
      flush();
      continue;
    }
    const h = rawLine.match(HEADING_RE);
    if (h) {
      flush();
      const line = finalize(h[1], true);
      if (line) blocks.push({ kind: "para", line });
      continue;
    }
    const b = rawLine.match(BULLET_RE);
    if (b) {
      if (!cur || cur.kind !== "list") {
        flush();
        cur = { kind: "list", items: [] };
      }
      cur.items.push(b[2].trim());
      continue;
    }
    if (cur && cur.kind === "list") {
      if (/^\s/.test(rawLine) && cur.items.length) {
        cur.items[cur.items.length - 1] += " " + rawLine.trim();
        continue;
      }
      flush();
    }
    if (!cur) cur = { kind: "para", lines: [] };
    (cur as { kind: "para"; lines: string[] }).lines.push(rawLine.trim());
  }
  flush();

  if (note) blocks.push({ kind: "note", text: note });
  return blocks;
}
