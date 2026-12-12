"""Browser check: clicks every path, checks console errors, and asserts equal spacing gaps.
Run: python3 tests/browser_check.py   (needs Playwright with Chromium)"""
import asyncio, os, sys
from playwright.async_api import async_playwright
VIEWS = ['home', 'order', 'kitchen', 'counter', 'office', 'reports']
URL = 'file://' + os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'docs', 'index.html'))
fails = []
def check(ok, msg):
    print(('  ok   ' if ok else '  FAIL ') + msg)
    if not ok: fails.append(msg)

GAPS = """() => {
  const vis = e => e.offsetParent !== null;
  const out = {sec: [], head: [], label: [], field: [], hasTools: !!document.querySelector('#demo-tools')};
  const secs = [...document.querySelectorAll('.page')].filter(vis).flatMap(p => [...p.querySelectorAll('.sec')].filter(vis));
  for (let i = 1; i < secs.length; i++) { if (secs[i].parentElement === secs[i-1].parentElement || secs[i].parentElement.id === 'owner-body') out.sec.push(secs[i].getBoundingClientRect().top - secs[i-1].getBoundingClientRect().bottom); }
  secs.forEach(s => { const h = s.querySelector(':scope > h2'); if (h && h.nextElementSibling) out.head.push(h.nextElementSibling.getBoundingClientRect().top - h.getBoundingClientRect().bottom);
    const sm = s.querySelector(':scope > details[open] > summary'); if (sm) { const b = s.querySelector('.secbody'); if (b && b.firstElementChild) out.head.push(b.firstElementChild.getBoundingClientRect().top - sm.getBoundingClientRect().bottom); } });
  document.querySelectorAll('.page .field > label, .page .field > .lbl').forEach(l => { if (!vis(l)) return; const n = l.nextElementSibling; out.label.push(n.getBoundingClientRect().top - l.getBoundingClientRect().bottom); });
  document.querySelectorAll('.page .sec > .field + .field, .page .secbody > .field + *').forEach(f => { if (!vis(f)) return; out.field.push(f.getBoundingClientRect().top - f.previousElementSibling.getBoundingClientRect().bottom); });
  return out; }"""

def same(vals, expect, name):
    r = [round(v, 1) for v in vals]
    check(len(r) > 0 and all(abs(v - expect) <= 0.6 for v in r), f'{name}: {len(r)} gaps, all {expect}px (got {sorted(set(r))})')

CENTRE = """() => {
  const bad = []; const vis = e => e.offsetParent !== null;
  const gaps = (el) => { const r = document.createRange(); r.selectNodeContents(el); const t = r.getBoundingClientRect(), b = el.getBoundingClientRect();
    return [t.top - b.top, b.bottom - t.bottom, t.height]; };
  document.querySelectorAll('.btn, .pill, .tab').forEach(el => { if (!vis(el)) return; const [a, c, h] = gaps(el); if (h && Math.abs(a - c) > 3) bad.push(el.className + ' ' + el.textContent.trim().slice(0, 20) + ' ' + a.toFixed(1) + '/' + c.toFixed(1)); });
  if (window.innerWidth > 760) document.querySelectorAll('table.g th, table.g td').forEach(el => { if (!vis(el)) return;
    if (getComputedStyle(el).verticalAlign !== 'middle') bad.push('cell not middle');
    if (el.querySelector('input,button,span.pill')) return; const [a, c, h] = gaps(el); if (h && Math.abs(a - c) > 2) bad.push('cell ' + el.textContent.trim().slice(0, 20) + ' ' + a.toFixed(1) + '/' + c.toFixed(1));
    if (el.tagName === 'TH' && h > 3 * 22) bad.push('heading three lines ' + el.textContent); });
  return bad; }"""

