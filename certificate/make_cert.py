"""
Certificate redesign: NVIDIA NIM (Kimi) reviews the current PlacementHub certificate and proposes better wording
and design choices; this script draws the certificate (A4 landscape PDF + PNG preview) from those choices.

  python make_cert.py --key-file path\\to\\key1.json      -> ask Kimi, save kimi_cert.json, draw the certificate
  python make_cert.py --from-json kimi_cert.json         -> redraw from saved choices (no API call)

The key is read from the file and never printed. Only a text description of the certificate is sent to NVIDIA.
"""
import argparse, json, math, os, re, sys, time, urllib.request, urllib.error
from reportlab.lib.colors import HexColor, Color, white
from reportlab.lib.pagesizes import A4, landscape
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas
from reportlab.graphics.barcode import qr
from reportlab.graphics.shapes import Drawing
from reportlab.graphics import renderPDF

HERE = os.path.dirname(os.path.abspath(__file__))
NIM_URL, MODEL = "https://integrate.api.nvidia.com/v1/chat/completions", "moonshotai/kimi-k3.1-pro"
FONTS = {"Serif": "georgia.ttf", "Serif-B": "georgiab.ttf", "Serif-I": "georgiai.ttf", "Sans": "segoeui.ttf", "Sans-B": "segoeuib.ttf",
         "Sans-L": "segoeuil.ttf", "Sans-SL": "segoeuisl.ttf", "Script": "gabriola.ttf", "Script2": "MTCORSVA.TTF"}
for k, f in FONTS.items(): pdfmetrics.registerFont(TTFont(k, os.path.join(r"C:\Windows\Fonts", f)))

CURRENT = """Current certificate (A4 landscape, PDF):
- Dark navy outer band with a fine diamond pattern; white inner card; double frame lines in blue/violet; thin concentric arcs in each corner with small diamonds.
- Top centre: PlacementHub logo (violet-blue rounded 'P' with graduation cap, wordmark 'PlacementHub' with 'Hub' in violet).
- Title 'CERTIFICATE OF ACHIEVEMENT' in bold serif capitals, widely spaced, navy; small divider with a diamond.
- 'This certificate is proudly presented to' (light italic sans).
- '[STUDENT NAME]' large serif italic over a long blue line.
- '[ P O S I T I O N  /  R A N K ]' spaced bold serif in violet.
- 'For outstanding achievement and winning performance in the' / 'Inter-College Business Plan / Business Case Competition' (bold violet serif) / 'Organised by PlacementHub.'
- 'For demonstrating creativity, entrepreneurial thinking, problem-solving abilities and the confidence to present innovative business ideas.'
- Two small fields: COMPETITION DATE [DATE], COLLEGE [COLLEGE NAME].
- Bottom: two signature lines ([AUTHORISED SIGNATORY NAME] / PLACEMENTHUB and [ORGANISING COMMITTEE / EVENT COORDINATOR] / PLACEMENTHUB) with a violet-and-navy rosette seal in the centre: star, 'PLACEMENTHUB' and 'WINNER' around it, two ribbon tails.
- Fonts: Poppins (sans), Lora / serif. Colours: navy #0B0F3A, blue #1D2FB8, violet #6D3AF0.
It is used for winners of student competitions run on the PlacementHub Competition Management System (teams of students; events have a name, a date, a rank such as Winner / Runner-up / Finalist)."""

PROMPT = CURRENT + """

You are a senior certificate and brand designer. The certificate is already good. Propose a BETTER version that
keeps the PlacementHub brand. Think about hierarchy, prestige (winners), verifiability, team events, and wording.

Return ONLY a JSON object, no markdown:
{"critique": [5 short points: what to keep or improve],
 "wording": {"title": str, "rank_label": "e.g. WINNER", "presented_to": str, "achievement_line": str,
             "competition": "use [EVENT NAME] placeholder or a generic name", "organised_by": str,
             "citation": "max 30 words", "team_line": "e.g. as a member of team [TEAM NAME]",
             "field1_label": str, "field2_label": str, "field3_label": str,
             "sign1_title": str, "sign2_title": str, "verify_line": "max 12 words"},
 "design": {"primary": "#hex dark brand colour", "accent": "#hex brand accent", "metal": "#hex gold or champagne for prestige",
            "paper": "#hex near-white background",
            "name_font": "script | serif_italic", "title_style": "serif_caps | sans_caps",
            "rank_display": "ribbon | pill | text", "frame": "double_line | corner_ornaments | guilloche",
            "seal": "gold_rosette | brand_rosette",
            "extras": ["certificate_id", "qr_verify", "team_line", "watermark_logo"] (choose any)},
 "rationale": "max 60 words"}"""

