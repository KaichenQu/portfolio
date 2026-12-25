"""The 47 blog drawings. Run: set.py <outdir>"""
from pen import *
from pen import _box as box_

D = {}
def art(f): D[f.__name__] = f; return f
def tri(a, b, c): return [a, b, c]
def half(cx, cy, r, a): return arc(cx, cy, r, a, a+180)
def dia(cx, cy, r): return [(cx, cy-r), (cx+r, cy), (cx, cy+r), (cx-r, cy)]
def lines(s, x, y, ws, gap=52, a=0, o=(0, 0), w=H):
    for i, v in enumerate(ws): s.line(*rot([(x, y+i*gap), (x+v, y+i*gap)], a, o), w=w)
def tick(s, x, y, k=1, w=M): s.line((x-34*k, y), (x-8*k, y+28*k), (x+40*k, y-34*k), w=w)
def cross(s, x, y, k=1): s.line((x-26*k, y-26*k), (x+26*k, y+26*k)); s.line((x+26*k, y-26*k), (x-26*k, y+26*k))
def waves(s, y, x0=60, x1=940, n=9, h=16, w=M):
    d = (x1-x0)/n/2; s.cur(*[(x0+i*d, y+(h if i % 2 else -h)) for i in range(2*n+1)], w=w)
def rays(s, x, y, r, R, angles):
    for a in angles: s.line(P(x, y, r, a), P(x, y, R, a), w=H)
def lens_(s, x, y, r, deg, L):
    a, b = P(x, y, r+18, deg), P(x, y, r+70, deg); c = P(x, y, r+L, deg)
    s.tube([a, b], 34); s.tube([b, c], 62, shade=(-18, -14), gap=20)
    ring = Point(x, y).buffer(r+22, 24).difference(Point(x, y).buffer(r-8, 24)); s.shape(ring)

def padlock(s, x, y, w, h, tilt=0, lift=.36):
    o = (x, y+h/2); r = w*.31; top = y-h*lift
    sh = [(x-r, y+30), (x-r, top)] + arc(x, top, r, 180, 360, n=30) + [(x+r, y+30)]
    s.tube(rot(sh, tilt, o), 38, shade=(-12, 0), gap=18)
    s.shape(rot(rect(x-w/2, y, w, h, 26), tilt, o), shade=(-42, -36))
    s.line(*rot([(x-w/2+34, y+40), (x+w/2-34, y+40)], tilt, o), w=H)
    kx, ky = rot([(x, y+h*.52)], tilt, o)[0]
    s.disc(kx, ky, 38); s.solid(rot([(kx-9, ky), (kx+9, ky), (kx+15, ky+62), (kx-15, ky+62)], tilt, (kx, ky))); s.spot(kx, ky, 16)
    return rot(sh, tilt, o)

# --- the nine cases on the first screen
@art
def gate(s):
    s.block(rect(140, 200, 540, 540)); s.floor()
    for x in (120, 800): s.box(x, 330, 84, 555, shade=(-30, 0)); s.box(x-16, 288, 116, 44)
    for y in (440, 600, 760): s.box(204, y, 596, 46, shade=(0, -16), gap=20)
    s.shape(band([(215, 800), (790, 446)], 44), shade=(0, -14), gap=20)
    s.duck(310, 436, .92)
    s.disc(640, 640, 150, shade=(-34, -30)); s.disc(640, 640, 116)
    s.box(616, 452, 48, 40); s.box(600, 424, 80, 30, 10)
    for a in range(0, 360, 30): s.line(P(640, 640, 100, a), P(640, 640, 84 if a % 90 else 72, a), w=H)
    s.line((640, 640), P(640, 640, 78, -50)); s.line((640, 640), P(640, 640, 48, 100)); s.spot(640, 640, 13)

@art
def stages(s):
    s.block(tri((180, 885), (900, 885), (900, 200))); s.floor()
    for i in range(4): s.box(150+i*180, 765-i*110, 180, 120+i*110, shade=(-34, 0))
    for i in range(4):
        x, y = 240+i*180, 826-i*110; s.disc(x, y, 30)
        if i < 2: tick(s, x, y, .42, H)
    s.line((840, 435), (840, 150)); s.shape(curve([(846, 160), (900, 172), (950, 156), (950, 236), (900, 250), (846, 236)]), shade=(-16, -12), gap=18)
    s.duck(566, 541, .92, wing=22)

@art
def locks(s):
    s.block(arc(560, 440, 310)); s.floor()
    A = padlock(s, 305, 560, 280, 270, 28, lift=.6); B = padlock(s, 695, 560, 280, 270, -28, lift=.6)
    # the left shackle comes back over the right one at the lower crossing, so the two are linked
    x = LineString(A).intersection(LineString(B)); q = max(x.geoms, key=lambda q: q.y)
    s.over(A, 38, (q.x, q.y), 44)
    s.duck(490, 350, .9, wing=12)

