// The page plays through the app's own sound engine and draws with the app's own emblem.
import { BANDS, MODES, createCalibration, createChain, createPulses, softening } from '../app/src/main/assets/sound.js';
import { createEmblem, FREQUENCIES, RING } from '../app/src/main/assets/emblem.js';

const $ = (id) => document.getElementById(id);
const still = matchMedia('(prefers-reduced-motion: reduce)');
const LENGTH = 32 * 60 / 78, SEAM = 0.1; // the piece lasts 32 beats; the file holds a little more at each end, so that it repeats without a gap

const mode = () => document.querySelector('[name="mode"]:checked').value;
const softness = () => Number($('softness').value) / 100;
const profile = BANDS.map(() => 0);
let original = false, held = false; // the button, and a finger resting on the emblem
let sound, source, place = 0, startedAt = 0, tester = null;

// ---------- Sound ----------

const file = fetch('site/tune.mp3').then((response) => response.arrayBuffer());
function switchOn() {
  if (sound) return;
  const context = new AudioContext({ latencyHint: 'playback' }), chain = createChain(context), calibration = createCalibration(context);
  const look = () => new AnalyserNode(context, { fftSize: 4096, smoothingTimeConstant: 0.65 });
  sound = { context, chain, calibration, before: look(), after: look() };
  chain.output.connect(sound.after);
  chain.output.connect(calibration.input);
  calibration.output.connect(context.destination);
  sound.tune = file.then((bytes) => context.decodeAudioData(bytes));
  apply();
}
const position = () => (source ? (sound.context.currentTime - startedAt) % LENGTH : place);
async function start(from = place) {
  switchOn();
  sound.context.resume();
  const buffer = await sound.tune;
  source?.stop();
  source = new AudioBufferSourceNode(sound.context, { buffer, loop: true, loopStart: SEAM, loopEnd: SEAM + LENGTH });
  source.connect(sound.before);
  source.connect(sound.chain.input);
  source.start(0, SEAM + from);
  startedAt = sound.context.currentTime - from;
  document.body.classList.add('playing');
  $('play').lastChild.textContent = 'Pause';
  redraw();
}
function pause() {
  if (!source) return;
  place = position();
  source.stop();
  source = null;
  document.body.classList.remove('playing');
  $('play').lastChild.textContent = 'Play the piece';
}
const plain = () => original || held;
function apply() {
  sound?.chain.set(plain() ? 'original' : mode(), softness());
  const drop = -softening(mode(), softness());
  $('reading').textContent = plain() ? 'You are hearing the original' : drop >= 0.05 ? `${drop.toFixed(1)} dB softer where ears are most sensitive` : 'Softness is off: this is the original';
  $('softness').style.setProperty('--to', `${softness() * 100}%`);
  $('original').ariaPressed = original;
  aim = shapeOf(mode(), plain() ? 0 : softness());
  redraw();
}

$('play').onclick = () => { if (tester) endTest(); if (source) pause(); else start(); };
$('original').onclick = () => { original = !original; apply(); if (!source && !tester) start(); };
$('softness').oninput = () => { original = false; apply(); };
for (const radio of document.querySelectorAll('[name="mode"]')) radio.onchange = () => { original = false; apply(); };

// As in the app: a tap in the middle plays and pauses, a finger held there brings back the original, and the ring moves through the piece.
let wait = 0;
$('emblem').onpointerdown = (event) => {
  const box = $('emblem').getBoundingClientRect(), x = (event.clientX - box.left) / box.width - 0.5, y = (event.clientY - box.top) / box.height - 0.5;
  if (Math.hypot(x, y) > RING) {
    const turn = Math.atan2(x, -y) / (2 * Math.PI) * 360;
    if (Math.abs(turn) <= 135) { place = (turn + 135) / 270 * LENGTH * 0.999; if (source) start(place); else redraw(); }
    return;
  }
  wait = setTimeout(() => { wait = 0; if (source) { held = true; apply(); } }, 280);
};
$('emblem').onpointerup = () => { if (wait) { clearTimeout(wait); wait = 0; $('play').click(); } release(); };
$('emblem').onpointercancel = $('emblem').onpointerleave = () => { clearTimeout(wait); wait = 0; release(); };
$('emblem').oncontextmenu = (event) => event.preventDefault();
function release() { if (held) { held = false; apply(); } }

// ---------- What the filters of a mode do, from 40 Hz to 16 kHz ----------

