const figure = document.querySelector('#wingclip');
const viewer = figure.querySelector('.viewer');
const dialog = figure.querySelector('dialog');
const photo = figure.querySelector('img');
const canvas = viewer.querySelector('.network');
const ctx = canvas.getContext('2d');
const detail = viewer.querySelector('.detail');
const exposure = 2 ** -.9;
const inspector = viewer.querySelector('.inspector');
const mosaic = inspector.querySelector('.face-body');
const results = inspector.querySelector('.results');
const resultTitle = inspector.querySelector('.result-title');
const chart = results.querySelector('.chart');
const list = results.querySelector('.ranking');
const readout = results.querySelector('output');
const matrix = mosaic.querySelector('.matrix');
const features = mosaic.querySelector('.features');
const channelInfo = mosaic.querySelector('output');
const volumes = [];
const gridExtent = 13; // Scene units across a patch grid.
const patchCount = 14 * 14;
const channels = 512;
const layerSize = patchCount * channels;
const blockCount = 12;
const vectorSize = 768;
const summary = blockCount + 1;
const embedding = summary + 1;
const output = embedding + 1;
const input = -1;
const isLayer = id => Number.isInteger(id) && id >= 0 && id <= blockCount;
const targets = new Map();
const outputLabels = [];
const species = 10994;
const linkCount = 4;
const attention = [];
const egrets = [
  { name: 'Chinese Egret', color: '#ffd681' },
  { name: 'Little Egret', color: '#76e6cf' }
];
let scores, ranking, speciesNames, vectorPeak;
let selected = null;
let patchIndex = null;
let pinned = false;
let photoInverse, focusBlock = null;
const palette = ['#403695', '#235fc5', '#1288c3', '#0aa6ae', '#09c6a6', '#38d77c', '#a1dc40', '#f4dd34', '#ffe586'];
const colorIndex = value => Math.min(palette.length - 1, Math.floor(value * palette.length));
const dotOpacity = index => .60 + index * .045;
const origin = { yaw: .61, pitch: .32, zoom: 1, x: 0, y: 0 };
const camera = { ...origin };
let width, height, scale, frame;
let right, down;

// Batch the dots by color so orbiting doesn't require a style change per channel.
function volume(x, length, size, depth = size) {
  const points = palette.map(() => []);
  function point(u, v, w) {
    return [x + length * u, size * v, depth * w];
  }
  function add(coords, value) {
    points[colorIndex(value)].push(...coords);
  }
  return { x, length, size, depth, points, point, add };
}

// Token zero is the class token above the 14 x 14 grid.
function blockPoint(block, tokenIndex, channel) {
  if (tokenIndex === 0) return block.point((channel % 32) / 31 - .5, .56, (Math.floor(channel / 32) - 7.5) / 64);
  const patch = tokenIndex - 1;
  return block.point(channel / 511 - .5, (6.5 - Math.floor(patch / 14)) / 14, (6.5 - patch % 14) / 14);
}

// Color encodes magnitude in both views. Bar direction shows the sign.
function vector(x, values) {
  const box = volume(x, values.length / 64 * .75, 3.5);
  box.values = values;
  box.dots = Array.from(values, (value, i) => {
    const k = colorIndex(Math.abs(value) / vectorPeak);
    return {
      position: box.point((Math.floor(i / 64) + .5) * 64 / values.length - .5,
        (i % 8 - 3.5) / 8, (Math.floor(i / 8) % 8 - 3.5) / 8),
      color: palette[k],
      alpha: dotOpacity(k)
    };
  });
  return box;
}

function unpack(buffer) {
  const data = new Uint8Array(buffer);
  const layers = blockCount + 1; // Include the patch embedding.
  const calibrationBytes = (1 + channels) * Float32Array.BYTES_PER_ELEMENT;
  const scoreOffset = layers * (calibrationBytes + layerSize + channels) + (channels + vectorSize) * 4;
  const linkOffset = scoreOffset + species * 4;
  const keys = patchCount * linkCount;
  const blockBytes = keys * 3 + patchCount * 4;
  const speciesOffset = linkOffset + blockCount * blockBytes;
  const namesOffset = speciesOffset + egrets.length * 2;
  if (data.length <= namesOffset) throw new Error('Unexpected WingCLIP trace size');
  speciesNames = new TextDecoder().decode(data.subarray(namesOffset)).split('\n');
  if (speciesNames.length !== species) throw new Error('Unexpected WingCLIP species count');
  for (let start = linkOffset; start < speciesOffset; start += blockBytes) {
    const cls = new Float32Array(buffer, start + keys * 3, patchCount);
    attention.push({
      keys: data.subarray(start, start + keys),
      weights: new Uint16Array(buffer, start + keys, keys),
      cls,
      strongest: Array.from(cls.keys()).sort((a, b) => cls[b] - cls[a]).slice(0, 6)
    });
  }
  let offset = 0;
  for (let layer = 0; layer < layers; layer++) {
    const x = -34 + layer * 4.85;
    const block = volume(x, 3.35, gridExtent);
    volumes.push(block);
    const calibration = new Float32Array(buffer, offset, 1 + channels);
    offset += calibrationBytes;
    unpackLight(block, calibration[0], calibration.subarray(1), data.subarray(offset, offset + layerSize));
    offset += layerSize;
    // The extra class token isn't an image patch. Show it just above the grid.
    for (let i = 0; i < 512; i++) {
      block.add(blockPoint(block, 0, i), data[offset++] / 255);
    }
  }
  const vectors = new Float32Array(buffer, offset, channels + vectorSize);
  vectorPeak = Math.max(...vectors.map(Math.abs));
  volumes.push(vector(31, vectors.subarray(0, channels)));
  volumes.push(vector(41, vectors.subarray(channels)));
  scores = new Float32Array(buffer, scoreOffset, species);
  ranking = Array.from(scores.keys()).sort((a, b) => scores[b] - scores[a]);
  const floor = scores[ranking[Math.floor(species / 2)]];
  const result = volume(53, 2, 16, 2);
  result.colors = new Uint8Array(species);
  volumes.push(result);
  scores.forEach((score, i) => {
    const strength = Math.max(0, (score - floor) / (scores[ranking[0]] - floor));
    result.colors[i] = colorIndex(strength);
    result.add(scorePoint(i), strength);
  });
  const rows = new Uint16Array(buffer, speciesOffset, egrets.length);
  egrets.forEach((bird, i) => { bird.point = scorePoint(rows[i]); });
}

function scorePoint(i) {
  return volumes[output].point((i % 8 - 3.5) / 8, .5 - i / species, (Math.floor(i / 8) % 8 - 3.5) / 8);
}

// Normalize each layer separately. The fourth-power curve keeps weak features
// translucent; the linear term lets them contribute even at low intensity.
function unpackLight(block, level, step, codes) {
  block.values = new Float32Array(layerSize);
  block.light = new Float32Array(layerSize);
  let sum = 0;
  for (let i = 0; i < layerSize; i++) {
    const value = codes[i] * codes[i] * step[i % channels] / level;
    block.values[i] = value;
    const power = value * value * value * value;
    block.light[i] = power / (1 + .45 * power) + .001 * value;
    sum += block.light[i];
  }
  const gain = .018 * layerSize / sum;
  for (let i = 0; i < layerSize; i++) block.light[i] *= gain;
}

// Precompute a color ramp shared by the additive view and the mosaic.
const colors = new Uint32Array(8192);
const rgba = new Uint8ClampedArray(colors.buffer);
const ramp = [[0, 0, 0], [20, 18, 71], [18, 69, 163], [11, 167, 208],
  [35, 229, 169], [187, 248, 99], [255, 228, 95], [255, 254, 213]];
