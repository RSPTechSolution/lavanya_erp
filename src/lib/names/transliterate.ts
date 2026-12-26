/**
 * English spelling of an Indian name → Hindi (Devanagari) or Punjabi (Gurmukhi), offline.
 * Frequent name words come from a word list; any other word is spelled by rule, then Hindi is turned
 * into Gurmukhi letter by letter. The result is a first guess that people can correct.
 */
type Lang2 = "hi" | "pa";

/** Frequent name words, written as people write them. Keys are upper case. */
const WORDS: Record<string, { hi: string; pa: string }> = {
  KUMAR: { hi: "कुमार", pa: "ਕੁਮਾਰ" }, SINGH: { hi: "सिंह", pa: "ਸਿੰਘ" }, PRASAD: { hi: "प्रसाद", pa: "ਪ੍ਰਸਾਦ" },
  PARSAD: { hi: "प्रसाद", pa: "ਪ੍ਰਸਾਦ" }, RAM: { hi: "राम", pa: "ਰਾਮ" }, LAL: { hi: "लाल", pa: "ਲਾਲ" },
  DEV: { hi: "देव", pa: "ਦੇਵ" }, CHAND: { hi: "चंद", pa: "ਚੰਦ" }, SHARMA: { hi: "शर्मा", pa: "ਸ਼ਰਮਾ" },
  GUPTA: { hi: "गुप्ता", pa: "ਗੁਪਤਾ" }, YADAV: { hi: "यादव", pa: "ਯਾਦਵ" }, RAJ: { hi: "राज", pa: "ਰਾਜ" },
  RAJESH: { hi: "राजेश", pa: "ਰਾਜੇਸ਼" }, SURESH: { hi: "सुरेश", pa: "ਸੁਰੇਸ਼" }, MAHESH: { hi: "महेश", pa: "ਮਹੇਸ਼" },
  RAMESH: { hi: "रमेश", pa: "ਰਮੇਸ਼" }, DINESH: { hi: "दिनेश", pa: "ਦਿਨੇਸ਼" }, MUKESH: { hi: "मुकेश", pa: "ਮੁਕੇਸ਼" },
  RAKESH: { hi: "राकेश", pa: "ਰਾਕੇਸ਼" }, KHAN: { hi: "खान", pa: "ਖਾਨ" }, SAH: { hi: "साह", pa: "ਸਾਹ" },
  SAHU: { hi: "साहू", pa: "ਸਾਹੂ" }, PAL: { hi: "पाल", pa: "ਪਾਲ" }, DAS: { hi: "दास", pa: "ਦਾਸ" },
  NATH: { hi: "नाथ", pa: "ਨਾਥ" }, DEVI: { hi: "देवी", pa: "ਦੇਵੀ" }, KAUR: { hi: "कौर", pa: "ਕੌਰ" },
  SHUKLA: { hi: "शुक्ला", pa: "ਸ਼ੁਕਲਾ" }, MISHRA: { hi: "मिश्रा", pa: "ਮਿਸ਼ਰਾ" }, PANDEY: { hi: "पांडे", pa: "ਪਾਂਡੇ" },
  VERMA: { hi: "वर्मा", pa: "ਵਰਮਾ" }, SAHNI: { hi: "साहनी", pa: "ਸਾਹਨੀ" }, PRAKASH: { hi: "प्रकाश", pa: "ਪ੍ਰਕਾਸ਼" },
  KRISHNA: { hi: "कृष्णा", pa: "ਕ੍ਰਿਸ਼ਨਾ" }, VIJAY: { hi: "विजय", pa: "ਵਿਜੇ" }, AJAY: { hi: "अजय", pa: "ਅਜੇ" },
  SANJAY: { hi: "संजय", pa: "ਸੰਜੇ" }, ANIL: { hi: "अनिल", pa: "ਅਨਿਲ" }, SUNIL: { hi: "सुनील", pa: "ਸੁਨੀਲ" },
  AMIT: { hi: "अमित", pa: "ਅਮਿਤ" }, ASHOK: { hi: "अशोक", pa: "ਅਸ਼ੋਕ" }, VINOD: { hi: "विनोद", pa: "ਵਿਨੋਦ" },
  BINOD: { hi: "बिनोद", pa: "ਬਿਨੋਦ" }, MANOJ: { hi: "मनोज", pa: "ਮਨੋਜ" }, ARUN: { hi: "अरुण", pa: "ਅਰੁਣ" },
  RAVI: { hi: "रवि", pa: "ਰਵੀ" }, RANI: { hi: "रानी", pa: "ਰਾਨੀ" }, KAVITA: { hi: "कविता", pa: "ਕਵਿਤਾ" },
  SUNITA: { hi: "सुनीता", pa: "ਸੁਨੀਤਾ" }, ANITA: { hi: "अनीता", pa: "ਅਨੀਤਾ" }, POOJA: { hi: "पूजा", pa: "ਪੂਜਾ" },
  VIKAS: { hi: "विकास", pa: "ਵਿਕਾਸ" }, VIKASH: { hi: "विकास", pa: "ਵਿਕਾਸ" }, AKASH: { hi: "आकाश", pa: "ਆਕਾਸ਼" },
  RAHUL: { hi: "राहुल", pa: "ਰਾਹੁਲ" }, ROHIT: { hi: "रोहित", pa: "ਰੋਹਿਤ" }, SURAJ: { hi: "सूरज", pa: "ਸੂਰਜ" },
  SANDEEP: { hi: "संदीप", pa: "ਸੰਦੀਪ" }, SANDIP: { hi: "संदीप", pa: "ਸੰਦੀਪ" }, MANDEEP: { hi: "मनदीप", pa: "ਮਨਦੀਪ" },
  KULDEEP: { hi: "कुलदीप", pa: "ਕੁਲਦੀਪ" }, GURPREET: { hi: "गुरप्रीत", pa: "ਗੁਰਪ੍ਰੀਤ" }, HARPREET: { hi: "हरप्रीत", pa: "ਹਰਪ੍ਰੀਤ" },
  JEET: { hi: "जीत", pa: "ਜੀਤ" }, PREET: { hi: "प्रीत", pa: "ਪ੍ਰੀਤ" }, LAXMAN: { hi: "लक्ष्मण", pa: "ਲਕਸ਼ਮਣ" },
  SHIV: { hi: "शिव", pa: "ਸ਼ਿਵ" }, SHANKAR: { hi: "शंकर", pa: "ਸ਼ੰਕਰ" }, OM: { hi: "ओम", pa: "ਓਮ" },
  SOHAN: { hi: "सोहन", pa: "ਸੋਹਨ" }, SHYAM: { hi: "श्याम", pa: "ਸ਼ਿਆਮ" }, KISHAN: { hi: "किशन", pa: "ਕਿਸ਼ਨ" }, GOPAL: { hi: "गोपाल", pa: "ਗੋਪਾਲ" },
  CHAUHAN: { hi: "चौहान", pa: "ਚੌਹਾਨ" }, THAKUR: { hi: "ठाकुर", pa: "ਠਾਕੁਰ" }, TIWARI: { hi: "तिवारी", pa: "ਤਿਵਾਰੀ" },
  PATEL: { hi: "पटेल", pa: "ਪਟੇਲ" }, MAHTO: { hi: "महतो", pa: "ਮਹਤੋ" }, PASWAN: { hi: "पासवान", pa: "ਪਾਸਵਾਨ" },
  RAVIDAS: { hi: "रविदास", pa: "ਰਵਿਦਾਸ" }, KUNWAR: { hi: "कुंवर", pa: "ਕੁੰਵਰ" }, MOHAMMAD: { hi: "मोहम्मद", pa: "ਮੁਹੰਮਦ" },
};

