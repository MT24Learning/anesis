// The MT24 Elenkosmos emblem, set to music. Everything is measured on a square of 1024 units.
//
// The lines on the ring run from 40 Hz to 16 kHz: faint is the recording, bright is what reaches the
// ears. The white arc marks 2-5 kHz, where hearing is most sensitive. The needle is the place in the
// song, and the five planets are the five sound ranges, from deep to sharp.
const TAU = Math.PI * 2;
const LINES = 91;
export const FREQUENCIES = Float32Array.from({ length: LINES }, (_, i) => 40 * 400 ** (i / (LINES - 1)));
const RANGES = [[50, 180], [180, 550], [550, 1800], [1800, 5000], [5000, 14000]];

const M = new Path2D('M301.5 447Q301.5 417 332 417H351Q353.5 417 355 419L410 500V569Q410 574 407 570L341 474V610Q341 613.5 337.5 613.5H332Q301.5 613.5 301.5 583Z');
const T = new Path2D('M410 500L465 419Q466.5 417 469 417H594Q599 417 596.5 421L574.5 454.5Q573.5 456.5 571 456.5H518V610Q518 613.5 514.5 613.5H482Q478.5 613.5 478.5 610V474L413 570Q410 574 410 569Z');

const TEAL = { x: 508, y: 520, rx: 338, ry: 205, turn: -14 * TAU / 360, wide: 33, front: ['#2f78cc', '#2fb1b6', '#46cdbd'], rear: ['#113a63', '#104e66', '#1d6d70'], edge: ['rgb(225 255 252 / 0.75)', 'rgb(150 170 200 / 0.25)'] };
const BLUE = { x: 511, y: 527, rx: 302, ry: 205, turn: 28 * TAU / 360, wide: 25, front: ['#2064d2', '#1f79cf', '#2a9bd0'], rear: ['#12316a', '#143f74', '#17547a'], edge: ['rgb(200 220 255 / 0.75)', 'rgb(150 170 200 / 0.2)'] };
const TINTS = { teal: ['#d9fffb', '#22e6d4', '#129c92'], blue: ['#b9d3ff', '#2b6ff3', '#173f9c'], white: ['#ffffff', '#eef3ff', '#aebcd8'] };
const PLANETS = [[TEAL, 371, 728, 22, 'blue'], [BLUE, 695, 733, 24, 'white'], [TEAL, 842, 480, 27, 'teal'], [TEAL, 725, 326, 18, 'blue'], [BLUE, 332, 320, 20, 'white']];

// The scale leaves the lowest quarter of the ring to the name. progress: 0 to 1.
export const RING = 0.33; // inside this distance from the middle (as a share of the width) is the centre
export const dialAngle = (progress) => (-135 + 270 * progress) * TAU / 360;

function pointOn(orbit, angle, sway = 0) {
  const x = orbit.rx * Math.cos(angle), y = orbit.ry * Math.sin(angle);
  const c = Math.cos(orbit.turn + sway), s = Math.sin(orbit.turn + sway);
  return [orbit.x + x * c - y * s, orbit.y + x * s + y * c];
}

function nearestAngle(orbit, x, y) {
  let nearest = 0, least = Infinity;
  for (let angle = 0; angle < TAU; angle += 0.01) {
    const [px, py] = pointOn(orbit, angle);
    const distance = Math.hypot(px - x, py - y);
    if (distance < least) { least = distance; nearest = angle; }
  }
  return nearest;
}

const disc = (pen, x, y, r) => { pen.beginPath(); pen.arc(x, y, r, 0, TAU); };

// ---------- The parts that never change, painted once ----------

