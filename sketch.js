// CONFIG
const PIXEL_SIZE = 2;
const VOICE_AMP = 0.06;
const FLASH_DURATION = Infinity;

const IDLE_DELAY = 8000;       // ms before pixels start scattering
const IDLE_RAMP_TIME = 8000;   // ms to reach full scatter
const IDLE_MAX_SCATTER = 45;   // max drift distance in px

const SCALE_ROOTS = [
  { label: "C",  offset: 0 },  { label: "C#", offset: 1 },
  { label: "D",  offset: 2 },  { label: "D#", offset: 3 },
  { label: "E",  offset: 4 },  { label: "F",  offset: 5 },
  { label: "F#", offset: 6 },  { label: "G",  offset: 7 },
  { label: "G#", offset: 8 },  { label: "A",  offset: 9 },
  { label: "A#", offset: 10 }, { label: "B",  offset: 11 }
];

const PENTATONIC_INTERVALS = {
  Major: [0, 2, 4, 7, 9],
  Minor: [0, 3, 5, 7, 10]
};

let assetPools;
let assetOffsets;
let assetDegrees;
let assetNotes = new Map();

let currentRootOffset = 0; // C
let currentMode = "Major";
let minScaleMidi = 45;
let maxScaleMidi = 79;

let parts = [];
let oscs = {};
let buttons = {};
let flashLines = [];

let draggedPart = null;
let dragOffsetX = 0;
let dragOffsetY = 0;

let lastInputTime = 0;
let idleAmount = 0;

// REGULAR P5.JS STUFF
function setup() {
  createCanvas(windowWidth, windowHeight);
  noSmooth();

  lastInputTime = millis();

  initAssets();
  updateScale();
  initParts();
  initAudio();
  initFlashLines();
  createControls();
}

function draw() {
  background(255);

  updateIdleState();
  updateDragModulation();
  drawFlashLines();

  for (let p of parts) {
    drawPixelAsset(p.data, p.x, p.y, p.bounds, PIXEL_SIZE, idleAmount);
  }
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
}

// INIT
function initAssets() {
  assetPools = {
    hair: [hair_me, hair1, hair2, hair3],
    eyes: [eyes_me, eyes1, eyes2, eyes3],
    nose: [nose_me, nose1, nose2, nose3],
    mouth: [mouth_me, mouth1, mouth2, mouth3]
  };

  assetOffsets = new Map([
    [hair1, { x: 10, y: -250 }],
    [hair2, { x: 10, y: -200 }],
    [hair3, { x: 0, y: -75 }],
    [eyes1, { x: -5, y: -10 }],
    [eyes2, { x: 5, y: -10 }],
    [nose2, { x: 0, y: 5 }],
    [mouth1, { x: 0, y: 5 }],
    [mouth2, { x: -3, y: 40 }]
  ]);

  // pentatonic scale degrees relative to root octave (48 + rootOffset)
  // in C Major this maps to A2 (45) through G5 (79)
  assetDegrees = new Map([
    [mouth_me, 0],  [mouth1, -1], [mouth2, 1],  [mouth3, 3],
    [nose_me,  2],  [nose1,  3],  [nose2,  4],  [nose3,  5],
    [eyes_me,  6],  [eyes1,  7],  [eyes2,  8],  [eyes3,  9],
    [hair_me,  10], [hair1,  11], [hair2,  12], [hair3,  13]
  ]);
}

function updateScale() {
  const intervals = PENTATONIC_INTERVALS[currentMode];
  const baseMidi = 48 + currentRootOffset;

  minScaleMidi = Infinity;
  maxScaleMidi = -Infinity;

  for (let [asset, degree] of assetDegrees.entries()) {
    const octaveShift = Math.floor(degree / 5);
    const stepInScale = ((degree % 5) + 5) % 5;
    const midi = baseMidi + octaveShift * 12 + intervals[stepInScale];

    assetNotes.set(asset, midi);
    if (midi < minScaleMidi) minScaleMidi = midi;
    if (midi > maxScaleMidi) maxScaleMidi = midi;
  }

  for (let p of parts) {
    const midi = assetNotes.get(p.data);
    if (midi !== undefined && oscs[p.key]) {
      oscs[p.key].freq(midiToFreq(midi), 0.12);
    }
  }
}

