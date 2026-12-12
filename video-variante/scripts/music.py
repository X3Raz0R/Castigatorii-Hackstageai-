"""Three original soundtracks, 60 s each, made from scratch with numpy. 120 BPM. No samples, no third-party music. Use: python music.py A out.wav"""
import sys, wave
import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve

SR, LEN = 48000, 60.0
N = int(SR * LEN); rng = np.random.default_rng(7)
music = np.zeros((N, 2)); wet = np.zeros((N, 2)); drums = np.zeros((N, 2)); fx = np.zeros((N, 2))
mtof = lambda m: 440 * 2 ** ((m - 69) / 12)

def filt(x, f, kind='low', order=2):
    return sosfilt(butter(order, np.clip(np.array(f) / (SR / 2), 1e-4, .99), kind, output='sos'), x, axis=0)
def put(bus, at, x, gain=1., pan=0.):
    i = int(at * SR)
    if x.ndim == 1: x = np.stack([x * np.sqrt(.5 * (1 - pan)), x * np.sqrt(.5 * (1 + pan))], 1) * 1.414
    if i < 0: x = x[-i:]; i = 0
    n = min(len(x), N - i)
    if n > 0: bus[i:i + n] += x[:n] * gain
def T(d): return np.arange(int(d * SR)) / SR
def env(d, a=.005, r=.05):
    t = T(d); return np.minimum(1, t / a) * np.minimum(1, (d - t) / r)
def saw(f, t, ph=0): # band-limited enough after the low-pass
    p = (f * t + ph) % 1; return 2 * p - 1
def sweep(x, f0, f1, steps=48, kind='low'):
    """A moving filter: short blocks, cross-faded."""
    n = len(x); out = np.zeros_like(x); hop = n // steps + 1; w = np.hanning(hop * 2)
    for k in range(-1, steps + 1):
        a = k * hop; s, e = max(0, a), min(n, a + hop * 2)
        if e <= s: continue
        f = f0 * (f1 / f0) ** np.clip((k + 1) / steps, 0, 1); pre = max(0, s - 2000)
        y = filt(x[pre:e], f, kind)[s - pre:]; ww = w[s - a:e - a]
        out[s:e] += (y.T * ww).T
    return out

# ── instruments ──
def pad(notes, d, f0, f1, a=.5, r=.6, det=.006):
    t = T(d); y = np.zeros((len(t), 2))
    for m in notes:
        for k in range(5):
            f = mtof(m) * (1 + det * (k - 2) / 2); s = saw(f, t, rng.random()); p = (k - 2) / 2.4
            y[:, 0] += s * np.sqrt(.5 * (1 - p)); y[:, 1] += s * np.sqrt(.5 * (1 + p))
    y = sweep(y / len(notes) / 2.2, f0, f1); return (y.T * env(d, a, r)).T
def pluck(m, d=.5, bright=2600, dec=9):
    t = T(d); f = mtof(m); y = .6 * saw(f, t) + .4 * saw(f * 1.004, t, .3) + .5 * np.sin(2 * np.pi * f * t)
    return filt(y, bright) * np.exp(-t * dec) * np.minimum(1, t / .002)
def bell(m, d=2.2, g=1.):
    t = T(d); f = mtof(m); return g * sum(a * np.sin(2 * np.pi * f * k * t) * np.exp(-t * q) for k, a, q in ((1, 1, 2.2), (2.01, .45, 3.6), (3.98, .25, 6), (5.4, .12, 9))) * np.minimum(1, t / .002)
def marimba(m):
    t = T(.5); f = mtof(m); return (np.sin(2 * np.pi * f * t) * np.exp(-t * 9) + .35 * np.sin(2 * np.pi * f * 3.93 * t) * np.exp(-t * 26)) * np.minimum(1, t / .0015)
def bass(m, d):
    t = T(d); f = mtof(m); y = np.sin(2 * np.pi * f * t) + .5 * filt(saw(f, t), 420) + .25 * filt(saw(f * 2.003, t), 900); return np.tanh(y * 1.3) * env(d, .006, .05)
def kick(g=1.):
    t = T(.42); ph = 2 * np.pi * (46 * t + (150 - 46) / 26 * (1 - np.exp(-t * 26))); return g * np.tanh(1.7 * np.sin(ph) * np.exp(-t * 7.5)) + g * .12 * rng.standard_normal(len(t)) * np.exp(-t * 300)
def clap():
    t = T(.3); n = filt(rng.standard_normal(len(t)), [900, 5200], 'band'); e = sum(np.where(t >= o, np.exp(-(t - o) * (160 if o < .02 else 17)), 0) for o in (0, .011, .023)); return n * e * .8