@art
def crates(s):
    s.block(dia(590, 520, 330)); s.floor()
    for x, y in ((118, 625), (492, 625), (305, 365)):
        s.box(x, y, 340, 260)
        for z in (y, y+220): s.box(x, z, 340, 40, shade=(0, -12), gap=20)
        s.shape(band([(x+24, y+208), (x+316, y+52)], 34), shade=(-10, -8), gap=20)
    s.duck(460, 364, .92)
    s.cur((645, 385), (720, 400), (760, 470), w=H)
    o = (760, 470); s.shape(rot([(760, 440), (800, 480), (800, 590), (720, 590), (720, 480)], -14, o), shade=(-12, -10), gap=16)
    s.disc(762, 476, 9); lines(s, 740, 520, (42, 42, 26), 20, -14, o)

@art
def buoy(s):
    s.block(half(520, 600, 350, 180))
    ring = lambda a, b: Polygon(arc(490, 640, 380, a, b, ry=170)+arc(490, 620, 200, b, a, ry=62))
    stripes = lambda *A: [(s.shape(ring(a, a+26)), s.hatch(ring(a, a+26), -45, 13)) for a in A]
    s.shape(ring(180, 360)); stripes(257)
    s.duck(470, 700, 1.4)
    s.shape(ring(0, 180), shade=(-10, -30)); stripes(-13, 77, 167)
    s.cur((822, 560), (930, 520), (900, 420), (840, 360), (900, 270), (880, 180))
    s.clear(box_(0, 770, 1000, 1000))
    for i, y in enumerate((778, 830, 882)): waves(s, y, 60+i*70, 940-i*70, 9-i, 12, H if i else M)

@art
def desk(s):
    s.block(rect(200, 150, 620, 400)); s.floor()
    for x, y in ((190, 190), (510, 190), (190, 400), (510, 400)):
        s.box(x, y, 300, 192, 12, shade=(-14, -12), gap=20); s.box(x+20, y+18, 260, 146, 4)
    lines(s, 236, 244, (120, 170, 90), 34); lines(s, 556, 244, (170, 90, 140), 34)
    lines(s, 236, 454, (90, 150, 120), 34); tick(s, 640, 484)
    s.box(484, 592, 40, 60); s.box(80, 652, 840, 44, shade=(0, -16))
    for x in (120, 830): s.box(x, 696, 50, 189, shade=(-18, 0))
    s.duck(690, 652, .82, flip=True); s.box(250, 628, 230, 24, 8)

@art
def lens(s):
    s.block(arc(400, 400, 290)); s.floor()
    s.box(130, 170, 620, 500, 18, shade=(-20, -18)); s.line((130, 240), (750, 240))
    for i in range(3): s.disc(176+i*42, 206, 12, w=H)
    s.box(170, 280, 200, 150, 6, w=H); lines(s, 410, 300, (280, 230, 260), 44); lines(s, 170, 480, (200, 160, 190, 120), 40)
    s.clear(Point(560, 470).buffer(150)); tick(s, 560, 474, 1.9)
    s.dots(Point(560, 470).buffer(140).difference(Point(530, 440).buffer(128)), 24)
    lens_(s, 560, 470, 150, 48, 380)
    s.duck(560, 884, .98, wing=-26)

@art
def redact(s):
    s.block(rect(280, 110, 460, 520)); s.floor()
    s.shape([(200, 150), (600, 150), (700, 250), (700, 885), (200, 885)], shade=(-22, -18)); s.shape([(600, 150), (700, 250), (600, 250)])
    for i, (a, b) in enumerate(((260, 520), (260, 640), (260, 640), (260, 640), (260, 600), (260, 640))): s.line((a, 240+i*78), (b, 240+i*78), w=H)
    for x, y, w in ((260, 300, 210), (420, 456, 220), (260, 612, 150)): s.solid(rect(x, y-24, w, 48))
    s.duck(800, 884, 1.0, flip=True, wing=-20)
    s.shape(rot(rect(480, 648, 170, 46, 10), 16, (610, 676)), shade=(0, -14), gap=18); s.shape(rot(rect(446, 656, 36, 30), 16, (610, 676))); s.solid(rot([(446, 660), (446, 684), (420, 676)], 16, (610, 676)))

