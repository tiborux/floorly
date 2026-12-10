// Hand-modelled furniture and interactive behaviours for "Puerto Tarna 11".
// This is the legacy imperative part of the original single-file viewer: it is kept as-is so the
// scene is identical, while walls, openings, rooms, lights and the action list now come from plan.json.
import * as T from 'three';
import { ctx, scene, architecture, upper, furniture, exterior, walls, obs, S, H, P, rnd } from '../../engine/ctx.js';
import {
  mesh,
  physicalUV,
  box,
  soft,
  cylinder,
  line,
  tube,
  seam,
  vessel,
  discRing,
  contactShadow,
  pillow,
  textileDrape,
} from '../../engine/primitives.js';
import {
  mat,
  mapsByColor,
  materialMaps,
  white,
  oak,
  beige,
  fabric,
  sage,
  stone,
  metal,
  black,
  ceramic,
  glass,
  glow,
  woodtex,
  veneer,
  clothtex,
  stonetex,
  leathertex,
  metaltex,
  paintBump,
} from '../../engine/materials.js';
import { cabinet, shelf, desk, chair, sofa, plant, pendant } from '../../engine/catalog.js';

/**
 * @param {{changed: () => void}} api  `changed()` must be called after a toggle changes collisions.
 * @returns {{actions: Record<string, {active: () => boolean, toggle: () => void}>,
 *            blocked: (x: number, y: number) => boolean, drawMap: (c: CanvasRenderingContext2D) => void}}
 */