const HZ = Float32Array.from({ length: 160 }, (_, i) => 40 * 400 ** (i / 159));
const offline = new OfflineAudioContext(1, 1, 48000);
function shapeOf(name, share) {
  const { low, ear, high } = MODES[name], total = new Float32Array(HZ.length), gain = new Float32Array(HZ.length), phase = new Float32Array(HZ.length);
  for (const filter of [{ type: 'lowshelf', frequency: low[0], gain: low[1] * share }, { type: 'peaking', frequency: 3200, Q: 0.8, gain: ear * share }, { type: 'highshelf', frequency: high[0], gain: high[1] * share }]) {
    new BiquadFilterNode(offline, filter).getFrequencyResponse(HZ, gain, phase);
    gain.forEach((value, i) => { total[i] += 20 * Math.log10(value); });
  }
  return total;
}
let aim = new Float32Array(HZ.length), shape = new Float32Array(HZ.length);

const pen = $('scope').getContext('2d');
function drawScope(levels) {
  const canvas = $('scope'), wide = canvas.clientWidth, tall = canvas.clientHeight, sharp = Math.min(devicePixelRatio, 2);
  if (canvas.width !== Math.round(wide * sharp) || canvas.height !== Math.round(tall * sharp)) { canvas.width = Math.round(wide * sharp); canvas.height = Math.round(tall * sharp); }
  pen.setTransform(sharp, 0, 0, sharp, 0, 0);
  pen.clearRect(0, 0, wide, tall);
  const small = wide < 700, floor = tall - 34, zero = tall * 0.3, step = (floor - zero) / 15; // pixels for one dB
  const across = (hz) => Math.log(hz / 40) / Math.log(400) * wide, down = (db) => zero - db * step;

  // the range where hearing is most sensitive
  pen.fillStyle = 'rgb(255 255 255 / .09)'; pen.fillRect(across(2000), 0, across(5000) - across(2000), floor);
  // the music: faint as recorded, bright as it reaches the ears
  FREQUENCIES.forEach((hz, i) => {
    const x = across(hz) + 1, bar = small ? 2 : 5, room = floor - zero * 0.6;
    pen.fillStyle = 'rgb(150 180 230 / .35)'; pen.fillRect(x, floor - levels.before[i] * room, bar, levels.before[i] * room);
    pen.fillStyle = 'rgb(47 177 220 / .75)'; pen.fillRect(x, floor - levels.after[i] * room, bar, levels.after[i] * room);
  });
  // what is taken away, between the recording and the curve
  const line = new Path2D(); shape.forEach((db, i) => line.lineTo(i / (shape.length - 1) * wide, down(db)));
  const lost = new Path2D(line); lost.lineTo(wide, zero); lost.lineTo(0, zero); lost.closePath();
  pen.fillStyle = 'rgb(34 230 212 / .22)'; pen.fill(lost);
  pen.strokeStyle = '#ffd9a3'; pen.lineWidth = 2; pen.setLineDash([3, 7]); pen.beginPath(); pen.moveTo(0, zero); pen.lineTo(wide, zero); pen.stroke(); pen.setLineDash([]);
  pen.strokeStyle = '#22e6d4'; pen.lineWidth = small ? 4 : 5; pen.lineJoin = 'round'; pen.stroke(line);

  const edge = Math.max(20, (wide - 1200) / 2), text = (words, x, y, color, align = 'left') => { pen.fillStyle = color; pen.textAlign = align; pen.fillText(words, x, y); };
  pen.font = `500 ${small ? 14 : 16}px Grotesk, sans-serif`;
  text('the recording', edge, zero - 14, '#ffd9a3');
  const middle = (across(2000) + across(5000)) / 2;
  (small ? ['most', 'sensitive'] : ['where hearing is', 'most sensitive']).forEach((words, i) => text(words, middle, 24 + i * 20, '#f4f8fc', 'center'));
  pen.font = '400 14px Grotesk, sans-serif';
  for (const [hz, words] of [[100, '100 Hz'], [400, '400'], [1000, '1 kHz'], [3200, '3.2 kHz'], [9000, '9 kHz']]) text(words, across(hz), tall - 10, '#bccae2', 'center');
}

// ---------- The emblem and the clock of the page ----------

// While nothing plays: the average loudness of the piece along the ring, in dB, and the same after the curve.
const AVERAGE = [-55, -55, -52, -52, -52, -52, -55, -55, -55, -61, -61, -62, -57, -57, -54, -53, -53, -58, -54, -52, -52, -56, -58, -57, -57, -55, -55, -55, -58, -53, -53, -56, -53, -54, -57, -53, -53, -55, -55, -59, -51, -53, -53, -53, -56, -54, -49, -53, -53, -55, -50, -58, -54, -55, -55, -55, -54, -55, -55, -56, -58, -56, -58, -58, -58, -58, -59, -60, -60, -61, -63, -63, -63, -62, -64, -63, -64, -64, -66, -64, -66, -64, -68, -68, -68, -66, -69, -70, -69, -72, -74];
const height = (db, i) => Math.min(1, Math.max(0, (db + 3 * Math.log2(FREQUENCIES[i] / 100) + 72) / 44)) ** 1.5;
const resting = () => ({ before: AVERAGE.map(height), after: AVERAGE.map((db, i) => height(db + shape[Math.round(i / 90 * 159)], i)) });

