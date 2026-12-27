# Anesis

A music player for Android and computers that is easy on the ears. It finds the songs already on the phone and softens the range that hearing is most sensitive to, while you listen. No internet, no account, no ads.

**Page, with the app's own sound engine to try:** https://mt24learning.github.io/anesis/

![Anesis as a planet: a sound wave goes round it, jagged where it arrives and even where it leaves](site/cover.jpg)

*Anesis* (ἄνεσις) is Greek for easing and rest.

## What it does

| Mode | For |
| --- | --- |
| Comfort | Eases harsh sounds and sudden peaks |
| Warm | Fuller lows, mellow highs |
| Calm | Even and steady, like speakers in a room |
| Night | Low volume: less bass, clear quiet parts |

- **Softness**: one slider from the original recording to the full effect. Hold the emblem to hear the original.
- **Calibration**: a soft pulse in one ear, then the other, in five ranges. Drag until both sound equal. The app remembers the answer for each pair of headphones and lowers the stronger side only.
- Shuffle, repeat one song, lock screen and headphone buttons. It stops when headphones are pulled out and opens where it stopped.

Anesis evens out headphones and lowers harsh ranges. It does not test hearing, and loud music for hours is still loud.

## Install it

1. On your phone, download [`Anesis-1.2.apk`](download/Anesis-1.2.apk) and open it.
2. Android asks whether your browser may install apps. Allow it, then tap Install.
3. Open Anesis and allow access to music.

Needs Android 8 or later. SHA-256 of the file: `ee3ca3c7dd011e462f5012b01ccb6ea6f9dd16acb6edb21c93f207dc5374a98d`

## On a computer

Open https://mt24learning.github.io/anesis/web/ in Chrome or Edge and press **Install**. Anesis gets its own window and works without the internet. You choose your music folder once; the songs are read where they are and never copied. In Safari on a Mac, choose File, then Add to Dock. Firefox and Safari ask for the folder each time.

## How it is made

| Part | Where |
| --- | --- |
| Sound: the modes, the calibration and its pulses (Web Audio) | [`assets/sound.js`](app/src/main/assets/sound.js) |
| The emblem that moves with the music (canvas) | [`assets/emblem.js`](app/src/main/assets/emblem.js) |
| The screen | [`assets/app.js`](app/src/main/assets/app.js) |
| The version for computers: the same page, with a browser in the place of Android | [`web/`](web) |
| Android side: songs, headphones, background playback | [`java/…/anesis`](app/src/main/java/io/github/mt24learning/anesis) |

The app is a WebView around local files. Its [manifest](app/src/main/AndroidManifest.xml) does not ask for the internet permission, so Android gives it no network. The page in `index.html` and `site/` plays through the same `sound.js`.

## Build it

No Gradle. `build.sh` calls the Android tools one after another: `aapt2`, `javac`, `dx`, `zipalign` and `apksigner`. Give it the paths and your own signing key:

```sh
export ANDROID_JAR=… RES_JAR=… AAPT2=… KEYSTORE=… KEYPASS=…
./build.sh
```

An APK signed with another key cannot update the released one, so remove the released app before you install your own build.

## Test it

`test/flow.py` uses the app as a listener would and measures what reaches each ear. It needs Node, and Python with Playwright.

`test/web.py` does the same with the version for computers: real song files, media keys, and no internet.

```sh
cd test && python3 flow.py && python3 web.py
```

## Licence

The code is under the [MIT License](LICENSE). Space Grotesk and Readex Pro are under the [SIL Open Font License](app/src/main/assets/fonts-OFL.txt). The MT24 and Elenkosmos names and logos are © 2026 Mohammed Tahri, all rights reserved.

Made by Mohammed Tahri as part of [MT24 Elenkosmos](https://mt24elenkosmos.github.io/). Questions: mt24learning.support@gmail.com