function paintBack(pen) {
  disc(pen, 512, 512, 455); pen.fillStyle = '#071430'; pen.fill();
  const deep = pen.createRadialGradient(540, 520, 20, 512, 512, 362);
  deep.addColorStop(0, '#16418f'); deep.addColorStop(0.45, '#0e2858'); deep.addColorStop(1, '#071330');
  disc(pen, 512, 512, 362); pen.fillStyle = deep; pen.fill();
  for (let i = 0; i < 34; i++) { // stars, scattered evenly by the golden angle
    const r = 40 + 300 * Math.sqrt(((i * 37) % 34) / 34);
    disc(pen, 512 + r * Math.cos(i * 2.4), 512 + r * Math.sin(i * 2.4), 1.3 + (i % 3) * 0.7);
    pen.fillStyle = `rgb(200 215 245 / ${0.35 + (i % 4) * 0.15})`; pen.fill();
  }
  const ring = pen.createLinearGradient(90, 860, 900, 150);
  ring.addColorStop(0, '#2b6ff3'); ring.addColorStop(0.55, '#25bee1'); ring.addColorStop(1, '#22e6d4');
  pen.strokeStyle = ring;
  disc(pen, 512, 512, 455); pen.lineWidth = 12; pen.stroke();
  disc(pen, 512, 512, 361); pen.lineWidth = 4; pen.stroke();

  const at = (hz) => dialAngle(Math.log(hz / 40) / Math.log(400)) - TAU / 4;
  pen.beginPath(); pen.arc(512, 512, 361, at(2000), at(5000));
  pen.strokeStyle = '#ffffff'; pen.lineWidth = 9; pen.lineCap = 'round'; pen.stroke();

  pen.fillStyle = '#ffffff'; pen.font = '700 66px Grotesk, sans-serif'; pen.textAlign = 'center'; pen.textBaseline = 'middle';
  [...'ANESIS'].forEach((letter, i) => {
    const angle = (i - 2.5) * 10.5 * TAU / 360;
    pen.save(); pen.translate(512 + 407 * Math.sin(angle), 512 + 407 * Math.cos(angle)); pen.rotate(-angle);
    pen.fillText(letter, 0, 0); pen.restore();
  });
}

function paintBand(pen, orbit, front) {
  const outer = [], inner = [];
  for (let i = 0; i <= 40; i++) {
    const angle = (front ? 0 : Math.PI) + Math.PI * i / 40;
    const [x, y] = pointOn(orbit, angle), [nx, ny] = pointOn(orbit, angle + 0.01);
    const d = Math.hypot(nx - x, ny - y), half = orbit.wide * (0.12 + 0.88 * Math.abs(Math.sin(angle)) ** 0.8) / 2;
    outer.push([x - (ny - y) / d * half, y + (nx - x) / d * half]);
    inner.push([x + (ny - y) / d * half, y - (nx - x) / d * half]);
  }
  const across = pen.createLinearGradient(170, 0, 850, 0);
  (front ? orbit.front : orbit.rear).forEach((color, i) => across.addColorStop(i / 2, color));
  pen.beginPath();
  for (const point of [...outer, ...inner.toReversed()]) pen.lineTo(...point);
  pen.fillStyle = across; pen.fill();
  pen.beginPath();
  for (const point of inner) pen.lineTo(...point);
  pen.strokeStyle = orbit.edge[front ? 0 : 1]; pen.lineWidth = 3; pen.stroke();
}

function paintNeedle(pen) {
  const shaft = pen.createLinearGradient(0, 869, 0, 192);
  shaft.addColorStop(0, '#1f5fcf'); shaft.addColorStop(0.55, '#2064c4'); shaft.addColorStop(1, '#2fd3d6');
  pen.fillStyle = shaft; pen.fillRect(503, 194, 18, 675);
  const tip = pen.createLinearGradient(0, 202, 0, 12);
  tip.addColorStop(0, '#9ff7ec'); tip.addColorStop(0.6, '#ffffff');
  pen.fillStyle = tip; pen.strokeStyle = '#071430'; pen.lineWidth = 5;
  pen.beginPath();
  for (const point of [[503, 200], [493, 104], [512, 10], [531, 104], [521, 200]]) pen.lineTo(...point);
  pen.closePath(); pen.stroke(); pen.fill();
}

