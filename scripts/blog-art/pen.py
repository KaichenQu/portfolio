"""Technical-pen line art with hatching and offset two-colour print, as stroked SVG paths."""

import math

import numpy as np
from shapely import affinity
from shapely.geometry import LineString, MultiLineString, Point, Polygon
from shapely.geometry import box as _box
from shapely.ops import linemerge, unary_union

M, H = 10, 5  # outline and hatch pens
OFF = (17, 15)  # how far the colour plates sit off the line work


def curve(pts, closed=False, n=14):
    P = [np.array(q, float) for q in pts]
    P = (
        [P[-1]] + P + [P[0], P[1]]
        if closed
        else [2 * P[0] - P[1]] + P + [2 * P[-1] - P[-2]]
    )
    out = []
    for i in range(1, len(P) - 2):
        a, b, c, d = P[i - 1 : i + 3]
        for t in np.linspace(0, 1, n, endpoint=False):
            out.append(
                tuple(
                    0.5
                    * (
                        (2 * b)
                        + (-a + c) * t
                        + (2 * a - 5 * b + 4 * c - d) * t * t
                        + (-a + 3 * b - 3 * c + d) * t**3
                    )
                )
            )
    if not closed:
        out.append(tuple(P[-2]))
    return out


def arc(cx, cy, r, a0=0, a1=360, ry=None, n=64):
    t = np.radians(np.linspace(a0, a1, n))
    return list(zip(cx + r * np.cos(t), cy + (ry or r) * np.sin(t)))


def rot(pts, deg, o):
    a = math.radians(deg)
    c, s = math.cos(a), math.sin(a)
    return [
        ((x - o[0]) * c - (y - o[1]) * s + o[0], (x - o[0]) * s + (y - o[1]) * c + o[1])
        for x, y in pts
    ]


def rect(x, y, w, h, r=0):
    if not r:
        return [(x, y), (x + w, y), (x + w, y + h), (x, y + h)]
    return [
        q
        for cx, cy, a in (
            (x + w - r, y + r, -90),
            (x + w - r, y + h - r, 0),
            (x + r, y + h - r, 90),
            (x + r, y + r, 180),
        )
        for q in arc(cx, cy, r, a, a + 90, n=8)
    ]


def P(cx, cy, r, d):
    return (cx + r * math.cos(math.radians(d)), cy + r * math.sin(math.radians(d)))


def band(pts, w):
    return LineString(pts).buffer(w / 2, cap_style="flat", join_style="round")


