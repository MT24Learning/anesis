# Walks through the app the way a listener would, and measures what reaches each ear.
# Needs: node, and Python with playwright. Run it from this folder.
from playwright.sync_api import sync_playwright
import subprocess, time
srv = subprocess.Popen(['node', 'server.mjs']); time.sleep(.7)
failed = []
def ok(name, passed, extra=''):
    print('PASS' if passed else 'FAIL', name, extra if not passed else '')
    if not passed: failed.append(name)
# record what reaches each ear
TAP = """const C=AudioNode.prototype.connect;AudioNode.prototype.connect=function(n,...r){const x=this.context;if(n===x.destination&&!(x instanceof OfflineAudioContext)){
 if(!x.tap){x.tap=new ChannelSplitterNode(x,{numberOfOutputs:2});window.ears=[0,1].map(i=>{const a=new AnalyserNode(x,{fftSize:32768,smoothingTimeConstant:0});C.call(x.tap,a,i);return a})}C.call(this,x.tap)}return C.call(this,n,...r)}"""
U = 'http://localhost:8124/index.html'
try:
  with sync_playwright() as p:
    b = p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'])
    c = b.new_context(viewport={'width': 360, 'height': 684}, is_mobile=True, has_touch=True)
    c.add_init_script(path='mock.js'); c.add_init_script(TAP); g = c.new_page(); errors = []
    g.on('pageerror', lambda e: errors.append(str(e))); g.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    wait = g.wait_for_timeout; text = g.inner_text
    title = lambda: text('#title')
    ears = lambda: g.evaluate("ears.map(a=>{const d=new Float32Array(32768);a.getFloatTimeDomainData(d);return 10*Math.log10(d.reduce((s,v)=>s+v*v,0)/d.length+1e-12)})")
    # the loudest moment in each ear over one round of pulses
    pulses = lambda: g.evaluate("""async()=>{const d=new Float32Array(32768),top=[-99,-99];for(let i=0;i<30;i++){ears.forEach((a,k)=>{a.getFloatTimeDomainData(d);const e=d.subarray(-8192);top[k]=Math.max(top[k],10*Math.log10(e.reduce((s,v)=>s+v*v,0)/8192+1e-12))});await new Promise(r=>setTimeout(r,60))}return top}""")
    playing = lambda: g.evaluate("document.body.classList.contains('playing')")
    told = lambda: g.evaluate("calls.filter(c=>c[0]=='state').at(-1)")
    slide = lambda id, v: g.evaluate("([id,v])=>{const s=document.querySelector(id);s.value=v;s.dispatchEvent(new Event('input'))}", [id, v])
    box = lambda: g.locator('#emblem').bounding_box()
    def at(angle, r):  # a point on the emblem: degrees clockwise from the top, distance as a share of the width
        import math; q = box(); a = math.radians(angle); return q['x'] + q['width'] * (.5 + r * math.sin(a)), q['y'] + q['height'] * (.5 - r * math.cos(a))

    g.goto(U)
    ok('asks for the music once', g.evaluate("calls.filter(c=>c[0]=='allow').length") == 1)
    wait(400); ok('music appears by itself', title() == 'سماعي نهاوند' and text('#count') == '2')
    ok('says how to hear the original', 'Hold the emblem' in text('#about'))
    ok('reading matches the mode', text('#reading') == '3.6 dB softer where ears are most sensitive', text('#reading'))
    ok('back with nothing open', g.evaluate('goBack()') is False)
    ok('fits one screen', g.evaluate('document.documentElement.scrollHeight') <= 684)
    g.mouse.click(*at(0, .1)); wait(1500); ok('tapping the centre plays', playing() and max(ears()) > -40, ears())
    g.click('#toggle'); wait(200); ok('the button pauses', not playing() and told()[5] == 0); g.click('#toggle'); wait(300)

    # hold for the original
    g.mouse.move(*at(0, .1)); g.mouse.down(); wait(700); ok('held: the original', text('#reading') == 'The original recording' and playing()); g.mouse.up(); wait(100)
    ok('released: back to the mode', '3.6 dB' in text('#reading') and playing() and text('#about') == 'Eases harsh sounds and sudden peaks', text('#about'))

    # the ring seeks, once, on release
    g.mouse.move(*at(-90, .43)); g.mouse.down(); wait(100); g.mouse.move(*at(0, .43), steps=5); wait(100); shown = text('#elapsed'); before = g.evaluate("calls.length")
    ok('dragging shows the place', shown == '0:12', shown); g.mouse.up(); wait(500); st = told(); ok('release goes there', 11900 <= st[4] < 13500 and playing(), st)

    # list, next, end of song
    g.click('#open-songs'); g.locator('.song').nth(1).click(); wait(600); ok('choose from the list', title() == 'Clair de lune' and g.locator('dialog[open]').count() == 0)
    wait(6500); ok('moves on by itself', title() == 'سماعي نهاوند' and playing(), title())
    g.evaluate('player.next()'); wait(400); g.evaluate('player.previous()'); wait(500); ok('lock screen: next, previous', title() == 'سماعي نهاوند')
    g.evaluate('player.seek(12)'); wait(700); ok('lock screen: seek', text('#elapsed') == '0:12', text('#elapsed'))
    g.evaluate('player.pause()'); wait(200)
    g.check('[value=calm]'); slide('#softness', 40); ok('mode and softness are explained', text('#about') == 'Even and steady, like speakers in a room' and '2.' in text('#reading'), text('#reading'))
    slide('#softness', 0); ok('no softness says so', 'original' in text('#reading')); slide('#softness', 40)
    g.reload(); wait(500)
    ok('remembers song, place, mode', title() == 'سماعي نهاوند' and text('#elapsed') == '0:12' and g.is_checked('[value=calm]') and g.input_value('#softness') == '40')
    g.click('#toggle'); wait(900); ok('resumes from there', text('#elapsed') in ('0:12', '0:13'), text('#elapsed'))

    # calibration
    ok('names the headphones', text('#headphones') == 'FreeBuds' and text('#calibrated') == 'Not calibrated yet')
    g.click('#calibrate'); wait(1200); ok('music stops for the pulses', not playing() and max(ears()) > -45 and text('#range') == 'Deepest sounds' and text('#title') == 'Calibrate', ears())
    slide('#difference', 9.5); wait(300); l, r = pulses(); ok('left ear 9.5 dB lower', abs(r - l - 9.5) < 1.5 and text('#lowered') == 'Left lowered 9.5 dB', (l, r))
    g.click('#forward'); ok('next range starts from this answer', text('#range') == 'Low sounds' and text('#step') == '2 of 5' and g.input_value('#difference') == '9.5')
    g.evaluate('goBack()'); ok('back returns to the range before', text('#step') == '1 of 5' and text('#back') == 'Cancel')
    for v in (9.5, 9, 9.5, 8, 0): slide('#difference', v); g.click('#forward')
    wait(900); ok('saved, music goes on', playing() and text('#calibrated') == 'Left lowered up to 9.5 dB' and title() == 'سماعي نهاوند', text('#calibrated'))
    wait(900); l, r = ears(); ok('the music is evened too', 8 < r - l < 10.5, r - l)
    g.evaluate("connect('Phone speaker', false)"); wait(900); l, r = ears(); ok('speaker: no calibration', abs(r - l) < .3 and not g.is_visible('#calibrate') and 'Connect headphones' in text('#calibrated'), r - l)
    g.evaluate("connect('Wired headphones')"); ok('other headphones have their own', text('#calibrated') == 'Not calibrated yet')
    g.click('#calibrate'); wait(200); g.evaluate("connect('FreeBuds')"); wait(900); l, r = ears(); ok('unplugged while calibrating: closes, first pair is back', not g.is_visible('#calibration') and 8 < r - l < 10.5 and playing(), r - l)
    g.click('#calibrate'); wait(200); slide('#difference', -4); g.click('#back'); wait(200); ok('cancel keeps the old calibration', text('#calibrated') == 'Left lowered up to 9.5 dB')
    g.click('#calibrate'); wait(200); g.evaluate('player.play()'); wait(300); ok('play from the headphones ends it', not g.is_visible('#calibration') and playing())
    g.evaluate('player.pause()'); g.reload(); wait(400); ok('calibration is remembered', text('#calibrated') == 'Left lowered up to 9.5 dB')
    g.click('#calibrate'); wait(900); ok('works before any music', max(ears()) > -60 and g.is_visible('#calibration')); g.click('#back'); wait(100); ok('and stays silent after', not playing())
    g.click('#toggle'); wait(500)

    # songs come, go, and hide
    g.evaluate("phoneGets({id:'tone',title:'New song'},{id:'bad',title:'bad'})"); wait(300)
    g.click('#open-songs'); ok('a new song is first, the music goes on', g.locator('.song b').first.text_content() == 'New song' and title() == 'سماعي نهاوند' and playing())
    g.locator('.song').nth(1).click(); wait(600); ok('undecodable file explained', 'cannot play' in text('#artist') and not playing())
    g.click('#open-songs'); g.locator('li .quiet').nth(1).click(); wait(200); ok('hide a song', g.locator('#songs li').count() == 3 and text('#unhide') == 'Show hidden songs (1)', text('#unhide'))
    g.reload(); wait(400); ok('stays hidden, asks no more', text('#count') == '3' and g.evaluate("calls.filter(c=>c[0]=='allow').length") == 0)
    g.click('#open-songs'); g.click('#unhide'); wait(200); ok('show it again', g.locator('#songs li').count() == 4 and not g.is_visible('#unhide')); g.evaluate('goBack()'); ok('back closes the list', g.locator('dialog[open]').count() == 0)

    # what the testers found, so that it stays found
    g.evaluate("connect('Wired headphones')"); g.click('#open-songs'); g.locator('.song').nth(0).click(); wait(500); g.click('#calibrate'); wait(200); g.evaluate("player.pause();connect('Phone speaker', false)"); wait(700); ok('unplugged while calibrating: nothing starts on the speaker', not playing() and not g.is_visible('#calibration')); g.evaluate("connect('FreeBuds')")
    g.click('#toggle'); wait(400); g.evaluate("(player.next(),player.pause())"); wait(700); ok('a pause while the next song loads counts', not playing() and g.evaluate("document.querySelector('#toggle').ariaLabel") == 'Play')
    g.evaluate("put('mockPhone', [{id:'song-b',title:'Clair de lune',artist:'',duration:6000},{id:'bad',title:'bad',artist:'',duration:1000},{id:'song-a',title:'سماعي نهاوند',artist:'فرقة الأندلس',duration:24000},...get('mockPhone').filter(s=>!['song-a','song-b','bad'].includes(s.id))]);library.changed()"); g.click('#open-songs'); g.locator('.song').nth(0).click(); wait(8200); ok('one bad file does not end the music', title() == 'سماعي نهاوند' and playing(), title())
    g.evaluate('player.seek(14)'); wait(500); g.evaluate("put('mockPhone', get('mockPhone').filter(s=>s.id!='song-a'));library.changed()"); wait(700); ok('the playing song is deleted: the next one goes on, from its start', title() == 'New song' and playing() and text('#elapsed') in ('0:00', '0:01'), (title(), text('#elapsed'), playing()))
    g.evaluate("phoneGets({id:'song-a',title:'سماعي نهاوند',artist:'فرقة الأندلس'})"); wait(200); g.click('#open-songs'); g.locator('.song').nth(0).click(); wait(500); g.evaluate('player.seek(12)'); wait(300); g.mouse.click(*at(180, .43)); wait(300); ok('a tap on the lettering moves nothing', title() == 'سماعي نهاوند' and text('#elapsed') in ('0:12', '0:13'), text('#elapsed'))
    g.evaluate('player.pause()'); g.evaluate('player.seek(9)'); wait(100); g.reload(); wait(500); ok('a place chosen while paused is kept', text('#elapsed') == '0:09', text('#elapsed')); g.click('#toggle'); wait(400)
    for _ in range(15): g.evaluate("(player.pause(),player.play())"); wait(60)
    wait(400); a = g.evaluate("player && +document.querySelector('#seek').value"); wait(900); ok('quick pauses never leave it standing', g.evaluate("+document.querySelector('#seek').value") > a and playing())

    # repeat and shuffle
    pressed = lambda q: g.get_attribute(q, 'aria-pressed') == 'true'
    g.evaluate("phoneGets(...[1,2,3,4,5].map(k=>({id:'song-a?'+k,title:'x'+k})))"); wait(200)
    g.click('#open-songs'); g.locator('.song').filter(has_text='Clair de lune').click(); wait(300); g.click('#repeat'); wait(7200)
    ok('repeat starts the same song over', pressed('#repeat') and title() == 'Clair de lune' and playing() and told()[4] < 1500, told())
    g.click('#next'); wait(300); ok('next still moves on', title() != 'Clair de lune'); g.click('#repeat')
    g.evaluate("put('mockPhone', get('mockPhone').filter(s=>s.id!='bad'));library.changed()"); wait(100); n = int(text('#count')); g.click('#shuffle'); heard = [title()]
    for _ in range(n - 1): g.click('#next'); wait(120); heard.append(title())
    ok('shuffle: every song once', len(set(heard)) == n, heard)
    g.click('#next'); wait(150); trail = [title()]; ok('then a fresh round, no immediate repeat', trail[0] != heard[-1])
    for _ in range(3): g.click('#next'); wait(120); trail.append(title())
    g.evaluate("phoneGets({id:'song-a?9',title:'Just arrived'})"); wait(150)
    for _ in range(n - 4): g.click('#next'); wait(120); trail.append(title())
    ok('a new song joins without replaying the heard', len(set(trail)) == len(trail), trail)
    g.reload(); wait(400); ok('shuffle is remembered', pressed('#shuffle'))
    ok('no script errors', all('no supported source' in e for e in errors), errors); b.close()

    # permission refused, then given
    b = p.chromium.launch(); c = b.new_context(viewport={'width': 360, 'height': 684}, is_mobile=True); c.add_init_script(path='mock.js'); c.add_init_script('window.refuse=true'); g = c.new_page(); g.goto(U); g.wait_for_timeout(300)
    g.click('#toggle'); ok('refused: says what to do', g.is_visible('#allow') and 'only reads' in g.inner_text('#empty')); g.evaluate('window.refuse=false'); g.click('#allow'); g.wait_for_timeout(400)
    ok('allowed later', g.locator('#songs li').count() == 2 and not g.is_visible('#allow')); c.close()
    # started before the screen has a size, as Android sometimes does
    c = b.new_context(viewport={'width': 360, 'height': 684}); c.add_init_script(path='mock.js'); c.add_init_script("new MutationObserver((m,o)=>{o.disconnect();document.documentElement.style.display='none'}).observe(document,{childList:true})"); g = c.new_page(); errors = []; g.on('pageerror', lambda e: errors.append(str(e))); g.goto(U); g.wait_for_timeout(400)
    g.evaluate("library.changed();headphones.changed();document.documentElement.style.display=''"); g.wait_for_timeout(400)
    ok('survives starting without a size', not errors and g.evaluate("document.querySelector('#emblem').getContext('2d').getImageData(150,150,1,1).data[3]") == 255, errors); c.close()
    for w, h, zoom in ((320, 568, 1), (360, 640, 1), (360, 684, 1.3), (392, 800, 1), (430, 930, 1), (800, 1200, 1)):
      c = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2, is_mobile=True); c.add_init_script(path='mock.js'); g = c.new_page(); g.goto(U); g.wait_for_timeout(400)
      g.evaluate(f'document.documentElement.style.fontSize="{int(zoom * 100)}%"'); g.wait_for_timeout(300)
      ok(f'{w}x{h}, text {zoom:.0%}: nothing sticks out sideways', g.evaluate('document.documentElement.scrollWidth<=innerWidth'), g.evaluate('document.documentElement.scrollWidth'))
      print('   page height', g.evaluate('document.documentElement.scrollHeight')); g.screenshot(path=f'/tmp/size-{w}-{h}.png'); c.close()
    b.close()
finally: srv.kill()
print('\nfailed:', failed or 'none')
