// Side panel listing the furniture catalog: search box, category chips and a card per piece.
import type { CatalogItem } from '../../types';
import { CATALOG, CATALOG_NOTE, CATEGORIES, catalogItem } from '../../furniture/index';
import { PREFIX, store } from '../../plans/storage';
import { pieceImage } from './thumbnails';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, string> = {}, kids: (Node | string)[] = []): HTMLElementTagNameMap[K] => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k === 'class' ? (n.className = v) : n.setAttribute(k, v);
  n.append(...kids);
  return n;
};

const RECENT_KEY = PREFIX + 'recientes';
const loadRecent = (): string[] => {
  try { return (JSON.parse(store.get(RECENT_KEY) ?? '[]') as string[]).filter((id) => catalogItem(id)); } catch { return []; }
};
/** The series a piece belongs to ("KALLAX 77×77" → "KALLAX"). */
const series = (name: string) => name.split(/\s+/)[0];
const ICON_LINK = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>';

/**
 * @param root the (hidden) panel element
 */
export function createCatalogPanel(root: HTMLElement, onPick: (def: CatalogItem) => void) {
  let cat = '', query = '';
  const search = el('input', { type: 'search', placeholder: 'Buscar: sofá, KALLAX, cama…', 'aria-label': 'Buscar muebles' });
  const chips = el('div', { class: 'catalog-cats' });
  const list = el('div', { class: 'catalog-list' });
  const close = el('button', { class: 'icon-btn', type: 'button', title: 'Cerrar', 'aria-label': 'Cerrar el catálogo' });
  close.textContent = '×';
  const note = el('p', { class: 'catalog-note' }, [CATALOG_NOTE]);
  const catalogView = el('div', { class: 'catalog-view' }, [search, chips, list]);
  // With the editor open the panel has tabs: the catalog plus whatever `addTab` registers (the flat's own furniture and versions).
  const tabs = el('div', { class: 'catalog-tabs', role: 'tablist', hidden: '' });
  const views: { id: string; view: HTMLElement; button: HTMLButtonElement; onShow?: () => void }[] = [];
  root.replaceChildren(el('header', {}, [el('strong', {}, ['Muebles']), close]), tabs, catalogView);

  function select(id: string) {
    for (const v of views) {
      v.view.hidden = v.id !== id;
      v.button.classList.toggle('on', v.id === id);
      v.button.setAttribute('aria-selected', String(v.id === id));
      if (v.id === id) v.onShow?.();
    }
  }
  function addView(id: string, label: string, view: HTMLElement, onShow?: () => void) {
    const button = el('button', { type: 'button', class: 'chip', role: 'tab' }, [label]);
    button.onclick = () => select(id);
    tabs.append(button);
    views.push({ id, view, button, onShow });
  }
  let drawn = false; // `select` runs once below, before the list exists
  addView('catalog', 'Catálogo', catalogView, () => { if (drawn) { drawList(); list.scrollTop = 0; } }); // coming back shows the pieces just used first
  select('catalog');

  const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

  function drawChips() {
    chips.replaceChildren(
      ...[['', 'Todo'], ...CATEGORIES].map(([id, label]) => {
        const b = el('button', { type: 'button', class: id === cat ? 'chip on' : 'chip' }, [label]);
        b.onclick = () => { cat = id; drawChips(); drawList(); };
        return b;
      }),
    );
  }

  // The big picture that follows the mouse over a piece (mice only: a phone has no hover).
  const preview = el('div', { class: 'catalog-preview', hidden: '' });
  const previewImg = el('img', { alt: '' });
  const previewText = el('div', {});
  preview.append(previewImg, previewText);
  document.body.append(preview);
  function showPreview(def: CatalogItem, anchor: HTMLElement) {
    const url = pieceImage(def, 320);
    if (!url) return;
    previewImg.src = url;
    previewText.replaceChildren(el('strong', {}, [def.name]), el('span', {}, [`${def.w} × ${def.d} × ${def.h} cm`]));
    preview.hidden = false;
    const a = anchor.getBoundingClientRect(), p = root.getBoundingClientRect();
    preview.style.left = `${p.right + 8}px`;
    preview.style.top = `${Math.max(8, Math.min(a.top - 20, innerHeight - preview.offsetHeight - 8))}px`;
  }

  // Pictures are drawn when their card scrolls into view, one at a time, so opening the panel never stalls.
  const pending: (() => void)[] = [];
  let pumping = false;
  function pump() {
    if (pumping) return;
    pumping = true;
    const step = () => {
      const job = pending.shift();
      if (job) { job(); requestAnimationFrame(step); } else pumping = false;
    };
    requestAnimationFrame(step);
  }
  const seen = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      seen!.unobserve(e.target);
      const fn = jobs.get(e.target);
      if (fn) { jobs.delete(e.target); pending.push(fn); }
    }
    pump();
  }, { root });
  const jobs = new WeakMap<Element, () => void>();

  function card(i: CatalogItem, label: string) {
    const thumb = el('span', { class: 'piece-thumb' });
    thumb.style.setProperty('--tone', i.color);
    const load = () => {
      const url = pieceImage(i);
      if (!url) return;
      const img = el('img', { alt: '', src: url });
      thumb.replaceChildren(img);
      thumb.classList.add('ready');
    };
    if (seen) { jobs.set(thumb, load); seen.observe(thumb); } else load();
    const add = el('button', { type: 'button', class: 'catalog-add piece', title: `Colocar ${i.name} en el plano` }, [
      thumb,
      el('span', { class: 'catalog-name' }, [label]),
      el('span', { class: 'catalog-dims' }, [`${i.w} × ${i.d} × ${i.h} cm`]),
    ]);
    add.onclick = () => {
      const recent = [i.id, ...loadRecent().filter((id) => id !== i.id)].slice(0, 6);
      store.set(RECENT_KEY, JSON.stringify(recent));
      preview.hidden = true;
      onPick(i);
    };
    if (matchMedia('(hover: hover)').matches) {
      add.addEventListener('pointerenter', () => showPreview(i, add));
      add.addEventListener('pointerleave', () => { preview.hidden = true; });
    }
    if (!i.url) return el('div', { class: 'piece-card' }, [add]);
    const link = el('a', { href: i.url, target: '_blank', rel: 'noopener noreferrer', title: 'Ver en la web de IKEA', 'aria-label': `Ver ${i.name} en la web de IKEA`, class: 'piece-link' });
    link.innerHTML = ICON_LINK;
    return el('div', { class: 'piece-card' }, [add, link]);
  }

  function group(title: string, items: CatalogItem[], label: (i: CatalogItem) => string) {
    return el('section', { class: 'piece-group' }, [el('h3', {}, [title]), el('div', { class: 'piece-grid' }, items.map((i) => card(i, label(i))))]);
  }

  function drawList() {
    const q = norm(query.trim());
    const shown = CATALOG.filter((i) => (!cat || i.cat === cat) && (!q || norm(`${i.name} ${i.brand} ${i.cat}`).includes(q)));
    preview.hidden = true;
    if (!shown.length) {
      list.replaceChildren(el('p', { class: 'catalog-empty' }, ['Nada con ese nombre']));
      return;
    }
    const sections: HTMLElement[] = [];
    const recent = !q && !cat ? loadRecent().map((id) => catalogItem(id)!).filter(Boolean) : [];
    if (recent.length) sections.push(group('Recientes', recent, (i) => i.name));
    // pieces of one series go together under its name (and keep only the size in their own label)
    const bySeries = new Map<string, CatalogItem[]>();
    for (const i of shown) bySeries.set(series(i.name), [...(bySeries.get(series(i.name)) ?? []), i]);
    const singles: CatalogItem[] = [];
    for (const [name, items] of bySeries) {
      if (items.length > 1) sections.push(group(name, items, (i) => { const rest = i.name.slice(name.length).trim(); return !rest || /^(y|de|con)\s/i.test(rest) ? i.name : rest; }));
      else singles.push(items[0]);
    }
    if (singles.length) sections.push(group(sections.length ? 'Otras piezas' : 'Piezas', singles, (i) => i.name));
    list.replaceChildren(...sections, note);
  }

  search.addEventListener('input', () => { query = search.value; drawList(); });
  drawChips();
  drawList();
  drawn = true;
  return {
    /** Adds a tab (its content goes under the tab row). */
    addTab(id: string, label: string, view: HTMLElement, onShow?: () => void) {
      view.hidden = true;
      root.append(view);
      addView(id, label, view, onShow);
    },
    /** Shows or hides the tab row; hiding it goes back to the catalog. */
    setTabs(on: boolean) {
      tabs.hidden = !on;
      if (!on) select('catalog');
    },
    /** The tab being shown. */
    get tab() { return views.find((v) => !v.view.hidden)?.id ?? 'catalog'; },
    select,
    show(on: boolean) { root.hidden = !on; if (!on) preview.hidden = true; },
    get open() { return !root.hidden; },
    onClose(fn: () => void) { close.onclick = fn; },
  };
}
