// @ts-check
// "Nuevo plano…" dialog: generates a blank rectangular dwelling from its size, or imports an exported plan.json.
import { allPlans } from '../plans/index.js';
import { blankPlan, checkPlan, freshId, hiddenPlans, restoreHiddenPlans } from '../plans/custom.js';

const $ = /** @type {(id: string) => any} */ ((id) => document.getElementById(id));
let wired = false;

/** @param {import('./viewer.js').Viewer} viewer */
export function openNewPlanDialog(viewer) {
  const dlg = /** @type {HTMLDialogElement} */ ($('newPlanDialog'));
  if (!wired) {
    wired = true;
    const fail = (/** @type {string} */ msg) => { $('npError').textContent = msg; };
    const ids = () => allPlans().map((p) => p.id);

    $('newPlanForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const title = $('npName').value.trim() || 'Mi casa';
      const width = Number($('npW').value) * 100, depth = Number($('npD').value) * 100;
      if (!(width >= 200 && width <= 3000 && depth >= 200 && depth <= 3000)) return fail('El ancho y el fondo deben estar entre 2 y 30 m.');
      dlg.close();
      await viewer.createPlan(blankPlan({ id: freshId(title, ids()), title, width, depth }));
    });

    $('npRestore').onclick = () => {
      restoreHiddenPlans();
      viewer.hud.setPlanList(allPlans());
      viewer.hud.updateDeleteButton(viewer.planId);
      dlg.close();
    };
    $('npCancel').onclick = () => dlg.close();
    $('npImport').onclick = () => $('npFile').click();
    $('npFile').onchange = async (e) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      try {
        const raw = JSON.parse(await file.text());
        const problem = checkPlan(raw);
        if (problem) return fail(problem);
        raw.title = raw.title ?? file.name.replace(/\.json$/i, '');
        raw.id = freshId(String(raw.title), ids());
        raw.schemaVersion ??= 1;
        dlg.close();
        await viewer.createPlan(raw);
      } catch {
        fail('No se pudo leer el archivo: no es un JSON válido.');
      }
    };
  }
  $('npError').textContent = '';
  $('npRestore').hidden = !hiddenPlans().length;
  dlg.showModal();
  $('npName').select();
}
