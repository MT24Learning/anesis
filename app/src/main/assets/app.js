import { BANDS, createCalibration, createChain, createPulses, softening } from './sound.js';
import { createEmblem, FREQUENCIES, RING } from './emblem.js';

// Provided by the Android side: list, allowed, allow, output, state.
const { Native } = window;
const $ = (id) => document.getElementById(id);

const ABOUT = {
  comfort: 'Eases harsh sounds and sudden peaks',
  warm: 'Fuller lows, mellow highs',
  calm: 'Even and steady, like speakers in a room',
  night: 'For low volume: less bass, clear quiet parts',
};
const HOLD = 'Hold the emblem to hear the original';

const audio = new Audio();
const settings = {
  mode: 'comfort', softness: 70, profiles: {}, // calibration by headphone name: dB for each sound range
  repeat: false, shuffle: false, song: null, position: 0, hidden: [],
  ...JSON.parse(localStorage.settings ?? '{}'),
};
const save = () => { localStorage.settings = JSON.stringify(settings); };

let songs = [];
let output = { name: '', headphones: false }; // where the sound comes out
let calibrating = null; // { step, profile, pulses, wasPlaying } while the calibration is open
const current = () => songs.find((song) => song.id === settings.song);
const two = (value) => String(Math.floor(value)).padStart(2, '0');
const clock = (seconds) => (seconds < 3600 ? `${Math.floor(seconds / 60)}:` : `${Math.floor(seconds / 3600)}:${two(seconds / 60 % 60)}:`) + two(seconds % 60);
const named = (song) => song.title?.trim() || 'Untitled';
const decibels = (value) => `${value.toFixed(1).replace('.0', '')} dB`;

// ---------- Sound ----------

let sound; // created on the first play

function startSound() {
  // 'playback' puts Android on its music path, with a roomy buffer. The default is meant for games
  // and instruments: a buffer of a few milliseconds, which stutters whenever the phone is busy.
  const context = new AudioContext({ latencyHint: 'playback' });
  const chain = createChain(context);
  const calibration = createCalibration(context);
  const before = new AnalyserNode(context, { fftSize: 4096, smoothingTimeConstant: 0.65 });
  const after = new AnalyserNode(context, { fftSize: 4096, smoothingTimeConstant: 0.65 });
  const source = new MediaElementAudioSourceNode(context, { mediaElement: audio });
  const fade = new GainNode(context); // closes for a moment around every jump, which would click otherwise
  source.connect(fade);
  fade.connect(before);
  fade.connect(chain.input);
  chain.output.connect(after);
  chain.output.connect(calibration.input);
  calibration.output.connect(context.destination);
  sound = { context, chain, calibration, before, after, fade };
  applyMode();
  applyCalibration();
}

// Switching the sound on and off takes the phone a moment. One after the other, or a quick pause
// after a play leaves it switched on but standing still.
let switching = Promise.resolve();
const power = (on) => {
  switching = switching.then(() => Promise.race([on ? sound.context.resume() : sound.context.suspend(), rest(2000)])).catch(() => {});
};
const rest = (ms) => new Promise((done) => { setTimeout(done, ms); });

async function hush() {
  if (!sound) return;
  const { context, fade } = sound, from = context.currentTime;
  fade.gain.setTargetAtTime(0, from, 0.004);
  for (let i = 0; !audio.paused && i < 25 && context.currentTime < from + 0.03; i++) await rest(10);
}
const unhush = () => sound?.fade.gain.setTargetAtTime(1, sound.context.currentTime, 0.008);

const applyMode = (mode = settings.mode) => sound?.chain.set(mode, settings.softness / 100);

function applyCalibration() {
  sound?.calibration.set(settings.profiles[output.name] ?? BANDS.map(() => 0));
}

function showMode() {
  const drop = -softening(settings.mode, settings.softness / 100);
  $('reading').textContent = holding === 'original' ? 'The original recording'
    : drop >= 0.05 ? `${drop.toFixed(1)} dB softer where ears are most sensitive`
    : 'Softness is off: this is the original';
  $('about').textContent = settings.heldBefore ? ABOUT[settings.mode] : HOLD;
  showSlider($('softness'), settings.softness);
}

for (const radio of document.querySelectorAll('[name="mode"]')) {
  radio.checked = radio.value === settings.mode;
  radio.onchange = () => { settings.mode = radio.value; applyMode(); showMode(); save(); };
}
$('softness').oninput = () => {
  settings.softness = Number($('softness').value);
  applyMode();
  showMode();
  save();
};

