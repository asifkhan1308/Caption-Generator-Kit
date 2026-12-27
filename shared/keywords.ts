/**
 * Keyword highlight and auto emoji, worked out offline from the caption text.
 *
 * - Keywords: words from the style's trigger list, plus (with autoKeywords)
 *   the punchiest word of each caption: numbers and money first, then strong
 *   words ("never", "secret", "sabse"), then the longest word that isn't
 *   filler. Returned as word positions so only those words change colour.
 * - Emoji: one emoji for a caption whose words match the emoji list
 *   (English and Hinglish), drawn above the caption.
 */
import { captionTokens } from "./karaoke";

const bare = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

// Filler and grammar words that are never the keyword (English + Hinglish).
const STOP = new Set(
  (
    "a an the and or but if so to of in on at by for with from up down out over under into onto about as is am are was were be been being " +
    "it its it's this that these those there here then than i me my mine we us our you your yours he him his she her they them their " +
    "do does did done doing have has had having will would can could should shall may might must just also very really too not no yes " +
    "what which who whom whose when where why how all any some each every both more most other such own same only again ever even " +
    "get got gets go goes going gone come came make made let lets say said like well okay ok oh uh um yeah hey " +
    "hai hain tha thi the ho hoga hogi hum ham main mein mai tum aap ye yeh wo woh vo is us iss uss ka ki ke ko se par pe aur ya bhi to toh " +
    "na nahi nahin kya kyu kyun kaise kab kahan jo jab tab ab hi ek do raha rahi rahe kar karo karna karte kiya kiye diya liya gaya gayi " +
    "apna apni apne mera meri mere tera teri tere uska uski uske unka unki unke hua hui hue wala wali wale baat"
  ).split(" ")
);

// Words people lean on: these win over a merely long word.
const STRONG = new Set(
  (
    "never always best worst secret secrets free money cash rich broke crazy insane huge massive viral now stop wow amazing incredible " +
    "million millions billion billions thousand first last only big biggest love hate truth lie lies mistake mistakes fail failed failure " +
    "success win won winning lose lost danger dangerous warning hack hacks trick tricks easy hard fast faster fastest slow new must " +
    "important problem problems solution results result proof guaranteed boom finally simple powerful perfect wrong right shocking " +
    "sabse kabhi kabhinahi paisa paise zabardast bilkul pakka ekdum bahut boht mast jaldi galti sach jhooth khatarnak dhamaka kamaal " +
    "dhyan zaroor zaruri asaan mushkil naya pehla aakhri sirf bada badi bade"
  ).split(" ")
);

/** Word list → emoji. Keys are bare lowercase words (English and Hinglish). */
const EMOJI: Record<string, string> = {};
const addEmoji = (emoji: string, words: string) => {
  for (const w of words.split(" ")) if (w) EMOJI[w] = emoji;
};
addEmoji("💰", "money cash dollar dollars rupee rupees rs paisa paise rich salary profit profits income earn earning earnings price");
addEmoji("🔥", "fire hot lit viral trending insane crazy banger aag");
addEmoji("❤️", "love loved lovely heart pyaar pyar ishq dil mohabbat");
addEmoji("😂", "funny laugh laughing lol haha hahaha joke jokes comedy hasi hasna mazak");
addEmoji("💡", "idea ideas tip tips trick tricks hack hacks secret secrets lesson learn learned smart");
addEmoji("⏰", "time minute minutes hour hours seconds deadline late early waqt samay jaldi");
addEmoji("📱", "phone phones mobile iphone android app apps instagram whatsapp");
addEmoji("🎬", "video videos film movie movies edit editing editor reel reels shorts youtube camera");
addEmoji("🎵", "music song songs sing singing beat beats gaana gana");
addEmoji("🍕", "food eat eating pizza burger hungry khana bhookh");
addEmoji("☕", "coffee tea chai");
addEmoji("🚀", "growth grow launch launched rocket boost scale skyrocket");
addEmoji("📈", "increase increased rise growth sales stocks stock market");
addEmoji("📉", "decrease decreased drop crash loss losses");
addEmoji("✅", "correct success successful perfect sahi");
addEmoji("❌", "wrong mistake mistakes fail failed failure never galat galti");
addEmoji("⚠️", "warning danger dangerous careful alert risk risky khatarnak savdhaan");
addEmoji("🤯", "mindblowing shocking shocked unbelievable wow omg");
addEmoji("😱", "scary scared fear afraid horror dar darr");
addEmoji("😢", "sad cry crying tears dukh rona");
addEmoji("😡", "angry mad hate gussa");
addEmoji("💪", "strong strength gym workout fitness power powerful muscle");
addEmoji("🏆", "win winner won champion trophy jeet");
addEmoji("🎯", "goal goals target focus aim");
addEmoji("🧠", "brain mind think thinking psychology dimaag");
addEmoji("📚", "book books study studying read reading exam exams padhai");
addEmoji("💼", "business job jobs office career company startup");
addEmoji("🏠", "home house ghar");
addEmoji("✈️", "travel trip flight flights plane vacation safar");
addEmoji("🌍", "world global earth duniya");
addEmoji("🎉", "party celebrate congratulations birthday finally");
addEmoji("🎁", "free gift giveaway bonus");
addEmoji("👀", "watch dekho dekhna");
addEmoji("🤔", "question confused soch sochna");
addEmoji("💯", "hundred percent guaranteed pakka bilkul ekdum");
addEmoji("⚡", "fast faster fastest quick quickly speed instant");
addEmoji("😴", "sleep sleeping tired neend");
addEmoji("💻", "computer laptop code coding software ai website");
addEmoji("🚗", "car cars drive driving gaadi");
addEmoji("🙏", "thanks thank shukriya dhanyavaad");
addEmoji("👋", "hello bye namaste");

