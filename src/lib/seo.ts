// Titles that fit in a search result (Google cuts them at about 60-65 characters). Product titles are unique:
// several families share a name ("Curva vertical exterior" exists in bandejas and canaletas), so the family stays
// in the title whenever it fits.
export const TITLE_MAX = 60;

export function fitTitle(options: string[]): string {
  return options.find((t) => t.length <= TITLE_MAX) ?? options[options.length - 1]!;
}

export function productTitle(name: string, category: string): string {
  return fitTitle([`${name} | ${category} | Ceygom`, `${name} | Ceygom Medellín`, `${name} | Ceygom`]);
}
