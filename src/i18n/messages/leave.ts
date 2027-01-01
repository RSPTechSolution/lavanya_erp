import type { Phrase } from "../langs";

export const leave = {
  "leave.noBalance": { en: "No {code} left ({left} days). Not marked; mark the day Absent instead.", hi: "{code} बाकी नहीं ({left} दिन)। छुट्टी नहीं लगी; इस दिन को गैरहाज़िर करें।", pa: "{code} ਬਾਕੀ ਨਹੀਂ ({left} ਦਿਨ)। ਛੁੱਟੀ ਨਹੀਂ ਲੱਗੀ; ਇਸ ਦਿਨ ਨੂੰ ਗੈਰਹਾਜ਼ਰ ਕਰੋ।" },
  "leave.rangeDone": { en: "{n} days of {code} marked.", hi: "{n} दिन {code} लगी।", pa: "{n} ਦਿਨ {code} ਲੱਗੀ।" },
  "leave.rangeAbsent": { en: "{n} days marked Absent: no {code} left.", hi: "{n} दिन गैरहाज़िर: {code} बाकी नहीं।", pa: "{n} ਦਿਨ ਗੈਰਹਾਜ਼ਰ: {code} ਬਾਕੀ ਨਹੀਂ।" },
  "leave.rangeNone": { en: "No working days in those dates; nothing was marked.", hi: "इन तारीखों में कोई काम का दिन नहीं; कुछ नहीं लगा।", pa: "ਇਨ੍ਹਾਂ ਤਾਰੀਖਾਂ ਵਿੱਚ ਕੋਈ ਕੰਮ ਦਾ ਦਿਨ ਨਹੀਂ; ਕੁਝ ਨਹੀਂ ਲੱਗਾ।" },
  "leave.rangeLocked": { en: "{month} is locked. Unlock it first; nothing was marked.", hi: "{month} लॉक है। पहले अनलॉक करें; कुछ नहीं लगा।", pa: "{month} ਲੌਕ ਹੈ। ਪਹਿਲਾਂ ਅਨਲੌਕ ਕਰੋ; ਕੁਝ ਨਹੀਂ ਲੱਗਾ।" },
  "leave.badRange": { en: "Pick a from date on or before the to date, at most a year apart.", hi: "शुरू की तारीख आखिरी तारीख से पहले या उसी दिन चुनें, ज़्यादा से ज़्यादा एक साल।", pa: "ਸ਼ੁਰੂ ਦੀ ਤਾਰੀਖ ਆਖਰੀ ਤਾਰੀਖ ਤੋਂ ਪਹਿਲਾਂ ਜਾਂ ਉਸੇ ਦਿਨ ਚੁਣੋ, ਵੱਧ ਤੋਂ ਵੱਧ ਇੱਕ ਸਾਲ।" },
  "leave.badType": { en: "Pick a leave type.", hi: "छुट्टी का प्रकार चुनें।", pa: "ਛੁੱਟੀ ਦੀ ਕਿਸਮ ਚੁਣੋ।" },
  "leave.types": { en: "Leave", hi: "छुट्टी", pa: "ਛੁੱਟੀ" },
  "leave.halfTypes": { en: "Half day + leave", hi: "आधा दिन + छुट्टी", pa: "ਅੱਧਾ ਦਿਨ + ਛੁੱਟੀ" },
  "leave.left": { en: "{code} · {left} left", hi: "{code} · {left} बाकी", pa: "{code} · {left} ਬਾਕੀ" },
  "leave.halfLeft": { en: "½ {code} · {left} left", hi: "½ {code} · {left} बाकी", pa: "½ {code} · {left} ਬਾਕੀ" },
  "leave.untyped": { en: "Leave (no type)", hi: "छुट्टी (बिना प्रकार)", pa: "ਛੁੱਟੀ (ਬਿਨਾਂ ਕਿਸਮ)" },
  "leave.apply": { en: "Add leave", hi: "छुट्टी लगाएँ", pa: "ਛੁੱਟੀ ਲਗਾਓ" },
  "leave.applyFor": { en: "Add leave for {name}", hi: "{name} की छुट्टी लगाएँ", pa: "{name} ਦੀ ਛੁੱਟੀ ਲਗਾਓ" },
  "leave.applyHint": { en: "Weekly offs, holidays and days with punches are skipped. When the balance runs out, the rest are marked Absent.", hi: "साप्ताहिक छुट्टी, त्योहार और पंच वाले दिन छोड़ दिए जाते हैं। बैलेंस खत्म होने पर बाकी दिन गैरहाज़िर लगते हैं।", pa: "ਹਫ਼ਤਾਵਾਰੀ ਛੁੱਟੀ, ਤਿਉਹਾਰ ਅਤੇ ਪੰਚ ਵਾਲੇ ਦਿਨ ਛੱਡ ਦਿੱਤੇ ਜਾਂਦੇ ਹਨ। ਬੈਲੇਂਸ ਖ਼ਤਮ ਹੋਣ 'ਤੇ ਬਾਕੀ ਦਿਨ ਗੈਰਹਾਜ਼ਰ ਲੱਗਦੇ ਹਨ।" },
  "leave.type": { en: "Leave type", hi: "छुट्टी का प्रकार", pa: "ਛੁੱਟੀ ਦੀ ਕਿਸਮ" },
  "leave.from": { en: "From", hi: "से", pa: "ਤੋਂ" },
  "leave.to": { en: "To", hi: "तक", pa: "ਤੱਕ" },
  "leave.remark": { en: "Note (optional)", hi: "टिप्पणी (ज़रूरी नहीं)", pa: "ਟਿੱਪਣੀ (ਜ਼ਰੂਰੀ ਨਹੀਂ)" },
  "leave.mark": { en: "Mark leave", hi: "छुट्टी लगाएँ", pa: "ਛੁੱਟੀ ਲਗਾਓ" },
} satisfies Record<string, Phrase>;
