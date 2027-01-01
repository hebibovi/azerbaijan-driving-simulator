#!/usr/bin/env python3
"""Makes every original Abşeron GT sound by calculation (numpy) and packs it with ffmpeg. No recording and no outside material goes in.
Run: python3 tools/make_sounds.py [id ...]   Then check public/assets/audio/manifest.json: the lengths there are written by this script."""
import json, os, subprocess, sys, zlib
import numpy as np

SR = 44100
ROOT = os.path.join(os.path.dirname(__file__), '..', 'public', 'assets', 'audio')
rng = np.random.default_rng(7)
def T(s): return np.arange(int(s * SR)) / SR
def env(n, a=0.01, r=0.05):
    e = np.ones(n); A, R = min(n, int(a * SR)), min(n, int(r * SR))
    if A: e[:A] *= np.linspace(0, 1, A)
    if R: e[-R:] *= np.linspace(1, 0, R) ** 1.5
    return e
def curve(t, pts): x, y = zip(*pts); return np.interp(t, x, y)
def noise(n, lo, hi):
    f = np.fft.rfftfreq(n, 1 / SR); s = np.fft.rfft(rng.standard_normal(n)); s *= 1 / (1 + (lo / np.maximum(f, 1)) ** 4) / (1 + (f / hi) ** 4); x = np.fft.irfft(s, n); return x / (np.abs(x).max() + 1e-9)
def mix(length, *parts):
    out = np.zeros(int(length * SR))
    for at, x in parts:
        i = int(at * SR); n = min(len(x), len(out) - i)
        if n > 0: out[i:i + n] += x[:n]
    return out
# the resonances of the mouth, in Hz: this is what makes a tone sound like a vowel
VOWEL = {'ü': (290, 1750, 2300), 'l': (360, 1050, 2700), 'a': (780, 1250, 2600), 'e': (480, 1900, 2600), 'o': (460, 850, 2500), 'u': (330, 750, 2300), 'i': (290, 2300, 3000), 'm': (250, 900, 2200)}
def voice(f0, F, amp, small=1.12, rough=0.0, breath=0.02):
    """A cartoon voice: harmonics of f0 weighted by three moving resonances. F: three arrays; small > 1 is a smaller throat."""
    n = len(f0); ph = 2 * np.pi * np.cumsum(f0 * (1 + rough * noise(n, 5, 60))) / SR; out = np.zeros(n)
    for h in range(1, 40):
        f = f0 * h
        if f.min() > 9000: break
        g = sum(k / (1 + ((f - c * small) / (w * small)) ** 2) for c, w, k in zip(F, (90, 130, 200), (1.0, 0.7, 0.35)))
        out += np.sin(h * ph) * g / h ** 0.45 * (f < 10000)
    return (out + breath * noise(n, 1500, 7000) * 2) * amp
def mouth(t, pts): return [curve(t, [(x, VOWEL[v][k]) for x, v in pts]) for k in range(3)]
def tone(f, s, shape='sine', a=0.005, r=0.08, bright=6):
    t = T(s); f = np.full(len(t), f, float) if np.isscalar(f) else f; ph = 2 * np.pi * np.cumsum(f) / SR
    x = np.sin(ph) if shape == 'sine' else sum(np.sin(h * ph) / h * (1 if shape == 'saw' or h % 2 else 0) * np.exp(-h / bright) for h in range(1, 18))
    return x * env(len(t), a, r)
def clap(): n = int(0.12 * SR); return noise(n, 900, 5000) * np.exp(-T(0.12) * 38) * 0.6
def kick(): t = T(0.18); return np.sin(2 * np.pi * np.cumsum(50 + 110 * np.exp(-t * 34)) / SR) * np.exp(-t * 17)
def midi(m): return 440 * 2 ** ((m - 69) / 12)