/** Letters read out, for initials such as "A.K." */
const LETTERS: Record<string, string> = {
  A: "ए", B: "बी", C: "सी", D: "डी", E: "ई", F: "एफ़", G: "जी", H: "एच", I: "आई", J: "जे", K: "के", L: "एल", M: "एम",
  N: "एन", O: "ओ", P: "पी", Q: "क्यू", R: "आर", S: "एस", T: "टी", U: "यू", V: "वी", W: "डब्ल्यू", X: "एक्स", Y: "वाई", Z: "ज़ेड",
};

const CONSONANTS: [string, string][] = [
  ["chh", "छ"], ["kh", "ख"], ["gh", "घ"], ["ch", "च"], ["jh", "झ"], ["th", "थ"], ["dh", "ध"], ["ph", "फ"], ["bh", "भ"], ["sh", "श"],
  ["k", "क"], ["g", "ग"], ["c", "क"], ["j", "ज"], ["t", "त"], ["d", "द"], ["n", "न"], ["p", "प"], ["f", "फ़"], ["b", "ब"], ["m", "म"],
  ["y", "य"], ["r", "र"], ["l", "ल"], ["v", "व"], ["w", "व"], ["s", "स"], ["h", "ह"], ["x", "क्ष"], ["z", "ज़"], ["q", "क"],
];
/** [spelling, letter on its own, sign after a consonant] */
const VOWELS: [string, string, string][] = [
  ["aa", "आ", "ा"], ["ee", "ई", "ी"], ["ii", "ई", "ी"], ["oo", "ऊ", "ू"], ["uu", "ऊ", "ू"], ["ai", "ऐ", "ै"], ["au", "औ", "ौ"], ["ou", "औ", "ौ"],
  ["a", "अ", ""], ["i", "इ", "ि"], ["u", "उ", "ु"], ["e", "ए", "े"], ["o", "ओ", "ो"],
];
const HALANT = "्";

