# Original score for the Nibi film, synthesised from scratch. 100 BPM, 1 bar = 2.4 s, 27 bars.
import numpy as np, wave
SR = 48000; BAR = 2.4; BEAT = .6; N = int(SR * 36)
rng = np.random.default_rng(7)
dry = np.zeros((N, 2)); wet = np.zeros((N, 2))          # wet = reverb send
f = lambda m: 440 * 2 ** ((m - 69) / 12)

def put(buf, sig, t, g=1., pan=0.):
    i = int(t * SR); n = min(len(sig), N - i)
    if n <= 0: return
    buf[i:i+n, 0] += sig[:n] * g * np.cos((pan + 1) * np.pi / 4) * 1.414
    buf[i:i+n, 1] += sig[:n] * g * np.sin((pan + 1) * np.pi / 4) * 1.414

def piano(m, d=4., v=1.):
    t = np.arange(int(d * SR)) / SR; o = np.zeros_like(t); fr = f(m)
    for k in range(1, 11):
        fk = fr * k * np.sqrt(1 + 2.5e-4 * k * k)
        if fk > 9000: break
        o += np.sin(2*np.pi*fk*t + k) * (v ** (k*.18)) / k**1.55 * np.exp(-t * (0.75 + .42*k) * (fr/220)**.35)
    return o * np.minimum(t / .004, 1) * np.minimum((d - t) / .2, 1)

def pad(notes, d, bright=6):
    t = np.arange(int(d * SR)) / SR; L = np.zeros_like(t); R = np.zeros_like(t)
    for m in notes:
        for det in (-.07, 0, .06):
            for k in range(1, bright + 1):
                ph = rng.uniform(0, 6.28, 2); w = 2*np.pi*f(m + det)*k*t
                a = 1 / k**1.35 * (1 + .25*np.sin(2*np.pi*.17*k*t + ph[0]))
                L += a*np.sin(w + ph[0]); R += a*np.sin(w + ph[1])
    e = np.minimum(t / .7, 1) * np.minimum((d - t) / .7, 1)
    return L*e, R*e

def bass(m, d=.28):
    t = np.arange(int(d * SR)) / SR; w = 2*np.pi*f(m)*t
    o = np.sin(w) + .42*np.sin(2*w)*np.exp(-t*9) + .25*np.sin(3*w)*np.exp(-t*16)
    return np.tanh(o*1.3) * np.minimum(t/.005, 1) * np.exp(-t*4.2) * np.minimum((d-t)/.03, 1)

def kick():
    t = np.arange(int(.42 * SR)) / SR
    return np.tanh(1.7*np.sin(2*np.pi*(47*t + 5.2*(1 - np.exp(-t*34)))) * np.exp(-t*8.5)) + .12*rng.normal(size=len(t))*np.exp(-t*420)

def noise(d, lo, hi):
    n = int(d * SR); X = np.fft.rfft(rng.normal(size=n)); fr = np.fft.rfftfreq(n, 1/SR)
    X *= np.exp(-(np.log(np.maximum(fr, 1)/np.sqrt(lo*hi)) / np.log(hi/lo) * 1.9)**4)
    x = np.fft.irfft(X, n); return x / np.abs(x).max()

def snap():
    t = np.arange(int(.2*SR))/SR; x = noise(.2, 1300, 4200)
    return x*(np.exp(-t*55) + .6*np.exp(-np.maximum(t-.012, 0)*48)*(t > .012))

def hat(d=.05): t = np.arange(int(d*SR))/SR; return noise(d, 7500, 15000)*np.exp(-t*75)

def riser(d):
    t = np.arange(int(d*SR))/SR; x = noise(d, 500, 9000); return x*(t/d)**2.6*np.minimum((d-t)/.02, 1)

def boom():
    t = np.arange(int(3*SR))/SR
    return np.sin(2*np.pi*(36*t + 3*(1-np.exp(-t*9))))*np.exp(-t*1.5) + .25*noise(3, 60, 900)*np.exp(-t*3.2)

def pluck(m, d=.9):
    t = np.arange(int(d*SR))/SR; w = 2*np.pi*f(m)*t
    return (np.sin(w) + .35*np.sin(2*w)*np.exp(-t*8) + .18*np.sin(4.01*w)*np.exp(-t*14))*np.exp(-t*5)*np.minimum(t/.003, 1)

CH = [(45, [57, 60, 64, 71]), (41, [53, 57, 60, 67]), (48, [55, 60, 64, 67]), (43, [55, 59, 62, 69])]  # Am9 Fadd9 C Gadd9
ch = lambda b: CH[b % 4]
B = lambda b: b * BAR