def lululu():
    # "Lü" on every quarter of a beat over a bouncing little tune of our own, 120 beats a minute, 12 beats
    beat = 0.5; syl = beat / 4; L = 12 * beat; t = T(L); tune = [67, 67, 70, 67, 72, 70, 67, 65, 67, 70, 74, 72]
    f = np.zeros(len(t)); lead = []
    for i, m in enumerate(tune): f[int(i * beat * SR):int((i + 1) * beat * SR)] = midi(m)
    k = int(0.03 * SR); f = np.convolve(np.pad(f, (k, k), 'edge'), np.ones(k) / k, 'same')[k:-k]; f *= 1 + 0.02 * np.sin(2 * np.pi * 6.2 * t)
    p = (t % syl) / syl; o = np.clip(np.minimum(p / 0.34, 1), 0, 1); F = [VOWEL['l'][q] + (VOWEL['ü'][q] - VOWEL['l'][q]) * o for q in range(3)]
    amp = (0.35 + 0.65 * o) * np.where(p > 0.9, 1 - (p - 0.9) * 4, 1) * env(len(t), 0.02, 0.12); hold = t > L - beat; amp = np.where(hold, env(len(t), 0, 0.25), amp); F = [np.where(hold, VOWEL['ü'][q], F[q]) for q in range(3)]
    v = voice(f, F, amp); parts = [(0, v / np.abs(v).max() * 0.8)]
    for b in range(12): parts.append((b * beat, kick() * 0.4)); parts.append((b * beat + beat / 2, clap() * 0.28))
    for b, m in enumerate([43, 43, 48, 48, 46, 46, 43, 43, 48, 48, 50, 43]): parts.append((b * beat, tone(midi(m), 0.3, 'saw', bright=3) * 0.16))
    return mix(L, *parts)
def syllables(items, vowel, h=0.05, rough=0.0, small=1.12):
    out = []
    for at, s, f1, f2, g in items:
        t = T(s); F = [np.full(len(t), VOWEL[vowel][q]) for q in range(3)]; v = voice(curve(t, [(0, f1), (s, f2)]), F, env(len(t), 0.02, s * 0.5), small, rough); out.append((at + h, v / np.abs(v).max() * g)); out.append((at, noise(int((h + 0.03) * SR), 700, 4500) * env(int((h + 0.03) * SR), 0.02, 0.03) * 0.16 * g))
    return out
def laugh(): return mix(1.9, *syllables([(i * 0.19, 0.13, 430 - i * 22 + (60 if i % 4 == 0 else 0), 330 - i * 16, 1 - i * 0.07) for i in range(9)], 'a'))
def troll(): return mix(1.75, *syllables([(0, .12, 300, 360, .8), (.17, .12, 330, 390, .85), (.34, .12, 360, 420, .9), (.62, .5, 480, 250, 1), (1.22, .14, 280, 330, .7), (1.4, .2, 330, 270, .7)], 'e', rough=0.02, small=1.25))
def scream(): t = T(1.35); v = voice(curve(t, [(0, 420), (.18, 860), (.9, 930), (1.35, 520)]) * (1 + .03 * np.sin(2 * np.pi * 9 * t)), mouth(t, [(0, 'e'), (.2, 'a'), (1.35, 'a')]), env(len(t), .03, .3), 1.2, .035, .06); return v
def surprise(): t = T(.75); w = np.sin(2 * np.pi * np.cumsum(curve(t, [(0, 420), (.33, 1500), (.45, 1500), (.75, 1350)])) / SR) * env(len(t), .02, .3) * (1 + .3 * np.sin(2 * np.pi * 7 * t) * (t > .36)); s = T(.5); v = voice(curve(s, [(0, 300), (.12, 520), (.5, 400)]), mouth(s, [(0, 'u'), (.15, 'o'), (.5, 'o')]), env(len(s), .02, .2)); return mix(1.0, (0, w * .5), (.42, v / np.abs(v).max() * .8))
def cry():
    parts = []
    for at, s, f in ((0, .95, 520), (1.05, .28, 430), (1.36, .24, 410), (1.66, 1.05, 480)): t = T(s); v = voice(curve(t, [(0, f * .8), (s * .2, f), (s, f * .62)]) * (1 + .045 * np.sin(2 * np.pi * 7.5 * t)), mouth(t, [(0, 'm'), (s * .15, 'a'), (s, 'u')]), env(len(t), .04, s * .4) * (1 - .35 * (np.sin(2 * np.pi * 7.5 * t) > .2)), 1.15, .012); parts.append((at, v / np.abs(v).max()))
    return mix(2.75, *parts)