class Pen:
    def __init__(s):
        s.L = []
        s.dot = []
        s.ink = []
        s.hue = Polygon()
        s.duckfill = Polygon()

    # --- drawing order hides what is behind
    def clear(s, g):
        s.L = [(l.difference(g), w) for l, w in s.L]
        s.dot = [p for p in s.dot if not g.contains(p)]
        s.ink = [i.difference(g) for i in s.ink]
        s.duckfill = s.duckfill.difference(g)
        return s

    def line(s, *pts, w=M):
        s.L.append((LineString(pts), w))
        return s

    def cur(s, *pts, w=M):
        return s.line(*curve(pts), w=w)

    def hatch(s, g, ang=45, gap=25, w=H):
        c = g.centroid
        R = 1500
        ls = [LineString([(-R, y), (R, y)]) for y in np.arange(-R, R, gap)]
        ls = affinity.rotate(MultiLineString(ls), ang, origin=(0, 0))
        s.L.append((affinity.translate(ls, 500, 500).intersection(g), w))
        return s

    def dots(s, g, gap=30):
        x0, y0, x1, y1 = g.bounds
        g = g.buffer(-13)
        for j, y in enumerate(np.arange(y0, y1, gap * 0.8)):
            for x in np.arange(x0 + (j % 2) * gap / 2, x1, gap):
                if g.contains(Point(x, y)):
                    s.dot.append(Point(x, y))
        return s

    def shape(s, pts, shade=None, w=M, over=0, hide=True, gap=25, ang=45):
        """Closed outline. shade=(dx,dy) hatches the edge facing away; over lets corners overshoot."""
        g = pts if hasattr(pts, "geom_type") else Polygon(pts)
        g = g.buffer(0)
        if hide:
            s.clear(g)
        if shade:
            s.hatch(g.difference(affinity.translate(g, *shade)), ang, gap)
        c = list(g.exterior.coords)
        if over:
            for a, b in zip(c, c[1:]):
                a, b = np.array(a), np.array(b)
                d = np.hypot(*(b - a))
                if d < 1:
                    continue
                u = (b - a) / d * over
                s.line(tuple(a - u), tuple(b + u), w=w)
        else:
            s.line(*c, w=w)
        for r in g.interiors:
            s.line(*r.coords, w=w)
        return g

    def box(s, x, y, bw, bh, r=0, **k):
        return s.shape(rect(x, y, bw, bh, r), **{"over": 0 if r else 9, **k})

    def disc(s, cx, cy, r, ry=None, **k):
        return s.shape(arc(cx, cy, r, ry=ry), **k)

    def tube(s, pts, w, **k):
        return s.shape(band(pts, w), **k)

    def over(s, pts, w, at, r):
        """Repaint a stretch of tube on top, for a crossing."""
        b = band(pts, w)
        d = Point(at).buffer(r)
        s.clear(b.intersection(d))
        s.L.append((b.exterior.intersection(d), M))
        return s

    def solid(s, pts):
        g = Polygon(pts).buffer(0)
        s.clear(g)
        s.ink.append(g)
        return s

    def spot(s, x, y, r=11):
        s.ink.append(Point(x, y).buffer(r, 8))
        return s

    def block(s, pts):
        s.hue = s.hue.union(Polygon(pts).buffer(0))
        return s

    def floor(s, x0=60, x1=940, y=885):
        s.line((x0, y), (x1, y))
        s.line((x0 + 60, y + 26), (x0 + 260, y + 26), w=H)
        s.line((x1 - 330, y + 26), (x1 - 90, y + 26), w=H)
        return s

    # --- the duck, facing right, standing on (x, y)
    def duck(s, x, y, k=1.0, flip=False, tilt=0, wing=0, eye=True):
        f = -1 if flip else 1

        def T(p):
            return [(x + f * a * k, y + b * k) for a, b in rot(p, tilt, (0, 0))]

        body = Polygon(
            curve(
                [
                    (64, -150),
                    (128, -108),
                    (142, -52),
                    (92, -4),
                    (0, 4),
                    (-88, -4),
                    (-138, -58),
                    (-178, -140),
                    (-112, -118),
                    (-46, -108),
                    (2, -138),
                ],
                True,
            )
        ).buffer(0)
        head = Point(48, -204).buffer(74, 16)
        neck = Polygon([(-12, -150), (100, -150), (92, -110), (-8, -110)])
        b = body.union(head).union(neck).buffer(-8).buffer(16).buffer(-8)
        beak = (
            Polygon(
                curve(
                    [
                        (108, -236),
                        (140, -226),
                        (184, -218),
                        (190, -204),
                        (150, -186),
                        (110, -176),
                    ],
                    True,
                )
            )
            .buffer(0)
            .difference(head.buffer(4))
        )
        S = Polygon(T(b.exterior.coords)).buffer(0)
        K = Polygon(T(beak.exterior.coords)).buffer(0)
        s.clear(S.union(K))
        s.duckfill = s.duckfill.union(S)
        lower = b.difference(affinity.translate(b, -20, -34)).intersection(
            _box(-200, -118, 200, 20)
        )
        low = Polygon()
        for g in getattr(lower, "geoms", [lower]):
            low = low.union(Polygon(T(g.exterior.coords)).buffer(0))
        s.hatch(low, 45 * f, 23)
        s.line(*T(b.exterior.coords))
        s.line(*K.exterior.coords)
        s.line(*T([(120, -205), (182, -209)]), w=H)
        wg = rot(
            curve(
                [(34, -72), (-6, -98), (-70, -96), (-124, -84), (-84, -50), (-18, -36)],
                True,
            ),
            wing,
            (24, -72),
        )
        g = Polygon(T(wg)).buffer(0)
        s.clear(g)
        s.duckfill = s.duckfill.union(g)
        s.line(*g.exterior.coords)
        for a in ((-88, -72, -34, -64), (-62, -56, -22, -52)):
            s.line(*T(rot([a[:2], a[2:]], wing, (24, -72))), w=H)
        if eye:
            ((ex, ey),) = T([(74, -220)])
            s.spot(ex, ey, 12 * k**0.5)
        q = lambda a, b: T([(a, b)])[0]
        return dict(
            beak=q(186, -206),
            head=q(48, -278),
            wing=T(rot([(-124, -84)], wing, (24, -72)))[0],
            tail=q(-178, -140),
        )

    # --- output
    @staticmethod
    def _seq(c, close=False):
        c = np.round(np.array(c)).astype(int)
        d = [q for q in np.diff(c, axis=0) if q.any()]
        if not d:
            return ""
        if close:
            d = d[:-1]
        return (
            f"M{c[0][0]} {c[0][1]}"
            + "l"
            + " ".join(f"{a} {b}" for a, b in d).replace(" -", "-")
            + ("z" if close else "")
        )

    @classmethod
    def _area(cls, g):
        out = ""
        for p in getattr(g, "geoms", [g]):
            if p.geom_type == "Polygon" and p.area > 90:
                p = p.simplify(1.2)
                for r in [p.exterior, *p.interiors]:
                    out += cls._seq(r.coords, True)
        return out

    def _stroke(s, w):
        ls = []
        for g, v in s.L:
            if v == w:
                ls += [
                    q
                    for q in getattr(g, "geoms", [g])
                    if q.geom_type == "LineString" and q.length > 7
                ]
        m = linemerge(ls) if len(ls) > 1 else ls[0]
        return "".join(s._seq(q.simplify(1.1).coords) for q in getattr(m, "geoms", [m]))

    def svg(s):
        o = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000" id="art">'
        hue = s.hue.difference(s.duckfill)
        duck = affinity.translate(s.duckfill, *OFF)
        o += f'<g style="isolation:isolate"><path fill="var(--art-patch,var(--art-hue))" d="{s._area(hue)}"/>'
        o += f'<path fill="var(--blog-art-duck)" style="mix-blend-mode:multiply" d="{s._area(duck)}"/></g>'
        o += '<g fill="none" stroke="var(--blog-art-line)" stroke-linecap="round" stroke-linejoin="round">'
        o += f'<path stroke-width="{M}" d="{s._stroke(M)}"/><path stroke-width="{H}" d="{s._stroke(H)}"/>'
        if s.dot:
            d = ""
            px = py = 0
            for i, p in enumerate(s.dot):
                x, y = round(p.x), round(p.y)
                d += (
                    f"M{x} {y}h.1"
                    if not i
                    else f"m{x - px} {y - py}h.1".replace(" -", "-")
                )
                px, py = x + 0.1, y
                px = x
            o += f'<path stroke-width="9" d="{d}"/>'
        o += "</g>"
        ink = unary_union(s.ink) if s.ink else None
        if ink is not None:
            o += f'<path fill="var(--blog-art-line)" d="{s._area(ink)}"/>'
        return o + "</svg>\n"