// Fills a slider from its start, or from zero when it has two sides.
function showSlider(slider, value) {
  const { min, max } = slider;
  const share = (at) => `${(at - min) / (max - min) * 100}%`;
  slider.value = value;
  slider.style.setProperty('--from', share(min < 0 ? Math.min(0, value) : min));
  slider.style.setProperty('--to', share(min < 0 ? Math.max(0, value) : value));
}

// ---------- The emblem ----------

const emblem = createEmblem($('emblem'));
const still = matchMedia('(prefers-reduced-motion: reduce)');
const bins = new Float32Array(2048);

function readLevels(analyser) {
  analyser.getFloatFrequencyData(bins);
  const width = analyser.context.sampleRate / analyser.fftSize;
  return FREQUENCIES.map((hz, i) => {
    const from = Math.min(Math.round(hz / width), bins.length - 1);
    const to = Math.min(Math.round((FREQUENCIES[i + 1] ?? hz) / width), bins.length - 1);
    let peak = bins[from];
    for (let bin = from + 1; bin <= to; bin++) peak = Math.max(peak, bins[bin]);
    // Music carries far less energy up high; +3 dB per octave keeps the whole ring alive.
    return Math.min(1, Math.max(0, (peak + 3 * Math.log2(hz / 100) + 72) / 44)) ** 1.5;
  });
}

let frame = null; // the next picture, if one is due
let drawn = 0;

function animate(now) {
  if ($('library').open) { frame = null; return; } // nobody sees it, and the sound needs the phone more
  frame = requestAnimationFrame(animate);
  if (now - drawn < 30) return; // about 30 pictures a second is plenty; the rest is left for the sound
  const heard = (!audio.paused || calibrating) && !still.matches;
  const moving = emblem.draw({
    heard: heard ? { before: readLevels(sound.before), after: readLevels(sound.after) } : null,
    turning: !audio.paused && !still.matches,
    progress: calibrating ? 0 : Math.min(1, (turning ?? settings.position) / songLength()),
    lit: calibrating?.step,
  }, Math.min(0.1, (now - drawn) / 1000));
  drawn = now;
  if (!moving) { cancelAnimationFrame(frame); frame = null; }
}
const redraw = () => { frame ??= requestAnimationFrame(animate); };

// The ring moves through the song; the centre plays and pauses, and held down it plays the original.
let turning = null; // the place the finger points at, in seconds
let holding = null; // a timer, then 'original'

function touchAt(event) {
  const box = $('emblem').getBoundingClientRect();
  const x = (event.clientX - box.left) / box.width - 0.5, y = (event.clientY - box.top) / box.height - 0.5;
  const progress = (Math.atan2(x, -y) * 360 / (2 * Math.PI) + 135) / 270;
  return { onRing: Math.hypot(x, y) > RING, off: progress < -0.03 || progress > 1.03, seconds: Math.min(1, Math.max(0, progress)) * songLength() };
}

$('emblem').onpointerdown = (event) => {
  if (calibrating || !event.isPrimary) return;
  $('emblem').setPointerCapture(event.pointerId);
  const { onRing, off, seconds } = touchAt(event);
  if (onRing) {
    if (off) return; // below the ring's two ends there is only the lettering
    if (audio.src) { turning = seconds; showTime(); }
    return;
  }
  holding = setTimeout(() => {
    if (audio.paused) return;
    holding = 'original';
    settings.heldBefore = true;
    applyMode('original');
    showMode();
  }, 300);
};
$('emblem').onpointermove = (event) => {
  if (turning === null) return;
  turning = touchAt(event).seconds;
  showTime();
};
function release(event) {
  if (turning !== null) {
    if (event.type === 'pointerup') player.seek(turning);
    turning = null;
    showTime();
  } else if (holding === 'original') {
    holding = null;
    applyMode();
    showMode();
  } else if (holding) {
    clearTimeout(holding);
    holding = null;
    if (event.type === 'pointerup') toggle();
  }
}
$('emblem').onpointerup = $('emblem').onpointercancel = release;
$('emblem').oncontextmenu = (event) => event.preventDefault();
$('seek').oninput = () => player.seek(Number($('seek').value)); // for keyboards and screen readers

// ---------- Calibration ----------

function showOutput() {
  const profile = settings.profiles[output.name];
  $('headphones').textContent = output.name === 'Wired headphones' ? 'Any wired headphones' : output.name; // a plug does not say which pair it is
  $('calibrate').hidden = !output.headphones;
  $('calibrated').textContent = !output.headphones ? 'Connect headphones to calibrate them'
    : profile ? describe(profile) : 'Not calibrated yet';
}

