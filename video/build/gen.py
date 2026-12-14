"""Writes index.html and compositions/*.html for the 45-second QTIQuiz Creator film (see ../qtiquiz-45s/SPEC.md),
in either cut, cut to assets/music/track.mp3.

    python3 video/build/gen.py wide     -> video/qtiquiz-45s       1920 x 1080, captures 1280 x 720 at 2x
    python3 video/build/gen.py tall     -> video/qtiquiz-45s-tall  1080 x 1920, captures 540 x 960 at 2x (side-panel width)

Every screen shown is a capture made by video/capture/capture.spec.ts from the built extension, shown full frame.
Positions below are in the page the captures were taken from (page px); S() turns them into film pixels.
"""
import json
import os
import sys

CUT = sys.argv[1] if len(sys.argv) > 1 else "wide"
TALL = CUT == "tall"
ROOT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "qtiquiz-45s-tall" if TALL else "qtiquiz-45s")
W, H = (1080, 1920) if TALL else (1920, 1080)
PW, PH = (540, 960) if TALL else (1280, 720)  # the page the captures were taken from
K = W / PW  # page px -> film px

GROUND, INK, GREY, ACCENT, MARK = "#f4f3fb", "#16142a", "#6f6c82", "#534ab7", "#ffd166"
R = json.load(open(os.path.join(ROOT, "build/rects.json")))


def S(*v):
    return [round(x * K, 1) for x in v]


def center(name, dx=0.5, dy=0.5):
    x, y, w, h = R[name]
    return S(x + w * dx, y + h * dy)


# The cursor's way in: from off the right edge, low.
ENTER = [W + 60, H * 0.82]

if TALL:
    PLATE_CSS = f"""
.plate {{ position: absolute; left: 72px; right: 72px; top: 190px; padding: 26px 34px 30px 30px; background: #fff;
  border-radius: 18px; border-left: 10px solid {ACCENT}; box-shadow: 0 24px 60px -18px rgba(22,20,42,.45), 0 0 0 1px rgba(22,20,42,.06); opacity: 0; }}
.plate.low {{ top: auto; bottom: 640px; }}
.plate .k {{ font: 700 34px/1.2 Inter, sans-serif; color: {ACCENT}; letter-spacing: .01em; }}
.plate .t {{ margin-top: 8px; font: 900 64px/1.06 Inter, sans-serif; color: {INK}; letter-spacing: -.02em; }}
"""
else:
    PLATE_CSS = f"""
.plate {{ position: absolute; left: 192px; bottom: 120px; max-width: 1280px; padding: 24px 36px 28px 32px; background: #fff;
  border-radius: 18px; border-left: 10px solid {ACCENT}; box-shadow: 0 24px 60px -18px rgba(22,20,42,.45), 0 0 0 1px rgba(22,20,42,.06); opacity: 0; }}
.plate.top {{ top: 120px; bottom: auto; }}
.plate.right {{ left: auto; right: 150px; }}
.plate.side {{ left: 40px; top: 330px; bottom: auto; max-width: 340px; padding: 22px 26px 26px 24px; }}
.plate.side .t {{ white-space: normal; font-size: 52px; }}
.plate .k {{ font: 700 30px/1.2 Inter, sans-serif; color: {ACCENT}; letter-spacing: .01em; }}
.plate .t {{ margin-top: 6px; font: 900 60px/1.05 Inter, sans-serif; color: {INK}; letter-spacing: -.02em; white-space: nowrap; }}
"""

CURSOR_PX = 84 if TALL else 72
BASE_CSS = f"""
#root {{ position: absolute; inset: 0; overflow: hidden; background: {GROUND}; font-family: Inter, sans-serif; }}
.cam {{ position: absolute; left: 0; top: 0; width: {W}px; height: {H}px; transform-origin: 0 0; }}
.shot {{ position: absolute; left: 0; top: 0; width: {W}px; height: {H}px; }}
.slide {{ position: absolute; inset: 0; clip-path: inset(0 0 0 100%); }}
.plate em {{ font-style: normal; color: {ACCENT}; }}
.later {{ opacity: 0; }}
.cursor {{ position: absolute; left: 0; top: 0; width: {CURSOR_PX}px; height: {CURSOR_PX}px; opacity: 0; z-index: 20; }}
{PLATE_CSS}
"""