for (let i = 0; i < colors.length; i++) {
  const t = (ramp.length - 1) * (i / (i + 360)) ** .68;
  const k = Math.floor(t);
  for (let j = 0; j < 3; j++) {
    rgba[i * 4 + j] = ramp[k][j] + (ramp[k + 1][j] - ramp[k][j]) * (t - k);
  }
  rgba[i * 4 + 3] = 255;
}
const color = value => colors[Math.min(colors.length - 1, Math.round(value))];

const xray = document.createElement('canvas');
const lightCtx = xray.getContext('2d', { alpha: false });
const halo = document.createElement('canvas');
const haloCtx = halo.getContext('2d', { alpha: false });
let energy, image, pixels, lastProjection;

// Project every channel at its own depth. Distribute subpixel lights across
// four neighbors and add in linear space before applying the color ramp.
function accumulateLight(ratio, focus) {
  const { width: w, height: h } = xray;
  energy.fill(0);
  for (let layer = 0; layer <= blockCount; layer++) {
    const block = volumes[layer];
    const gain = focus !== null && focus !== layer ? .13 : 1;
    const step = scale * ratio * block.length / (channels - 1);
    const dx = right[0] * step, dy = down[0] * step;
    for (let patch = 0; patch < patchCount; patch++) {
      const [a, b] = project(...blockPoint(block, patch + 1, 0));
      let x = a * ratio - .5, y = b * ratio - .5;
      const start = patch * channels;
      for (let i = start; i < start + channels; i++, x += dx, y += dy) {
        if (x < 0 || y < 0 || x >= w - 1 || y >= h - 1) continue;
        const ix = Math.floor(x), iy = Math.floor(y), j = iy * w + ix;
        const fx = x - ix, fy = y - iy, light = block.light[i] * gain;
        const r = light * fx, l = light - r;
        energy[j] += l * (1 - fy);
        energy[j + 1] += r * (1 - fy);
        energy[j + w] += l * fy;
        energy[j + w + 1] += r * fy;
      }
    }
  }
}

function drawXray() {
  // Bound the pixel budget in full screen and enlarge the light spots on zoom.
  const ratio = Math.min(2, Math.max(.5, 14 / scale), Math.sqrt(2400000 / (width * height)));
  const w = Math.max(1, Math.round(width * ratio)), h = Math.max(1, Math.round(height * ratio));
  const focus = isLayer(selected) ? selected : null;
  const projection = [width, height, scale, camera.yaw, camera.pitch, camera.x, camera.y, focus].join(':');
  if (lastProjection !== projection) {
    if (!image || xray.width !== w || xray.height !== h) {
      xray.width = w;
      xray.height = h;
      halo.width = Math.max(1, w >> 3);
      halo.height = Math.max(1, h >> 3);
      energy = new Float32Array(w * h);
      image = lightCtx.createImageData(w, h);
      pixels = new Uint32Array(image.data.buffer);
    }
    accumulateLight(ratio, focus);
    const gain = exposure * 1190 * Math.min(3, (scale * ratio / 14) ** 1.48);
    for (let i = 0; i < pixels.length; i++) pixels[i] = color(energy[i] * gain);
    lightCtx.putImageData(image, 0, 0);
    haloCtx.imageSmoothingQuality = 'high';
    haloCtx.drawImage(xray, 0, 0, halo.width, halo.height);
    lastProjection = projection;
  }
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = patchIndex !== null ? .2 : selected !== null && focus === null ? .52 : 1;
  ctx.drawImage(xray, 0, 0, width, height);
  ctx.globalAlpha *= .34;
  ctx.drawImage(halo, 0, 0, width, height);
  ctx.restore();
}

// Orthographic projection, with the model running along the world X axis.
function project(x, y, z) {
  return [
    width / 2 + camera.x + scale * (x * right[0] + z * right[2]),
    height / 2 + camera.y + scale * (x * down[0] + y * down[1] + z * down[2])
  ];
}

function photoPoint(u, v) {
  return project(-49, -v, -u);
}

function photoPatch(i) {
  return photoPoint((i % 14 - 6.5) * 22 / 14, (Math.floor(i / 14) - 6.5) * 22 / 14);
}

function drawPhoto() {
  const start = photoPoint(-11, -11), across = photoPoint(-10, -11), below = photoPoint(-11, -10);
  ctx.save();
  const transform = [across[0] - start[0], across[1] - start[1],
    below[0] - start[0], below[1] - start[1], ...start];
  ctx.transform(...transform);
  photoInverse = new DOMMatrix(transform).inverse();
  ctx.drawImage(photo, 0, 0, 22, 22);
  ctx.strokeStyle = '#020e212e';
  ctx.lineWidth = .6 / scale;
  ctx.beginPath();
  for (let i = 1; i < 14; i++) {
    const t = 22 * i / 14;
    ctx.moveTo(t, 0);
    ctx.lineTo(t, 22);
    ctx.moveTo(0, t);
    ctx.lineTo(22, t);
  }
  ctx.stroke();
  ctx.strokeStyle = selected === input ? '#ffd681' : '#fff0c6';
  ctx.lineWidth = 1 / scale;
  ctx.strokeRect(0, 0, 22, 22);
  if (patchIndex !== null) {
    const step = 22 / 14;
    const square = i => [i % 14 * step, Math.floor(i / 14) * step, step, step];
    ctx.fillStyle = '#05101b70';
    ctx.beginPath();
    ctx.rect(0, 0, 22, 22);
    ctx.rect(...square(patchIndex));
    ctx.fill('evenodd');
    if (focusBlock !== null) {
      ctx.fillStyle = '#76e6cf66';
      ctx.strokeStyle = '#76e6cf';
      ctx.lineWidth = 1.25 / scale;
      for (let i = 0; i < linkCount; i++) {
        const key = attention[focusBlock - 1].keys[patchIndex * linkCount + i];
        ctx.fillRect(...square(key));
        ctx.strokeRect(...square(key));
      }
    }
    ctx.strokeStyle = '#fff29e';
    ctx.lineWidth = 2 / scale;
    ctx.strokeRect(...square(patchIndex));
  }
  ctx.restore();
}

function drawPatchGrid({ x, length, size }) {
  const face = x - length / 2;
  const edge = size / 2;
  ctx.beginPath();
  for (let i = 1; i < 14; i++) {
    const t = size * i / 14 - edge;
    ctx.moveTo(...project(face, t, -edge));
    ctx.lineTo(...project(face, t, edge));
    ctx.moveTo(...project(face, -edge, t));
    ctx.lineTo(...project(face, edge, t));
  }
  ctx.lineWidth = .65;
  ctx.strokeStyle = '#b3e6de59';
  ctx.stroke();
}

function patchPoint(x, i) {
  return project(x, (6.5 - Math.floor(i / 14)) * gridExtent / 14, (6.5 - i % 14) * gridExtent / 14);
}

