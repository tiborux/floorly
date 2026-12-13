// @ts-check
// "Nuevo plano…" dialog: generates a blank rectangular dwelling from its size, or imports an exported plan.json.
import { allPlans } from '../plans/index.js';
import { traceImage } from '../engine/trace.js';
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

    $('newPlanForm').addEventListener('submit', async (/** @type {Event} */ e) => {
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
    /** @type {File | null} */ let picture = null;
    const step = (/** @type {'form' | 'trace'} */ name) => {
      $('newPlanForm').hidden = name !== 'form';
      $('traceForm').hidden = name !== 'trace';
    };
    $('npImage').onclick = () => $('npImageFile').click();
    $('npImageFile').onchange = (/** @type {Event & {target: any}} */ e) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      picture = file;
      if ($('tracePreview').src) URL.revokeObjectURL($('tracePreview').src);
      $('tracePreview').src = URL.createObjectURL(file);
      $('traceError').textContent = '';
      $('traceW').value = '';
      points = [];
      drawPoints();
      step('trace');
    };
    // scale calibration: two points on the picture, as fractions of its displayed size
    /** @type {{x: number, y: number}[]} */ let points = [];
    const svg = (/** @type {string} */ tag, /** @type {Record<string, number>} */ attrs) => {
      const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
      return el;
    };
    const renderMarks = () => {
      const r = $('tracePreview').getBoundingClientRect();
      const [a, b] = points;
      $('traceMarks').replaceChildren(
        ...(b ? [svg('line', { x1: a.x * r.width, y1: a.y * r.height, x2: b.x * r.width, y2: b.y * r.height })] : []),
        ...points.map((p) => svg('circle', { cx: p.x * r.width, cy: p.y * r.height, r: 5 })),
      );
    };
    new ResizeObserver(renderMarks).observe($('tracePreview')); // the points are stored as fractions, so a resize or rotation only redraws them
    const drawPoints = () => {
      renderMarks();
      $('traceCal').hidden = points.length < 2;
      $('traceWLabel').hidden = points.length === 2;
      $('traceHint').textContent = points.length === 0 ? 'Para fijar la escala, pulsa dos puntos de una medida que conozcas (una cota del plano, una puerta de 80 cm…).'
        : points.length === 1 ? 'Ahora pulsa el otro extremo de esa medida.' : 'Escribe cuánto mide esa distancia en la realidad.';
      if (points.length === 2) $('traceDist').focus();
    };
    $('traceStage').addEventListener('pointerdown', (/** @type {PointerEvent} */ e) => {
      const r = $('tracePreview').getBoundingClientRect();
      const p = { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
      points = points.length >= 2 ? [p] : [...points, p];
      drawPoints();
    });
    $('traceClear').onclick = () => { points = []; $('traceDist').value = ''; drawPoints(); };
    $('tracePreview').onload = drawPoints;
    $('traceCancel').onclick = () => step('form');
    $('traceForm').addEventListener('submit', async (/** @type {Event} */ e) => {
      e.preventDefault();
      const widthM = Number($('traceW').value);
      const distM = Number($('traceDist').value);
      if (!picture) return;
      const calibrated = points.length === 2;
      if (calibrated && !(distM > 0.1 && distM <= 30)) return void ($('traceError').textContent = 'Escribe la distancia real entre los dos puntos, entre 0,1 y 30 m.');
      if (!calibrated && !(widthM >= 2 && widthM <= 30)) return void ($('traceError').textContent = 'Fija la escala pulsando dos puntos de una medida conocida, o pon el ancho total (2–30 m).');
      const title = $('npName').value.trim() || picture.name.replace(/\.[^.]+$/, '');
      $('traceError').textContent = 'Trazando el plano…';
      try {
        const image = await readGray(picture);
        $('traceError').textContent = 'Leyendo los nombres de las estancias…';
        const words = await readWords(picture, image.scale);
        $('traceError').textContent = 'Trazando el plano…';
        let cmPerPx;
        if (calibrated) {
          const px = Math.hypot((points[1].x - points[0].x) * image.width, (points[1].y - points[0].y) * image.height);
          if (px < 8) throw new Error('Los dos puntos están demasiado juntos: sepáralos para medir mejor.');
          cmPerPx = (distM * 100) / px;
        }
        const raw = traceImage(image, { widthM, cmPerPx, title, words });
        raw.id = freshId(title, ids());
        dlg.close();
        await viewer.createPlan(raw);
      } catch (err) {
        $('traceError').textContent = err instanceof Error ? err.message : 'No se pudo trazar la imagen.';
      }
    });
    $('npFile').onchange = async (/** @type {Event & {target: any}} */ e) => {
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
  $('newPlanForm').hidden = false;
  $('traceForm').hidden = true;
  $('npError').textContent = '';
  $('npRestore').hidden = !hiddenPlans().length;
  dlg.showModal();
  $('npName').select();
}

/** Decodes an image into grey pixels (transparent areas count as white). */
async function readGray(/** @type {File} */ file) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 2600 / Math.max(bmp.width, bmp.height));
  const width = Math.round(bmp.width * k), height = Math.round(bmp.height * k);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const c = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d', { willReadFrequently: true }));
  c.fillStyle = '#fff';
  c.fillRect(0, 0, width, height);
  c.drawImage(bmp, 0, 0, width, height);
  const px = c.getImageData(0, 0, width, height).data;
  const gray = new Uint8Array(width * height);
  for (let i = 0; i < gray.length; i++) gray[i] = (px[i * 4] * 0.3 + px[i * 4 + 1] * 0.59 + px[i * 4 + 2] * 0.11) | 0;
  return { gray, width, height, scale: k };
}

/**
 * Reads the text of the picture (room names, areas) with OCR, in the coordinates of the traced image.
 * The OCR engine and its Spanish language data are downloaded on first use; if that fails the plan is traced without names.
 */
async function readWords(/** @type {File} */ file, /** @type {number} */ scale) {
  try {
    const { createWorker } = await import('tesseract.js');
    const worker = await createWorker('spa');
    try {
      const { data } = await worker.recognize(file, {}, { blocks: true });
      /** @type {{text: string, x0: number, y0: number, x1: number, y1: number}[]} */ const words = [];
      for (const b of data.blocks ?? []) for (const p of b.paragraphs) for (const l of p.lines) for (const w of l.words) {
        words.push({ text: w.text, x0: w.bbox.x0 * scale, y0: w.bbox.y0 * scale, x1: w.bbox.x1 * scale, y1: w.bbox.y1 * scale });
      }
      return words;
    } finally {
      await worker.terminate();
    }
  } catch (err) {
    console.warn('OCR no disponible, se traza sin nombres', err);
    return [];
  }
}
