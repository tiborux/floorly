// @ts-check
// The "ficha" of a dwelling: the data an estate agent gives (price, gas, façade, garage, IBI, lift…), kept next to the plan
// so several dwellings can be compared. It lives in localStorage, keyed by plan id, and never touches the plan JSON.

import { PREFIX } from './storage.js';

/**
 * @typedef {{
 *   key: string, label: string, group: string,
 *   type: 'num' | 'choice' | 'text',
 *   unit?: string, step?: number,
 *   options?: string[],
 *   better?: 'low' | 'high',   // numbers: which value wins when comparing; choices: the order of `options` ranks them (first is best)
 *   good?: string[],           // choices: options that count as a plus
 * }} Field
 */

const YES_NO = ['Sí', 'No'];

/** @type {Field[]} */
export const FIELDS = [
  { key: 'precio', label: 'Precio', group: 'Básico', type: 'num', unit: '€', step: 1000, better: 'low' },
  { key: 'util', label: 'Superficie útil', group: 'Básico', type: 'num', unit: 'm²', step: 0.5, better: 'high' },
  { key: 'construida', label: 'Superficie construida', group: 'Básico', type: 'num', unit: 'm²', step: 0.5, better: 'high' },
  { key: 'habitaciones', label: 'Dormitorios', group: 'Básico', type: 'num', step: 1, better: 'high' },
  { key: 'banos', label: 'Baños', group: 'Básico', type: 'num', step: 1, better: 'high' },
  { key: 'planta', label: 'Planta', group: 'Edificio', type: 'text' },
  { key: 'ascensor', label: 'Ascensor', group: 'Edificio', type: 'choice', options: YES_NO, good: ['Sí'] },
  { key: 'fachada', label: 'Fachada', group: 'Edificio', type: 'text' },
  { key: 'exterior', label: 'Exterior / interior', group: 'Edificio', type: 'choice', options: ['Exterior', 'Interior'], good: ['Exterior'] },
  { key: 'orientacion', label: 'Orientación', group: 'Edificio', type: 'text' },
  { key: 'anio', label: 'Año de construcción', group: 'Edificio', type: 'num', step: 1, better: 'high' },
  { key: 'estado', label: 'Estado', group: 'Edificio', type: 'choice', options: ['Obra nueva', 'Reformado', 'Buen estado', 'A reformar'] },
  { key: 'certificado', label: 'Certificado energético', group: 'Edificio', type: 'choice', options: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'En trámite'] },
  { key: 'gas', label: 'Gas', group: 'Instalaciones', type: 'choice', options: ['Gas natural', 'Butano', 'No'] },
  { key: 'calefaccion', label: 'Calefacción', group: 'Instalaciones', type: 'choice', options: ['Central', 'Individual de gas', 'Eléctrica', 'Aerotermia', 'Sin calefacción'] },
  { key: 'agua', label: 'Agua', group: 'Instalaciones', type: 'choice', options: ['Contador individual', 'Contador general'] , good: ['Contador individual'] },
  { key: 'aire', label: 'Aire acondicionado', group: 'Instalaciones', type: 'choice', options: YES_NO, good: ['Sí'] },
  { key: 'garaje', label: 'Garaje', group: 'Extras', type: 'choice', options: ['Incluido', 'Opcional', 'No'], good: ['Incluido'] },
  { key: 'garajePrecio', label: 'Precio del garaje', group: 'Extras', type: 'num', unit: '€', step: 1000, better: 'low' },
  { key: 'trastero', label: 'Trastero', group: 'Extras', type: 'choice', options: YES_NO, good: ['Sí'] },
  { key: 'terraza', label: 'Terraza / balcón', group: 'Extras', type: 'num', unit: 'm²', step: 0.5, better: 'high' },
  { key: 'comunidad', label: 'Comunidad', group: 'Gastos', type: 'num', unit: '€/mes', step: 5, better: 'low' },
  { key: 'ibi', label: 'IBI', group: 'Gastos', type: 'num', unit: '€/año', step: 10, better: 'low' },
  { key: 'notas', label: 'Notas', group: 'Notas', type: 'text' },
];

export const GROUPS = [...new Set(FIELDS.map((f) => f.group))];

/** @typedef {Record<string, string | number>} Ficha */

const KEY = PREFIX + 'ficha:';

/** @returns {Ficha} */
export function loadFicha(/** @type {string} */ planId) {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY + planId) ?? '{}');
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  } catch {
    return {};
  }
}

/** Stores the ficha (empty values are dropped); an empty ficha removes the entry. */
export function saveFicha(/** @type {string} */ planId, /** @type {Ficha} */ ficha) {
  const clean = Object.fromEntries(Object.entries(ficha).filter(([, v]) => v !== '' && v != null && !(typeof v === 'number' && !isFinite(v))));
  try {
    if (Object.keys(clean).length) localStorage.setItem(KEY + planId, JSON.stringify(clean));
    else localStorage.removeItem(KEY + planId);
  } catch { /* storage full or blocked: the ficha just isn't kept */ }
}