type Unit = { kind: "c" | "v"; key: string; deva: string; sign?: string };

function units(word: string): Unit[] {
  const out: Unit[] = [];
  for (let i = 0; i < word.length; ) {
    const v = VOWELS.find(([k]) => word.startsWith(k, i));
    if (v) { out.push({ kind: "v", key: v[0], deva: v[1], sign: v[2] }); i += v[0].length; continue; }
    const c = CONSONANTS.find(([k]) => word.startsWith(k, i));
    if (c) { out.push({ kind: "c", key: c[0], deva: c[1] }); i += c[0].length; continue; }
    i++; // a letter outside a–z (apostrophe and the like) is dropped
  }
  return out;
}

/**
 * Joins two consonants without a vowel between them (प्र, र्म, प्प, स्त, a word-initial स्व);
 * otherwise the first keeps its "a" (BALWINDER → बलविंदर, SUKHDEV → सुखदेव).
 */
function joins(c: Unit, next: Unit, atStart: boolean): boolean {
  return (
    c.key === next.key || next.key === "r" || next.key === "y" || c.key === "r" ||
    (atStart && (next.key === "v" || next.key === "w" || c.key === "s" || c.key === "sh")) ||
    (c.key === "s" && ["t", "th", "k", "p"].includes(next.key))
  );
}

function spellWord(word: string): string {
  // "-ER" at the end of a name is said "-ar": BALWINDER, KULVINDER
  const w = word.toLowerCase().replace(/(.{2,})er$/, "$1ar");
  const u = units(w);
  let s = "";
  for (let i = 0; i < u.length; i++) {
    const cur = u[i], next = u[i + 1];
    if (cur.kind === "v") {
      // A vowel after a consonant was already written as its sign.
      s += cur.deva;
      continue;
    }
    if ((cur.key === "n" || cur.key === "m") && i > 0 && next?.kind === "c") { s += "ं"; continue; }
    s += cur.deva;
    if (next?.kind === "v") {
      const last = i + 2 === u.length;
      // a final "a" is long (NEHA → नेहा), except after joined letters (SURENDRA → सुरेंद्र)
      const joined = s.length > cur.deva.length && s.slice(0, -cur.deva.length).endsWith(HALANT);
      s += last && next.key === "a" ? (joined ? "" : "ा") : last && next.key === "i" ? "ी" : last && next.key === "u" ? "ू" : next.sign;
      i++;
    } else if (next?.kind === "c" && joins(cur, next, i === 0)) s += HALANT;
  }
  return s;
}

