// Stands in for the Android side: two songs, and headphones that can be changed.
const get = window.get = (key, otherwise) => JSON.parse(localStorage[key] ?? otherwise);
const put = window.put = (key, value) => { localStorage[key] = JSON.stringify(value); };
window.calls = [];
window.Native = {
  allowed: () => get('mockAllowed', 'false'),
  allow: () => { calls.push(['allow']); if (!window.refuse) setTimeout(() => { put('mockAllowed', true); library.changed(); }, 150); },
  list: () => JSON.stringify(get('mockAllowed', 'false') ? get('mockPhone', '[]') : []),
  output: () => localStorage.mockOutput ?? '{"name":"FreeBuds","headphones":true}',
  state: (...a) => calls.push(['state', ...a]),
};
window.phoneGets = (...songs) => { put('mockPhone', [...songs.map((s) => ({ artist: '', duration: 24000, ...s })), ...get('mockPhone', '[]')]); library.changed(); };
window.connect = (name, isHeadphones = true) => { put('mockOutput', { name, headphones: isHeadphones }); headphones.changed(); };
if (localStorage.mockPhone === undefined) put('mockPhone', [
  { id: 'song-a', title: 'سماعي نهاوند', artist: 'فرقة الأندلس', duration: 24000 },
  { id: 'song-b', title: 'Clair de lune', artist: 'Claude Debussy', duration: 6000 }]);