export function deleteFicha(/** @type {string} */ planId) {
  localStorage.removeItem(KEY + planId);
}

const num = (/** @type {any} */ v) => (typeof v === 'number' && isFinite(v) ? v : null);

/**
 * Values computed from the typed ones: price per m² and the monthly running cost (community fee + IBI spread over 12 months).
 * @returns {{perM2: number | null, monthly: number | null}}
 */
export function derived(/** @type {Ficha} */ f) {
  const area = num(f.construida) ?? num(f.util), price = num(f.precio);
  const community = num(f.comunidad), ibi = num(f.ibi);
  return {
    perM2: price && area ? price / area : null,
    monthly: community != null || ibi != null ? (community ?? 0) + (ibi ?? 0) / 12 : null,
  };
}

const nf = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1, useGrouping: 'always' });

/** A value as shown to the user: "320.000 €", "4,5 m²", "Sí"… ('' when empty). */
export function formatValue(/** @type {Field} */ field, /** @type {string | number | undefined} */ v) {
  if (v == null || v === '') return '';
  if (typeof v === 'number') return field.unit ? `${nf.format(v)} ${field.unit}` : nf.format(v);
  return v;
}

/** One-line summary for the collapsed card: "320.000 € · 2.900 €/m²". */
export function summaryLine(/** @type {Ficha} */ f) {
  const price = FIELDS[0], d = derived(f), out = [];
  if (num(f.precio) != null) out.push(formatValue(price, /** @type {number} */ (f.precio)));
  if (d.perM2 != null) out.push(`${nf.format(Math.round(d.perM2))} €/m²`);
  return out.join(' · ');
}

/**
 * Rows of the comparison table. For each row, `best` lists the indexes (into `fichas`) of the winning values: the cheapest,
 * the largest, the best energy rating… Only rows where at least two dwellings have a value get a winner, and a row where every
 * value is equal has none.
 * @param {Ficha[]} fichas
 * @returns {{label: string, group: string, cells: string[], best: number[]}[]}
 */
export function compareRows(fichas) {
  /** @type {{label: string, group: string, values: (string | number | null)[], format: (v: any) => string, rank: (v: any) => number | null}[]} */
  const defs = [];
  for (const field of FIELDS) {
    defs.push({
      label: field.label, group: field.group, values: fichas.map((f) => f[field.key] ?? null),
      format: (v) => formatValue(field, v),
      rank: (v) => {
        if (field.type === 'num' && field.better && typeof v === 'number') return field.better === 'low' ? v : -v;
        if (field.type === 'choice' && field.good) return field.good.includes(v) ? 0 : 1;
        if (field.type === 'choice' && field.key === 'certificado') { const i = /** @type {string[]} */ (field.options).indexOf(v); return i >= 0 && i < 7 ? i : null; }
        return null;
      },
    });
    if (field.key === 'construida') {
      // Rank only dwellings priced on the same surface: built area when every priced dwelling has it, else useful area
      const priced = fichas.filter((f) => num(f.precio) != null);
      const basis = ['construida', 'util'].find((k) => priced.length && priced.every((f) => num(f[k]) != null));
      const perM2 = (/** @type {Ficha} */ f) => (basis ? (num(f.precio) != null ? /** @type {number} */ (f.precio) / /** @type {number} */ (f[basis]) : null) : derived(f).perM2);
      defs.push({
        label: basis ? `Precio por m² (${basis === 'construida' ? 'construida' : 'útil'})` : 'Precio por m² (superficies distintas)',
        group: field.group, values: fichas.map(perM2), format: (v) => `${nf.format(Math.round(v))} €/m²`, rank: basis ? (v) => v : () => null,
      });
    }
    if (field.key === 'ibi') {
      defs.push({ label: 'Gastos al mes (comunidad + IBI)', group: field.group, values: fichas.map((f) => derived(f).monthly), format: (v) => `${nf.format(Math.round(v))} €/mes`, rank: (v) => v });
    }
  }
  return defs
    .filter((d) => d.values.some((v) => v != null))
    .map((d) => {
      const ranks = d.values.map((v) => (v == null ? null : d.rank(v)));
      const known = ranks.filter((r) => r != null);
      const top = known.length >= 2 ? Math.min(.../** @type {number[]} */ (known)) : null;
      const allSame = known.length > 0 && known.every((r) => r === known[0]);
      const best = top == null || allSame ? [] : ranks.flatMap((r, i) => (r === top ? [i] : []));
      return { label: d.label, group: d.group, cells: d.values.map((v) => (v == null ? '' : d.format(v))), best };
    });
}
