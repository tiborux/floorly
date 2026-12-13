// @ts-check
// DOM side of the viewer: header, footer, info panel and the floating furniture actions.
import { ctx } from '../engine/ctx.js';
import { planAreas } from '../engine/plan.js';
import { NEW_PLAN, isCustom } from '../plans/custom.js';
import { allPlans } from '../plans/index.js';
import { openNewPlanDialog } from './newPlan.js';
import { refreshFicha } from './ficha.js';
import { createPlanPicker } from './planPicker.js';
/** DOM lookup; the ids are all defined in index.html, so the element type is deliberately loose. */
const $ = /** @type {(id: string) => any} */ ((id) => document.getElementById(id));

/** Toggle-button state: highlighted when on, with a matching tooltip. */
/**
 * @param {HTMLElement} el
 * @param {boolean} on
 * @param {string} title
 */
function setOn(el, on, title) {
  el.classList.toggle('on', on);
  el.title = title;
  el.setAttribute('aria-pressed', String(on));
}

/**
 * What the trash button does for the open plan.
 * @param {import('./viewer.js').Viewer} viewer
 */
function deleteLabel(viewer) {
  if (isCustom(viewer.planId)) return 'Borrar este plano';
  return viewer.hasSavedChanges() ? 'Descartar mis cambios y volver al plano original' : 'Quitar este plano de la lista (se puede restaurar desde «Nuevo plano»)';
}

