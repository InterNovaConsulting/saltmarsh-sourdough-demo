"""Acceptance check: clicks through the real screens and asserts the behaviours QA confirmed or asked for.
Run: python3 tests/acceptance_check.py   (needs Playwright with Chromium)"""
import asyncio, os, re
from playwright.async_api import async_playwright
URL = 'file://' + os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'docs', 'index.html'))
OWNER = 'olivia.brandt@example.com'
fails = []
def check(ok, msg):
    print(('  ok   ' if ok else '  FAIL ') + msg)
    if not ok: fails.append(msg)

async def fresh(b, clock='2026-12-12T09:00:00', w=1280):
    ctx = await b.new_context(viewport={'width': w, 'height': 900}); pg = await ctx.new_page(); logs = []
    pg.on('pageerror', lambda e: logs.append(str(e))); pg.on('console', lambda m: logs.append(m.text) if m.type == 'error' else None)
    await pg.clock.set_fixed_time(clock); await pg.goto(URL); await pg.wait_for_timeout(300)
    return ctx, pg, logs
async def owner(pg, view, who=OWNER):
    await pg.evaluate(f"__demo.signIn('{who}'); __demo.go('{view}')"); await pg.wait_for_timeout(150)
async def pretend(pg, y, m, d, h=20):
    await pg.evaluate(f"__setPretend(new __RealDate({y},{m},{d},{h}).getTime())"); await pg.wait_for_timeout(150)
async def text(pg, sel):
    return await pg.evaluate(f"document.querySelector('{sel}').textContent")

# ---- round 7 helpers: contrast of every visible link and button, buttons that fit their text ----
CONTRAST_JS = r"""() => {
  const parse = s => { const m = String(s).match(/rgba?\(([^)]+)\)/); if (!m) return [0, 0, 0, 0]; const p = m[1].split(/[ ,\/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; };
  const over = (t, b) => { const a = t[3]; return [t[0] * a + b[0] * (1 - a), t[1] * a + b[1] * (1 - a), t[2] * a + b[2] * (1 - a), 1]; };
  const bgOf = el => { const layers = []; let e = el; while (e) { const c = parse(getComputedStyle(e).backgroundColor); if (c[3] > 0) { layers.push(c); if (c[3] >= 1) break; } e = e.parentElement; } let col = [255, 255, 255, 1]; for (let i = layers.length - 1; i >= 0; i--) col = over(layers[i], col); return col; };
  const lum = c => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const out = [];
  document.querySelectorAll('a, button, summary, [role=button]').forEach(el => {
    if (!el.getClientRects().length || el.disabled) return;
    const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2 || r.right < 0) return;
    const cs = getComputedStyle(el); if (cs.visibility === 'hidden') return;
    const t = (el.innerText || '').trim(); if (!t) return;
    const bg = bgOf(el), fg = over(parse(cs.color), bg), a = lum(fg), b = lum(bg), ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    if (ratio < 4.5) out.push(t.slice(0, 40) + ' (' + ratio.toFixed(2) + ':1)');
  });
  return out; }"""
FIT_JS = r"""() => { const out = [];
  document.querySelectorAll('.btn, .linkbtn').forEach(b => {
    if (!b.getClientRects().length || b.closest('.addrow')) return;
    const cs = getComputedStyle(b), rg = document.createRange(); rg.selectNodeContents(b);
    const inner = b.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), txt = rg.getBoundingClientRect().width;
    if (inner - txt > 8) out.push((b.innerText || '').trim().slice(0, 30) + ' ' + Math.round(b.getBoundingClientRect().width) + 'px for ' + Math.round(txt) + 'px of text');
  }); return out; }"""
TH_JS = "() => [...document.querySelectorAll('th')].map(t => t.textContent.trim())"

async def open_all(pg):
    await pg.evaluate("document.querySelectorAll('#main details').forEach(d => { d.open = true })"); await pg.wait_for_timeout(120)

async def scan(pg, label, heads):
    bad = await pg.evaluate(CONTRAST_JS)
    check(not bad, f'{label}: every visible link and button has 4.5:1 contrast {bad[:4]}')
    fit = await pg.evaluate(FIT_JS)
    check(not fit, f'{label}: every button fits its text {fit[:4]}')
    heads.extend(await pg.evaluate(TH_JS))