function paintName(pen) {
  const white = pen.createLinearGradient(300, 417, 400, 613); white.addColorStop(0, '#ffffff'); white.addColorStop(1, '#e3eaf7');
  pen.fillStyle = white; pen.fill(M);
  const cyan = pen.createLinearGradient(410, 0, 492, 0); cyan.addColorStop(0, '#a9b6bf'); cyan.addColorStop(0.2, '#c9f4ef'); cyan.addColorStop(1, '#22e6d4');
  pen.fillStyle = cyan; pen.fill(T);
  pen.fillStyle = '#3cf0e0'; pen.font = '700 92px Grotesk, sans-serif'; pen.fillText('24', 612, 465);
}

function paintGlow(pen, from, color) {
  const glow = pen.createRadialGradient(512, 512, from, 512, 512, 511);
  glow.addColorStop(0, `rgb(${color})`); glow.addColorStop(1, `rgb(${color} / 0)`);
  disc(pen, 512, 512, 511); pen.fillStyle = glow; pen.fill();
}

function paintBall(pen, tint) {
  const ball = pen.createRadialGradient(330, 310, 0, 512, 512, 511);
  tint.forEach((color, i) => ball.addColorStop(i / 2, color));
  disc(pen, 512, 512, 511); pen.fillStyle = ball; pen.fill();
}

// ---------- The moving emblem ----------

