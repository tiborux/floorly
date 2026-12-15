// The "Mi piso" tab of the catalog panel: the catalog pieces already placed, room by room (select one or take it out), and
// the saved versions of the furnishing (save the current one, bring an older one back, delete it).
import type { CatalogItem, Placed } from '../../types';
import { catalogItem } from '../../furniture/index';
import { listVersions, saveVersion, deleteVersion } from '../../plans/versions';
import type { EditSession } from './session';
import type { FurnitureTool } from './furnitureTool';

const ALL = 'all';
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, string> = {}, kids: (Node | string)[] = []): HTMLElementTagNameMap[K] => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k === 'class' ? (n.className = v) : n.setAttribute(k, v);
  n.append(...kids);
  return n;
};
const when = (iso: string) => new Date(iso).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export function createMineTab(s: EditSession, furn: FurnitureTool) {
  /** Which room's pieces are listed: a room id, or ALL. `null` until the user picks one (then it follows the room you are in). */
  let chosen: string | null = null;
  const view = el('div', { class: 'catalog-view mine-view' });
  const roomSelect = el('select', { 'aria-label': 'Habitación' });
  const list = el('div', { class: 'catalog-list' });
  const versions = el('div', { class: 'catalog-list' });
  const nameInput = el('input', { type: 'text', placeholder: 'Nombre de la versión (opcional)', 'aria-label': 'Nombre de la versión', maxlength: '40' });
  const saveBtn = el('button', { type: 'button', class: 'mine-save' }, ['Guardar versión']);
  view.append(roomSelect, list, el('strong', { class: 'mine-title' }, ['Versiones']), el('div', { class: 'mine-new' }, [nameInput, saveBtn]), versions);

  /** Skips the redraw when nothing it shows has changed (it is asked after every edit, and while dragging). */
  let drawn = '';

  const roomOf = (p: Placed) => s.viewer.roomAt(p.x, p.y);
  const currentRoom = () => (chosen ?? String(s.viewer.st.currentRoom));

  function pieces() {
    const all = s.planNow()?.furniture ?? [];
    const out: { i: number; it: Placed; def: CatalogItem }[] = [];
    all.forEach((it, i) => {
      if (it.type !== 'catalog') return;
      const def = catalogItem(it.item);
      if (def) out.push({ i, it, def });
    });
    return out;
  }

  function refresh() {
    if (!s.active || !s.viewer.plan) return;
    const plan = s.viewer.plan;
    const room = currentRoom();
    const vers = listVersions(s.viewer.planId);
    const mine = pieces().filter((p) => room === ALL || String(roomOf(p.it)) === room);
    const signature = JSON.stringify([room, mine.map((p) => [p.i, p.it.item, p.it.x, p.it.y, p.it.rot, p.it.flip]), s.fsel, vers.map((v) => v.id), plan.rooms.map((r) => r.name)]);
    if (signature === drawn) return;
    drawn = signature;

    roomSelect.replaceChildren(
      el('option', { value: ALL }, ['Todo el piso']),
      ...plan.rooms.map((r) => el('option', { value: String(r.id) }, [r.name])),
    );
    roomSelect.value = room;

    list.replaceChildren(
      ...(mine.length
        ? mine.map(({ i, it, def }) => {
            const swatch = el('span', { class: 'catalog-swatch' });
            swatch.style.background = def.color;
            swatch.style.aspectRatio = `${def.w} / ${def.d}`;
            const where = room === ALL ? ` · ${s.viewer.rooms.get(roomOf(it))?.name ?? 'fuera'}` : '';
            const pick = el('button', { type: 'button', class: i === s.fsel ? "catalog-add on" : "catalog-add", title: 'Seleccionar en el plano' }, [
              swatch,
              el('span', { class: 'catalog-name' }, [def.name]),
              el('span', { class: 'catalog-dims' }, [`${def.w} × ${def.d} × ${def.h} cm${where}`]),
            ]);
            pick.onclick = () => furn.selectFurn(i);
            const del = el('button', { type: 'button', class: 'catalog-link', title: `Quitar ${def.name}`, 'aria-label': `Quitar ${def.name}` }, ['×']);
            del.onclick = () => { s.fsel = i; furn.remove(); };
            return el('div', { class: 'catalog-card' }, [pick, del]);
          })
        : [el('p', { class: 'catalog-empty' }, [room === ALL ? 'Aún no has colocado muebles. Elige uno en «Catálogo».' : 'No hay muebles del catálogo en esta habitación.'])]),
    );

    versions.replaceChildren(
      ...(vers.length
        ? vers.map((v) => {
            const count = v.furniture.filter((f) => f.type === 'catalog').length;
            const load = el('button', { type: 'button', class: 'catalog-add plain', title: 'Volver a esta versión (se puede deshacer)' }, [
              el('span', { class: 'catalog-name' }, [v.name]),
              el('span', { class: 'catalog-dims' }, [`${when(v.savedAt)} · ${count} ${count === 1 ? 'pieza' : 'piezas'}`]),
            ]);
            load.onclick = () => {
              const next = structuredClone(s.edited());
              next.furniture = structuredClone(v.furniture);
              s.commit(next);
            };
            const del = el('button', { type: 'button', class: 'catalog-link', title: `Borrar «${v.name}»`, 'aria-label': `Borrar la versión ${v.name}` }, ['×']);
            del.onclick = () => { deleteVersion(s.viewer.planId, v.id); drawn = ''; refresh(); };
            return el('div', { class: 'catalog-card' }, [load, del]);
          })
        : [el('p', { class: 'catalog-empty' }, ['Guarda el amueblado actual para poder volver a él o probar otras ideas.'])]),
    );
  }

  roomSelect.onchange = () => { chosen = roomSelect.value; drawn = ''; refresh(); };
  saveBtn.onclick = () => {
    saveVersion(s.viewer.planId, nameInput.value, s.edited().furniture ?? []);
    nameInput.value = '';
    drawn = '';
    refresh();
  };
  nameInput.onkeydown = (e) => { if (e.key === 'Enter') saveBtn.click(); e.stopPropagation(); }; // typing a name must not trigger editor shortcuts

  return { view, refresh, /** Forget the picked room: follow the room you are in again. */ reset() { chosen = null; drawn = ''; } };
}
