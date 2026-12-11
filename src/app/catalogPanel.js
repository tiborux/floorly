// @ts-check
// Side panel listing the furniture catalog: search box, category chips and a card per piece.
import { CATALOG, CATALOG_NOTE, CATEGORIES } from '../furniture/index.js';

const el = (/** @type {string} */ tag, /** @type {Record<string, string>} */ props = {}, /** @type {(Node | string)[]} */ kids = []) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k === 'class' ? (n.className = v) : n.setAttribute(k, v);
  n.append(...kids);
  return n;
};

/**
 * @param {HTMLElement} root  the (hidden) panel element
 * @param {(def: import('../furniture/index.js').CatalogItem) => void} onPick
 */
export function createCatalogPanel(root, onPick) {
  let cat = '', query = '';
  const search = el('input', { type: 'search', placeholder: 'Buscar: sofá, KALLAX, cama…', 'aria-label': 'Buscar muebles' });
  const chips = el('div', { class: 'catalog-cats' });
  const list = el('div', { class: 'catalog-list' });
  const close = el('button', { class: 'icon-btn', type: 'button', title: 'Cerrar', 'aria-label': 'Cerrar el catálogo' });
  close.textContent = '×';
  root.replaceChildren(
    el('header', {}, [el('strong', {}, ['Muebles']), close]),
    search,
    chips,
    list,
    el('p', { class: 'catalog-note' }, [CATALOG_NOTE]),
  );

  const norm = (/** @type {string} */ s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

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

  search.addEventListener('input', () => { query = /** @type {HTMLInputElement} */ (search).value; drawList(); });
  drawChips();
  drawList();
  return {
    show(/** @type {boolean} */ on) { root.hidden = !on; },
    get open() { return !root.hidden; },
    onClose(/** @type {() => void} */ fn) { close.onclick = fn; },
  };
}