function drawLinks() {
  const cls = x => project(x, .56 * gridExtent, 0);
  const first = volumes[0];
  ctx.lineWidth = .55;
  ctx.beginPath();
  for (let i = 0; i < patchCount; i += 5) {
    ctx.moveTo(...photoPatch(i));
    ctx.lineTo(...patchPoint(first.x - first.length / 2, i));
  }
  ctx.strokeStyle = selected === 0 ? '#ffe9bdcc' : '#ffe9bd28';
  ctx.stroke();
  for (let j = 0; j < blockCount; j++) {
    const from = volumes[j], to = volumes[j + 1];
    const left = from.x + from.length / 2, end = to.x - to.length / 2;
    const { keys, strongest } = attention[j];
    // Sample every fifth output patch and trace its strongest other input.
    ctx.beginPath();
    for (let i = 0; i < patchCount; i += 5) {
      ctx.moveTo(...patchPoint(left, keys[i * linkCount]));
      ctx.lineTo(...patchPoint(end, i));
    }
    ctx.strokeStyle = selected === j + 1 ? '#8fffe3da' : '#b0dce322';
    ctx.stroke();
    ctx.beginPath();
    for (const source of strongest) {
      ctx.moveTo(...patchPoint(left, source));
      ctx.lineTo(...cls(end));
    }
    ctx.moveTo(...cls(left));
    ctx.lineTo(...cls(end));
    ctx.strokeStyle = selected === token(j + 1) || selected === j + 1 ? '#ffda81' : '#ffda8144';
    ctx.stroke();
  }
}

function drawVolume(index) {
  const { x, length, size, depth, points, dots } = volumes[index];
  const active = selected === index;
  ctx.beginPath();
  for (const a of [-1, 1]) {
    for (const b of [-1, 1]) {
      const u = x + a * length / 2, v = a * size / 2, w = b * depth / 2;
      ctx.moveTo(...project(x - length / 2, v, w));
      ctx.lineTo(...project(x + length / 2, v, w));
      ctx.moveTo(...project(u, -size / 2, w));
      ctx.lineTo(...project(u, size / 2, w));
      ctx.moveTo(...project(u, b * size / 2, -depth / 2));
      ctx.lineTo(...project(u, b * size / 2, depth / 2));
    }
  }
  ctx.strokeStyle = active ? '#c4fff5' : '#e7dab290';
  ctx.lineWidth = active ? 1.5 : .9;
  ctx.stroke();
  if (active) {
    ctx.fillStyle = '#76e6cf1c';
    ctx.fill(targets.get(index).path);
  }
  if (dots) {
    ctx.save();
    for (const dot of dots) {
      const [px, py] = project(...dot.position);
      const radius = Math.max(.46, scale * .06) * (.95 + dot.alpha * .45);
      ctx.fillStyle = dot.color;
      ctx.globalAlpha = dot.alpha * (selected === null || active ? 1 : .57);
      ctx.fillRect(px - radius, py - radius, radius * 2, radius * 2);
    }
    ctx.restore();
    return;
  }
  const cx = width / 2 + camera.x, cy = height / 2 + camera.y;
  // Edge-on, all 14 columns line up. Give each row a little more height
  // without jittering the points away from their actual patch coordinates.
  const stretch = size === gridExtent ? 1 + 1.15 * Math.abs(right[0] * down[1]) ** 8 : 1;
  for (let k = 0; k < points.length; k++) {
    const p = points[k];
    const radius = Math.max(.46, scale * .06) * (.95 + k / 18);
    const ry = radius * stretch;
    ctx.fillStyle = palette[k];
    const dim = patchIndex !== null && index < summary ? .14 : .57;
    ctx.globalAlpha = active ? 1 : dotOpacity(k) * (selected === null ? 1 : dim);
    for (let i = 0; i < p.length; i += 3) {
      const px = cx + scale * (right[0] * p[i] + right[2] * p[i + 2]);
      const py = cy + scale * (down[0] * p[i] + down[1] * p[i + 1] + down[2] * p[i + 2]);
      ctx.fillRect(px - radius, py - ry, radius * 2, ry * 2);
    }
  }
  ctx.globalAlpha = 1;
}

const token = i => `token-${i}`;

function region(id, corners) {
  const xs = corners.map(p => p[0]), ys = corners.map(p => p[1]);
  const left = Math.min(...xs), top = Math.min(...ys);
  const right = Math.max(...xs), bottom = Math.max(...ys);
  const path = new Path2D();
  for (const p of corners) path.lineTo(...p);
  path.closePath();
  targets.set(id, { path, corners, left, right, top, bottom, x: (left + right) / 2, y: (top + bottom) / 2 });
}

// The silhouette of an orthographically projected box is a hexagon.
function projectTargets() {
  targets.clear();
  region(input, [photoPoint(-11, -11), photoPoint(11, -11), photoPoint(11, 11), photoPoint(-11, 11)]);
  volumes.forEach(({ x, length, size, depth }, i) => {
    const a = Math.sign(right[0] || 1) * length / 2;
    const b = Math.sign(right[2] || 1) * depth / 2;
    const h = size / 2;
    const turn = a * down[0] < b * down[2] ? 1 : -1;
    region(i, [project(x - a, h, -b), project(x + a * turn, h, -b * turn),
      project(x + a, h, b), project(x + a, -h, b), project(x - a * turn, -h, b * turn),
      project(x - a, -h, -b)]);
    // The two top edges swap order on rotation. The opposite edges are
    // three corners later, along the bottom of the projected silhouette.
    targets.get(i).lengthEdge = turn === 1 ? 0 : 1;
    if (i <= blockCount) {
      const y = .56 * gridExtent, z = gridExtent / 8;
      region(token(i), [project(x - a, y, -z), project(x + a, y, -z),
        project(x + a, y, z), project(x - a, y, z)]);
    }
  });
}

function pick(x, y) {
  if (outputLabels.some(l => Math.abs(x - l.x) <= l.half && Math.abs(y - l.y) < 12)) return output;
  let nearest = null, distance = Infinity;
  ctx.save();
  ctx.resetTransform();
  ctx.lineWidth = 10;
  for (const [id, box] of targets) {
    if (x < box.left - 5 || x > box.right + 5 || y < box.top - 5 || y > box.bottom + 5) continue;
    const inside = ctx.isPointInPath(box.path, x, y);
    if (!inside && !ctx.isPointInStroke(box.path, x, y)) continue;
    const d = Math.hypot(x - box.x, y - box.y) + (inside ? 0 : 6);
    if (d < distance) {
      nearest = id;
      distance = d;
    }
  }
  ctx.restore();
  return nearest;
}

function explore(e, tap) {
  const x = e.offsetX, y = e.offsetY;
  const point = photoInverse.transformPoint({ x, y });
  if (point.x >= 0 && point.x < 22 && point.y >= 0 && point.y < 22) {
    const patch = Math.floor(point.y * 14 / 22) * 14 + Math.floor(point.x * 14 / 22);
    if (tap && pinned && patchIndex === patch) return select(null);
    select(input, patch, tap);
  } else {
    const id = pick(x, y);
    if (tap && Number.isInteger(id) && id >= 0) return inspect(id);
    if (pinned && id !== null) return inspectPinned(id);
    select(tap && e.pointerType === 'touch' && id === selected ? null : id);
  }
}

function inspectPinned(id) {
  const block = typeof id === 'string' ? Number(id.slice('token-'.length)) : id;
  if (block >= summary) return select(id, patchIndex, true);
  select(input, patchIndex, true, block > 0 ? block : null);
}

function patchName(patch) {
  return String.fromCharCode(65 + patch % 14) + (1 + Math.floor(patch / 14));
}

function attentionShare(layer, patch) {
  const percent = attention[layer - 1].cls[patch] * 100;
  return percent < .01 ? '<0.01%' : `${percent.toFixed(2)}%`;
}