@art
def rope(s):
    s.block(rect(420, 130, 360, 360)); s.box(160, 90, 740, 44, shade=(0, -16)); s.floor()
    def twist(pts, w=34):
        g = s.tube(pts, w); L = LineString(pts)
        for d in np.arange(16, L.length-10, 26):
            a, b = L.interpolate(d), L.interpolate(d+16); n = np.array([b.y-a.y, a.x-b.x])/max(1, a.distance(b))*w/2
            s.line((a.x+n[0], a.y+n[1]), (b.x-n[0], b.y-n[1]), w=H)
    twist([(620, 134), (620, 400)])
    k = curve([(620, 390), (520, 450), (560, 560), (690, 540), (700, 430), (600, 420), (540, 520), (620, 610), (720, 570)])
    twist(k)
    twist(curve([(620, 400), (690, 470), (610, 540), (520, 610), (430, 660)]))
    for a in (-28, 0, 26): s.cur((726, 566), (770, 566+a*.6), (806, 570+a*1.6), w=H)
    s.duck(250, 884, 1.05, tilt=-6)

# --- the rest
@art
def book(s):
    s.block(half(500, 640, 340, 180)); s.floor()
    for f in (1, -1):
        X = lambda x: 500+f*x
        s.shape([(X(0), 700)]+[(X(a), b) for a, b in curve([(0, 700), (130, 640), (270, 640), (400, 680)])]+[(X(400), 860)]+[(X(a), b) for a, b in curve([(400, 860), (270, 820), (130, 820), (0, 880)])], shade=(-f*20, -18))
        for i in range(3): s.cur(*[(X(a), b+i*42) for a, b in ((60, 710), (150, 684), (260, 682), (340, 700))], w=H)
    s.duck(470, 672, 1.35, wing=18)

@art
def branch(s):
    s.block(arc(430, 420, 300))
    s.tube(curve([(300, 700), (360, 600), (520, 560), (860, 560)]), 36, shade=(0, -12), gap=20)
    s.tube(curve([(300, 330), (350, 260), (480, 230), (650, 230)]), 30, shade=(0, -10), gap=20)
    s.tube([(300, 930), (300, 80)], 40, shade=(-14, 0), gap=20)
    for x, y, r in ((300, 800, 46), (300, 450, 46), (300, 130, 46), (650, 230, 46), (870, 560, 46)): s.disc(x, y, r, shade=(-16, -14), gap=18)
    s.duck(620, 542, 1.0)

@art
def browser(s):
    s.block(rect(260, 330, 600, 420)); s.floor()
    s.duck(420, 316, 1.0, wing=16)
    s.box(120, 300, 760, 500, 22, shade=(-22, -20)); s.line((120, 380), (880, 380))
    for i in range(3): s.disc(170+i*48, 340, 14, w=H)
    s.box(330, 322, 500, 36, 16, w=H)
    s.box(170, 430, 300, 200, 8, w=H); s.line((170, 600), (270, 510), (340, 570), (390, 530), (470, 600), w=H); s.disc(400, 480, 20, w=H)
    lines(s, 520, 446, (300, 240, 280, 160), 50); s.box(170, 670, 170, 60, 14)
    for x in (300, 700): s.line((x, 800), (x-30, 885)); s.line((x, 800), (x+30, 885))

@art
def bug(s):
    s.block(half(620, 800, 280, 180)); s.floor()
    for x, d in ((520, -50), (640, 0), (760, 50)): s.line((x, 760), (x+d, 810), (x+d*1.5, 885))
    s.disc(840, 700, 74, shade=(-18, -16), gap=20)
    g = s.shape(arc(640, 760, 210, 180, 360, ry=250)+[(850, 790), (430, 790)], shade=(-46, 40))
    s.cur((640, 512), (610, 640), (600, 788))
    for x, y, r in ((540, 640, 28), (510, 730, 20), (690, 600, 28), (720, 710, 32)): s.disc(x, y, r); s.dots(Point(x, y).buffer(r+6), 18)
    s.spot(866, 680, 11); s.cur((860, 632), (880, 570), (930, 550)); s.cur((820, 630), (820, 560), (856, 520))
    s.duck(230, 884, 1.05)

@art
def bulb(s):
    s.block(rect(300, 110, 400, 400)); s.floor()
    s.shape(curve([(560, 130), (736, 208), (780, 370), (700, 520), (656, 640), (464, 640), (420, 520), (340, 370), (384, 208)], True), shade=(-34, -20))
    s.cur((512, 636), (500, 500), (460, 410), (508, 384), (530, 440), (560, 384), (590, 440), (612, 384), (660, 410), (620, 500), (608, 636), w=H)
    for i, y in enumerate((640, 690, 740)): s.box(464+i*8, y, 192-i*16, 50, 20, shade=(-40, 0), gap=20)
    s.solid([(504, 792), (616, 792), (590, 830), (530, 830)]); s.line((560, 830), (560, 885))
    rays(s, 560, 370, 280, 340, (195, 230, 310, 345))
    s.duck(270, 884, 1.0, wing=20)