def brass(m, s): x = tone(midi(m), s, 'saw', .015, .07, 7); return x + .5 * tone(midi(m) * 1.004, s, 'saw', .02, .07, 5)
def victory(): return mix(2.0, *[(a, brass(m, s) * .4) for a, m, s in ((0, 67, .13), (.15, 67, .13), (.3, 67, .13), (.45, 72, .36), (.83, 69, .16), (1.0, 71, .16), (1.17, 74, .75), (1.17, 71, .75), (1.17, 67, .75))], (1.17, clap() * .5), (1.17, noise(int(.7 * SR), 4000, 12000) * np.exp(-T(.7) * 6) * .14))
def fail():
    parts = []
    for i, (m, s) in enumerate(((58, .32), (57, .32), (56, .32), (55, 1.1))): t = T(s); f = midi(m) * (1 + (.03 * np.sin(2 * np.pi * 5.5 * t) if i == 3 else 0)) * np.ones(len(t)); wah = .35 + .65 * np.abs(np.sin(np.pi * np.minimum(t / .3, 1) if i < 3 else np.pi * (t * 2.75 % 1))); parts.append((i * .36, tone(f, s, 'saw', .03, .12, 6) * wah * .7))
    return mix(2.25, *parts)
def step(): t = T(.09); return noise(len(t), 250, 2600) * np.exp(-t * 60) * .7 + np.sin(2 * np.pi * 120 * t) * np.exp(-t * 70) * .5
def run(): return mix(.15, (0, step() * .9), (.055, step() * .55))
def boing(s=.55, a=180, b=520): t = T(s); return np.sin(2 * np.pi * np.cumsum(curve(t, [(0, a), (s * .25, b), (s, b * .8)]) * (1 + .22 * np.sin(2 * np.pi * 17 * t) * np.exp(-t * 4))) / SR) * np.exp(-t * 5) * env(len(t), .004, .1)
def jump(): return boing(.38, 240, 760)
def land(): t = T(.26); return mix(.26, (0, np.sin(2 * np.pi * np.cumsum(70 + 90 * np.exp(-t * 30)) / SR) * np.exp(-t * 18)), (0, noise(len(t), 200, 1800) * np.exp(-t * 32) * .5))
def door(shut): t = T(.24); x = np.sin(2 * np.pi * np.cumsum((85 if shut else 160) + 60 * np.exp(-t * 40)) / SR) * np.exp(-t * (20 if shut else 34)) * (1 if shut else .35) + noise(len(t), 600, 3600) * np.exp(-t * 55) * .55; return x
def pop(f=700): t = T(.09); return np.sin(2 * np.pi * np.cumsum(f * (1 + 1.4 * t / .09)) / SR) * np.exp(-t * 30)
# the doors themselves are calculated in the game, so these are only the figure
def enter(): return mix(.7, (0, boing(.3, 260, 480) * .6), (.38, pop(300)), (.42, noise(int(.2 * SR), 200, 900) * np.exp(-T(.2) * 22) * .6))
def leave(): return mix(.5, (0, pop(420)), (.14, boing(.3, 200, 420) * .6))
def doctor(): return mix(1.7, *syllables([(0, .13, 250, 230, .9), (.19, .26, 300, 215, 1), (.7, .13, 250, 230, .9), (.89, .26, 300, 215, 1), (1.32, .3, 220, 330, .8)], 'o', .03))
def funny(): return mix(1.2, (0, boing(.4, 200, 620) * .7), (.36, voice(curve(T(.3), [(0, 520), (.3, 300)]), mouth(T(.3), [(0, 'i'), (.3, 'o')]), env(len(T(.3)), .02, .15)) * .35), (.75, pop(600) * .8), (.9, pop(900) * .8))
def song():   # a bass note and an answer above it, eight bars; the melody of v1.19.0
    parts = []
    for b, r in enumerate([0, -4, 5, -2, 0, -4, -5, 0]):
        for k, (n, v) in enumerate(((r - 12, 'o'), (r + 4, 'a'), (r + 7, 'i'), (r + (2 if b % 2 else 9), 'a'))):
            s = .23 if b == 7 and k == 3 else .18; t = T(s); f = 330 * 2 ** (n / 12); x = voice(curve(t, [(0, f), (s, f * (2 ** (2 / 12) if k == 3 else 1))]), [np.full(len(t), VOWEL[v][q]) for q in range(3)], env(len(t), .012, .06)); parts.append((b * .96 + k * .24, x / np.abs(x).max() * (.8 if k else 1)))
    return mix(7.68, *parts)
