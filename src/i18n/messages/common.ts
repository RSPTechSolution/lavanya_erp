import type { Phrase } from "../langs";

export const common = {
  "common.save": { en: "Save", hi: "सहेजें", pa: "ਸੰਭਾਲੋ" },
  "common.cancel": { en: "Cancel", hi: "रद्द करें", pa: "ਰੱਦ ਕਰੋ" },
  "common.download": { en: "Download", hi: "डाउनलोड", pa: "ਡਾਊਨਲੋਡ" },
  "common.yes": { en: "Yes", hi: "हाँ", pa: "ਹਾਂ" },
  "common.no": { en: "No", hi: "नहीं", pa: "ਨਹੀਂ" },
  "common.lang.en": { en: "English", hi: "अंग्रेज़ी", pa: "ਅੰਗਰੇਜ਼ੀ" },
  "common.lang.hi": { en: "Hindi", hi: "हिन्दी", pa: "ਹਿੰਦੀ" },
  "common.lang.pa": { en: "Punjabi", hi: "पंजाबी", pa: "ਪੰਜਾਬੀ" },
  "common.status.P": { en: "Present", hi: "हाज़िर", pa: "ਹਾਜ਼ਰ" },
  "common.status.A": { en: "Absent", hi: "गैरहाज़िर", pa: "ਗੈਰਹਾਜ਼ਰ" },
  "common.status.HD": { en: "Half day", hi: "आधा दिन", pa: "ਅੱਧਾ ਦਿਨ" },
  "common.status.L": { en: "Paid leave", hi: "सवेतन छुट्टी", pa: "ਤਨਖਾਹ ਸਮੇਤ ਛੁੱਟੀ" },
  "common.status.WO": { en: "Weekly off", hi: "साप्ताहिक छुट्टी", pa: "ਹਫ਼ਤਾਵਾਰੀ ਛੁੱਟੀ" },
  "common.status.H": { en: "Holiday", hi: "त्योहार की छुट्टी", pa: "ਤਿਉਹਾਰ ਦੀ ਛੁੱਟੀ" },
  "common.status.MP": { en: "Missed punch", hi: "पंच छूटा", pa: "ਪੰਚ ਛੁੱਟਿਆ" },
} satisfies Record<string, Phrase>;
