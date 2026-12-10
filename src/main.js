// Viewer bootstrap: loads a plan, builds the scene, wires the UI and runs the render loop.
import './styles.css';
import * as T from 'three';
import { scene, upper, exterior, walls, obs, configure, S, P } from './engine/ctx.js';
import { initMaterials, initEnvironment } from './engine/materials.js';
import { normalizePlan, makeRoomAt } from './engine/plan.js';
import { buildArchitecture } from './engine/architecture.js';
import { buildFurniture } from './engine/furnish.js';
import { makePass } from './engine/collision.js';
import { createLighting } from './engine/lighting.js';
import { touchInput, touchLabels } from './engine/touch.js';
import { plans, loadPlan, DEFAULT_PLAN } from './plans/index.js';

const $ = (id) => document.getElementById(id);
const clamp = T.MathUtils.clamp;

window.addEventListener('error', (e) => {
  const f = $('fallback');
  f.style.display = 'block';
  f.textContent = 'No se pudo iniciar el visor 3D: ' + (e.message || 'comprueba la conexión y abre el archivo en Chrome o Safari.');
});

async function main() {
  const planId = new URLSearchParams(location.search).get('plan') ?? DEFAULT_PLAN;

  // ---- renderer / camera
  const renderer = new T.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.25));
  Object.assign(renderer.domElement.style, { position: 'absolute', inset: '0', zIndex: '1' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  renderer.outputColorSpace = T.SRGBColorSpace;
  $('stage').prepend(renderer.domElement);
  const camera = new T.PerspectiveCamera(65, 1, 0.045, 100);
  scene.background = new T.Color('#c7d7de');

  // ---- plan selector (switching reloads the page: no scene teardown needed)
  for (const p of plans) $('plan').add(new Option(p.title, p.id));
  $('plan').onchange = (e) => { location.search = '?plan=' + e.target.value; };

  $('fallback').textContent = 'Preparando materiales de alta resolución…';
  $('fallback').style.display = 'block';
  await initMaterials(renderer, import.meta.env.BASE_URL);
  initEnvironment(renderer);

  // ---- build the scene
  const loaded = await loadPlan(planId);
  $('plan').value = loaded.id;
  const plan = normalizePlan(loaded.raw);
  configure(plan);
  buildArchitecture(plan);
  const plug = loaded.module?.build({ changed: () => { moveOutIfBlocked(); updateContextActions(); } }) ?? { actions: {} };
  buildFurniture(plan.furniture, plan);
  const lighting = createLighting(plan);
  $('fallback').style.display = 'none';

  const pass = makePass(plan, plug.blocked);
  const roomAt = makeRoomAt(plan);
  const rooms = new Map(plan.rooms.map((r) => [r.id, r]));

  // ---- header / info texts
  document.title = `${plan.title ?? plan.id} · Visor de viviendas`;
  $('title').textContent = plan.title ?? plan.id;
  $('subtitle').textContent = plan.subtitle ?? '';
  $('planInfoTitle').textContent = plan.infoTitle ?? 'Medidas de referencia';
  $('planInfoLines').innerHTML = plan.info.join('<br>');
  for (const r of plan.rooms) $('room').add(new Option(r.name, r.id));

  // ---- state
  let { x, y, yaw } = rooms.get(plan.startRoom).spawn;
  let pitch = -0.07, aerial = false, night = false, lampsOn = false, menuAll = false;
  let currentRoom = plan.startRoom, orbit = 0.45, dist = plan.overview.distance;
  const keys = new Set();
  const u = 1.9 / plan.unitCm; // legacy-unit constants (speed, radii, map strokes) -> plan units
  const [ocx, ocy] = plan.overview.center.map((v) => v * S);

  function setRoomText(id) {
    const r = rooms.get(id);
    $('msg').textContent = r.name;
    $('dimInfo').textContent = r.description || r.name;
  }
  function go(id) {
    currentRoom = id;
    $('room').value = id;
    ({ x, y, yaw } = rooms.get(id).spawn);
    pitch = -0.07;
    aerial = false;
    upper.visible = exterior.visible = true;
    $('air').textContent = 'Vista aérea';
    touchLabels(aerial);
    setRoomText(id);
    updateContextActions();
  }
  function syncActualRoom() {
    if (aerial) return;
    const id = roomAt(x, y);
    if (id !== currentRoom) { currentRoom = id; $('room').value = id; setRoomText(id); updateContextActions(); }
  }
  function moveOutIfBlocked() {
    if (aerial || pass(x, y)) return;
    const [ox, oy] = [x, y];
    for (let r = 5 * u; r <= 85 * u; r += 5 * u)
      for (let i = 0; i < 32; i++) {
        const a = (i * Math.PI) / 16, nx = ox + r * Math.cos(a), ny = oy + r * Math.sin(a);
        if (roomAt(nx, ny) === currentRoom && pass(nx, ny)) { x = nx; y = ny; return; }
      }
  }

  // ---- floating furniture actions, generated from plan.actions
  const buttons = new Map();
  for (const a of plan.actions) {
    const b = document.createElement('button');
    b.type = 'button';
    b.onclick = () => plug.actions[a.id]?.toggle();
    $('contextActions').append(b);
    buttons.set(a.id, b);
  }
  if (!plan.actions.length) $('floatMenu').style.setProperty('display', 'none', 'important');
  function updateContextActions() {
    const all = menuAll || aerial;
    $('floatMenu').textContent = menuAll ? '× Cerrar acciones' : '▦ Acciones';
    $('floatMenu').setAttribute('aria-expanded', String(menuAll));
    for (const a of plan.actions) {
      const b = buttons.get(a.id), on = !!plug.actions[a.id]?.active();
      b.classList.toggle('show', all || currentRoom === a.room);
      b.textContent = on ? a.labels.on : a.labels.off;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    }
  }
  $('floatMenu').onclick = () => { menuAll = !menuAll; updateContextActions(); };

  // ---- header / footer controls
  $('room').onchange = (e) => go(+e.target.value);
  $('air').onclick = () => {
    aerial = !aerial;
    upper.visible = exterior.visible = !aerial;
    $('air').textContent = aerial ? 'Primera persona' : 'Vista aérea';
    $('msg').textContent = aerial ? 'Vista aérea' : rooms.get(currentRoom).name;
    touchLabels(aerial);
    updateContextActions();
  };
  $('night').onclick = () => { night = !night; lampsOn = night; refreshLighting(); };
  $('lamps').onclick = () => { lampsOn = !lampsOn; refreshLighting(); };
  function refreshLighting() {
    lighting.update(night, lampsOn);
    $('night').textContent = night ? 'Modo día' : 'Modo noche';
    $('lamps').textContent = lampsOn ? 'Apagar luces' : 'Encender luces';
  }
  $('exposure').oninput = (e) => {
    renderer.toneMappingExposure = Number(e.target.value) / 100;
    $('exposureValue').value = renderer.toneMappingExposure.toFixed(2).replace('.', ',');
  };
  $('fov').oninput = (e) => { camera.fov = +e.target.value; camera.updateProjectionMatrix(); };
  $('toggleMap').onclick = () => {
    const c = $('map');
    c.style.display = c.style.display === 'none' ? 'block' : 'none';
    $('toggleMap').textContent = c.style.display === 'none' ? 'Mostrar mapa' : 'Ocultar mapa';
  };
  $('full').onclick = async () => {
    const stage = $('stage');
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (document.webkitFullscreenElement) document.webkitExitFullscreen?.();
      else if (stage.requestFullscreen) await stage.requestFullscreen();
      else if (stage.webkitRequestFullscreen) stage.webkitRequestFullscreen();
      else {
        $('mobileSettings').setAttribute('aria-expanded', 'false');
        document.body.classList.remove('settings-open');
        $('mobileSettings').textContent = 'Ajustes';
      }
    } catch (e) { console.warn('Pantalla completa no disponible', e); }
  };

  // ---- keyboard, on-screen pad, pointer look
  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'SELECT' || e.target.tagName === 'INPUT') return;
    keys.add(e.key.toLowerCase());
    if (e.key.startsWith('Arrow')) e.preventDefault();
  });
  window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => keys.clear());
  document.querySelectorAll('[data-k]').forEach((b) => {
    b.onpointerdown = (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); keys.add(b.dataset.k); };
    b.onpointerup = b.onpointercancel = b.onlostpointercapture = () => keys.delete(b.dataset.k);
  });
  let drag;
  const canvas = renderer.domElement;
  canvas.onpointerdown = (e) => {
    if (drag) return;
    drag = [e.clientX, e.clientY, e.pointerId];
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove = (e) => {
    if (!drag || drag[2] !== e.pointerId) return;
    const dx = e.clientX - drag[0], dy = e.clientY - drag[1];
    if (aerial) orbit += dx * 0.008;
    else { yaw -= dx * 0.005; pitch = clamp(pitch - dy * 0.005, -1.1, 1.1); }
    drag = [e.clientX, e.clientY, e.pointerId];
  };
  canvas.onpointerup = canvas.onpointercancel = canvas.onlostpointercapture = (e) => {
    if (drag && drag[2] === e.pointerId) drag = null;
  };
  canvas.addEventListener('wheel', (e) => {
    if (aerial) { e.preventDefault(); dist = clamp(dist + e.deltaY * 0.012, plan.overview.min, plan.overview.max); }
  }, { passive: false });

  // ---- minimap
  const mc = $('map').getContext('2d');
  const bb = plan.bounds, k = Math.min(168 / (bb.maxX - bb.minX), 188 / (bb.maxY - bb.minY));
  function drawMap() {
    mc.clearRect(0, 0, 180, 200);
    mc.save();
    mc.translate(6 - bb.minX * k, 6 - bb.minY * k);
    mc.scale(k, k);
    mc.fillStyle = '#dbc3a2';
    mc.beginPath();
    plan.outline.forEach(([px, py], i) => (i ? mc.lineTo(px, py) : mc.moveTo(px, py)));
    mc.closePath();
    mc.fill();
    mc.strokeStyle = '#67635b';
    mc.lineWidth = 7 * u;
    for (const [a, b, c, d] of walls) { mc.beginPath(); mc.moveTo(a, b); mc.lineTo(c, d); mc.stroke(); }
    mc.fillStyle = '#968a7666';
    for (const [ox, oy, w, d] of obs) if (w > 0 && d > 0) mc.fillRect(ox, oy, w, d);
    plug.drawMap?.(mc);
    if (!aerial) {
      mc.fillStyle = mc.strokeStyle = '#316b9a';
      mc.beginPath(); mc.arc(x, y, 9 * u, 0, Math.PI * 2); mc.fill();
      mc.lineWidth = 5 * u;
      mc.beginPath(); mc.moveTo(x, y); mc.lineTo(x + Math.sin(yaw) * 30 * u, y + Math.cos(yaw) * 30 * u); mc.stroke();
    }
    mc.restore();
  }

  // ---- quality / resize / context loss
  function resize() {
    const w = Math.max(1, $('stage').clientWidth), h = Math.max(1, $('stage').clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  let detailHigh = false;
  function quality() {
    detailHigh = $('quality').value === 'high';
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, detailHigh ? 2 : 1.25));
    const size = Math.min(renderer.capabilities.maxTextureSize, detailHigh ? 4096 : 2048), sun = lighting.sun;
    if (sun.shadow.mapSize.x !== size) { sun.shadow.map?.dispose(); sun.shadow.map = null; sun.shadow.mapSize.set(size, size); }
    renderer.shadowMap.needsUpdate = true;
    resize();
    $('qualityStatus').textContent = 'Materiales HD · ' + (detailHigh ? 'sombras altas' : 'modo compatible');
  }
  $('quality').onchange = quality;
  const notice = $('fallback');
  notice.style.cssText = 'display:none;position:absolute;left:12px;bottom:12px;z-index:5;background:#fffdf5;border-radius:8px;padding:12px;max-width:85%';
  let contextLost = false;
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    contextLost = true;
    notice.textContent = 'Se ha perdido el contexto gráfico. Recarga la página para recuperar el visor.';
    notice.style.display = 'block';
  });
  canvas.addEventListener('webglcontextrestored', () => { contextLost = false; notice.style.display = 'none'; resize(); });
  new ResizeObserver(resize).observe($('stage'));

  // ---- go
  $('room').value = plan.startRoom;
  setRoomText(plan.startRoom);
  touchLabels(aerial);
  updateContextActions();
  refreshLighting();
  quality();
  window.__viewer = { scene, camera, walls, obs, plan, get state() { return { x, y, yaw, aerial }; } };

  let prev = performance.now(), lastStats = 0;
  renderer.setAnimationLoop((now) => {
    const dt = Math.min(0.05, (now - prev) / 1000);
    prev = now;
    if (aerial) {
      const { min, max } = plan.overview;
      orbit += (-touchInput.move.x + touchInput.look.x) * dt * 1.35;
      dist = clamp(dist + (touchInput.move.y + touchInput.look.y) * dt * 6, min, max);
      if (keys.has('a') || keys.has('q')) orbit += dt;
      if (keys.has('d') || keys.has('e')) orbit -= dt;
      if (keys.has('w')) dist = Math.max(min, dist - dt * 6);
      if (keys.has('s')) dist = Math.min(max, dist + dt * 6);
      camera.position.set(ocx + Math.sin(orbit) * dist * 0.45, dist * 0.92, ocy + Math.cos(orbit) * dist * 0.45);
      camera.lookAt(ocx, 0.15, ocy);
    } else {
      yaw -= touchInput.look.x * dt * 1.85;
      pitch = clamp(pitch - touchInput.look.y * dt * 1.25, -1.1, 1.1);
      if (keys.has('q') || keys.has('arrowleft')) yaw += dt * 1.65;
      if (keys.has('e') || keys.has('arrowright')) yaw -= dt * 1.65;
      const f = (keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 1 : 0) - touchInput.move.y;
      const r = (keys.has('d') ? 1 : 0) - (keys.has('a') ? 1 : 0) + touchInput.move.x;
      const v = (65 * u * dt) / Math.max(1, Math.hypot(f, r));
      const dx = (Math.sin(yaw) * f - Math.cos(yaw) * r) * v, dy = (Math.cos(yaw) * f + Math.sin(yaw) * r) * v;
      if (pass(x + dx, y)) x += dx;
      if (pass(x, y + dy)) y += dy;
      syncActualRoom();
      camera.position.copy(P(x, y, 1.65));
      camera.lookAt(camera.position.clone().add(new T.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))));
    }
    if (!contextLost) {
      try {
        renderer.setRenderTarget(null);
        renderer.setScissorTest(false);
        renderer.setViewport(0, 0, $('stage').clientWidth, $('stage').clientHeight);
        renderer.render(scene, camera);
        if (now - lastStats > 1500) {
          lastStats = now;
          $('qualityStatus').textContent = (detailHigh ? 'Alta' : 'Normal') + ' · ' + renderer.info.render.triangles.toLocaleString('es-ES') + ' triángulos/frame';
        }
      } catch (e) {
        notice.textContent = 'Error de renderizado: ' + (e.message || e);
        notice.style.display = 'block';
        console.error(e);
      }
    }
    drawMap();
  });
}

main();
