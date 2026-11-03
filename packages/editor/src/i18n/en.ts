/**
 * The English catalog: the source of truth for the editor's message keys and
 * the fallback for every other locale. Keys are `area.name`; `{name}` marks a
 * placeholder and `key.one`/`key.other` pairs are plural forms (`tn`).
 */
export const en = {
  // SlidePropertyEditor
  'slideProps.form': 'Slide properties',
  'slideProps.slide': 'Slide',
  'slideProps.class': 'Class',
  'slideProps.classCount': 'Class ({count})',
  'slideProps.otherClasses': 'Other classes',
  'slideProps.variant': 'Variant',
  'slideProps.variantNone': 'None',
  'slideProps.variantCustom': 'Custom…',
  'slideProps.variantCustomLabel': 'Custom variant',
  'slideProps.background': 'Background',
  'slideProps.backgroundKind': 'Background kind',
  'slideProps.kindColor': 'Color',
  'slideProps.kindGradient': 'Gradient',
  'slideProps.kindImage': 'Image',
  'slideProps.kindRaw': 'Raw CSS',
  'slideProps.clear': 'Clear',
  'slideProps.backgroundColor': 'Background color',
  'slideProps.gradientType': 'Type',
  'slideProps.gradientLinear': 'Linear',
  'slideProps.gradientRadial': 'Radial',
  'slideProps.angle': 'Angle',
  'slideProps.stopColor': 'Stop {n} color',
  'slideProps.stopPosition': 'Stop {n} position',
  'slideProps.removeStop': 'Remove stop {n}',
  'slideProps.addStop': 'Add stop',
  'slideProps.chooseFile': 'Choose file…',
  'slideProps.imageUrl': 'Image URL',
  'slideProps.doneAdjusting': 'Done adjusting',
  'slideProps.adjust': 'Adjust position and size',
  'slideProps.rawCss': 'Raw CSS',
  'slideProps.logo': 'Logo',
  'slideProps.slideStyle': 'Slide style',

  // BlockTextEditor
  'blockText.label': 'Slide block text',
  'blockText.block': 'Block {anchor}',
} as const;