function describe(profile) {
  const left = Math.max(0, ...profile), right = Math.max(0, ...profile.map((db) => -db));
  if (!left && !right) return 'Both sides are equal';
  if (left && right) return `Both sides evened, up to ${decibels(Math.max(left, right))}`;
  return `${left ? 'Left' : 'Right'} lowered up to ${decibels(left || right)}`;
}

function openCalibration() {
  if (!sound) startSound();
  const wasPlaying = wanted;
  const known = settings.profiles[output.name];
  calibrating = { step: 0, profile: known?.slice() ?? BANDS.map(() => 0), fresh: !known, wasPlaying };
  wanted = false;
  audio.pause();
  power(true);
  $('player').hidden = $('reading').hidden = $('times').hidden = true;
  $('calibration').hidden = false;
  $('forget').hidden = !known;
  showStep();
  $('difference').focus({ preventScroll: true });
}

function showStep() {
  const { step, profile, pulses } = calibrating;
  pulses?.source.stop();
  calibrating.pulses = createPulses(sound.context, BANDS[step]);
  calibrating.pulses.output.connect(sound.context.destination);
  calibrating.pulses.output.connect(sound.before);
  calibrating.pulses.output.connect(sound.after);
  calibrating.pulses.source.start();
  $('title').textContent = 'Calibrate';
  $('artist').textContent = output.name;
  $('range').textContent = `${BANDS[step].name} sounds`;
  $('step').textContent = `${step + 1} of ${BANDS.length}`;
  $('guide').textContent = step === 0
    ? 'At your usual volume, listen to the pulse in one ear, then the other. Drag toward the quieter side until both sound equal.'
    : 'Again: drag toward the quieter side until both ears hear it equally.';
  $('back').textContent = step === 0 ? 'Cancel' : 'Back';
  $('forward').textContent = step === BANDS.length - 1 ? 'Save' : 'Next';
  setDifference(profile[step]);
  redraw();
}

function setDifference(db) {
  calibrating.profile[calibrating.step] = db;
  calibrating.pulses.set(db);
  showSlider($('difference'), db);
  $('lowered').textContent = $('difference').ariaValueText = db ? `${db > 0 ? 'Left' : 'Right'} lowered ${decibels(Math.abs(db))}` : 'Both sides as they are';
}

function closeCalibration() {
  const { pulses, wasPlaying } = calibrating;
  pulses.source.stop();
  calibrating = null;
  $('player').hidden = $('reading').hidden = $('times').hidden = false;
  $('calibration').hidden = true;
  applyCalibration();
  showOutput();
  showSong();
  if (wasPlaying) play();
  else if (audio.paused) power(false);
  $('calibrate').focus({ preventScroll: true });
}

$('calibrate').onclick = openCalibration;
$('forget').onclick = () => { delete settings.profiles[output.name]; save(); closeCalibration(); };
$('difference').oninput = () => setDifference(Number($('difference').value));
$('back').onclick = () => {
  if (calibrating.step === 0) return closeCalibration();
  calibrating.step -= 1;
  showStep();
};
$('forward').onclick = () => {
  const { step, profile, fresh } = calibrating;
  if (step === BANDS.length - 1) {
    settings.profiles[output.name] = profile;
    save();
    return closeCalibration();
  }
  // Headphones are often weaker on one side throughout, so the next range starts from this answer.
  if (fresh && !profile[step + 1]) profile[step + 1] = profile[step];
  calibrating.step += 1;
  showStep();
};
document.onvisibilitychange = () => { if (document.hidden && calibrating) closeCalibration(); };

// ---------- Playing ----------

function tellPhone() {
  const song = current();
  if (!song) return;
  Native.state(named(song), song.artist, Math.round((audio.duration || 0) * 1000), Math.round(audio.currentTime * 1000), audio.paused ? 0 : 1);
}

let wanted = false; // music should be playing. A pause while a song is loading must still count.
let aim = null; // the place a jump is going to, until it is there
let onward = false; // the song was reached by going on, not chosen: if it cannot be played, the next one is tried
let failures = 0;
let loaded = null, coming = null; // the song that is in the player, and the one on its way there
let leaving = false; // this pause only makes room for another song

// Returns false when another song was chosen meanwhile.
async function load(id, position = 0) {
  settings.song = id;
  settings.position = aim = position; // the song before may still be playing: its time no longer counts
  coming = id;
  save();
  showSong();
  const response = await fetch(`/song/${encodeURI(id)}`);
  const blob = await response.blob();
  if (settings.song !== id) return false;
  await hush();
  if (settings.song !== id) return false;
  URL.revokeObjectURL(audio.src);
  audio.src = URL.createObjectURL(blob);
  audio.currentTime = aim;
  loaded = id;
  coming = aim = null;
  return true;
}