@art
def cards(s):
    s.block(arc(470, 480, 300)); s.floor()
    for x, y, a in ((430, 250, -14), (480, 262, -2), (540, 290, 11)):
        o = (x+150, y+280); s.shape(rot(rect(x, y, 330, 440, 24), a, o), shade=(-22, -14), gap=22)
        lines(s, x+40, y+130, (250, 210, 230, 150), 56, a, o); s.line(*rot([(x+40, y+66), (x+190, y+66)], a, o))
    s.duck(300, 884, 1.15, wing=-24)

@art
def chest(s):
    s.block(arc(540, 420, 280)); s.floor()
    s.shape([(200, 540), (240, 300)]+arc(500, 300, 260, 180, 360, ry=110)+[(760, 300), (800, 540)], shade=(-24, 0))
    s.shape([(236, 540), (268, 330)]+arc(500, 330, 232, 180, 360, ry=70)+[(732, 330), (764, 540)]); s.hatch(Polygon([(236, 540), (262, 370), (738, 370), (764, 540)]), 45, 34)
    s.duck(480, 660, 1.25)
    s.box(180, 560, 640, 325, shade=(-30, -26)); s.box(180, 560, 640, 54, shade=(0, -16), gap=20)
    for x in (260, 690): s.box(x, 560, 50, 325)
    s.box(450, 590, 100, 110, 12); s.spot(500, 634, 14); s.line((500, 634), (500, 670))

@art
def clock(s):
    s.block(rect(200, 330, 430, 430)); s.floor()
    for f in (1, -1): s.line((500+f*160, 800), (500+f*230, 885)); s.shape(rot(arc(500+f*170, 330, 96, 180, 360, ry=84)+[(500+f*266, 330)], f*38, (500+f*170, 330)), shade=(-20, 0), gap=20)
    s.disc(500, 590, 280, shade=(-44, -38)); s.disc(500, 590, 226)
    for a in range(0, 360, 30): s.line(P(500, 590, 204, a), P(500, 590, 180 if a % 90 else 160, a), w=M if a % 90 == 0 else H)
    s.line((500, 590), (500, 430)); s.line((500, 590), P(500, 590, 110, 30)); s.spot(500, 590, 16)
    s.duck(480, 314, .92)

@art
def cloud(s):
    s.block(half(520, 640, 330, 180))
    b = unary_union([Point(x, y).buffer(r, 24) for x, y, r in ((290, 590, 120), (440, 500, 160), (620, 520, 150), (750, 600, 110))]+[Polygon(rect(290, 560, 460, 150))])
    s.shape(b, shade=(-26, -34))
    for x, y in ((300, 770), (420, 800), (540, 770), (660, 800), (760, 770)): s.line((x, y), (x-36, y+100), w=M if y == 770 else H)
    s.duck(450, 362, 1.0, wing=20)

@art
def compass(s):
    s.block(tri((520, 200), (900, 860), (140, 860))); s.floor()
    s.disc(520, 590, 294, shade=(-44, -38)); s.disc(520, 590, 238)
    for a in range(0, 360, 15): s.line(P(520, 590, 222, a), P(520, 590, 206 if a % 45 else 186, a), w=H)
    n, m = P(520, 590, 180, -52), P(520, 590, 180, 128); u, v = P(520, 590, 42, 38), P(520, 590, 42, 218)
    s.shape([n, u, m, v]); s.solid([n, u, v]); s.disc(520, 590, 18)
    s.duck(500, 300, .95)

@art
def container(s):
    s.block(arc(480, 330, 270)); s.floor()
    s.line((500, 60), (500, 150)); s.disc(500, 178, 28); s.line((480, 200), (170, 480)); s.line((520, 200), (830, 480))
    s.box(130, 480, 740, 300, shade=(0, -30))
    for x in range(180, 640, 50): s.line((x, 510), (x, 720), w=H)
    s.box(670, 510, 170, 240); s.line((755, 510), (755, 750)); s.line((726, 620), (726, 660)); s.line((784, 620), (784, 660))
    s.duck(480, 476, .98)
    s.line((300, 840), (700, 840), w=H)

@art
def database(s):
    s.block(rect(360, 360, 460, 460)); s.floor()
    g = Polygon(arc(500, 800, 280, 0, 180, ry=84)+arc(500, 400, 280, 180, 360, ry=84)); s.shape(g, shade=(-46, 0))
    for y in (530, 665): s.line(*arc(500, y, 280, 0, 180, ry=84)); s.spot(300, y+20, 11); s.spot(344, y+32, 11)
    s.spot(300, 820, 11); s.spot(344, 832, 11)
    s.disc(500, 400, 280, 84); s.line(*arc(500, 400, 236, 20, 160, ry=62), w=H)
    s.duck(490, 420, 1.15)

