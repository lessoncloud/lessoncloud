/**
 * House voice for every reply a person reads.
 *
 * The models we route to share a recognisable register: a cheerful opener ("Great question!"),
 * a restatement of the request, bolded headings on a three-sentence answer, a bullet list where
 * a sentence would do, and a closing offer ("Let me know if you'd like…"). Each is harmless
 * alone; together they are what makes a reply read as machine-written. The policy below asks for
 * the register a good teacher uses, and `humanizeReply` removes the stock openers and closers
 * that slip through anyway. It never rewrites content, only framing.
 */

export const RESPONSE_VOICE = `Voice: write like an experienced teacher talking to one person. Start with the answer itself — no greeting, no "Great question", no "Certainly", no restating what was asked. Match length to the question: a quick question gets two to four sentences; a "how" or "explain" question gets a short explanation with one concrete example. Prefer plain sentences. Use a list only for steps that happen in order or for three or more parallel items, and headings only when the reply has several distinct parts. Use the person's own terms. Name specifics (the part, the number, the step) rather than generalities. No filler words such as "delve", "dive into", "tapestry", "realm", "crucial", "it's important to note", "in today's world". Do not end with an offer of more help or a summary of what you just said; end when the content ends, or with one specific next step when there is a natural one. Never mention being an AI or a language model.`;

const OPENERS = [
  /^(?:(?:great|good|excellent|wonderful|fantastic|awesome|interesting) (?:question|point|idea|choice)[!.,]?\s*)/i,
  /^(?:certainly|absolutely|of course|sure(?: thing)?|definitely|no problem)[!.,]\s*/i,
  /^(?:i(?:'|’)d be (?:happy|glad|delighted) to help(?: you)?(?: with (?:that|this))?[!.,]?\s*)/i,
  /^(?:i(?:'|’)m (?:happy|glad) (?:to|you asked)[^.!?\n]*[!.]\s*)/i,
  /^(?:what a (?:great|good|wonderful|fascinating) [a-z]+[!.]\s*)/i,
];

const CLOSERS = [
  /\n*(?:i hope (?:this|that) helps[^.!?\n]*[.!]?)\s*$/i,
  /\n*(?:(?:please )?(?:let me know|feel free to (?:ask|reach out))[^.!?\n]*(?:more|further|else|questions?|help|clarif\w*|explore|know)[^.!?\n]*[.!]?)\s*$/i,
  /\n*(?:happy (?:learning|studying|exploring)[!.]?)\s*$/i,
];

/** Strip stock framing from a finished reply. Content between opener and closer is untouched. */
export function humanizeReply(text: string): string {
  let out = text.trim();
  for (let pass = 0; pass < 2; pass += 1) {
    for (const pattern of OPENERS) out = out.replace(pattern, '');
    for (const pattern of CLOSERS) out = out.replace(pattern, '');
    out = out.trim();
  }
  // "As an AI…" sentences carry no information for the reader.
  out = out.replace(/(?:^|(?<=[.!?]\s))as an ai(?: language model)?[^.!?\n]*[.!?]\s*/gi, '');
  // Capitalise the new first letter if an opener was removed mid-sentence.
  out = out.replace(/^[a-z]/, (letter) => letter.toUpperCase());
  // A stripped reply must never become empty: fall back to the original.
  return out.length >= 2 ? out : text.trim();
}