async function play(id = settings.song) {
  if (!songs.length) return openLibrary();
  wanted = true;
  if (!sound) startSound();
  if (id === coming) return; // it will play as soon as it is here
  if (id !== loaded && !await load(id, id === settings.song ? settings.position : 0)) return;
  if (wanted) await audio.play().catch(() => {}); // what cannot be played is dealt with below, at 'error'
}

let order = []; // of the list as it was last seen

// The shuffled order, as song ids. Every song is heard once before any comes back.
let mix = [];

function shuffled(ids) {
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  return ids;
}

function newMix() {
  mix = [settings.song, ...shuffled(songs.map((song) => song.id).filter((id) => id !== settings.song))];
}

// Songs came or went: keep what has been heard, and slip new songs in among those still to come.
function updateMix() {
  const ids = new Set(songs.map((song) => song.id));
  const known = new Set(mix);
  mix = mix.filter((id) => ids.has(id));
  if (!mix.includes(settings.song)) return newMix();
  const next = mix.indexOf(settings.song) + 1;
  for (const id of ids) {
    if (!known.has(id)) mix.splice(next + Math.floor(Math.random() * (mix.length - next + 1)), 0, id);
  }
}

function step(by) {
  if (!songs.length) return;
  if (settings.shuffle && by > 0 && settings.song === mix.at(-1)) newMix(); // all heard: a fresh order
  const line = settings.shuffle ? mix : order, at = line.indexOf(settings.song);
  if (settings.shuffle && by < 0 && at === 0) { player.seek(0); return play(); } // nothing was heard before it
  onward = true;
  play(line[(at + by + line.length) % line.length]);
}

function showOrder() {
  audio.loop = settings.repeat;
  $('repeat').ariaPressed = settings.repeat;
  $('shuffle').ariaPressed = settings.shuffle;
}

$('repeat').onclick = () => { settings.repeat = !settings.repeat; save(); showOrder(); };
$('shuffle').onclick = () => { settings.shuffle = !settings.shuffle; save(); newMix(); showOrder(); };

// Called by the lock screen, the notification and headphone buttons.
const player = window.player = {
  play: () => play(),
  pause: () => {
    wanted = false;
    if (calibrating) calibrating.wasPlaying = false; // unplugged, or paused from the lock screen: then nothing starts by itself
    if (audio.paused) stopped(); // between two songs
    else audio.pause();
  },
  next: () => step(1),
  previous: () => (settings.position > 5 ? player.seek(0) : step(-1)),
  seek: async (seconds) => {
    settings.position = seconds;
    save();
    if (!loaded && !coming) return showTime();
    const moving = aim !== null;
    aim = seconds;
    if (moving) return; // the jump that is under way will land here
    await hush();
    if (aim !== null) audio.currentTime = aim;
    aim = null;
  },
};
const toggle = () => (wanted ? player.pause() : player.play());

audio.addEventListener('play', () => {
  wanted = !audio.paused; // also when the phone gives the sound back after a call
  if (calibrating) { // started from the lock screen or the headphones
    calibrating.wasPlaying = false;
    closeCalibration();
  }
  window.headphones.changed();
  document.body.classList.add('playing');
  $('toggle').ariaLabel = 'Pause';
  power(true);
  redraw();
});
function stopped() {
  document.body.classList.remove('playing');
  $('toggle').ariaLabel = 'Play';
  if (sound && !calibrating) power(false); // lets the phone sleep
  save();
  tellPhone();
}
// At the end of a song nothing is switched off: the next one is on its way, and a phone that is told
// "paused" with its screen off may fall asleep before it starts.
audio.addEventListener('pause', () => {
  if (audio.ended && wanted) return;
  if (leaving) { leaving = false; return; }
  wanted = false;
  stopped();
});
for (const event of ['playing', 'seeked']) audio.addEventListener(event, () => { unhush(); tellPhone(); });
audio.addEventListener('playing', () => { failures = 0; });
audio.addEventListener('ended', () => step(1));
// A format the phone can store but not decode.
audio.addEventListener('error', () => {
  if (!audio.getAttribute('src')) return;
  failures += 1;
  if (wanted && onward && failures < songs.length) return step(1); // one bad file must not end the music
  wanted = false;
  audio.pause();
  stopped();
  $('artist').textContent = 'Your phone cannot play this file';
});
audio.addEventListener('timeupdate', () => {
  if (aim !== null || !audio.getAttribute('src')) return; // still telling the time of what was left behind
  const before = settings.position;
  settings.position = audio.currentTime;
  if (Math.floor(before / 5) !== Math.floor(settings.position / 5)) {
    save();
    window.headphones.changed(); // the output can also be switched from the phone's own menu
  }
  showTime();
});

