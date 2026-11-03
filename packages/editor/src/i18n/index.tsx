/**
 * Localization of the editor's own UI strings (issue #169): menu and field
 * labels, button text, accessible names. This is distinct from deck-content
 * i18n (language, direction, hyphenation), which is the deck's own concern.
 *
 * A deliberately small, dependency-free layer. A catalog maps a message key to a
 * string with `{name}` placeholders; `t(key, params)` looks the key up in the
 * active locale, falls back to English, and finally to the key itself, so a
 * missing translation degrades to readable English instead of breaking the UI.
 * Plurals use `Intl.PluralRules` through `tn(key, count)`, which looks for
 * `key.one`, `key.other`, etc. and falls back to `key.other`.
 *
 * Without an `I18nProvider` the locale is English, so a component renders the
 * same in a test or an embedding host that never opts in.
 */
import { createContext, useContext, useMemo } from 'react';
import { en } from './en.js';
import { da } from './da.js';

/** A message key of the editor's own catalog. */
export type EditorMessageKey = keyof typeof en;

/** A flat catalog: message key to string with `{name}` placeholders. */
export type Catalog = Readonly<Record<string, string | undefined>>;

export type MessageParams = Readonly<Record<string, string | number>>;

/** Bundled catalogs, by BCP 47 primary language subtag. English is the fallback. */
const CATALOGS: Record<string, Catalog> = { en, da };

/** Locales the editor ships a translation for. */
export const SUPPORTED_LOCALES: readonly string[] = Object.keys(CATALOGS);

export const DEFAULT_LOCALE = 'en';

/**
 * Add (or extend) the catalog for a locale. A host app registers its own keys
 * this way (`@emiljs/editor-app` does), and a third party can supply a language
 * the editor does not bundle. Later keys win.
 */
export function registerMessages(locale: string, messages: Catalog): void {
  const lang = primaryLanguage(locale);
  CATALOGS[lang] = { ...CATALOGS[lang], ...messages };
}

/** `da-DK` -> `da`; empty or malformed input -> the default locale. */
export function primaryLanguage(locale: string | undefined): string {
  const lang = (locale ?? '').trim().toLowerCase().split(/[-_]/)[0];
  return lang || DEFAULT_LOCALE;
}

/**
 * The best supported locale for a list of preferences (e.g.
 * `navigator.languages`), or English when none matches.
 */
export function negotiateLocale(
  preferred: readonly string[] | undefined,
): string {
  for (const candidate of preferred ?? []) {
    const lang = primaryLanguage(candidate);
    if (lang in CATALOGS) return lang;
  }
  return DEFAULT_LOCALE;
}

function interpolate(template: string, params?: MessageParams): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (whole, name: string) =>
    name in params ? String(params[name]) : whole,
  );
}

export interface Translator<K extends string = EditorMessageKey> {
  /** The resolved primary language subtag in use (`da`, not `da-DK`). */
  readonly locale: string;
  t(key: K, params?: MessageParams): string;
  /** Plural-aware lookup: `key.<category>` for the count's plural category, else `key.other`. */
  tn(key: K, count: number, params?: MessageParams): string;
}

/** A translator for `locale`, independent of React (for tests and non-component code). */
export function createTranslator<K extends string = EditorMessageKey>(
  locale: string | undefined,
): Translator<K> {
  const lang = primaryLanguage(locale);
  // Looked up per call, not captured: `registerMessages` may add keys after a
  // translator (such as the context's default one) was created.
  const lookup = (key: string): string | undefined =>
    CATALOGS[lang]?.[key] ?? CATALOGS[DEFAULT_LOCALE]?.[key];
  const rules = new Intl.PluralRules(lang);
  return {
    locale: lang in CATALOGS ? lang : DEFAULT_LOCALE,
    t: (key, params) => interpolate(lookup(key) ?? key, params),
    tn: (key, count, params) => {
      const template =
        lookup(`${key}.${rules.select(count)}`) ?? lookup(`${key}.other`);
      return interpolate(template ?? key, { count, ...params });
    },
  };
}

const I18nContext = createContext<Translator<string>>(createTranslator('en'));

export interface I18nProviderProps {
  /** A BCP 47 tag (`da`, `da-DK`); anything unsupported falls back to English. */
  locale: string | undefined;
  children: React.ReactNode;
}

export function I18nProvider({
  locale,
  children,
}: I18nProviderProps): React.JSX.Element {
  const translator = useMemo(() => createTranslator<string>(locale), [locale]);
  return (
    <I18nContext.Provider value={translator}>{children}</I18nContext.Provider>
  );
}

/**
 * The active translator. The key type defaults to the editor's own catalog; a
 * host passes its own key union (`useT<AppMessageKey>()`) for its own strings.
 */
export function useT<K extends string = EditorMessageKey>(): Translator<K> {
  return useContext(I18nContext) as Translator<K>;
}
