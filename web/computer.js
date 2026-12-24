// The Android side, played by a browser. You choose the folder with your music once; it is read on this computer and never copied.
import { tagsOf } from './tags.js';
const MUSIC = /\.(mp3|m4a|aac|ogg|oga|opus|flac|wav|webm)$/i;

// ---------- What is remembered: the folder, and what each song is called ----------

const store = await new Promise((done) => {
  const asked = indexedDB.open('anesis', 1);
  asked.onupgradeneeded = () => asked.result.createObjectStore('kept');
  asked.onsuccess = () => done(asked.result);
  asked.onerror = () => done(null); // a private window: until it is closed
});
const ask = (request) => new Promise((done) => { request.onsuccess = () => done(request.result); request.onerror = () => done(undefined); });
const recall = (name) => (store ? ask(store.transaction('kept').objectStore('kept').get(name)) : undefined);
const keep = (name, value) => store && ask(store.transaction('kept', 'readwrite').objectStore('kept').put(value, name));

let folder = await recall('folder'), open = false, songs = [], files = new Map(); // files: only where a browser cannot remember a folder
let known = await recall('songs') ?? [];
if (folder) {
  open = await folder.queryPermission({ mode: 'read' }) === 'granted';
  if (open) songs = known;
}

// ---------- The folder ----------

async function* within(place, path = '') {
  for await (const one of place.values()) {
    if (one.name.startsWith('.')) continue;
    if (one.kind === 'directory') yield* within(one, `${path}${one.name}/`);
    else if (MUSIC.test(one.name)) yield [path + one.name, () => one.getFile()];
  }
}
const lengthOf = (file) => new Promise((done) => {
  const probe = new Audio(), url = URL.createObjectURL(file), end = (seconds) => { clearTimeout(late); URL.revokeObjectURL(url); done(Number.isFinite(seconds) ? Math.round(seconds * 1000) : 0); };
  const late = setTimeout(end, 4000, 0);
  probe.preload = 'metadata';
  probe.onloadedmetadata = () => end(probe.duration);
  probe.onerror = () => end(0);
  probe.src = url;
});
const show = () => { if (JSON.stringify(songs) !== shown) { shown = JSON.stringify(songs); window.library?.changed(); } };
let shown = JSON.stringify(songs), looking = null;

function look() {
  looking ??= (async () => {
    const before = new Map(known.map((song) => [song.id, song])), now = [], fresh = [];
    for await (const [id, get] of folder ? within(folder) : files.entries()) {
      const file = await get().catch(() => null);
      if (!file) continue;
      const old = before.get(id), song = old?.size === file.size && old.time === file.lastModified ? old : { id, size: file.size, time: file.lastModified, duration: old?.duration ?? 0, ...await tagsOf(file) };
      if (song !== old) fresh.push([song, file]);
      now.push(song);
    }
    now.sort((a, b) => b.time - a.time || a.id.localeCompare(b.id)); // the newest first, as on the phone
    songs = known = now;
    show();
    await Promise.all([0, 1, 2, 3].map(async () => { for (let next; (next = fresh.pop());) next[0].duration = await lengthOf(next[1]); }));
    show();
    if (folder) await keep('songs', known);
  })().catch(() => {}).finally(() => { looking = null; describe(); });
  return looking;
}

async function choose(another = false) {
  if (!window.showDirectoryPicker) return document.getElementById('files').click();
  try {
    if (folder && !another) {
      if (await folder.requestPermission({ mode: 'read' }) !== 'granted') return;
    } else {
      folder = await showDirectoryPicker({ id: 'music', startIn: 'music', mode: 'read' });
      await keep('folder', folder);
      navigator.storage?.persist?.();
    }
  } catch { return; } // closed without choosing
  open = true;
  await look();
}

// ---------- What the app asks for ----------

const fetchFile = window.fetch.bind(window);
window.fetch = async (what, ...rest) => {
  if (typeof what !== 'string' || !what.startsWith('/song/')) return fetchFile(what, ...rest);
  const id = decodeURI(what.slice(6));
  if (files.has(id)) return new Response(await files.get(id)());
  const steps = id.split('/'), name = steps.pop();
  try {
    let place = folder;
    for (const step of steps) place = await place.getDirectoryHandle(step);
    return new Response(await (await place.getFileHandle(name)).getFile());
  } catch { return new Response(''); } // gone since the last look: the app goes on to the next one
};

const media = navigator.mediaSession;
let told = '';
window.Native = {
  list: () => JSON.stringify(songs),
  allowed: () => open,
  allow() { if (navigator.userActivation.isActive) choose(); },
  output: () => '{"name":"My headphones","headphones":true}', // a browser does not say which pair it is
  state(title, artist, duration, position, playing) {
    if (!media) return;
    if (told !== title + artist) { told = title + artist; media.metadata = new MediaMetadata({ title, artist, album: 'Anesis', artwork: [{ src: new URL('icon-512.png', import.meta.url).href, sizes: '512x512', type: 'image/png' }] }); }
    media.playbackState = playing ? 'playing' : 'paused';
    if (duration) media.setPositionState({ duration: duration / 1000, position: Math.min(position, duration) / 1000 });
  },
};

// ---------- What is said about a phone, said about a computer ----------

const SAID = {
  'The music on your phone will appear here': 'The music on this computer will appear here',
  'Anesis plays the music already on your phone. It only reads your songs: it never copies, changes or sends them.': 'Anesis plays the music already on this computer. It only reads your songs: it never copies, changes or sends them.',
  'There is no music on your phone yet. Any song you save will appear here by itself.': 'There is no music in this folder yet. Any song you save there will appear here by itself.',
  'Allow access to music': 'Choose your music folder',
};
const $ = (id) => document.getElementById(id);
const say = () => { for (const id of ['artist', 'empty', 'allow']) { const now = $(id).textContent, better = now === 'Allow access to music' && folder ? `Open “${folder.name}” again` : SAID[now]; if (better) $(id).textContent = better; } };
new MutationObserver(say).observe(document.body, { subtree: true, childList: true, characterData: true });

const other = Object.assign(document.createElement('button'), { className: 'quiet', id: 'other', type: 'button', onclick: () => choose(true) });
const picker = Object.assign(document.createElement('input'), { type: 'file', id: 'files', hidden: true, webkitdirectory: true, multiple: true });
picker.onchange = () => { files = new Map([...picker.files].filter(({ name }) => MUSIC.test(name)).map((file) => [file.webkitRelativePath || file.name, async () => file])); if (files.size) { open = true; look(); } };
$('unhide').after(other, picker);
function describe() { other.hidden = !open; other.textContent = `Another folder${folder ? ` instead of “${folder.name}”` : ''}`; }

document.addEventListener('keydown', (event) => { if (event.code === 'Space' && document.activeElement === document.body) { event.preventDefault(); $('toggle').click(); } });
$('open-songs').addEventListener('click', () => { if (open) look(); });

await import('../app/src/main/assets/app.js');
for (const [action, how] of Object.entries({ play: () => player.play(), pause: () => player.pause(), nexttrack: () => player.next(), previoustrack: () => player.previous(), seekto: ({ seekTime }) => player.seek(seekTime) })) media?.setActionHandler(action, how);
describe();
say();
if (open) look();