def idle1(): t = T(.75); return voice(curve(t, [(0, 300), (.35, 290), (.75, 470)]), mouth(t, [(0, 'm'), (.6, 'm'), (.75, 'u')]), env(len(t), .05, .15))
def idle2(): t = T(.9); return voice(curve(t, [(0, 380), (.9, 250)]), mouth(t, [(0, 'u'), (.9, 'u')]), env(len(t), .03, .3) * (.45 + .55 * (np.sin(2 * np.pi * 24 * t) > -.2)), breath=.05)
def chatter(seq, f=400, s=.11):
    out = []
    for i, v in enumerate(seq): t = T(s); F = mouth(t, [(0, 'm'), (s * .3, v), (s, v)]); x = voice(curve(t, [(0, f * (1 + .25 * np.sin(i * 2.1))), (s, f * (1 + .2 * np.cos(i * 1.7)))]), F, env(len(t), .015, .04)); out.append((i * (s + .02), x / np.abs(x).max()))
    return mix(len(seq) * (s + .02) + .05, *out)
def talk(): return chatter('aieoüa')
def react(): return chatter('eae', 290, .15)
def quack(): t = T(.24); x = voice(curve(t, [(0, 330), (.05, 400), (.24, 270)]), mouth(t, [(0, 'e'), (.24, 'a')]), env(len(t), .01, .1), 1.05, .05); return np.tanh(x / np.abs(x).max() * 3) * .7
def hornduck(): return mix(.62, (0, quack()), (.32, quack()))
def honk(f, s): t = T(s); return np.tanh(tone(f * curve(t, [(0, .9), (.03, 1.04), (s, .94)]), s, 'saw', .012, .08, 9) * 2.4) * .6
def hornclown(): return mix(.72, (0, honk(330, .2)), (.3, honk(262, .36)))
def horngoat(): t = T(1.05); return voice(curve(t, [(0, 330), (.15, 420), (1.05, 330)]) * (1 + .05 * np.sin(2 * np.pi * 10 * t)), mouth(t, [(0, 'm'), (.12, 'e'), (1.05, 'e')]), env(len(t), .04, .25) * (.55 + .45 * np.sin(2 * np.pi * 10 * t)), 1.0, .02)
def cucaracha():   # traditional tune, in the public domain; notes: (semitone, sixteenths)
    parts = []; at = 0.0; u = .1
    for m, n in ((60, 1), (60, 1), (60, 1), (65, 3), (69, 2), (60, 1), (60, 1), (60, 1), (65, 3), (69, 4)): s = u * n; parts.append((at, (np.tanh(tone(midi(m + 7), s * .92, 'saw', .008, .03, 9) * 2) + .7 * np.tanh(tone(midi(m + 11), s * .92, 'saw', .008, .03, 9) * 2)) * .4)); at += s
    return mix(at + .05, *parts)
def funnystart():
    parts = []
    for i in range(5): t = T(.13); parts.append((i * .16, tone(curve(t, [(0, 90), (.07, 150), (.13, 80)]), .13, 'saw', .01, .04, 8) * .6))
    t = T(.35); parts.append((.9, (noise(len(t), 80, 900) * np.exp(-t * 9) + np.sin(2 * np.pi * 70 * t) * np.exp(-t * 12)) * .9)); parts.append((1.25, pop(500) * .5)); t = T(1.0); parts.append((1.3, tone(curve(t, [(0, 60), (.3, 130), (1, 75)]), 1.0, 'saw', .05, .5, 6) * (.7 + .3 * np.sin(2 * np.pi * 13 * t)) * .6)); return mix(2.35, *parts)