CURSOR = f"""<svg viewBox="0 0 24 24" width="{CURSOR_PX}" height="{CURSOR_PX}"><path d="M4 2.5 L4 19.5 L8.6 15.4 L11.6 22 L14.6 20.7 L11.7 14.2 L18 14.2 Z" fill="#16142a" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>"""

JS_HELPERS = f"""
  const W = {W}, H = {H};
  // The camera: point (cx, cy) of the frame brought to the middle at scale s, never showing past the frame's edge.
  const camXY = (cx, cy, s) => [Math.min(0, Math.max(W - W * s, W / 2 - s * cx)), Math.min(0, Math.max(H - H * s, H / 2 - s * cy))];
  const cam = (tl, sel, cx, cy, s, at, d) => {{
    const [x, y] = camXY(cx, cy, s);
    tl.to(sel, {{ x, y, scale: s, duration: d, ease: "power2.inOut" }}, at);
  }};
  // Where a point of the frame is on screen once the camera has pushed to (cx, cy, s).
  const after = (p, cx, cy, s) => {{ const [x, y] = camXY(cx, cy, s); return [p[0] * s + x, p[1] * s + y]; }};
  // One frame of the product swapped for the next: a blur swap on one stage.
  const swap = (tl, a, b, at) => {{
    tl.fromTo(b, {{ opacity: 0, filter: "blur(8px)" }}, {{ opacity: 1, filter: "blur(0px)", duration: 0.16, ease: "power2.out" }}, at);
    if (a) tl.to(a, {{ opacity: 0, duration: 0.01 }}, at + 0.16);
  }};
  // A frame changed by the UI itself (a key typed, a slider moved): no blur, the UI just changes.
  const cut = (tl, a, b, at) => {{ tl.set(b, {{ opacity: 1 }}, at); if (a) tl.set(a, {{ opacity: 0 }}, at + 0.02); }};
  const plateIn = (tl, sel, at) => tl.fromTo(sel, {{ opacity: 0, x: -36, filter: "blur(6px)" }}, {{ opacity: 1, x: 0, filter: "blur(0px)", duration: 0.38, ease: "expo.out" }}, at);
  const plateOut = (tl, sel, at) => tl.to(sel, {{ opacity: 0, filter: "blur(6px)", duration: 0.16, ease: "power3.in" }}, at);
  // The scene's way in: the stage settles out of a blur.
  const enter = (tl, sel) => tl.fromTo(sel, {{ scale: 1.04, filter: "blur(10px)" }}, {{ scale: 1, filter: "blur(0px)", duration: 0.42, ease: "expo.out" }}, 0);
  // The pointer: in from off-frame, to the control; a press (scale), and the next state on the same frame.
  const point = (tl, sel, from, to, at, d) => {{
    tl.set(sel, {{ opacity: 1, x: from[0], y: from[1], scale: 1 }}, at);
    tl.to(sel, {{ x: to[0] - 8, y: to[1] - 6, duration: d, ease: "power3.out" }}, at);
  }};
  const move = (tl, sel, to, at, d) => tl.to(sel, {{ x: to[0] - 8, y: to[1] - 6, duration: d, ease: "power1.inOut" }}, at);
  const press = (tl, sel, at) => {{
    tl.to(sel, {{ scale: 0.86, duration: 0.06, ease: "power2.in" }}, at - 0.06);
    tl.to(sel, {{ scale: 1, duration: 0.12, ease: "power2.out" }}, at);
  }};
"""


def plate(pid, k, t, cls=""):
    return f'<div class="plate {cls}" id="{pid}"><div class="k">{k}</div><div class="t">{t}</div></div>'


def imgs(prefix, names):
    """<img> for each capture, stacked; all but the first start hidden."""
    return "\n      ".join(f'<img class="shot{" later" if i else ""}" id="{prefix}-{n}" src="assets/{n}.png" alt="" />' for i, n in enumerate(names))


def scene(cid, body, script, extra_css=""):
    return f"""<template>
  <style>
{BASE_CSS}
{extra_css}
  </style>
  <div id="root" data-composition-id="{cid}" data-width="{W}" data-height="{H}">
{body}
  </div>
  <script>
    const tl = gsap.timeline({{ paused: true }});
{JS_HELPERS}
{script}
    window.__timelines["{cid}"] = tl;
  </script>
</template>
"""


