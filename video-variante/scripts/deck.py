"""Slides built from the stills: pictures are separate objects, all text is editable. python scripts/deck.py <visuals folder> <out.pptx>"""
import sys
from pptx import Presentation
from pptx.util import Emu, Pt
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
V, OUT = sys.argv[1], sys.argv[2]
U = 12192000 / 1920  # one picture pixel of a 1920 slide
p = Presentation(); p.slide_width, p.slide_height = Emu(12192000), Emu(6858000)
DEEP, PAPER, PINK, INK = '2B0A1B', 'F7F0F2', 'FFA0D1', '0E0B0C'
rgb = lambda h: RGBColor.from_string(h)
def slide(bg):
    s = p.slides.add_slide(p.slide_layouts[6]); s.background.fill.solid(); s.background.fill.fore_color.rgb = rgb(bg); return s
def pic(s, name, x, y, w, alt, rot=0):
    q = s.shapes.add_picture(f'{V}/{name}', Emu(int(x * U)), Emu(int(y * U)), width=Emu(int(w * U))); q.rotation = rot; q._element.nvPicPr.cNvPr.set('descr', alt); return q
def ring(s, name, cx, cy, d, alt): w = d / .967; return pic(s, name + '.png', cx - w / 2, cy - w / 2, w, alt)
def phone(s, name, cx, cy, h, alt, rot=0): w = h / 2200 * 1200; return pic(s, name + '.png', cx - w / 2, cy - w, w, alt, rot)
def shade(s):
    from lxml import etree
    b = s.shapes.add_shape(MSO_SHAPE.RECTANGLE, 0, 0, p.slide_width, p.slide_height); b.line.fill.background(); sp = b._element.spPr
    for t in sp.findall('{http://schemas.openxmlformats.org/drawingml/2006/main}solidFill'): sp.remove(t)
    g = etree.fromstring('<a:gradFill xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:gsLst><a:gs pos="0"><a:srgbClr val="0E0B0C"><a:alpha val="92000"/></a:srgbClr></a:gs><a:gs pos="65000"><a:srgbClr val="0E0B0C"><a:alpha val="0"/></a:srgbClr></a:gs></a:gsLst><a:lin ang="0" scaled="0"/></a:gradFill>')
    sp.insert(list(sp).index(sp.find('{http://schemas.openxmlformats.org/drawingml/2006/main}prstGeom')) + 1, g)
def text(s, lines, x, y, w, size, color=DEEP, align='l', h=None, font='Segoe UI Black', sp=.86):
    b = s.shapes.add_textbox(Emu(int(x * U)), Emu(int(y * U)), Emu(int(w * U)), Emu(int((h or size * 2.2 * len(lines)) * U))); f = b.text_frame; f.word_wrap = True
    f.margin_left = f.margin_right = f.margin_top = f.margin_bottom = 0; f.vertical_anchor = MSO_ANCHOR.TOP
    for i, l in enumerate(lines):
        q = f.paragraphs[0] if i == 0 else f.add_paragraph(); q.alignment = {'l': PP_ALIGN.LEFT, 'c': PP_ALIGN.CENTER}[align]; q.line_spacing = sp
        r = q.add_run(); r.text = l; r.font.size = Pt(size); r.font.name = font; r.font.color.rgb = rgb(color)
    return b
def body(s, lines, x, y, w, size=24, color=DEEP): return text(s, lines, x, y, w, size, color, font='Segoe UI Semibold', sp=1.0)
def src(s, t, color='6B5560'): return text(s, [t], 100, 1000, 1700, 12, color, font='Segoe UI', sp=1.0)

s = slide(PINK); pic(s, 'carusel-poze.png', 110, 10, 1700, 'Pozele festivalului se rotesc în jurul portalului'); pic(s, 'logo-pe-roz.png', 60, 10, 400, 'Nibi'); text(s, ['Păstrează ce contează'], 0, 945, 1920, 44, align='c')
s = slide(PAPER); pic(s, 'fundal-gramada-poze.jpg', 0, 0, 1920, 'O grămadă de poze de festival')
b = s.shapes.add_shape(MSO_SHAPE.RECTANGLE, 0, Emu(int(330 * U)), p.slide_width, Emu(int(420 * U))); b.fill.solid(); b.fill.fore_color.rgb = rgb(PINK); b.line.fill.background(); text(s, ['Sute de poze.', 'Câte mai vezi?'], 0, 372, 1920, 80, align='c')
s = slide(PAPER); pic(s, 'grila-62-la-suta.png', 730, 160, 1350, '40 de telefoane, dintre care 25 și-au pierdut poza')
text(s, ['62,5%'], 100, 250, 800, 120); body(s, ['au șters poze sau clipuri', 'fiindcă nu mai aveau', 'loc în telefon'], 106, 560, 760, 26); src(s, 'dinomo / Global Gateway, sondaj, Japonia, 2025, 1.074 de utilizatori de smartphone')
s = slide(INK); phone(s, 'telefon-gest', 900, 560, 860, 'Aplicația: Fă un gest în sus', -8); ring(s, 'inel-tokyo', 1420, 540, 860, 'Portalul Tokyo'); text(s, ['Un', 'gest.'], 100, 330, 620, 110, PAPER)
s = slide(PINK); ring(s, 'inel-sute-de-poze', 1380, 540, 1000, 'Un portal plin cu pozele a sute de oameni; a ta are marginea roz'); text(s, ['Sute de', 'oameni.', 'Un portal.'], 100, 210, 780, 70); body(s, ['Aruncă toată lumea.', 'A ta e una dintre ele.'], 106, 720, 720, 26)
s = slide(INK); pic(s, 'aproape-poza-ta.jpg', 0, 0, 1920, 'Poza ta, printre ale celorlalți'); b = s.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Emu(int(80 * U)), Emu(int(840 * U)), Emu(int(760 * U)), Emu(int(160 * U))); b.adjustments[0] = .5; b.fill.solid(); b.fill.fore_color.rgb = rgb(PINK); b.line.fill.background(); text(s, ['Asta e a ta'], 80, 866, 760, 50, align='c')
s = slide('3A1408'); pic(s, 'cuvant-tokyo.png', 0, 0, 1920, 'Tokyo, cu portalul în locul literei O'); body(s, ['Orice oraș'], 100, 900, 900, 40, PAPER)
s = slide(INK); text(s, ['Mai multe portaluri, tot festivalul'], 0, 170, 1920, 50, PAPER, 'c')
for i, (n, l) in enumerate((('inel-tokyo', 'Tokyo'), ('inel-sute-de-poze', 'Moment'), ('inel-oglinda-suc', 'Oglindă'), ('inel-golf', 'Golf'), ('inel-cosmos', 'Cosmos'))):
    ring(s, n, 216 + i * 372, 610, 345, l); text(s, [l], 216 + i * 372 - 180, 820, 360, 26, PAPER, 'c', font='Segoe UI Semibold')