function initParts() {
  const order = [
    { key: "hair", data: hair_me },
    { key: "eyes", data: eyes_me },
    { key: "nose", data: nose_me },
    { key: "mouth", data: mouth_me }
  ];

  parts = order.map(item => ({
    key: item.key,
    data: item.data,
    bounds: getBounds(item.data),
    x: 0,
    y: 0
  }));

  layoutPartsDefault();
}

function layoutPartsDefault() {
  const hair = parts.find(p => p.key === "hair");
  const eyes = parts.find(p => p.key === "eyes");
  const nose = parts.find(p => p.key === "nose");
  const mouth = parts.find(p => p.key === "mouth");

  const noseH = nose.bounds.height * PIXEL_SIZE;
  nose.y = Math.round((height - noseH) / 2);

  eyes.y = nose.y - 45 * PIXEL_SIZE;
  hair.y = eyes.y - 120 * PIXEL_SIZE;
  mouth.y = nose.y + noseH + 3 * PIXEL_SIZE;

  for (let p of parts) {
    const w = p.bounds.width * PIXEL_SIZE;
    p.x = Math.round((width - w) / 2);
  }
}

function initAudio() {
  for (let p of parts) {
    const osc = new p5.SinOsc();
    osc.freq(midiToFreq(assetNotes.get(p.data)));
    osc.amp(VOICE_AMP, 0.25);
    osc.start();
    oscs[p.key] = osc;
  }
}

function createControls() {
  const labels = [
    { label: "hair", key: "hair" },
    { label: "eyes", key: "eyes" },
    { label: "nose", key: "nose" },
    { label: "mouth", key: "mouth" }
  ];
  // ^ this only exists cause before it said "random hair" etc. but
  // i decided to change it to just the word but im keeping this
  // structure in case i wanna go back

  labels.forEach((btnInfo, i) => {
    const btn = createButton(btnInfo.label);
    btn.position(-1, 20 + i * 60);
    btn.style("font-size", "32px");
    btn.style("font-family", "JacquardaBastarda9");
    btn.style("background-color", "white");
    btn.mousePressed(() => randomizePart(btnInfo.key));
    buttons[btnInfo.key] = btn;
  });

  // pentatonic scale dropdowns
  const scaleRow = createDiv();
  scaleRow.position(-1, windowHeight-60);
  scaleRow.style("display", "flex");
  scaleRow.style("gap", "6px");

  const rootSelect = createSelect();
  rootSelect.parent(scaleRow);
  styleControl(rootSelect);
  for (let r of SCALE_ROOTS) {
    rootSelect.option(r.label, r.offset);
  }
  rootSelect.selected(String(currentRootOffset));
  rootSelect.changed(() => {
    registerInput();
    userStartAudio();
    currentRootOffset = Number(rootSelect.value());
    updateScale();
    rootSelect.elt.blur(); // keep spacebar/WASD working on canvas
  });

  const modeSelect = createSelect();
  modeSelect.parent(scaleRow);
  styleControl(modeSelect);
  modeSelect.option("Major");
  modeSelect.option("Minor");
  modeSelect.selected(currentMode);
  modeSelect.changed(() => {
    registerInput();
    userStartAudio();
    currentMode = modeSelect.value();
    updateScale();
    modeSelect.elt.blur();
  });
}

function styleControl(el) {
  el.style("font-size", "32px");
  el.style("font-family", "JacquardaBastarda9");
  el.style("background-color", "white");
  el.style("border", "2px solid black");
}

function initFlashLines() {
  flashLines = parts.map(part => ({
    key: part.key,
    part,
    startTime: millis(),
    drawn: false
  }));
}

// RANDOMIZATION
function randomizePart(key) {
  registerInput();
  userStartAudio();

  const pool = assetPools[key];
  if (!pool || pool.length <= 1) return;

  const part = parts.find(p => p.key === key);
  let nextData = random(pool);
  while (nextData === part.data) {
    nextData = random(pool);
  }

  const oldOffset = getOffset(part.data);
  const newOffset = getOffset(nextData);

  const baseCenterX = part.x + (part.bounds.width * PIXEL_SIZE) / 2 - oldOffset.x;
  const baseCenterY = part.y + (part.bounds.height * PIXEL_SIZE) / 2 - oldOffset.y;

  part.data = nextData;
  part.bounds = getBounds(nextData);

  part.x = Math.round(baseCenterX - (part.bounds.width * PIXEL_SIZE) / 2 + newOffset.x);
  part.y = Math.round(baseCenterY - (part.bounds.height * PIXEL_SIZE) / 2 + newOffset.y);

  const midiNote = assetNotes.get(nextData);
  if (midiNote !== undefined && oscs[key]) {
    oscs[key].freq(midiToFreq(midiNote), 0.08);
  }

  flashLines = flashLines.filter(fl => fl.key !== key);
  flashLines.push({ key, part, startTime: millis(), drawn: false });

  return part;
}