export interface KeywordStyle {
  highlightTriggerWords?: string;
  autoKeywords?: boolean;
}

/** The user's trigger list as word sequences ("zero cost" → ["zero", "cost"]). */
function triggerSequences(list: string | undefined): string[][] {
  if (!list) return [];
  return list
    .split(",")
    .map((t) => t.trim().split(/\s+/).map(bare).filter(Boolean))
    .filter((t) => t.length > 0);
}

function wordScore(word: string, index: number): number {
  const b = bare(word);
  if (!b) return 0;
  if (/[\d]/.test(b) || /[$€£₹%]/.test(word)) return 5;
  if (STRONG.has(b)) return 4;
  if (STOP.has(b)) return 0;
  let s = 1 + Math.min(2, Math.max(0, [...b].length - 4) / 3);
  if (/!$/.test(word)) s += 1;
  // a capitalised word mid-sentence is often a name or brand
  if (index > 0 && /^\p{Lu}\p{Ll}/u.test(word)) s += 0.5;
  return s;
}

/** Positions (in space-separated words) of the words to highlight. */
export function keywordIndexes(text: string, style: KeywordStyle): Set<number> {
  const tokens = captionTokens(text).map((t) => t.word);
  const words = tokens.map(bare);
  const out = new Set<number>();
  for (const seq of triggerSequences(style.highlightTriggerWords)) {
    for (let i = 0; i + seq.length <= words.length; i++) {
      if (seq.every((s, k) => words[i + k] === s)) for (let k = 0; k < seq.length; k++) out.add(i + k);
    }
  }
  if (style.autoKeywords && out.size === 0 && tokens.length > 0) {
    let best = -1;
    let bestScore = 0;
    tokens.forEach((t, i) => {
      const s = wordScore(t, i);
      if (s > bestScore) {
        best = i;
        bestScore = s;
      }
    });
    // a one-word caption is already alone on screen: only mark it if it's strong
    if (best >= 0 && (tokens.length > 1 ? bestScore >= 1.5 : bestScore >= 4)) out.add(best);
  }
  return out;
}

/** True when the caption has a word from the user's trigger list. */
export function hasTriggerWord(text: string, triggerWords: string | undefined): boolean {
  return keywordIndexes(text, { highlightTriggerWords: triggerWords }).size > 0;
}

/** The emoji for a caption, or "" when none fits. */
export function captionEmoji(text: string): string {
  const tokens = captionTokens(text).map((t) => bare(t.word));
  // prefer the keyword-like word: score each match by how strong the word is
  let best = "";
  let bestScore = -1;
  tokens.forEach((w, i) => {
    const e = EMOJI[w];
    if (!e) return;
    const s = (STRONG.has(w) ? 2 : 0) + i * 0.01;
    if (s > bestScore) {
      best = e;
      bestScore = s;
    }
  });
  return best;
}
