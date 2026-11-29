export function getSaved(key, fallback) {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    if (value == null || (Array.isArray(fallback) && !Array.isArray(value))) return fallback;
    if (fallback != null && !Array.isArray(fallback) && typeof value !== typeof fallback)
      return fallback;
    if (key === 'tfa-lang') return ['ru', 'kg', 'en'].includes(value) ? value : fallback;
    if (['tfa-cart', 'tfa-favorites'].includes(key))
      return [
        ...new Set(value.map(Number).filter((id) => Number.isSafeInteger(id) && id > 0)),
      ].slice(0, 100);
    if (key === 'tfa-searches')
      return value
        .filter(
          (item) =>
            item &&
            typeof item.label === 'string' &&
            item.query &&
            typeof item.query === 'object' &&
            !Array.isArray(item.query),
        )
        .slice(0, 5)
        .map((item) => ({
          label: item.label.slice(0, 200),
          query: {
            brand: '',
            body: '',
            search: '',
            maxPrice: '',
            ...Object.fromEntries(
              Object.entries(item.query)
                .filter(
                  ([name, entry]) =>
                    [
                      'brand',
                      'body',
                      'search',
                      'maxPrice',
                      'yearFrom',
                      'yearTo',
                      'fuel',
                      'transmission',
                    ].includes(name) && ['string', 'number'].includes(typeof entry),
                )
                .map(([name, entry]) => [name, String(entry).slice(0, 200)]),
            ),
            category: ['passenger', 'commercial', 'moto', 'services', 'parts'].includes(
              item.query.category,
            )
              ? item.query.category
              : 'passenger',
            sort: ['popular', 'low', 'high', 'year', 'name'].includes(item.query.sort)
              ? item.query.sort
              : 'popular',
          },
        }));
    return value;
  } catch {
    return fallback;
  }
}

export function setSaved(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* Browsing remains available when storage is blocked or full. */
  }
}
