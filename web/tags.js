// The title and the artist that a song carries inside its file: MP3 (ID3), M4A and FLAC. Anything else keeps the name of its file.
const text = (bytes, code = 3) => new TextDecoder(['windows-1252', 'utf-16', 'utf-16be', 'utf-8'][code] ?? 'utf-8').decode(bytes).replace(/\0[\s\S]*$/, '').replace(/^\ufeff/, '').trim();
const seven = (view, at) => view.getUint8(at) << 21 | view.getUint8(at + 1) << 14 | view.getUint8(at + 2) << 7 | view.getUint8(at + 3);

async function mp3(file) {
  const head = new DataView(await file.slice(0, 10).arrayBuffer());
  if (head.byteLength < 10 || head.getUint32(0) >>> 8 !== 0x494433) return {}; // "ID3"
  const version = head.getUint8(3), end = Math.min(seven(head, 6), 2 ** 20), all = await file.slice(10, 10 + end).arrayBuffer(), view = new DataView(all), found = {};
  const long = version > 2 ? 10 : 6, names = version > 2 ? { TIT2: 'title', TPE1: 'artist' } : { TT2: 'title', TP1: 'artist' };
  let at = head.getUint8(5) & 0x40 && version > 2 ? (version === 4 ? seven(view, 0) : view.getUint32(0) + 4) : 0;
  while (at + long < all.byteLength && view.getUint8(at)) {
    const name = text(new Uint8Array(all, at, version > 2 ? 4 : 3)), size = version === 4 ? seven(view, at + 4) : version === 3 ? view.getUint32(at + 4) : view.getUint32(at + 2) & 0xffffff;
    if (size < 1 || at + long + size > all.byteLength) break;
    if (names[name]) found[names[name]] = text(new Uint8Array(all, at + long + 1, size - 1), view.getUint8(at + long));
    at += long + size;
  }
  return found;
}

async function flac(file) {
  const all = await file.slice(0, 2 ** 20).arrayBuffer(), view = new DataView(all), found = {};
  if (all.byteLength < 8 || view.getUint32(0) !== 0x664c6143) return found; // "fLaC"
  for (let at = 4, last = false; !last && at + 4 < all.byteLength;) {
    const kind = view.getUint8(at), size = view.getUint32(at) & 0xffffff;
    last = kind > 127;
    at += 4;
    if ((kind & 127) === 4 && at + size <= all.byteLength) { // the comments: name=value, each after its length
      let p = at + 4 + view.getUint32(at, true);
      for (let left = view.getUint32(p, true); (p += 4) && left > 0 && p < at + size; left--) {
        const long = view.getUint32(p, true), [name, ...value] = text(new Uint8Array(all, p + 4, Math.min(long, all.byteLength - p - 4))).split('=');
        if (/^(title|artist)$/i.test(name)) found[name.toLowerCase()] ??= value.join('=');
        p += long;
      }
    }
    at += size;
  }
  return found;
}

async function m4a(file) { // the boxes ©nam and ©ART, wherever moov stands
  const find = async (from, to, path) => {
    for (let at = from; at + 8 <= to;) {
      const view = new DataView(await file.slice(at, at + 16).arrayBuffer());
      let size = view.getUint32(0), head = 8;
      const name = String.fromCharCode(...new Uint8Array(view.buffer, 4, 4));
      if (size === 1 && view.byteLength === 16) { size = Number(view.getBigUint64(8)); head = 16; }
      if (size < head) return null;
      if (name === path[0]) return path.length === 1 ? [at + head, at + size] : find(at + head + (name === 'meta' ? 4 : 0), at + size, path.slice(1));
      at += size;
    }
    return null;
  };
  const list = await find(0, file.size, ['moov', 'udta', 'meta', 'ilst']), found = {};
  if (list) for (const [box, name] of [['\xa9nam', 'title'], ['\xa9ART', 'artist']]) {
    const data = await find(...list, [box, 'data']);
    if (data) found[name] = text(await file.slice(data[0] + 8, Math.min(data[1], data[0] + 2000)).arrayBuffer());
  }
  return found;
}

export async function tagsOf(file) {
  let found = {};
  try { found = /\.mp3$/i.test(file.name) ? await mp3(file) : /\.flac$/i.test(file.name) ? await flac(file) : /\.(m4a|mp4)$/i.test(file.name) ? await m4a(file) : {}; } catch {} // a damaged tag is no tag
  if (found.title) return { title: found.title, artist: found.artist ?? '' };
  const [first, ...rest] = file.name.replace(/\.[^.]+$/, '').replace(/^\d{1,3}[ ._-]+(?=\D)/, '').replaceAll('_', ' ').split(' - ');
  return rest.length ? { title: rest.join(' - '), artist: found.artist ?? first } : { title: first, artist: found.artist ?? '' };
}
