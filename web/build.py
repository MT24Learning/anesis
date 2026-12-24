"""Writes web/index.html and web/files.js from the app's own page and files."""
import hashlib, pathlib
top = pathlib.Path(__file__).parent.parent
page = (top / 'app/src/main/assets/index.html').read_text()
OFFER = '<aside id="install" hidden><p><b>Keep Anesis on this computer.</b> Its own window, and no internet needed.</p><button>Install</button><button>Not now</button></aside>'
for old, new in (
    ('<head>', '<head>\n<base href="../app/src/main/assets/">'),
    ('<link rel="stylesheet" href="style.css">', '<link rel="stylesheet" href="style.css">\n<link rel="stylesheet" href="../../../../web/wide.css">\n<link rel="stylesheet" href="../../../../web/install.css">\n<link rel="manifest" href="../../../../web/app.webmanifest">\n<link rel="icon" href="../../../../web/icon-192.png">\n<meta name="theme-color" content="#061127">'),
    ('<script type="module" src="app.js"></script>', '<script type="module" src="../../../../web/computer.js"></script>'),
    ('</body>', f'{OFFER}\n<script src="../../../../web/install.js"></script>\n</body>'),
):
    assert page.count(old) == 1, old
    page = page.replace(old, new)
(top / 'web/index.html').write_text(page)
assets = [f for f in sorted((top / 'app/src/main/assets').rglob('*')) if f.is_file() and f.name != 'index.html']
own = [top / 'web' / name for name in ('index.html', 'computer.js', 'tags.js', 'wide.css', 'install.js', 'install.css', 'app.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-full.png')]
version = hashlib.sha256(b''.join(f.read_bytes() for f in assets + own)).hexdigest()[:12]
names = ['./', *(f.name for f in own), *(f'../{f.relative_to(top)}' for f in assets)]
(top / 'web/files.js').write_text(f"self.VERSION = '{version}';\nself.FILES = {names};\n")
print('web', version, len(names), 'files')