def hat(d=.05):
    t = T(d * 3); return filt(rng.standard_normal(len(t)), 7800, 'high') * np.exp(-t / d * 1.6)
def whoosh(d, f0, f1, peak=.7):
    t = T(d) / d; n = rng.standard_normal((len(t), 2)); e = np.where(t < peak, (t / peak) ** 2.4, ((1 - t) / (1 - peak)) ** 1.6); return (sweep(n, f0, f1, 40) .T * e).T
def boom(f=38, d=2.6, k=2.):
    t = T(d); return np.tanh(2.2 * np.sin(2 * np.pi * (f * t + 2.2 * (1 - np.exp(-t * 14)))) * np.exp(-t * k))
def click(f=2400, d=.03): t = T(d); return (np.sin(2 * np.pi * f * t) + .6 * rng.standard_normal(len(t))) * np.exp(-t * 190)


V, OUT = sys.argv[1], sys.argv[2]
CH = {'F': (53, 57, 60, 64, 67), 'G': (55, 59, 62, 64, 69), 'Am': (57, 60, 64, 67, 71), 'C': (55, 60, 64, 67, 74), 'Dm': (50, 57, 60, 65, 69), 'Em': (52, 59, 62, 67, 71), 'Bb': (58, 62, 65, 69, 72)}
R = {'F': 41, 'G': 43, 'Am': 45, 'C': 36, 'Dm': 38, 'Em': 40, 'Bb': 34}
PROG = {'A': ['Am', 'F', 'C', 'G'], 'B': ['Dm', 'Bb', 'F', 'C'], 'C': ['F', 'Am', 'Dm', 'Bb']}[V]
# energy per two-second bar, 0 quiet to 3 full; hits where the picture turns
E = {'A': [1, 1, 0, 1, 2, 2, 2, 0, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 2, 2, 2, 3, 3, 3, 3, 3, 0, 0],
     'B': [1, 1, 1, 0, 2, 2, 2, 3, 3, 3, 3, 3, 3, 3, 2, 2, 2, 2, 3, 3, 1, 1, 3, 3, 3, 3, 1, 0, 0, 0],
     'C': [1, 1, 1, 0, 0, 1, 1, 0, 1, 2, 0, 3, 3, 3, 3, 3, 3, 3, 3, 2, 2, 3, 3, 3, 2, 2, 2, 0, 0, 0]}[V]
HIT = {'A': [4.6, 14.2, 16.54, 24.3, 31, 33, 35, 37, 39.7, 46.9, 50.7, 52.3, 53.9, 55.6], 'B': [8.14, 13.4, 20.4, 22.4, 24.4, 26.4, 29, 36, 43.4, 53.2], 'C': [13.4, 21.14, 25.8, 32.4, 39, 41, 43, 45, 47.3, 55]}[V]
WH = {'A': [4.6, 14.3, 24.3, 31, 39.7, 46.9, 55.6], 'B': [5, 13.4, 20.4, 29, 36, 40.3, 43.4, 47.8, 53.2], 'C': [1.4, 6.1, 13.4, 16.7, 25.8, 32.4, 39, 47.3, 55]}[V]
LAND = {'A': 16.54, 'B': 8.14, 'C': 21.14}[V]; SHUT = {'A': 10.73, 'B': 3.1, 'C': None}[V]; GOLF = {'A': 40.0, 'B': 29.0, 'C': None}[V]
kicks = []
for b in range(30):
    c = PROG[b % 4]; ch, r, e, at = CH[c], R[c], E[b], b * 2.0
    top = {0: 1100, 1: 1700, 2: 3000, 3: 4600}[e]
    put(wet, at, pad(ch, 2.2, top * .7, top, .04 if b else .02, .2), [.4, .3, .26, .3][e])
    if e >= 1:
        for i in range(16):
            if V == 'A': # dry stabs
                if i in (0, 3, 6, 10, 13): put(music, at + i * .125, sum(pluck(m + 12, .22, 1500 + 900 * e, 17) for m in ch[1:4]) / 2.2, .2 + .04 * e, .3 * (-1) ** i)
            elif V == 'B': put(music, at + i * .125, pluck(ch[(i * 3) % 5] + 12 + 12 * (i % 8 == 6), .5, 900 + 1300 * e, 9), .12 + .015 * e, .6 * np.sin(i * 1.9))
            elif i in (0, 3, 4, 7, 10, 12, 14): m = ch[(i * 2 + b) % 5] + 12; put(music, at + i * .125, marimba(m), .3, .4 * np.sin(i)); put(wet, at + i * .125, marimba(m), .07)
    if e >= 2:
        for i in range(8):
            t = at + i * .25
            if i % 2 == 0 and (V != 'B' or e == 3 or i in (0, 4)): put(drums, t, kick(), .82); kicks.append(t)
            if i % 2: put(drums, t, hat(.06), .11, .15)
            put(drums, t + .125, hat(.02), .05, -.3)
            if i % 4 == 2: put(drums, t, clap(), .4); put(wet, t, clap(), .05)
            if V == 'A': put(music, t + .125, bass(r + (12 if i in (3, 7) else 0), .13), .4)
            elif i in (0, 3, 5): put(music, t, bass(r, .3), .36)
    elif e == 1:
        for i in range(4): put(drums, at + i * .5, filt(kick(.8), 320), .5); put(drums, at + i * .5 + .25, hat(.025), .05)
    if e == 3:
        mel = [[4, None, 3, None, 2, 3, None, 4], [3, None, 4, None, 2, None, 1, None], [4, 4, None, 3, None, 2, 3, None], [2, None, 3, None, 4, None, None, None]][b % 4]
        for i, k in enumerate(mel):
            if k is not None: put(wet, at + i * .25, pluck(ch[k] + 24, .6, 5200, 6), .16, .1); put(music, at + i * .25, bell(ch[k] + 24, .9, .5), .07)
