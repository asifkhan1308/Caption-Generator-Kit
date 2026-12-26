/**
 * Hinglish captions: Hindi written in English letters, the way people type it
 * ("aaj hum baat karenge", "video ko like karo"). Whisper writes Hindi in
 * Devanagari; this turns that into Roman letters with no internet and no AI:
 *   1. common words and English words spoken in Hindi come from a word list
 *      ("वीडियो" → "video", "नहीं" → "nahi");
 *   2. everything else goes letter by letter, dropping the silent "a" the way
 *      Hindi speakers do ("करना" → "karna", "समझ" → "samajh").
 * Text that isn't Devanagari (English words, numbers, punctuation) is kept.
 */

// Words people spell a fixed way in Hinglish, and English words that Whisper
// writes in Devanagari when they are spoken inside Hindi.
const WORD_LIST: Record<string, string> = {
  // everyday Hindi
  है: "hai", हैं: "hain", था: "tha", थी: "thi", थे: "the", हो: "ho", हूँ: "hoon", हूं: "hoon",
  नहीं: "nahi", नही: "nahi", ना: "na", न: "na", मत: "mat",
  में: "mein", मैं: "main", मे: "me", हम: "hum", तुम: "tum", आप: "aap", वो: "woh", वह: "woh", ये: "ye", यह: "yeh",
  क्या: "kya", कि: "ki", की: "ki", के: "ke", का: "ka", को: "ko", से: "se", पर: "par", पे: "pe", और: "aur", भी: "bhi",
  तो: "toh", ही: "hi", जो: "jo", अब: "ab", जब: "jab", तब: "tab", सब: "sab", कुछ: "kuch", बहुत: "bahut",
  अच्छा: "accha", अच्छी: "acchi", अच्छे: "acche", क्यों: "kyun", क्योंकि: "kyunki", कैसे: "kaise", कैसा: "kaisa",
  कहाँ: "kahan", कहां: "kahan", यहाँ: "yahan", यहां: "yahan", वहाँ: "wahan", वहां: "wahan", कब: "kab", कौन: "kaun",
  एक: "ek", दो: "do", तीन: "teen", चार: "char", पांच: "paanch", पाँच: "paanch", लिए: "liye", लिये: "liye", साथ: "saath",
  बात: "baat", लोग: "log", लोगों: "logon", हाँ: "haan", हां: "haan", जी: "ji", मुझे: "mujhe", मुझसे: "mujhse",
  मेरा: "mera", मेरी: "meri", मेरे: "mere", तेरा: "tera", तेरी: "teri", तेरे: "tere", हमारा: "hamara", हमारी: "hamari",
  हमारे: "hamare", आपका: "aapka", आपकी: "aapki", आपके: "aapke", उसका: "uska", उसकी: "uski", उसके: "uske",
  उन्होंने: "unhone", उनका: "unka", उनकी: "unki", उनके: "unke", इसका: "iska", इसकी: "iski", इसके: "iske",
  आज: "aaj", कल: "kal", फिर: "phir", अगर: "agar", लेकिन: "lekin", देखो: "dekho", चलो: "chalo",
  यार: "yaar", भाई: "bhai", दोस्तों: "doston", दोस्त: "dost", रहा: "raha", रही: "rahi", रहे: "rahe", गया: "gaya",
  गई: "gayi", गए: "gaye", कर: "kar", करो: "karo", करें: "karein", करना: "karna", करते: "karte", करता: "karta",
  करती: "karti", किया: "kiya", सकते: "sakte", सकता: "sakta", सकती: "sakti", चाहिए: "chahiye", होगा: "hoga",
  होगी: "hogi", होते: "hote", होता: "hota", होती: "hoti", वाला: "wala", वाली: "wali", वाले: "wale", ऐसे: "aise",
  ऐसा: "aisa", वैसे: "waise", सही: "sahi", ज़्यादा: "zyada", ज्यादा: "zyada", थोड़ा: "thoda", पहले: "pehle", बाद: "baad",
  अंदर: "andar", बाहर: "bahar", ऊपर: "upar", नीचे: "neeche", हमेशा: "hamesha", सिर्फ: "sirf", सिर्फ़: "sirf",
  बिल्कुल: "bilkul", शुरू: "shuru", ख़त्म: "khatam", खत्म: "khatam", पैसे: "paise", पैसा: "paisa", ज़िंदगी: "zindagi",
  ज़रूर: "zaroor", जरूर: "zaroor", धन्यवाद: "dhanyavaad", नमस्ते: "namaste", नमस्कार: "namaskar",
  // English spoken inside Hindi
  वीडियो: "video", वीडियोज़: "videos", चैनल: "channel", सब्सक्राइब: "subscribe", लाइक: "like", शेयर: "share",
  कमेंट: "comment", कमेंट्स: "comments", फोन: "phone", फ़ोन: "phone", मोबाइल: "mobile", इंटरनेट: "internet",
  ऐप: "app", वेबसाइट: "website", ऑनलाइन: "online", ऑफलाइन: "offline", प्रोडक्ट: "product", कंपनी: "company",
  बिज़नेस: "business", बिजनेस: "business", मार्केट: "market", टाइम: "time", प्रॉब्लम: "problem", प्रोब्लम: "problem",
  सॉल्यूशन: "solution", ओके: "ok", थैंक्यू: "thank you", थैंक: "thank", यू: "you", प्लीज़: "please", प्लीज: "please",
  सॉरी: "sorry", हेलो: "hello", हैलो: "hello", हाय: "hi", गाइज़: "guys", गाइज: "guys", बेस्ट: "best", न्यू: "new",
  लिंक: "link", डिस्क्रिप्शन: "description", कंटेंट: "content", एडिटिंग: "editing", एडिट: "edit", कैप्शन: "caption",
  कैप्शंस: "captions", कैप्शन्स: "captions", सोशल: "social", मीडिया: "media", इंस्टाग्राम: "instagram",
  यूट्यूब: "youtube", रील: "reel", रील्स: "reels", शॉर्ट्स: "shorts", फॉलो: "follow", फॉलोअर्स: "followers",
  पोस्ट: "post", स्टोरी: "story", अपडेट: "update", डाउनलोड: "download", अपलोड: "upload", फ्री: "free",
  प्लान: "plan", प्राइस: "price", ऑफर: "offer", डील: "deal", सेल: "sale", ऑर्डर: "order", डिलीवरी: "delivery",
  कस्टमर: "customer", सर्विस: "service", सपोर्ट: "support", टीम: "team", ऑफिस: "office", मीटिंग: "meeting",
  प्रोजेक्ट: "project", क्लाइंट: "client", मैनेजर: "manager", जॉब: "job", सैलरी: "salary", इंटरव्यू: "interview",
  स्कूल: "school", कॉलेज: "college", क्लास: "class", टीचर: "teacher", स्टूडेंट: "student", स्टूडेंट्स: "students",
  एग्जाम: "exam", टेस्ट: "test", रिजल्ट: "result", कंप्यूटर: "computer", लैपटॉप: "laptop", सॉफ्टवेयर: "software",
  डेटा: "data", डाटा: "data", सिस्टम: "system", सेटिंग्स: "settings", बटन: "button", स्क्रीन: "screen",
  कैमरा: "camera", फोटो: "photo", फ़ोटो: "photo", म्यूजिक: "music", म्यूज़िक: "music", गाना: "gaana", फिल्म: "film",
  मूवी: "movie", गेम: "game", मैच: "match", टिप्स: "tips", ट्रिक्स: "tricks", आइडिया: "idea", आइडियाज़: "ideas",
  स्टेप: "step", स्टेप्स: "steps", पार्ट: "part", एपिसोड: "episode", लाइव: "live", स्ट्रीम: "stream",
  सीरियसली: "seriously", एक्चुअली: "actually", बेसिकली: "basically", लिटरली: "literally", ओबवियसली: "obviously",
  डेफिनेटली: "definitely", सो: "so", बट: "but", एंड: "and", ओर: "or", इफ: "if", वेल: "well", राइट: "right",
  गुड: "good", बैड: "bad", नाइस: "nice", कूल: "cool", अमेजिंग: "amazing", ऑसम: "awesome",
  हैप्पी: "happy", सैड: "sad", लव: "love", फ्रेंड: "friend", फ्रेंड्स: "friends", फैमिली: "family", होम: "home",
  रूम: "room", कार: "car", बाइक: "bike", ट्रेन: "train", बस: "bus", फ्लाइट: "flight", होटल: "hotel",
  रेस्टोरेंट: "restaurant", फूड: "food", चिकन: "chicken", पिज़्ज़ा: "pizza", कॉफी: "coffee", टी: "tea",
  हेल्थ: "health", जिम: "gym", वर्कआउट: "workout", डॉक्टर: "doctor", हॉस्पिटल: "hospital", मनी: "money",
  बैंक: "bank", कार्ड: "card", पेमेंट: "payment", अकाउंट: "account", पासवर्ड: "password", ईमेल: "email",
  मैसेज: "message", कॉल: "call", नंबर: "number", सिटी: "city", इंडिया: "India", इंडियन: "Indian",
  दिल्ली: "Delhi", मुंबई: "Mumbai", गूगल: "Google", व्हाट्सएप: "WhatsApp", फेसबुक: "Facebook", एआई: "AI",
};