def read_key(path):
    with open(path, encoding="utf8") as f: k = json.load(f).get("api_key", "").strip()
    if not k: sys.exit(f"No api_key in {path}")
    return k

def ask_kimi(key):
    body = json.dumps({"model": MODEL, "temperature": 0.5, "max_tokens": 3000, "messages": [{"role": "user", "content": PROMPT}]}).encode()
    req = urllib.request.Request(NIM_URL, data=body, headers={"Authorization": "Bearer " + key, "Content-Type": "application/json", "Accept": "application/json"})
    for attempt in range(1, 7):
        try:
            with urllib.request.urlopen(req, timeout=300) as r: data = json.load(r); break
        except urllib.error.HTTPError as e:
            msg = e.read().decode(errors="replace")[:300]
            if e.code in (429, 500, 502, 503, 504) and attempt < 6:
                print(f"  NVIDIA busy ({e.code}), retrying in {10 * attempt}s"); time.sleep(10 * attempt); continue
            sys.exit(f"NVIDIA API error {e.code}: {msg}")
        except (urllib.error.URLError, TimeoutError) as e:
            if attempt < 6: print(f"  network problem ({e}), retrying"); time.sleep(10); continue
            sys.exit(f"Could not reach NVIDIA: {e}")
    text = re.sub(r"<think>.*?</think>", "", data["choices"][0]["message"]["content"], flags=re.S)
    m = re.search(r"\{.*\}", text, re.S)
    if not m: sys.exit("No JSON in the reply:\n" + text[:800])
    return json.loads(m.group(0))

# ---------------------------------------------------------------- drawing
W, H = landscape(A4)
def col(h, fallback):
    return HexColor(h) if isinstance(h, str) and re.fullmatch(r"#[0-9A-Fa-f]{6}", h.strip()) else HexColor(fallback)
def mix(c, t):  # tint towards white
    return Color(c.red + (1 - c.red) * t, c.green + (1 - c.green) * t, c.blue + (1 - c.blue) * t)

def spaced(c, txt, x, y, font, size, cs=0, color=None):
    if color: c.setFillColor(color)
    w = pdfmetrics.stringWidth(txt, font, size) + cs * (len(txt) - 1)
    t = c.beginText(x - w / 2, y); t.setFont(font, size); t.setCharSpace(cs); t.textOut(txt); t.setCharSpace(0); c.drawText(t)
    return w

def fit(txt, font, size, maxw):
    while size > 8 and pdfmetrics.stringWidth(txt, font, size) > maxw: size -= 0.5
    return size

def wrap(txt, font, size, maxw):
    words, lines, cur = txt.split(), [], ""
    for wd in words:
        t = (cur + " " + wd).strip()
        if pdfmetrics.stringWidth(t, font, size) <= maxw: cur = t
        else: lines.append(cur); cur = wd
    return lines + [cur] if cur else lines

def star(c, cx, cy, r1, r2, n=5, rot=90):
    p = c.beginPath()
    for i in range(n * 2):
        r = r1 if i % 2 == 0 else r2; a = math.radians(rot + 180 * i / n)
        (p.moveTo if i == 0 else p.lineTo)(cx + r * math.cos(a), cy + r * math.sin(a))
    p.close(); return p

def arc_text(c, txt, cx, cy, r, font, size, start, top=True, color=white):
    c.setFillColor(color); c.setFont(font, size)
    span = sum(pdfmetrics.stringWidth(ch, font, size) for ch in txt) / r
    a = start + span / 2 if top else start - span / 2
    for ch in txt:
        w = pdfmetrics.stringWidth(ch, font, size) / r
        mid = a - w / 2 if top else a + w / 2
        c.saveState(); c.translate(cx + r * math.cos(mid), cy + r * math.sin(mid))
        c.rotate(math.degrees(mid) - 90 if top else math.degrees(mid) + 90); c.drawCentredString(0, 0, ch); c.restoreState()
        a = a - w if top else a + w