def camto(sel, cx, cy, s, at, d):
    """A camera move in page px (the cut's own centre and scale)."""
    x, y = S(cx, cy)
    return f'    cam(tl, "{sel}", {x}, {y}, {s}, {at}, {d});\n'


# The camera's centres and pushes for each cut, in page px: (cx, cy, scale).
CAM = {
    "build": (270, 470, 1.12) if TALL else (350, 420, 1.25),
    "code": (270, 260, 1.15) if TALL else (640, 230, 1.35),
    "points": (270, 260, 1.2) if TALL else (760, 260, 1.3),
    "export": (270, 700, 1.1) if TALL else (909, 470, 1.2),
    "ready": (270, 170, 1.3) if TALL else (640, 180, 1.4),
    "launch": (270, 420, 1.06) if TALL else (700, 380, 1.08),
    "essay": (270, 320, 1.15) if TALL else (640, 290, 1.3),
    "try": (270, 560, 1.1) if TALL else (640, 560, 1.2),
}

SCENES = []  # (id, duration, html)
EVENTS = []  # (sound, scene, time in the scene, volume)


# ---------- 1. Intro ----------
if TALL:
    intro_css = f"""
#intro-by {{ position: absolute; left: 96px; top: 560px; font: 700 44px/1 Inter, sans-serif; color: {ACCENT}; letter-spacing: .01em; }}
#intro-l1, #intro-l2 {{ position: absolute; left: 96px; right: 72px; font: 900 112px/1.04 Inter, sans-serif; color: {INK}; letter-spacing: -.025em; }}
#intro-l1 {{ top: 640px; }} #intro-l2 {{ top: 900px; }}
"""
else:
    intro_css = f"""
#intro-by {{ position: absolute; left: 160px; top: 306px; font: 700 40px/1 Inter, sans-serif; color: {ACCENT}; letter-spacing: .01em; }}
#intro-l1, #intro-l2 {{ position: absolute; left: 160px; font: 900 96px/1.05 Inter, sans-serif; color: {INK}; letter-spacing: -.025em; white-space: nowrap; }}
#intro-l1 {{ top: 392px; }} #intro-l2 {{ top: 516px; }}
"""
intro_css += f"""
.iw {{ display: inline-block; opacity: 0; }}
#intro-as {{ position: relative; color: {ACCENT}; }}
#intro-hl {{ position: absolute; left: -6px; right: -6px; bottom: 6px; height: 26px; background: {MARK}; z-index: -1; transform-origin: 0 50%; }}
"""
intro_body = """    <div id="intro-by">decktly.app presents</div>
    <div id="intro-l1">AI helps you create your quiz.</div>
    <div id="intro-l2"><span class="iw">Canvas</span> <span class="iw">gets</span> <span class="iw">it</span> <span class="iw" id="intro-as"><span id="intro-hl"></span>as written.</span></div>"""
intro_js = """
    tl.set("#intro-hl", { scaleX: 0 }, 0);
    tl.fromTo("#intro-l2 .iw", { opacity: 0, filter: "blur(6px)" }, { opacity: 1, filter: "blur(0px)", duration: 0.16, stagger: 0.12, ease: "power2.out" }, 1.0);
    tl.to("#intro-hl", { scaleX: 1, duration: 0.4, ease: "power3.out" }, 1.7);
    tl.to(["#intro-by", "#intro-l1", "#intro-l2"], { opacity: 0, filter: "blur(8px)", duration: 0.2, stagger: 0.04, ease: "power3.in" }, 3.68);
"""
SCENES.append(("intro", 4.0, scene("intro", intro_body, intro_js, intro_css)))


# ---------- 2. Build: step 1 as a document, then the plan ----------
ep = center("editPlan")
c = CAM["build"]
build_body = f"""    <div class="cam" id="b-cam">
      {imgs("b", ["build", "plan"])}
    </div>
    {plate("b-p1", "Step 1", "Describe the quiz, like a <em>document</em>", "" if TALL else "top right")}
    {plate("b-p2", "Then", "Plan it <em>question by question</em>", "side" if not TALL else "low")}
    <div class="cursor" id="b-cur">{CURSOR}</div>"""