function describe(id) {
  if (id === input && patchIndex !== null) {
    const cell = patchName(patchIndex);
    if (focusBlock !== null) {
      const share = attentionShare(focusBlock, patchIndex);
      return [`Patch ${cell} · Block ${focusBlock}`, `Class token attention to ${cell}: ${share}`];
    }
    return [`Patch ${cell} · ${pinned ? 'Pinned' : '16 × 16 px'}`, pinned
      ? 'Pick a block to inspect its attention.'
      : 'Teal: patches. Gold: class token.'];
  }
  if (id === input) return ['224 × 224 crop', '196 patches, each 16 × 16 pixels.'];
  if (id === 0) return ['Patch embeddings', '512 filters per patch. Select to open the mosaic.'];
  if (typeof id === 'string') return ['Class token', 'A running summary of the photo.'];
  if (id === summary) return ['Image summary', 'The final class token after normalization.'];
  if (id === embedding) return ['Image vector', 'The photo’s coordinates in the same space as the species names.'];
  if (id === output) return ['Species scores', 'One dot per species. Select to spread the dots out by score.'];
  return [`Transformer block ${id} of 12`, '512 features per patch. Select to open the mosaic.'];
}

function select(id, patch = null, pin = false, block = null) {
  if (selected === id && patchIndex === patch && pinned === pin && focusBlock === block) return;
  selected = id;
  patchIndex = patch;
  pinned = pin;
  focusBlock = block;
  detail.hidden = id === null;
  if (id !== null) {
    const [title, body] = describe(id);
    detail.querySelector('strong').textContent = title;
    detail.querySelector('span').textContent = body;
  }
  redraw();
}

// Each patch occupies 32 columns by 16 rows in the texture, in channel order.
const texture = document.createElement('canvas');
texture.width = 14 * 32;
texture.height = 14 * 16;
const textureCtx = texture.getContext('2d');
const cells = textureCtx.createImageData(texture.width, texture.height);
const cellColors = new Uint32Array(cells.data.buffer);
const matrixCtx = matrix.getContext('2d');
const mapCtx = mosaic.querySelector('.patch-map').getContext('2d');
const featureCtx = features.getContext('2d');
let face, cell = 73, locked = false;

function paintMosaic() {
  const values = volumes[face].values;
  const gain = exposure * 5600;
  for (let p = 0; p < patchCount; p++) {
    const base = Math.floor(p / 14) * 16 * texture.width + p % 14 * 32;
    for (let i = 0; i < channels; i++) {
      const value = values[p * channels + i];
      cellColors[base + Math.floor(i / 32) * texture.width + i % 32] = color(value * value * gain);
    }
  }
  textureCtx.putImageData(cells, 0, 0);
  paintPatch();
}

function markPatch(context) {
  const size = context.canvas.width / 14;
  const x = cell % 14 * size, y = Math.floor(cell / 14) * size;
  context.strokeStyle = '#050809';
  context.lineWidth = 8;
  context.strokeRect(x, y, size, size);
  context.strokeStyle = '#ffe58f';
  context.lineWidth = 4;
  context.strokeRect(x, y, size, size);
}

function paintPatch() {
  matrixCtx.imageSmoothingEnabled = false;
  matrixCtx.drawImage(texture, 0, 0, matrix.width, matrix.height);
  matrixCtx.fillStyle = '#030810be';
  for (let p = 1; p < 14; p++) {
    matrixCtx.fillRect(64 * p - 1, 0, 2, matrix.height);
    matrixCtx.fillRect(0, 64 * p - 1, matrix.width, 2);
  }
  markPatch(matrixCtx);
  mapCtx.drawImage(photo, 0, 0, mapCtx.canvas.width, mapCtx.canvas.height);
  markPatch(mapCtx);
  featureCtx.imageSmoothingEnabled = false;
  featureCtx.drawImage(texture, cell % 14 * 32, Math.floor(cell / 14) * 16, 32, 16,
    0, 0, features.width, features.height);
  mosaic.querySelector('strong').textContent = `Patch ${patchName(cell)} · 512 channels${locked ? ' · Pinned' : ''}`;
  mosaic.querySelector('.share').textContent = face
    ? `Class token attention: ${attentionShare(face, cell)}` : 'Before self-attention';
  channelInfo.textContent = locked ? 'Select again to unpin' : 'Select a patch to pin it';
}

function inspect(id) {
  const opening = inspector.hidden;
  const animate = opening && !isLayer(id) && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (opening) {
    locked = pinned;
    if (locked) cell = patchIndex;
    select(null);
    canvas.inert = true;
    viewer.querySelector('.tools').hidden = true;
    if (animate) canvas.style.height = `${canvas.clientHeight}px`;
    viewer.classList.add('inspecting');
    inspector.hidden = false;
  } else {
    stopUnfolding();
  }
  face = id;
  const layer = isLayer(face);
  viewer.classList.toggle('showing-result', !layer);
  mosaic.hidden = inspector.querySelector('.layers').hidden = !layer;
  results.hidden = resultTitle.hidden = layer;
  if (!layer) return showResults(animate);
  inspector.querySelector('.block-name').textContent = face ? `Block ${face} of ${blockCount}` : 'Patch embeddings';
  paintMosaic();
  if (opening) matrix.focus({ preventScroll: true });
}

function closeInspector() {
  if (inspector.hidden) return;
  stopUnfolding();
  inspector.hidden = true;
  viewer.classList.remove('inspecting', 'showing-result');
  viewer.querySelector('.tools').hidden = false;
  canvas.inert = false;
  if (locked) select(input, cell, true, isLayer(face) && face > 0 ? face : null);
  canvas.focus({ preventScroll: true });
  redraw();
}

function pointerCell(e, cols, rows) {
  const box = e.currentTarget.getBoundingClientRect();
  const index = (pos, count) => Math.max(0, Math.min(count - 1, Math.floor(pos * count)));
  return index((e.clientX - box.left) / box.width, cols) + cols * index((e.clientY - box.top) / box.height, rows);
}

matrix.onpointerdown = e => {
  const next = pointerCell(e, 14, 14);
  locked = !locked || next !== cell;
  cell = next;
  paintPatch();
};
matrix.onpointermove = e => {
  if (locked || e.pointerType === 'touch') return;
  const next = pointerCell(e, 14, 14);
  if (next === cell) return;
  cell = next;
  paintPatch();
};
features.onpointerdown = features.onpointermove = e => {
  const channel = pointerCell(e, 32, 16);
  const value = volumes[face].values[cell * channels + channel];
  channelInfo.textContent = `Channel ${channel + 1} · ${value.toFixed(3)} relative strength`;
};
function stepFace(step) {
  const first = isLayer(face) ? 0 : summary;
  const count = isLayer(face) ? blockCount + 1 : 3;
  inspect(first + (face - first + step + count) % count);
}
inspector.querySelector('[data-action=previous]').onclick = () => stepFace(-1);
inspector.querySelector('[data-action=next]').onclick = () => stepFace(1);
inspector.querySelector('[data-action=back]').onclick = closeInspector;
const patchStep = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -14, ArrowDown: 14 };
viewer.addEventListener('keydown', e => {
  if (inspector.hidden) return;
  if (e.key === 'Escape') closeInspector();
  else if (e.key === '[' || e.key === ']') stepFace(e.key === '[' ? -1 : 1);
  else if (e.target === matrix && (e.key === ' ' || patchStep[e.key])) {
    if (e.key === ' ') locked = !locked;
    else cell = (cell + patchStep[e.key] + patchCount) % patchCount;
    paintPatch();
  } else return;
  e.preventDefault();
  e.stopPropagation();
});

const plot = document.createElement('canvas');
const plotCtx = plot.getContext('2d');
const chartCtx = chart.getContext('2d');
let unfoldFrame, points, cursor, vectorGrid, slicePinned;