def seal(c, cx, cy, D, label):
    metal, primary, accent = D["metal"], D["primary"], D["accent"]
    gold = D["seal"] != "brand_rosette"; outer, inner = (metal, mix(metal, -0.0)) if gold else (accent, primary)
    # ribbon tails
    for sgn, cc in ((-1, primary), (1, accent)):
        p = c.beginPath(); x0 = cx + sgn * 6
        p.moveTo(x0 - 13, cy - 20); p.lineTo(x0 + 13, cy - 20); p.lineTo(x0 + 13 + sgn * 8, cy - 78); p.lineTo(x0 + sgn * 6, cy - 68); p.lineTo(x0 - 13 + sgn * 8, cy - 78); p.close()
        c.setFillColor(cc); c.drawPath(p, stroke=0, fill=1)
    c.setFillColor(outer); c.drawPath(star(c, cx, cy, 52, 46, 28, 0), stroke=0, fill=1)
    c.setFillColor(primary); c.circle(cx, cy, 42, stroke=0, fill=1)
    c.setStrokeColor(metal if gold else white); c.setLineWidth(1.2); c.circle(cx, cy, 38, stroke=1, fill=0); c.setLineWidth(0.6); c.circle(cx, cy, 26, stroke=1, fill=0)
    c.setFillColor(metal if gold else white); c.drawPath(star(c, cx, cy + 1, 15, 6.5), stroke=0, fill=1)
    arc_text(c, "PLACEMENTHUB", cx, cy, 30.5, "Sans-B", 6.2, math.pi / 2, True, metal if gold else white)
    arc_text(c, label.upper()[:14], cx, cy, 30.5, "Sans-B", 6.6, -math.pi / 2, False, metal if gold else white)

