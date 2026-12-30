/** What to search for, and when a message needs the internet. Pure. */

/** Words about the class, not the subject. */
export const SCHOOL_WORDS = new Set(
  'lesson lessons class classes grade standard student students teacher teaching teach explain create make about minutes minute hour slides presentation document worksheet quiz cbse icse ncert igcse chapter school college university semester search internet online google please latest current recent recently today news'.split(' '),
);

/**
 * The search words: without addresses, phone numbers and similar, which must never go to a search
 * engine, and without the instructions around the topic.
 */
export function webQuery(text: string): string {
  return text
    .replace(/\S+@\S+|https?:\/\/\S+|\+?\d[\d\s-]{7,}\d/g, ' ')
    .replace(/["“”<>{}[\]\\|`]/g, ' ')
    .replace(/\b(?:please\s+)?(?:search|look(?:\s+it)?\s+up|find|check)\s+(?:on\s+|in\s+)?(?:the\s+)?(?:web|internet|online|google)\s*(?:for|about|on)?\b/gi, ' ')
    .replace(/\b(?:for\s+)?(?:class|grade|std\.?|standard)\s*\d{1,2}(?:st|nd|rd|th)?\b|\b\d{1,3}\s*[- ]?min(?:ute)?s?\b/gi, ' ')
    // A question's frame finds pages about questions: "What are the latest findings about X?" is about X.
    .replace(/^\s*(?:(?:can|could)\s+you\s+)?(?:please\s+)?(?:tell\s+me|give\s+me|explain|show\s+me)\s+(?:about\s+)?/i, '')
    .replace(/^\s*(?:what|who|which|where|when|how|why)(?:[’']s|\s+(?:is|are|was|were|has|have|did|does|do))?\s+(?:the\s+)?/i, '')
    .replace(/^\s*(?:the\s+)?(?:(?:latest|newest|most\s+recent|recent|current|new)\s+)+(?:(?:findings?|facts?|news|discover(?:y|ies)|developments?|research|updates?|information|figures|data)\s+)?(?:(?:about|on|in|of|for)\s+)?/i, '')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,.:;-]+|[\s,.:;?!-]+$/g, '')
    .slice(0, 200);
}

const ASKED = /\b(?:search|look\s+up|look\s+it\s+up|browse|google)\b.*\b(?:web|internet|online|google)\b|\b(?:on|from|using|use)\s+the\s+(?:web|internet)\b|\bgoogle\s+(?:it|this|that)\b/i;
const CHANGING = /\b(?:latest|newest|up[- ]to[- ]date|breaking|today'?s?|this\s+(?:week|month|year)|right\s+now|nowadays|recent(?:ly)?|current(?:ly)?\s+(?:president|prime|minister|price|population|rate|events?|affairs|record|status|syllabus|policy|news)|news|202[5-9]|203\d)\b/i;
const QUESTION = /\?\s*$|^\s*(?:who|what|when|where|which|how|is|are|was|were|did|does|do|has|have|can|tell\s+me|give\s+me)\b/i;

/** They said to use the internet. */
export const asksForWeb = (message: string) => ASKED.test(message);
/** A change to a lesson that needs new facts: "update it with the latest figures". */
export const wantsWeb = (change: string) => ASKED.test(change) || CHANGING.test(change);
/** A question whose answer changes over time, or one they asked to look up. */
export const needsWeb = (message: string) => asksForWeb(message) || (QUESTION.test(message) && CHANGING.test(message));
