// The collapsible "Ficha del piso" card (data from the estate agent) and the table that compares the fichas of several dwellings.
import type { Ficha } from '../../plans/ficha';
import { byId } from './dom';
import { allPlans } from '../../plans/index';
import { PREFIX, store } from '../../plans/storage';
import { FIELDS, GROUPS, compareRows, derived, loadFicha, saveFicha, summaryLine } from '../../plans/ficha';

const OPEN_KEY = PREFIX + 'ficha-open';

let planId = '';
let ficha: Ficha = {};
let built = false;

const eur = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 0, useGrouping: 'always' });

/** The inputs of the ficha form. */
type FormControl = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

function build() {
  built = true;
  const card = byId<HTMLDetailsElement>('ficha');
  card.open = store.get(OPEN_KEY) === 'on';
  card.addEventListener('toggle', () => store.set(OPEN_KEY, card.open ? 'on' : 'off'));

  const body = byId('fichaBody');
  body.replaceChildren(...GROUPS.map((group) => {
    const section = document.createElement('details');
    section.className = 'fgroup';
    section.dataset.group = group;
    const head = document.createElement('summary');
    const name = document.createElement('span');
    name.textContent = group;
    head.append(name, document.createElement('em'));
    const grid = document.createElement('div');
    grid.className = 'fgrid';
    for (const f of FIELDS.filter((x) => x.group === group)) {
      const label = document.createElement('label');
      label.className = f.key === 'notas' ? 'wide' : '';
      const name = document.createElement('span');
      name.textContent = f.label;
      let input: HTMLTextAreaElement | HTMLSelectElement | HTMLInputElement;
      if (f.key === 'notas') {
        input = document.createElement('textarea');
        input.rows = 3;
        input.placeholder = 'Ruido, estado del portal, derramas, lo que te dijo la agencia…';
      } else if (f.type === 'choice') {
        input = document.createElement('select');
        input.append(new Option('—', ''), ...(f.options ?? []).map((o) => new Option(o, o)));
      } else {
        input = document.createElement('input');
        input.type = f.type === 'num' ? 'number' : 'text';
        if (f.type === 'num') { input.min = '0'; input.step = String(f.step ?? 1); input.inputMode = 'decimal'; }
        if (f.unit) input.placeholder = f.unit;
      }
      input.dataset.key = f.key;
      input.addEventListener('input', () => { read(); renderMeta(); });
      label.append(name, input);
      grid.append(label);
    }
    section.append(head, grid);
    return section;
  }));

  const dialog = byId<HTMLDialogElement>('compareDialog');
  byId('fichaCompare').onclick = openCompare;
  byId('compareClose').onclick = () => dialog.close();
  dialog.addEventListener('click', (e: MouseEvent) => { if (e.target === dialog) dialog.close(); });
}

/** Form → ficha (saved at once). */
function read() {
  const next: Ficha = {};
  for (const el of byId('fichaBody').querySelectorAll<FormControl>('[data-key]')) {
    const field = FIELDS.find((f) => f.key === el.dataset.key);
    if (!field) continue;
    const n = Number(el.value), bad = field.type === 'num' && el.value !== '' && !(isFinite(n) && n >= 0); // a price below zero would "win" the comparison
    el.classList.toggle('bad', bad);
    if (el.value === '' || bad) continue;
    next[field.key] = field.type === 'num' ? n : el.value;
  }
  ficha = next;
  saveFicha(planId, ficha);
  document.dispatchEvent(new Event('ficha-changed'));
}

/** Ficha → form. */
function fill() {
  for (const el of byId('fichaBody').querySelectorAll<FormControl>('[data-key]')) el.value = String(ficha[el.dataset.key!] ?? '');
  for (const g of byId('fichaBody').querySelectorAll<HTMLDetailsElement>('.fgroup')) {
    const first = g.dataset.group === GROUPS[0];
    g.open = first || FIELDS.some((f) => f.group === g.dataset.group && ficha[f.key] != null);
  }
}

/** Summary line, per-group counters and the computed values. */
function renderMeta() {
  byId('fichaSum').textContent = summaryLine(ficha);
  for (const g of byId('fichaBody').querySelectorAll<HTMLDetailsElement>('.fgroup')) {
    const fields = FIELDS.filter((f) => f.group === g.dataset.group);
    const n = fields.filter((f) => ficha[f.key] != null).length;
    g.querySelector('em')!.textContent = n ? `${n}/${fields.length}` : '';
  }
  const d = derived(ficha), chips: [string, string][] = [];
  if (d.perM2 != null) chips.push([`${eur.format(d.perM2)} €/m²`, 'precio por m²']);
  if (d.monthly != null) chips.push([`${eur.format(d.monthly)} €/mes`, 'comunidad + IBI']);
  const derivedHost = byId('fichaDerived');
  derivedHost.replaceChildren(...chips.map(([value, label]) => {
    const span = document.createElement('span'), b = document.createElement('b');
    b.textContent = value;
    span.append(b, ' ' + label);
    return span;
  }));
  derivedHost.hidden = !chips.length;
}

/** Called every time a plan has been (re)built. */
export function refreshFicha(id: string): void {
  if (!built) build();
  planId = id;
  ficha = loadFicha(id);
  fill();
  renderMeta();
}

function openCompare() {
  const plans = allPlans().map((p) => ({ id: p.id, title: p.title, ficha: loadFicha(p.id) })).filter((p) => Object.keys(p.ficha).length);
  const rows = compareRows(plans.map((p) => p.ficha));
  const host = byId('compareTable');
  const note = byId('compareNote');
  note.hidden = plans.length >= 2;
  if (!plans.length) {
    host.replaceChildren();
    note.textContent = 'Aún no has rellenado la ficha de ningún piso.';
    note.hidden = false;
  } else {
    note.textContent = 'Rellena la ficha de otro piso para compararlos.';
    const table = document.createElement('table');
    const head = table.createTHead().insertRow();
    head.append(document.createElement('th'));
    for (const p of plans) {
      const th = document.createElement('th');
      th.textContent = p.title;
      if (p.id === planId) th.className = 'current';
      head.append(th);
    }
    const body = table.createTBody();
    let group = '';
    for (const row of rows) {
      if (row.group !== group) {
        group = row.group;
        const tr = body.insertRow();
        tr.className = 'group';
        const td = tr.insertCell();
        td.colSpan = plans.length + 1;
        td.textContent = group;
      }
      const tr = body.insertRow();
      const th = document.createElement('th');
      th.scope = 'row';
      th.textContent = row.label;
      tr.append(th);
      row.cells.forEach((text, i) => {
        const td = tr.insertCell();
        td.textContent = text || '—';
        if (!text) td.className = 'empty';
        else if (row.best.includes(i)) td.className = 'best';
        if (row.label === 'Notas') td.className += ' note';
      });
    }
    host.replaceChildren(table);
  }
  byId<HTMLDialogElement>('compareDialog').showModal();
}