export function build({ changed }) {
  ctx.group = upper;
  box(141, 485, 349, 12, 2.26, 0.29, white);
  ctx.group = furniture;
  // Recibidor, conservando el diseño V12.
  box(559, 570, 46, 3, 0, 2.035, oak, true);
  box(595, 568, 7, 1.4, 1.03, 0.024, metal);
  soft(496, 378, 18, 83, 0.06, 0.81, beige, 0.02, true);
  box(495.5, 377.5, 19, 84, 0.87, 0.035, oak);
  plant(502, 393, 0.91, 4);
  soft(591, 418, 27, 83, 0.33, 0.06, oak, 0.02, true);
  soft(592, 419, 25, 81, 0.39, 0.115, fabric, 0.05);
  for (let xx of [594, 613]) for (let yy of [422, 493]) box(xx, yy, 2, 2, 0, 0.33, oak);
  let mirror = mesh(new T.SphereGeometry(1, 48, 24), mat('#d6d9d7', 0.08, 0.85), 618, 461, 1.38);
  mirror.scale.set(0.018, 0.56, 0.42);
  mirror.name = 'hall-mirror-backup';
  soft(505, 550, 36, 17, 0, 0.83, oak, 0.02, true);
  plant(514, 557, 0.865, 4);
  ctx.group = upper;
  for (let [x, y, w, d] of [
    [495, 363, 125, 10],
    [495, 559, 125, 9],
    [495, 373, 9, 186],
    [611, 373, 9, 186],
  ])
    box(x, y, w, d, 2.4, 0.15, white);
  for (let [x, y, w, d] of [
    [505, 373, 105, 1.2],
    [505, 558, 105, 1.2],
    [504, 374, 1.2, 184],
    [610, 374, 1.2, 184],
  ])
    box(x, y, w, d, 2.48, 0.016, glow);
  ctx.group = furniture;
  pendant(557, 467, 2.38, 11);
  // Dormitorio y despachos.
  // V25 · Despacho Hel: mid-century, books, music and clearable pole practice area.
  let officeChair,
    officeChairObstacle,
    poleGuide,
    office1Desk,
    office1DeskObstacle,
    office1Trundle,
    office1TrundleObstacle;
  {
    const oldSeed = ctx.seed;
    const walnut = mat('#9a6846', 0.63, 0, veneer),
      walnutDark = mat('#68452f', 0.68, 0, veneer),
      oliveWall = mat('#85836a', 0.91),
      oliveTextile = mat('#727b56', 0.96, 0, clothtex),
      rustTextile = mat('#a75b39', 0.94, 0, clothtex),
      linen = mat('#e1d3bb', 0.93, 0, clothtex),
      cognac = mat('#885135', 0.69, 0, leathertex),
      brass = mat('#b28b52', 0.36, 0.65),
      chrome = mat('#d5dbdf', 0.21, 0.86),
      paper = mat('#e0d4bd', 0.94);
    oliveWall.bumpMap = paintBump;
    oliveWall.bumpScale = 0.0006;
    ctx.group = upper;
    box(132, 109, 204, 0.16, 0, H, oliveWall);
    ctx.group = furniture;
    const nx = 136,
      ny = 155,
      nw = 38,
      nd = 100;
    obs.push([nx, ny, nw, nd]);
    for (let xx of [nx + 3, nx + nw - 5])
      for (let yy of [ny + 4, ny + nd - 6]) {
        mesh(new T.CylinderGeometry(0.022, 0.012, 0.27, 12), walnutDark, xx + 1, yy + 1, 0.135);
      }
    box(nx, ny, nw, nd, 0.265, 0.07, walnut);
    box(nx + nw - 2, ny, 2, nd, 0.16, 0.11, walnut);
    for (let yy of [ny, ny + nd - 1.6]) box(nx, yy, nw, 1.6, 0.24, 0.14, walnut);
    pillow(nx + 0.8, ny + 1, nw - 1.6, nd - 2, 0.335, 0.15, linen);
    seam(nx + 2, ny + 2, nw - 4, nd - 4, 0.486, mat('#c5b69d'));
    for (let [yy, mm] of [
      [160, rustTextile],
      [174, oliveTextile],
      [224, linen],
      [238, oliveTextile],
    ]) {
      const q = pillow(nx + 2, yy, 10, 14, 0.47, 0.25, mm);
      q.rotation.z = -0.16;
    }
    for (let yy of [158, 252]) {
      let b = mesh(new T.CylinderGeometry(0.073, 0.073, 0.48, 24), linen, nx + 16, yy, 0.55);
      b.rotation.z = Math.PI / 2;
    }
    office1Trundle = new T.Group();
    furniture.add(office1Trundle);
    ctx.group = office1Trundle;
    const tx = nx + nw,
      ty = ny,
      tw = nw,
      td = nd;
    box(tx, ty, tw, td, 0.265, 0.07, walnut);
    pillow(tx + 0.8, ty + 1, tw - 1.6, td - 2, 0.335, 0.15, linen);
    seam(tx + 2, ty + 2, tw - 4, td - 4, 0.486, mat('#c5b69d'));
    for (let xx of [tx + 3, tx + tw - 5])
      for (let yy of [ty + 4, ty + td - 6])
        mesh(new T.CylinderGeometry(0.022, 0.012, 0.27, 12), walnutDark, xx + 1, yy + 1, 0.135);
    box(tx + tw - 0.8, ty, 0.8, td, 0.21, 0.115, walnut);
    box(tx + tw, ty + td / 2 - 2, 0.65, 4, 0.245, 0.023, brass);
    office1Trundle.visible = false;
    ctx.group = furniture;
    office1TrundleObstacle = [-999, -999, 1, 1];
    obs.push(office1TrundleObstacle);
    const bookColors = [
      '#b5a58a',
      '#d7c8ae',
      '#554f42',
      '#6c7764',
      '#994f3d',
      '#ded8ca',
      '#47555e',
      '#ab8860',
      '#766653',
      '#b5b5a6',
    ].map((c) => mat(c, 0.92));
    function tower(x, y, w, d) {
      obs.push([x, y, w, d]);
      const ht = 2.14;
      box(x, y, 1.3, d, 0, ht, walnutDark);
      for (let yy of [y, y + d - 1.4]) box(x, yy, w, 1.4, 0, ht, walnut);
      for (let i = 0; i < 6; i++) {
        let z = 0.12 + i * 0.39;
        box(x, y, w, d, z, 0.035, walnut);
        if (i > 0) box(x + w - 1.5, y + 1.6, 0.5, d - 3.2, z - 0.01, 0.009, glow);
        for (let j = 0; j < Math.floor((d - 4) / 2.3); j++) {
          let yy = y + 2 + j * 2.3,
            hh = i === 0 ? 0.31 : 0.17 + rnd() * 0.12;
          box(x + 2, yy, w - 4, 2.1, z + 0.036, hh, bookColors[(j + i * 3) % bookColors.length]);
          box(x + w - 2.1, yy + 0.15, 0.12, 1.8, z + 0.055 + hh * 0.72, 0.008, brass);
        }
      }
      box(x, y, w, d, 2.14, 0.04, walnut);
      plant(x + w * 0.52, y + d * 0.5, 2.18, 2.1);
    }
    tower(132, 112, 20, 39);
    tower(121, 259, 21, 34);
    const dx = 209,
      dy = 110,
      dw = 116,
      dd = 31;
    office1Desk = new T.Group();
    furniture.add(office1Desk);
    ctx.group = office1Desk;
    soft(dx, dy, dw, dd, 0.72, 0.045, walnut, 0.018);
    for (let xx of [dx + 3, dx + dw - 5])
      for (let yy of [dy + 3, dy + dd - 5])
        mesh(new T.CylinderGeometry(0.022, 0.011, 0.72, 12), walnutDark, xx, yy, 0.36);
    soft(210, 112, 22, 27, 0.16, 0.55, walnut, 0.018);
    for (let i = 0; i < 3; i++) {
      soft(211, 138.3, 20, 1.3, 0.175 + i * 0.173, 0.163, walnut, 0.008);
      box(218, 139.5, 6, 0.7, 0.25 + i * 0.173, 0.016, brass);
    }
    const cx = 270,
      cy = 117,
      mw = 0.805,
      mh = 0.35,
      rad = 1.8;
    function curved(g) {
      let p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        let xx = p.getX(i);
        p.setZ(i, p.getZ(i) + rad - Math.sqrt(rad * rad - xx * xx));
      }
      p.needsUpdate = true;
      g.computeVertexNormals();
      return g;
    }
    const screen = mat('#192126', 0.32, 0.1);
    mesh(curved(new T.BoxGeometry(mw, mh, 0.026, 48, 2, 1)), black, cx, cy, 1.18);
    mesh(curved(new T.PlaneGeometry(mw - 0.012, mh - 0.016, 48, 2)), screen, cx, cy + 0.8, 1.18, false);
    soft(cx - 7, cy - 3, 14, 10, 0.765, 0.02, black, 0.009);
    soft(cx - 1.4, cy - 1.8, 2.8, 2.2, 0.785, 0.3, black, 0.012);
    soft(cx - 17, 129, 34, 10, 0.765, 0.006, mat('#81786d', 0.94), 0.002);
    soft(cx - 14, 130, 22, 7, 0.771, 0.023, black, 0.006);
    for (let i = 0; i < 14; i++)
      for (let j = 0; j < 4; j++)
        box(cx - 13.2 + i * 1.45, 130.7 + j * 1.45, 1.22, 1.18, 0.794, 0.004, mat('#747574', 0.83));
    soft(cx + 12, 130, 4, 6, 0.771, 0.037, black, 0.016);
    for (let xx of [240, 297]) {
      soft(xx, 113, 8, 7, 0.765, 0.23, walnutDark, 0.012);
      box(xx + 0.6, 119.7, 6.8, 0.4, 0.78, 0.2, black);
      for (let [z, r] of [
        [0.83, 0.045],
        [0.935, 0.026],
      ]) {
        let o = mesh(new T.CylinderGeometry(r, r, 0.009, 32), mat('#b6a58c', 0.68), xx + 4, 120.2, z);
        o.rotation.x = Math.PI / 2;
        let d = mesh(new T.CylinderGeometry(r * 0.55, r * 0.55, 0.011, 24), black, xx + 4, 120.6, z);
        d.rotation.x = Math.PI / 2;
      }
    }
    ctx.group = furniture;
    for (let [i, z] of [
      [0, 1.53],
      [1, 1.94],
    ]) {
      box(207, 109.2, 116, 15, z, 0.043, walnut);
      box(208, 122.4, 114, 0.7, z - 0.012, 0.009, glow);
      for (let j = 0; j < (i ? 29 : 19); j++) {
        const xx = 209 + j * 2.65,
          hh = 0.19 + rnd() * 0.13;
        box(xx, 111, 2.4, 10, z + 0.043, hh, bookColors[(j + i * 4) % bookColors.length]);
        box(xx + 0.3, 121, 0.15, 0.25, z + 0.1 + hh * 0.5, 0.014, brass);
      }
      if (i === 0)
        for (let j = 0; j < 24; j++)
          box(272 + j * 1.5, 110, 1.25, 12.5, z + 0.043, 0.32, bookColors[(j * 3) % bookColors.length]);
    }
    ctx.group = office1Desk;
    soft(211, 112, 20, 19, 0.765, 0.05, walnutDark, 0.008);
    cylinder(221, 121, 7, 0.815, 0.013, black);
    cylinder(221, 121, 1.8, 0.829, 0.004, brass);
    tube(
      [
        [228, 115, 0.83],
        [228, 119, 0.85],
        [225, 124, 0.85],
      ],
      0.004,
      metal,
    );
    cylinder(316, 118, 3, 0.765, 0.025, brass);
    cylinder(316, 118, 0.8, 0.79, 0.19, brass);
    let shade = mesh(
      new T.SphereGeometry(0.1, 32, 20, 0, Math.PI * 2, 0, Math.PI / 2),
      mat('#c77a32', 0.55),
      316,
      118,
      0.98,
    );
    cylinder(316, 118, 5.1, 0.971, 0.008, glow);
    plant(233, 135, 0.765, 3.3);
    ctx.group = furniture;
    office1DeskObstacle = [dx, dy, dw, dd];
    obs.push(office1DeskObstacle);
    officeChair = new T.Group();
    furniture.add(officeChair);
    ctx.group = officeChair;
    cylinder(0, 0, 1.6, 0.045, 0.36, chrome);
    for (let i = 0; i < 5; i++) {
      let a = (i * 2 * Math.PI) / 5;
      line(0, 0, 11 * Math.cos(a), 11 * Math.sin(a), 0.045, 0.035, chrome, 1.4);
      cylinder(11 * Math.cos(a), 11 * Math.sin(a), 1.45, 0.012, 0.045, black);
    }
    soft(-12, -11, 24, 24, 0.39, 0.065, walnut, 0.035);
    pillow(-11, -10, 22, 22, 0.454, 0.085, cognac);
    soft(-12, 10, 24, 3, 0.49, 0.43, walnut, 0.03);
    soft(-11, 9, 22, 2.4, 0.51, 0.39, cognac, 0.024);
    for (let xx of [-12, 11]) {
      tube(
        [
          [xx, 5, 0.48],
          [xx, 5, 0.64],
          [xx, -6, 0.65],
        ],
        0.014,
        chrome,
      );
      soft(xx - 0.8, -7, 2.6, 14, 0.65, 0.038, cognac, 0.015);
    }
    ctx.group = furniture;
    officeChair.position.copy(P(270, 150, 0));
    officeChairObstacle = [257, 137, 26, 26];
    obs.push(officeChairObstacle);
    box(335.15, 161, 0.8, 129, 0.12, 2.1, walnutDark);
    box(334.8, 162, 0.35, 127, 0.135, 2.07, mat('#c0c5bf', 0.09, 0.86));
    box(165, 109.3, 29, 1, 1.12, 0.6, walnutDark);
    box(166, 110.3, 27, 0.3, 1.14, 0.56, paper);
    for (let [xx, zz, cc] of [
      [169, 1.19, '#b87138'],
      [180, 1.19, '#77644a'],
      [169, 1.43, '#795b43'],
      [180, 1.43, '#b49054'],
    ])
      box(xx, 110.6, 10, 0.12, zz, 0.21, mat(cc));
    cylinder(254, 221, 5, 0, 0.017, chrome);
    cylinder(254, 221, 1.18, 0.017, H - 0.034, chrome);
    cylinder(254, 221, 7, H - 0.017, 0.017, chrome);
    obs.push([252.7, 219.7, 2.6, 2.6]);
    ctx.group = upper;
    cylinder(286, 124, 11, H - 0.1, 0.1, walnutDark);
    cylinder(286, 124, 10.4, H - 0.108, 0.014, glow);
    ctx.group = furniture;
    poleGuide = new T.Group();
    furniture.add(poleGuide);
    ctx.group = poleGuide;
    const ring = mesh(
      new T.RingGeometry(1.49, 1.51, 96),
      new T.MeshBasicMaterial({
        color: '#789b83',
        transparent: true,
        opacity: 0.8,
        side: T.DoubleSide,
        depthWrite: false,
      }),
      254,
      221,
      0.025,
      false,
    );
    ring.rotation.x = -Math.PI / 2;
    poleGuide.visible = false;
    ctx.group = furniture;
    ctx.seed = oldSeed;
  }
  let office2Trundle, office2BedObstacle, office2Chair, office2ChairObstacle, office2Desk, office2DeskObstacle;
  // V24: collector office with guest-ready trundle daybed under the window and clear wardrobe access.
  {
    const savedSeed = ctx.seed;
    const wallpaperCanvas = document.createElement('canvas');
    wallpaperCanvas.width = 1024;
    wallpaperCanvas.height = 448;
    const a = wallpaperCanvas.getContext('2d');
    const sky = a.createLinearGradient(0, 0, 0, 448);
    sky.addColorStop(0, '#253c63');
    sky.addColorStop(0.58, '#df9f9b');
    sky.addColorStop(1, '#e8c1aa');
    a.fillStyle = sky;
    a.fillRect(0, 0, 1024, 448);
    a.fillStyle = '#f9d5a5';
    a.beginPath();
    a.arc(751, 166, 43, 0, Math.PI * 2);
    a.fill();
    function mountain(col, pts) {
      a.fillStyle = col;
      a.beginPath();
      a.moveTo(0, 448);
      for (let [x, y] of pts) a.lineTo(x, y);
      a.lineTo(1024, 448);
      a.closePath();
      a.fill();
    }
    mountain('#7d829b', [
      [0, 320],
      [220, 251],
      [350, 285],
      [550, 100],
      [780, 290],
      [1024, 251],
    ]);
    mountain('#eee3dd', [
      [376, 246],
      [550, 100],
      [695, 235],
      [610, 203],
      [563, 221],
      [521, 191],
      [470, 226],
    ]);
    mountain('#575f76', [
      [0, 350],
      [180, 296],
      [350, 340],
      [510, 290],
      [750, 344],
      [1024, 302],
    ]);
    mountain('#303e4d', [
      [0, 387],
      [230, 356],
      [470, 401],
      [700, 359],
      [1024, 382],
    ]);
    const wp = new T.CanvasTexture(wallpaperCanvas);
    wp.colorSpace = T.SRGBColorSpace;
    // Desk and all desktop accessories are one movable ctx.group. Keep wall shelves fixed.
    office2Desk = new T.Group();
    furniture.add(office2Desk);
    ctx.group = office2Desk;
    desk(112, 326, 81, 28, wp);
    office2DeskObstacle = obs[obs.length - 1];
    ctx.group = furniture;
    office2Chair = new T.Group();
    furniture.add(office2Chair);
    ctx.group = office2Chair;
    chair(139, 363);
    ctx.group = furniture;
    office2ChairObstacle = [139, 363, 26, 26];
    obs.push(office2ChairObstacle);
    cabinet(242, 364, 25, 92, H, true);
    // V24 removes the separate sofa. The guest-sleeping solution is a daybed with pull-out lower bed under the window.
    const darkCloth = mat('#756f68', 0.94, 0, clothtex),
      rust = mat('#aa7252', 0.95, 0, clothtex);
    // Free central rug, keeping the wall opposite the desk visually calm and wardrobe access unobstructed.
    soft(118, 374, 74, 62, 0.002, 0.013, mat('#c5b7a3', 1, 0, clothtex), 0.005);
    // Floating collector shelves: all on the desk wall, 23 cm deep, with warm LED strips.
    const bookMats = [];
    const hues = [
      '#eee8df',
      '#d4c7b0',
      '#30383d',
      '#b7b6ac',
      '#5d746e',
      '#b16c56',
      '#343b52',
      '#e7d8ca',
      '#8d887d',
      '#c5a35b',
      '#f2eee6',
      '#d9d4ca',
    ];
    for (let k = 0; k < hues.length; k++) {
      const cv = document.createElement('canvas');
      cv.width = 64;
      cv.height = 256;
      const c2d = cv.getContext('2d');
      c2d.fillStyle = hues[k];
      c2d.fillRect(0, 0, 64, 256);
      c2d.fillStyle = k === 2 || k === 6 ? '#ebdfce' : '#333b40';
      c2d.fillRect(5, 9, 54, 4);
      c2d.font = 'bold 17px sans-serif';
      c2d.textAlign = 'center';
      c2d.save();
      c2d.translate(38, 28);
      c2d.rotate(Math.PI / 2);
      c2d.fillText(['MANGA', 'COMIC', 'GAME', 'STORY', 'VOL.', 'JAPAN'][k % 6], 60, 0);
      c2d.restore();
      c2d.fillRect(7, 208, 50, 2);
      c2d.font = 'bold 21px sans-serif';
      c2d.fillText(String(k + 1).padStart(2, '0'), 32, 241);
      const tex = new T.CanvasTexture(cv);
      tex.colorSpace = T.SRGBColorSpace;
      bookMats.push(mat('#ffffff', 0.86, 0, tex));
    }
    const pages = mat('#e2d9c9', 0.95),
      baseFig = mat('#30302d', 0.65),
      skin = mat('#d7aa83', 0.85),
      orange = mat('#b85d2e', 0.75),
      navy = mat('#34465e', 0.75),
      hair = mat('#35312e', 0.75);
    function book(x, y, z, w, h, depth, k) {
      const m = bookMats[k % bookMats.length];
      const obj = box(x, y, w, depth, z, h, m);
      obj.material = [pages, pages, pages, pages, m, pages];
    }
    function tinyFigure(x, y, z, variant) {
      const color = variant % 2 ? navy : orange;
      cylinder(x, y, 2.4, z, 0.018, baseFig);
      for (let a of [-0.65, 0.65]) {
        soft(x + a - 0.4, y - 0.6, 0.8, 1.3, z + 0.018, 0.062, navy, 0.006);
        soft(x + a - 0.4, y - 0.7, 0.8, 1.5, z + 0.02, 0.02, baseFig, 0.004);
      }
      soft(x - 1, y - 0.7, 2, 1.45, z + 0.074, 0.076, color, 0.012);
      const head = mesh(new T.SphereGeometry(0.027, 24, 16), skin, x, y, z + 0.178);
      head.scale.y = 1.13;
      const top = mesh(new T.SphereGeometry(0.028, 24, 16), hair, x, y, z + 0.194);
      top.scale.set(1, 0.7, 1);
      for (let a of [-1, 1])
        tube(
          [
            [x + a * 0.8, y, z + 0.134],
            [x + a * 1.35, y + 0.5, z + 0.11],
            [x + a * 1.45, y + 0.85, z + 0.095],
          ],
          0.009,
          color,
        );
    }
    // The desk is 1.54 m wide, with shelves directly above it.
    for (let i = 0; i < 3; i++) {
      let z = 1.46 + i * 0.34;
      soft(112, 319, 81, 13, z, 0.035, oak, 0.009);
      box(113, 330, 79, 0.75, z - 0.015, 0.009, glow);
      for (let j = 0; j < 18; j++) book(114 + j * 2.7, 321, z + 0.035, 2.4, 0.225 + (j % 3) * 0.008, 8.5, j + i * 3);
      for (let [j, x] of [168, 180].entries()) tinyFigure(x, 326, z + 0.035, j + i);
    }
    soft(143, 332, 18, 2, 1.36, 0.025, black, 0.008);
    box(144, 333, 16, 0.4, 1.358, 0.006, glow);
    ctx.group = office2Desk;
    for (let x of [115, 185]) {
      soft(x, 331, 5.5, 6, 0.765, 0.19, black, 0.012);
      for (let z of [0.82, 0.895]) {
        let driver = mesh(new T.CylinderGeometry(0.032, 0.032, 0.006, 20), mat('#53585b', 0.8), x + 2.75, 337.2, z);
        driver.rotation.x = Math.PI / 2;
      }
    }
    cylinder(185, 349, 2.4, 0.765, 0.025, oak);
    mesh(new T.SphereGeometry(0.075, 24, 16), glow, 185, 349, 0.865);
    ctx.group = furniture;
    for (let x of [124, 160]) {
      box(x, 463, 23, 1, 0.99, 0.42, oak);
      box(x + 0.8, 462.5, 21.4, 0.45, 1.01, 0.38, stone);
      box(x + 3, 462.1, 17, 0.24, 1.08, 0.22, sage);
    }
    // V24 daybed / trundle bed under the window.
    // Closed mode works as a wide divan for reading; the lower platform can slide out to form a wider guest bed.
    // The radiator remains behind the piece, so the structure stays visually open and lightly raised.
    const nookCloth = mat('#d9c9b5', 0.94, 0, clothtex),
      nookGreen = mat('#77816a', 0.94, 0, clothtex),
      underMatt = mat('#e7ddcf', 0.95, 0, clothtex);
    const nx = 62,
      ny = 352,
      nw = 47,
      nd = 86;
    obs.push([nx, ny, nw, nd]);
    // Main frame
    for (let xx of [nx + 2, nx + nw - 5])
      for (let yy of [ny + 2, ny + nd - 5]) soft(xx, yy, 3, 3, 0.015, 0.31, oak, 0.008);
    box(nx, ny, nw, nd, 0.3, 0.058, oak);
    // Side and head panels
    box(nx, ny, 2.1, nd, 0.06, 0.4, oak); // head side near left shelf
    box(nx + nw - 2.1, ny, 2.1, nd, 0.06, 0.24, oak); // low outer rail
    for (let yy of [ny, ny + nd - 1.8]) box(nx, yy, nw, 1.8, 0.06, 0.26, oak);
    // Top mattress / seat
    pillow(nx + 1.0, ny + 1.3, nw - 2.0, nd - 2.6, 0.385, 0.145, nookCloth);
    seam(nx + 2.2, ny + 2.2, nw - 4.4, nd - 4.4, 0.53, mat('#c2b19c', 0.95));
    // Guest extension, same level and length as the primary mattress.
    office2Trundle = new T.Group();
    furniture.add(office2Trundle);
    ctx.group = office2Trundle;
    const tx = nx + nw,
      ty = ny,
      tw = nw,
      td = nd;
    box(tx, ty, tw, td, 0.3, 0.058, oak);
    pillow(tx + 1, ty + 1.3, tw - 2, td - 2.6, 0.385, 0.145, nookCloth);
    seam(tx + 2.2, ty + 2.2, tw - 4.4, td - 4.4, 0.53, mat('#c2b19c', 0.95));
    for (let xx of [tx + 2, tx + tw - 5])
      for (let yy of [ty + 2, ty + td - 5]) soft(xx, yy, 3, 3, 0.015, 0.29, oak, 0.008);
    box(tx + tw - 2, ty, 2, td, 0.2, 0.09, oak);
    box(tx + tw - 0.25, ty + td / 2 - 2, 0.5, 4, 0.225, 0.025, metal);
    office2Trundle.visible = false;
    ctx.group = furniture;
    office2BedObstacle = [-999, -999, 0, 0];
    obs.push(office2BedObstacle);
    // Backrest cushions leaning towards the room in closed/daybed mode.
    for (let [yy, mm, rot] of [
      [357, nookGreen, -0.12],
      [377, fabric, -0.13],
      [398, nookGreen, -0.13],
      [418, fabric, -0.11],
    ]) {
      const q = pillow(nx + 2.4, yy, 10.2, 13.2, 0.49, 0.255, mm);
      q.rotation.z = rot;
    }
    for (let yy of [357, 436]) {
      let bolster = mesh(new T.CylinderGeometry(0.075, 0.075, 0.48, 24), nookCloth, nx + 15.6, yy, 0.56);
      bolster.rotation.z = Math.PI / 2;
    }
    // Two open display towers at the ends of the window, outside the glazing.
    function displayTower(y, d) {
      const x = 54.5,
        w = 16.5,
        height = 2.15;
      box(x, y, 1.2, d, 0, height, oak);
      for (let yy of [y, y + d - 1.25]) box(x, yy, w, 1.25, 0, height, oak);
      obs.push([x, y, w, d]);
      for (let i = 0; i < 6; i++) {
        const z = 0.12 + i * 0.39;
        soft(x, y, w, d, z, 0.032, oak, 0.007);
        if (i > 0) box(x + w - 1.7, y + 1.5, 0.6, d - 3, z - 0.014, 0.008, glow);
        if (i === 2 || i === 4) {
          tinyFigure(x + 8, y + d / 2, z + 0.034, i);
        } else if (i === 5) {
          plant(x + 8, y + d / 2, z + 0.034, 2.5);
        } else
          for (let j = 0; j < Math.floor((d - 4) / 2.8); j++) {
            let o = box(x + 4, y + 2 + j * 2.8, 10, 2.45, z + 0.035, 0.23 + (j % 3) * 0.014, pages);
            o.material = [bookMats[(j + i) % bookMats.length], pages, pages, pages, pages, pages];
          }
      }
      box(x, y, w, d, 2.15, 0.036, oak);
    }
    displayTower(320, 29);
    displayTower(439, 24);
    // Simple existing-window beam, discreet blind housing, without moving the window.
    ctx.group = upper;
    box(54, 320, 20, 143, 2.25, 0.3, white);
    box(58, 350, 5, 83, 2.12, 0.13, oak);
    ctx.group = furniture;
    ctx.seed = savedSeed;
  }
  soft(350, 118, 106, 86, 0.06, 0.27, fabric, 0.07, true);
  soft(351, 120, 105, 82, 0.33, 0.23, ceramic, 0.075);
  soft(380, 120, 76, 82, 0.56, 0.08, sage, 0.045);
  for (let y of [125, 165]) pillow(356, y, 23, 32, 0.56, 0.14, fabric);
  soft(347, 116, 8, 90, 0, 1.1, fabric, 0.06);
  cabinet(349, 269, 76, 30, 2.2);
  for (let y of [84, 213]) {
    soft(350, y, 24, 25, 0, 0.48, oak, 0.02);
    cylinder(362, y + 12, 1, 0.48, 0.24, metal);
    cylinder(362, y + 12, 5, 0.72, 0.19, beige);
  }
  // Kitchen curve from V13, identical profile in mesh and collision.
  const front = (y) => {
    let t = T.MathUtils.clamp((y - 143) / 38, 0, 1);
    return 580 + 7 * t * t * (3 - 2 * t);
  };
  function slab(y0, y1, z, h, m, offset = 0) {
    let s = new T.Shape();
    s.moveTo(front(y0) + offset, -y0);
    for (let y = y0 + 1; y < y1; y++) s.lineTo(front(y) + offset, -y);
    s.lineTo(front(y1) + offset, -y1);
    s.lineTo(619, -y1);
    s.lineTo(619, -y0);
    s.closePath();
    if (y0 === 104 && y1 === 301 && Math.abs(z - 0.855) < 0.0001) {
      const hole = new T.Path();
      hole.absellipse(599.5, -124.5, 13.8, 13.5, 0, Math.PI * 2, true);
      s.holes.push(hole);
    }
    let geo = new T.ExtrudeGeometry(s, { depth: h / S, bevelEnabled: false });
    geo.scale(S, S, S);
    if (m === stone) {
      const uv = geo.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * S) / 0.75, (uv.getY(i) * S) / 0.75);
      uv.needsUpdate = true;
    }
    let o = mesh(geo, m, 0, 0, z);
    o.rotation.x = -Math.PI / 2;
    return o;
  }
  soft(488.4210526, 111, 29, 34, 0.02, 1.9, metal, 0.025, true);
  box(517.4210526, 111, 0.5, 34, 1.19, 0.018, black);
  for (let zz of [0.77, 1.44]) soft(517.9210526, 114, 1.8, 1.8, zz, 0.26, metal, 0.008);
  box(518.1210526, 130, 0.4, 8, 1.56, 0.075, black);
  for (let y of [104, 181, 211, 241, 271]) {
    let end = y === 104 ? 143 : Math.min(301, y + 30),
      f = front(y);
    if (y === 104) {
      obs.push([f + 1.6, y, 619 - f - 1.6, end - y - 0.7]);
      box(f + 1.6, y, 619 - f - 1.6, end - y - 0.7, 0.09, 0.04, beige);
      box(f + 1.6, y, 1.5, end - y - 0.7, 0.13, 0.725, beige);
      box(617.5, y, 1.5, end - y - 0.7, 0.13, 0.725, beige);
      for (let yy of [y, end - 1.5]) box(f + 1.6, yy, 619 - f - 1.6, 1.5, 0.13, 0.725, beige);
    } else box(f + 1.6, y, 619 - f - 1.6, end - y - 0.7, 0.09, 0.765, beige, true);
    box(f + 0.6, y + 0.3, 0.95, end - y - 1.1, 0.12, 0.71, white);
    box(f + 0.1, y + 0.3, 0.5, end - y - 1.1, 0.805, 0.023, black);
  }
  slab(104, 301, 0.855, 0.045, stone);
  slab(104, 301, 0.015, 0.075, beige, 2.8);
  box(615, 143, 4, 38, 0.09, 0.765, beige);
  for (let z of [0.1, 0.43, 0.83]) slab(143, 181, z, 0.035, beige);
  box(580, 143, 39, 1.5, 0.1, 0.75, beige);
  box(587, 180, 32, 1.5, 0.1, 0.75, beige);
  for (let y = 143; y < 181; y += 2) obs.push([front(y), y, 619 - front(y), 2]);
  for (let k = 0; k < 3; k++) cylinder(600, 156, 6, 0.465 + k * 0.024, 0.018, ceramic);
  vessel(584, 109, 31, 31, 0.7, 0.205, metal, true);
  cylinder(599.5, 124.5, 1.65, 0.737, 0.009, black);
  discRing(599.5, 124.5, 2, 0.748, metal);
  cylinder(616, 125, 0.85, 0.904, 0.24, metal);
  line(616, 125, 605, 125, 1.13, 0.027, metal, 1.8);
  box(589, 248, 27, 32, 0.901, 0.014, black);
  for (let x of [595, 609]) for (let y of [256, 272]) cylinder(x, y, 4.7, 0.916, 0.004, mat('#555b5e', 0.25));
  box(586.5, 247, 0.7, 34, 0.15, 0.65, black);
  box(585.5, 250, 0.5, 28, 0.69, 0.038, metal);
  box(585.8, 251, 0.35, 26, 0.25, 0.35, mat('#232a2e', 0.2, 0.24));
  box(585.5, 261, 0.4, 7, 0.747, 0.031, mat('#65767c', 0.32, 0.2));
  for (let y of [256, 273]) {
    let knob = cylinder(585.1, y, 1.3, 0.741, 0.012, metal);
    knob.rotation.z = Math.PI / 2;
  }
  for (let x of [595, 609]) for (let y of [256, 272]) discRing(x, y, 4.4, 0.922, mat('#8c8f8e', 0.6));
  box(618.8, 104, 0.8, 197, 0.9, 0.63, stone);
  for (let y of [104, 143, 182, 221, 260]) {
    let d = Math.min(38, 301 - y);
    box(601, y, 18, d - 0.6, 1.46, 0.86, beige);
    box(600.35, y + 0.3, 0.7, d - 1.2, 1.47, 0.84, white);
  }
  box(599, 104, 1, 197, 1.445, 0.012, glow);
  ctx.group = upper;
  box(488.4210526, 100, 24, 203, 2.2, 0.35, white);
  ctx.group = furniture;
  soft(488.4210526, 179, 19, 66, 0.73, 0.045, oak, 0.02, true);
  for (let yy of [182, 241]) box(503.4210526, yy, 2, 2, 0, 0.73, oak);
  for (let yy of [192, 225]) {
    soft(489.4210526, yy, 17, 16, 0.44, 0.07, fabric, 0.03);
    for (let xx of [491.4210526, 503.4210526]) for (let j of [yy + 2, yy + 12]) box(xx, j, 1.4, 1.4, 0, 0.44, oak);
  }
  plant(496.4210526, 187, 0.775, 3.5);
  box(487.4210526, 174, 11, 76, 1.94, 0.035, oak);
  soft(588, 45, 29, 32, 0, 0.85, white, 0.02, true);
  box(587.5, 46, 0.7, 30, 0.14, 0.56, white);
  let washer = mesh(new T.CylinderGeometry(0.205, 0.205, 0.035, 48), metal, 587.25, 61, 0.43);
  washer.rotation.z = Math.PI / 2;
  let washerGlass = mesh(new T.CylinderGeometry(0.161, 0.161, 0.037, 48), mat('#35444a', 0.2, 0.4), 586.3, 61, 0.43);
  washerGlass.rotation.z = Math.PI / 2;
  box(587, 49, 0.6, 13, 0.73, 0.055, black);
  shelf(596, 314, 12, 36);
  // Unified bathroom with separate tub and shower.
  box(397, 365, 86, 96, 0.005, 0.025, stone);
  obs.push([445, 369, 35, 88]);
  vessel(445, 369, 35, 88, 0.045, 0.57, ceramic, false);
  cylinder(462.5, 440, 1.35, 0.143, 0.009, metal);
  tube(
    [
      [478, 384, 0.62],
      [478, 384, 0.77],
      [473, 384, 0.79],
      [470, 384, 0.73],
    ],
    0.011,
    metal,
  );
  box(400, 369, 42, 88, 0.03, 0.015, stone);
  box(410, 451, 23, 2, 0.046, 0.006, metal);
  box(417, 459, 1.5, 2, 0.9, 1.14, metal);
  box(417, 449, 1.5, 10, 2.04, 0.025, metal);
  cylinder(418, 448, 8, 2.015, 0.035, metal); // Single fixed screen between the wet room and the vanity. Open entry at y=365..399.
  const wetGlass = new T.MeshPhysicalMaterial({
    color: '#e4f1f0',
    transparent: true,
    opacity: 0.11,
    roughness: 0.05,
    metalness: 0,
    side: T.DoubleSide,
    depthWrite: false,
  });
  box(397, 399, 0.55, 64, 0.03, 2.1, wetGlass).castShadow = false;
  box(397, 399, 0.75, 64, 2.13, 0.018, metal).castShadow = false;
  box(397, 462, 0.8, 1, 0.03, 2.1, metal).castShadow = false;
  walls.push([397, 399, 397, 463, 1]);
  soft(285, 370, 21, 10, 0, 0.78, ceramic, 0.055, true);
  let wcBase = mesh(new T.SphereGeometry(1, 64, 40), ceramic, 295.5, 392, 0.23);
  wcBase.scale.set(0.16, 0.23, 0.22);
  vessel(285.5, 379, 20, 26, 0.24, 0.23, ceramic, true);
  discRing(295.5, 392, 7.8, 0.47, ceramic);
  obs.push([285, 380, 21, 26]);
  soft(324, 437, 62, 27, 0.1, 0.7, oak, 0.025, true);
  soft(323, 435, 64, 29, 0.8, 0.045, ceramic, 0.018);
  vessel(337, 439, 36, 20, 0.845, 0.125, ceramic, true);
  cylinder(355, 449, 1, 0.867, 0.008, metal);
  tube(
    [
      [355, 460, 0.845],
      [355, 460, 1.04],
      [355, 457, 1.06],
      [355, 454, 1.015],
    ],
    0.009,
    metal,
  );
  box(325.5, 462.9, 59, 1.1, 1.095, 0.86, oak);
  const bathMirror = box(
    326,
    462.25,
    58,
    0.65,
    1.1,
    0.85,
    new T.MeshStandardMaterial({ color: '#c6d0d1', roughness: 0.06, metalness: 0.85, envMapIntensity: 1.6 }),
  );
  bathMirror.name = 'bath-mirror-backup';
  for (let zz of [0.31, 0.54]) box(325, 436.7, 60, 0.35, zz, 0.009, black);
  cabinet(280, 434, 25, 25, 1.85);
  // Porcelain panels in the wet zone, grout and slim metal drainage.
  const grout = mat('#aaa69d', 0.93),
    tile = mat('#e2ded6', 0.66, 0, stonetex);
  box(400, 362.5, 83, 1, 0.035, 2.13, tile);
  box(485.1, 365, 1, 96, 0.035, 2.13, tile);
  box(400, 462.7, 83, 1, 0.035, 2.13, tile);
  for (let z = 0.63; z < 2.1; z += 0.6) {
    box(400, 363.6, 83, 0.12, z, 0.0025, grout);
    box(484.95, 365, 0.12, 96, z, 0.0025, grout);
    box(400, 462.5, 83, 0.12, z, 0.0025, grout);
  }
  for (let x = 416; x < 480; x += 31.5) {
    box(x, 363.65, 0.12, 0.12, 0.04, 2.12, grout);
    box(x, 462.45, 0.12, 0.12, 0.04, 2.12, grout);
  }
  for (let y = 385; y < 462; y += 31.5) box(484.9, y, 0.12, 0.12, 0.04, 2.12, grout);
  // Small architectural details, all within the existing room envelopes.
  const socketMat = mat('#e4e0d8', 0.8),
    slotMat = mat('#777671', 0.9);
  function socket(x, y, z, axis = 'x', dir = 1) {
    const save = ctx.group;
    let g = new T.Group();
    g.position.copy(P(x, y, z));
    g.rotation.y = axis === 'y' ? Math.PI / 2 : 0;
    furniture.add(g);
    ctx.group = g;
    soft(-2.2, -0.48, 4.4, 0.96, -0.041, 0.082, socketMat, 0.005);
    for (let xx of [-0.018, 0.018]) {
      const hole = new T.Mesh(new T.CircleGeometry(0.004, 20), slotMat);
      hole.position.set(xx, 0, dir * 0.01);
      if (dir < 0) hole.rotation.y = Math.PI;
      g.add(hole);
    }
    ctx.group = save;
  }
  for (let [x, y, z, dir] of [
    [183, 668.6, 0.25, -1],
    [318, 668.6, 0.25, -1],
    [451, 472.6, 0.24, 1],
    [213, 109.6, 0.25, 1],
    [120, 319.6, 0.25, 1],
  ])
    socket(x, y, z, 'x', dir);
  // V13 lounge, chaise on window side. Rugs, individual cushions, curtains.
  soft(154, 606, 168, 47, 0.06, 0.25, fabric, 0.075, true);
  soft(154, 564, 40, 47, 0.06, 0.25, fabric, 0.065, true);
  soft(160, 569, 33, 75, 0.31, 0.15, fabric, 0.075);
  soft(160, 642, 33, 9, 0.38, 0.48, fabric, 0.07);
  for (let [x, w] of [
    [196, 38],
    [236, 38],
    [276, 38],
  ]) {
    soft(x, 611, w, 33, 0.31, 0.15, fabric, 0.075);
    soft(x, 642, w, 9, 0.38, 0.48, fabric, 0.07);
  }
  for (let x of [154, 316]) soft(x, 606, 6, 47, 0.25, 0.35, fabric, 0.05);
  for (let [x, m] of [
    [164, sage],
    [201, fabric],
    [291, beige],
  ])
    pillow(x, 630, 17, 13, 0.46, 0.25, m, -0.12);
  soft(160, 512, 174, 95, 0.004, 0.018, mat('#c6b8a2', 1, 0, clothtex), 0.006);
  soft(209, 542, 63, 38, 0.015, 0.34, oak, 0.12);
  soft(198, 537, 85, 48, 0.355, 0.05, oak, 0.025, true);
  plant(250, 567, 0.405, 4); // V24.1 wall-flush TV composition: console and TV moved against the salon wall to avoid the floating-gap effect seen from the side.
  soft(164, 472.05, 153, 14.6, 0.15, 0.32, beige, 0.025, true);
  box(167, 485.4, 147, 1.1, 0.142, 0.014, glow);
  soft(190, 472.15, 103, 2.1, 0.72, 1.11, black, 0.013);
  box(192, 474.2, 99, 0.35, 0.75, 1.05, mat('#273238', 0.18, 0.25));
  soft(166, 472, 151, 20, 1.99, 0.045, oak, 0.02);
  plant(177, 488, 2.035, 4.5);
  for (let [a, b] of [
    [488, 503],
    [623, 638],
  ]) {
    let geo = new T.PlaneGeometry((b - a) * S, 2.28, 64, 80),
      p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, 0.025 * Math.sin(p.getX(i) * 110) + 0.01 * Math.sin(p.getY(i) * 3));
    geo.computeVertexNormals();
    let o = mesh(
      geo,
      new T.MeshStandardMaterial({ color: '#ded5c7', roughness: 1, side: T.DoubleSide, map: clothtex }),
      143,
      (a + b) / 2,
      1.175,
    );
    o.rotation.y = Math.PI / 2;
  }
  plant(154, 650, 0, 6);
  for (let x of [204, 251, 391, 424]) {
    box(x, 667, 30, 1.8, 1.18, 0.5, oak);
    box(x + 1.2, 666.6, 27.6, 0.6, 1.2, 0.46, stone);
    box(x + 3, 666, 24, 0.4, 1.28, 0.27, sage);
  }
  cylinder(338, 648, 8, 0.015, 0.04, metal);
  cylinder(338, 648, 0.6, 0.055, 1.51, metal);
  cylinder(328, 640, 8, 1.47, 0.12, beige);
  soft(369, 518, 117, 127, 0.004, 0.014, mat('#cec3b1', 1, 0, clothtex), 0.006);
  // Upholstery piping, furniture reveals, and subtle household objects.
  const piping = mat('#b5a596', 0.95, 0, clothtex);
  for (let [x, w] of [
    [196, 38],
    [236, 38],
    [276, 38],
  ])
    seam(x + 2, 613, w - 4, 29, 0.46, piping);
  seam(162, 571, 29, 71, 0.46, piping);
  for (let xx of [158, 312]) for (let yy of [610, 647]) box(xx, yy, 3, 3, 0, 0.06, oak);
  for (let x of [205, 244, 282]) box(x, 486.65, 0.24, 0.25, 0.18, 0.26, mat('#a49d92'));
  box(222, 551, 16, 12, 0.405, 0.018, mat('#b5a58b'));
  box(223, 552, 14, 10, 0.424, 0.013, mat('#e3dcd0'));
  soft(254, 546, 9, 3, 0.405, 0.013, black, 0.006);
  for (let x of [391, 424]) box(x + 2, 665.7, 26, 0.25, 1.3, 0.07, mat('#d2bda6'));
  // Linen cover folds, bedside drawer gaps and subtle bedroom rug.
  textileDrape(384, 122, 71, 86, 0.653, sage, 0.24);
  for (let yy of [84, 213]) for (let zz of [0.16, 0.32]) box(351, yy + 24.7, 22, 0.35, zz, 0.008, mat('#8e816e'));
  soft(390, 207, 75, 40, 0.002, 0.013, mat('#c5b7a5', 1, 0, clothtex), 0.005);
  const tableGroups = [];
  function diningChair(x, y, a) {
    let save = ctx.group;
    let ch = new T.Group();
    ch.position.copy(P(x, y, 0));
    ch.rotation.y = -a;
    ctx.group.add(ch);
    ctx.group = ch;
    for (let i of [-8, 6]) for (let j of [-8, 6]) box(i, j, 2, 2, 0, 0.44, oak);
    soft(-10, -10, 20, 20, 0.44, 0.08, fabric, 0.028);
    for (let i of [-9, 7]) box(i, 7, 2, 2, 0.44, 0.42, oak);
    soft(-10, 6, 20, 4, 0.65, 0.24, fabric, 0.03);
    ctx.group = save;
  }
  for (let k = 0; k < 2; k++) {
    ctx.group = new T.Group();
    furniture.add(ctx.group);
    tableGroups.push(ctx.group);
    let ry = k ? 42 : 26.3;
    cylinder(429, 580, 26.3, 0.73, 0.045, oak, ry);
    cylinder(429, 580, 5, 0, 0.73, oak);
    cylinder(429, 580, 15, 0, 0.035, oak);
    let poses = k
      ? [
          [0, ry + 14, 0],
          [0, -ry - 14, Math.PI],
          [-39, -17, Math.PI / 2],
          [-39, 17, Math.PI / 2],
          [39, -17, -Math.PI / 2],
          [39, 17, -Math.PI / 2],
        ]
      : [
          [0, 39, 0],
          [0, -39, Math.PI],
          [-39, 0, Math.PI / 2],
          [39, 0, -Math.PI / 2],
        ];
    for (let [a, b, ang] of poses) diningChair(429 + a, 580 + b, ang);
    plant(429, 580, 0.775, 4.5);
  }
  tableGroups[1].visible = false;
  ctx.group = furniture;
  pendant(429, 580, 1.92, 16);
  pendant(239, 580, 2.38, 11);
  for (let [x, y] of [
    [425, 180],
    [365, 405],
  ])
    pendant(x, y);
  ctx.group = upper;
  cylinder(155, 390, 10, 2.44, 0.11, beige);
  cylinder(155, 390, 9.3, 2.425, 0.017, glow);
  ctx.group = furniture;
  ctx.group = upper;
  for (let [x, y, w, d] of [
    [143, 486, 346, 5],
    [143, 663, 346, 5],
  ]) {
    box(x, y, w, d, 2.42, 0.13, white);
    box(x, y + 5, w, 1, 2.49, 0.012, glow);
  }
  ctx.group = exterior;
  for (let [x, y, w, d, h] of [
    [-90, 370, 45, 95, 5],
    [-95, 525, 55, 90, 7],
    [515, -125, 45, 45, 8],
    [565, -160, 80, 65, 6],
    [410, -130, 85, 45, 7],
  ]) {
    box(x, y, w, d, -3, h, mat('#bfb5a7'));
    for (let z = -2.5; z < h - 3; z += 0.75)
      for (let j = y + 9; j < y + d - 5; j += 15) box(x + w, j, 0.6, 8, z, 0.42, mat('#718b99', 0.2, 0.3));
  }
  box(-150, -220, 920, 1020, -3.15, 0.12, mat('#9ca69a'));
  ctx.group = furniture;
  for (let [x, y, w, d] of [
    [154, 606, 168, 47],
    [154, 564, 40, 47],
    [198, 537, 85, 48],
    [350, 118, 106, 86],
    [136, 155, 38, 100],
    [209, 110, 116, 31],
    [62, 347, 70, 86],
    [496, 378, 18, 83],
    [591, 418, 27, 83],
    [324, 437, 62, 27],
  ])
    contactShadow(x, y, w, d, 0.18);
  // V26 surface detail: cabinet door reveals and handles, radiator valves and window cross rails.
  // These are attached to the original furniture/wall faces; no new floor obstacles.
  const seamDark = mat('#aaa298', 0.83),
    brushed = mat('#c4c6c3', 0.37, 0.68, metaltex);
  for (let y of [399, 420, 441]) box(514.05, y, 0.22, 0.38, 0.12, 0.69, seamDark);
  for (let y of [115, 145, 185, 215, 245, 275]) {
    if (y > 145 && y < 181) continue;
    box(600.15, y, 0.35, 1.5, 1.55, 0.085, brushed);
  }
  for (let y of [84, 213]) {
    soft(354, y + 25.0, 16, 0.55, 0.245, 0.023, brushed, 0.004);
    soft(354, y + 25.0, 16, 0.55, 0.4, 0.023, brushed, 0.004);
  }
  // Flush support rails behind the media console and upper shelf. TV stays on the same wall.
  box(168, 471.9, 145, 0.7, 0.24, 0.13, beige);
  box(195, 471.95, 93, 0.7, 1.04, 0.24, black);
  // Fine silicone joint around the wet room glazing, under existing screen.
  box(397, 399, 0.78, 64, 0.033, 0.014, mat('#aeb6b4', 0.58));
  // Kitchen induction display and subtle screen markings, at the existing cooktop surface.
  for (let y of [253, 258, 263, 268]) box(591, y, 0.45, 1.1, 0.922, 0.0015, mat('#a3a6a4', 0.65));
  // Existing bathroom shower fittings, no new geometry in the circulation path.
  for (let i = 0; i < 5; i++)
    for (let j = 0; j < 5; j++) {
      let dx = (i - 2) * 1.9,
        dy = (j - 2) * 1.9;
      if (dx * dx + dy * dy < 31) cylinder(418 + dx, 448 + dy, 0.25, 2.008, 0.005, black);
    }
  // ---------------------------------------------------------------------------------------------
  // Interactive state. Horizontal bounds are in plan units (1 unit = 1.9 cm).
  let poleMode = false,
    extended = false,
    office1BedOpen = false,
    office2BedOpen = false,
    deskMoved = false;

  // D1 inner east wall face x=336. Desk right edge <=325 in every state.
  function applyOffice1Layout() {
    const offset = deskMoved ? -20 : 0;
    office1Desk.position.set(offset * S, 0, 0);
    office1DeskObstacle.splice(0, 4, 209 + offset, 110, 116, 31);
    office1Trundle.visible = office1BedOpen;
    office1TrundleObstacle.splice(0, 4, ...(office1BedOpen ? [174, 155, 38, 100] : [-999, -999, 0, 0]));
    // The desk is 14 units north of the bed; no automatic move into the east wall is needed.
    const c = poleMode ? [313, 157] : [270 + offset, 156];
    officeChair.position.copy(P(...c, 0));
    officeChairObstacle.splice(0, 4, c[0] - 13, c[1] - 13, 26, 26);
  }
  function applyOffice2Layout() {
    // Bel: fixed desk against the inside face of the north wall (y319).
    // Desktop y319..347 in both modes. Extended bed begins at y352.
    // The desk, its accessories and collision footprint never move with the bed.
    const dy = -7;
    office2Desk.position.set(0, 0, dy * S);
    office2DeskObstacle.splice(0, 4, 112, 326 + dy, 81, 28);
    office2Trundle.visible = office2BedOpen;
    office2BedObstacle.splice(0, 4, ...(office2BedOpen ? [109, 352, 47, 86] : [-999, -999, 0, 0]));
    const offset = office2BedOpen ? 27 : 0,
      cy = office2BedOpen ? -8 : 0;
    office2Chair.position.set(offset * S, 0, cy * S);
    office2ChairObstacle.splice(0, 4, 139 + offset, 363 + cy, 26, 26);
  }
  const togglePoleMode = () => {
    poleMode = !poleMode;
    if (poleMode) {
      office1BedOpen = false;
      deskMoved = false;
    }
    poleGuide.visible = poleMode;
    applyOffice1Layout();
    changed();
  };
  const togglePoleCircle = () => {
    poleGuide.visible = !poleGuide.visible;
    changed();
  };
  const toggleDiningTable = () => {
    extended = !extended;
    tableGroups[0].visible = !extended;
    tableGroups[1].visible = extended;
    changed();
  };
  const toggleOffice1Bed = () => {
    office1BedOpen = !office1BedOpen;
    if (office1BedOpen) {
      poleMode = false;
      poleGuide.visible = false;
      deskMoved = false;
    }
    applyOffice1Layout();
    changed();
  };
  const toggleOffice1Desk = () => {
    deskMoved = !deskMoved;
    if (deskMoved) {
      poleMode = false;
      poleGuide.visible = false;
    }
    applyOffice1Layout();
    changed();
  };
  const toggleOffice2Bed = () => {
    office2BedOpen = !office2BedOpen;
    applyOffice2Layout();
    changed();
  };
  applyOffice1Layout();
  applyOffice2Layout();

  return {
    actions: {
      extendTable: { active: () => extended, toggle: toggleDiningTable },
      office1Bed: { active: () => office1BedOpen, toggle: toggleOffice1Bed },
      office1Desk: { active: () => deskMoved, toggle: toggleOffice1Desk },
      office2Bed: { active: () => office2BedOpen, toggle: toggleOffice2Bed },
      poleMode: { active: () => poleMode, toggle: togglePoleMode },
      poleCircle: { active: () => poleGuide.visible, toggle: togglePoleCircle },
    },
    // The dining table is elliptical, so it has its own collision test (and grows when extended).
    blocked: (a, b) => ((a - 429) / 31) ** 2 + ((b - 580) / (extended ? 47 : 31)) ** 2 < 1,
    drawMap(mc) {
      mc.beginPath();
      mc.ellipse(429, 580, 26.3, extended ? 42 : 26.3, 0, 0, Math.PI * 2);
      mc.fill();
    },
  };
}
