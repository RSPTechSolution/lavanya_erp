"use client";
import { createContext, useContext, useMemo } from "react";
import { t as translate, type MsgKey, type Vars } from "./index";
import type { Lang } from "./langs";

const LangContext = createContext<Lang>("en");

/** Puts the request's language where client components can read it (set in the root layout). */
export function LangProvider({ lang, children }: { lang: Lang; children: React.ReactNode }) {
  return <LangContext.Provider value={lang}>{children}</LangContext.Provider>;
}

/** For client components: the language and a translator bound to it. */
export function useT(): { lang: Lang; t: (key: MsgKey, vars?: Vars) => string } {
  const lang = useContext(LangContext);
  return useMemo(() => ({ lang, t: (key: MsgKey, vars?: Vars) => translate(lang, key, vars) }), [lang]);
}
