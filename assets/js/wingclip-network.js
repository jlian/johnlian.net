const figure = document.querySelector('#wingclip');
const viewer = figure.querySelector('.viewer');
const dialog = figure.querySelector('dialog');
const photo = figure.querySelector('img');
const canvas = viewer.querySelector('canvas');
const ctx = canvas.getContext('2d');
const detail = viewer.querySelector('.detail');
const volumes = [];
const gridExtent = 13; // Scene units across a patch grid.
const patchCount = 14 * 14;
const blockCount = 12;
const vectorSize = 768;
const summary = blockCount + 1;
const embedding = summary + 1;
const output = embedding + 1;
const input = -1;
const targets = new Map();
const outputLabels = [];
const species = 10994;
const linkCount = 4;
const attention = [];
const egrets = [
  { name: 'Chinese Egret', color: '#ffd681' },
  { name: 'Little Egret', color: '#76e6cf' }
];
let selected = null;
let patchIndex = null;
let pinned = false;
let photoInverse, focusBlock = null;
const palette = ['#403695', '#235fc5', '#1288c3', '#0aa6ae', '#09c6a6', '#38d77c', '#a1dc40', '#f4dd34', '#ffe586'];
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
    const color = Math.min(palette.length - 1, Math.floor(value * palette.length));
    points[color].push(...coords);
  }
  return { x, length, size, depth, points, point, add };
}

// Token zero is the class token above the 14 x 14 grid.
function blockPoint(block, tokenIndex, channel) {
  if (tokenIndex === 0) return block.point((channel % 32) / 31 - .5, .56, (Math.floor(channel / 32) - 7.5) / 64);
  const patch = tokenIndex - 1;
  return block.point(channel / 511 - .5, (6.5 - Math.floor(patch / 14)) / 14, (6.5 - patch % 14) / 14);
}

// Wrap each vector into 8 x 8 slices.
function vector(x, values) {
  const box = volume(x, values.length / 64 * .75, 3.5);
  const position = i => box.point((Math.floor(i / 64) + .5) * 64 / values.length - .5,
    (i % 8 - 3.5) / 8, (Math.floor(i / 8) % 8 - 3.5) / 8);
  values.forEach((value, i) => box.add(position(i), value / 255));
  return box;
}

function unpack(buffer) {
  const data = new Uint8Array(buffer);
  const samples = 3072;
  const layers = blockCount + 1; // Include the patch embedding.
  const scoreOffset = layers * (samples * 3 + 512) + 512 + vectorSize;
  const linkOffset = scoreOffset + species * 4;
  const keys = patchCount * linkCount;
  const blockBytes = keys * 3 + patchCount * 4;
  const speciesOffset = linkOffset + blockCount * blockBytes;
  if (data.length !== speciesOffset + egrets.length * 2) throw new Error('Unexpected WingCLIP trace size');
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
    for (let i = 0; i < samples; i++) {
      const patch = data[offset++];
      const low = data[offset++];
      const packed = data[offset++];
      const channel = low + (packed >> 7) * 256;
      block.add(blockPoint(block, patch + 1, channel), (packed & 127) / 127);
    }
    // The extra class token isn't an image patch. Show it just above the grid.
    for (let i = 0; i < 512; i++) {
      block.add(blockPoint(block, 0, i), data[offset++] / 255);
    }
  }
  volumes.push(vector(31, data.subarray(offset, offset + 512)));
  volumes.push(vector(41, data.subarray(offset + 512, scoreOffset)));
  const scores = new Float32Array(buffer, scoreOffset, species);
  const sorted = scores.slice().sort();
  const floor = sorted[Math.floor(species / 2)];
  const result = volume(53, 2, 16, 2);
  const scorePoint = i => result.point((i % 8 - 3.5) / 8, .5 - i / species, (Math.floor(i / 8) % 8 - 3.5) / 8);
  volumes.push(result);
  scores.forEach((score, i) => {
    const strength = Math.max(0, (score - floor) / (sorted[species - 1] - floor));
    result.add(scorePoint(i), strength);
  });
  const rows = new Uint16Array(buffer, speciesOffset, egrets.length);
  egrets.forEach((bird, i) => { bird.point = scorePoint(rows[i]); });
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
  const { x, length, size, depth, points } = volumes[index];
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
    ctx.globalAlpha = active ? 1 : (.60 + k * .045) * (selected === null ? 1 : dim);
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
    targets.get(i).gridEdge = turn === 1 ? 1 : 0;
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
    if (pinned && id !== null) return inspectPinned(id);
    select(tap && e.pointerType === 'touch' && id === selected ? null : id);
  }
}

function inspectPinned(id) {
  const block = typeof id === 'string' ? Number(id.slice('token-'.length)) : id;
  if (block >= summary) return select(id, patchIndex, true);
  select(input, patchIndex, true, block > 0 ? block : null);
}

function describe(id) {
  if (id === input && patchIndex !== null) {
    const cell = String.fromCharCode(65 + patchIndex % 14) + (1 + Math.floor(patchIndex / 14));
    if (focusBlock !== null) {
      const percent = attention[focusBlock - 1].cls[patchIndex] * 100;
      const share = percent < .01 ? '<0.01%' : `${percent.toFixed(2)}%`;
      return [`Patch ${cell} · Block ${focusBlock}`, `Class token attention to ${cell}: ${share}`];
    }
    return [`Patch ${cell} · ${pinned ? 'Pinned' : '16 × 16 px'}`, pinned
      ? 'Pick a block to inspect its attention.'
      : 'Teal: patches. Gold: class token.'];
  }
  if (id === input) return ['224 × 224 crop', '196 patches, each 16 × 16 pixels.'];
  if (id === 0) return ['Patch embeddings', '512 filters turn each RGB patch into 512 values.'];
  if (typeof id === 'string') return ['Class token', 'A running summary of the photo.'];
  if (id === summary) return ['Image summary', 'The final class token, normalized.'];
  if (id === embedding) return ['Image vector', 'The photo’s coordinates on the same map as the bird names.'];
  if (id === output) return ['Species scores', 'One dot per species. Higher scores mean closer matches.'];
  return [`Transformer block ${id} of 12`, '14 × 14 patches, 512 values per patch.'];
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
  if (length < 8) return;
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
  const x = mx + (13 + half) * nx, y = my + 20 * ny;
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
  } else if (typeof id === 'number' && id <= blockCount) {
    // Only the patch grid is spatial. Feature count is not an edge length.
    dimension(box, box.corners[box.gridEdge], box.corners[box.gridEdge + 1], '14');
    dimension(box, c, d, '14');
  } else if (id === output) {
    dimension(box, box.corners[5], a, '10,994');
  } else if (id === summary || id === embedding) {
    dimension(box, a, c, id === embedding ? '768 values' : '512 values');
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
    const top = above ? box.top - h - 34 : box.bottom + 10;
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
    if (pinned) inspectPinned(selected === output ? null : output);
    else select(selected === output ? null : output);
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
    const step = Math.sign(delta[0]) + Math.sign(delta[1]) * 14;
    select(input, ((patchIndex ?? 73) + step + patchCount) % patchCount);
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
