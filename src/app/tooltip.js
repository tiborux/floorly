// @ts-check
// Quick tooltips for everything that has a `title`: the browser's own ones take about a second to appear and
// never do on some setups. The title moves into `data-tip` the first time it is hovered (so there is no double
// tooltip); titles that the app sets again later are picked up on the next hover.

const DELAY = 180;

export function initTooltips() {
  const tip = document.createElement('div');
  tip.id = 'tooltip';
  tip.setAttribute('role', 'tooltip');
  tip.setAttribute('popover', 'manual'); // top layer: stays above modal dialogs such as the comparison table
  document.body.append(tip);
  const open = (/** @type {boolean} */ on) => {
    const t = /** @type {any} */ (tip);
    if (typeof t.showPopover !== 'function') { tip.hidden = !on; return; }
    if (on && !tip.matches(':popover-open')) t.showPopover();
    else if (!on && tip.matches(':popover-open')) t.hidePopover();
  };
  open(false);
  /** @type {Element | null} */ let target = null;
  let timer = 0;

  const textOf = (/** @type {Element} */ el) => {
    const t = el.getAttribute('title');
    if (t) { el.setAttribute('data-tip', t); el.removeAttribute('title'); }
    return el.getAttribute('data-tip') ?? '';
  };

  function hide() {
    clearTimeout(timer);
    target = null;
    open(false);
  }

  function show(/** @type {Element} */ el) {
    const text = textOf(el);
    if (!text || !el.isConnected) return;
    tip.textContent = text;
    open(true);
    const r = el.getBoundingClientRect(), t = tip.getBoundingClientRect();
    const x = Math.min(Math.max(8, r.left + r.width / 2 - t.width / 2), innerWidth - t.width - 8);
    const below = r.bottom + 8 + t.height < innerHeight - 8;
    tip.style.left = `${Math.round(x)}px`;
    tip.style.top = `${Math.round(below ? r.bottom + 8 : r.top - 8 - t.height)}px`;
  }

  const find = (/** @type {EventTarget | null} */ n) => (n instanceof Element ? n.closest('[title], [data-tip]') : null);

  document.addEventListener('pointerover', (e) => {
    if (e.pointerType === 'touch') return;
    const el = find(e.target);
    if (el === target) return;
    hide();
    if (!el) return;
    target = el;
    textOf(el); // drop the native title right away
    timer = window.setTimeout(() => target && show(target), DELAY);
  });
  document.addEventListener('pointerout', (e) => { if (!(e.relatedTarget instanceof Node) || !target?.contains(e.relatedTarget)) hide(); });
  document.addEventListener('pointerdown', hide, true);
  document.addEventListener('keydown', hide, true);
  document.addEventListener('scroll', hide, true);
  document.addEventListener('focusin', (e) => {
    const el = find(e.target);
    if (el?.matches(':focus-visible')) { target = el; show(el); }
  });
  document.addEventListener('focusout', hide);
}