// Keys and input are both NFC, so a nukta letter matches however it was typed.
const WORDS: Record<string, string> = Object.fromEntries(
  Object.entries(WORD_LIST).map(([k, v]) => [k.normalize("NFC"), v])
);

const CONSONANTS: Record<string, string> = {
  क: "k", ख: "kh", ग: "g", घ: "gh", ङ: "n", च: "ch", छ: "chh", ज: "j", झ: "jh", ञ: "n",
  ट: "t", ठ: "th", ड: "d", ढ: "dh", ण: "n", त: "t", थ: "th", द: "d", ध: "dh", न: "n",
  प: "p", फ: "ph", ब: "b", भ: "bh", म: "m", य: "y", र: "r", ल: "l", व: "v", श: "sh",
  ष: "sh", स: "s", ह: "h", ळ: "l",
  // precomposed nukta letters
  क़: "q", ख़: "kh", ग़: "gh", ज़: "z", ड़: "d", ढ़: "dh", फ़: "f", य़: "y",
};
// consonant + nukta (written as two characters)
const NUKTA: Record<string, string> = { क: "q", ख: "kh", ग: "gh", ज: "z", ड: "d", ढ: "dh", फ: "f", य: "y" };

const VOWELS: Record<string, string> = {
  अ: "a", आ: "aa", इ: "i", ई: "ee", उ: "u", ऊ: "oo", ऋ: "ri", ए: "e", ऐ: "ai", ओ: "o", औ: "au", ऑ: "o", ऍ: "e",
};
const MATRAS: Record<string, string> = {
  "ा": "aa", "ि": "i", "ी": "ee", "ु": "u", "ू": "oo", "ृ": "ri", "े": "e", "ै": "ai", "ो": "o", "ौ": "au",
  "ॉ": "o", "ॅ": "e",
};
const VIRAMA = "्";
const NUKTA_SIGN = "़";
const ANUSVARA = "ं";
const CANDRABINDU = "ँ";
const VISARGA = "ः";
const DIGITS = "०१२३४५६७८९";