CHANGES = [7.2+.6*k for k in range(12)] + [14.4+.3*k for k in range(16)]

# 14 bars at 100 BPM: 0-1 quiet, 2 mirror, 3-5 first picker, 6-7 second picker, 8 choice, 9-11 real, 12-13 logo
def whoosh(d=.22):
    t = np.arange(int(d*SR))/SR; return noise(d, 900, 7000)*np.sin(np.pi*t/d)**2
def tick():
    t = np.arange(int(.05*SR))/SR; return (np.sin(2*np.pi*1900*t)+.5*noise(.05,2500,9000))*np.exp(-t*130)
put(wet, piano(57), 0, .2); put(wet, piano(64), 1.2, .17, .2); put(wet, piano(45), 0, .2); put(wet, piano(60), B(1), .2); put(wet, piano(67), B(1)+1.2, .18, .2); put(wet, piano(41), B(1), .2)
for b in range(1, 13):
    L, R = pad(ch(b)[1], BAR + .7, 7 if 3 <= b < 12 else 4); g = .013 if b < 3 else .021
    i = int(B(b)*SR); n = min(len(L), N - i)
    for buf, k in ((dry, 1), (wet, .5)): buf[i:i+n, 0] += L[:n]*g*k; buf[i:i+n, 1] += R[:n]*g*k
duck = np.ones(N); K, S = kick(), snap()
# syncopated bass, half a bar of hook
HOOK = (0, .75, 1.5, 2, 2.75, 3.5)
for b in range(2, 12):
    if b == 8: continue
    for q in HOOK: put(dry, bass(ch(b)[0] - (12 if b % 4 == 2 else 0), .3), B(b) + q*BEAT, .24 if b >= 3 else .15)
for b in range(3, 12):
    if b == 8:
        put(dry, K, B(8), .6); continue
    for q in (0, 1.5, 2, 3.5) if b in (3, 4, 5) else (0, 1, 2, 3):
        t = B(b) + q*BEAT; put(dry, K, t, .55); i = int(t*SR); n = int(.3*SR)
        duck[i:i+n] = np.minimum(duck[i:i+n], .45 + .55*(np.arange(n)/n)**.8)
    for q in (1, 3): put(dry, S, B(b) + q*BEAT, .3); put(wet, S, B(b) + q*BEAT, .12)
    for q in range(8): put(dry, hat(), B(b) + q*BEAT/2, .06 if q % 2 else .035, .3*(-1)**q)
    for s in range(8): put(wet, pluck(ch(b)[1][(s*3) % 4] + 24), B(b) + s*BEAT/2, .04, .6*np.sin(s*2.1 + b))
# the picker: every change of clothes has a whoosh and a tick
for t in CHANGES: put(dry, whoosh(), t - .16, .13, .5*np.sin(t*7)); put(dry, tick(), t, .11)
for t, d, g in ((B(2), 2.2, .07), (B(3), 1.1, .12), (B(6), 1.1, .12), (B(9), 1.9, .14), (B(12), 1.6, .1)): put(dry, riser(d), t - d, g)
for t, g in ((B(1), .35), (B(2), .4), (B(3), .55), (B(6), .5), (B(8), .6), (B(9), .6), (B(12), .55)): put(dry, boom(), t, g); put(wet, boom(), t, g*.12)
for m, d in ((45, 0), (52, .02), (57, .05), (60, .09), (64, .13), (71, .18), (76, .24)): put(wet, piano(m, 6), B(12) + d, .24)

# reverb: decaying filtered noise
n = int(2.8*SR); t = np.arange(n)/SR
for c in (0, 1):
    ir = noise(2.8, 250, 5200)*np.exp(-t*2.1); ir[:int(.012*SR)] = 0; ir /= np.sqrt((ir**2).sum())
    M = 1 << int(np.ceil(np.log2(N + n)))
    dry[:, c] += wet[:, c]*.8 + np.fft.irfft(np.fft.rfft(wet[:, c], M)*np.fft.rfft(ir, M), M)[:N]*.42
# pump everything except the kick a little
mix = dry * (.35 + .65*duck)[:, None]
for b in (6, 7, 9, 10, 11):
    for q in range(4): put(mix, K, B(b) + q*BEAT, .3)
mix = np.tanh(mix / np.percentile(np.abs(mix), 99.7) * .95) * .82
T = np.arange(N)/SR; mix *= np.clip((32.8 - T)/1.8, 0, 1)[:, None]
with wave.open('public/music.wav', 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((mix*32767).astype('<i2').tobytes())
for b in range(0, 14): print(b, round(float(np.sqrt((mix[int(B(b)*SR):int(B(b+1)*SR)]**2).mean())), 3), end=' | ')