/**
 * One space-separated word, part by part ("S.SINGH" is "S", ".", "SINGH"): each part from the list, as an
 * initial, or spelled; dots, hyphens and digits stay.
 */
function wordIn(word: string, lang: Lang2): string {
  return word.split(/([^A-Za-z]+)/).map((part) => {
    if (!/^[A-Za-z]+$/.test(part)) return lang === "pa" ? devaToGuru(part) : part;
    const up = part.toUpperCase();
    if (WORDS[up]) return WORDS[up][lang];
    const deva = up.length === 1 ? LETTERS[up] : spellWord(part);
    return lang === "hi" ? deva : devaToGuru(deva);
  }).join("");
}

const GURMUKHI: Record<string, string> = {
  अ: "ਅ", आ: "ਆ", इ: "ਇ", ई: "ਈ", उ: "ਉ", ऊ: "ਊ", ए: "ਏ", ऐ: "ਐ", ओ: "ਓ", औ: "ਔ",
  "ा": "ਾ", "ि": "ਿ", "ी": "ੀ", "ु": "ੁ", "ू": "ੂ", "े": "ੇ", "ै": "ੈ", "ो": "ੋ", "ौ": "ੌ", "ृ": "੍ਰਿ",
  क: "ਕ", ख: "ਖ", ग: "ਗ", घ: "ਘ", ङ: "ਙ", च: "ਚ", छ: "ਛ", ज: "ਜ", झ: "ਝ", ञ: "ਞ", ट: "ਟ", ठ: "ਠ", ड: "ਡ", ढ: "ਢ", ण: "ਣ",
  त: "ਤ", थ: "ਥ", द: "ਦ", ध: "ਧ", न: "ਨ", प: "ਪ", फ: "ਫ", ब: "ਬ", भ: "ਭ", म: "ਮ", य: "ਯ", र: "ਰ", ल: "ਲ", व: "ਵ",
  श: "ਸ਼", ष: "ਸ਼", स: "ਸ", ह: "ਹ",
};
const NUKTA: Record<string, string> = { ਫ: "ਫ਼", ਜ: "ਜ਼", ਖ: "ਖ਼", ਗ: "ਗ਼", ਸ: "ਸ਼", ਲ: "ਲ਼" };
const SHORT_OR_NONE = /[\u0A05\u0A07\u0A09\u0A15-\u0A39\u0A59-\u0A5E\u0A3F\u0A41\u0A42]$/; // ਅ ਇ ਉ, a consonant, ਿ, ੁ or ੂ

/** Hindi spelling → Gurmukhi: letter by letter, with Punjabi's own way of writing joined letters. */
function devaToGuru(deva: string): string {
  let out = "";
  const chars = [...deva];
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i], next = chars[i + 1];
    if (ch === HALANT) {
      if (next === "र" || next === "व" || next === "ह") out += "੍";
      else if (next && next === chars[i - 1]) out = out.slice(0, -1) + "ੱ"; // ਪ + ੱ, then the repeated ਪ
      // other joins are written as two plain letters in Punjabi
      continue;
    }
    if (ch === "ं") { out += SHORT_OR_NONE.test(out) ? "ੰ" : "ਂ"; continue; }
    if (ch === "़") { const last = out.slice(-1); out = out.slice(0, -1) + (NUKTA[last] ?? last); continue; }
    out += GURMUKHI[ch] ?? ch;
  }
  return out;
}

export function transliterate(en: string, lang: Lang2): string {
  const words = en.trim().split(/\s+/).filter(Boolean);
  return words.map((w) => wordIn(w, lang)).join(" ");
}