@art
def document(s):
    s.block(rect(180, 230, 400, 540)); s.floor()
    s.duck(690, 884, 1.35, flip=False)
    s.shape([(220, 130), (560, 130), (670, 240), (670, 885), (220, 885)], shade=(-24, -20)); s.shape([(560, 130), (670, 240), (560, 240)], shade=(-14, 10), gap=18)
    s.line((280, 230), (470, 230)); lines(s, 280, 310, (330, 290, 330, 210), 54); s.box(280, 540, 150, 130, 0, w=H); lines(s, 460, 556, (150, 120, 150), 48); lines(s, 280, 730, (330, 270), 54)

@art
def funnel(s):
    s.block(tri((160, 260), (880, 260), (520, 800))); s.floor()
    s.disc(500, 330, 340, 80, shade=None)
    s.duck(480, 372, 1.15)
    s.shape(arc(500, 330, 340, 180, 0, ry=80)+[(560, 640), (560, 760), (440, 790), (440, 640)], shade=(-46, 0))
    for x, y, r in ((500, 836, 18), (470, 862, 12), (536, 866, 12)): s.disc(x, y, r)
    for x, y in ((180, 190), (250, 130), (780, 150), (850, 210)): s.disc(x, y, 18, shade=(-8, -8), gap=12)

@art
def gauge(s):
    s.block(half(500, 740, 330, 180)); s.floor()
    s.shape(arc(500, 740, 380, 180, 360)+[(880, 810), (120, 810)], shade=(-30, -26)); s.line(*arc(500, 740, 310, 180, 360))
    for a in range(180, 361, 18): s.line(P(500, 740, 292, a), P(500, 740, 262 if a % 36 else 236, a), w=H)
    z = Polygon(arc(500, 740, 310, 310, 360)+arc(500, 740, 262, 360, 310)); s.hatch(z, -45, 16)
    s.shape([P(500, 740, 20, 210), P(500, 740, 250, 304), P(500, 740, 20, 30)]); s.disc(500, 740, 36); s.spot(500, 740, 12)
    s.duck(410, 806, .9); s.line((180, 810), (180, 885)); s.line((820, 810), (820, 885))

@art
def hook(s):
    s.block(dia(560, 560, 310))
    s.line((560, 40), (560, 150)); s.box(480, 150, 160, 90, 20, shade=(-24, -20)); s.box(526, 240, 68, 60)
    c = curve([(560, 300), (566, 380), (690, 500), (740, 640), (660, 800), (490, 860), (320, 790), (262, 640), (290, 540)], n=20)
    n = len(c); L, R = [], []
    for i in range(1, n-1):
        d = np.array(c[i+1])-np.array(c[i-1]); d = np.array([d[1], -d[0]])/np.hypot(*d); f = i/n
        w = 34+14*math.sin(math.pi*min(1, f*1.3)) if f < .8 else 34*(1-f)/.2
        L.append(tuple(np.array(c[i])+d*w)); R.append(tuple(np.array(c[i])-d*w))
    s.shape(L+[c[-1]]+R[::-1], shade=(-22, -20))
    s.duck(500, 812, 1.0, wing=16)

@art
def hourglass(s):
    s.block(rect(330, 380, 440, 440)); s.floor()
    s.box(270, 800, 460, 60, 14, shade=(0, -20)); s.box(270, 300, 460, 60, 14, shade=(0, -20))
    for x in (310, 690): s.line((x, 360), (x, 800))
    g = Polygon(curve([(360, 362), (380, 480), (486, 580), (380, 680), (360, 798)])+curve([(640, 798), (620, 680), (514, 580), (620, 480), (640, 362)])); s.shape(g)
    s.dots(g.intersection(box_(0, 440, 1000, 580)), 26); s.dots(g.intersection(Polygon([(340, 800), (500, 690), (660, 800)])), 26)
    s.line((500, 580), (500, 700), w=H); s.line((386, 480), (614, 480), w=H)
    s.duck(490, 298, .92)

@art
def key(s):
    s.block(arc(690, 560, 250)); s.floor()
    g = Point(760, 740).buffer(144, 24).union(Polygon(rect(110, 706, 560, 68))).union(Polygon(rect(150, 740, 64, 136))).union(Polygon(rect(262, 740, 64, 100))).difference(Point(780, 740).buffer(68, 24))
    s.shape(g, shade=(-24, -22), gap=22); s.line((150, 740), (590, 740), w=H)
    s.duck(390, 704, 1.25); rays(s, 780, 740, 180, 230, (-100, -70, -40, -10))

@art
def ladder(s):
    s.block(rect(520, 300, 380, 585)); s.floor()
    s.box(600, 400, 300, 485, shade=(-40, 0))
    a, b = [(260, 885), (560, 260)], [(420, 885), (720, 260)]
    for t in np.linspace(.1, .92, 7):
        p, q = [np.array(l[0])+(np.array(l[1])-np.array(l[0]))*t for l in (a, b)]; s.tube([tuple(p), tuple(q)], 26)
    s.tube(a, 32, shade=(-10, 0), gap=18); s.tube(b, 32, shade=(-10, 0), gap=18)
    s.duck(790, 396, .82, flip=True)

