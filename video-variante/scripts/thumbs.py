"""Small crops of the licensed photos: enough different pictures for a wall of hundreds."""
import glob, random
from PIL import Image, ImageStat
random.seed(4); out = []
for f in sorted(glob.glob('public/photos/*.webp')):
    im = Image.open(f).convert('RGB'); W, H = im.size; got = []
    for _ in range(26):
        s = int(min(W, H) * random.uniform(.42, .95)); x, y = random.randint(0, W - s), random.randint(0, H - s); c = im.crop((x, y, x + s, int(y + s * 1.0)))
        got.append((sum(ImageStat.Stat(c.resize((60, 60))).stddev), x + s / 2, y + s / 2, c))
    got.sort(key=lambda g: -g[0]); keep = []
    for g in got:
        if all(abs(g[1] - k[1]) + abs(g[2] - k[2]) > min(W, H) * .22 for k in keep): keep.append(g)
        if len(keep) == 5: break
    out += [k[3] for k in keep]
random.shuffle(out)
for i, c in enumerate(out): c.resize((300, 300), Image.LANCZOS).save(f'public/thumbs/{i}.jpg', quality=86)
print(len(out))
