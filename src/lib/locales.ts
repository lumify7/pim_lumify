/** Catálogo de idiomas que una empresa puede configurar (código de 2 letras). */
export const LOCALE_CATALOG: { code: string; name: string }[] = [
  { code: 'ES', name: 'Español' },
  { code: 'EN', name: 'Inglés' },
  { code: 'FR', name: 'Francés' },
  { code: 'DE', name: 'Alemán' },
  { code: 'IT', name: 'Italiano' },
  { code: 'PT', name: 'Portugués' },
  { code: 'NL', name: 'Neerlandés' },
  { code: 'PL', name: 'Polaco' },
  { code: 'CA', name: 'Catalán' },
  { code: 'EU', name: 'Euskera' },
  { code: 'GL', name: 'Gallego' },
  { code: 'SV', name: 'Sueco' },
  { code: 'DA', name: 'Danés' },
  { code: 'FI', name: 'Finés' },
  { code: 'NO', name: 'Noruego' },
  { code: 'CS', name: 'Checo' },
  { code: 'SK', name: 'Eslovaco' },
  { code: 'RO', name: 'Rumano' },
  { code: 'HU', name: 'Húngaro' },
  { code: 'EL', name: 'Griego' },
  { code: 'BG', name: 'Búlgaro' },
  { code: 'HR', name: 'Croata' },
  { code: 'SL', name: 'Esloveno' },
  { code: 'ET', name: 'Estonio' },
  { code: 'LV', name: 'Letón' },
  { code: 'LT', name: 'Lituano' },
  { code: 'TR', name: 'Turco' },
  { code: 'RU', name: 'Ruso' },
  { code: 'UK', name: 'Ucraniano' },
  { code: 'AR', name: 'Árabe' },
  { code: 'ZH', name: 'Chino' },
  { code: 'JA', name: 'Japonés' },
  { code: 'KO', name: 'Coreano' },
];

export function localeName(code: string) {
  return LOCALE_CATALOG.find((l) => l.code === code)?.name ?? code;
}

/** Idiomas configurados de la empresa; el primero es el principal. */
export function orgLocales(locales: string[] | null | undefined) {
  return locales && locales.length ? locales : ['ES'];
}