@art
def layers(s):
    s.block(rect(320, 420, 420, 420)); s.floor()
    for i, y in enumerate((740, 610, 480)):
        top = [(500, y-130), (860, y), (500, y+130), (140, y)]
        s.shape([(140, y), (500, y+130), (860, y), (860, y+36), (500, y+166), (140, y+36)] if i < 3 else top, shade=None)
        s.hatch(Polygon([(500, y+130), (860, y), (860, y+36), (500, y+166)]), 90, 20); s.shape(top); s.line((500, y+130), (500, y+166))
        if i == 1: s.dots(Polygon(top).buffer(-20).difference(Polygon([(500, 350), (860, 480), (500, 646), (140, 480)])), 28)
    s.duck(480, 500, 1.15)

@art
def letter(s):
    s.block(rect(420, 260, 440, 440)); s.floor()
    o = (640, 560); q = lambda p: rot(p, -7, o)
    s.shape(q(rect(420, 410, 470, 310)), shade=(-26, -22)); s.line(*q([(420, 720), (600, 560)]), w=H); s.line(*q([(890, 720), (710, 560)]), w=H)
    s.shape(q([(420, 410), (655, 600), (890, 410)])); s.disc(*q([(655, 590)])[0], 34, shade=(-12, -10), gap=14)
    s.duck(270, 884, 1.2, wing=-16)

@art
def lock(s):
    s.block(dia(500, 520, 340)); s.floor()
    padlock(s, 540, 540, 420, 344); s.duck(560, 372, .95, wing=14)

@art
def loupe(s):
    s.block(arc(610, 380, 270)); s.floor()
    s.duck(330, 884, 1.3)
    x, y, r = 600, 460, 220
    s.clear(Point(x, y).buffer(r)); clip = Point(x, y).buffer(r)
    # the duck's face, enlarged by the glass
    t = Pen(); t.duck(480, 950, 2.25); keep = lambda g: g.intersection(clip)
    s.L += [(keep(l), w) for l, w in t.L]; s.ink += [keep(i) for i in t.ink]; s.duckfill = s.duckfill.difference(clip).union(keep(t.duckfill))
    lens_(s, x, y, r, 58, 290)

@art
def map(s):
    s.block(arc(430, 470, 270)); s.floor()
    X = (110, 305, 500, 695, 890)
    for i in range(4):
        u, v = (0, 50) if i % 2 == 0 else (50, 0); g = s.shape([(X[i], 480+u), (X[i+1], 480+v), (X[i+1], 830+v), (X[i], 830+u)])
        if i % 2: s.hatch(g.intersection(box_(X[i], 0, X[i]+44, 1000)), 45, 24)
    s.cur((150, 780), (260, 700), (360, 760), (460, 660), (600, 720), (700, 640), w=H)
    for i in range(5): s.line((720+i*28, 640-i*10), (736+i*28, 634-i*10))
    s.shape(curve([(850, 590), (780, 470), (790, 390), (850, 356), (910, 390), (920, 470)], True), shade=(-18, -10), gap=18); s.disc(850, 436, 26)
    s.duck(400, 640, 1.2)

@art
def network(s):
    s.block(tri((500, 140), (900, 820), (120, 820)))
    N = [(500, 640), (180, 400), (820, 380), (200, 800), (800, 820), (500, 880)]
    for q in N[1:]: s.line(N[0], q)
    s.line(N[1], N[3], w=H); s.line(N[2], N[4], w=H); s.line(N[3], N[5], w=H); s.line(N[5], N[4], w=H)
    for i, (x, y) in enumerate(N[1:]): s.disc(x, y, 62 if i % 2 else 78, shade=(-22, -18), gap=20)
    s.disc(500, 640, 130, shade=(-34, -30)); s.disc(500, 640, 88)
    s.duck(490, 518, 1.2)

@art
def pipeline(s):
    s.block(rect(180, 420, 380, 380)); s.floor()
    s.tube([(60, 760), (380, 760), (380, 560), (680, 560), (680, 760), (940, 760)], 120, shade=(-20, -30))
    for x, y, w, h in ((150, 684, 44, 152), (304, 636, 152, 44), (600, 484, 44, 152), (604, 640, 152, 44), (800, 684, 44, 152)): s.box(x, y, w, h, 8, shade=(-12, -10), gap=18)
    s.box(480, 440, 50, 58); s.box(396, 408, 218, 34, 16, shade=(-14, -8), gap=18)
    s.duck(490, 406, 1.0); s.line((240, 836), (240, 885)); s.line((740, 836), (740, 885))