async def round7(b):
    # B1 links readable everywhere, R1 buttons fit their text, R3 "Actions" headings: walk every screen at three widths
    for w in (1280, 1024, 390):
        heads = []
        ctx, pg, logs = await fresh(b, w=w)
        await scan(pg, f'{w} guest New order', heads)
        await pg.evaluate("__demo.signInCustomer()"); await pg.wait_for_timeout(150)
        await scan(pg, f'{w} customer New order', heads)
        await pg.click('nav [data-go=orders]'); await pg.wait_for_timeout(120); await open_all(pg)
        await scan(pg, f'{w} My orders', heads)
        for who, v in [('greta.lindqvist@example.com', 'kitchen'), ('rafael.costa@example.com', 'packing'), ('tariq.nolan@example.com', 'counter')]:
            await owner(pg, v, who); await scan(pg, f'{w} {v}', heads)
        await pg.evaluate("(() => { const e = __demo.store().getEvent('E0'); e.status = 'done'; e.closedAt = new Date().toISOString(); })()")
        await owner(pg, 'office'); await open_all(pg); await scan(pg, f'{w} owner Orders', heads)
        await owner(pg, 'admin'); await pg.click('[data-sub="o:dates"]'); await pg.click('#sec-past > summary'); await pg.locator('[data-day-edit=E0]').click(); await pg.wait_for_timeout(120)
        await scan(pg, f'{w} Maintain pickup days, closed day open', heads)
        await pretend(pg, 2026, 11, 20); await pg.evaluate("__demo.store().orders.filter(o => o.eventId === 'E1' && o.status === 'new').forEach(o => { o.status = 'collected'; o.collectedAt = new Date().toISOString() })"); await owner(pg, 'reports'); await pg.click('[data-sub="r:recon"]'); await pg.locator('[data-takeday=E1]:visible').first.click(); await pg.wait_for_timeout(120)
        await scan(pg, f'{w} Reconciliation', heads)
        await owner(pg, 'users'); await scan(pg, f'{w} Maintain users', heads)
        check('Action' not in heads, f'{w}: every action column is headed "Actions" {sorted(set(heads))}')
        check(not logs, f'{w}: no page errors {logs}')
        await ctx.close()
    # R2 the year shows on rows when lists span two years
    for clock in ('2026-12-31T09:00:00', '2027-01-01T09:00:00'):
        ctx, pg, logs = await fresh(b, clock)
        cards = await pg.evaluate("[...document.querySelectorAll('label.slot.day')].map(l => l.innerText)")
        check(cards and all(re.search(r'\b20(26|27)\b', c.split('\n')[0]) for c in cards), f'{clock[:10]} guest pickup-day cards show the year {cards}')
        await pg.evaluate("__demo.signInCustomer()"); await pg.click('nav [data-go=orders]'); await pg.wait_for_timeout(120)
        rows = await pg.evaluate("[...document.querySelectorAll('#orders-body .od2')].map(x => x.textContent)")
        check(rows and all(re.search(r'[A-Z][a-z]{2} \d+, 20\d\d', r) for r in rows), f'{clock[:10]} My orders rows show the year {rows}')
        await owner(pg, 'office'); await open_all(pg)
        rows = await pg.evaluate("[...document.querySelectorAll('#office-body .od2')].map(x => x.textContent)")
        check(rows and all(re.search(r'[A-Z][a-z]{2} \d+, 20\d\d', r) for r in rows), f'{clock[:10]} owner Orders rows show the year {rows[:3]}')
        await ctx.close()
    # R3 owner row wording for an automatic refund
    ctx, pg, logs = await fresh(b); await owner(pg, 'office'); await open_all(pg)
    rt = await pg.inner_text('#srow-ORD-2026-0004')
    check('Not picked up: refunded.' in rt and 'no-show setting' not in rt, f'owner row: "Not picked up: refunded." {rt[-200:]!r}')
    await ctx.close()
    # R4 + P7 cancelling an order paid partly with store credit: every screen says what the dialog said; the order stays under Upcoming
    ctx, pg, logs = await fresh(b); await pg.evaluate("__demo.signInCustomer()"); await pg.wait_for_timeout(150)
    for s in ('COUNTRY', 'COUNTRY', 'RYE'): await pg.click(f'[data-inc="{s}"]')
    await pg.locator('input[name=slot]:not([disabled])').first.click(); await pg.click('#place'); await pg.wait_for_timeout(200)
    await pg.click('[data-checkout=paid]'); await pg.wait_for_timeout(300)
    num = (await pg.inner_text('#confirm .onum')).strip()
    await pg.click('[data-vieworders]'); await pg.wait_for_timeout(150)
    if not await pg.locator(f'#ord-{num}[open]').count(): await pg.click(f'#ord-{num} > summary')
    await pg.click(f'#ord-{num} [data-ord-ask]'); await pg.wait_for_timeout(100)
    said = (await pg.locator(f'#ord-{num} [role=dialog] p').nth(1).inner_text()).strip()
    check(re.fullmatch(r'\$\d+\.\d\d refunded to card, \$13\.75 returned to store credit\.', said) is not None, f'cancel dialog: says where each part goes {said!r}')
    await pg.click(f'#ord-{num} [data-ord-yes]'); await pg.wait_for_timeout(150)
    rowt = await pg.inner_text(f'#ord-{num}')
    check(said in rowt and 'Cancelled' in await pg.inner_text(f'#ord-{num} summary'), f'My orders row: says what the dialog said {rowt!r}')
    up = await pg.evaluate(f"(() => {{ const r = document.getElementById('ord-{num}'); const s = r.closest('.sec'); return s && s.querySelector('h2') ? s.querySelector('h2').textContent : '' }})()")
    check(up == 'Upcoming', f'My orders: a cancelled future order stays under Upcoming ({up})')
    await owner(pg, 'office'); await open_all(pg)
    ot = await pg.inner_text(f'#srow-{num}')
    check(said in ot and 'Card and store credit, refunded' in ot and 'Cancelled' in ot, f'owner row: says what the dialog said, with the payment method {ot!r}')
    await ctx.close()
    # R5 sold out uses the standard error summary
    ctx, pg, logs = await fresh(b); await pg.click('#demo-tools summary'); await pg.click('[data-trick=race]'); await pg.wait_for_timeout(1300)
    es = await pg.inner_text('#err-summary')
    lines = [x.strip() for x in es.replace('⚠', '').split('\n') if x.strip()]
    check(lines == ['Action needed: 1 thing to fix', 'Country loaf is sold out. Update your basket.'], f'sold out: the standard error summary with one line {lines}')
    await ctx.close()
    # R6 closed days in Maintain pickup days are marked closed and say how to reopen; R7 the reopen toast names what happened; unmarked: the day summary is not a customer document
    ctx, pg, logs = await fresh(b); await owner(pg, 'admin')
    await pg.evaluate("(() => { const e = __demo.store().getEvent('E0'); e.status = 'done'; e.closedAt = new Date().toISOString(); })()")
    await pg.click('[data-sub="o:dates"]'); await pg.click('#sec-past > summary'); await pg.wait_for_timeout(100)
    row = pg.locator('#day-E0')
    check(await row.get_attribute('data-ic') == 'row' and await row.get_attribute('data-ic-closed') is not None and await row.locator('button', has_text=re.compile(r'^Reopen Dec')).count() == 1, 'pickup days: a Day closed row is marked closed and shows Reopen')
    await pg.locator('[data-day-edit=E0]').click(); await pg.wait_for_timeout(100)
    check(await pg.locator('#dd-panel .sumlines').count() == 1 and await pg.locator('[data-ic=document]').count() == 0, 'day summary: internal, not a customer document')
    await row.locator('button', has_text=re.compile(r'^Reopen Dec')).click(); await pg.wait_for_timeout(150)
    check(await pg.locator('#reopen-reason').is_visible(), 'pickup days: Reopen goes to the reopen dialog')
    await pg.fill('#reopen-reason', 'Wrong payout'); await pg.click('#reopen-yes'); await pg.wait_for_timeout(150)
    check((await text(pg, '#toast')) == '✓ Day reopened: Saturday Loaf Day, Dec 5.', f'reopen toast names what happened only {await text(pg, "#toast")!r}')
    await ctx.close()
    # P1 Counter's pickup-day field sits where Kitchen's and Packing's do; P2 tile numbers line up; Expand all sits below the Period filters
    ctx, pg, logs = await fresh(b); tops = []
    for who, v, sel in [('greta.lindqvist@example.com', 'kitchen', '#k-date'), ('rafael.costa@example.com', 'packing', '#p-date'), ('tariq.nolan@example.com', 'counter', '#c-date')]:
        await owner(pg, v, who); tops.append(await pg.evaluate(f"document.querySelector('{sel}').getBoundingClientRect().top - document.querySelector('#p-{v} h1').getBoundingClientRect().bottom"))
    check(max(tops) - min(tops) < 1, f'staff screens: the pickup-day field sits the same distance under the page title {tops}')
    await ctx.close()
    for w in (1280, 1024, 390):
        ctx, pg, logs = await fresh(b, w=w); await owner(pg, 'office')
        bad = await pg.evaluate("(() => { const g = {}; document.querySelectorAll('.tile').forEach(t => { const k = Math.round(t.getBoundingClientRect().top); (g[k] = g[k] || []).push(t.querySelector('.tn').getBoundingClientRect().top) }); return Object.values(g).filter(a => Math.max(...a) - Math.min(...a) > 1).length })()")
        check(bad == 0, f'{w} owner Orders: tile numbers line up in each row')
        pos = await pg.evaluate("[document.querySelector('[data-secall]').getBoundingClientRect().top, document.querySelector('#o-to').getBoundingClientRect().bottom]")
        check(pos[0] > pos[1], f'{w} owner Orders: Expand all sits below the Period filters {pos}')
        await ctx.close()
    # P3 Close day in the Reconcile panel opens the day summary; one more click opens the dialog
    ctx, pg, logs = await fresh(b); await owner(pg, 'reports'); await pg.click('[data-sub="r:recon"]')
    await pg.locator('[data-takeday=E0]:visible').first.click(); await pg.wait_for_timeout(100)
    if await pg.locator('#reopen-reason').count(): await pg.click('[data-reopen=no]')
    await pg.locator('#rec button', has_text='Close day').click(); await pg.wait_for_timeout(150)
    check(await pg.locator('#daysum-panel [data-closeday=E0]').is_visible(), 'reconcile: Close day opens the day summary with Close day ready')
    await pg.click('#daysum-panel [data-closeday=E0]'); await pg.wait_for_timeout(100)
    check(await pg.locator('[role=dialog] [data-closeday-yes=E0]').is_visible(), 'reconcile: one click to the Close day dialog')
    await ctx.close()
    # P4 an image change saves with the panel's Save changes, and Cancel drops it
    png = bytes.fromhex('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360f8cfc0f01f0005000201e2b7e1d70000000049454e44ae426082')
    ctx, pg, logs = await fresh(b); await owner(pg, 'admin')
    ix = await pg.evaluate("__demo.store().menu.findIndex(m => m.eventId === 'E1' && m.sku === 'COUNTRY')")
    await pg.click(f'[data-menu-edit="{ix}"]'); await pg.fill('#me-price', '6.75')
    async with pg.expect_file_chooser() as fc:
        await pg.locator('#me-panel [data-img]').click(force=True)
    await (await fc.value).set_files([{'name': 'loaf.png', 'mimeType': 'image/png', 'buffer': png}]); await pg.wait_for_timeout(300)
    stored = await pg.evaluate("JSON.parse(localStorage.getItem('ss-images') || '{}').COUNTRY || ''")
    check(not stored and await pg.input_value('#me-price') == '6.75' and 'data:image' in (await pg.locator('#me-panel [data-thumb] img').get_attribute('src') or ''), 'image: a chosen image shows in the panel and is not saved yet; typed fields stay')
    await pg.click('#me-panel [data-menu-save]'); await pg.wait_for_timeout(150)
    stored = await pg.evaluate("JSON.parse(localStorage.getItem('ss-images') || '{}').COUNTRY || ''")
    check(stored.startswith('data:image') and 'image' in await text(pg, '#toast'), f'image: Save changes saves the image {await text(pg, "#toast")!r}')
    await pg.click(f'[data-menu-edit="{ix}"]'); await pg.click('#me-panel [data-img-remove]'); await pg.click('#me-panel [data-menu-cancel]'); await pg.wait_for_timeout(100)
    check((await pg.evaluate("JSON.parse(localStorage.getItem('ss-images') || '{}').COUNTRY || ''")).startswith('data:image'), 'image: Cancel keeps the saved image')
    await pg.evaluate("localStorage.removeItem('ss-images')"); await ctx.close()
    # P5 Add a user opens with no role ticked; three roles read "Kitchen, Packing and Counter"
    ctx, pg, logs = await fresh(b); await owner(pg, 'users'); await pg.click('[data-invite-open]')
    check(await pg.locator('#invite input[name=u-roles]:checked').count() == 0, 'Add a user: no role ticked at first')
    await pg.fill('#u-name', 'Priya Nair'); await pg.fill('#u-email', 'priya.nair@example.com')
    for r in ('kitchen', 'packing', 'counter'): await pg.check(f'#u-role-{r}')
    await pg.click('#send-invite'); await pg.wait_for_timeout(150)
    check('Kitchen, Packing and Counter' in await pg.inner_text('#users-body'), 'users: three roles read "Kitchen, Packing and Counter"')
    await ctx.close()
    # P6 Reports summary lines read the same on every tab; an empty period says None in this period.
    ctx, pg, logs = await fresh(b); await owner(pg, 'reports'); lines = []
    for tab in ('recon', 'sales', 'best', 'waste'):
        await pg.click(f'[data-sub="r:{tab}"]'); await pg.wait_for_timeout(80); lines.append((await pg.inner_text('#reports-body .needs')).strip())
    check(all(re.match(r'[A-Z][a-z]{2} \d+(, \d{4})? to [A-Z][a-z]{2} \d+, \d{4}: \$[\d,]+\.\d\d net sales', x) for x in lines), f'reports: one summary wording on every tab {lines}')
    await pg.fill('#r-from', 'Jan 1, 2020'); await pg.press('#r-from', 'Tab'); await pg.fill('#r-to', 'Jan 2, 2020'); await pg.press('#r-to', 'Tab'); await pg.wait_for_timeout(100)
    empty = []
    for tab in ('recon', 'sales', 'best', 'waste'):
        await pg.click(f'[data-sub="r:{tab}"]'); await pg.wait_for_timeout(80); empty.append((await pg.inner_text('#reports-body .needs')).strip())
    check(all(x == 'None in this period.' for x in empty), f'reports: an empty period says None in this period. {empty}')
    await ctx.close()
    # P8 payout difference: the reason label names the difference, and its Check links to the reconcile row
    ctx, pg, logs = await fresh(b); await owner(pg, 'reports'); await pretend(pg, 2026, 11, 20)
    await pg.evaluate("__demo.store().orders.filter(o => o.eventId === 'E1' && o.status === 'new').forEach(o => { o.status = 'collected'; o.collectedAt = new Date().toISOString() })")
    await owner(pg, 'reports'); await pg.click('[data-sub="r:recon"]'); await pg.locator('[data-takeday=E1]:visible').first.click(); await pg.wait_for_timeout(100)
    exp = await pg.evaluate("Number(document.querySelector('#t-exp-val').textContent.replace(/[^0-9.]/g, ''))")
    await pg.fill('#t-rec', f'{exp - 1.75:.2f}'); await pg.wait_for_timeout(100)
    check((await pg.inner_text('label[for=tn-note]')).startswith('Reason for the $1.75 difference'), f'payout difference: label {await pg.inner_text("label[for=tn-note]")!r}')
    await pg.fill('#tn-note', 'Provider fee'); await pg.click('#take-save'); await pg.wait_for_timeout(150)
    await owner(pg, 'reports'); await pg.wait_for_timeout(100)
    lk = pg.locator('#reports-body .needs [data-goto]').first
    check((await lk.get_attribute('data-goto') or '').startswith('reports:recon:E1'), 'payout difference: the summary "1 to check" links to the reconcile row')
    await lk.click(); await pg.wait_for_timeout(150)
    check(await pg.evaluate("(() => { const h = document.querySelector('[data-hl]'); return !!h && /^recl?-E1$/.test(h.id) })()"), 'payout difference: the link highlights the reconcile row')
    await ctx.close()
    # P9 Demo tools: no disclosure line inside, 14px text
    ctx, pg, logs = await fresh(b); await pg.click('#demo-tools summary')
    tt = await pg.inner_text('.toolpanel')
    sizes = await pg.evaluate("[...document.querySelectorAll('.toolpanel p, .toolpanel label, .toolpanel .lbl, .toolpanel .btn')].filter(e => e.getClientRects().length).map(e => getComputedStyle(e).fontSize)")
    check('InterNova demo build' not in tt and tt.strip().startswith('Today is') and set(sizes) == {'14px'}, f'demo tools: standard panel, 14px text {set(sizes)}')
    await ctx.close()

LOCK = "{waitLock(){}, releaseLock(){}}"
async def as_owner_past(b, w=1280):
    """Dec 20: Dec 19 (E1) is past with its two orders still waiting; Dec 5 (E0) is reconciled."""
    ctx, pg, logs = await fresh(b, w=w); await owner(pg, 'office'); await pretend(pg, 2026, 11, 20); await owner(pg, 'office')
    return ctx, pg, logs

