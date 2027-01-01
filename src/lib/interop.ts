// Manche CommonJS-Pakete liefern je nach Bundler ein Objekt mit `.default` statt der Komponente/Funktion selbst
// (u. a. unter Vite 8). Diese Hilfe gibt in beiden Fällen den eigentlichen Export zurück.
export const unwrapDefault = <T>(mod: any): T =>
  mod && typeof mod === 'object' && 'default' in mod ? (mod.default as T) : (mod as T);