for h in HIT: put(fx, h, boom(46, 1.1, 4), .6); put(wet, h, bell(79, 2, .5), .16)
for w in WH: put(fx, w - .5, whoosh(1.0, 500, 7000, .5), .32)
put(fx, LAND - .8, whoosh(.82, 500, 9000, .9), .62); put(fx, LAND, boom(), 1.1); put(fx, LAND, whoosh(1.6, 9000, 300, .01), .34)
for m, g in ((65, .5), (72, .4), (77, .4), (81, .34), (84, .26)): put(wet, LAND, bell(m, 3.4, g), .3, (m % 5 - 2) * .25)
if SHUT:
    for o, f, g in ((0, 3100, .5), (.045, 1900, .6), (.11, 2600, .35)): put(fx, SHUT + o, click(f, .05), g * .9)
if GOLF:
    put(fx, GOLF + 1.45, whoosh(.34, 800, 5000, .75), .4); put(fx, GOLF + 1.7, click(1100, .06), 1.1); put(fx, GOLF + 1.7, boom(90, .25, 18), .5)
    for i, m in enumerate((77, 81, 84, 89)): put(wet, GOLF + 5.0 + i * .085, bell(m, 1.6, .7), .3, (i - 1.5) * .25)
if V == 'A':
    for i in range(10): put(fx, .1 + i * .25, whoosh(.3, 1200, 4200, .5), .13)
if V == 'C':
    for i in range(40): put(fx, .1 + i * .105, filt(rng.standard_normal(int(.05 * SR)), [700, 3800], 'band') * np.exp(-T(.05) * 90), .5 * (.6 + .4 * rng.random()), rng.random() * 1.4 - .7)
    for i in range(25): put(fx, 7.6 + i * .12, click(700 - i * 12, .04), .16, rng.random() * .8)
    for i in range(3): put(fx, 47.9 + i * 1.5, boom(60, .7, 7), .7)
end = {'A': 56.0, 'B': 54.0, 'C': 55.5}[V]
for i, m in enumerate((77, 81, 84)): put(wet, end + .5 + i * .3, bell(m, 3, .8), .36, (i - 1) * .25)
# one breath of silence before the photo lands
gate = np.ones(N); i, j = int((LAND - .75) * SR), int(LAND * SR); gate[i:j] = np.linspace(1, 0, j - i) ** 5
duck = np.ones(N)
for at in kicks:
    i = int(at * SR); t = T(.34); n = min(len(t), N - i); duck[i:i + n] = np.minimum(duck[i:i + n], .34 + .66 * np.minimum(1, t[:n] / .3) ** 1.2)
ir_t = T(2.4); ir = np.stack([filt(rng.standard_normal(len(ir_t)), 5200) * np.exp(-ir_t * 2.5) for _ in range(2)], 1); ir /= np.sqrt((ir ** 2).sum(0))
rev = np.stack([fftconvolve(wet[:, c] + .18 * music[:, c] + .12 * fx[:, c], ir[:, c])[:N] for c in range(2)], 1)
y = ((wet + music) * gate[:, None] + filt(rev, 160, 'high') * .5) * duck[:, None] + drums * gate[:, None] + fx
y = filt(y, 26, 'high'); y = np.tanh(y * .9); k = int(1.8 * SR); y[-k:] *= (np.linspace(1, 0, k) ** 1.4)[:, None]; y *= .89 / np.abs(y).max()
with wave.open(OUT, 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((y * 32767).astype('<i2').tobytes())
print(V, 'ok')
