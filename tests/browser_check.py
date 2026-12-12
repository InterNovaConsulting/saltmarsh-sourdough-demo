"""Browser check: clicks every path, checks console errors, and asserts equal spacing gaps.
Run: python3 tests/browser_check.py   (needs Playwright with Chromium)"""
import asyncio, os, re, sys
from playwright.async_api import async_playwright
CUSTOMER_VIEWS = ['home', 'order']
STAFF_VIEWS = ['kitchen', 'packing', 'counter', 'office', 'reports', 'users']
OWNER = 'maple.ashby@example.com'; COUNTER = 'jonas.pell@example.com'; KITCHEN = 'ines.marlow@example.com'; PACKING = 'rafael.costa@example.com'; REMOVED = 'tomas.reyes@example.com'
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
  document.querySelectorAll('.page .stk > .field + .field, .page .secbody > .field + *').forEach(f => { if (!vis(f)) return; out.field.push(f.getBoundingClientRect().top - f.previousElementSibling.getBoundingClientRect().bottom); });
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

FIELDW = """() => { const out = []; document.querySelectorAll('main .sec').forEach(sec => { if (sec.offsetParent === null) return; const f = [...sec.querySelectorAll('input,select,textarea')].filter(e => !e.closest('table') && !['radio', 'checkbox', 'file'].includes(e.type) && e.offsetParent !== null); if (f.length > 1) out.push(f.map(e => Math.round(e.getBoundingClientRect().width))); }); return out; }"""
SMALLTEXT = """() => { const bad = []; document.querySelectorAll('main *, header *, footer *').forEach(e => { if (e.offsetParent === null) return; if ([...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize) < 14) bad.push(e.tagName + ' ' + getComputedStyle(e).fontSize + ' ' + e.textContent.trim().slice(0, 20)); }); return bad.slice(0, 4); }"""

CORMFIG = """() => { const bad = []; document.querySelectorAll('main *, header *, footer *').forEach(e => { if (e.offsetParent === null) return; if ([...e.childNodes].some(n => n.nodeType === 3 && /\\d/.test(n.textContent)) && /Cormorant/.test(getComputedStyle(e).fontFamily.split(',')[0])) bad.push(e.tagName + ' ' + e.textContent.trim().slice(0, 24)); }); return bad.slice(0, 4); }"""