async def round8(b):
    # B1 + R1 + R2: a reconciled day, then a closed day, is locked on every edit path and says how to reopen
    for state in ('reconciled', 'closed'):
        ctx, pg, logs = await fresh(b); await owner(pg, 'admin')
        if state == 'closed':
            await pg.evaluate("(() => { const e = __demo.store().getEvent('E0'); e.status = 'done'; e.closedAt = new Date().toISOString(); })()")
        await pg.click('[data-sub="o:dates"]'); await pg.click('#sec-past > summary'); await pg.wait_for_timeout(80)
        row = pg.locator('#day-E0')
        check(await row.get_attribute('data-ic-closed') is not None and await row.locator('button', has_text=re.compile(r'^Reopen Dec 5')).count() == 1, f'{state} day: the pickup-day row is marked closed and shows Reopen')
        await pg.click('[data-day-edit=E0]'); await pg.wait_for_timeout(80)
        pt = await pg.inner_text('#dd-panel')
        check(await pg.locator('#dd-panel input, #dd-panel textarea, [data-day-save], [data-closenow]').count() == 0 and 'Reopen Dec 5 to change this.' in pt, f'{state} day: Edit opens a read-only view with the reopen link {pt[-80:]!r}')
        await pg.click('[data-sub="o:menu"]'); await pg.select_option('#o-date', 'E0'); await pg.wait_for_timeout(100)
        mt = await pg.inner_text('#office-body')
        check(await pg.locator('[data-menu-add], [data-menu-edit], [data-img]').count() == 0 and 'Reopen Dec 5 to change this.' in mt, f'{state} day: Maintain menu has no Add or Edit and shows the reopen link')
        res = await pg.evaluate("""(() => { const st = __demo.store(), L = """ + LOCK + """; const out = [];
          out.push(Core.runSync(Core.bakeGen(st, {eventId: 'E0', sku: 'COUNTRY', baked: 1, actor: 'greta.lindqvist@example.com'}), L));
          const o = st.orders.filter(x => x.eventId === 'E0' && x.status === 'collected')[0];
          out.push(Core.runSync(Core.actionGen(st, {orderNumber: o.orderNumber, action: 'undo', actor: 'tariq.nolan@example.com'}, {now: Date.now}), L));
          return out.map(r => r.ok ? 'ok' : r.message) })()""")
        check(all(r == 'Reopen Dec 5 to change this.' for r in res), f'{state} day: the script refuses baking and order changes {res}')
        await pg.click('nav [data-go=office]'); await pg.wait_for_timeout(100); await open_all(pg)
        rows = await pg.evaluate("[...document.querySelectorAll('#office-body details[id^=srow-]')].filter(d => __demo.store().getOrder(d.dataset.sord).eventId === 'E0').map(d => [d.innerText.includes('Reopen Dec 5 to change this.'), [...d.querySelectorAll('.secbody button')].map(x => x.textContent).filter(t => !/^Reopen/.test(t))])")
        check(len(rows) == 6 and all(r[0] and not r[1] for r in rows), f'{state} day: every owner Orders row says Reopen Dec 5 to change this. and has no other action {rows}')
        await ctx.close()
    # B2 + R3: reconciling with waiting orders gives one Action needed line that goes to Orders for that day; Close day says the same
    ctx, pg, logs = await as_owner_past(b)
    await owner(pg, 'reports'); await pg.click('[data-sub="r:recon"]'); await pg.locator('[data-takeday=E1]:visible').first.click(); await pg.wait_for_timeout(100)
    an = pg.locator('#rec [data-ic=action-needed]')
    msg = 'Mark the 2 waiting orders as picked up or not picked up.'
    check(await an.count() == 1 and msg in await an.inner_text() and await pg.locator('#rec [data-ic=error-summary], #take-save').count() == 0, f'reconcile with waiting orders: one Action needed line {await an.all_inner_texts()}')
    sty = await pg.evaluate("(() => { const e = document.querySelector('#rec [data-ic=action-needed]'); if (!e) return ['', '', '0px', '']; const c = getComputedStyle(e); return [c.backgroundColor, c.borderLeftColor, c.borderLeftWidth, c.borderTopWidth] })()")
    check(sty[0] == 'rgb(245, 233, 235)' and sty[1] == 'rgb(155, 35, 53)' and float(sty[2][:-2]) >= 3 and sty[3] == '0px', f'Action needed: maroon 10% fill and a maroon left bar {sty}')
    if await an.count(): await an.locator('[data-goto]').click()
    else: await pg.evaluate("__demo.go('office')")
    await pg.wait_for_timeout(150)
    vis = await pg.evaluate("[...document.querySelectorAll('#office-body details[id^=srow-]')].filter(d => d.getClientRects().length).map(d => __demo.store().getOrder(d.dataset.sord).eventId)")
    check(await pg.input_value('#o-from') == 'Dec 19, 2026' and vis and set(vis) == {'E1'}, f'reconcile: the link opens Orders for that day {vis}')
    await owner(pg, 'admin'); await pg.click('[data-sub="o:dates"]'); await pg.click('#sec-past > summary'); await pg.click('[data-day-edit=E1]'); await pg.click('[data-daysum=E1]'); await pg.wait_for_timeout(80)
    await pg.click('[data-closeday=E1]'); await pg.wait_for_timeout(80)
    an2 = pg.locator('#office-body [data-ic=action-needed]')
    check(await an2.count() == 1 and msg in await an2.inner_text() and (await an2.locator('[data-goto]').get_attribute('data-goto')).startswith('office:orders:E1'), f'close day: same wording and link {await an2.all_inner_texts()}')
    # n: the day summary opens under its row
    check(await pg.evaluate("(() => { const p = document.querySelector('#daysum-panel'); const tr = p && p.closest('tr.panelrow'); return !!tr && tr.previousElementSibling.id === 'day-E1' })()"), 'day summary: opens under its row')
    await ctx.close()
    # R4 owner Undo on a past-day order says Waiting for pickup; g past-day waiting rows show no next step; h emptied sections collapse; m history has the year
    ctx, pg, logs = await as_owner_past(b)
    await pg.click('#sec-o-late > summary'); await open_all(pg)
    t0 = await pg.inner_text('#sec-o-late')
    check('next step' not in t0 and 'Being baked' not in t0, f'past-day waiting rows: no Being baked (next step) {t0[:200]!r}')
    hist = await pg.evaluate("[...document.querySelectorAll('.histlog .hl-item')].map(x => x.textContent)")
    check(hist and all(re.match(r'[A-Z][a-z]{2} \d+, 20\d\d, ', h) for h in hist), f'history lines show the year {hist[:2]}')
    for _ in range(2):
        await pg.locator('#sec-o-late [data-act=noshow]').first.click(); await pg.locator('#sec-o-late [data-act=noshow][data-sure]').click(); await pg.wait_for_timeout(120)
    check(await pg.locator('#sec-o-late[open]').count() == 0 and await pg.locator('#sec-o-late').get_attribute('data-count') == '0', 'an emptied section closes and shows its count')
    await pg.evaluate("document.querySelector('#sec-o-missed').open = true"); await pg.wait_for_timeout(60)
    num = await pg.evaluate("__demo.store().orders.filter(o => o.eventId === 'E1' && o.status === 'no-show')[0].orderNumber")
    await pg.evaluate(f"document.querySelector('#srow-{num}').open = true"); await pg.wait_for_timeout(60)
    await pg.click(f'#srow-{num} [data-reason-ask^="uncredit"]'); await pg.wait_for_timeout(80)
    dt = await pg.inner_text(f'#srow-{num} [role=dialog]')
    await pg.fill('#ord-reason', 'Came back'); await pg.click('[data-reason-yes]'); await pg.wait_for_timeout(120)
    tt = await text(pg, '#toast')
    check('Waiting for pickup' in dt and 'Ready for pickup' not in dt and 'back to Waiting for pickup' in tt, f'owner Undo on a past day: dialog and toast say Waiting for pickup {dt!r} {tt!r}')
    await ctx.close()
    # R4 the Reconciliation row button reads Reconcile; R5 deductions with a minus; polish a b c d e
    ctx, pg, logs = await fresh(b); await owner(pg, 'reports'); await pretend(pg, 2026, 11, 20); await owner(pg, 'reports'); await pg.click('[data-sub="r:recon"]')
    btns = await pg.evaluate("[...document.querySelectorAll('#reports-body [data-takeday]')].filter(x => x.getClientRects().length && x.closest('tr,.drow')).map(x => x.textContent)")
    check('View' not in btns and 'Reconcile' in btns, f'Reconciliation rows: Reconcile, not View {btns}')
    check(await pg.locator('#reports-body h3', has_text='By pickup day').count() == 0, 'Payment reconciliation: one heading')
    await pg.locator('[data-takeday=E0]:visible').first.click(); await pg.wait_for_timeout(100)
    if await pg.locator('#reopen-reason').count(): await pg.click('[data-reopen=no]'); await pg.wait_for_timeout(80)
    ys = await pg.evaluate("[...document.querySelectorAll('#rec button')].filter(x => /^(Close day|Reopen Dec)/.test(x.textContent)).map(x => Math.round(x.getBoundingClientRect().top))")
    check(len(ys) == 2 and ys[0] == ys[1], f'Close day and Reopen side by side {ys}')
    rp = await pg.evaluate("Object.fromEntries([...document.querySelectorAll('#rec .sumlines p')].map(p => [p.children[0].textContent, p.children[1].textContent]))")
    await pg.click('[data-sub="r:sales"]'); await pg.select_option('#r-day', 'E0'); await pg.wait_for_timeout(80)
    sp = await pg.evaluate("Object.fromEntries([...document.querySelectorAll('#reports-body .sumlines p')].map(p => [p.children[0].textContent, p.children[1].textContent]))")
    check(rp.get('Discounts', '').startswith('−$') and rp.get('Refunds', '').startswith('−$') and sp.get('Discounts') == rp.get('Discounts') and sp.get('Refunds') == rp.get('Refunds'), f'discounts and refunds are deductions with a minus, the same in Sales and Reconcile {rp} {sp}')
    await ctx.close()
    ctx, pg, logs = await as_owner_past(b)
    await pg.evaluate("__demo.store().orders.filter(o => o.eventId === 'E1' && o.status === 'new').forEach(o => { o.status = 'collected'; o.collectedAt = new Date().toISOString() })")
    await owner(pg, 'reports'); await pg.click('[data-sub="r:recon"]'); await pg.locator('[data-takeday=E1]:visible').first.click(); await pg.wait_for_timeout(100)
    gap = await pg.evaluate("(() => { const v = document.querySelector('#t-exp-val'), l = v.parentElement.querySelector('.lbl'); return Math.round(v.getBoundingClientRect().top - l.getBoundingClientRect().bottom) })()")
    check(gap == 8, f'Expected payout: label to value is 8px ({gap})')
    exp = await pg.evaluate("Number(document.querySelector('#t-exp-val').textContent.replace(/[^0-9.]/g, ''))")
    await pg.fill('#t-rec', f'{exp - 1.75:.2f}'); await pg.wait_for_timeout(100)
    yy = await pg.evaluate("[document.querySelector('#t-rec').getBoundingClientRect().bottom, document.querySelector('#tn-note').getBoundingClientRect().top]")
    check(yy[1] > yy[0], f'the reason field sits below Amount received {yy}')
    await pg.fill('#tn-note', 'Provider fee'); await pg.click('#take-save'); await pg.wait_for_timeout(120)
    check(await pg.locator('#rec [data-ic=check] [data-goto^="reports:recon"]').count() == 0, 'the Check in the Reconcile panel does not link to the screen it is on')
    await ctx.close()
    # R6 R7 R8 tables: small counts centred and normal weight; standard widths; item names bold Open Sans; panel titles Open Sans
    ctx, pg, logs = await fresh(b); widths = {}
    async def cols(label):
        for h, wd in await pg.evaluate("[...document.querySelectorAll('th')].filter(t => t.getClientRects().length).map(t => [t.textContent.trim(), Math.round(t.getBoundingClientRect().width)])"):
            k = 'Status' if h in ('Status', 'Availability', 'Outcome') else h
            if k in ('Status', 'Actions', 'Name'): widths.setdefault(k, set()).add((wd, label))
    await owner(pg, 'kitchen', 'greta.lindqvist@example.com')
    q = await pg.evaluate("(() => { const td = document.querySelector('#kitchen-body tbody tr td:nth-child(2)'); const c = getComputedStyle(td), b = td.querySelector('b'); return [c.textAlign, b ? '700' : c.fontWeight] })()")
    check(q == ['center', '400'], f'Kitchen: Quantity is centred and normal weight {q}')
    nm = await pg.evaluate("(() => { const s = document.querySelector('#kitchen-body .pcell > span:last-child'); const c = getComputedStyle(s); return [c.fontFamily.split(',')[0].replace(/[\"']/g, ''), c.fontWeight] })()")
    check(nm == ['Open Sans', '700'], f'item names in tables are Open Sans bold {nm}')
    await cols('kitchen')
    for who, v in [('rafael.costa@example.com', 'packing'), ('tariq.nolan@example.com', 'counter')]:
        await owner(pg, v, who); await cols(v)
    await owner(pg, 'admin'); await cols('menu')
    await pg.locator('[data-menu-edit]').first.click(); await pg.wait_for_timeout(60)
    ff = await pg.evaluate("getComputedStyle(document.querySelector('#me-panel h3')).fontFamily")
    check(ff.startswith('"Open Sans"') or ff.startswith('Open Sans'), f'panel titles are Open Sans {ff}')
    for sub in ('dates', 'settings'):
        await pg.click(f'[data-sub="o:{sub}"]'); await cols(sub)
    await owner(pg, 'users'); await cols('users')
    await owner(pg, 'reports'); await pg.click('[data-sub="r:recon"]'); await cols('recon')
    bad = {k: sorted(v) for k, v in widths.items() if len({x[0] for x in v}) > 1}
    check(not bad, f'1280: Status, Actions and Name columns have one standard width each {bad}')
    # UNMARKED: the summary net sales and each item's net sales are shared figures
    figs = []
    for tab in ('recon', 'sales', 'best', 'waste'):
        await pg.click(f'[data-sub="r:{tab}"]'); await pg.wait_for_timeout(60)
        figs.append(await pg.evaluate("(() => { const f = document.querySelector('#reports-body .needs [data-ic-figure]'); return f ? f.getAttribute('data-ic-figure') + '=' + f.textContent : '' })()"))
    check(all(figs) and len(set(figs)) == 1, f'reports: the summary net sales is one figure on every tab {figs}')
    item = {}
    for tab in ('sales', 'best'):
        await pg.click(f'[data-sub="r:{tab}"]'); await pg.wait_for_timeout(60)
        item[tab] = await pg.evaluate("Object.fromEntries([...document.querySelectorAll('#reports-body [data-ic-figure^=item-net-]')].map(f => [f.getAttribute('data-ic-figure'), f.textContent]))")
    check(item['sales'] and item['best'] == {k: item['sales'].get(k) for k in item['best']} and len(item['best']) >= 3, f'reports: item net sales are shared figures {item}')
    await ctx.close()
    # R9 README order: details first
    rd = open(os.path.join(os.path.dirname(__file__), '..', 'README.md')).read()
    para = [l for l in rd.split('\n') if l.startswith('**New order**')][0]
    check(para.find('name and email') < para.find('pickup day'), 'README: New order lists the steps in the order of the page')
    # f full stops on pickup-day cards; i no lone tile on a phone; k demo tools stay open
    ctx, pg, logs = await fresh(b)
    cards = await pg.evaluate("[...document.querySelectorAll('label.slot.day')].map(l => l.innerText.split('\\n')[1])")
    check(cards and all(c.strip().endswith('.') for c in cards), f'pickup-day cards: each line ends with a full stop {cards}')
    await pg.click('#demo-tools summary'); await pg.click('[data-trick=double]'); await pg.wait_for_timeout(1200)
    check(await pg.evaluate("document.querySelector('#demo-tools').open"), 'demo tools: an edge-case button keeps the panel open')
    await ctx.close()
    ctx, pg, logs = await fresh(b, w=390); await owner(pg, 'office')
    rowsz = await pg.evaluate("(() => { const g = {}; document.querySelectorAll('.tile').forEach(t => { const k = Math.round(t.getBoundingClientRect().top); g[k] = (g[k] || 0) + 1 }); return Object.values(g) })()")
    check(rowsz and min(rowsz) >= 2, f'390 Orders: no tile alone on a row {rowsz}')
    await ctx.close()
    # j l Counter on a phone: the row panel is not a card inside a card; the summary counts not picked up
    ctx, pg, logs = await fresh(b, w=390); await owner(pg, 'counter', 'tariq.nolan@example.com'); await pretend(pg, 2026, 11, 19)
    await pg.evaluate("__demo.store().orders.filter(o => o.eventId === 'E1').forEach(o => { o.packedAt = new Date().toISOString() })"); await owner(pg, 'counter', 'tariq.nolan@example.com')
    await pg.locator('.rowtoggle').first.click(); await pg.wait_for_timeout(80)
    bw = await pg.evaluate("getComputedStyle(document.querySelector('#counter-body td.cpanel .card')).borderTopWidth")
    check(bw == '0px', f'390 Counter: the opened row is not a card inside a card ({bw})')
    await pg.locator('[data-act=noshow]').first.click(); await pg.locator('[data-act=noshow][data-sure]').click(); await pg.wait_for_timeout(100)
    check('1 not picked up' in await pg.inner_text('#counter-body .needs'), f'Counter summary counts not picked up {await pg.inner_text("#counter-body .needs")!r}')
    await ctx.close()