function stopUnfolding() {
  cancelAnimationFrame(unfoldFrame);
  canvas.style.height = '';
  results.classList.remove('unfolding');
  chart.style.transform = '';
}

function highlight(index) {
  cursor = index;
  const { x, y } = points[index];
  const tower = face === output;
  const value = tower ? scores[ranking[index]] : volumes[face].values[index];
  const label = tower ? `#${index + 1} · ${speciesNames[ranking[index]]}` : `Value ${index + 1}`;
  readout.textContent = `${label} · ${value > 0 && !tower ? '+' : ''}${value.toFixed(6)}`;
  chart.setAttribute('aria-valuenow', index + 1);
  chart.setAttribute('aria-valuetext', readout.textContent);
  chartCtx.clearRect(0, 0, chart.clientWidth, chart.clientHeight);
  chartCtx.drawImage(plot, 0, 0, chart.clientWidth, chart.clientHeight);
  chartCtx.beginPath();
  if (tower) chartCtx.arc(x, y, 5, 0, 2 * Math.PI);
  else {
    drawSlice(index);
    const { cell } = vectorGrid;
    chartCtx.beginPath();
    chartCtx.rect(x - cell / 2, y - cell / 2, cell, cell);
  }
  chartCtx.strokeStyle = '#061012';
  chartCtx.lineWidth = 3;
  chartCtx.stroke();
  chartCtx.strokeStyle = '#fff';
  chartCtx.lineWidth = 1.5;
  chartCtx.stroke();
}

function ease(t) {
  const progress = Math.max(0, Math.min(1, t));
  return progress * progress * (3 - 2 * progress);
}

// Move the selected object from its actual screen position to the center
// of the chart before rearranging its points.
function unfold(animate, duration, paint) {
  const w = chart.clientWidth, h = chart.clientHeight;
  const [cx, cy] = project(volumes[face].x, 0, 0);
  const box = chart.getBoundingClientRect(), stage = canvas.getBoundingClientRect();
  const shiftX = stage.left + cx - box.left - w / 2;
  const shiftY = stage.top + cy - box.top - h / 2;
  if (animate) {
    results.classList.add('unfolding');
    inspector.animate([{ backgroundColor: 'transparent' }, { backgroundColor: '#040909' }], 400);
  }
  const start = performance.now();
  function frame(now) {
    const elapsed = animate ? Math.min(now - start, duration) : duration;
    const shift = 1 - ease(elapsed / 450);
    chart.style.transform = `translate(${shiftX * shift}px, ${shiftY * shift}px)`;
    plotCtx.clearRect(0, 0, w, h);
    paint(elapsed);
    if (elapsed === duration) {
      stopUnfolding();
      highlight(cursor);
    } else {
      chartCtx.clearRect(0, 0, w, h);
      chartCtx.drawImage(plot, 0, 0, w, h);
      unfoldFrame = requestAnimationFrame(frame);
    }
  }
  frame(start);
}

function drawVector(w, h, animate) {
  const { dots, x } = volumes[face];
  const [cx, cy] = project(x, 0, 0);
  const slices = dots.length / 64;
  const columns = slices === 12 && w >= 490 ? 6 : 4;
  const rows = slices / columns;
  const gridHeight = h - Math.min(145, h * .36);
  const tile = Math.min(w / columns, gridHeight / rows);
  const pitch = Math.min(tile, w / slices);
  const left = (w - tile * columns) / 2, top = (gridHeight - tile * rows) / 2;
  const cell = (tile - 10) / 8;
  const tick = 10 ** Math.floor(Math.log10(vectorPeak));
  const limit = Math.ceil(vectorPeak * 2 / tick) * tick / 2;
  const inset = 32;
  const step = (w - 2 * inset) / 64;
  vectorGrid = { cell, limit, tick, gridHeight, inset, step, columns };
  points = dots.map(({ position, color, alpha }, i) => {
    const slice = Math.floor(i / 64);
    const col = i % 8, row = Math.floor(i / 8) % 8;
    const [px, py] = project(...position);
    return {
      startX: px - cx + w / 2, startY: py - cy + h / 2,
      stripX: w / 2 + (slice - slices / 2 + .5 + (col - 3.5) / 10) * pitch,
      stripY: h / 2 + (row - 3.5) * pitch / 10,
      x: left + slice % columns * tile + 5 + (col + .5) * cell,
      y: top + Math.floor(slice / columns) * tile + 5 + (row + .5) * cell,
      color, alpha
    };
  });
  unfold(animate, 1250, elapsed => {
    const open = ease((elapsed - 180) / 480);
    const wrap = ease((elapsed - 690) / 560);
    const size = 1.5 * (1 - open) + pitch / 12 * (open - wrap) + (cell - 1) * wrap;
    for (const p of points) {
      const x = p.startX * (1 - open) + p.stripX * (open - wrap) + p.x * wrap;
      const y = p.startY * (1 - open) + p.stripY * (open - wrap) + p.y * wrap;
      plotCtx.fillStyle = p.color;
      plotCtx.globalAlpha = p.alpha;
      plotCtx.fillRect(x - size / 2, y - size / 2, size, size);
    }
    plotCtx.globalAlpha = 1;
  });
}

// Keep the same scale for both vectors as well as every slice.
function drawSlice(index) {
  const g = chartCtx, w = chart.clientWidth, h = chart.clientHeight;
  const { cell, limit, tick, gridHeight, inset, step } = vectorGrid;
  const start = index - index % 64;
  const first = points[start];
  const baseline = (gridHeight + h + 18) / 2, height = (h - gridHeight - 36) / 2;
  const unit = height / limit;
  g.save();
  g.strokeStyle = '#d1e9ea';
  g.lineWidth = 1;
  g.strokeRect(first.x - cell / 2 - 3, first.y - cell / 2 - 3, cell * 8 + 5, cell * 8 + 5);
  g.font = '12px system-ui, sans-serif';
  g.textAlign = 'center';
  g.fillStyle = '#c4d1d5';
  g.fillText(`Values ${start + 1}–${start + 64}${slicePinned ? ' · Pinned' : ''}`, w / 2, gridHeight + 14);
  for (const sign of [-1, 0, 1]) {
    const y = baseline - sign * tick * unit;
    g.fillStyle = sign === 0 ? '#456064' : '#182528';
    g.fillRect(inset, y, w - 2 * inset, 1);
    g.fillStyle = '#a6b8bb';
    g.fillText(sign === 0 ? '0' : `${sign < 0 ? '−' : '+'}${tick}`, 14, y + 4);
  }
  for (let i = start; i < start + 64; i++) {
    const x = inset + (i - start) * step;
    const value = volumes[face].values[i];
    if (i === index) {
      g.fillStyle = '#ffffff30';
      g.fillRect(x, baseline - height, step, 2 * height);
    }
    g.fillStyle = i === index ? '#fff' : points[i].color;
    g.fillRect(x + .1 * step, baseline, step * .8, -value * unit);
  }
  g.restore();
}