async def run(p, w, h, mobile):
    b = await p.chromium.launch()
    ctx = await b.new_context(viewport={'width': w, 'height': h}, is_mobile=mobile, has_touch=mobile)
    pg = await ctx.new_page(); logs = []
    pg.on('console', lambda m: logs.append(m.text) if m.type == 'error' and 'ERR_FILE_NOT_FOUND' not in m.text else None)  # missing photos are expected: the placeholder shows
    pg.on('pageerror', lambda e: logs.append(str(e)))
    await pg.goto(URL); await pg.wait_for_timeout(400)
    label = f'{w}px'
    above, below = (40, 12) if w > 640 else (32, 12)
    for view in VIEWS:
        await pg.click(f'nav [data-go={view}]') if view != 'home' else await pg.click('.brandbtn')
        g = await pg.evaluate(GAPS)
        same(g['sec'], above, f'{label} {view}: gap above each section')
        same(g['head'], below, f'{label} {view}: gap under each section heading')
        if g['label']: same(g['label'], 8, f'{label} {view}: label to field')
        if g['field']: same(g['field'], 24, f'{label} {view}: field to field')
    for view in VIEWS:
        await pg.click(f'nav [data-go={view}]') if view != 'home' else await pg.click('.brandbtn')
        bad = await pg.evaluate(CENTRE)
        check(not bad, f'{label} {view}: text centred vertically in buttons, pills, tabs, table cells {bad[:3]}')
    # no demo wording on main screens
    for view in VIEWS:
        await pg.click(f'nav [data-go={view}]') if view != 'home' else await pg.click('.brandbtn')
        txt = (await pg.inner_text('main')).lower()
        check(not any(w_ in txt for w_ in ['demo', 'pretend', 'simulated', 'made-up', 'tricky']), f'{label} {view}: no demo wording in the app')
        widths = await pg.evaluate('''() => { const out = []; document.querySelectorAll('main .sec').forEach(sec => { if (sec.offsetParent === null) return; const f = [...sec.querySelectorAll('input,select,textarea')].filter(e => !e.closest('table') && !['radio','checkbox','hidden'].includes(e.type) && e.offsetParent !== null); if (f.length > 1) out.push(f.map(e => Math.round(e.getBoundingClientRect().width))); }); return out; }''')
        check(all(max(w_) - min(w_) <= 1 for w_ in widths), f'{label} {view}: fields in one block share one width {widths}')
    # order flow
    await pg.click('nav [data-go=order]'); await pg.click('#place')
    check('Fix: add your name' in await pg.inner_text('#err-summary'), f'{label} order: empty form shows Fix messages')
    await pg.click('[data-inc=COUNTRY]'); await pg.fill('#f-name', 'Maya Torres'); await pg.fill('#f-email', 'maya.torres@example.com'); await pg.check('input[value="10:00 am to 11:00 am"]')
    await pg.click('#place'); await pg.wait_for_timeout(1300)
    import re
    check(bool(re.search(r'SM-\d{4}', await pg.inner_text('#confirm'))), f'{label} order: number shown after save')
    for kind, expect in [('race', 'sold out'), ('double', 'already have'), ('cutoff', 'closed')]:
        await pg.click('#demo-tools summary'); await pg.click(f'[data-trick={kind}]'); await pg.wait_for_timeout(1500)
        t = (await pg.inner_text('#order-body')).lower()
        check(expect in t, f'{label} edge case {kind}')
    await pg.click('#demo-tools summary'); await pg.click('#reset'); await pg.wait_for_timeout(200)
    await pg.click('#demo-tools summary'); await pg.click('[data-trick=norace]'); await pg.wait_for_timeout(300)
    check('only 1 was in stock' in (await pg.inner_text('#trace-out')), f'{label} no-lock race shows overselling')
    # role pages
    await pg.evaluate("document.querySelector('#demo-tools').open=true"); await pg.click('#reset'); await pg.wait_for_timeout(200)
    await pg.click('nav [data-go=kitchen]')
    # product images: bad type gives a Fix message, a PNG is kept and can be removed
    await pg.click('nav [data-go=office]'); await pg.click('[data-sub="o:menu"]')
    import base64
    async with pg.expect_file_chooser() as fc:
        await pg.click('[data-img=COUNTRY]')
    await (await fc.value).set_files([{'name': 'x.gif', 'mimeType': 'image/gif', 'buffer': b'GIF89a'}])
    await pg.wait_for_timeout(200)
    check('JPEG or PNG' in await pg.inner_text('#menu-err'), f'{label} images: wrong type gives a Fix message')
    async with pg.expect_file_chooser() as fc:
        await pg.click('[data-img=COUNTRY]')
    await (await fc.value).set_files([{'name': 'x.png', 'mimeType': 'image/png', 'buffer': base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==')}])
    await pg.wait_for_timeout(400)
    check('Image added' in await pg.inner_text('#menu-err') and await pg.locator('[data-img=COUNTRY]').inner_text() == 'Change', f'{label} images: PNG kept, button says Change image')
    check(await pg.locator('[data-img=RYE]').inner_text() in ('Change','Add image'), f'{label} images: other rows keep their own button')
    await pg.click('[data-img-remove=COUNTRY]')
    check(await pg.locator('[data-img=COUNTRY]').inner_text() == 'Add image', f'{label} images: remove goes back to Add image')

    await pg.click('nav [data-go=kitchen]')
    check('items to bake' in await pg.inner_text('#kitchen-body'), f'{label} kitchen: plain-words box with item count')
    await pg.click('[data-sub="k:packing"]')
    check('Maple Ashby' in await pg.inner_text('#kitchen-body'), f'{label} kitchen: packing list shows orders')
    await pg.click('nav [data-go=counter]')
    before = await pg.inner_text('#counter-body')
    await pg.click('[data-open]'); await pg.click('[data-act=collect][data-method=Cash]'); await pg.wait_for_timeout(200)
    check('Collected (1)' in await pg.inner_text('#counter-body'), f'{label} counter: payment taken moves the order to Collected')
    await pg.click('[data-sub="c:collected"]'); await pg.click('[data-act=undo]'); await pg.wait_for_timeout(100)
    check('Collected (0)' in await pg.inner_text('#counter-body'), f'{label} counter: undo puts it back')
    await pg.click('[data-sub="c:tocollect"]'); await pg.click('[data-open]'); await pg.click('[data-act=noshow]')
    check('Not collected (1)' in await pg.inner_text('#counter-body'), f'{label} counter: not collected is counted')
    await pg.click('nav [data-go=reports]')
    check('taken' in await pg.inner_text('#reports-body'), f'{label} reports: plain-words box')
    await pg.select_option('#r-date', 'E0'); await pg.click('[data-sub="r:best"]')
    check('Country loaf' in await pg.inner_text('#reports-body'), f'{label} reports: best sellers for last week')
    await pg.click('[data-sub="r:waste"]')
    check('Seeded rye' in await pg.inner_text('#reports-body'), f'{label} reports: waste lists the not collected items')
    await pg.click('nav [data-go=office]'); await pg.click('[data-sub="o:menu"]'); await pg.select_option('#o-date', 'E3')
    for _ in range(3):
        if await pg.query_selector('input[data-k=active]:checked'): await pg.click('input[data-k=active]:checked')
    await pg.click('[data-sub="o:dates"]'); await pg.click('[data-announce=E3]')
    check('cannot be announced' in await pg.inner_text('#office-body'), f'{label} office: announce blocked with Fix messages')
    await pg.click('[data-sub="o:menu"]'); await pg.select_option('#o-date', 'E3')
    for _ in range(3):
        if await pg.query_selector('input[data-k=active]:not(:checked)'): await pg.click('input[data-k=active]:not(:checked)')
    await pg.click('[data-sub="o:dates"]'); await pg.click('[data-announce=E3]')
    check('now open for orders' in await pg.inner_text('#office-body'), f'{label} office: announce works once checks pass')
    ow = await pg.evaluate('document.documentElement.scrollWidth - window.innerWidth')
    check(ow <= 0, f'{label}: no sideways scroll')
    check(not logs, f'{label}: no console errors {logs}')
    await b.close()

async def main():
    async with async_playwright() as p:
        await run(p, 1280, 900, False); await run(p, 390, 844, True)
    print('\nbrowser check:', 'FAILED' if fails else 'passed'); sys.exit(1 if fails else 0)
asyncio.run(main())
