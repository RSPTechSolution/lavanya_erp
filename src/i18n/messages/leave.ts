import type { Phrase } from "../langs";

export const leave = {
  "leave.noBalance": { en: "No {code} left ({left} days). Not marked; mark the day Absent instead.", hi: "{code} बाकी नहीं ({left} दिन)। छुट्टी नहीं लगी; इस दिन को गैरहाज़िर करें।", pa: "{code} ਬਾਕੀ ਨਹੀਂ ({left} ਦਿਨ)। ਛੁੱਟੀ ਨਹੀਂ ਲੱਗੀ; ਇਸ ਦਿਨ ਨੂੰ ਗੈਰਹਾਜ਼ਰ ਕਰੋ।" },
  "leave.rangeDone": { en: "{n} days of {code} marked.", hi: "{n} दिन {code} लगी।", pa: "{n} ਦਿਨ {code} ਲੱਗੀ।" },
  "leave.rangeAbsent": { en: "{n} days marked Absent: no {code} left.", hi: "{n} दिन गैरहाज़िर: {code} बाकी नहीं।", pa: "{n} ਦਿਨ ਗੈਰਹਾਜ਼ਰ: {code} ਬਾਕੀ ਨਹੀਂ।" },
  "leave.rangeNone": { en: "No working days in those dates; nothing was marked.", hi: "इन तारीखों में कोई काम का दिन नहीं; कुछ नहीं लगा।", pa: "ਇਨ੍ਹਾਂ ਤਾਰੀਖਾਂ ਵਿੱਚ ਕੋਈ ਕੰਮ ਦਾ ਦਿਨ ਨਹੀਂ; ਕੁਝ ਨਹੀਂ ਲੱਗਾ।" },
  "leave.rangeLocked": { en: "{month} is locked. Unlock it first; nothing was marked.", hi: "{month} लॉक है। पहले अनलॉक करें; कुछ नहीं लगा।", pa: "{month} ਲੌਕ ਹੈ। ਪਹਿਲਾਂ ਅਨਲੌਕ ਕਰੋ; ਕੁਝ ਨਹੀਂ ਲੱਗਾ।" },
  "leave.badRange": { en: "Pick a from date on or before the to date, at most a year apart.", hi: "शुरू की तारीख आखिरी तारीख से पहले या उसी दिन चुनें, ज़्यादा से ज़्यादा एक साल।", pa: "ਸ਼ੁਰੂ ਦੀ ਤਾਰੀਖ ਆਖਰੀ ਤਾਰੀਖ ਤੋਂ ਪਹਿਲਾਂ ਜਾਂ ਉਸੇ ਦਿਨ ਚੁਣੋ, ਵੱਧ ਤੋਂ ਵੱਧ ਇੱਕ ਸਾਲ।" },
  "leave.badType": { en: "Pick a leave type.", hi: "छुट्टी का प्रकार चुनें।", pa: "ਛੁੱਟੀ ਦੀ ਕਿਸਮ ਚੁਣੋ।" },
} satisfies Record<string, Phrase>;
