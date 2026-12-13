// DOM side of the viewer: header, footer, info panel and the floating furniture actions.
import { ctx } from '../../engine/ctx';
import { planAreas } from '../../engine/plan';
import { NEW_PLAN, isCustom } from '../../plans/custom';
import { allPlans } from '../../plans/index';
import { PREFIX, store } from '../../plans/storage';
import { openNewPlanDialog } from './newPlan';
import { refreshFicha } from './ficha';
import { createPlanPicker } from './planPicker';
import type { Viewer } from '../viewer/viewer';
import type { Plan, PlanModule, Room } from '../../types';
import type { PlanListEntry } from '../../types/viewer';
import { $ } from './dom';

/** DOM lookup; the ids are all defined in index.html, so the element is assumed to exist. */

/** Toggle-button state: highlighted when on, with a matching tooltip. */
function setOn(el: HTMLElement, on: boolean, title: string) {
  el.classList.toggle('on', on);
  el.title = title;
  el.setAttribute('aria-pressed', String(on));
}

/** What the trash button does for the open plan. */
function deleteLabel(viewer: Viewer) {
  if (isCustom(viewer.planId)) return 'Borrar este plano';
  return viewer.hasSavedChanges() ? 'Descartar mis cambios y volver al plano original' : 'Quitar este plano de la lista (se puede restaurar desde «Nuevo plano»)';
}

export function createHud(viewer: Viewer) {
  const st = viewer.st;
  let actionButtons = new Map<string, HTMLButtonElement>();

  // ---- one-time bindings
  $('room').onchange = (e) => viewer.go(+(e.target as HTMLSelectElement).value);
  $('modeWalk').onclick = () => { if (st.aerial) viewer.toggleAerial(); };
  $('modePlan').onclick = () => { if (!st.aerial) viewer.toggleAerial(); };
  $('night').onclick = () => {
    st.night = !st.night;
    st.lampsOn = st.night;
    viewer.refreshLighting();
  };
  $('edit').onclick = () => viewer.editor.toggle();
  // phones: the toolbar is one button that spreads the bar out (and folds it again when the plan is touched)
  const toolbar = document.querySelector<HTMLElement>('.toolbar')!;
  const foldToolbar = (open: boolean) => {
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
  $('exposure').oninput = (e) => {
    viewer.renderer.toneMappingExposure = Number((e.target as HTMLInputElement).value) / 100;
    $('exposureValue').value = viewer.renderer.toneMappingExposure.toFixed(2).replace('.', ',');
  };
  $('fov').oninput = (e) => {
    viewer.camera.fov = +(e.target as HTMLInputElement).value;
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
  const toggleSettings = (open = !!settings.hidden) => {
    settings.hidden = !open;
    $('settingsBtn').classList.toggle('on', open);
    $('settingsBtn').setAttribute('aria-expanded', String(open));
  };
  $('settingsBtn').onclick = () => toggleSettings();
  document.addEventListener('pointerdown', (e) => {
    if (!settings.hidden && !settings.contains(e.target as Node) && !$('settingsBtn').contains(e.target as Node)) toggleSettings(false);
  });
  window.addEventListener('keydown', (e) => e.key === 'Escape' && toggleSettings(false));

  // the controls hint fades after a few seconds or on the first interaction
  const hint = $('hint');
  const hideHint = () => hint.classList.add('hide');
  setTimeout(hideHint, 9000);
  window.addEventListener('keydown', hideHint, { once: true });
  $('stage').addEventListener('pointerdown', hideHint, { once: true });
  $('quality').onchange = () => viewer.applyQuality();
  // liquid glass costs a full-screen pass per frame: on by default with a mouse, off by default on a phone (it can be switched on)
  $('glass').value = store.get(PREFIX + 'glass') ?? (document.body.classList.contains('touch-mode') ? 'off' : 'on');
  $('glass').onchange = () => {
    store.set(PREFIX + 'glass', $('glass').value);
    viewer.applyQuality();
  };
  $('detail').onchange = (e) => viewer.setDetail((e.target as HTMLSelectElement).value);
  $('plan').onchange = (e) => {
    const select = e.target as HTMLSelectElement;
    if (select.value === NEW_PLAN) {
      select.value = viewer.planId; // the entry is an action, not a plan
      openNewPlanDialog(viewer);
    } else viewer.open(select.value);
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
    if (!confirmBox.hidden && !confirmBox.contains(e.target as Node) && !$('delPlan').contains(e.target as Node)) closeConfirm();
  });

  const hud = {
    showMessage(text: string, error = false) {
      const f = $('fallback');
      f.textContent = text;
      f.style.display = text ? 'block' : 'none';
      f.dataset.error = error ? '1' : '';
    },
    setPlanList(plans: PlanListEntry[]) {
      $('plan').replaceChildren(...plans.map((p) => new Option(p.title, p.id)), new Option('＋ Nuevo plano…', NEW_PLAN));
      picker.refresh();
    },
    /** The trash button: delete (own plans) or discard edits (shipped plans that have saved edits). */
    updateDeleteButton(planId: string) {
      const b = $('delPlan');
      b.hidden = !(isCustom(planId) || viewer.hasSavedChanges() || allPlans().length > 1);
      $('restorePlan').hidden = isCustom(planId) || !viewer.hasSavedChanges();
      b.title = deleteLabel(viewer);
      b.setAttribute('aria-label', b.title);
    },
    /** Called every time a plan has been (re)built. */
    setPlan(plan: Plan, plug: PlanModule, planId: string) {
      $('plan').value = planId;
      picker.refresh();
      hud.updateDeleteButton(planId);
      document.title = `${plan.title ?? plan.id} · Floorly`;
      refreshFicha(planId);
      $('subtitle').textContent = plan.subtitle ?? '';
      $('planInfoTitle').textContent = plan.infoTitle ?? 'Medidas de referencia';
      $('planInfoLines').replaceChildren(...plan.info.flatMap((line, i) => (i ? [document.createElement('br'), line] : [line])));
      const a = planAreas(plan), fmt = (n: number) => n.toFixed(1).replace('.', ',') + ' m²';
      const rows: [string, string, boolean][] = [];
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
    },
    setRoomText(room: Room) {
      $('room').value = String(room.id);
      $('dimInfo').textContent = room.description || room.name;
    },
    updateEmptyButton(on: boolean) {
      setOn($('empty'), on, on ? 'Amueblar de nuevo' : 'Vaciar la casa');
    },
    updateAerialButton() {
      for (const [b, on] of [[$('modeWalk'), !st.aerial], [$('modePlan'), st.aerial]] as const) {
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', String(on));
      }
      document.body.classList.toggle('is-aerial', st.aerial); // each mode shows only its own tools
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
      const all = st.aerial; // by eye level only the actions of the room you are in; the aerial view lists them all
      for (const a of plan.actions) {
        const b = actionButtons.get(a.id)!, on = !!plug.actions[a.id]?.active();
        b.classList.toggle('show', !ctx.empty && (all || st.currentRoom === a.room));
        b.textContent = on ? a.labels.on : a.labels.off;
        b.classList.toggle('active', on);
        b.setAttribute('aria-pressed', String(on));
      }
    },
    setStats(text: string) {
      $('qualityStatus').textContent = text;
    },
    get quality() {
      return $('quality').value;
    },
    /** The liquid glass look is switched on. */
    get glass() {
      return $('glass').value === 'on';
    },
    get detail() {
      return $('detail').value;
    },
    set detail(v: string) {
      $('detail').value = v;
    },
  };
  return hud;
}