// Start at the actual projected tower. First spread the dots horizontally
// by score while preserving their rows, then stack each bin vertically.
function drawDistribution(w, h, animate) {
  const g = plotCtx;
  const low = scores[ranking[species - 1]], high = scores[ranking[0]];
  const span = w - 24;
  const counts = new Uint16Array(Math.max(1, Math.floor(span / 2)));
  const [cx, cy] = project(volumes[output].x, 0, 0);
  const stack = new Uint16Array(species);
  const positions = scores.map((score, row) => {
    const fraction = (score - low) / (high - low);
    stack[row] = counts[Math.floor(fraction * (counts.length - 1))]++;
    return 12 + fraction * span;
  });
  const step = (h - 48) / Math.max(...counts);
  points = ranking.map(row => {
    const [x, y] = project(...scorePoint(row));
    return { x: positions[row], y: h - 30 - stack[row] * step, startX: x - cx + w / 2,
      startY: y - cy + h / 2, color: palette[volumes[output].colors[row]] };
  });
  unfold(animate, 1800, elapsed => {
    const spread = ease((elapsed - 350) / 750);
    const settle = ease((elapsed - 1100) / 700);
    g.globalAlpha = .8;
    for (let i = species - 1; i >= 0; i--) {
      const p = points[i];
      const x = p.startX + (p.x - p.startX) * spread;
      const y = p.startY + (p.y - p.startY) * settle;
      g.fillStyle = p.color;
      g.fillRect(x - .7, y - .7, 1.4, 1.4);
    }
    g.globalAlpha = spread;
    g.fillStyle = '#b7cbd6';
    g.textAlign = 'left';
    g.fillText(low.toFixed(3), 2, h - 13);
    g.textAlign = 'center';
    g.fillText('Similarity →', w / 2, h - 13);
    g.textAlign = 'right';
    g.fillText(high.toFixed(3), w - 2, h - 13);
    if (settle < 1) return;
    g.fillStyle = '#ffe586';
    for (const { x, y } of points.slice(0, 5)) {
      g.beginPath();
      g.arc(x, y, 2.5, 0, Math.PI * 2);
      g.fill();
    }
    const left = points[4].x - 6;
    g.strokeStyle = '#d9e0e794';
    g.beginPath();
    g.moveTo(left, h - 46);
    g.lineTo(left, h - 50);
    g.lineTo(w - 6, h - 50);
    g.lineTo(w - 6, h - 46);
    g.stroke();
    g.fillStyle = '#d9e0e7';
    g.fillText('Top 5', w - 5, h - 56);
  });
}

function showRanking(animate) {
  const low = scores[ranking[4]], high = scores[ranking[0]];
  list.replaceChildren();
  ranking.slice(0, 5).forEach((index, rank) => {
    const row = document.createElement('div');
    const score = scores[index];
    const line = document.createElement('i');
    line.style.setProperty('--score', `${100 * (score - low) / (high - low)}%`);
    const position = document.createElement('span');
    position.textContent = rank + 1;
    const label = document.createElement('span');
    label.textContent = speciesNames[index];
    row.append(position, label, line, score.toFixed(5));
    row.onpointerenter = row.onclick = () => {
      if (!results.classList.contains('unfolding')) highlight(rank);
    };
    list.append(row);
  });
  if (animate) list.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: 1650, fill: 'backwards' });
}

function drawResult(animate = false) {
  cancelAnimationFrame(unfoldFrame);
  const ratio = Math.max(2, devicePixelRatio);
  const w = chart.clientWidth, h = chart.clientHeight;
  chart.width = plot.width = Math.round(w * ratio);
  chart.height = plot.height = Math.round(h * ratio);
  chartCtx.scale(ratio, ratio);
  plotCtx.scale(ratio, ratio);
  plotCtx.font = '12px system-ui, sans-serif';
  if (face === output) drawDistribution(w, h, animate);
  else drawVector(w, h, animate);
}

function showResults(animate) {
  const tower = face === output;
  const [title, description] = describe(face);
  resultTitle.textContent = `${title} · ${tower ? '10,994' : volumes[face].values.length}`;
  results.querySelector('.explanation').textContent = tower
    ? 'Each dot is one species. Higher scores mean a closer match to the photo.'
    : `${description} Each tile holds 64 values in order.`;
  figure.querySelector('.result-hint').textContent = tower
    ? 'Tap or hover to inspect a species. Arrow keys step through the rankings.'
    : 'Select a tile to pin it. Hover or tap a bar to read its value.';
  chart.setAttribute('aria-label', tower ? 'Species by rank' : title);
  chart.setAttribute('aria-valuemax', tower ? species : volumes[face].values.length);
  list.hidden = !tower;
  if (tower) showRanking(animate);
  cursor = 0;
  slicePinned = false;
  readout.textContent = '';
  results.scrollTop = 0;
  drawResult(animate);
  chart.focus({ preventScroll: true });
}

chart.onpointermove = chart.onpointerdown = e => {
  const rect = chart.getBoundingClientRect();
  const x = e.clientX - rect.left, y = e.clientY - rect.top;
  const vector = face !== output;
  const start = cursor - cursor % 64;
  if (vector && y > vectorGrid.gridHeight + 18) {
    const bar = Math.floor((x - vectorGrid.inset) / vectorGrid.step);
    if (bar >= 0 && bar < 64 && start + bar !== cursor) highlight(start + bar);
    return;
  }
  let closest = -1, distance = vector ? vectorGrid.cell ** 2 : 12 ** 2;
  for (let i = 0; i < points.length; i++) {
    const d = (x - points[i].x) ** 2 + (y - points[i].y) ** 2;
    if (d < distance) {
      closest = i;
      distance = d;
    }
  }
  if (closest < 0) return;
  if (vector) {
    const sameSlice = closest >= start && closest < start + 64;
    if (e.type === 'pointerdown') {
      slicePinned = !slicePinned || !sameSlice;
      highlight(closest);
      return;
    }
    if (slicePinned && !sameSlice) return;
  }
  if (closest !== cursor) highlight(closest);
};
chart.onkeydown = e => {
  const vector = face !== output;
  const row = vector ? 8 : 1;
  const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -row, ArrowDown: row }[e.key];
  if (!step && !(vector && e.key === ' ')) return;
  e.preventDefault();
  if (results.classList.contains('unfolding')) drawResult();
  if (e.key === ' ') slicePinned = !slicePinned;
  let next = cursor + (step || 0);
  if (vector && Math.abs(step) === row && Math.floor(next / 64) !== Math.floor(cursor / 64)) {
    next += Math.sign(step) * (vectorGrid.columns - 1) * 64;
  }
  if (next >= 0 && next < points.length) highlight(next);
};
new ResizeObserver(() => {
  if (inspector.hidden || results.hidden) return;
  const ratio = Math.max(2, devicePixelRatio);
  if (chart.width === Math.round(chart.clientWidth * ratio) && chart.height === Math.round(chart.clientHeight * ratio)) return;
  drawResult();
}).observe(chart);