build_js = f"""
    enter(tl, "#b-cam");
    plateIn(tl, "#b-p1", 0.25);
{camto("#b-cam", c[0], c[1], c[2], 0.45, 0.8)}
    point(tl, "#b-cur", {ENTER}, after({ep}, {S(c[0], c[1])[0]}, {S(c[0], c[1])[1]}, {c[2]}), 1.55, 0.6);
    press(tl, "#b-cur", 2.25);
    plateOut(tl, "#b-p1", 2.2);
    swap(tl, "#b-build", "#b-plan", 2.25);
    cam(tl, "#b-cam", W / 2, H / 2, 1, 2.25, 0.35);
    tl.to("#b-cur", {{ opacity: 0, duration: 0.15 }}, 2.45);
    plateIn(tl, "#b-p2", 2.45);
"""
SCENES.append(("build", 4.0, scene("build", build_body, build_js)))
EVENTS += [("whoosh", "build", 0.0, 0.5), ("click", "build", 2.25, 0.6)]


# ---------- 3. Arrive: the quiz comes back from the chat ----------
arrive_body = f"""    <div class="cam" id="a-cam">
      <img class="shot" id="a-ready" src="assets/ready-0.png" alt="" />
      <div class="slide" id="a-slide"><img class="shot" src="assets/preview-top.png" alt="" /></div>
    </div>
    {plate("a-p1", "From the chat", "The quiz comes back <em>by itself</em>", "low" if TALL else "")}"""
arrive_js = """
    enter(tl, "#a-cam");
    plateIn(tl, "#a-p1", 0.3);
    // As the deck does it: Preview slides over Build from the right.
    tl.fromTo("#a-slide", { clipPath: "inset(0 0 0 100%)" }, { clipPath: "inset(0 0 0 0%)", duration: 0.55, ease: "power2.inOut" }, 1.1);
"""
SCENES.append(("arrive", 3.0, scene("arrive", arrive_body, arrive_js)))
EVENTS += [("whoosh-short", "arrive", 0.0, 0.45), ("whoosh", "arrive", 1.1 + 0.275, 0.5)]


# ---------- 4. Launch: the launcher's angle dragged ----------
ax, ay, aw, ah = R["angle"]
c = CAM["launch"]
def thumb(v):
    """The angle slider's thumb at v degrees (5-85), on screen after the camera's push."""
    x, y = S(ax + 8 + (v - 5) / 80 * (aw - 16), ay + ah / 2)
    return f"after([{x}, {y}], {S(c[0], c[1])[0]}, {S(c[0], c[1])[1]}, {c[2]})"
angles = [20, 30, 45, 60, 70]
launch_body = f"""    <div class="cam" id="l-cam">
      {imgs("l", [f"launch-{a}" for a in angles])}
    </div>
    {plate("l-p1", "In Preview", "Interactive parts students <em>explore</em>", "low" if TALL else "right")}
    <div class="cursor" id="l-cur">{CURSOR}</div>"""
launch_js = f"""
    enter(tl, "#l-cam");
{camto("#l-cam", c[0], c[1], c[2], 0.2, 0.7)}
    plateIn(tl, "#l-p1", 0.35);
    point(tl, "#l-cur", {ENTER}, {thumb(20)}, 0.4, 0.55);
    press(tl, "#l-cur", 1.0);
"""
for i, a in enumerate(angles[1:]):
    at = round(1.15 + i * 0.5, 2)
    launch_js += f"    move(tl, \"#l-cur\", {thumb(a)}, {at - 0.3}, 0.3);\n"
    launch_js += f"    cut(tl, \"#l-launch-{angles[i]}\", \"#l-launch-{a}\", {at});\n"
launch_js += '    tl.to("#l-cur", { opacity: 0, duration: 0.15 }, 3.4);\n'
SCENES.append(("launch", 4.0, scene("launch", launch_body, launch_js)))
EVENTS += [("whoosh-short", "launch", 0.0, 0.4), ("click-soft", "launch", 1.0, 0.5)]


# ---------- 5. Code: colored, as written ----------
c = CAM["code"]
code_body = f"""    <div class="cam" id="c-cam">
      <img class="shot" id="c-code" src="assets/code.png" alt="" />
    </div>
    {plate("c-p1", "Code", "Keeps its <em>colors</em> and indents", "low" if TALL else "")}"""
code_js = f"""
    enter(tl, "#c-cam");
{camto("#c-cam", c[0], c[1], c[2], 0.3, 0.9)}
    plateIn(tl, "#c-p1", 0.45);
"""
SCENES.append(("code", 3.0, scene("code", code_body, code_js)))
EVENTS += [("whoosh", "code", 0.0, 0.45)]


