"""Draws the three logo options as SVG files and one comparison page."""
from pathlib import Path
NAVY, GREEN, MINT, WHITE = '#14213d', '#0b5d4b', '#5fd0ae', '#ffffff'

# Each mark sits on a 64-unit grid: a = main colour, b = accent, c = background showing through.
def agree(a, b, c):
    return (f'<path fill="{a}" d="M8 8h9v48H8zM22 8h9v48h-9z"/>'
            f'<path fill="{b}" d="M44 8h12L37 32l19 24H44L31 39.6V24.4z"/>')
def tick(a, b, c):
    return (f'<path fill="{a}" d="M8 8h10v48H8zM35.5 38.5l7-8.8L57 56H45z"/>'
            f'<path fill="{b}" d="M18 25.5L28.5 36 47 8h12L30 50.5 18 38.5z"/>')
def form(a, b, c):
    return (f'<path fill="{a}" d="M14 4h27l13 13v39a4 4 0 0 1-4 4H14a4 4 0 0 1-4-4V8a4 4 0 0 1 4-4z"/>'
            f'<path fill="{b}" d="M41 4l13 13H41z"/>'
            f'<path fill="{c}" d="M19 24h7v11l10-11h9L33 37l13 15h-9L26 39.5V52h-7z"/>')

OPTIONS = [
    ('A', 'Two counts agree', 'two-counts-agree', agree, 'Two identical bars are two observers with the same figures. The arms join them into a K.', 'Recommended'),
    ('B', 'Tick K', 'tick-k', tick, 'A tick runs through the K. Understood at once, but many brands use a tick.', ''),
    ('C', 'Signed form', 'signed-form', form, 'A K cut out of a folded sheet. Closest to the icon you have today.', ''),
]
def svg(draw, a, b, c, size=None, cls=''):
    dim = f' width="{size}" height="{size}"' if size else ''
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"{dim} class="{cls}" aria-hidden="true">{draw(a, b, c)}</svg>'

cols = ''
for letter, name, slug, draw, idea, tag in OPTIONS:
    for kind, args in {'colour': (NAVY, GREEN, WHITE), 'one-colour': (NAVY, NAVY, WHITE), 'reversed': (WHITE, MINT, NAVY)}.items():
        Path(f'{slug}-{kind}.svg').write_text(svg(draw, *args).replace(' class=""', '').replace(' aria-hidden="true"', ''), encoding='utf-8')
    full = lambda s: svg(draw, NAVY, GREEN, WHITE, s)
    rev = lambda s: svg(draw, WHITE, MINT, NAVY, s)
    cols += f'''<article>
<header><h2>{letter}. {name}</h2>{f'<b class="tag">{tag}</b>' if tag else ''}<p>{idea}</p></header>
<div class="box hero">{full(200)}</div>
<div class="box lock">{full(56)}<span class="wm">KTrack</span></div>
<div class="two"><div class="box mono">{svg(draw, NAVY, NAVY, WHITE, 76)}</div><div class="box mono dark">{rev(76)}</div></div>
<h3>Website header</h3>
<div class="site"><i>Unofficial citizen tally. Only the IEBC declares results.</i><div>{full(28)}<strong>KTrack</strong><span class="join">Join</span></div></div>
<h3>Browser tab</h3>
<div class="chrome"><div class="tab">{full(16)}<span>KTrack: unofficial citizen tally</span></div></div>
<h3>Phone home screen</h3>
<div class="phone"><figure><div class="app navy">{rev(44)}</div><figcaption>KTrack</figcaption></figure><figure><div class="app">{full(44)}</div><figcaption>KTrack</figcaption></figure></div>
<h3>Actual sizes: 64, 32, 24 and 16 px</h3>
<div class="box sizes">{full(64)}{full(32)}{full(24)}{full(16)}</div>
</article>'''

Path('index.html').write_text(f'''<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>KTrack logo options</title><style>
*{{box-sizing:border-box;margin:0}}body{{font:16px/1.45 "Segoe UI",system-ui,sans-serif;color:{NAVY};background:#eceff3;padding:48px}}
h1{{font-size:36px;letter-spacing:-.02em;line-height:1.1}}.intro{{margin:8px 0 32px;color:#4b5563}}
main{{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:40px;max-width:1504px}}
article>header{{min-height:112px;position:relative}}h2{{font-size:24px;line-height:1.2}}header p{{margin-top:8px;color:#4b5563}}
.tag{{position:absolute;right:0;top:3px;font-size:14px;color:{GREEN}}}
h3{{font-size:14px;margin:24px 0 8px;color:#4b5563}}svg{{display:block;flex:none}}
.box{{background:#fff;display:flex;align-items:center;justify-content:center}}.hero{{height:320px}}
.lock{{height:128px;gap:16px;margin-top:8px}}.wm{{font-size:52px;font-weight:700;letter-spacing:-.03em;line-height:1}}
.two{{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px}}.mono{{height:136px}}.dark{{background:{NAVY}}}
.site{{background:#fff}}.site i{{display:block;background:{NAVY};color:#fff;font:600 12px/26px "Segoe UI",sans-serif;text-align:center}}
.site div{{display:flex;align-items:center;gap:10px;padding:10px 16px;font-size:20px}}.join{{margin-left:auto;background:{GREEN};color:#fff;font-size:15px;font-weight:600;padding:8px 16px;border-radius:6px}}
.chrome{{background:#cfd5de;padding:8px 8px 0}}.tab{{background:#fff;border-radius:8px 8px 0 0;width:272px;max-width:100%;display:flex;gap:8px;align-items:center;padding:9px 12px;font-size:13px;white-space:nowrap}}
.phone{{background:#53687a;padding:20px;display:flex;justify-content:center;gap:40px}}figure{{text-align:center;color:#fff;font-size:13px}}
.app{{width:72px;height:72px;border-radius:17px;background:#fff;display:grid;place-items:center;margin-bottom:6px}}.navy{{background:{NAVY}}}
.sizes{{gap:32px;height:104px}}@media(max-width:1000px){{body{{padding:20px}}main{{grid-template-columns:minmax(0,1fr)}}article>header{{min-height:0;margin-bottom:16px}}}}
</style><h1>KTrack logo options</h1><p class="intro">The same uses for each, so you can compare like with like. Drafts to refine.</p><main>{cols}</main></html>''', encoding='utf-8')
