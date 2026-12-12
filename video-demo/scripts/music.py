"""Original soundtrack and sound effects for the Nibi demo film, made from scratch with numpy. 120 BPM. No samples, no third-party music."""
import sys, wave
import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve

SR, LEN = 48000, 47.0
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

# ── harmony: one chord a bar ──
F, G, Am, Cc = (53, 57, 60, 64, 67), (55, 59, 62, 66 - 2, 69), (57, 60, 64, 67, 71), (48 + 7, 60, 64, 67, 74)
root = {F: 41, G: 43, Am: 45, Cc: 36}
bars = [F, F, Am, G, F, Cc, Am, F, Cc, Am, F, Cc, G, F, G, Am, G, F, Cc, G, Am, F, Cc]

# 0-8: closed and close, opening up
for b, (f0, f1) in enumerate(((260, 520), (520, 900), (800, 1400), (1300, 4200))):
    d = 2.3 if b < 3 else 1.32
    put(wet, b * 2, pad(bars[b], d, f0, f1, .25 if b else .05, .3 if b < 3 else .05), .34)
for i in range(29):
    at = i * .25; b = int(at // 2); notes = bars[b]
    if at < 7.25: put(music, at, pluck(notes[(i * 3) % 5] + 12, .4, 700 + i * 110, 11), .11 + i * .0022, np.sin(i * 1.7) * .5)
for i in range(7): put(drums, i + .0, filt(kick(.8), 160 + i * 60), .55)
for i in range(16): put(drums, 4 + i * .25 - .0, hat(.025), .035 + i * .003, .3 * (-1) ** i) if 4 + i * .25 < 7.2 else None
put(fx, 5.3, whoosh(2.0, 300, 7000, .96), .22)
# the photo is in the air: everything else stops
put(fx, 7.28, whoosh(.78, 500, 9000, .86), .62)
# 8: it lands
put(fx, 8.0, boom(), 1.05); put(fx, 8.0, whoosh(1.8, 9000, 300, .01), .34); put(drums, 8.0, kick(1.2), 1.)
for m, g in ((65, .5), (72, .4), (76, .4), (79, .34), (84, .26)): put(wet, 8.0, bell(m, 3.6, g), .34, (m % 5 - 2) * .25)
put(wet, 8.0, pad(F, 2.2, 6500, 1500, .01, .4), .55); put(wet, 10.0, pad(Cc, 2.2, 1400, 2400, .2, .4), .42)
put(music, 8.0, bass(29, 1.8), .34); put(music, 10.0, bass(36, 1.8), .3)
for at in (9.5, 10.0, 11.0, 11.5, 11.75): put(drums, at, kick(.8), .6)

def groove(b0, b1, level, lead=False, claps=True, arp=True):
    for b in range(b0, b1):
        ch, at = bars[b], b * 2.0; r = root[ch]
        put(wet, at, pad(ch, 2.15, 2200 + level * 1600, 2800 + level * 2400, .02, .15), .25 + .14 * level)
        for i in range(8):
            t = at + i * .25
            if i % 2 == 0: put(drums, t, kick(), .82)
            else: put(drums, t, hat(.06), .11, .15)
            put(drums, t + .125, hat(.02), .05, -.3); put(music, t + (.0 if i % 2 else .125), bass(r if i not in (3, 7) else r + 12, .16), .34)
            if claps and i % 4 == 2: put(drums, t, clap(), .42); put(wet, t, clap(), .06)
        if arp:
            for i in range(16): put(music, at + i * .125, pluck(ch[(i * 2 + i // 5) % 5] + 12 + 12 * (i % 4 == 3), .35, 3000 + 2000 * level, 13), .1, .55 * np.sin(i * 2.1))
        if lead:
            for i, m in enumerate(lead[b - b0]):
                if m: put(wet, at + i * .25, pluck(m, .7, 5200, 5), .22, .1); put(music, at + i * .25, bell(m, 1.0, .5), .1)
groove(6, 9, .25, claps=False)
groove(9, 13, .75)
# golf: lighter, wooden
for b in range(13, 16):
    ch, at = bars[b], b * 2.0; r = root[ch]
    put(wet, at, pad(ch, 2.15, 900, 1500, .02, .2), .2)
    for i in range(4): put(drums, at + i * .5, kick(.8), .62); put(drums, at + i * .5 + .25, hat(.05), .1)
    for i, k in enumerate((0, None, 2, None, 3, 2, None, 4)):
        if k is not None: put(music, at + i * .25, marimba(ch[k] + 12), .34, .4 * (-1) ** i); put(wet, at + i * .25, marimba(ch[k] + 12), .08)
        if i in (0, 3, 6): put(music, at + i * .25, bass(r, .2), .34)
# 32-34: holds its breath
put(wet, 32, pad(G, 2.05, 500, 6000, .05, .05), .4)
for i in range(16): put(drums, 32 + i * .125, filt(clap(), 1200 + i * 350), .1 + i * .016)
put(fx, 32.2, whoosh(1.85, 400, 9000, .97), .34)
# 34-41.5: all of Nibiru
put(fx, 34, boom(41, 2.2, 2.4), .7); put(fx, 34, whoosh(2.2, 11000, 500, .01), .3)
melody = [[84, 0, 81, 0, 79, 0, 81, 84], [83, 0, 79, 0, 76, 0, 79, 0], [86, 0, 83, 0, 79, 0, 83, 86], [88, 0, 86, 84, 0, 81, 0, 0]]
groove(17, 20, 1.1, lead=melody)
ch = bars[20]; put(wet, 40, pad(ch, 1.9, 5200, 1200, .02, .4), .42); put(music, 40, bass(45, 1.4), .34)
for i in range(6): put(drums, 40 + i * .25, kick(), .75) if i % 2 == 0 else put(drums, 40 + i * .25, hat(.06), .1)
for i, m in enumerate(melody[3][:6]): put(wet, 40 + i * .25, pluck(m, .7, 5200, 5), .22) if m else None
# 41.5: the name
put(fx, 41.3, whoosh(1.2, 6000, 500, .5), .3)
put(wet, 41.9, pad((53, 60, 64, 67, 72), 2.4, 1800, 900, .5, .9), .42); put(wet, 43.9, pad((48, 55, 64, 67, 74), 3.1, 1500, 500, .4, 2.2), .44)
put(music, 42.45, bass(29, 1.5), .2); put(music, 44.0, bass(36, 2.6), .22)
put(wet, 42.45, bell(79, 3, .8), .4, -.2); put(wet, 42.8, bell(84, 3, .8), .42, .2); put(wet, 43.5, bell(88, 3.4, .5), .3)

# ── what is seen is heard ──
for o, f, g in ((0, 3100, .5), (.045, 1900, .6), (.11, 2600, .35)): put(fx, 3.0 + o, click(f, .05), g * .8)
put(fx, 5.0, click(1500), .3); put(fx, 5.12, click(2100), .2)
for at in (15.05, 17.05): put(fx, at - .42, whoosh(.5, 700, 6000, .85), .26); put(fx, at, boom(52, .6, 7), .55)
for at in (18, 26): put(fx, at - .42, whoosh(.84, 900, 5200, .5), .42); put(fx, at + .36, boom(60, .4, 9), .3)
for at, f in ((20, 72), (22, 76), (24, 79)):
    t = T(.7); put(wet, at - .05, np.sin(2 * np.pi * (300 * t + 1500 * t ** 2)) * np.exp(-t * 5) * .5, .12); put(wet, at, bell(f + 12, 1.2, .6), .22); put(fx, at, whoosh(.7, 9000, 1200, .08), .16)
put(fx, 27.45, whoosh(.34, 800, 5000, .75), .4); put(fx, 27.7, click(1100, .06), 1.1); put(fx, 27.7, boom(90, .25, 18), .5)
put(fx, 30.9, click(700, .07), .7); put(fx, 30.96, boom(130, .2, 20), .4)
for i, m in enumerate((77, 81, 84, 89)): put(wet, 31.0 + i * .085, bell(m, 1.6, .7), .3, (i - 1.5) * .25)

# ── mix ──
duck = np.ones(N)
hits = [i * .5 for i in range(24, 64)] + [34 + i * .5 for i in range(15)]
for at in hits:
    i = int(at * SR); t = T(.34); n = min(len(t), N - i); duck[i:i + n] = np.minimum(duck[i:i + n], .32 + .68 * np.minimum(1, t[:n] / .3) ** 1.2)
i, j = int(7.3 * SR), int(8.0 * SR); gate = np.ones(N); gate[i:j] = np.linspace(1, 0, j - i) ** 6
ir_t = T(2.6); ir = np.stack([filt(rng.standard_normal(len(ir_t)), 5200) * np.exp(-ir_t * 2.3) for _ in range(2)], 1); ir /= np.sqrt((ir ** 2).sum(0))
rev = np.stack([fftconvolve(wet[:, c] + .18 * music[:, c] + .12 * fx[:, c], ir[:, c])[:N] for c in range(2)], 1)
y = ((wet + music) * gate[:, None] + filt(rev, 160, 'high') * .5) * duck[:, None] + drums + fx
y = filt(y, 26, 'high'); y = np.tanh(y * .92) / np.tanh(1.15)
fade = np.ones(N); k = int(1.6 * SR); fade[-k:] = np.linspace(1, 0, k) ** 1.4; y *= fade[:, None]
y *= .89 / np.abs(y).max()
with wave.open(sys.argv[1] if len(sys.argv) > 1 else 'public/audio/music.wav', 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((y * 32767).astype('<i2').tobytes())
r = lambda a, b: 20 * np.log10(np.sqrt((y[int(a * SR):int(b * SR)] ** 2).mean()) + 1e-9)
print('rms dB', {f'{a}-{b}': round(r(a, b), 1) for a, b in ((0, 4), (4, 7.2), (7.3, 7.9), (8, 9), (9, 12), (12, 18), (18, 26), (26, 32), (32, 34), (34, 41), (42, 46))})