# ---------- 6. Points: question 1 set to 20 by hand ----------
qp = center("q1points")
c = CAM["points"]
points_body = f"""    <div class="cam" id="p-cam">
      {imgs("p", ["preview-top", "points-1", "points-2", "points-3"])}
    </div>
    {plate("p-p1", "Scoring", "By <em>difficulty</em>, or by hand", "low" if TALL else "")}
    <div class="cursor" id="p-cur">{CURSOR}</div>"""
points_js = f"""
    enter(tl, "#p-cam");
{camto("#p-cam", c[0], c[1], c[2], 0.25, 0.8)}
    plateIn(tl, "#p-p1", 0.3);
    point(tl, "#p-cur", {ENTER}, after({qp}, {S(c[0], c[1])[0]}, {S(c[0], c[1])[1]}, {c[2]}), 0.9, 0.55);
"""
points_js += """    press(tl, "#p-cur", 1.5);
    cut(tl, "#p-preview-top", "#p-points-1", 1.5);
    tl.to("#p-cur", { opacity: 0, duration: 0.15 }, 1.75);
    cut(tl, "#p-points-1", "#p-points-2", 2.2);
    cut(tl, "#p-points-2", "#p-points-3", 2.8);
"""
SCENES.append(("points", 4.4, scene("points", points_body, points_js)))
EVENTS += [("whoosh-short", "points", 0.0, 0.4), ("click", "points", 1.5, 0.6), ("key-press", "points", 1.95, 0.45),
           ("key-press", "points", 2.2, 0.4), ("key-press", "points", 2.8, 0.45), ("pop", "points", 2.85, 0.5)]


# ---------- 7. Export: Download .zip ----------
c = CAM["export"]
dl = center("download")
export_body = f"""    <div class="cam" id="e-cam">
      {imgs("e", ["export-0", "export-1"])}
    </div>
    {plate("e-p1", "Export", "One <em>zip</em> for Canvas", "top" if not TALL else "")}
    <div class="cursor" id="e-cur">{CURSOR}</div>"""
export_js = f"""
    const [ex, ey] = camXY({S(c[0], c[1])[0]}, {S(c[0], c[1])[1]}, {c[2]});
    tl.set("#e-cam", {{ x: ex, y: ey, scale: {c[2]} }}, 0);
    tl.fromTo("#e-cam", {{ filter: "blur(10px)" }}, {{ filter: "blur(0px)", duration: 0.3, ease: "expo.out" }}, 0);
    plateIn(tl, "#e-p1", 0.1);
    point(tl, "#e-cur", {ENTER}, after({dl}, {S(c[0], c[1])[0]}, {S(c[0], c[1])[1]}, {c[2]}), 0.2, 0.5);
    press(tl, "#e-cur", 0.85);
    cut(tl, "#e-export-0", "#e-export-1", 0.85);
    tl.to("#e-cur", {{ opacity: 0, duration: 0.15 }}, 1.2);
"""
SCENES.append(("export", 1.6, scene("export", export_body, export_js)))
EVENTS += [("whoosh-short", "export", 0.0, 0.4), ("click", "export", 0.85, 0.65)]


# ---------- 8. Canvas: ready, and the launcher moved by a student ----------
c = CAM["ready"]
canvas_body = f"""    <div class="cam" id="k-cam">
      {imgs("k", ["canvas-top", "canvas-launch-30", "canvas-launch-45", "canvas-launch-60"])}
    </div>
    {plate("k-p1", "On Canvas", "The quiz is <em>ready</em>", "low" if TALL else "")}
    {plate("k-p2", "For students", "They move it <em>in the quiz</em>", "low" if TALL else "right")}"""
canvas_js = f"""
    enter(tl, "#k-cam");
{camto("#k-cam", c[0], c[1], c[2], 0.3, 0.7)}
    plateIn(tl, "#k-p1", 0.3);
    plateOut(tl, "#k-p1", 2.0);
    swap(tl, "#k-canvas-top", "#k-canvas-launch-30", 2.1);
    cam(tl, "#k-cam", W / 2, H / 2, 1, 2.1, 0.4);
    plateIn(tl, "#k-p2", 2.3);
    cut(tl, "#k-canvas-launch-30", "#k-canvas-launch-45", 3.0);
    cut(tl, "#k-canvas-launch-45", "#k-canvas-launch-60", 3.6);
"""
SCENES.append(("canvas", 4.6, scene("canvas", canvas_body, canvas_js)))
EVENTS += [("whoosh", "canvas", 0.0, 0.55), ("pop", "canvas", 0.75, 0.45), ("whoosh-short", "canvas", 2.1, 0.4)]


