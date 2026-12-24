# The version for computers: the music folder, the names inside the files, media keys, installing, and no internet.
# Needs: ffmpeg, Google Chrome, and Python with playwright. The browser's private folder stands in for the one a person would choose.
import asyncio, base64, functools, http.server, os, pathlib, subprocess, sys, tempfile, threading
from playwright.async_api import async_playwright
TOP = pathlib.Path(__file__).parent.parent; n, bad = 0, []
def ok(what, good, more=''):
    global n; n += 1
    if not good: bad.append(what); print('FAIL', what, str(more)[:400])
class Quiet(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.webp': 'image/webp', '.webmanifest': 'application/manifest+json'}
    def log_message(self, *a): pass
SONGS = { # path: length, and what is written inside
    'Andalus/one.mp3': (9, ['-metadata', 'title=سماعي نهاوند', '-metadata', 'artist=فرقة الأندلس', '-id3v2_version', '3']), 'two.mp3': (7, ['-metadata', 'title=Été à Fès', '-metadata', 'artist=Zoé', '-id3v2_version', '4']),
    'three.m4a': (6, ['-metadata', 'title=Quiet #3?', '-metadata', 'artist=A & B']), 'four.flac': (5, ['-metadata', 'title=Four', '-metadata', 'artist=Quartet']), '05 - Lina Example - Night Road.ogg': (8, ['-c:a', 'libvorbis'])}
FILL = """async (all) => { const top = await (await navigator.storage.getDirectory()).getDirectoryHandle('Music', { create: true }); for (const [path, data] of Object.entries(all)) { const steps = path.split('/'), name = steps.pop(); let at = top; for (const s of steps) at = await at.getDirectoryHandle(s, { create: true }); const w = await (await at.getFileHandle(name, { create: true })).createWritable(); await w.write(Uint8Array.from(atob(data), c => c.charCodeAt(0))); await w.close(); } }"""
PICK = "window.showDirectoryPicker = async () => { window.picked = (window.picked || 0) + 1; return (await navigator.storage.getDirectory()).getDirectoryHandle('Music'); }"
async def main():
    tmp = pathlib.Path(tempfile.mkdtemp()); data = {}
    for path, (long, words) in SONGS.items():
        f = tmp / path; f.parent.mkdir(parents=True, exist_ok=True); subprocess.run(['ffmpeg', '-v', 'error', '-f', 'lavfi', '-i', f'sine=frequency=440:duration={long}', *words, '-map_metadata', '-1' if 'libvorbis' in words else '0', str(f)], check=True); data[path] = base64.b64encode(f.read_bytes()).decode()
    s = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(TOP))); threading.Thread(target=s.serve_forever, daemon=True).start(); url = f'http://127.0.0.1:{s.server_port}/web/'
    async with async_playwright() as pw:
        c = await pw.chromium.launch_persistent_context(str(tmp / 'me'), executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), headless=not os.environ.get('DISPLAY'), viewport=dict(width=1280, height=760), locale='en-GB', args=['--mute-audio'])
        await c.add_init_script(PICK); p = c.pages[0]; errors = []; p.on('pageerror', lambda e: errors.append(str(e))); p.on('console', lambda m: errors.append(m.text + str(m.location)) if m.type == 'error' else None)
        t = p.inner_text; await p.goto(url); await p.wait_for_timeout(1500); await p.evaluate(FILL, data)
        ok('offers to be installed', not os.environ.get('DISPLAY') or await p.is_visible('#install')); ok('speaks of a computer', await t('#artist') == 'The music on this computer will appear here', await t('#artist'))
        await p.click('#open-songs'); ok('asks for the folder', await t('#allow') == 'Choose your music folder' and 'phone' not in await t('#library')); await p.click('#allow'); await p.wait_for_timeout(2500)
        rows = [' | '.join((await r.inner_text()).split('\n')) for r in await p.query_selector_all('.song')]; print(rows)
        for want in ('سماعي نهاوند | فرقة الأندلس | 0:09', 'Été à Fès | Zoé | 0:07', 'Quiet #3? | A & B | 0:06', 'Four | Quartet | 0:05', 'Night Road | Lina Example | 0:08'): ok('found ' + want.split(' | ')[0], any(want == ' | '.join(x.strip() for x in r.split(' | ') if x.strip()) for r in rows), rows)
        for name in ('Quiet #3?', 'سماعي نهاوند'):
            await p.locator('.song', has_text=name).click(); await p.wait_for_timeout(900); ok('plays ' + name, await t('#title') == name and await p.evaluate("document.body.classList.contains('playing')") and await t('#elapsed') != ''); ok('and the computer knows', await p.evaluate("navigator.mediaSession.metadata.title + navigator.mediaSession.playbackState") == name + 'playing'); await p.click('#open-songs')
        await p.keyboard.press('Escape'); await p.evaluate("document.activeElement.blur()"); await p.keyboard.press('Space'); await p.wait_for_timeout(300); ok('the space bar pauses', not await p.evaluate("document.body.classList.contains('playing')"))
        await p.evaluate(FILL, {'new.mp3': data['two.mp3']}); await p.click('#open-songs'); await p.wait_for_timeout(1200); ok('a new song appears by itself', await p.locator('.song').count() == 6); ok('the folder can be changed', '“Music”' in await t('#other'), await t('#other')); await p.keyboard.press('Escape')
        s.shutdown(); s.server_close(); await p.goto(url); await p.wait_for_timeout(1500); ok('opens without the internet, on the same song', await t('#title') == 'سماعي نهاوند', await t('#title')); await p.click('#toggle'); await p.wait_for_timeout(900); ok('and plays', await p.evaluate("document.body.classList.contains('playing')")); ok('without asking for the folder again', not await p.evaluate('window.picked'))
        if os.environ.get('SHOT'):
            await p.evaluate("document.querySelector('#install').hidden = true"); await p.wait_for_timeout(1200); await p.screenshot(path=os.environ['SHOT'])
        ok('no script errors', not errors, errors); await c.close()
    print(f'{n - len(bad)} of {n} passed'); sys.exit(bool(bad))
asyncio.run(main())
