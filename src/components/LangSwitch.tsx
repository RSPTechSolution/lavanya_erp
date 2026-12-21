import { Submit } from "@/components/Submit";
import { LANGS, LANG_NAMES, LANG_SHORT, type Lang } from "@/i18n/langs";
import { setLanguage } from "@/app/(app)/lang-actions";

/** EN · हिं · ਪੰ in the side bar. Each button saves that language on the signed-in user. */
export function LangSwitch({ lang, label }: { lang: Lang; label: string }) {
  return (
    <form action={setLanguage} className="lang-switch" aria-label={label}>
      {LANGS.map((l) => (
        <Submit key={l} name="lang" value={l} lang={l} title={LANG_NAMES[l]} aria-pressed={l === lang} className={l === lang ? "on" : ""}>
          {LANG_SHORT[l]}
        </Submit>
      ))}
    </form>
  );
}