# ---------- 9. Essay: an answer typed, an equation drawn ----------
c = CAM["essay"]
ed = R["editor"]
essay_body = f"""    <div class="cam" id="s-cam">
      {imgs("s", ["essay-0", "essay-1", "essay-2", "essay-3"])}
    </div>
    {plate("s-p1", "Written answers", "A real editor, <em>equations</em> too", "low" if TALL else "")}
    <div class="cursor" id="s-cur">{CURSOR}</div>"""
essay_js = f"""
    enter(tl, "#s-cam");
{camto("#s-cam", c[0], c[1], c[2], 0.25, 0.8)}
    plateIn(tl, "#s-p1", 0.35);
    point(tl, "#s-cur", {ENTER}, after({S(ed[0] + 60, ed[1] + 60)}, {S(c[0], c[1])[0]}, {S(c[0], c[1])[1]}, {c[2]}), 0.8, 0.5);
    press(tl, "#s-cur", 1.35);
    tl.to("#s-cur", {{ opacity: 0, duration: 0.15 }}, 1.5);
    cut(tl, "#s-essay-0", "#s-essay-1", 1.8);
    cut(tl, "#s-essay-1", "#s-essay-2", 2.6);
    cut(tl, "#s-essay-2", "#s-essay-3", 3.4);
"""
SCENES.append(("essay", 4.4, scene("essay", essay_body, essay_js)))
EVENTS += [("whoosh-short", "essay", 0.0, 0.4), ("click-soft", "essay", 1.35, 0.55)]
EVENTS += [("key-press", "essay", t, 0.35 + (i % 2) * 0.08) for i, t in enumerate([1.55, 1.7, 2.3, 2.45, 3.1, 3.25])]


# ---------- 10. Dark: the dock's moon ----------
mn = center("moon")
dark_body = f"""    <div class="cam" id="d-cam">
      {imgs("d", ["canvas-light", "canvas-dark"])}
    </div>
    {plate("d-p1", "The dock", "Light or dark, <em>their</em> choice", "top" if not TALL else "")}
    <div class="cursor" id="d-cur">{CURSOR}</div>"""
dark_js = f"""
    enter(tl, "#d-cam");
    plateIn(tl, "#d-p1", 0.25);
    point(tl, "#d-cur", {ENTER}, {mn}, 0.5, 0.55);
    press(tl, "#d-cur", 1.2);
    swap(tl, "#d-canvas-light", "#d-canvas-dark", 1.2);
    tl.to("#d-cur", {{ opacity: 0, duration: 0.15 }}, 1.9);
"""
SCENES.append(("dark", 2.6, scene("dark", dark_body, dark_js)))
EVENTS += [("whoosh-short", "dark", 0.0, 0.4), ("click", "dark", 1.2, 0.6)]


# ---------- 11. Try it ----------
c = CAM["try"]
tr = center("tryRight", 0.2, 0.5)
try_body = f"""    <div class="cam" id="t-cam">
      {imgs("t", ["try-0", "try-1"])}
    </div>
    {plate("t-p1", "Try it", "Take it <em>as a student</em> first", "top" if not TALL else "")}
    <div class="cursor" id="t-cur">{CURSOR}</div>"""
try_js = f"""
    enter(tl, "#t-cam");
    plateIn(tl, "#t-p1", 0.25);
    point(tl, "#t-cur", {ENTER}, {tr}, 0.7, 0.55);
    press(tl, "#t-cur", 1.4);
    cut(tl, "#t-try-0", "#t-try-1", 1.4);
    tl.to("#t-cur", {{ opacity: 0, duration: 0.15 }}, 1.7);
{camto("#t-cam", c[0], c[1], c[2], 1.6, 0.8)}
"""
SCENES.append(("try", 3.8, scene("try", try_body, try_js)))
EVENTS += [("whoosh", "try", 0.0, 0.45), ("click", "try", 1.4, 0.6), ("pop", "try", 1.5, 0.45)]


