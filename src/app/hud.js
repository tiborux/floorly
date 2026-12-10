// @ts-check
// DOM side of the viewer: header, footer, info panel and the floating furniture actions.
import { ctx } from '../engine/ctx.js';
import { planAreas } from '../engine/plan.js';
import { NEW_PLAN, isCustom } from '../plans/custom.js';
import { openNewPlanDialog } from './newPlan.js';
/** DOM lookup; the ids are all defined in index.html, so the element type is deliberately loose. */
const $ = /** @type {(id: string) => any} */ ((id) => document.getElementById(id));

/** Toggle-button state: highlighted when on, with a matching tooltip. */
function setOn(el, on, title) {
  el.classList.toggle('on', on);
  el.title = title;
  el.setAttribute('aria-pressed', String(on));
}

/** @param {import('./viewer.js').Viewer} viewer */
export function createHud(viewer) {
  const st = viewer.st;
  let actionButtons = new Map();

  // ---- one-time bindings
  $('room').onchange = (e) => viewer.go(+e.target.value);
  $('air').onclick = () => viewer.toggleAerial();
  $('night').onclick = () => {
    st.night = !st.night;
    st.lampsOn = st.night;
    viewer.refreshLighting();
  };
  $('edit').onclick = () => viewer.editor.toggle();
  $('empty').onclick = () => viewer.setEmpty(!ctx.empty);
  $('lamps').onclick = () => {
    if (!st.night) return; // by day every light stays off
    st.lampsOn = !st.lampsOn;
    viewer.refreshLighting();
  };
  $('exposure').oninput = (e) => {
    viewer.renderer.toneMappingExposure = Number(e.target.value) / 100;
    $('exposureValue').value = viewer.renderer.toneMappingExposure.toFixed(2).replace('.', ',');
  };
  $('fov').oninput = (e) => {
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
    if (!settings.hidden && !settings.contains(e.target) && !$('settingsBtn').contains(e.target)) toggleSettings(false);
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
  $('detail').onchange = (e) => viewer.setDetail(e.target.value);
  $('plan').onchange = (e) => {
    if (e.target.value === NEW_PLAN) {
      e.target.value = viewer.planId; // the entry is an action, not a plan
      openNewPlanDialog(viewer);
    } else viewer.open(e.target.value);
  };
  // Two clicks to delete: the first arms the button (red), the second within 3 s deletes the plan.
  let armed = 0;
  $('delPlan').onclick = () => {
    const b = $('delPlan');
    if (!armed) {
      b.classList.add('armed');
      b.title = 'Pulsa otra vez para borrar este plano';
      armed = window.setTimeout(() => { armed = 0; b.classList.remove('armed'); b.title = 'Borrar este plano'; }, 3000);
    } else {
      clearTimeout(armed);
      armed = 0;
      b.classList.remove('armed');
      viewer.deletePlan();
    }
  };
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
    showMessage(text, error = false) {
      const f = $('fallback');
      f.textContent = text;
      f.style.display = text ? 'block' : 'none';
      f.dataset.error = error ? '1' : '';
    },
    setPlanList(plans) {
      $('plan').replaceChildren(...plans.map((p) => new Option(p.title, p.id)), new Option('＋ Nuevo plano…', NEW_PLAN));
    },
    /** Called every time a plan has been (re)built. */
    setPlan(plan, plug, planId) {
      $('plan').value = planId;
      $('delPlan').hidden = !isCustom(planId);
      $('delPlan').classList.remove('armed');
      document.title = `${plan.title ?? plan.id} · Visor de viviendas`;
      $('subtitle').textContent = plan.subtitle ?? '';
      $('planInfoTitle').textContent = plan.infoTitle ?? 'Medidas de referencia';
      $('planInfoLines').innerHTML = plan.info.join('<br>');
      const a = planAreas(plan), fmt = (n) => n.toFixed(1).replace('.', ',') + ' m²';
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
      $('room').replaceChildren(...plan.rooms.map((r) => new Option(r.name, r.id)));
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
    setRoomText(room) {
      $('room').value = room.id;
      $('dimInfo').textContent = room.description || room.name;
    },
    updateEmptyButton(on) {
      setOn($('empty'), on, on ? 'Amueblar de nuevo' : 'Vaciar la casa');
    },
    updateAerialButton() {
      setOn($('air'), st.aerial, st.aerial ? 'Volver a primera persona' : 'Vista aérea');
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