function drawAttention() {
  function segment(from, to, color, weight) {
    ctx.strokeStyle = color;
    ctx.lineWidth = weight;
    ctx.beginPath();
    ctx.moveTo(...from);
    ctx.lineTo(...to);
    ctx.stroke();
  }
  ctx.save();
  ctx.lineCap = 'round';
  segment(photoPatch(patchIndex), patchPoint(volumes[0].x, patchIndex), '#ffd681', 1.5);
  // Follow the same query position at each block. Keys belong to the
  // preceding layer, and line strength uses the mean over all eight heads.
  for (let j = 0; j < blockCount; j++) {
    const active = focusBlock === null || focusBlock === j + 1;
    const { keys, weights, cls } = attention[j];
    const end = patchPoint(volumes[j + 1].x, patchIndex);
    for (let k = linkCount - 1; k >= 0; k--) {
      const slot = patchIndex * linkCount + k;
      const source = patchPoint(volumes[j].x, keys[slot]);
      const strength = Math.sqrt(weights[slot] / 65535);
      ctx.globalAlpha = active ? Math.min(1, .18 + strength * 2.1) : .12;
      segment(source, end, '#73ffe1', .9 + strength * 3);
      ctx.beginPath();
      ctx.arc(...source, Math.min(5, 1.6 + strength * 6), 0, 2 * Math.PI);
      ctx.fillStyle = '#99ffea';
      ctx.fill();
    }
    // The class token is a different query: it reads the selected patch
    // from the previous block, not the patch's four incoming links.
    const strength = Math.sqrt(cls[patchIndex]);
    const center = project(volumes[j + 1].x, .56 * gridExtent, 0);
    ctx.globalAlpha = active ? Math.min(1, .08 + strength * 3.5) : .09;
    segment(patchPoint(volumes[j].x, patchIndex), center, '#ffd681', .7 + strength * 6);
    ctx.fillStyle = '#ffd681';
    ctx.fill(targets.get(token(j + 1)).path);
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#ffd681';
  for (let i = 0; i <= blockCount; i++) {
    ctx.beginPath();
    ctx.arc(...patchPoint(volumes[i].x, patchIndex), focusBlock === i ? 4 : 2.4, 0, 2 * Math.PI);
    ctx.fill();
  }
  if (focusBlock !== null) {
    ctx.strokeStyle = '#94fbe3';
    ctx.lineWidth = 1.5;
    ctx.stroke(targets.get(focusBlock).path);
  }
  ctx.restore();
}

// Offset a dimension line perpendicular to a projected edge, away from the box.
function dimension(box, start, end, text) {
  const dx = end[0] - start[0], dy = end[1] - start[1];
  const length = Math.hypot(dx, dy);
  if (length < 5) return;
  const mx = (start[0] + end[0]) / 2, my = (start[1] + end[1]) / 2;
  const sign = (mx - box.x) * dy - (my - box.y) * dx > 0 ? 1 : -1;
  const nx = sign * dy / length, ny = -sign * dx / length;
  ctx.save();
  ctx.lineWidth = 1;
  ctx.strokeStyle = '#bcffed';
  ctx.beginPath();
  for (const [x, y] of [start, end]) {
    ctx.moveTo(x + 4 * nx, y + 4 * ny);
    ctx.lineTo(x + 12 * nx, y + 12 * ny);
  }
  ctx.moveTo(start[0] + 8 * nx, start[1] + 8 * ny);
  ctx.lineTo(end[0] + 8 * nx, end[1] + 8 * ny);
  ctx.stroke();
  ctx.font = '12px ui-monospace, monospace';
  const half = ctx.measureText(text).width / 2 + 4;
  const x = Math.max(half, Math.min(width - half, mx + (13 + half) * nx));
  const y = my + 20 * ny;
  ctx.fillStyle = '#061312';
  ctx.fillRect(x - half, y - 9, half * 2, 18);
  ctx.fillStyle = '#bcffed';
  ctx.fillText(text, x, y);
  ctx.restore();
}

function drawDimensions(id, box) {
  const [a, b, c, d] = box.corners;
  if (id === input) {
    dimension(box, a, b, '224 px');
    dimension(box, b, c, '224 px');
  } else if (isLayer(id)) {
    const grid = 1 - box.lengthEdge;
    const depth = box.lengthEdge + 3;
    dimension(box, box.corners[grid], box.corners[grid + 1], '14');
    dimension(box, box.corners[depth], box.corners[depth + 1], '512');
    if (grid === 0) dimension(box, c, d, '14');
    else dimension(box, box.corners[5], a, '14');
  } else if (id === output) {
    dimension(box, box.corners[5], a, '10,994');
  } else if (id === summary || id === embedding) {
    const edge = box.lengthEdge;
    dimension(box, box.corners[edge], box.corners[edge + 1], id === embedding ? '768 values' : '512 values');
  }
}

function drawLabels() {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (selected !== output) outputLabels.length = 0;
  if (patchIndex !== null) drawAttention();
  if (selected === input && patchIndex !== null) {
    const [x, y] = photoPatch(patchIndex);
    const left = x > width / 2 ? 8 : width - detail.offsetWidth - 8;
    const overlaps = x > left - 12 && x < left + detail.offsetWidth + 12 && y < 60 + detail.offsetHeight;
    detail.style.left = `${left}px`;
    detail.style.top = overlaps ? `${height - detail.offsetHeight - 8}px` : '44px';
    return;
  }
  if (selected !== null) {
    const box = targets.get(selected);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = selected === output ? '#ffd681' : '#94fbe3';
    ctx.stroke(box.path);
    drawDimensions(selected, box);
    const w = detail.offsetWidth, h = detail.offsetHeight;
    const left = Math.max(8, Math.min(width - w - 8, box.x - w / 2));
    const above = box.top >= h + 78 || (height - box.bottom < h + 18 && box.top > height - box.bottom);
    const top = above ? box.top - h - 34 : box.bottom + (isLayer(selected) ? 34 : 10);
    const y = Math.max(42, Math.min(height - h - 8, top));
    detail.style.left = `${left}px`;
    detail.style.top = `${y}px`;
    return;
  }

  const fontSize = Math.max(11, Math.min(16, width / 54));
  ctx.font = `500 ${fontSize}px system-ui, sans-serif`;
  const box = targets.get(output);
  if (box.right < 0 || box.left > width || box.bottom < 0 || box.top > height) return;
  egrets.forEach((bird, i) => {
    const above = i === 0;
    const half = ctx.measureText(bird.name).width / 2;
    const x = Math.max(half + 9, Math.min(width - half - 9, box.x));
    // Follow the projected silhouette, including adjacent layers behind the text.
    let edge = above ? box.top : box.bottom;
    for (const neighbor of targets.values()) {
      if (neighbor.right < x - half || neighbor.left > x + half) continue;
      edge = above ? Math.min(edge, neighbor.top) : Math.max(edge, neighbor.bottom);
    }
    const y = above ? edge - 18 : edge + 18;
    if (y < 12 || y > height - 12 || (y < 50 && x + half > width - 151)) return;
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#020404';
    ctx.strokeText(bird.name, x, y);
    ctx.fillStyle = bird.color;
    ctx.fillText(bird.name, x, y);
    outputLabels.push({ x, y, half });
    cable(bird, x, y + (above ? 10 : -10), ...project(...bird.point));
  });
}

function cable(bird, x, y, sx, sy) {
  const edge = targets.get(output);
  const elbow = edge.right + 9 < width ? edge.right + 7 : edge.left - 7;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.bezierCurveTo(x, y + (sy - y) * .25, elbow, y, elbow, sy + (y - sy) * .15);
  ctx.lineTo(sx, sy);
  ctx.lineWidth = 1;
  ctx.strokeStyle = bird.color;
  ctx.stroke();
  ctx.fillStyle = bird.color;
  ctx.beginPath();
  const start = bird === egrets[0] ? Math.PI : 0;
  ctx.arc(sx, sy, 3.5, start, start + Math.PI);
  ctx.fill();
}

function draw() {
  frame = null;
  if (!width || !height || !inspector.hidden) return;
  const { yaw, pitch, zoom } = camera;
  const sin = Math.sin(yaw), cos = Math.cos(yaw);
  right = [cos, 0, -sin];
  down = [sin * Math.sin(pitch), -Math.cos(pitch), cos * Math.sin(pitch)];
  // Fit even the end-on view, independently of the user's zoom and pan.
  const fit = Math.min(width / (110 * Math.abs(cos) + 23 * Math.abs(sin) + 1),
    height / (104 * Math.abs(down[0]) + 22 * Math.abs(down[1]) + 21 * Math.abs(down[2]) + 2));
  scale = zoom * fit;
  ctx.clearRect(0, 0, width, height);
  projectTargets();
  if (sin >= 0) drawPhoto();
  drawPatchGrid(volumes[0]);
  if (patchIndex === null) drawLinks();
  // These fans show dense transformations rather than individual weights.
  for (const id of [summary, embedding, output]) {
    const from = volumes[id - 1], to = volumes[id];
    ctx.beginPath();
    for (let i = 0; i < 64; i++) {
      const t = i / 63 - .5;
      const start = from.x + from.length / 2;
      ctx.moveTo(...(id === summary ? project(start, .56 * gridExtent, t * 3) : project(start, t * from.size, 0)));
      ctx.lineTo(...project(to.x - to.length / 2, (id === embedding ? -t : t) * to.size, 0));
    }
    ctx.lineWidth = .5;
    ctx.strokeStyle = selected === id ? '#ffd681ae' : patchIndex === null ? '#e2d7b94d' : '#dceaf875';
    ctx.stroke();
  }
  drawXray();
  for (let i = 0; i < volumes.length; i++) {
    drawVolume(sin >= 0 ? i : volumes.length - 1 - i);
  }
  if (sin < 0) drawPhoto();
  drawLabels();
}

function redraw() {
  if (!frame) frame = requestAnimationFrame(draw);
}

function resize() {
  width = canvas.clientWidth;
  height = canvas.clientHeight;
  const ratio = Math.min(3, Math.max(2, devicePixelRatio));
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  ctx.scale(ratio, ratio);
  redraw();
}

function magnify(factor, x = width / 2, y = height / 2) {
  if (!pinned) select(null);
  const next = Math.min(14, Math.max(.6, camera.zoom * factor));
  camera.x += (x - width / 2 - camera.x) * (1 - next / camera.zoom);
  camera.y += (y - height / 2 - camera.y) * (1 - next / camera.zoom);
  camera.zoom = next;
  redraw();
}

function move(dx, dy, pan) {
  if (!pinned) select(null);
  if (pan) {
    camera.x += dx;
    camera.y += dy;
  } else {
    camera.yaw -= dx * .007;
    camera.pitch = Math.max(-1.5, Math.min(1.5, camera.pitch + dy * .006));
  }
  redraw();
}

function reset() {
  select(null);
  Object.assign(camera, origin);
  redraw();
}

const pointers = new Map();
let dragging = false;
canvas.onpointerdown = e => {
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, e);
  dragging = pointers.size > 1;
};
canvas.onlostpointercapture = e => pointers.delete(e.pointerId);
canvas.onpointerup = e => {
  pointers.delete(e.pointerId);
  canvas.style.cursor = 'grab';
  if (!dragging) explore(e, true);
};
canvas.onpointerleave = e => {
  if (e.pointerType === 'touch') return;
  if (pinned) select(input, patchIndex, true);
  else select(null);
};
canvas.onpointermove = e => {
  const last = pointers.get(e.pointerId);
  if (!last) {
    if (!pinned && e.pointerType !== 'touch') {
      explore(e, false);
      canvas.style.cursor = selected === null ? 'grab' : 'pointer';
    } else if (pinned && e.pointerType !== 'touch') {
      const id = pick(e.offsetX, e.offsetY);
      inspectPinned(id);
      canvas.style.cursor = id !== null ? 'pointer' : 'grab';
    }
    return;
  }
  const dx = e.clientX - last.clientX, dy = e.clientY - last.clientY;
  if (!dragging && Math.hypot(dx, dy) < 5) return;
  dragging = true;
  canvas.style.cursor = 'grabbing';
  pointers.set(e.pointerId, e);
  if (pointers.size === 2) {
    const other = [...pointers.values()].find(p => p.pointerId !== e.pointerId);
    const distance = p => Math.max(1, Math.hypot(p.clientX - other.clientX, p.clientY - other.clientY));
    magnify(distance(e) / distance(last), (last.offsetX + other.offsetX) / 2, (last.offsetY + other.offsetY) / 2);
    move(dx / 2, dy / 2, true);
  } else {
    move(dx, dy, e.shiftKey || e.buttons === 4);
  }
};
canvas.addEventListener('wheel', e => {
  if (!viewer.contains(document.activeElement) && !dialog.open && !e.ctrlKey) return;
  e.preventDefault();
  magnify(Math.exp(-e.deltaY * .002), e.offsetX, e.offsetY);
}, { passive: false });
canvas.onkeydown = e => {
  const delta = { ArrowUp: [0, -16], ArrowDown: [0, 16], ArrowLeft: [-16, 0], ArrowRight: [16, 0] }[e.key];
  if (e.key === 'Escape' && selected !== null) {
    e.stopPropagation();
    e.preventDefault();
    select(null);
    return;
  }
  if (e.key === 'Enter') {
    if (focusBlock !== null) inspect(focusBlock);
    else if (Number.isInteger(selected) && selected >= 0) inspect(selected);
    else inspect(output);
  } else if (pinned && (e.key === '[' || e.key === ']')) {
    const step = e.key === ']' ? 1 : -1;
    const current = focusBlock ?? (step > 0 ? 0 : 1);
    select(input, patchIndex, true, (current - 1 + step + blockCount) % blockCount + 1);
  } else if (e.key === '[' || e.key === ']') {
    const ids = [...targets.keys()];
    const step = e.key === ']' ? 1 : -1;
    const i = selected === null && step < 0 ? 0 : ids.indexOf(selected);
    select(ids[(i + step + ids.length) % ids.length]);
  } else if (e.key === ' ' && patchIndex !== null) {
    select(input, patchIndex, !pinned);
  } else if (delta && selected === input && !e.shiftKey && !pinned) {
    select(input, ((patchIndex ?? 73) + patchStep[e.key] + patchCount) % patchCount);
  } else if (delta) move(...delta, e.shiftKey);
  else if (e.key === 'Home') reset();
  else if (e.key === '+' || e.key === '=') magnify(1.3);
  else if (e.key === '-') magnify(1 / 1.3);
  else return;
  e.preventDefault();
};