@art
def plug(s):
    s.block(rect(560, 240, 330, 520)); s.floor()
    s.box(720, 330, 190, 380, 24, shade=(-26, -22)); s.disc(810, 520, 84, w=M); s.spot(810, 482, 13); s.spot(810, 558, 13)
    s.box(596, 470, 74, 24, 6); s.box(596, 546, 74, 24, 6); s.shape([(596, 430), (596, 612), (500, 590), (460, 548), (460, 494), (500, 452)], shade=(-20, -18), gap=20)
    s.tube(curve([(462, 521), (380, 530), (330, 610), (400, 690), (520, 740), (500, 830), (400, 868)]), 26)
    s.duck(200, 884, 1.05, wing=14)

@art
def puzzle(s):
    s.block(rect(420, 380, 440, 440)); s.floor()
    def piece(x, y, a, r=0, t=0):
        g = Polygon(rect(x, y, a, a)); k = a*.15
        if r: c = Point(x+a+k*.7*r, y+a/2).buffer(k, 16); g = g.union(c) if r > 0 else g.difference(c)
        if t: c = Point(x+a/2, y-k*.7*t).buffer(k, 16); g = g.union(c) if t > 0 else g.difference(c)
        return g
    s.shape(piece(660, 645, 240, 0, 1), shade=(-26, -22)); s.shape(piece(420, 645, 240, 1, -1), shade=(-26, -22))
    s.shape(affinity.rotate(piece(640, 330, 240, 0, 1), 12), shade=(-26, -22))
    s.duck(250, 884, 1.05)
    s.cur((560, 330), (540, 400), (560, 470), w=H); s.cur((528, 350), (512, 400), (528, 450), w=H)

@art
def queue(s):
    s.block(rect(330, 330, 480, 330)); s.floor()
    s.shape([(180, 470), (820, 470)]+arc(820, 590, 56, -90, 90, ry=120)+[(180, 710)]+arc(180, 590, 56, 90, 270, ry=120)[::1], shade=(0, -40))
    for x in (330, 490, 650): s.disc(x, 584, 72, shade=(-26, -22), gap=20)
    g = Polygon(arc(180, 590, 56, ry=120)); s.shape(g); s.hatch(g.difference(affinity.translate(g, 24, 0)), 45, 18)
    for x in (260, 740): s.line((x, 710), (x-50, 885)); s.line((x, 710), (x+50, 885)); s.line((x-28, 808), (x+28, 808), w=H)
    s.duck(400, 470, .98, tilt=10); s.disc(90, 860, 24)

@art
def robotarm(s):
    s.block(arc(420, 380, 270)); s.floor()
    s.box(110, 800, 300, 85, 10, shade=(-24, -20)); s.shape([(190, 800), (220, 690), (300, 690), (330, 800)], shade=(-18, 0))
    s.tube([(260, 680), (330, 330)], 74, shade=(-26, 0)); s.tube([(330, 330), (680, 250)], 60, shade=(0, -20))
    for x, y, r in ((260, 680, 62), (330, 330, 62), (680, 250, 50)): s.disc(x, y, r, shade=(-18, -16), gap=18); s.disc(x, y, r*.4)
    s.box(656, 300, 48, 60)
    s.duck(680, 690, 1.05)
    s.tube([(680, 372), (600, 390), (590, 470)], 26); s.tube([(680, 372), (790, 390), (806, 470)], 26); s.line((520, 760), (830, 760), w=H)

@art
def scales(s):
    s.block(tri((500, 160), (840, 885), (160, 885))); s.floor()
    s.box(340, 840, 320, 45, 10, shade=(0, -16)); s.box(482, 220, 36, 620, shade=(-14, 0))
    A, B = (210, 330), (790, 210); s.tube([A, B], 28); s.disc(500, 270, 36, shade=(-12, -10), gap=16); s.spot(500, 270, 10)
    for (x, y), h in ((A, 300), (B, 250)):
        s.line((x, y), (x-130, y+h), w=H); s.line((x, y), (x+130, y+h), w=H); s.disc(x, y, 14)
        s.shape(arc(x, y+h, 160, 0, 180, ry=70), shade=(-30, -14))
    s.duck(204, 628, .88); s.box(720, 360, 90, 98, 8, shade=(-20, -16), gap=20); s.box(748, 336, 34, 24)

@art
def shield(s):
    s.block(rect(260, 150, 430, 430)); s.floor()
    g = Polygon(curve([(560, 130), (700, 190), (850, 200)])+curve([(850, 200), (850, 470), (770, 680), (560, 830)])+curve([(560, 830), (350, 680), (270, 470), (270, 200)])+curve([(270, 200), (420, 190), (560, 130)]))
    s.shape(g, shade=(-36, -30)); s.shape(g.buffer(-50)); tick(s, 580, 430, 2.6)
    s.duck(290, 884, 1.12, wing=-16)

