/** What the site's voice needs on both sides: who speaks each language, how text is cut up, and the price. */

/**
 * The AI service's voices for each language (API.md); the first is the default. A language that
 * isn't here (Malay and Indonesian among the lesson languages) is read by the device's own voice.
 */
export const VOICES: Record<string, readonly [string, ...string[]]> = {
  en: ['Mary', 'Thoma', 'Swapna', 'Dinesh', 'Meera', 'Jatin', 'Aakash', 'Sneha', 'Kabir', 'Tisha', 'Chingkhei',
    'Thoiba', 'Priya', 'Tarun', 'Gauri', 'Nisha', 'Raghav', 'Kavya', 'Ravi', 'Vikas', 'Riya'],
  hi: ['Divya', 'Rohit', 'Aman', 'Rani'],
  mr: ['Sunita', 'Sanjay', 'Nikhil', 'Radha', 'Varun', 'Isha'],
  te: ['Lalitha', 'Prakash', 'Kiran'],
  ta: ['Jaya', 'Kavitha'],
  kn: ['Anu', 'Suresh', 'Chetan', 'Vidya'],
  gu: ['Neha', 'Yash'],
  bn: ['Aditi', 'Arjun', 'Tapan', 'Rashmi', 'Arnav', 'Riya'],
  ml: ['Anjali', 'Harish', 'Anju'],
  pa: ['Gurpreet', 'Divjot'],
  or: ['Debjani', 'Manas'],
  as: ['Sita', 'Amit', 'Poonam', 'Rakesh'],
  ne: ['Amrita'],
  sa: ['Aryan'],
};
/** A person's chosen voice for each language; a language left out uses the lesson's voice, or the default. */
export type VoiceChoice = Record<string, string>;
/** The voice that reads a language: the wanted one when it speaks it, else the default. */
export const voiceFor = (language: string, wanted?: string | null) => {
  const voices = VOICES[baseLanguage(language)];
  return voices && (voices.find((name) => name === wanted) ?? voices[0]);
};
/** Read when someone tries a voice in Settings. These recordings are free. */
export const VOICE_SAMPLES: Record<string, string> = {
  en: 'Hello! Let’s learn something new today.',
  hi: 'नमस्ते! आइए आज कुछ नया सीखते हैं।',
  mr: 'नमस्कार! चला, आज काहीतरी नवीन शिकूया.',
  te: 'నమస్కారం! ఈ రోజు కొత్త విషయం నేర్చుకుందాం.',
  ta: 'வணக்கம்! இன்று புதிதாக ஒன்றைக் கற்றுக்கொள்வோம்.',
  kn: 'ನಮಸ್ಕಾರ! ಇಂದು ಹೊಸದನ್ನು ಕಲಿಯೋಣ.',
  gu: 'નમસ્તે! ચાલો, આજે કંઈક નવું શીખીએ.',
  bn: 'নমস্কার! চলো, আজ নতুন কিছু শিখি।',
  ml: 'നമസ്കാരം! ഇന്ന് നമുക്ക് പുതിയതൊന്ന് പഠിക്കാം.',
  pa: 'ਸਤ ਸ੍ਰੀ ਅਕਾਲ! ਆਓ, ਅੱਜ ਕੁਝ ਨਵਾਂ ਸਿੱਖੀਏ।',
  or: 'ନମସ୍କାର! ଆସନ୍ତୁ, ଆଜି କିଛି ନୂଆ ଶିଖିବା।',
  as: 'নমস্কাৰ! আহক, আজি কিবা নতুন শিকোঁ।',
  ne: 'नमस्ते! आउनुहोस्, आज केही नयाँ सिकौं।',
  sa: 'नमस्ते! अद्य नूतनं किञ्चित् पठामः।',
};
export const baseLanguage = (code: string | null | undefined) => (code || 'en').toLowerCase().split(/[-_]/)[0]!;

/** The language of text nobody has marked, from its script. Latin letters count as English. */
export function guessLanguage(text: string) {
  const scripts: [RegExp, string][] = [
    [/\p{Script=Devanagari}/gu, 'hi'], [/\p{Script=Telugu}/gu, 'te'], [/\p{Script=Tamil}/gu, 'ta'],
    [/\p{Script=Kannada}/gu, 'kn'], [/\p{Script=Gujarati}/gu, 'gu'], [/\p{Script=Bengali}/gu, 'bn'],
    [/\p{Script=Malayalam}/gu, 'ml'], [/\p{Script=Gurmukhi}/gu, 'pa'], [/\p{Script=Oriya}/gu, 'or'],
  ];
  const letters = text.match(/\p{L}/gu)?.length ?? 0;
  return scripts.find(([script]) => (text.match(script)?.length ?? 0) > letters * 0.3)?.[1] ?? 'en';
}

/** The longest piece asked for at once: about ten seconds of speech. */
export const VOICE_PIECE = 220;
/** The first piece is shorter, so the voice starts sooner. */
const FIRST_PIECE = 110;

/** Credits for a new recording. Hearing one again, by anyone, is free. */
export const VOICE_CREDITS_PER_1K = 20;
export const voiceCredits = (text: string) => Math.max(1, Math.ceil((text.length * VOICE_CREDITS_PER_1K) / 1000));

/** Text as it should be heard: no Markdown marks, web addresses or emoji. */
export function speakable(text: string) {
  return text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/^[ \t]*(?:#{1,6}|[-*+>]|\d+[.)])[ \t]+/gm, '')
    .replace(/[*_`~|]+/g, ' ')
    .replace(/\p{Extended_Pictographic}|\u200d|\ufe0f/gu, (mark) => (mark === '\u200d' ? mark : ''))
    // A line without closing punctuation still ends there.
    .replace(/([^\s.!?।॥:;,])[ \t]*\n+/g, '$1. ')
    .replace(/\s+/g, ' ')
    .replace(/\s+([.,!?;:।])/g, '$1')
    .trim();
}

/** Cuts text into pieces at sentence ends, then at commas, then at spaces. */
export function voicePieces(text: string): string[] {
  const pieces: string[] = [];
  let rest = speakable(text);
  while (rest) {
    const most = pieces.length ? VOICE_PIECE : FIRST_PIECE;
    if (rest.length <= most) {
      pieces.push(rest);
      break;
    }
    const part = rest.slice(0, most + 1);
    const last = (mark: RegExp) => [...part.matchAll(mark)].at(-1);
    // A sentence end counts even when it comes early; a comma only past the first third.
    const sentence = last(/[.!?।॥](?=\s)/g);
    const comma = last(/[,;:](?=\s)/g);
    const at =
      sentence && sentence.index > 15
        ? sentence.index + 1
        : comma && comma.index > most / 3
          ? comma.index + 1
          : part.lastIndexOf(' ') > 0
            ? part.lastIndexOf(' ')
            : most;
    pieces.push(rest.slice(0, at).trim());
    rest = rest.slice(at).trim();
  }
  return pieces;
}