def draw(spec, out_pdf, logo):
    w, d = spec["wording"], spec["design"]
    D = {"primary": col(d.get("primary"), "#0B0F3A"), "accent": col(d.get("accent"), "#6D3AF0"), "metal": col(d.get("metal"), "#C9A24A"),
         "paper": col(d.get("paper"), "#FFFDF8"), "seal": d.get("seal", "gold_rosette")}
    P, A, M = D["primary"], D["accent"], D["metal"]; ext = set(d.get("extras", []))
    c = canvas.Canvas(out_pdf, pagesize=(W, H)); c.setTitle("PlacementHub Certificate - " + w.get("rank_label", "Winner")); c.setAuthor("PlacementHub")
    # outer band with a fine diagonal pattern
    c.setFillColor(P); c.rect(0, 0, W, H, stroke=0, fill=1)
    c.setStrokeColor(mix(P, 0.12)); c.setLineWidth(0.4)
    for i in range(-int(H), int(W), 9): c.line(i, 0, i + H, H); c.line(i + H, 0, i, H)
    m = 26; c.setFillColor(D["paper"]); c.rect(m, m, W - 2 * m, H - 2 * m, stroke=0, fill=1)
    # guilloche waves (very light) behind the body
    if d.get("frame") == "guilloche":
        c.setLineWidth(0.35)
        for k in range(14):
            c.setStrokeColor(mix(A, 0.86 + 0.008 * (k % 5))); p = c.beginPath(); y0 = 150 + k * 3.2
            for x in range(m, int(W - m) + 1, 4):
                y = y0 + 18 * math.sin(x / 38 + k * 0.45) * math.sin(x / 210)
                (p.moveTo if x == m else p.lineTo)(x, y)
            c.drawPath(p, stroke=1, fill=0)
    # watermark: big faint star mark
    if "watermark_logo" in ext:
        c.saveState(); c.setFillColor(mix(A, 0.975)); c.drawPath(star(c, W / 2, H / 2 + 5, 120, 50), stroke=0, fill=1); c.restoreState()
    # frames
    c.setStrokeColor(M); c.setLineWidth(2.2); c.rect(m + 10, m + 10, W - 2 * m - 20, H - 2 * m - 20)
    c.setStrokeColor(A); c.setLineWidth(0.7); c.rect(m + 15, m + 15, W - 2 * m - 30, H - 2 * m - 30)
    if d.get("frame") in ("corner_ornaments", "guilloche", None):
        for (x, y, sx, sy) in ((m + 15, m + 15, 1, 1), (W - m - 15, m + 15, -1, 1), (m + 15, H - m - 15, 1, -1), (W - m - 15, H - m - 15, -1, -1)):
            c.setStrokeColor(M); c.setLineWidth(1.6); c.line(x + sx * 8, y + sy * 8, x + sx * 58, y + sy * 8); c.line(x + sx * 8, y + sy * 8, x + sx * 8, y + sy * 58)
            c.setLineWidth(0.6); c.setStrokeColor(A); c.line(x + sx * 14, y + sy * 14, x + sx * 40, y + sy * 14); c.line(x + sx * 14, y + sy * 14, x + sx * 14, y + sy * 40)
            c.setFillColor(M); c.saveState(); c.translate(x + sx * 8, y + sy * 8); c.rotate(45); c.rect(-3.2, -3.2, 6.4, 6.4, stroke=0, fill=1); c.restoreState()
    # logo
    lw = 190; lh = lw * 415 / 1637; c.drawImage(logo, W / 2 - lw / 2, H - 64 - lh, lw, lh, mask="auto")
    y = H - 64 - lh - 44
    # title
    title = w.get("title", "Certificate of Achievement").upper()
    if d.get("title_style") == "sans_caps": spaced(c, title, W / 2, y, "Sans-B", fit(title, "Sans-B", 28, 620), 5, P)
    else: spaced(c, title, W / 2, y, "Serif-B", fit(title, "Serif-B", 30, 620), 4.5, P)
    # rank
    rank = w.get("rank_label", "WINNER").upper(); y -= 30
    rd = d.get("rank_display", "ribbon")
    if rd == "text": spaced(c, rank, W / 2, y - 6, "Serif-B", 14, 6, A)
    else:
        tw = pdfmetrics.stringWidth(rank, "Sans-B", 12) + 6 * (len(rank) - 1) + 44; x0 = W / 2 - tw / 2; h = 22
        if rd == "ribbon":
            for sgn in (-1, 1):
                ex = x0 if sgn < 0 else x0 + tw; p = c.beginPath()
                p.moveTo(ex, y - 12); p.lineTo(ex + sgn * 22, y - 12); p.lineTo(ex + sgn * 14, y - 12 + h / 2); p.lineTo(ex + sgn * 22, y - 12 + h); p.lineTo(ex, y - 12 + h); p.close()
                c.setFillColor(mix(M, -0.0) if False else Color(M.red * .78, M.green * .78, M.blue * .78)); c.drawPath(p, stroke=0, fill=1)
            c.setFillColor(M); c.rect(x0, y - 9, tw, h, stroke=0, fill=1)
        else:
            c.setFillColor(M); c.roundRect(x0, y - 9, tw, h, 11, stroke=0, fill=1)
        spaced(c, rank, W / 2, y - 2.5, "Sans-B", 12, 6, P)
    # presented to + name
    y -= 34; c.setFillColor(HexColor("#4B5563")); c.setFont("Serif-I", 12.5); c.drawCentredString(W / 2, y, w.get("presented_to", "This certificate is proudly presented to"))
    y -= 44; nm = "[STUDENT NAME]"
    if d.get("name_font", "script") == "script": c.setFillColor(P); c.setFont("Script", 50); c.drawCentredString(W / 2, y, nm)
    else: c.setFillColor(P); c.setFont("Serif-I", 42); c.drawCentredString(W / 2, y, nm)
    y -= 13; c.setStrokeColor(M); c.setLineWidth(1.2); c.line(W / 2 - 230, y, W / 2 + 230, y)
    c.setFillColor(M); c.saveState(); c.translate(W / 2, y); c.rotate(45); c.rect(-3, -3, 6, 6, stroke=0, fill=1); c.restoreState()
    # team line
    if "team_line" in ext and w.get("team_line"):
        y -= 16; c.setFillColor(HexColor("#4B5563")); c.setFont("Sans", 10.5); c.drawCentredString(W / 2, y, w["team_line"])
    # achievement + competition
    y -= 19; c.setFillColor(HexColor("#374151")); c.setFont("Sans-L", 11); c.drawCentredString(W / 2, y, w.get("achievement_line", ""))
    y -= 23; comp = w.get("competition", "[EVENT NAME]"); c.setFillColor(A); s = fit(comp, "Serif-B", 20, 600); c.setFont("Serif-B", s); c.drawCentredString(W / 2, y, comp)
    y -= 15; c.setFillColor(P); c.setFont("Sans-SL", 10); c.drawCentredString(W / 2, y, w.get("organised_by", "Organised by PlacementHub"))
    y -= 19; c.setFillColor(HexColor("#4B5563"))
    for ln in wrap(w.get("citation", ""), "Serif-I", 10.5, 560)[:2]: c.setFont("Serif-I", 10.5); c.drawCentredString(W / 2, y, ln); y -= 13.5
    # fields row
    fy = 172; labels = [w.get("field1_label", "Date"), w.get("field2_label", "College"), w.get("field3_label", "Certificate ID")]
    vals = ["[DATE]", "[COLLEGE NAME]", "PH-[YEAR]-[NNNNN]"]
    xs = [W / 2 - 250, W / 2 + 250] if "certificate_id" not in ext else [W / 2 - 280, W / 2 - 110, W / 2 + 250]
    if "certificate_id" not in ext: labels, vals = labels[:2], vals[:2]
    else: xs = [W / 2 - 215, W / 2 + 215, None]
    for i, (lab, val) in enumerate(zip(labels, vals)):
        if xs[i] is None: continue
        spaced(c, lab.upper(), xs[i], fy, "Sans-B", 7.5, 2, A); c.setFillColor(P); c.setFont("Sans", 11); c.drawCentredString(xs[i], fy - 15, val)
    # signatures
    sy = 92
    for x, ttl in ((W / 2 - 200, w.get("sign1_title", "Authorised Signatory")), (W / 2 + 200, w.get("sign2_title", "Event Coordinator"))):
        c.setStrokeColor(P); c.setLineWidth(0.9); c.line(x - 95, sy + 18, x + 95, sy + 18)
        c.setFillColor(P); c.setFont("Sans-B", 9.5); c.drawCentredString(x, sy + 5, "[NAME]")
        spaced(c, ttl.upper(), x, sy - 8, "Sans", fit(ttl.upper(), "Sans", 7, 175), 1.2, A)
    # seal
    seal(c, W / 2, 140, D, rank)
    # certificate id + QR (bottom corners inside the frame)
    if "certificate_id" in ext:
        c.setFillColor(HexColor("#6B7280")); c.setFont("Sans-B", 7); c.drawString(m + 80, m + 30, w.get("field3_label", "Certificate ID").upper() + ":  PH-[YEAR]-[NNNNN]")
    if "qr_verify" in ext:
        q = qr.QrCodeWidget("https://placementhub.in/verify/PH-YEAR-NNNNN"); b = q.getBounds(); s = 46
        dr = Drawing(s, s, transform=[s / (b[2] - b[0]), 0, 0, s / (b[3] - b[1]), 0, 0]); q.barFillColor = P; dr.add(q)
        renderPDF.draw(dr, c, W - m - 36 - s, m + 36)
        c.setFillColor(HexColor("#6B7280")); c.setFont("Sans", 7); c.drawString(m + 80, m + 20, w.get("verify_line", "Scan the QR code to verify this certificate."))
    c.showPage(); c.save()

if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--key-file"); ap.add_argument("--from-json")
    ap.add_argument("--out", default=os.path.join(HERE, "PlacementHub_Certificate_winner_kimi.pdf"))
    a = ap.parse_args()
    if a.from_json: spec = json.load(open(a.from_json, encoding="utf8"))
    elif a.key_file:
        spec = ask_kimi(read_key(a.key_file)); json.dump(spec, open(os.path.join(HERE, "kimi_cert.json"), "w", encoding="utf8"), indent=2, ensure_ascii=False); print("Saved kimi_cert.json")
    else: sys.exit("Pass --key-file (ask Kimi) or --from-json (redraw)")
    draw(spec, a.out, os.path.join(HERE, "placementhub_logo_clear.png"))
    import fitz; fitz.open(a.out)[0].get_pixmap(dpi=110).save(a.out.replace(".pdf", ".png")); print("Saved", a.out)