function getOffset(assetData) {
  const offset = assetOffsets.get(assetData) || { x: 0, y: 0 };
  return {
    x: offset.x * PIXEL_SIZE,
    y: offset.y * PIXEL_SIZE
  };
}

// IDLE & MODULATION
function registerInput() {
  lastInputTime = millis();
}

function updateIdleState() {
  const idleMs = millis() - lastInputTime;
  if (idleMs > IDLE_DELAY && !draggedPart) {
    const targetIdle = constrain((idleMs - IDLE_DELAY) / IDLE_RAMP_TIME, 0, 1);
    idleAmount = lerp(idleAmount, targetIdle, 0.05);
  } else {
    idleAmount = lerp(idleAmount, 0, 0.15);
  }
}

function updateDragModulation() {
  if (!draggedPart || !oscs[draggedPart.key]) return;

  const osc = oscs[draggedPart.key];
  const baseFreq = midiToFreq(assetNotes.get(draggedPart.data));
  const vibrato = Math.sin(frameCount * 0.35) * (baseFreq * 0.015);
  osc.freq(baseFreq + vibrato, 0.02);

  const panVal = constrain(map(mouseX, 0, width, -0.85, 0.85), -0.85, 0.85);
  osc.pan(panVal, 0.05);
}

// RENDERING
function drawFlashLines() {
  const now = millis();
  flashLines = flashLines.filter(fl => !fl.drawn || now - fl.startTime < FLASH_DURATION);

  stroke(0);
  strokeWeight(2);
  for (let fl of flashLines) {
    const btn = buttons[fl.key];
    if (!btn) continue;

    //stroke(noteToColor(assetNotes.get(fl.part.data)));
    // ^ associate color w/ note, idk abt this

    const rect = btn.elt.getBoundingClientRect();
    const x1 = rect.right;
    const y1 = rect.top + rect.height / 2;

    const target = getCenterLeftBlackPixel(fl.part);
    const freq = map(assetNotes.get(fl.part.data), minScaleMidi, maxScaleMidi, 0.04, 0.2);
    const isDraggingThis = draggedPart && draggedPart.key === fl.key;

    drawSquigglyLine(x1, y1, target.x, target.y, isDraggingThis ? 12 : 8, freq, 4, isDraggingThis);
    fl.drawn = true;
  }
}

function drawSquigglyLine(x1, y1, x2, y2, amp = 8, freq = 0.08, step = 4, isSquare = false) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  if (dist === 0) return;

  const perpX = -dy / dist;
  const perpY = dx / dist;

  noFill();
  beginShape();
  for (let d = 0; d <= dist; d += step) {
    const t = d / dist;
    const baseX = x1 + dx * t;
    const baseY = y1 + dy * t;

    const taper = Math.sin(t * Math.PI);
    const phase = d * freq - frameCount * 0.4;
    let waveVal;

    if (isSquare) {
      // square wave while dragging to match the square oscillator
      waveVal = Math.sin(phase) >= 0 ? 1 : -1;
    } else {
      waveVal = Math.sin(phase);
    }

    const wave = waveVal * amp * taper;
    // const wave = Math.sin(d * freq) * amp * taper;
    // ^ un-animated version, not as cool but runs faster for obvious reasons

    vertex(baseX + perpX * wave, baseY + perpY * wave);
  }
  endShape();
}

function drawPixelAsset(assetData, offsetX, offsetY, bounds, pixelSize, scatter = 0) {
  const ox = Math.round(offsetX);
  const oy = Math.round(offsetY);
  const useScatter = scatter > 0.005;
  noStroke();
  fill(0);

  for (let [x, y] of assetData) {
    let px = ox + (x - bounds.minX) * pixelSize;
    let py = oy + (y - bounds.minY) * pixelSize;

    if (useScatter) {
      // direction per pixel so it smooth drift and clean snap back
      const angle = Math.sin(x * 13 + y * 78) * Math.PI * 2;
      const speed = 0.4 + Math.abs(Math.cos(x * 39 + y * 11)) * 0.6;
      const drift = scatter * IDLE_MAX_SCATTER * speed;
      const jitter = scatter * 3;

      px += Math.cos(angle) * drift + random(-jitter, jitter);
      py += Math.sin(angle) * drift + random(-jitter, jitter);
    }

    square(px, py, pixelSize);
  }
}

