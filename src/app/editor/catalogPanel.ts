// Side panel listing the furniture catalog: search box, category chips and a card per piece.
import type { CatalogItem } from '../../types';
import { CATALOG, CATALOG_NOTE, CATEGORIES } from '../../furniture/index';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, string> = {}, kids: (Node | string)[] = []): HTMLElementTagNameMap[K] => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k === 'class' ? (n.className = v) : n.setAttribute(k, v);
  n.append(...kids);
  return n;
};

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
  const catalogView = el('div', { class: 'catalog-view' }, [search, chips, list, el('p', { class: 'catalog-note' }, [CATALOG_NOTE])]);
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
  addView('catalog', 'Catálogo', catalogView);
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

  function drawList() {
    const q = norm(query.trim());
    const shown = CATALOG.filter((i) => (!cat || i.cat === cat) && (!q || norm(`${i.name} ${i.brand} ${i.cat}`).includes(q)));
    list.replaceChildren(
      ...(shown.length
        ? shown.map((i) => {
            const swatch = el('span', { class: 'catalog-swatch' });
            swatch.style.background = i.color;
            swatch.style.aspectRatio = `${i.w} / ${i.d}`;
            const add = el('button', { type: 'button', class: 'catalog-add', title: `Colocar ${i.name} en el plano` }, [
              swatch,
              el('span', { class: 'catalog-name' }, [i.name]),
              el('span', { class: 'catalog-dims' }, [`${i.w} × ${i.d} × ${i.h} cm`]),
            ]);
            add.onclick = () => onPick(i);
            const link = el('a', { href: i.url, target: '_blank', rel: 'noopener noreferrer', title: 'Buscar en la web de IKEA', class: 'catalog-link' }, ['↗']);
            return el('div', { class: 'catalog-card' }, [add, link]);
          })
        : [el('p', { class: 'catalog-empty' }, ['Nada con ese nombre'])]),
    );
  }

  search.addEventListener('input', () => { query = search.value; drawList(); });
  drawChips();
  drawList();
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
    show(on: boolean) { root.hidden = !on; },
    get open() { return !root.hidden; },
    onClose(fn: () => void) { close.onclick = fn; },
  };
}