$('toggle').onclick = toggle;
$('next').onclick = player.next;
$('previous').onclick = player.previous;

// ---------- What is on screen ----------

const songLength = () => audio.duration || (current()?.duration ?? 0) / 1000 || 1;

function showTime() {
  const seconds = turning ?? settings.position;
  $('seek').max = songLength();
  $('seek').value = seconds;
  $('seek').disabled = !audio.src;
  $('seek').ariaValueText = $('elapsed').textContent = clock(seconds);
  $('length').textContent = current() ? clock(songLength()) : '';
  redraw();
}

function showSong() {
  showTime();
  showSongs();
  if (calibrating) return; // the heading says what is being calibrated
  const song = current();
  $('title').textContent = song ? named(song) : 'MT24 Anesis';
  $('artist').textContent = song ? song.artist : 'The music on your phone will appear here';
}

function showSongs() {
  $('count').textContent = songs.length || '';
  $('allow').hidden = Native.allowed();
  $('empty').textContent = !Native.allowed()
    ? 'Anesis plays the music already on your phone. It only reads your songs: it never copies, changes or sends them.'
    : songs.length ? '' : 'There is no music on your phone yet. Any song you save will appear here by itself.';
  $('unhide').hidden = !settings.hidden.length;
  $('unhide').textContent = `Show hidden songs (${settings.hidden.length})`;
  if (!$('library').open) return $('songs').replaceChildren(); // a long list costs time, so it is made when it is opened
  $('songs').replaceChildren(...songs.map((song) => {
    const item = document.createElement('li');
    item.className = song.id === settings.song ? 'current' : '';
    item.innerHTML = '<button class="song"><b dir="auto"></b><span dir="auto"></span><time></time></button><button class="quiet">Hide</button>';
    const [open, hide] = item.children;
    open.children[0].textContent = named(song);
    open.children[1].textContent = song.artist;
    open.children[2].textContent = clock(song.duration / 1000);
    open.onclick = () => { $('library').close(); onward = false; play(song.id); newMix(); };
    hide.onclick = () => {
      const at = [...$('songs').children].indexOf(item);
      settings.hidden.push(song.id);
      window.library.changed();
      ($('songs').children[at] ?? $('songs').lastChild)?.lastChild.focus({ preventScroll: true });
    };
    return item;
  }));
}

function openLibrary() {
  $('library').showModal();
  showSongs();
  $('songs').querySelector('.current')?.scrollIntoView({ block: 'center' });
}
$('open-songs').onclick = openLibrary;
$('library').onclose = redraw;
$('allow').onclick = () => Native.allow();
$('unhide').onclick = () => { settings.hidden = []; window.library.changed(); };

// ---------- News from the phone ----------

window.library = {
  changed() {
    songs = JSON.parse(Native.list()).filter((song) => !settings.hidden.includes(song.id));
    let goOn = false;
    if (!current()) { // deleted or hidden: go on with the one that came after it
      const ids = new Set(songs.map((song) => song.id)), old = settings.shuffle ? mix : order;
      goOn = wanted && songs.length > 0;
      leaving = goOn && !audio.paused;
      audio.pause();
      audio.removeAttribute('src');
      loaded = coming = aim = null;
      settings.song = old.slice(old.indexOf(settings.song) + 1).find((id) => ids.has(id)) ?? songs[0]?.id ?? null;
      settings.position = 0;
    }
    order = songs.map((song) => song.id);
    updateMix();
    save();
    showSong();
    if (goOn) { onward = true; play(); }
  },
};

window.headphones = {
  changed() {
    const now = JSON.parse(Native.output());
    if (now.name === output.name) return;
    if (calibrating) closeCalibration();
    output = now;
    applyCalibration();
    showOutput();
  },
};

// The phone's back button: closes what is open. Returns false when there is nothing to close.
window.goBack = () => {
  const open = document.querySelector('dialog[open]');
  if (open) open.close();
  else if (calibrating) $('back').click();
  else return false;
  return true;
};

const resize = () => { emblem.resize(); redraw(); };
new ResizeObserver(resize).observe($('emblem'));
document.fonts.load('700 66px Grotesk').then(resize); // the emblem carries lettering
window.headphones.changed();
window.library.changed();
showMode();
showOrder();
if (!Native.allowed() && !settings.asked) { // on the first opening only
  settings.asked = true;
  save();
  Native.allow();
}