export function createEmblem(canvas) {
  const pen = canvas.getContext('2d');
  const planets = PLANETS.map(([orbit, x, y, size, tint]) => ({ orbit, angle: nearestAngle(orbit, x, y), size, tint, energy: 0, lit: 0 }));
  let sheets, size = 0;
  let before = new Float32Array(LINES), after = new Float32Array(LINES);
  let pace = 0, sway = 0, bass = 0;

  function resize() {
    size = canvas.width = canvas.height = Math.round(canvas.clientWidth * Math.min(devicePixelRatio, 2));
    if (!size) return; // not on screen yet
    // A sheet is only as large as what is painted on it: from (left, top), so wide, so high.
    const sheet = ([left, top, wide, high], paint, ...details) => {
      const scale = size / 1024, x = Math.floor(left * scale), y = Math.floor(top * scale); // whole pixels stay sharp
      const paper = new OffscreenCanvas(Math.ceil(wide * scale), Math.ceil(high * scale)), ink = paper.getContext('2d');
      ink.setTransform(scale, 0, 0, scale, -x, -y);
      paint(ink, ...details);
      return { paper, left: x / scale, top: y / scale, wide: paper.width / scale, high: paper.height / scale };
    };
    const whole = [0, 0, 1024, 1024];
    sheets = {
      back: sheet(whole, paintBack), needle: sheet([490, 0, 44, 880], paintNeedle), name: sheet([296, 380, 430, 240], paintName),
      halo: sheet(whole, paintGlow, 455, '37 190 225'), glow: sheet(whole, paintGlow, 150, '34 230 212'),
      balls: Object.fromEntries(Object.entries(TINTS).map(([name, tint]) => [name, sheet(whole, paintBall, tint)])),
      bands: new Map([
        [TEAL, { front: sheet([160, 420, 700, 350], paintBand, TEAL, true), rear: sheet([160, 270, 700, 350], paintBand, TEAL, false) }],
        [BLUE, { front: sheet([210, 370, 610, 410], paintBand, BLUE, true), rear: sheet([210, 270, 610, 410], paintBand, BLUE, false) }],
      ]),
    };
  }

  const put = ({ paper, left, top, wide, high }) => pen.drawImage(paper, left, top, wide, high);

  function stamp({ paper }, x, y, r, opacity = 1) {
    pen.globalAlpha = Math.min(1, opacity);
    pen.drawImage(paper, x - r, y - r, 2 * r, 2 * r);
    pen.globalAlpha = 1;
  }

  function turned(sheet, x, y, angle) {
    pen.save(); pen.translate(x, y); pen.rotate(angle); pen.translate(-x, -y);
    put(sheet);
    pen.restore();
  }

  function drawPlanets(inFront) {
    for (const { orbit, angle, size: base, tint, energy, lit } of planets) {
      if (Math.sin(angle) >= 0 !== inFront) continue;
      const [x, y] = pointOn(orbit, angle, sway);
      const r = base * (1 + 0.5 * energy + 0.8 * lit);
      stamp(sheets.glow, x, y, r * (2 + energy + 2 * lit), 0.35 + 0.35 * energy + 0.65 * lit);
      stamp(sheets.balls[tint], x, y, r);
    }
  }

  // heard: the two sets of levels, or null in silence. turning: whether the planets travel.
  // progress: the place in the song. lit: the planet to point out, if any.
  // Returns false once everything has come to rest.
  function draw({ heard, turning, progress, lit = -1 }, seconds) {
    if (!size) return false;
    const follow = (value, target, share) => value + (target - value) * share;
    before = before.map((value, i) => follow(value, heard?.before[i] ?? 0, heard ? 0.75 : 0.16));
    after = after.map((value, i) => follow(value, heard?.after[i] ?? 0, heard ? 0.75 : 0.16));
    pace = follow(pace, turning ? 1 : 0, 0.06);
    sway = 0.045 * Math.sin(performance.now() / 2600) * pace;
    bass = follow(bass, (after[8] + after[16]) / 2, 0.23);
    planets.forEach((planet, n) => {
      const inRange = after.filter((_, i) => FREQUENCIES[i] >= RANGES[n][0] && FREQUENCIES[i] < RANGES[n][1]);
      planet.energy = follow(planet.energy, inRange.reduce((sum, level) => sum + level, 0) / inRange.length, 0.33);
      planet.angle += pace * seconds * (planet.orbit === TEAL ? 0.24 : -0.19);
      planet.lit = follow(planet.lit, n === lit ? 1 : 0, 0.2);
    });

    pen.setTransform(size / 1024, 0, 0, size / 1024, 0, 0);
    pen.clearRect(0, 0, 1024, 1024);
    stamp(sheets.halo, 512, 512, 512, 0.3 + 0.5 * bass);
    put(sheets.back);

    pen.lineCap = 'round';
    for (let i = 0; i < LINES; i++) {
      const angle = dialAngle(i / (LINES - 1)), s = Math.sin(angle), c = -Math.cos(angle), major = i % 5 === 0;
      const line = (level, color) => {
        const end = 441 - (major ? 34 + 40 * level : 13 + 61 * level);
        pen.beginPath(); pen.moveTo(512 + 441 * s, 512 + 441 * c); pen.lineTo(512 + end * s, 512 + end * c);
        pen.strokeStyle = color; pen.stroke();
      };
      pen.lineWidth = major ? 5 : 3.6;
      line(before[i], 'rgb(150 180 230 / 0.4)');
      line(after[i], major ? '#5efcec' : after[i] > 0.03 ? '#35cfe0' : '#7ca0d5');
    }

    for (const orbit of [TEAL, BLUE]) turned(sheets.bands.get(orbit).rear, orbit.x, orbit.y, sway);
    drawPlanets(false);
    turned(sheets.needle, 512, 512, dialAngle(progress));
    put(sheets.name);
    for (const orbit of [BLUE, TEAL]) turned(sheets.bands.get(orbit).front, orbit.x, orbit.y, sway);
    drawPlanets(true);

    return Boolean(heard) || turning || pace > 0.01 || lit >= 0 || after.some((level) => level > 0.005) || planets.some((planet) => planet.lit > 0.01);
  }

  return { resize, draw };
}