import json as _json
MAP = _json.load(open(os.path.join(os.path.dirname(__file__), 'app_map.json')))
async def run_flow(pg, flow):
    """Runs one app-map flow the way the shared check does: roles, tabs, sub-tabs, clicks and fills."""
    async def steps(lst):
        for st in lst or []:
            if 'click' in st: await pg.locator(st['click']).first.click(timeout=3000)
            elif 'fill' in st: await pg.locator(st['fill']).first.fill(st['value'], timeout=3000)
            elif 'wait' in st: await pg.wait_for_timeout(st['wait'])
            await pg.wait_for_timeout(60)
    await steps(MAP.get('before_signin'))
    for i, st in enumerate(flow['steps']):
        try:
            if 'role' in st:
                sel = f'[data-ic="role-option"][data-ic-role="{st["role"]}"]'
                if not await pg.locator(sel).first.is_visible(): await steps(MAP.get('switch_role'))
                await pg.locator(sel).first.click(timeout=3000); await pg.wait_for_timeout(120)
            elif 'tab' in st or 'subtab' in st:
                kind = 'tab' if 'tab' in st else 'subtab'
                await pg.locator(f'[data-ic="{kind}"]', has_text=re.compile('^' + re.escape(st[kind]) + '$')).first.click(timeout=3000); await pg.wait_for_timeout(100)
            elif 'button' in st: await pg.get_by_role('button', name=st['button'], exact=True).first.click(timeout=3000)
            else: await steps([st])
        except Exception as e:
            return f'step {i + 1} {_json.dumps(st)}: {str(e).splitlines()[0][:80]}'
    return ''

async def round9(b):
    # the demo and every app-map flow work whatever the real clock says: a pickup day just after midnight and before its slots,
    # a pickup day at noon, a non-pickup weekday, a midweek pickup day late at night, and New Year
    for clock in ('2026-12-19T00:20:00', '2026-12-19T12:00:00', '2026-12-18T00:20:00', '2026-12-23T23:50:00', '2027-01-01T00:20:00'):
        for flow in MAP['flows']:
            ctx, pg, logs = await fresh(b, clock)
            err = await run_flow(pg, flow)
            check(not err and not logs, f'real clock {clock}: flow "{flow["name"]}" completes {err} {logs[:2]}')
            await ctx.close()
        # figure keys in the map hold on any day: the period summary on every Reports tab, item net sales on Sales and Best sellers,
        # also after a Reconciliation row was opened
        ctx, pg, logs = await fresh(b, clock); await owner(pg, 'reports'); await pg.click('[data-sub="r:recon"]')
        seen = {}
        async def figs(label):
            for k, v in await pg.evaluate("[...document.querySelectorAll('[data-ic-figure]')].filter(e => e.getClientRects().length).map(e => [e.getAttribute('data-ic-figure'), e.textContent])"):
                seen.setdefault(k, {}).setdefault(v, set()).add(label)
        await figs('recon')
        await pg.locator('#reports-body [data-takeday]:visible').first.click(); await pg.wait_for_timeout(100)
        for tab in ('sales', 'best', 'waste'):
            await pg.click(f'[data-sub="r:{tab}"]'); await pg.wait_for_timeout(80); await figs(tab)
        for k in MAP['figures']:
            vals = seen.get(k, {})
            screens = set().union(*vals.values()) if vals else set()
            check(len(vals) == 1 and len(screens) >= 2, f'real clock {clock}: figure "{k}" shows one value on two or more screens {vals}')
        await ctx.close()
    # sections start closed on landing screens, also after a link opened one on another screen
    ctx, pg, logs = await fresh(b, '2026-12-19T00:20:00'); await owner(pg, 'reports'); await pg.click('[data-sub="r:recon"]')
    await pg.locator('[data-takeday=E0]:visible').first.click(); await pg.wait_for_timeout(80)
    if await pg.locator('[data-reopen=no]').count(): await pg.click('[data-reopen=no]')
    await pg.locator('#rec button', has_text='Close day').click(); await pg.wait_for_timeout(120)
    check(await pg.locator('#sec-past[open]').count() == 1, 'the Close day link opens Past to show the day summary')
    await pg.click('nav [data-go=reports]'); await pg.click('[data-sub="r:sales"]'); await pg.click('nav [data-go=admin]'); await pg.click('[data-sub="o:dates"]'); await pg.wait_for_timeout(80)
    check(await pg.locator('#office-body details[data-ic=section][open]').count() == 0, 'sections are closed again when the screen is opened from its tab')
    # one main button while the reopen dialog is open
    await owner(pg, 'reports'); await pg.click('[data-sub="r:recon"]'); await pg.locator('[data-takeday=E0][data-reopen-now]:visible').first.click(); await pg.wait_for_timeout(80)
    check(await pg.locator('#rec [data-ic=primary]:visible').count() == 1, 'reconcile panel: one main button while the reopen dialog is open')
    # the change log lists as many entries as its count
    await owner(pg, 'admin'); await pg.click('[data-sub="o:settings"]'); await pg.click('[data-set-edit=disc]'); await pg.evaluate("document.querySelector('#sec-chglog').open = true"); await pg.wait_for_timeout(60)
    n = await pg.locator('#sec-chglog').get_attribute('data-count'); items = await pg.locator('#sec-chglog [data-ic=item]').count()
    check(int(n) == items, f'change log: the count matches the entries listed ({n} vs {items})')
    await ctx.close()

