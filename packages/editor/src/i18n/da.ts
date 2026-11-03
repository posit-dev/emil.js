/**
 * The Danish catalog. Typed against the English keys so a key that is removed
 * or renamed in `en.ts` fails the build here; a key that is not yet translated
 * is simply absent and falls back to English.
 */
import type { en } from './en.js';

export const da: Partial<Record<keyof typeof en, string>> = {
  // SlidePropertyEditor
  'slideProps.form': 'Slideegenskaber',
  'slideProps.slide': 'Slide',
  'slideProps.class': 'Klasse',
  'slideProps.classCount': 'Klasse ({count})',
  'slideProps.otherClasses': 'Andre klasser',
  'slideProps.variant': 'Variant',
  'slideProps.variantNone': 'Ingen',
  'slideProps.variantCustom': 'Tilpasset…',
  'slideProps.variantCustomLabel': 'Tilpasset variant',
  'slideProps.background': 'Baggrund',
  'slideProps.backgroundKind': 'Baggrundstype',
  'slideProps.kindColor': 'Farve',
  'slideProps.kindGradient': 'Farveforløb',
  'slideProps.kindImage': 'Billede',
  'slideProps.kindRaw': 'Rå CSS',
  'slideProps.clear': 'Ryd',
  'slideProps.backgroundColor': 'Baggrundsfarve',
  'slideProps.gradientType': 'Type',
  'slideProps.gradientLinear': 'Lineær',
  'slideProps.gradientRadial': 'Radial',
  'slideProps.angle': 'Vinkel',
  'slideProps.stopColor': 'Farve for stop {n}',
  'slideProps.stopPosition': 'Position for stop {n}',
  'slideProps.removeStop': 'Fjern stop {n}',
  'slideProps.addStop': 'Tilføj stop',
  'slideProps.chooseFile': 'Vælg fil…',
  'slideProps.imageUrl': 'Billed-URL',
  'slideProps.doneAdjusting': 'Færdig med justering',
  'slideProps.adjust': 'Justér position og størrelse',
  'slideProps.rawCss': 'Rå CSS',
  'slideProps.logo': 'Logo',
  'slideProps.slideStyle': 'Slidestil',

  // BlockTextEditor
  'blockText.label': 'Tekst i slideblok',
  'blockText.block': 'Blok {anchor}',
};