const emblem = createEmblem($('emblem')), bins = new Float32Array(2048);
function levelsOf(analyser) { // as in the app
  analyser.getFloatFrequencyData(bins);
  const width = analyser.context.sampleRate / analyser.fftSize;
  return FREQUENCIES.map((hz, i) => {
    const from = Math.min(Math.round(hz / width), bins.length - 1), to = Math.min(Math.round((FREQUENCIES[i + 1] ?? hz) / width), bins.length - 1);
    let peak = bins[from];
    for (let bin = from + 1; bin <= to; bin++) peak = Math.max(peak, bins[bin]);
    return height(peak, i);
  });
}
let frame = null, last = 0, beat = 0;
function animate(now) {
  frame = null;
  const loud = source || tester, levels = loud && !still.matches ? { before: levelsOf(sound.before), after: levelsOf(sound.after) } : null;
  const busy = emblem.draw({ heard: levels, turning: Boolean(source) && !still.matches, progress: tester ? 0 : position() / LENGTH, lit: tester?.step }, Math.min(0.1, (now - last) / 1000));
  last = now;
  beat += ((levels ? (levels.after[8] + levels.after[16]) / 2 : 0) - beat) * 0.2;
  document.querySelector('.dial').style.setProperty('--beat', beat.toFixed(3));
  let gap = 0;
  shape = shape.map((db, i) => { const next = still.matches ? aim[i] : db + (aim[i] - db) * 0.2; gap = Math.max(gap, Math.abs(aim[i] - next)); return next; });
  drawScope(levels ?? resting());
  if (busy || beat > 0.01 || gap > 0.01) redraw();
}
function redraw() { frame ??= requestAnimationFrame(animate); }
new ResizeObserver(() => { emblem.resize(); redraw(); }).observe($('emblem'));
new ResizeObserver(redraw).observe($('scope'));

// ---------- The balance test ----------

$('ranges').innerHTML = BANDS.map(({ name }) => `<li><span>${name}</span><i></i></li>`).join('');
const rows = [...$('ranges').children], WORN = [1, 1.5, 3, 5.5, 8]; // an example, until the visitor's own answers take its place
rows.forEach((row, i) => row.style.setProperty('--at', WORN[i] / 15));
function setDifference(db) {
  profile[tester.step] = db;
  tester.pulses.set(db);
  rows[tester.step].style.setProperty('--at', db / 15);
  const share = (at) => `${(at + 15) / 30 * 100}%`;
  $('difference').value = db;
  $('difference').style.setProperty('--from', share(Math.min(0, db)));
  $('difference').style.setProperty('--to', share(Math.max(0, db)));
  $('lowered').textContent = $('difference').ariaValueText = db ? `${db > 0 ? 'Left' : 'Right'} lowered ${Math.abs(db)} dB` : 'Both sides as they are';
}
function showStep(step) {
  tester?.pulses.source.stop();
  const pulses = createPulses(sound.context, BANDS[step]);
  tester = { step, pulses };
  for (const to of [sound.context.destination, sound.before, sound.after]) pulses.output.connect(to);
  pulses.source.start();
  rows.forEach((row, i) => row.classList.toggle('now', i === step));
  $('guide').textContent = step ? 'Again: drag toward the quieter side until both ears hear it equally.' : 'At your usual volume, listen to the pulse in one ear, then the other. Drag toward the quieter side until both sound equal.';
  $('onward').textContent = step < BANDS.length - 1 ? 'Next range' : 'Play the piece, evened out';
  setDifference(profile[step]);
  redraw();
}
function endTest() {
  tester.pulses.source.stop();
  tester = null;
  rows.forEach((row) => row.classList.remove('now'));
  $('tester').hidden = true;
  $('test').hidden = false;
  sound.calibration.set(profile);
}
$('test').onclick = () => {
  pause();
  switchOn();
  sound.context.resume();
  $('test').hidden = $('example').hidden = true;
  $('tester').hidden = false;
  rows.forEach((row, i) => row.style.setProperty('--at', profile[i] / 15));
  showStep(0);
  $('difference').focus({ preventScroll: true });
};
$('difference').oninput = () => setDifference(Number($('difference').value));
$('onward').onclick = () => {
  const { step } = tester;
  if (step === BANDS.length - 1) { endTest(); return start(0); }
  if (!profile[step + 1]) profile[step + 1] = profile[step]; // one side is often weaker throughout
  showStep(step + 1);
};
document.addEventListener('visibilitychange', () => { if (document.hidden && tester) endTest(); });

document.fonts.load('700 66px Grotesk').then(() => { emblem.resize(); redraw(); });
apply();