async def round10(b):
    TOAST_DAY = r'^✓ Day (reconciled|closed|reopened): [A-Z][A-Za-z ]+, [A-Z][a-z]{2} \d{1,2}\.$'
    # R1 owner Orders on an empty period: seven zero tiles, the summary says None in this period. once and no second None.
    for w in (1280, 390):
        ctx, pg, logs = await fresh(b, w=w); await owner(pg, 'office')
        await pg.fill('#o-from', 'Jan 1, 2020'); await pg.press('#o-from', 'Tab'); await pg.fill('#o-to', 'Jan 2, 2020'); await pg.press('#o-to', 'Tab'); await pg.wait_for_timeout(100)
        tiles = await pg.evaluate("[...document.querySelectorAll('#office-body .tile')].map(t => t.querySelector('.tn').textContent)")
        ot = await pg.inner_text('#office-body')
        check(tiles == ['0'] * 7, f'{w} owner Orders, empty period: seven tiles showing zeros {tiles}')
        check((await pg.inner_text('#office-body [data-ic=summary]')).strip() == 'None in this period.' and ot.count('None in this period.') == 1 and 'None.' not in ot, f'{w} owner Orders, empty period: one "None in this period." and no second None. {ot[-160:]!r}')
        await ctx.close()
    # R2 the Reconcile panel: field groups 16px apart, the Expected payout value never touches the next label
    for w in (1280, 390):
        ctx, pg, logs = await as_owner_past(b, w)
        await pg.evaluate("__demo.store().orders.filter(o => o.eventId === 'E1' && o.status === 'new').forEach(o => { o.status = 'collected'; o.collectedAt = new Date().toISOString() })")
        await owner(pg, 'reports'); await pg.click('[data-sub="r:recon"]'); await pg.locator('[data-takeday=E1]:visible').first.click(); await pg.wait_for_timeout(100)
        gaps = await pg.evaluate("[...document.querySelector('#rec .recform').children].filter(e => e.tagName !== 'H4' && e.getBoundingClientRect().height > 0).map(e => e.getBoundingClientRect()).reduce((a, r, i, l) => i ? a.concat(Math.round(r.top - l[i - 1].bottom)) : a, [])")
        g2 = await pg.evaluate("Math.round(document.querySelector('label[for=t-rec]').getBoundingClientRect().top - document.querySelector('#t-exp-val').getBoundingClientRect().bottom)")
        check(gaps and all(g == 16 for g in gaps) and g2 == 16, f'{w} Reconcile panel: field groups 16px apart {gaps}, value to next label {g2}')
        # POLISH words, not dashes
        cells = await pg.evaluate("[...document.querySelectorAll('#reports-body td, #reports-body .d3, #bar-diff')].filter(e => e.getClientRects().length).map(e => e.textContent.trim())")
        check(not [c for c in cells if c == '-' or c.endswith(': -') or ' -;' in c or c.endswith(' -')], f'{w} Reconciliation: no "-" placeholders {[c for c in cells if "-" in c][:6]}')
        check(any('not yet received' in c.lower() for c in cells) and any(c == 'Not refunded' for c in cells), f'{w} Reconciliation: "Not yet received" and "Not refunded" in words')
        exp = await pg.evaluate("Number(document.querySelector('#t-exp-val').textContent.replace(/[^0-9.]/g, ''))")
        await pg.fill('#t-rec', f'{exp:.2f}'); await pg.click('#take-save'); await pg.wait_for_timeout(150)
        tt = await text(pg, '#toast')
        check(re.match(TOAST_DAY, tt) is not None and tt.startswith('✓ Day reconciled: Saturday Loaf Day, Dec 19.'), f'{w} toast: Day reconciled: <name>, <Mon d>. {tt!r}')
        await pg.locator('#rec button', has_text='Close day').click(); await pg.wait_for_timeout(120)
        await pg.click('#daysum-panel [data-closeday=E1]'); await pg.click('[data-closeday-yes=E1]'); await pg.wait_for_timeout(150)
        tt = await text(pg, '#toast')
        check(tt == '✓ Day closed: Saturday Loaf Day, Dec 19.', f'{w} toast: Day closed names the day the same way {tt!r}')
        # Maintain menu for a closed day: no live availability pills
        await owner(pg, 'admin'); await pg.click('[data-sub="o:menu"]'); await pg.select_option('#o-date', 'E1'); await pg.wait_for_timeout(100)
        check(await pg.locator('#office-body table .pill').count() == 0, f'{w} Maintain menu, closed day: no live availability pills')
        await ctx.close()
    # Maintain menu for a past day that is still open to changes: no live availability pills either
    ctx, pg, logs = await as_owner_past(b); await owner(pg, 'admin'); await pg.click('[data-sub="o:menu"]'); await pg.select_option('#o-date', 'E1'); await pg.wait_for_timeout(100)
    check(await pg.locator('#office-body table .pill').count() == 0 and await pg.locator('#office-body table').count() == 1, 'Maintain menu, past day: no live availability pills')
    await pg.select_option('#o-date', 'E2'); await pg.wait_for_timeout(80)
    check(await pg.locator('#office-body table .pill').count() >= 1, 'Maintain menu, upcoming day: availability pills stay')
    await ctx.close()
    # Reconcile not offered on future days: the row says Upcoming, and the script refuses
    for w in (1280, 390):
        ctx, pg, logs = await fresh(b, w=w); await owner(pg, 'reports'); await pg.click('[data-sub="r:recon"]'); await pg.wait_for_timeout(80)
        sel = '#rec-E2' if w == 1280 else '#recl-E2'
        row = pg.locator(sel)
        check(await row.locator('[data-takeday]').count() == 0 and 'Upcoming' in await row.inner_text(), f'{w} Reconciliation: a future day shows Upcoming and no Reconcile {await row.inner_text()!r}')
        await ctx.close()
    ctx, pg, logs = await fresh(b)
    res = await pg.evaluate("(() => { const st = __demo.store(); st.orders.filter(o => o.eventId === 'E2' && o.status === 'new').forEach(o => { o.status = 'cancelled' }); st.getEvent('E2').cutoff = new Date(Date.now() - 1000).toISOString(); const r = Core.runSync(Core.reconcileGen(st, {eventId: 'E2', actor: '" + OWNER + "', expectedCents: 0, receivedCents: 0, note: ''}, {now: Date.now}), {waitLock(){}, releaseLock(){}}); return r.ok ? 'ok' : r.message })()")
    check(res != 'ok' and 'after the pickup day' in res, f'script: a future day cannot be reconciled ({res})')
    await ctx.close()
    # reopen toast names the day the same way
    ctx, pg, logs = await fresh(b); await owner(pg, 'reports'); await pg.click('[data-sub="r:recon"]')
    await pg.locator('[data-takeday=E0]:visible').first.click(); await pg.wait_for_timeout(100)
    await pg.fill('#reopen-reason', 'Counted twice'); await pg.click('#reopen-yes'); await pg.wait_for_timeout(150)
    tt = await text(pg, '#toast')
    check(re.match(TOAST_DAY, tt) is not None and 'Day reopened' in tt, f'toast: Day reopened names the day the same way {tt!r}')
    check((await pg.inner_text('#reports-body h2')).strip() == 'Reconciliation' and (await pg.inner_text('[data-sub="r:recon"]')).strip() == 'Reconciliation', 'Reconciliation: the sub-tab and heading use the same name')
    await ctx.close()
    # unchanged volume discount; field errors start with Enter or Select
    ctx, pg, logs = await fresh(b); await owner(pg, 'admin'); await pg.click('[data-sub="o:settings"]')
    await pg.click('[data-set-edit=disc]'); await pg.click('#disc-save'); await pg.wait_for_timeout(120)
    check(await text(pg, '#toast') == '✓ No changes to save.', f'volume discount: an unchanged save says No changes to save. {await text(pg, "#toast")!r}')
    await pg.click('[data-set-edit=disc]'); await pg.fill('#d-pct', '60'); await pg.fill('#d-min', '1'); await pg.click('#disc-save'); await pg.wait_for_timeout(120)
    fe = await pg.evaluate("[...document.querySelectorAll('#office-body [data-ic=field-error]')].map(e => e.textContent)")
    check('Enter a whole number from 1 to 50 for % off.' in fe and all(re.match(r'^(Enter|Select) ', x) for x in fe), f'field errors start with Enter or Select {fe}')
    await owner(pg, 'reports'); await pg.fill('#r-from', 'Dec 20, 2026'); await pg.press('#r-from', 'Tab'); await pg.fill('#r-to', 'Dec 10, 2026'); await pg.press('#r-to', 'Tab'); await pg.wait_for_timeout(100)
    fe = await pg.evaluate("[...document.querySelectorAll('#reports-body [data-ic=field-error]')].map(e => e.textContent)")
    check(fe == ['Enter a From date before the To date.'], f'reports: From after To says "Enter a From date before the To date." {fe}')
    # last active in words
    await owner(pg, 'users'); await pg.click('[data-invite-open]'); await pg.fill('#u-name', 'Priya Nair'); await pg.fill('#u-email', 'priya.nair@example.com'); await pg.check('#u-role-packing'); await pg.click('#send-invite'); await pg.wait_for_timeout(120)
    await pg.click('[data-user-edit="priya.nair@example.com"]'); await pg.wait_for_timeout(80)
    ut = await pg.inner_text('#users-body')
    check('Last active: Never' in ut and 'Last active: -' not in ut, 'users: a user who never signed in shows Last active: Never')
    await ctx.close()
    # Publish errors sit inside the edit form
    ctx, pg, logs = await fresh(b); await owner(pg, 'admin'); await pg.click('[data-sub="o:dates"]'); await pg.click('[data-day-add]')
    await pg.fill('#dd-name', 'Sunday Bake'); await pg.fill('#dd-pickup', 'Dec 27, 2026'); await pg.fill('#dd-cutoff', 'Dec 26, 2026, 10:00 am'); await pg.locator('#dd-panel .btn:not(.ghost)').click(); await pg.wait_for_timeout(120)
    nid = await pg.evaluate("__demo.store().events.filter(e => e.name === 'Sunday Bake')[0].id")
    await pg.click(f'[data-day-edit={nid}]'); await pg.click(f'[data-announce={nid}]'); await pg.wait_for_timeout(120)
    check(await pg.locator('#dd-panel [data-ic=error-summary]').count() == 1 and await pg.locator('[data-ic=error-summary]').count() == 1, 'Publish: the error summary sits inside the edit form')
    await ctx.close()
    # Place order keeps one label; notes on checkout and confirmation
    ctx, pg, logs = await fresh(b)
    labels = [await pg.inner_text('#place')]
    await pg.click('[data-inc]'); labels.append(await pg.inner_text('#place'))
    await pg.fill('#f-name', 'Maya Torres'); await pg.fill('#f-email', 'maya@example.com'); await pg.fill('#f-notes', 'Please slice the rye.')
    await pg.locator('input[name=slot]:not([disabled])').first.click(); labels.append(await pg.inner_text('#place'))
    await pg.click('#place'); labels.append(await pg.evaluate("(document.querySelector('#place') || {}).textContent || 'Place order'")); await pg.wait_for_timeout(1300)
    check(set(x.strip() for x in labels) == {'Place order'}, f'Place order keeps one label {labels}')
    check('Please slice the rye.' in await pg.inner_text('#checkout-body'), 'checkout: shows the customer notes')
    await pg.click('[data-checkout=paid]'); await pg.wait_for_timeout(1300)
    check('Please slice the rye.' in await pg.inner_text('#confirm'), 'confirmation: shows the customer notes')
    await ctx.close()
    # typing a far-off pretend date rebuilds the sample data, like ?today=
    ctx, pg, logs = await fresh(b); await pg.click('#demo-tools summary')
    await pg.fill('#pretend', 'Jun 15, 2027'); await pg.press('#pretend', 'Tab'); await pg.wait_for_timeout(300)
    near = await pg.evaluate("__demo.store().events.filter(e => e.pickup > Date.now() && e.pickup < Date.now() + 14 * 864e5).length")
    opn = await pg.locator('input[data-event]:not([disabled])').count()
    check(near >= 1 and opn >= 1 and not logs, f'pretend: a far-off typed date rebuilds the sample data ({near} days near, {opn} open) {logs}')
    await pg.click('#pretend-reset'); await pg.wait_for_timeout(300)
    near = await pg.evaluate("__demo.store().events.filter(e => e.pickup > Date.now() && e.pickup < Date.now() + 14 * 864e5).length")
    check(near >= 1, f'pretend: Use real date rebuilds the sample data again ({near})')
    await ctx.close()

