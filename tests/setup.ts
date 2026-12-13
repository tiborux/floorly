// jsdom has no canvas: give the procedural textures (wallpaper, contact shadows, environment) a do-nothing 2D context.
const noop = () => {};
const gradient = { addColorStop: noop };
const context2d = new Proxy(
  {},
  {
    get: (_, key) => (key === 'createLinearGradient' || key === 'createRadialGradient' ? () => gradient : noop),
    set: () => true,
  },
);
HTMLCanvasElement.prototype.getContext = (() => context2d) as unknown as HTMLCanvasElement['getContext'];