// might use this idk tho kinda chopped
function noteToColor(midi) {
  push();
  colorMode(HSB, 360, 100, 100);

  const hue = map(midi, minScaleMidi, maxScaleMidi, 0, 300);
  const c = color(hue, 85, 90);

  pop();
  return c;
}

// GEOMETRY AND HIT DETECTION
function getBounds(assetData) {
  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;

  for (let [x, y] of assetData) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }

  if (minX === Infinity) {
    return { minX: 0, minY: 0, width: 0, height: 0 };
  }

  return {
    minX,
    minY,
    width: maxX - minX + 1,
    height: maxY - minY + 1
  };
}

// just finding where to send the line to from button,
// this looked best out of the options i tried.
// find black pixel(s) closest to center on y-axis and then find leftmost pixel at that y-val
function getCenterLeftBlackPixel(part) {
  const centerY = Math.round(part.bounds.minY + (part.bounds.height - 1) / 2);

  let bestX = Infinity;
  let bestY = centerY;
  let bestDistY = Infinity;

  for (let [x, y] of part.data) {
    const distY = Math.abs(y - centerY);
    if (distY < bestDistY || (distY === bestDistY && x < bestX)) {
      bestDistY = distY;
      bestX = x;
      bestY = y;
    }
  }

  if (bestX === Infinity) {
    return {
      x: part.x,
      y: part.y + (part.bounds.height * PIXEL_SIZE) / 2
    };
  }

  return {
    x: Math.round(part.x) + (bestX - part.bounds.minX) * PIXEL_SIZE,
    y: Math.round(part.y) + (bestY - part.bounds.minY) * PIXEL_SIZE + PIXEL_SIZE / 2
  };
}

function isPointOnPart(px, py, part) {
  const w = part.bounds.width * PIXEL_SIZE;
  const h = part.bounds.height * PIXEL_SIZE;
  const grabRadius = Math.max(6, PIXEL_SIZE);

  if (
    px < part.x - grabRadius || px > part.x + w + grabRadius ||
    py < part.y - grabRadius || py > part.y + h + grabRadius
  ) {
    return false;
  }

  const radiusSq = grabRadius * grabRadius;
  for (let [x, y] of part.data) {
    const drawX = part.x + (x - part.bounds.minX) * PIXEL_SIZE;
    const drawY = part.y + (y - boundsOffset(part.bounds.minY, y)) * PIXEL_SIZE;
    const dx = px - drawX;
    const dy = py - drawY;
    if (dx * dx + dy * dy <= radiusSq) {
      return true;
    }
  }
  return false;
}

function boundsOffset(minVal, val) {
  return minVal;
}

// INPUT
function mousePressed() {
  registerInput();
  userStartAudio();
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    if (isPointOnPart(mouseX, mouseY, p)) {
      draggedPart = p;
      dragOffsetX = mouseX - p.x;
      dragOffsetY = mouseY - p.y;

      parts.splice(i, 1);
      parts.push(p);

      // modulate oscillator while dragging
      const osc = oscs[p.key];
      if (osc) {
        osc.setType("square");
        osc.amp(VOICE_AMP * 0.5, 0.05);
      }
      break;
    }
  }
}

function mouseDragged() {
  if (draggedPart) {
    registerInput();
    draggedPart.x = Math.round(mouseX - dragOffsetX);
    draggedPart.y = Math.round(mouseY - dragOffsetY);
  }
}

function mouseReleased() {
  if (draggedPart) {
    const osc = oscs[draggedPart.key];
    if (osc) {
      osc.setType("sine");
      osc.amp(VOICE_AMP, 0.08);
      osc.pan(0, 0.1);
      osc.freq(midiToFreq(assetNotes.get(draggedPart.data)), 0.08);
    }
    draggedPart = null;
  }
}

function keyPressed() {
  registerInput();
  userStartAudio();

  const keyMap = { w: "hair", a: "eyes", s: "mouth", d: "nose" };
  if (key === " ") {
    Object.values(keyMap).forEach(partKey => randomizePart(partKey));
  } else if (keyMap[key]) {
    randomizePart(keyMap[key]);
  }
  return false;
}