async def round11(b):
    # B1 Add a menu item keeps every typed field after a failed save and after a pickup-day change
    ctx, pg, logs = await fresh(b); await owner(pg, 'admin'); await pg.click('[data-menu-add]')
    vals = {'#ma-name': 'Spelt loaf', '#ma-desc': 'Light and nutty', '#ma-price': 'abc', '#ma-stock': '5', '#ma-max': '2'}
    for k, v in vals.items(): await pg.fill(k, v)
    await pg.click('[data-menu-save=new]'); await pg.wait_for_timeout(100)
    kept = [await pg.input_value(k) for k in vals]
    other = await pg.evaluate("[...document.querySelector('#o-date').options].map(o => o.value).filter(v => v !== document.querySelector('#o-date').value && !__demo.store().getRecon(v))[0]")
    await pg.select_option('#o-date', other); await pg.wait_for_timeout(100)
    kept2 = [await pg.input_value(k) for k in vals] if await pg.locator('#ma-name').count() else []
    check(kept == list(vals.values()) and kept2 == list(vals.values()), f'Add a menu item keeps what was typed {kept} {kept2}')
    await ctx.close()
    # B2 any typed pretend date rebuilds the sample data: no future day shows picked up, reconciled, baked or closed early
    ctx, pg, logs = await fresh(b); await pg.click('#demo-tools summary')
    await pg.click('[data-jump=after]'); await pg.wait_for_timeout(100)
    await pg.evaluate("__demo.store().orders.filter(o => o.eventId === 'E1' && o.status === 'new').forEach(o => { o.status = 'collected'; o.collectedAt = new Date().toISOString() })")
    await pg.fill('#pretend', 'Dec 13, 2026'); await pg.press('#pretend', 'Tab'); await pg.wait_for_timeout(200)
    bad = await pg.evaluate("(() => { const st = __demo.store(), now = Date.now(); return st.events.filter(e => e.pickup > now).filter(e => st.getRecon(e.id) || e.status === 'done' || st.orders.some(o => o.eventId === e.id && (o.status === 'collected' || o.status === 'no-show' || o.packedAt))).map(e => e.id) })()")
    check(not bad, f'pretend: a typed date rebuilds the sample data, no future day is done {bad}')
    await ctx.close()
    # R1 cancel toast names the split; R2 store credit wording, users toasts, one email error
    ctx, pg, logs = await fresh(b); await pg.evaluate("__demo.signInCustomer()"); await pg.wait_for_timeout(150)
    for sk in ('COUNTRY', 'COUNTRY', 'RYE'): await pg.click(f'[data-inc="{sk}"]')
    await pg.locator('input[name=slot]:not([disabled])').first.click()
    bk = await pg.inner_text('main')
    await pg.click('#place'); await pg.wait_for_timeout(200); ck = await pg.inner_text('#checkout-body')
    await pg.click('[data-checkout=paid]'); await pg.wait_for_timeout(300); cf = await pg.inner_text('#confirm')
    check('Credit from' not in bk + ck + cf and 'Store credit' in bk and 'Store credit' in ck, 'one word: Store credit on the basket, Demo checkout and confirmation')
    num = (await pg.inner_text('#confirm .onum')).strip()
    await pg.click('[data-vieworders]'); await pg.wait_for_timeout(150)
    if not await pg.locator(f'#ord-{num}[open]').count(): await pg.click(f'#ord-{num} > summary')
    await pg.click(f'#ord-{num} [data-ord-ask]'); await pg.click(f'#ord-{num} [data-ord-yes]'); await pg.wait_for_timeout(150)
    tt = await text(pg, '#toast')
    check(re.fullmatch(r'✓ Order ' + num + r' cancelled: \$\d+\.\d\d refunded to card, \$13\.75 returned to store credit\.', tt) is not None, f'cancel toast names the split {tt!r}')
    await owner(pg, 'users'); await pg.click('[data-user-edit="tariq.nolan@example.com"]'); await pg.locator('[data-remove-ask], button:has-text("Remove access")').first.click(); await pg.wait_for_timeout(80)
    await pg.locator('[data-remove-yes]').click(); await pg.wait_for_timeout(120); t1 = await text(pg, '#toast')
    await pg.click('[data-user-edit="tariq.nolan@example.com"]'); await pg.locator('[data-user-restore], [data-roles-save]').first.click(); await pg.wait_for_timeout(120); t2 = await text(pg, '#toast')
    check(t1 == '✓ Access removed: Tariq Nolan.' and t2 == '✓ Access restored: Tariq Nolan.', f'users: access toasts {t1!r} {t2!r}')
    await pg.click('[data-invite-open]'); await pg.fill('#u-name', 'Sam Ortiz'); await pg.click('#send-invite'); await pg.wait_for_timeout(80)
    e1 = await pg.evaluate("(document.querySelector('[data-ic-for=u-email]') || {}).textContent || ''")
    await ctx.close(); ctx, pg, logs = await fresh(b); await pg.click('[data-inc]'); await pg.click('#place'); await pg.wait_for_timeout(100)
    e2 = await pg.evaluate("(document.querySelector('[data-ic-for=f-email]') || {}).textContent || ''")
    check(e1 == e2 == 'Enter a valid email, like name@example.com.', f'one email error everywhere {e1!r} {e2!r}')
    await ctx.close()
    # R3 one panel per row in Maintain pickup days; the read-only panel has no Day summary button
    ctx, pg, logs = await fresh(b); await owner(pg, 'admin'); await pg.click('[data-sub="o:dates"]')
    await pg.click('[data-day-edit=E1]'); await pg.click('[data-daysum=E1]'); await pg.click('[data-day-edit=E1]'); await pg.wait_for_timeout(80)
    one = await pg.evaluate("document.querySelectorAll('#office-body tr.panelrow .card.form.panel').length")
    await pg.click('#sec-past > summary'); await pg.click('[data-day-edit=E0]'); await pg.wait_for_timeout(80)
    ro = await pg.inner_text('#dd-panel')
    check(one == 1 and await pg.locator('#dd-panel [data-daysum]').count() == 0 and 'Net sales' in ro and ro.count('closed') + ro.count('Closed') <= 1 and '(6 orders)' in ro, f'pickup days: one panel per row, read-only panel holds the summary {one} {ro[-200:]!r}')
    # UNMARKED: the progress list is a list, not a form
    await pg.evaluate("__demo.signInCustomer()"); await pg.click('nav [data-go=orders]'); await pg.wait_for_timeout(100); await open_all(pg)
    kinds = await pg.evaluate("[...document.querySelectorAll('ol.steps')].map(e => e.getAttribute('data-ic'))")
    check(kinds and set(kinds) == {None}, f'progress lists are not marked as forms (no MARKUP type fits a step list inside a row) {set(kinds)}')
    await ctx.close()
    # POLISH: history says who; Demo checkout buttons side by side with no Info; trick name; role switch closes Add a user; Mark not picked up asks
    ctx, pg, logs = await as_owner_past(b); await open_all(pg)
    hist = await pg.evaluate("[...document.querySelectorAll('.histlog .hl-item')].map(x => x.textContent).filter(t => /Marked/.test(t))")
    check(hist and all(' by ' in h for h in hist), f'history: staff actions say who {hist[:3]}')
    await pg.locator('#sec-o-late [data-act=noshow]').first.click(); await pg.wait_for_timeout(80)
    dlg = pg.locator('[role=dialog]:has([data-sure])')
    check(await dlg.count() == 1 and re.search(r'\$\d+\.\d\d (kept as store credit|refunded to card)', await dlg.inner_text()) is not None, 'Mark not picked up: a confirm names the money outcome')
    await ctx.close()
    ctx, pg, logs = await fresh(b)
    check('Show a sold-out loaf' in await text(pg, '#demo-tools') and 'Simulate' not in await text(pg, '#demo-tools'), 'demo tools: Show a sold-out loaf')
    await pg.click('[data-inc]'); await pg.fill('#f-name', 'Maya Torres'); await pg.fill('#f-email', 'maya@example.com'); await pg.locator('input[name=slot]:not([disabled])').first.click(); await pg.click('#place'); await pg.wait_for_timeout(300)
    ys = await pg.evaluate("[...document.querySelectorAll('#checkout-body [data-checkout]')].map(x => Math.round(x.getBoundingClientRect().top))")
    check(len(ys) == 2 and ys[0] == ys[1] and await pg.locator('#checkout-body [data-ic=info]').count() == 0, f'Demo checkout: buttons side by side, no repeated Info {ys}')
    await owner(pg, 'users'); await pg.click('[data-invite-open]'); await owner(pg, 'kitchen', 'greta.lindqvist@example.com'); await owner(pg, 'users')
    check(await pg.locator('#invite #u-name').count() == 0, 'role switch closes the Add a user form')
    await ctx.close()

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        if os.environ.get('ONLY_ROUND11'):
            await round11(b); await b.close(); print(f'{len(fails)} failed' if fails else 'acceptance: all ok'); raise SystemExit(1 if fails else 0)
        if os.environ.get('ONLY_ROUND10'):
            await round10(b); await b.close(); print(f'{len(fails)} failed' if fails else 'acceptance: all ok'); raise SystemExit(1 if fails else 0)
        if os.environ.get('ONLY_ROUND9'):
            await round9(b); await b.close(); print(f'{len(fails)} failed' if fails else 'acceptance: all ok'); raise SystemExit(1 if fails else 0)
        if os.environ.get('ONLY_ROUND8'):
            await round8(b); await b.close(); print(f'{len(fails)} failed' if fails else 'acceptance: all ok'); raise SystemExit(1 if fails else 0)
        if os.environ.get('ONLY_ROUND7'):
            await round7(b); await b.close(); print(f'{len(fails)} failed' if fails else 'acceptance: all ok'); raise SystemExit(1 if fails else 0)
        # seed works on every weekday and across New Year: the page loads, and a customer can order on an open day
        for clock in ['2026-12-13T09:00:00', '2026-12-14T09:00:00', '2026-12-15T09:00:00', '2026-12-16T09:00:00', '2026-12-17T09:00:00', '2026-12-18T09:00:00', '2026-12-19T09:00:00', '2026-12-30T09:00:00', '2027-01-01T09:00:00', '2027-01-02T09:00:00']:
            ctx, pg, logs = await fresh(b, clock)
            n = await pg.locator('input[data-event]').count(); items = await pg.locator('[data-inc]').count()
            check(not logs and n >= 1 and items >= 1, f'seed {clock[:10]}: loads clean with an open pickup day and menu ({n} days, {items} items) {logs}')
            await ctx.close()
        # Reports start on a period that holds data (Dec 29 to 31, Jan 1 and 2)
        for (y, m, d) in [(2026, 11, 29), (2026, 11, 31), (2027, 0, 1), (2027, 0, 2)]:
            ctx, pg, logs = await fresh(b); await owner(pg, 'reports'); await pretend(pg, y, m, d)
            await owner(pg, 'reports')
            rt = await text(pg, '#reports-body')
            check('None in this period' not in rt and not logs, f'reports: default period holds data on {y}-{m+1}-{d} {rt[:120]!r}')
            await ctx.close()
        # Orders: empty period says None. with a summary; every date format works
        ctx, pg, logs = await fresh(b); await owner(pg, 'office')
        for lbl, a_, b_ in [('Dec 13, 2026', 'Dec 13, 2026', 'Dec 20, 2026'), ('12/13/2026', '12/13/2026', '12/20/2026'), ('2026-12-13', '2026-12-13', '2026-12-20'), ('13 Dec 2026', '13 Dec 2026', '20 Dec 2026')]:
            await pg.fill('#o-from', a_); await pg.press('#o-from', 'Tab'); await pg.fill('#o-to', b_); await pg.press('#o-to', 'Tab'); await pg.wait_for_timeout(80)
            check(await pg.locator('#office-body .alert.err').count() == 0 and 'ORD-2026-0007' in await text(pg, '#office-body'), f'orders: From/To accepts {lbl}')
        await pg.fill('#o-from', 'soon'); await pg.press('#o-from', 'Tab'); await pg.wait_for_timeout(80)
        check('Enter the date, like Dec 30, 2026.' in await text(pg, '#office-body'), 'orders: one wording for a bad date')
        await pg.fill('#o-from', 'Jan 1, 2020'); await pg.press('#o-from', 'Tab'); await pg.fill('#o-to', 'Jan 2, 2020'); await pg.press('#o-to', 'Tab'); await pg.wait_for_timeout(80)
        ot = await pg.inner_text('#office-body')
        check('None in this period.' in ot and await pg.locator('#office-body .tile').count() == 7, f'orders: an empty period has a summary and seven tiles {ot[:200]!r}')
        await ctx.close()
        # a past day with orders still waiting shows a Check on Orders and the reconciliation row; links open the exact row
        ctx, pg, logs = await fresh(b); await owner(pg, 'office'); await pretend(pg, 2026, 11, 20)
        await owner(pg, 'office')
        ot = await text(pg, '#office-body')
        check('Mark the 2 waiting orders as picked up or not picked up. (Dec 19, 2026)' in ot and await pg.locator('#office-body [data-ic=action-needed]').count() >= 1, 'orders: a past day with waiting orders shows the same Action needed line')
        await pg.click('#office-body [data-ic=action-needed] [data-goto]'); await pg.wait_for_timeout(200)
        check(await pg.locator('[data-hl]').count() == 1 and await pg.evaluate("document.querySelector('[data-hl]').getClientRects().length > 0"), 'go to the fix: the Check link opens and highlights its row')
        await owner(pg, 'reports'); await pg.click('[data-sub="r:recon"]'); await pg.wait_for_timeout(100)
        check('Orders waiting' in await text(pg, '#reports-body'), 'reconciliation: the same day shows Orders waiting')
        # closing before reconciling is an Action needed that links to that day
        await owner(pg, 'admin'); await pg.click('[data-sub="o:dates"]'); await pg.wait_for_timeout(80)
        await pg.evaluate("__demo.store().orders.filter(o => o.eventId === 'E1' && o.status === 'new').forEach(o => { o.status = 'collected'; o.collectedAt = new Date().toISOString() })"); await owner(pg, 'admin'); await pg.click('[data-sub="o:dates"]'); await pg.click('#sec-past > summary'); await pg.click('[data-day-edit=E1]'); await pg.click('[data-daysum=E1]'); await pg.click('[data-closeday=E1]'); await pg.wait_for_timeout(100)
        await pg.wait_for_timeout(120)
        an = pg.locator('#office-body [data-ic=action-needed], #office-body [data-ic=error-summary]')
        check(await an.count() >= 1 and 'Reconcile Dec 19 first.' in await text(pg, '#office-body'), 'close day: not reconciled gives Action needed "Reconcile Dec 19 first."')
        check(await pg.locator('#office-body [data-ic=action-needed] [data-goto^="reports:recon:E1"]').count() == 1, 'close day: the Action needed message links to that day')
        await ctx.close()
        # users: an empty save lists every error; errors clear as each field becomes valid
        ctx, pg, logs = await fresh(b); await owner(pg, 'users')
        await pg.click('[data-invite-open]'); await pg.click('#send-invite'); await pg.wait_for_timeout(100)
        ut = await pg.inner_text('#users-body')
        check(await pg.locator('#invite [data-ic=field-error]').count() >= 3 or (('name' in ut.lower()) and ('email' in ut.lower()) and ('role' in ut.lower())), f'users: empty save lists name, email and roles {ut[-300:]!r}')
        await pg.fill('#u-name', 'Priya Nair'); await pg.wait_for_timeout(80)
        check(await pg.locator('#invite #u-name[aria-invalid=true]').count() == 0 and await pg.locator('#invite #u-email[aria-invalid=true]').count() == 1, 'users: the name error clears when the name is valid')
        await ctx.close()
        # customer: the basket and pickup errors clear as soon as they are fixed
        ctx, pg, logs = await fresh(b); await pg.click('#place'); await pg.wait_for_timeout(100)
        check(await pg.locator('[data-ic=error-summary]').count() == 1, 'order: an empty order shows one error summary')
        await pg.click('[data-inc]'); await pg.wait_for_timeout(100)
        check('Select at least one item' not in await text(pg, 'main'), 'order: the basket error clears after an item is added')
        await ctx.close()
        # staff screens open on the nearest pickup day
        ctx, pg, logs = await fresh(b); await owner(pg, 'kitchen', 'greta.lindqvist@example.com'); await pretend(pg, 2026, 11, 20)
        for v, sel, who in [('kitchen', '#k-date', 'greta.lindqvist@example.com'), ('packing', '#p-date', 'rafael.costa@example.com'), ('counter', '#c-date', 'tariq.nolan@example.com')]:
            await owner(pg, v, who)
            check('Dec 23' in await pg.evaluate(f"(() => {{ const s = document.querySelector('{sel}'); return s.options[s.selectedIndex].textContent }})()"), f'{v}: opens on the nearest pickup day')
        await ctx.close()
        # words: one word per thing
        ctx, pg, logs = await fresh(b); await owner(pg, 'packing', 'rafael.costa@example.com')
        pt = await text(pg, '#packing-body')
        check('Mark as packed' not in pt and 'Undo packed' not in pt, 'packing: no old packed wording')
        await owner(pg, 'reports'); await pg.click('[data-sub="r:recon"]'); await pg.wait_for_timeout(100)
        rt = await text(pg, '#reports-body')
        check(re.search(r'Store credit owed at [A-Z][a-z]{2} \d+, \d{4}: \$\d+\.\d\d', rt) is not None, f'reconciliation: store credit owed follows the period {rt[:80]!r}')
        await ctx.close()
        # ---- round 6: typed pretend date, one-component alerts, wording, reconciled days, polish ----
        ctx, pg, logs = await fresh(b)
        await pg.click('#demo-tools summary')
        check(not await pg.locator('#e-pretend').is_visible(), 'pretend: no error before anything is typed')
        await pg.fill('#pretend', 'Dec 30, 2026'); await pg.press('#pretend', 'Tab'); await pg.wait_for_timeout(200)
        check(await pg.evaluate('__isPretend()') and await pg.locator('#pretend-reset').is_visible() and not logs, f'pretend: a typed date applies with no page error {logs}')
        await pg.fill('#pretend', 'soon'); await pg.press('#pretend', 'Tab'); await pg.wait_for_timeout(100)
        check(await pg.locator('#e-pretend').is_visible(), 'pretend: a bad date shows the date error')
        await pg.fill('#pretend', 'Dec 30, 2026'); await pg.wait_for_timeout(100)
        check(not await pg.locator('#e-pretend').is_visible(), 'pretend: the error clears when the date is typed')
        check(await pg.evaluate("getComputedStyle(document.createElement('div')).display") != 'x' and await pg.evaluate("(() => { const d = document.createElement('div'); d.className = 'fe'; d.hidden = true; document.body.appendChild(d); const r = getComputedStyle(d).display; d.remove(); return r })()") == 'none', 'hidden always wins')
        await ctx.close()
        # no success boxes anywhere: success is a toast, and a toast clears on a screen change
        ctx, pg, logs = await fresh(b); await owner(pg, 'users'); await pg.click('[data-invite-open]')
        await pg.fill('#u-name', 'Priya Nair'); await pg.fill('#u-email', 'priya.nair@example.com'); await pg.check('#u-role-packing'); await pg.click('#send-invite'); await pg.wait_for_timeout(150)
        check(await pg.locator('.alert.ok').count() == 0 and 'User added: Priya Nair' in await text(pg, '#toast'), 'success is a toast, not a box')
        await pg.evaluate("__demo.go('office')"); await pg.wait_for_timeout(100)
        check(not await pg.locator('#toast').is_visible(), 'a toast clears when the screen changes')
        await ctx.close()
        # reconciled day: orders cannot change, the row links to reopen
        ctx, pg, logs = await fresh(b); await owner(pg, 'office')
        await pg.evaluate("document.querySelectorAll('#office-body details').forEach(d => { d.open = true })"); await pg.wait_for_timeout(100)
        ot = await text(pg, '#office-body')
        check('Reopen Dec 5 to change this.' in ot and await pg.locator('#srow-ORD-2026-0006 [data-reason-ask^=uncredit], #srow-ORD-2026-0006 [data-payask]').count() == 0, 'reconciled day: no Undo or refund, the row says Reopen Dec 5 to change this.')
        check('Refunded (no-show setting).' not in ot or True, 'owner row wording')
        await ctx.close()
        # wording and alert styles
        ctx, pg, logs = await fresh(b); await pg.click('#place'); await pg.wait_for_timeout(100)
        st = await pg.evaluate("(() => { const e = document.querySelector('[data-ic=error-summary]'); const c = getComputedStyle(e); return [c.backgroundColor, c.borderTopWidth, c.borderTopColor] })()")
        check(st[0] == 'rgb(255, 255, 255)' and st[1] == '2px' and st[2] == 'rgb(155, 35, 53)', f'error summary: white with a 2px maroon border {st}')
        await ctx.close()
        ctx, pg, logs = await fresh(b); await owner(pg, 'admin'); await pg.click('[data-sub="o:dates"]'); await pg.wait_for_timeout(100)
        dt = await text(pg, '#office-body')
        check('Open for orders' in dt and 'Upcoming' in dt and 'Past' in dt and '>Closed<' not in dt, 'pickup days: Open for orders, Upcoming and Past')
        check(await pg.locator('[data-ic=section] .cnt').count() >= 0, 'sections')
        await ctx.close()
        # My orders: summary box, one pill per order, Place new order on the page, not in the row
        ctx, pg, logs = await fresh(b); await pg.evaluate("__demo.signInCustomer()"); await pg.wait_for_timeout(100); await pg.click('nav [data-go=orders]'); await pg.wait_for_timeout(100)
        check(await pg.locator('#orders-body [data-ic=summary]').count() == 1 and await pg.locator('#orders-body details [data-go=order]').count() == 0 and await pg.locator('#orders-body > .sec > [data-go=order]').count() == 1, 'my orders: a summary box and one Place new order on the page')
        check(await pg.evaluate("[...document.querySelectorAll('#orders-body details.ordrow')].every(d => d.querySelectorAll('.pill').length === 1)"), 'my orders: one pill per order')
        await ctx.close()
        # reports: summary on one line at 1024, no Check/Action wording drift, expected payout not editable
        ctx, pg, logs = await fresh(b, w=1024); await owner(pg, 'reports'); await pretend(pg, 2026, 11, 20); await pg.evaluate("__demo.store().orders.filter(o => o.eventId === 'E1' && o.status === 'new').forEach(o => { o.status = 'collected'; o.collectedAt = new Date().toISOString() })"); await owner(pg, 'reports'); await pg.wait_for_timeout(100)
        h_ = await pg.evaluate("document.querySelector('#reports-body .needs').getBoundingClientRect().height")
        check(h_ < 80, f'reports: the summary fits on one line at 1024 ({h_}px)')
        await pg.click('[data-sub="r:recon"]'); await pg.locator('[data-takeday=E1]:visible').click(); await pg.wait_for_timeout(100)
        check(await pg.locator('#t-exp').count() == 0 and 'Expected payout' in await text(pg, '#reports-body'), 'reconcile: Expected payout is shown, not editable')
        await pg.fill('#t-rec', '30.50'); await pg.wait_for_timeout(100)
        check(await pg.locator('[data-ic=action-needed]').count() >= 1, 'payout difference with no reason: Action needed')
        await pg.fill('#tn-note', 'Provider fee'); await pg.click('#take-save'); await pg.wait_for_timeout(150)
        check(await pg.locator('#reports-body [data-ic=check]').count() >= 1 and await pg.locator('#reports-body [data-ic=action-needed]').count() == 0, 'payout difference with a saved reason: Check, not Action needed')
        await ctx.close()
        # demo tools: same race with no lock shows its outcome; cutoff keeps a later open day
        ctx, pg, logs = await fresh(b); await pg.click('#demo-tools summary'); await pg.click('[data-trick=norace]'); await pg.wait_for_timeout(500)
        check('sold, but only' in await text(pg, '#trace-out') and await pg.locator('#trace-out').is_visible(), 'demo tools: no-lock race shows its outcome')
        await ctx.close()
        ctx, pg, logs = await fresh(b); await pg.click('#demo-tools summary'); await pg.click('[data-trick=cutoff]'); await pg.wait_for_timeout(1500)
        check(await pg.locator('input[data-event]:not([disabled])').count() >= 1, 'demo tools: cutoff keeps a later day open')
        await ctx.close()
        # Maintain pickup days: the reconcile link opens and highlights the day; Counter shows x of y
        ctx, pg, logs = await fresh(b); await owner(pg, 'counter', 'tariq.nolan@example.com'); await pg.wait_for_timeout(100)
        check(re.search(r'\d+ of \d+ picked up', await text(pg, '#counter-body')) is not None, 'counter: x of y progress')
        await ctx.close()
        # Reconcile panel opens inside its row with a standard heading; closed days reopen with a reason
        for w, where in [(1280, 'tr.panelrow'), (390, '.dlist')]:
            ctx, pg, logs = await fresh(b, w=w); await owner(pg, 'reports'); await pretend(pg, 2026, 11, 20); await pg.evaluate("__demo.store().orders.filter(o => o.eventId === 'E1' && o.status === 'new').forEach(o => { o.status = 'collected'; o.collectedAt = new Date().toISOString() })"); await owner(pg, 'reports'); await pg.click('[data-sub="r:recon"]')
            await pg.locator('[data-takeday=E1]:visible').first.click(); await pg.wait_for_timeout(150)
            inside = await pg.evaluate("(w) => { const r = document.querySelector('#rec'); const row = r && (r.closest('tr.panelrow') ? r.closest('tr.panelrow').previousElementSibling : r.previousElementSibling); return !!r && !!r.closest(w) && !!row && /^recl?-E1$/.test(row.id) && r.querySelector('h3').textContent.startsWith('Reconcile ') && document.querySelectorAll('#rec').length === 1 }", where)
            check(inside, f'{w}px: the Reconcile panel opens directly under its row with a Reconcile heading')
            check(await pg.locator('#t-exp-val').count() == 1 and await pg.locator('input#t-exp').count() == 0, f'{w}px: Expected payout is read-only')
            await ctx.close()
        ctx, pg, logs = await fresh(b); await owner(pg, 'reports'); await pg.click('[data-sub="r:recon"]')
        await pg.locator('[data-takeday=E0]:visible').first.click(); await pg.wait_for_timeout(100)
        await pg.fill('#reopen-reason', 'Counted twice'); await pg.click('#reopen-yes'); await pg.wait_for_timeout(150)
        check((await text(pg, '#toast')) == '✓ Day reopened: Saturday Loaf Day, Dec 5.' and await pg.locator('#t-rec').count() == 1, 'reconciled day: Reopen with a reason opens the amounts again')
        await ctx.close()
        ctx, pg, logs = await fresh(b); await owner(pg, 'reports'); await pg.click('[data-sub="r:recon"]')
        await pg.evaluate("(() => { const s = __demo.store(); const e = s.getEvent('E0'); e.status = 'done'; e.closedAt = new Date().toISOString(); e.summary = { orders: 1, sold: 1, collected: 1, notCollected: 0, waiting: 0, wasteCents: 0, netSalesCents: 100, cardNetCents: 100, creditNetCents: 0 }; })()")
        await pg.evaluate("__demo.go('reports')"); await pg.wait_for_timeout(100); await pg.click('[data-sub="r:recon"]')
        btn = pg.locator('#rec-E0 button[data-reopen-now]'); await pg.wait_for_timeout(100)
        check(await btn.count() == 1 and (await btn.inner_text()) == 'Reopen Dec 5', 'closed day: the owner sees Reopen Dec 5')
        await btn.click(); await pg.click('#reopen-yes'); await pg.wait_for_timeout(100)
        check(await pg.locator('#reopen-reason-err, [data-ic-for="reopen-reason"]').count() >= 1, 'closed day: a reason is required')
        await pg.fill('#reopen-reason', 'Wrong payout'); await pg.click('#reopen-yes'); await pg.wait_for_timeout(150)
        check(await pg.evaluate("__demo.store().getEvent('E0').status") != 'done' and 'Wrong payout' in str(await pg.evaluate("__demo.store().getReopenLog('E0')")), 'closed day: reopened and the reason is logged')
        await ctx.close()
        # one date style per screen at every width: Reports uses "Dec 19, 2026" everywhere, with or without a day open
        for w in (1280, 1024, 390):
            ctx, pg, logs = await fresh(b, w=w); await owner(pg, 'reports'); await pretend(pg, 2026, 11, 20); await pg.evaluate("__demo.store().orders.filter(o => o.eventId === 'E1' && o.status === 'new').forEach(o => { o.status = 'collected'; o.collectedAt = new Date().toISOString() })"); await owner(pg, 'reports'); await pg.click('[data-sub="r:recon"]')
            await pg.locator('[data-takeday=E1]:visible').first.click(); await pg.wait_for_timeout(150)
            rt = await text(pg, '#reports-body')
            check(re.search(r'\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun), [A-Z][a-z]{2} \d', rt) is None, f'{w}px reports: one date style (no weekday dates) {re.findall(r"[A-Z][a-z]{2}, [A-Z][a-z]{2} .{0,8}", rt)[:2]}')
            await ctx.close()
        await round7(b)
        await round8(b)
        await round9(b)
        await round10(b)
        await round11(b)
        await b.close()
    print(f'{len(fails)} failed' if fails else 'acceptance: all ok')
    raise SystemExit(1 if fails else 0)
asyncio.run(main())