def click(): t = T(.045); return np.sin(2 * np.pi * 1500 * t) * np.exp(-t * 110)
def opened(): return mix(.2, (0, pop(500) * .7), (.07, pop(800) * .7))
def denied(): return mix(.26, (0, tone(210, .1, 'square', .004, .04)), (.13, tone(165, .12, 'square', .004, .05)))
def menuloop():
    # our own groove, 8 bars, meets itself without a gap
    b = 60 / 104; L = 32 * b; parts = []; wrap = []
    for i in range(32):
        parts.append((i * b, kick() * .55)); parts.append((i * b + b / 2, noise(int(.05 * SR), 6000, 12000) * np.exp(-T(.05) * 70) * .16))
        if i % 2: parts.append((i * b, clap() * .3))
        root = [45, 41, 48, 43][i // 8]; parts.append((i * b, tone(midi(root), .34, 'saw', .01, .1, 3) * .3)); parts.append((i * b + b * .5, tone(midi(root + 12), .2, 'saw', .01, .08, 3) * .2))
    for i, m in enumerate([69, 72, 76, 72, 74, 72, 69, 67, 65, 69, 72, 69, 71, 69, 67, 65, 64, 67, 72, 76, 74, 72, 71, 67, 67, 71, 74, 71, 72, 71, 69, 67]): parts.append((i * b, tone(midi(m), .3, 'sine', .008, .2) * .22)); parts.append((i * b + b * .75, tone(midi(m), .14, 'sine', .008, .1) * .08))
    return mix(L, *parts)

MADE = {'meme/lululu': lululu, 'meme/laugh': laugh, 'meme/scream': scream, 'meme/surprise': surprise, 'meme/cry': cry, 'meme/victory': victory, 'meme/fail': fail, 'meme/troll': troll, 'meme/doctor': doctor, 'meme/funny': funny, 'meme/exit-tune': song,
        'character/step': step, 'character/run': run, 'character/jump': jump, 'character/land': land, 'character/enter': enter, 'character/exit': leave, 'character/idle1': idle1, 'character/idle2': idle2, 'character/talk': talk, 'character/npc': react,
        'vehicle/horn-duck': hornduck, 'vehicle/horn-clown': hornclown, 'vehicle/horn-goat': horngoat, 'vehicle/horn-cucaracha': cucaracha, 'vehicle/funny-start': funnystart, 'vehicle/boing': boing,
        'ui/click': click, 'ui/open': opened, 'ui/denied': denied, 'music/menu': menuloop}
if __name__ == '__main__':
    mf = os.path.join(ROOT, 'manifest.json'); man = json.load(open(mf)); want = sys.argv[1:]
    for name, make in MADE.items():
        if want and name.split('/')[1] not in want: continue
        rng = np.random.default_rng(zlib.crc32(name.encode())); x = make(); x = x / np.abs(x).max() * 0.85; ogg = name.startswith('music'); out = os.path.join(ROOT, name + ('.ogg' if ogg else '.mp3'))
        subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', *(['-c:a', 'libvorbis', '-q:a', '1'] if ogg else ['-c:a', 'libmp3lame', '-b:a', '64k']), '-map_metadata', '-1', out], input=x.astype('<f4').tobytes(), check=True)
        for s in man['sounds']:
            if s['file'] == os.path.relpath(out, ROOT): s['seconds'] = round(len(x) / SR, 2)
        print(f'{name:26s} {len(x) / SR:5.2f} s {os.path.getsize(out) / 1024:6.1f} KB  rms {np.sqrt((x ** 2).mean()):.2f}')
    json.dump(man, open(mf, 'w'), ensure_ascii=False, indent=1); open(mf, 'a').write('\n')