# ---------- 12. End card ----------
if TALL:
    end_css = f"""
#end-by {{ position: absolute; left: 0; right: 0; top: 430px; text-align: center; font: 700 44px/1 Inter, sans-serif; color: {ACCENT}; }}
#end-lock {{ position: absolute; left: 0; right: 0; top: 530px; display: flex; flex-direction: column; align-items: center; gap: 36px; }}
#end-icon {{ width: 256px; height: 256px; border-radius: 56px; background: #fff; display: grid; place-items: center; box-shadow: 0 24px 60px -18px rgba(22,20,42,.45); }}
#end-icon img {{ width: 192px; height: 192px; }}
#end-name {{ font: 900 108px/1 Inter, sans-serif; color: {INK}; letter-spacing: -.03em; text-align: center; }}
#end-line {{ position: absolute; left: 80px; right: 80px; top: 1040px; text-align: center; font: 800 64px/1.15 Inter, sans-serif; color: {INK}; letter-spacing: -.015em; }}
#end-cta {{ position: absolute; left: 80px; right: 80px; top: 1220px; text-align: center; font: 700 40px/1.3 Inter, sans-serif; color: {GREY}; }}
#end-pb {{ position: absolute; left: 0; right: 0; top: 1470px; display: flex; justify-content: center; }}
#end-pb svg {{ width: 510px; height: auto; display: block; }}
"""
else:
    end_css = f"""
#end-by {{ position: absolute; left: 0; right: 0; top: 230px; text-align: center; font: 700 40px/1 Inter, sans-serif; color: {ACCENT}; }}
#end-lock {{ position: absolute; left: 0; right: 0; top: 320px; display: flex; align-items: center; justify-content: center; gap: 44px; }}
#end-icon {{ width: 220px; height: 220px; border-radius: 48px; background: #fff; display: grid; place-items: center; box-shadow: 0 24px 60px -18px rgba(22,20,42,.45); }}
#end-icon img {{ width: 168px; height: 168px; }}
#end-name {{ font: 900 120px/1 Inter, sans-serif; color: {INK}; letter-spacing: -.03em; white-space: nowrap; }}
#end-line {{ position: absolute; left: 0; right: 0; top: 640px; text-align: center; font: 800 60px/1.1 Inter, sans-serif; color: {INK}; letter-spacing: -.015em; }}
#end-cta {{ position: absolute; left: 0; right: 0; top: 760px; text-align: center; font: 700 34px/1.2 Inter, sans-serif; color: {GREY}; }}
#end-pb {{ position: absolute; left: 0; right: 0; top: 880px; display: flex; justify-content: center; }}
#end-pb svg {{ width: 432px; height: auto; display: block; }}
"""
end_css += f"""
.ew {{ display: inline-block; opacity: 0; }}
#end-as {{ position: relative; color: {ACCENT}; }}
#end-hl {{ position: absolute; left: -6px; right: -6px; bottom: 4px; height: 20px; background: {MARK}; z-index: -1; transform-origin: 0 50%; }}
"""
line_words = "From the chat to Canvas,".split(" ")
# "Powered by Decktly.app": the badge the app shows (src/lib/decktly.ts, exported to build/powered-by-decktly.svg), set in Inter.
with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "powered-by-decktly.svg")) as f:
    POWERED = f.read().replace("-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif", "Inter, sans-serif")
end_body = f"""    <div id="end-by">decktly.app presents</div>
    <div id="end-lock"><div id="end-icon"><img src="assets/icon.png" alt="" /></div><div id="end-name">QTIQuiz Creator</div></div>
    <div id="end-line">{" ".join(f'<span class="ew">{w}</span>' for w in line_words)} <span class="ew" id="end-as"><span id="end-hl"></span>as written.</span></div>
    <div id="end-cta">Free Chrome extension for Canvas teachers · works with ChatGPT, Claude and Gemini</div>
    <div id="end-pb">{POWERED}</div>"""
