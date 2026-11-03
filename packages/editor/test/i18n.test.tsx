/**
 * Issue #169: the editor's own UI strings come from a locale catalog, fall back
 * to English per key, and render in English when no provider is mounted.
 */
import { Deck } from '@emiljs/react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import {
  BlockTextEditor,
  I18nProvider,
  SlidePropertyEditor,
  createTranslator,
  negotiateLocale,
  primaryLanguage,
  registerMessages,
} from '../src/index.js';
import { da } from '../src/i18n/da.js';
import { en } from '../src/i18n/en.js';

afterEach(cleanup);

describe('createTranslator', () => {
  test('looks a key up in the locale, then falls back to English, then the key', () => {
    const t = createTranslator('da').t;
    expect(t('slideProps.background')).toBe('Baggrund');
    registerMessages('da', { 'test.onlyEnglish': undefined });
    registerMessages('en', { 'test.onlyEnglish': 'English only' });
    expect(
      (createTranslator('da').t as (k: string) => string)('test.onlyEnglish'),
    ).toBe('English only');
    expect((t as (k: string) => string)('test.missing')).toBe('test.missing');
  });

  test('interpolates placeholders and leaves unknown ones in place', () => {
    const { t } = createTranslator('en');
    expect(t('slideProps.stopColor', { n: 2 })).toBe('Stop 2 color');
    expect(t('slideProps.stopColor')).toBe('Stop {n} color');
  });

  test('picks plural forms with Intl.PluralRules', () => {
    registerMessages('en', {
      'test.items.one': '{count} item',
      'test.items.other': '{count} items',
    });
    const { tn } = createTranslator<string>('en');
    expect(tn('test.items', 1)).toBe('1 item');
    expect(tn('test.items', 3)).toBe('3 items');
  });

  test('an unsupported or malformed locale resolves to English', () => {
    expect(createTranslator('xx-YY').locale).toBe('en');
    expect(createTranslator(undefined).t('slideProps.logo')).toBe('Logo');
  });
});

describe('locale negotiation', () => {
  test('reduces a tag to its primary language', () => {
    expect(primaryLanguage('da-DK')).toBe('da');
    expect(primaryLanguage('')).toBe('en');
  });

  test('takes the first supported entry of a preference list', () => {
    expect(negotiateLocale(['fr-FR', 'da-DK', 'en'])).toBe('da');
    expect(negotiateLocale(['fr'])).toBe('en');
    expect(negotiateLocale(undefined)).toBe('en');
  });
});

describe('bundled catalogs', () => {
  test('Danish only has keys that exist in English', () => {
    for (const key of Object.keys(da)) expect(key in en).toBe(true);
  });

  test('Danish keeps every placeholder of the English message', () => {
    const placeholders = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();
    for (const [key, value] of Object.entries(da)) {
      expect(placeholders(value!)).toEqual(
        placeholders(en[key as keyof typeof en]),
      );
    }
  });
});

describe('components', () => {
  const SRC = `# One\n\ntext one\n`;

  test('render English without a provider', () => {
    render(
      <Deck source={SRC}>
        <SlidePropertyEditor index={0} />
      </Deck>,
    );
    expect(screen.getByLabelText('Slide properties')).toBeTruthy();
    expect(screen.getByLabelText('Variant')).toBeTruthy();
  });

  test('SlidePropertyEditor renders Danish under a Danish provider', () => {
    render(
      <I18nProvider locale="da-DK">
        <Deck source={SRC}>
          <SlidePropertyEditor index={0} />
        </Deck>
      </I18nProvider>,
    );
    expect(screen.getByLabelText('Slideegenskaber')).toBeTruthy();
    expect(screen.getByLabelText('Variant')).toBeTruthy();
    expect(screen.getByText('Baggrund')).toBeTruthy();
    expect(screen.getByText('Ingen')).toBeTruthy();
    expect(screen.queryByText('Background')).toBeNull();
  });

  test('BlockTextEditor labels its blocks in Danish', () => {
    render(
      <I18nProvider locale="da">
        <Deck source={SRC}>
          <BlockTextEditor index={0} />
        </Deck>
      </I18nProvider>,
    );
    expect(screen.getByLabelText('Tekst i slideblok')).toBeTruthy();
  });
});