s = slide(PAPER)
for i, (n, c, l) in enumerate((('inel-oglinda-tu', PAPER, 'Tu'), ('inel-oglinda-suc', 'FF6B3D', 'Tu, cu suc'), ('inel-oglinda-disco', '8F86F2', 'Tu, disco'))):
    b = s.shapes.add_shape(MSO_SHAPE.RECTANGLE, Emu(int(i * 640 * U)), 0, Emu(int(640 * U) + 1), p.slide_height); b.fill.solid(); b.fill.fore_color.rgb = rgb(c); b.line.fill.background(); ring(s, n, 320 + i * 640, 590, 560, 'Oglinda: ' + l); text(s, [l], i * 640, 915, 640, 34, align='c')
text(s, ['Portalul te îmbracă'], 0, 90, 1920, 66, align='c')
s = slide('DCD7FF'); ring(s, 'inel-oglinda-disco', 1400, 540, 960, 'Oglinda, în costum disco'); text(s, ['74%'], 100, 190, 800, 160); body(s, ['spun că au luat o decizie', 'de cumpărare după ce au', 'interacționat cu un brand', 'la un eveniment live'], 106, 560, 800, 25); src(s, 'AEG Global Partnerships, The Live Effect 2026, sondaj, 12.098 de adulți, SUA, UK, Franța, Germania')
s = slide('8FE3C4'); ring(s, 'inel-golf', 1400, 540, 960, 'Portalul de golf'); phone(s, 'telefon-golf', 690, 770, 560, 'Telefonul, folosit drept crosă', 24); text(s, ['Telefonul', 'e crosa.'], 100, 110, 800, 80)
s = slide(INK); pic(s, 'harta-nibiru.jpg', 0, 0, 1920, 'Harta 3D Nibiru'); shade(s); phone(s, 'telefon-harta', 1480, 540, 930, 'Harta din aplicație', 4); text(s, ['Tot Nibiru,', 'în buzunar.'], 100, 120, 1100, 80, PAPER)
s = slide(DEEP); text(s, ['Mai multe portaluri, tot festivalul'], 100, 90, 1780, 48, PAPER)
for i, n in enumerate(('inel-sute-de-poze', 'inel-tokyo', 'inel-oglinda-suc', 'inel-golf', 'inel-cosmos')): ring(s, n, 262 + i * 350, 430, 320, 'Portal')
for x, w, n, l, c in ((100, 700, '42.000', ['de vizitatori', 'pe zi, în medie'], PINK), (1180, 320, '74', ['de zile,', 'sezonul 2027'], PAPER)):
    text(s, [n], x, 690, w + 80, 100, c); body(s, l, x + w, 745, 420, 22, PAPER)
src(s, 'zilesinopti.ro, 1 septembrie 2026 (medie pe zi); nibiru.net (24 iunie – 5 septembrie 2027)', 'C9A3B5')
s = slide(PINK); pic(s, 'logo-pe-roz.png', 360, 130, 1200, 'Nibi'); text(s, ['Păstrează ce contează'], 0, 800, 1920, 50, align='c')
text(s, ['Foto: nibiru.net, beach-please.ro, PinkBeachPlanet, IonutDragu, Razvan Socol, Țetcu Mircea Rareș, A.G. / Wikimedia Commons (CC BY-SA). Filmări: Mixkit. Hartă: © OpenStreetMap contributors. Inelul fizic e o vizualizare; pereții cu sute de poze sunt simulați, iar brandurile din oglindă sunt inventate.'], 160, 985, 1600, 11, DEEP, 'c', font='Segoe UI', sp=1.0)
p.save(OUT); print('slides', len(p.slides))