end_js = """
    tl.set("#end-hl", { scaleX: 0 }, 0);
    tl.fromTo("#end-by", { opacity: 0 }, { opacity: 1, duration: 0.3, ease: "power2.out" }, 0.1);
    tl.fromTo("#end-icon", { opacity: 0, scale: 0.35, rotation: -12 }, { opacity: 1, scale: 1, rotation: 0, duration: 0.5, ease: "back.out(1.7)" }, 0.35);
    tl.fromTo("#end-name", { clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0% 0 0)", duration: 0.45, ease: "power3.out" }, 0.6);
    tl.fromTo("#end-line .ew", { opacity: 0, filter: "blur(6px)" }, { opacity: 1, filter: "blur(0px)", duration: 0.14, stagger: 0.09, ease: "power2.out" }, 1.25);
    tl.to("#end-hl", { scaleX: 1, duration: 0.35, ease: "power3.out" }, 1.85);
    tl.fromTo("#end-cta", { opacity: 0, filter: "blur(6px)" }, { opacity: 1, filter: "blur(0px)", duration: 0.2, ease: "power2.out" }, 2.2);
    tl.fromTo("#end-pb", { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.35, ease: "power2.out" }, 2.6);
"""
SCENES.append(("end", 5.6, scene("end", end_body, end_js, end_css)))
EVENTS += [("whoosh", "end", 0.0, 0.4)]


# ---------- Root ----------
os.makedirs(os.path.join(ROOT, "compositions"), exist_ok=True)
hosts, t = [], 0.0
STARTS = {}
for cid, dur, html in SCENES:
    open(os.path.join(ROOT, "compositions", f"{cid}.html"), "w", encoding="utf8").write(html)
    STARTS[cid] = round(t, 3)
    hosts.append(f'      <div id="{cid}" data-composition-id="{cid}" data-composition-src="compositions/{cid}.html" data-start="{round(t, 3)}" data-duration="{dur}" data-track-index="1" data-track-kind="graphics" data-width="{W}" data-height="{H}"></div>')
    t += dur
TOTAL = round(t, 3)
# The music's cues: percussion enters on the downbeat at 8.0 s (the quiz arrives), the lift at 24.0 s (Canvas), the settle at 40.0 s (the icon).
assert abs(STARTS["arrive"] - 8.0) < 0.01 and abs(STARTS["canvas"] - 24.0) < 0.01 and abs(STARTS["end"] + 0.6 - 40.0) < 0.01 and abs(TOTAL - 45) < 0.01, STARTS

F = 1 / 30
PEAK = {"whoosh": 0.162, "whoosh-short": 0.162, "click": 0.073, "click-soft": 0.073, "key-press": 0.076, "pop": 0.12}
DUR = {"whoosh": 0.57, "whoosh-short": 0.57, "click": 0.37, "click-soft": 0.37, "key-press": 0.4, "pop": 0.72}
audio = []
lane_free = []  # when each sound lane is free again: sounds never overlap on one lane
for i, (name, sid, at, vol) in sorted(enumerate(EVENTS), key=lambda e: STARTS[e[1][1]] + e[1][2]):
    start = round(max(0, STARTS[sid] + at + F - PEAK[name]), 3)
    lane = next((j for j, free in enumerate(lane_free) if free <= start), len(lane_free))
    if lane == len(lane_free):
        lane_free.append(0)
    lane_free[lane] = start + DUR[name]
    audio.append(f'      <audio id="sfx-{i:02d}" class="clip" src="assets/sfx/{name}.mp3" data-start="{start}" data-duration="{DUR[name]}" data-track-index="{3 + lane}" data-volume="{vol}"></audio>')
# The music: a calm track made for this film (Creative Claw, ElevenLabs Music v2.5 with a timed plan, 85.7 BPM, instrumental),
# its first 0.5 s trimmed so the 8.5 s downbeat lands on the 8.0 s cut, raised 4 dB (-14.1 LUFS).
audio.append(f'      <audio id="music" class="clip" src="assets/music/track.mp3" data-start="0" data-duration="{TOTAL}" data-track-index="2" data-volume="0.8"></audio>')

index = f"""<!doctype html>
<html lang="en" data-resolution="{"portrait" if TALL else "landscape"}">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width={W}, height={H}" />
    <script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script>
    <style>
      * {{ margin: 0; padding: 0; box-sizing: border-box; }}
      html, body {{ margin: 0; width: {W}px; height: {H}px; overflow: hidden; background: {GROUND}; }}
      #root {{ position: relative; width: 100%; height: 100%; }}
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="main" data-start="0" data-duration="{TOTAL}" data-width="{W}" data-height="{H}">
{chr(10).join(hosts)}
{chr(10).join(audio)}
    </div>
    <script>
      window.__timelines = window.__timelines || {{}};
      window.__timelines["main"] = gsap.timeline({{ paused: true }});
    </script>
  </body>
</html>
"""
open(os.path.join(ROOT, "index.html"), "w", encoding="utf8").write(index)
print(CUT, "total", TOTAL, STARTS)