const DEVANAGARI = /[\u0900-\u097F]/;
// letters and signs; the danda (।) and digits are handled on their own
const DEVANAGARI_RUN = /[\u0900-\u0963\u0970-\u097F\u200c\u200d]+/g;

interface Syllable {
  cons: string; // Roman consonant, "" for a bare vowel
  vowel: string | null; // null = the inherent "a"; "" = no vowel (virama)
  nasal: string; // "n"/"m" after the vowel
}

/** One Devanagari word in Roman letters, Hinglish style. */
function transliterateWord(word: string): string {
  const known = WORDS[word];
  if (known) return known;

  const syl: Syllable[] = [];
  const chars = [...word];
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (CONSONANTS[ch] !== undefined) {
      let cons = CONSONANTS[ch];
      if (chars[i + 1] === NUKTA_SIGN && NUKTA[ch]) {
        cons = NUKTA[ch];
        i++;
      }
      syl.push({ cons, vowel: null, nasal: "" });
    } else if (VOWELS[ch] !== undefined) {
      syl.push({ cons: "", vowel: VOWELS[ch], nasal: "" });
    } else if (MATRAS[ch] !== undefined && syl.length) {
      syl[syl.length - 1].vowel = MATRAS[ch];
    } else if (ch === VIRAMA && syl.length) {
      syl[syl.length - 1].vowel = "";
    } else if ((ch === ANUSVARA || ch === CANDRABINDU) && syl.length) {
      syl[syl.length - 1].nasal = "n";
    } else if (ch === VISARGA) {
      if (syl.length) syl[syl.length - 1].nasal += "h";
    }
    // other marks (nukta on its own, zero-width joiners) are dropped
  }

  // Silent "a": Hindi drops the inherent vowel at the end of a word, and in
  // the middle when a vowel comes before it and a consonant with a vowel
  // after it ("कर-ना" → "karna", "सम-झ-ना" → "samajhna").
  const hasVowel = (s: Syllable) => s.vowel !== "";
  const last = syl.length - 1;
  if (syl.length > 1 && syl[last].cons && syl[last].vowel === null && !syl[last].nasal) syl[last].vowel = "";
  for (let i = last - 1; i >= 1; i--) {
    const s = syl[i];
    if (!s.cons || s.vowel !== null || s.nasal) continue;
    const next = syl[i + 1];
    const prev = syl[i - 1];
    if (next.cons && hasVowel(next) && hasVowel(prev)) s.vowel = "";
  }

  // Hinglish spelling writes a long "aa" as "a" in longer words ("khana",
  // "bharat", "batao") but keeps it in one-vowel words ("baat", "pyaar") and
  // as a word's first letter ("aaya", "aap").
  const vowelCount = syl.filter(hasVowel).length;
  let out = "";
  syl.forEach((s, i) => {
    let v = s.vowel === null ? "a" : s.vowel;
    const isLast = i === last;
    if (v === "aa" && vowelCount > 1 && !(i === 0 && !s.cons)) v = "a";
    // Hinglish spelling: final "aa"/"ee" are written "a"/"i" (karna, nahi)
    if (isLast && !s.nasal) {
      if (v === "aa" && syl.length > 1) v = "a";
      else if (v === "ee" && syl.length > 1) v = "i";
    }
    out += s.cons + v;
    if (s.nasal) {
      const nextCons = syl[i + 1]?.cons ?? "";
      out += s.nasal.startsWith("n") && /^(p|ph|b|bh|m)/.test(nextCons) ? "m" + s.nasal.slice(1) : s.nasal;
    }
  });
  // a doubled letter cluster like "kk"/"cch" is fine; "aaa" from vowel joins is not
  return out.replace(/a{3,}/g, "aa") || word;
}

/** Turns any Devanagari in the text into Hinglish; other text is kept as is. */
export function toHinglish(text: string): string {
  if (!DEVANAGARI.test(text)) return text;
  return text
    .normalize("NFC")
    .replace(DEVANAGARI_RUN, (run) => transliterateWord(run.replace(/[\u200c\u200d]/g, "")))
    .replace(/[०-९]/g, (d) => String(DIGITS.indexOf(d)))
    .replace(/\s*[।॥]/g, ".");
}