@art
def signpost(s):
    s.block(arc(520, 460, 290)); s.floor()
    s.box(474, 350, 52, 535, shade=(-18, 0))
    s.shape([(500, 370), (820, 370), (890, 430), (820, 490), (280, 490), (280, 370)], shade=(0, -20)); s.line((350, 430), (700, 430), w=H)
    s.shape([(180, 590), (250, 530), (690, 530), (690, 650), (250, 650)], shade=(0, -20)); s.line((300, 590), (600, 590), w=H)
    s.cur((560, 885), (570, 840), (600, 816), w=H); s.cur((566, 885), (596, 850), (640, 846), w=H)
    s.duck(490, 366, 1.0)

@art
def spanner(s):
    s.block(tri((170, 830), (880, 830), (525, 190))); s.floor(); o = (600, 520)
    jaw = Point(600, 250).buffer(132, 24).difference(Polygon([(548, 60), (652, 60), (652, 262), (600, 292), (548, 262)]))
    g = jaw.union(Polygon(rect(556, 330, 88, 440))).union(Point(600, 800).buffer(96, 24)).buffer(-14).buffer(28).buffer(-14)
    s.shape(affinity.rotate(g, 32, origin=o), shade=(-26, -6), gap=22); s.line(*rot([(600, 420), (600, 690)], 32, o), w=H)
    s.duck(330, 884, 1.12, wing=-30)

@art
def telescope(s):
    s.block(half(600, 560, 300, 180)); s.floor()
    o = (560, 520); q = lambda p: rot(p, -22, o)
    for x in (430, 560, 690): s.line((560, 560), (x, 885))
    s.line((486, 746), (634, 746), w=H)
    s.shape(q(rect(390, 480, 130, 80)), shade=(0, -24), gap=20); s.shape(q(rect(510, 464, 200, 112)), shade=(0, -32), gap=20); s.shape(q(rect(700, 444, 170, 152)), shade=(0, -42), gap=20)
    s.shape(q(rect(862, 430, 34, 180))); s.disc(560, 560, 26)
    s.box(70, 806, 260, 79, shade=(-20, -16), gap=20); s.duck(204, 804, 1.05, wing=14)
    for x, y, r in ((880, 130, 26), (300, 220, 18), (520, 140, 14)): s.line((x-r, y), (x+r, y), w=H); s.line((x, y-r), (x, y+r), w=H)

@art
def terminal(s):
    s.block(rect(300, 260, 520, 420)); s.floor()
    s.box(150, 330, 700, 440, 26, shade=(-22, -20)); s.box(190, 370, 620, 350, 10)
    s.line((250, 440), (306, 490), (250, 540)); s.line((340, 544), (450, 544)); lines(s, 250, 610, (300, 200), 50); s.solid(rect(480, 594, 24, 36))
    s.box(450, 770, 100, 70, shade=(-20, 0)); s.box(340, 840, 320, 45, 10, shade=(0, -14))
    s.duck(500, 326, 1.02)

@art
def testtube(s):
    s.block(arc(560, 600, 270)); s.floor()
    g = Polygon([(220, 260), (220, 800)]+arc(300, 805, 80, 180, 90, n=9)+arc(700, 805, 80, 90, 0, n=9)+[(780, 260)]); s.shape(g, shade=(-28, 0))
    s.duck(470, 700, 1.25)
    w = Polygon([(220, 660), (220, 800)]+arc(300, 805, 80, 180, 90, n=9)+arc(700, 805, 80, 90, 0, n=9)+[(780, 660)]).buffer(-4)
    s.clear(w); s.dots(w, 40); waves(s, 660, 226, 774, 6, 9)
    for i in range(4): s.line((700, 380+i*70), (770, 380+i*70), w=M if i % 2 else H)
    s.box(196, 236, 608, 32, 14); s.disc(600, 750, 22); s.disc(400, 780, 16); s.disc(560, 800, 12)

@art
def toggle(s):
    s.block(rect(200, 420, 420, 420)); s.floor()
    s.box(130, 560, 740, 280, 140, shade=(-24, -30)); s.box(170, 600, 660, 200, 100); s.dots(Polygon(rect(200, 620, 300, 160, 80)), 32)
    s.disc(720, 700, 116, shade=(-32, -28)); s.disc(720, 700, 62, w=H)
    s.duck(486, 794, .9)

if __name__ == "__main__":
    import sys, pathlib
    out = pathlib.Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True); tot = 0
    for k, f in D.items():
        p = Pen(); f(p); t = p.svg(); (out/f"{k}.svg").write_text(t); tot += len(t)
    print(len(D), "drawings", tot, "bytes")