async function init() {
  const response = await fetch(viewer.dataset.trace);
  if (!response.ok) throw new Error(`WingCLIP trace: ${response.status}`);
  unpack(await response.arrayBuffer());
  await photo.decode();
  viewer.querySelector('[data-action=in]').onclick = () => magnify(1.3);
  viewer.querySelector('[data-action=out]').onclick = () => magnify(1 / 1.3);
  viewer.querySelector('[data-action=reset]').onclick = reset;
  const expand = viewer.querySelector('[data-action=expand]');
  expand.onclick = () => {
    if (dialog.open) return dialog.close();
    figure.style.minHeight = `${figure.offsetHeight}px`;
    dialog.append(viewer);
    dialog.showModal();
    expand.title = 'Exit full screen';
    expand.setAttribute('aria-label', expand.title);
    canvas.focus();
  };
  dialog.onkeydown = e => {
    if (e.key === 'Escape') dialog.close();
  };
  dialog.onclose = () => {
    dialog.before(viewer);
    closeInspector();
    figure.style.minHeight = '';
    expand.title = 'Full screen';
    expand.setAttribute('aria-label', expand.title);
    expand.focus({ preventScroll: true });
  };
  photo.hidden = true;
  viewer.hidden = false;
  new ResizeObserver(resize).observe(canvas);
}

const observer = new IntersectionObserver(entries => {
  if (!entries.some(entry => entry.isIntersecting)) return;
  observer.disconnect();
  init().catch(error => {
    console.error(error);
    viewer.hidden = true;
    photo.hidden = false;
    figure.querySelector('figcaption').textContent = 'Could not load the 3D view. This is the crop WingCLIP saw.';
  });
}, { rootMargin: '450px' });
observer.observe(figure);