/** @param {import('./viewer.js').Viewer} viewer */
export function createHud(viewer) {
  const st = viewer.st;
  let actionButtons = new Map();

  // ---- one-time bindings
  $('room').onchange = (/** @type {Event & {target: HTMLSelectElement}} */ e) => viewer.go(+e.target.value);
  $('air').onclick = () => viewer.toggleAerial();
  $('night').onclick = () => {
    st.night = !st.night;
    st.lampsOn = st.night;
    viewer.refreshLighting();
  };
  $('edit').onclick = () => viewer.editor.toggle();
  // phones: the toolbar is one button that spreads the bar out (and folds it again when the plan is touched)
  const toolbar = /** @type {HTMLElement} */ (document.querySelector('.toolbar'));
  const foldToolbar = (/** @type {boolean} */ open) => {
    toolbar.classList.toggle('expanded', open);
    $('moreBtn').setAttribute('aria-expanded', String(open));
    $('moreBtn').title = open ? 'Cerrar el menú' : 'Menú';
    $('moreBtn').classList.toggle('on', open);
  };
  $('moreBtn').onclick = () => foldToolbar($('moreBtn').getAttribute('aria-expanded') !== 'true');
  viewer.renderer.domElement.addEventListener('pointerdown', () => { if (toolbar.classList.contains('expanded')) foldToolbar(false); }, true);
  $('empty').onclick = () => viewer.setEmpty(!ctx.empty);
  $('lamps').onclick = () => {
    if (!st.night) return; // by day every light stays off
    st.lampsOn = !st.lampsOn;
    viewer.refreshLighting();
  };
  $('exposure').oninput = (/** @type {Event & {target: HTMLInputElement}} */ e) => {
    viewer.renderer.toneMappingExposure = Number(e.target.value) / 100;
    $('exposureValue').value = viewer.renderer.toneMappingExposure.toFixed(2).replace('.', ',');
  };
  $('fov').oninput = (/** @type {Event & {target: HTMLInputElement}} */ e) => {
    viewer.camera.fov = +e.target.value;
    viewer.camera.updateProjectionMatrix();
  };
  $('toggleMap').onclick = () => {
    const c = $('map');
    const show = c.style.display === 'none';
    c.style.display = show ? 'block' : 'none';
    setOn($('toggleMap'), show, show ? 'Ocultar mapa' : 'Mostrar mapa');
  };

  // settings popover: closes on outside click or Escape
  const settings = $('settings');
  const toggleSettings = (open = settings.hidden) => {
    settings.hidden = !open;
    $('settingsBtn').classList.toggle('on', open);
    $('settingsBtn').setAttribute('aria-expanded', String(open));
  };
  $('settingsBtn').onclick = () => toggleSettings();
  document.addEventListener('pointerdown', (e) => {
    if (!settings.hidden && !settings.contains(/** @type {Node} */ (e.target)) && !$('settingsBtn').contains(/** @type {Node} */ (e.target))) toggleSettings(false);
  });
  window.addEventListener('keydown', (e) => e.key === 'Escape' && toggleSettings(false));

  // the controls hint fades after a few seconds or on the first interaction
  const hint = $('hint');
  const hideHint = () => hint.classList.add('hide');
  setTimeout(hideHint, 9000);
  window.addEventListener('keydown', hideHint, { once: true });
  $('stage').addEventListener('pointerdown', hideHint, { once: true });
  $('floatMenu').onclick = () => {
    st.menuAll = !st.menuAll;
    hud.updateActions();
  };
  $('quality').onchange = () => viewer.applyQuality();
  $('detail').onchange = (/** @type {Event & {target: HTMLSelectElement}} */ e) => viewer.setDetail(e.target.value);
  $('plan').onchange = (/** @type {Event & {target: HTMLSelectElement}} */ e) => {
    if (e.target.value === NEW_PLAN) {
      e.target.value = viewer.planId; // the entry is an action, not a plan
      openNewPlanDialog(viewer);
    } else viewer.open(e.target.value);
  };
  const picker = createPlanPicker({
    select: $('plan'), button: $('planBtn'), menu: $('planMenu'),
    actions: () => (!$('delPlan').hidden ? [{ label: $('restorePlan').hidden ? deleteLabel(viewer) : 'Descartar mis cambios y volver al original', run: () => $('delPlan').click() }] : []),
  });
  // The trash button opens a small confirmation instead of acting right away.
  const confirmBox = $('delConfirm');
  const closeConfirm = () => { confirmBox.hidden = true; };
  $('delPlan').onclick = () => {
    if (!confirmBox.hidden) return closeConfirm();
    const own = isCustom(viewer.planId), changes = !own && viewer.hasSavedChanges();
    const title = viewer.plan?.title ?? viewer.planId;
    $('delText').textContent = own ? `¿Borrar «${title}»? No se puede deshacer.`
      : changes ? `¿Descartar tus cambios en «${title}» y volver al original?`
      : `¿Quitar «${title}» de la lista? Podrás restaurarlo desde «Nuevo plano».`;
    $('delYes').textContent = own ? 'Borrar' : changes ? 'Descartar' : 'Quitar';
    confirmBox.hidden = false;
    $('delYes').focus();
  };
  $('restorePlan').onclick = () => $('delPlan').click(); // same confirmation: «¿Descartar tus cambios…?»
  $('delNo').onclick = closeConfirm;
  $('delYes').onclick = () => {
    closeConfirm();
    if (!isCustom(viewer.planId) && viewer.hasSavedChanges()) {
      viewer.editor.stop(); // its working copy would otherwise bring the edits back
      viewer.discardChanges();
    }
    else viewer.deletePlan();
  };
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeConfirm(); });
  document.addEventListener('pointerdown', (e) => {
    if (!confirmBox.hidden && !confirmBox.contains(/** @type {Node} */ (e.target)) && !$('delPlan').contains(/** @type {Node} */ (e.target))) closeConfirm();
  });
  $('full').onclick = async () => {
    const stage = $('stage');
    try {
      const doc = /** @type {any} */ (document), el = /** @type {any} */ (stage);
      if (doc.fullscreenElement) await doc.exitFullscreen();
      else if (doc.webkitFullscreenElement) doc.webkitExitFullscreen?.();
      else if (el.requestFullscreen) await el.requestFullscreen();
      else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
    } catch (e) {
      console.warn('Pantalla completa no disponible', e);
    }
  };

  const hud = {
    /** @param {string} text @param {boolean} [error] */
    showMessage(text, error = false) {
      const f = $('fallback');
      f.textContent = text;
      f.style.display = text ? 'block' : 'none';
      f.dataset.error = error ? '1' : '';
    },
    /** @param {{id: string, title: string}[]} plans */
    setPlanList(plans) {
      $('plan').replaceChildren(...plans.map((p) => new Option(p.title, p.id)), new Option('＋ Nuevo plano…', NEW_PLAN));
      picker.refresh();
    },
    /** The trash button: delete (own plans) or discard edits (shipped plans that have saved edits). */
    /** @param {string} planId */
    updateDeleteButton(planId) {
      const b = $('delPlan');
      b.hidden = !(isCustom(planId) || viewer.hasSavedChanges() || allPlans().length > 1);
      $('restorePlan').hidden = isCustom(planId) || !viewer.hasSavedChanges();
      b.title = deleteLabel(viewer);
      b.setAttribute('aria-label', b.title);
    },
    /** Called every time a plan has been (re)built. */
    /** @param {import('../engine/types.js').Plan} plan @param {import('../engine/types.js').PlanModule} plug @param {string} planId */
    setPlan(plan, plug, planId) {
      $('plan').value = planId;
      picker.refresh();
      hud.updateDeleteButton(planId);
      document.title = `${plan.title ?? plan.id} · Floorly`;
      refreshFicha(planId);
      $('subtitle').textContent = plan.subtitle ?? '';
      $('planInfoTitle').textContent = plan.infoTitle ?? 'Medidas de referencia';
      $('planInfoLines').replaceChildren(...plan.info.flatMap((line, i) => (i ? [document.createElement('br'), line] : [line])));
      const a = planAreas(plan), fmt = (/** @type {number} */ n) => n.toFixed(1).replace('.', ',') + ' m²';
      /** @type {[string, string, boolean][]} */
      const rows = [];
      if (a.usable != null) rows.push(['Útiles', fmt(a.usable), a.computed.usable]);
      if (a.built != null) rows.push(['Construidos', fmt(a.built), a.computed.built]);
      $('areas').hidden = !rows.length;
      const short = rows.map(([label, value, est]) => `${label} ${est ? '≈ ' : ''}${value}`);
      $('areaInfo').hidden = !short.length;
      $('areaInfo').textContent = short.join(' · ');
      $('areas').replaceChildren(
        ...rows.flatMap(([label, value, est]) => {
          const dt = document.createElement('dt'), dd = document.createElement('dd');
          dt.textContent = label;
          dd.textContent = (est ? '≈ ' : '') + value;
          dd.title = est ? 'Estimado a partir de la geometría del plano' : 'Dato del anuncio';
          return [dt, dd];
        }),
      );
      $('room').replaceChildren(...plan.rooms.map((r) => new Option(r.name, String(r.id))));
      for (const b of actionButtons.values()) b.remove();
      actionButtons = new Map();
      for (const a of plan.actions) {
        const b = document.createElement('button');
        b.type = 'button';
        b.onclick = () => plug.actions[a.id]?.toggle();
        $('contextActions').append(b);
        actionButtons.set(a.id, b);
      }
      $('floatMenu').style.setProperty('display', plan.actions.length ? '' : 'none', plan.actions.length ? '' : 'important');
    },
    /** @param {import('../engine/types.js').Room} room */
    setRoomText(room) {
      $('room').value = room.id;
      $('dimInfo').textContent = room.description || room.name;
    },
    /** @param {boolean} on */
    updateEmptyButton(on) {
      setOn($('empty'), on, on ? 'Amueblar de nuevo' : 'Vaciar la casa');
    },
    updateAerialButton() {
      setOn($('air'), st.aerial, st.aerial ? 'Volver a primera persona' : 'Vista aérea');
      document.body.classList.toggle('is-aerial', st.aerial); // on a phone the map and sticks give way to the plan
    },
    updateLightingLabels() {
      setOn($('night'), st.night, st.night ? 'Modo día' : 'Modo noche');
      if (!st.night) st.lampsOn = false;
      setOn($('lamps'), st.lampsOn, st.night ? (st.lampsOn ? 'Apagar luces' : 'Encender luces') : 'Las luces solo se encienden de noche');
      $('lamps').disabled = !st.night;
    },
    updateActions() {
      const { plan, plug } = viewer;
      if (!plan) return;
      const all = st.menuAll || st.aerial;
      $('floatMenu').style.display = ctx.empty ? 'none' : '';
      $('floatMenu').textContent = st.menuAll ? 'Cerrar acciones' : 'Acciones';
      $('floatMenu').setAttribute('aria-expanded', String(st.menuAll));
      for (const a of plan.actions) {
        const b = actionButtons.get(a.id), on = !!plug.actions[a.id]?.active();
        b.classList.toggle('show', !ctx.empty && (all || st.currentRoom === a.room));
        b.textContent = on ? a.labels.on : a.labels.off;
        b.classList.toggle('active', on);
        b.setAttribute('aria-pressed', String(on));
      }
    },
    /** @param {string} text */
    setStats(text) {
      $('qualityStatus').textContent = text;
    },
    get quality() {
      return $('quality').value;
    },
    get detail() {
      return $('detail').value;
    },
    set detail(v) {
      $('detail').value = v;
    },
  };
  return hud;
}