async def run(p, w, h, mobile):
    b = await p.chromium.launch()
    ctx = await b.new_context(viewport={'width': w, 'height': h}, is_mobile=mobile, has_touch=mobile)
    pg = await ctx.new_page(); logs = []
    pg.on('console', lambda m: logs.append(m.text) if m.type == 'error' and 'ERR_FILE_NOT_FOUND' not in m.text else None)  # missing photos are expected: the placeholder shows
    pg.on('pageerror', lambda e: logs.append(str(e)))
    await pg.goto(URL); await pg.wait_for_timeout(400)
    label = f'{w}px'
    above, below = (32, 12) if w > 600 else (24, 12)
    async def go_view(view):
        if view == 'home': await pg.click('.brandbtn')
        else: await pg.click(f'nav [data-go={view}]')
    async def audit(views):
        for view in views:
            await go_view(view)
            g = await pg.evaluate(GAPS)
            same(g['sec'], above, f'{label} {view}: gap above each section')
            same(g['head'], below, f'{label} {view}: gap under each section heading')
            if g['label']: same(g['label'], 8, f'{label} {view}: label to field')
            if g['field']: same(g['field'], 16, f'{label} {view}: field to field')
            bad = await pg.evaluate(CENTRE)
            check(not bad, f'{label} {view}: text centred vertically in buttons, pills, tabs, table cells {bad[:3]}')
            txt = (await pg.inner_text('main')).lower()
            check('limit' not in txt, f'{label} {view}: the word limit is not used (say Max per order)')
            check(not any(w_ in txt for w_ in ['demo', 'pretend', 'simulated', 'made-up', 'tricky']), f'{label} {view}: no demo wording in the app')
            widths = await pg.evaluate(FIELDW)
            check(all(max(w_) - min(w_) <= 1 for w_ in widths), f'{label} {view}: fields in one block share one width {widths}')
            figs = await pg.evaluate(CORMFIG)
            check(not figs, f'{label} {view}: no figure is set in Cormorant {figs}')
            sizes = await pg.evaluate(SMALLTEXT)
            check(not sizes, f'{label} {view}: nothing under 14px {sizes}')
    async def cust_in(pg_, email):
        await pg_.click('#whoami [data-go=signin]'); await pg_.fill('#c-email', email); await pg_.click('#c-send')
        cd = re.search(r'Demo code:\s*(\d{6})', await pg_.inner_text('#signin-body')).group(1)
        await pg_.fill('#c-code', cd); await pg_.click('#c-signin'); await pg_.wait_for_timeout(150); await pg_.click('nav [data-go=order]')
    async def sign_in(email):
        await pg.evaluate(f"__demo.signIn('{email}')"); await pg.wait_for_timeout(100)
    # customer: no sign-in, only Order
    check((await pg.locator('nav button').all_inner_texts()) == ['Order'], f'{label} customer: the only tab is Order')
    wt = await pg.inner_text('#whoami')
    check('Sign in' in wt and 'Signed in as' not in wt, f'{label} customer: header offers Sign in, no staff header')
    await audit(CUSTOMER_VIEWS)
    await go_view('home')
    check('Pay online by card, or pay when you collect' in await pg.inner_text('main') and 'when you arrive' not in await pg.inner_text('main'), f'{label} home: banner offers card or pay at collection')
    # staff sign-in screen, then the owner
    await pg.click('footer [data-go=signin]')
    check('Sign in as' in await pg.inner_text('#signin-body') and 'Tomas Reyes' in await pg.inner_text('#signin-body'), f'{label} staff sign-in lists the people')
    await pg.click(f'[data-signin="{REMOVED}"]')
    check('access was removed' in await pg.inner_text('#signin-body'), f'{label} sign-in: removed user is blocked')
    await pg.click(f'[data-signin="{OWNER}"]')
    check((await pg.locator('nav button').all_inner_texts()) == ['Kitchen', 'Packing', 'Counter', 'Back office', 'Reports', 'Users and access'], f'{label} owner nav')
    check('Maple Ashby' in await pg.inner_text('#whoami') and 'Switch role' in await pg.inner_text('#whoami'), f'{label} staff header shows the role and Switch role')
    await audit(STAFF_VIEWS)
    # kitchen and counter staff see only their own tab, and other views are refused by hash
    for who, tab, other in [(KITCHEN, 'Kitchen', 'packing'), (PACKING, 'Packing', 'kitchen'), (COUNTER, 'Counter', 'office')]:
        await pg.click('#whoami [data-go=signin]'); await pg.click(f'[data-signin="{who}"]')
        check((await pg.locator('nav button').all_inner_texts()) == [tab], f'{label} {tab} role: the only tab is {tab}')
        await pg.evaluate(f"location.hash = '#{other}'"); await pg.wait_for_timeout(150)
        check("You don't have access to this. Ask your admin." in await pg.inner_text('#noaccess-body'), f'{label} {tab} role: #{other} is refused')
        check(await pg.locator('#noaccess-body [data-go=signin]').count() == 1, f'{label} {tab} role: no-access page has a Sign in link')
        await pg.click('#noaccess-body [data-go=start]')
        check(await pg.locator('#p-' + tab.lower()).is_visible(), f'{label} {tab} role: link goes back to {tab}')
    await pg.evaluate("location.hash = '#users'"); await pg.wait_for_timeout(150)
    check("You don't have access" in await pg.inner_text('#noaccess-body'), f'{label} counter role: Users and access is refused')
    # owner: users and access
    await pg.click('#whoami [data-go=signin]'); await pg.click(f'[data-signin="{OWNER}"]'); await pg.click('nav [data-go=users]')
    check('Maple Ashby' in await pg.inner_text('#users-body') and 'Removed people (1)' in await pg.inner_text('#users-body'), f'{label} users: list shows people and the removed one')
    await pg.click('#invite summary'); await pg.click('#send-invite')
    check('Fix: add the name' in await pg.inner_text('#users-body'), f'{label} users: invite checks the name')
    await pg.fill('#u-name', 'Priya Nair'); await pg.fill('#u-email', 'priya'); await pg.click('#send-invite')
    check('Fix: write the email' in await pg.inner_text('#users-body'), f'{label} users: invite checks the email')
    await pg.fill('#u-email', 'priya.nair@example.com'); await pg.select_option('#u-role', 'kitchen'); await pg.click('#send-invite')
    check('Invite saved for Priya Nair' in await pg.inner_text('#users-body') and 'Invited' in await pg.inner_text('#users-body'), f'{label} users: invite saved, shown as Invited')
    await pg.select_option('[data-role-email="priya.nair@example.com"]', 'counter')
    check('Priya Nair is now Counter' in await pg.inner_text('#users-body'), f'{label} users: change role')
    await pg.click('[data-remove="jonas.pell@example.com"]')
    check('Remove Jonas Pell?' in await pg.inner_text('#users-body'), f'{label} users: remove asks first')
    await pg.click('[data-remove-no]'); check('Remove Jonas Pell?' not in await pg.inner_text('#users-body'), f'{label} users: keep access closes the question')
    await pg.click('[data-remove="jonas.pell@example.com"]'); await pg.click('[data-remove-yes]')
    check('Jonas Pell no longer has access' in await pg.inner_text('#users-body'), f'{label} users: removed')
    await pg.click('#whoami [data-go=signin]'); await pg.click('[data-signin="jonas.pell@example.com"]')
    check('access was removed' in await pg.inner_text('#signin-body'), f'{label} users: a removed person is locked out')
    # end of the day: summary, then lock
    await pg.click('#whoami [data-go=signin]'); await pg.click(f'[data-signin="{OWNER}"]'); await pg.click('nav [data-go=office]'); await pg.click('[data-sub="o:dates"]')
    await pg.click('[data-daysum=E0]')
    st = await pg.inner_text('#office-body')
    check('Day summary: Saturday Loaf Day' in st and 'Items sold' in st and 'Takings' in st and '$76.80' in st, f'{label} day summary shows sold, collected, waste and takings')
    fam = await pg.evaluate("getComputedStyle(document.querySelector('.kpin')).fontFamily + '|' + getComputedStyle(document.querySelector('.kpin')).fontSize + '|' + getComputedStyle(document.querySelector('.kpin')).fontWeight")
    check(fam.startswith('"Open Sans"') and '32px' in fam and fam.endswith('700'), f'{label} KPI numbers are Open Sans 700 at 32px ({fam})')
    await pg.click('[data-closeday=E0]'); check('Lock Saturday Loaf Day?' in await pg.inner_text('#office-body'), f'{label} close the day asks first')
    await pg.click('[data-closeday-no]'); check('Lock Saturday' not in await pg.inner_text('#office-body'), f'{label} keep open cancels')
    await pg.click('[data-closeday=E0]'); await pg.click('[data-closeday-yes=E0]')
    check('closed and locked' in await pg.inner_text('#office-body') and 'Done' in await pg.inner_text('#office-body'), f'{label} the day is locked and shown as Done')
    check(await pg.locator('[data-closeday=E0]').count() == 0, f'{label} a locked day has no Close the day button')
    await pg.click('[data-closenow=E1]'); await pg.click('[data-daysum=E1]'); await pg.click('[data-closeday=E1]'); await pg.click('[data-closeday-yes=E1]')
    check('Fix: 2 orders are still waiting' in await pg.inner_text('#office-body'), f'{label} day with waiting orders cannot be closed')
    # back to a customer for the order flow
    await pg.click('#whoami [data-go=signin]'); await pg.click('#signin-body [data-go=order]')
    await pg.evaluate("document.querySelector('#demo-tools').open=true"); await pg.click('#reset'); await pg.wait_for_timeout(200); await pg.click('nav [data-go=order]')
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
    # customer sign-in with the demo code, My orders, pay now by card
    await pg.evaluate("document.querySelector('#demo-tools').open=true"); await pg.click('#reset'); await pg.wait_for_timeout(200)
    check('Move past the order cut-off' in await pg.evaluate("document.querySelector('#demo-tools').textContent"), f'{label} demo tools: cut-off button is worded plainly')
    await pg.click('#whoami [data-go=signin]')
    si = await pg.inner_text('#signin-body')
    check('Customers' in si and 'Staff' in si, f'{label} sign-in: customers and staff')
    await pg.fill('#c-email', 'bad'); await pg.click('#c-send')
    check('Fix: write your email' in await pg.inner_text('#signin-body'), f'{label} customer sign-in: bad email gives a Fix message')
    await pg.fill('#c-email', 'maple@example.com'); await pg.click('#c-send')
    code = re.search(r'Demo code:\s*(\d{6})', await pg.inner_text('#signin-body'))
    check(bool(code), f'{label} customer sign-in: the Demo code is shown on screen')
    await pg.fill('#c-code', '000000' if code.group(1) != '000000' else '111111'); await pg.click('#c-signin')
    check('Fix: that code does not match' in await pg.inner_text('#signin-body'), f'{label} customer sign-in: a wrong code is refused')
    await pg.fill('#c-code', code.group(1)); await pg.click('#c-signin'); await pg.wait_for_timeout(150)
    check((await pg.locator('nav button').all_inner_texts()) == ['My orders', 'Order'], f'{label} customer: tabs are My orders and Order')
    wt = await pg.inner_text('#whoami')
    check('maple@example.com' in wt and 'Customer' in wt and 'Sign out' in wt, f'{label} customer: header shows who is signed in')
    mo = await pg.inner_text('#orders-body')
    check(all(x in mo for x in ['Ordered', 'Paid', 'Being baked', 'Packed', 'Ready to collect', 'Collected']) and 'View or cancel' in mo, f'{label} My orders: full progress list')
    await audit(['orders'])
    for h_ in ['kitchen', 'counter', 'office', 'reports', 'users', 'packing']:
        await pg.evaluate(f"location.hash = '#{h_}'"); await pg.wait_for_timeout(120)
        check("You don't have access" in await pg.inner_text('#noaccess-body'), f'{label} customer: #{h_} is refused')
    await pg.click('#noaccess-body [data-go=start]')
    check(await pg.locator('#p-orders').is_visible(), f'{label} customer: link goes back to My orders')
    await pg.click('nav [data-go=order]')
    check('Owner\'s offer: 5% off 6 or more items' in await pg.inner_text('#order-body') and 'Max 4 per order' in await pg.inner_text('#order-body'), f'{label} order: offer rule shown before anything is in the basket, Max per order')
    check(await pg.input_value('#f-email') == 'maple@example.com', f'{label} order: email filled from sign-in')
    await pg.click('[data-inc=COUNTRY]'); await pg.fill('#f-name', 'Maple Ashby'); await pg.check('input[value="10:00 am to 11:00 am"]'); await pg.check('input[name=pay][value=card]')
    await pg.click('#place'); await pg.wait_for_timeout(1300)
    ck = await pg.inner_text('#checkout-body')
    check("Demo checkout: in the real system this is the payment provider's secure page (for example Stripe or Square). No card details are entered here." in ck, f'{label} checkout: clearly labelled demo page')
    check(await pg.locator('#checkout-body input, #checkout-body textarea, #checkout-body select').count() == 0 and await pg.locator('[data-checkout=paid]').count() == 1 and await pg.locator('[data-checkout=cancel]').count() == 1, f'{label} checkout: Pay and Cancel only, no card form')
    await pg.click('[data-checkout=cancel]'); await pg.wait_for_timeout(150)
    cf = await pg.inner_text('#confirm')
    check('Not paid' in cf and 'Pay now by card' in cf and 'Pay at pickup instead' in cf, f'{label} checkout: cancel gives Not paid with two ways forward')
    await pg.click('[data-payagain=retry]'); await pg.wait_for_timeout(100); await pg.click('[data-checkout=paid]'); await pg.wait_for_timeout(150)
    check('Paid online' in await pg.inner_text('#confirm'), f'{label} checkout: Pay gives Paid online')
    await pg.click('nav [data-go=orders]')
    await pg.locator('#orders-body [data-mine]').first.click()
    check('Paid online. Just collect it on' in await pg.inner_text('#mine-body') and 'Pay when you collect' not in await pg.inner_text('#mine-body'), f'{label} private order page: paid online says just collect it')
    await pg.click('nav [data-go=orders]')
    check('paid online' in (await pg.inner_text('#orders-body')) and (await pg.inner_text('#orders-body')).count('Order SM-') >= 2, f'{label} My orders: the new order is listed as paid online')
    await pg.click('nav [data-go=order]'); await pg.fill('#f-name', 'Temp Name')
    await pg.click('#whoami [data-signout]'); await pg.wait_for_timeout(100)
    check(await pg.input_value('#f-name') == '' and await pg.input_value('#f-email') == '', f'{label} customer: sign out clears the name and email on the form')
    await cust_in(pg, 'lena@example.com')
    check(await pg.input_value('#f-name') == '' and await pg.input_value('#f-email') == 'lena@example.com', f'{label} customer: the form is filled only from the signed-in customer')
    await pg.click('#whoami [data-signout]'); await pg.wait_for_timeout(100)
    check((await pg.locator('nav button').all_inner_texts()) == ['Order'], f'{label} customer: Sign out goes back to Order only')
    # role pages
    await pg.evaluate("document.querySelector('#demo-tools').open=true"); await pg.click('#reset'); await pg.wait_for_timeout(200)
    await sign_in(OWNER); await pg.click('nav [data-go=kitchen]')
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
    kt = await pg.inner_text('#kitchen-body')
    check('4 of 5 items baked. 1 to go.' in kt and 'SKU' not in kt and 'Not started' in kt and 'Baked' in kt, f'{label} kitchen: progress box, no SKU column, statuses')
    await pg.click('[data-bakeby="COUNTRY:-1"]')
    check('In progress (2 of 3)' in await pg.inner_text('#kitchen-body') and '3 of 5 items baked. 2 to go.' in await pg.inner_text('#kitchen-body'), f'{label} kitchen: stepper shows In progress and updates the box')
    await pg.click('[data-bakeby="COUNTRY:1"]')
    await pg.fill('[data-bake=RYE]', '9'); await pg.press('[data-bake=RYE]', 'Tab')
    check('Fix: baked must be a whole number from 0 to 1' in await pg.inner_text('#kitchen-body'), f'{label} kitchen: too many baked gives a Fix message')
    check('Packing (' not in await pg.inner_text('#kitchen-body') and await pg.locator('[data-act=pack]').count() == 0, f'{label} kitchen: bakes only, no packing')
    await pg.click('nav [data-go=packing]')
    kp = await pg.inner_text('#packing-body')
    check('1 of 2 orders packed.' in kp and 'Waiting for baking' in kp and 'Packed' in kp, f'{label} packing: shows packed and waiting for baking')
    check(await pg.locator('[data-act=pack]').count() == 0 and await pg.locator('[data-sub="k:production"]').count() == 0, f'{label} packing: no Mark packed until baked')
    await pg.click('nav [data-go=kitchen]'); await pg.click('[data-bakeby="BUN:1"]')
    check('All baked.' in await pg.inner_text('#kitchen-body'), f'{label} kitchen: all baked')
    await pg.click('nav [data-go=packing]'); await pg.click('[data-act=pack]')
    check('2 of 2 orders packed.' in await pg.inner_text('#packing-body'), f'{label} packing: Mark packed works')
    await pg.click('nav [data-go=counter]')
    ct = await pg.inner_text('#counter-body')
    check('Ready to collect (2)' in ct and await pg.locator('[data-open]').count() == 2 and 'Paid online' in ct, f'{label} counter: both packed orders listed, one shows Paid online')
    tabre = r'Paid and collected \((\d)\)' if w > 640 else r'Collected \((\d)\)'
    async def paid_count(): return int(re.search(tabre, await pg.inner_text('#counter-body')).group(1))
    await pg.locator('[data-open]').first.click()
    cp = await pg.inner_text('#counter-body')
    check('Paid online' in cp and 'Mark collected' in cp and await pg.locator('[data-act=collect][data-method]').count() == 0 and 'Not collected' in cp, f'{label} counter: online-paid order has no payment step, only Mark collected and Not collected')
    await pg.click('[data-act=collect]:not([data-method])'); await pg.wait_for_timeout(200)
    check(await paid_count() == 1, f'{label} counter: Mark collected moves the online order to Collected')
    await pg.click('[data-sub="c:paid"]')
    pt = await pg.inner_text('#counter-body')
    check('Paid by' in pt and 'Card online' in pt, f'{label} counter: paid tab says Card online')
    tabs = await pg.evaluate("[...document.querySelectorAll('.subtab')].map(t => [t.innerText, t.getBoundingClientRect().height])")
    check(all(h_ < 60 for _, h_ in tabs) and (w > 640 or any(x[0].startswith('Collected (') for x in tabs)), f'{label} counter: tab labels fit on one line ({[x[0] for x in tabs]})')
    await pg.click('[data-act=undo]'); await pg.wait_for_timeout(100)
    check(await paid_count() == 0, f'{label} counter: undo puts it back')
    await pg.click('[data-sub="c:ready"]'); await pg.locator('[data-open]').last.click()
    check(await pg.locator('[data-act=collect][data-method]').count() == 4 and 'Paid by card' in await pg.inner_text('#counter-body'), f'{label} counter: four ways to take payment, including Paid by card')
    await pg.click('[data-act=noshow]')
    check('Not collected (1)' in await pg.inner_text('#counter-body'), f'{label} counter: not collected is counted')
    # paid-online no-show: keep as credit, then undo, then refund on a second online order
    await pg.click('[data-sub="c:ready"]'); await pg.locator('[data-open]').first.click(); await pg.click('[data-act=noshow]'); await pg.click('[data-sub="c:missed"]')
    ms = await pg.inner_text('#counter-body')
    check('Paid online, not collected (1)' in ms and 'Refund' in ms and 'Keep as credit' in ms, f'{label} counter: paid-online no-show asks the owner to Refund or Keep as credit')
    await pg.click('[data-act=credit]'); await pg.wait_for_timeout(100)
    check('Kept as credit' in await pg.inner_text('#counter-body') and 'Paid online, not collected' not in await pg.inner_text('#counter-body'), f'{label} counter: Keep as credit is shown')
    await pg.locator('tr:has-text("Maple Ashby") [data-act=undo]').click(); await pg.wait_for_timeout(100)
    await pg.evaluate("(()=>{const st=__demo.store(),L={waitLock(){},releaseLock(){}};const r=Core.runSync(Core.orderGen(st,{ref:'web-zz9-testref01',eventId:'E1',name:'Zed Test',email:'zed@example.com',slot:'11:00 am to 12:00 pm',notes:'',pay:'card',lines:[{sku:'COUNTRY',qty:1}]}),L);Core.runSync(Core.payOnlineGen(st,{orderNumber:r.order.orderNumber,token:r.order.token,result:'paid'}),L);r.order.packedAt=new Date().toISOString();})()")
    await pg.click('nav [data-go=kitchen]'); await pg.click('nav [data-go=counter]')
    await pg.click('[data-sub="c:ready"]'); await pg.locator('[data-open]').last.click(); await pg.click('[data-act=noshow]'); await pg.click('[data-sub="c:missed"]')
    await pg.click('[data-act=refund]'); await pg.wait_for_timeout(100)
    check('Refunded' in await pg.inner_text('#counter-body'), f'{label} counter: Refund shows Refunded')
    check(await pg.locator('tr:has-text("Zed Test") [data-act=undo]').count() == 0 and 'Refunded on' in await pg.inner_text('tr:has-text("Zed Test")') and 'by Maple Ashby' in await pg.inner_text('tr:has-text("Zed Test")'), f'{label} counter: no Undo button on a refunded order, a Refunded on [date] by [owner] line instead')
    await pg.click('[data-sub="c:ready"]')
    check('already refunded' not in await pg.inner_text('#counter-body'), f'{label} counter: a Fix message is cleared when you change tab')
    await pg.locator('[data-open]').first.click(); await pg.click('[data-act=collect]:not([data-method])')
    await pg.click('nav [data-go=reports]')
    rt = await pg.inner_text('#reports-body')
    check('Takings by day' in rt and 'Period' in rt and 'This week' in rt and 'Reconcile the day' in rt, f'{label} takings: period control, per-day table, next open day selected')
    hh = await pg.evaluate('document.documentElement.scrollHeight')
    check(w > 600 or hh < 2500, f'{label} takings: phone page is short enough ({hh}px, target under 2500)')
    check('Sat, Dec 5, 2026' in rt and '76.80' in rt and 'Reconciled' in rt, f'{label} takings: the per-day table lists last week with its total')
    await pg.locator('[data-takeday=E0]:visible').click()
    rt = await pg.inner_text('#reports-body')
    check('$76.80 taken' in rt and 'Cash taken $20.25' in rt and 'The drawer should hold $70.25' in rt and 'Reconciled by Maple Ashby' in rt and 'Card online' in rt and 'Card in person' in rt, f'{label} takings: cash taken, drawer = float + cash, card split, reconciled')
    check('Cash float: $50.00' in rt and 'float + cash taken = $70.25' in rt, f'{label} takings: float on its own line')
    check('Taken in total: 76.80 from 4 paid orders' in rt and 'Expected ($)' in rt and 'Counted ($)' in rt and 'Orders' not in rt.split('Reconcile the day')[1].split('Taken in total')[0], f'{label} takings: reconcile table has Method, Expected, Counted and the taken total equals the paid orders')
    await pg.click('[data-sub="r:sales"]'); await pg.select_option('#r-day', 'all')
    import re as _re
    rs = await pg.inner_text('#reports-body')
    check('Dec 1 to Dec 31, 2026: $97.05 taken from 5 paid orders.' in rs and 'Period' in rs and 'All pickup days in this period' in rs, f'{label} reports: period line names the dates ({rs[:120]!r})')
    check('Missed' in rs and 'Not collected' not in rs.split('Sales by item')[1].split('Measure')[0] and "Discounts: owner's offer 5% on 1 order." in rs and '−1.95' in rs, f'{label} reports: Missed header, discount line, minus sign')
    await pg.click('[data-period=thisweek]')
    check('No pickup days in this period.' in await pg.inner_text('#reports-body'), f'{label} reports: this week (Sun to Sat) holds no pickup day yet')
    await pg.click('[data-period=lastweek]')
    check('Sat, Dec 5, 2026' in await pg.inner_text('#reports-body'), f'{label} reports: last week (Sun to Sat) holds the Dec 5 pickup day')
    await pg.click('[data-period=custom]')
    await pg.fill('#r-from', '12/10/2026'); await pg.press('#r-from', 'Tab'); await pg.wait_for_timeout(100); await pg.fill('#r-to', '12/01/2026'); await pg.press('#r-to', 'Tab'); await pg.wait_for_timeout(100)
    check('Fix: the To date must not be before the From date.' in await pg.inner_text('#reports-body'), f'{label} reports: To before From gives a Fix message')
    await pg.fill('#r-from', '12/01/2026'); await pg.press('#r-from', 'Tab'); await pg.wait_for_timeout(100); await pg.fill('#r-to', '12/07/2026'); await pg.press('#r-to', 'Tab'); await pg.wait_for_timeout(100)
    await pg.fill('#r-from', '1 Dec'); await pg.press('#r-from', 'Tab'); await pg.wait_for_timeout(100)
    check('Fix: write each date like 12/31/2026.' in await pg.inner_text('#reports-body'), f'{label} reports: a wrongly written date gives a Fix message')
    await pg.fill('#r-from', '12/01/2026'); await pg.press('#r-from', 'Tab'); await pg.wait_for_timeout(100)
    rc = await pg.inner_text('#reports-body')
    check('Dec 1 to Dec 7, 2026: $76.80 taken from 4 paid orders.' in rc, f'{label} reports: custom range works ({rc[:160]!r})')
    await pg.select_option('#r-day', 'E0')
    check('Saturday Loaf Day, ' in await pg.inner_text('#reports-body'), f'{label} reports: pickup day filter names the day')
    await pg.click('[data-sub="r:best"]')
    check('Country loaf' in await pg.inner_text('#reports-body'), f'{label} reports: best sellers')
    await pg.click('[data-sub="r:waste"]')
    wt_ = await pg.inner_text('#reports-body')
    check('Seeded rye' in wt_ and 'Missed (% of ordered)' in wt_ and 'Baked but not collected' in wt_ and 'Share' not in wt_, f'{label} reports: waste lists the missed items')
    # takings for this week's day: close orders, count, mismatch, note, reconcile
    await pg.evaluate("__demo.store().getEvent('E1').cutoff = new Date(Date.now() - 1000).toISOString()")
    await pg.click('[data-sub="r:takings"]'); await pg.click('[data-period=thismonth]'); await pg.locator('[data-takeday=E1]:visible').click()
    await pg.fill('#t-float', '50.00'); await pg.fill('[data-take="counted:Cash"]', '50.00'); await pg.fill('[data-take="counted:Card online"]', '19.00')
    tt = await pg.inner_text('#reports-body')
    check('The counts do not match' in tt and 'Card online $1.25 short' in tt and '-1.25' not in tt and '−1.25' in tt, f'{label} takings: a difference shows the warning with the amount')
    check('Expected cash in the drawer = float + cash taken = $50.00' in tt, f'{label} takings: expected cash line')
    check(await pg.locator('.stickybar #take-save').count() == 1 and 'Difference: ' in await pg.inner_text('.stickybar'), f'{label} takings: Mark reconciled sits in a sticky bar with the difference')
    await pg.click('#take-save')
    check('Fix: write a note to explain the $1.25 short for Card online.' in await pg.inner_text('#reports-body'), f'{label} takings: a difference needs a note')
    await pg.fill('#tn-Card-online', 'Provider fee taken off the payout'); await pg.click('#take-save')
    tt = await pg.inner_text('#reports-body')
    check('Reconciled by Maple Ashby' in tt and 'Provider fee' in tt and await pg.locator('[data-take]').count() == 0, f'{label} takings: reconciled, locked, note kept')
    await pg.click('nav [data-go=office]'); await pg.click('[data-sub="o:dates"]'); await pg.click('[data-daysum=E1]')
    ds = await pg.inner_text('#office-body')
    check('$20.25' in ds and 'money received' in ds, f'{label} day summary: takings equal the Takings tab ($20.25)')
    await pg.click('nav [data-go=counter]')
    check(await pg.locator('[data-act=undo]').count() == 0 and 'reconciled and locked' in await pg.inner_text('#counter-body'), f'{label} counter: a reconciled day has no Undo')
    await pg.click('nav [data-go=office]'); await pg.click('[data-sub="o:disc"]')
    dt = await pg.inner_text('#office-body')
    check("Owner's offer is on." in dt and 'Last changed by' in dt, f'{label} discounts: tab shows the rule')
    await pg.fill('#d-pct', '60'); await pg.click('#disc-save')
    check('Fix: % off must be a whole number from 1 to 50.' in await pg.inner_text('#office-body'), f'{label} discounts: bad percent gives a Fix message')
    await pg.click('[data-sub="o:menu"]'); await pg.click('[data-sub="o:disc"]')
    check('Fix: % off' not in await pg.inner_text('#office-body'), f'{label} discounts: the Fix message is gone after changing tab')
    await pg.fill('#d-pct', '60'); await pg.click('#disc-save'); await pg.fill('#d-pct', '60')
    await pg.fill('#d-pct', '10'); await pg.fill('#d-min', '4'); await pg.click('#disc-save')
    dt = await pg.inner_text('#office-body')
    check('Saved. New orders use 10% off 4 or more items.' in dt and 'Last changed by Maple Ashby' in dt, f'{label} discounts: saved and logged')
    wd = await pg.evaluate("__demo.store().events.map(e => Core.weekdayMismatch(e)).filter(Boolean)")
    check(not wd, f'{label} seed: every pickup day name matches its weekday {wd}')
    await pg.click('[data-sub="o:checks"]')
    ck_ = (await pg.inner_text('#office-body')).lower()
    check('max per order' in ck_ and 'limit' not in ck_, f'{label} checks: says max per order, never limit')
    await pg.click('[data-sub="o:dates"]')
    check('Saturday Loaf Day (last week)' not in await pg.inner_text('#office-body'), f'{label} seed: no (last week) in the name')
    await pg.click('[data-sub="o:menu"]')
    nm = await pg.evaluate("[...document.querySelectorAll('#office-body textarea[data-k=name]')].filter(t=>t.scrollHeight>t.clientHeight+1).map(t=>t.value)")
    check(not nm, f'{label} menu: every item name shows in full {nm}')
    mh = await pg.inner_text('#office-body')
    check('Max per order' in mh and 'Still available' in mh and 'Limit' not in mh, f'{label} menu: Max per order and Still available headers')
    wk = await pg.evaluate("[...document.querySelectorAll('#office-body th')].filter(t=>t.scrollWidth>t.clientWidth+1||t.getBoundingClientRect().height>60).map(t=>t.textContent)")
    check(not wk or w < 760, f'{label} menu: headers stay on one line {wk}')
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
    await pg.click('[data-sub="o:orders"]')
    oo = await pg.inner_text('#office-body')
    check('Order number' in oo and 'Discount ($)' in oo and 'Show all columns (14)' in oo and 'Created' not in oo, f'{label} staff orders: order number and discount by default')
    ow = await pg.evaluate('document.documentElement.scrollWidth - window.innerWidth')
    check(ow <= 0, f'{label}: no sideways scroll')
    check(not logs, f'{label}: no console errors {logs}')
    await b.close()

async def main():
    async with async_playwright() as p:
        await run(p, 1280, 900, False); await run(p, 390, 844, True)
    print('\nbrowser check:', 'FAILED' if fails else 'passed'); sys.exit(1 if fails else 0)
asyncio.run(main())
