"""Browser check: clicks every path, checks console errors, and asserts equal spacing gaps.
Run: python3 tests/browser_check.py   (needs Playwright with Chromium)"""
import asyncio, os, re, sys
from playwright.async_api import async_playwright
CUSTOMER_VIEWS = ['order']
STAFF_VIEWS = ['kitchen', 'packing', 'counter', 'office', 'reports', 'users']
OWNER = 'maple.ashby@example.com'; COUNTER = 'jonas.pell@example.com'; KITCHEN = 'ines.marlow@example.com'; PACKING = 'rafael.costa@example.com'; REMOVED = 'tomas.reyes@example.com'; DANA = 'dana.whitfield@example.com'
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
    await pg.clock.set_fixed_time('2026-12-12T09:00:00')  # the dates below are checked against a fixed Saturday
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
    ROLE_FOR = {'kitchen': KITCHEN, 'packing': PACKING, 'counter': COUNTER, 'office': OWNER, 'reports': OWNER, 'users': OWNER}
    cur = {'who': None}
    async def nav(view):   # each role sees only its own tabs, so switch to the person who owns the tab
        who = ROLE_FOR[view]
        if cur['who'] != who: await sign_in(who); cur['who'] = who
        await pg.click(f'nav [data-go={view}]')
    # customer: no sign-in, only Order
    check((await pg.locator('nav button').all_inner_texts()) == ['Order'], f'{label} customer: the only tab is Order')
    wt = await pg.inner_text('#whoami')
    check('Sign in' in wt and 'Signed in as' not in wt, f'{label} customer: header offers Sign in, no staff header')
    await audit(CUSTOMER_VIEWS)
    await go_view('home')
    check('pay by card when you order' in await pg.inner_text('main') and 'pay when you collect' not in (await pg.inner_text('main')).lower() and 'Zelle' not in await pg.inner_text('main'), f'{label} home: banner says pay by card when you order')
    # staff sign-in screen, then the owner
    await pg.click('footer [data-go=signin]')
    si0 = await pg.inner_text('#signin-body')
    check(all(x in si0 for x in ['Owner', 'Kitchen', 'Packing', 'Counter', 'Removed user (shows blocked access)']) and 'Demo: pick a role to see what that person can see and do. In the real system everyone signs in with their own account.' in si0, f'{label} staff sign-in lists roles and the hint')
    check(not any(n in si0 for n in ['Maple', 'Ines', 'Rafael', 'Jonas', 'Tomas', '@example.com']) or 'maple@example.com' in si0 and not any(n in si0 for n in ['Maple Ashby', 'Jonas Pell', 'Tomas Reyes', 'Ines Marlow', 'Rafael Costa', 'ines.marlow', 'jonas.pell']), f'{label} staff sign-in shows no names or staff emails')
    await pg.click(f'[data-signin="{REMOVED}"]')
    check('access was removed' in await pg.inner_text('#signin-body'), f'{label} sign-in: removed user is blocked')
    await pg.click(f'[data-signin="{OWNER}"]')
    check('Maple Ashby' in await pg.inner_text('#whoami') and 'Owner' in await pg.inner_text('#whoami'), f'{label} the name shows only after sign-in, in the header')
    check((await pg.locator('nav button').all_inner_texts()) == ['Back office', 'Reports', 'Users and access'], f'{label} owner nav: Back office, Reports, Users only')
    check('Maple Ashby' in await pg.inner_text('#whoami') and 'Switch role' in await pg.inner_text('#whoami'), f'{label} staff header shows the role and Switch role')
    # each role sees only its own tabs, and every other view is refused when opened by URL hash
    ALL_VIEWS = ['kitchen', 'packing', 'counter', 'office', 'reports', 'users']
    ROLES_TABLE = [
        (OWNER, 'Owner', ['Back office', 'Reports', 'Users and access'], ['office', 'reports', 'users']),
        (KITCHEN, 'Kitchen', ['Kitchen'], ['kitchen']),
        (PACKING, 'Packing', ['Packing'], ['packing']),
        (COUNTER, 'Counter', ['Counter'], ['counter']),
        (DANA, 'Packing and Counter', ['Packing', 'Counter'], ['packing', 'counter']),
    ]
    for who, name, tabs, views in ROLES_TABLE:
        await pg.click('#whoami [data-go=signin]'); await pg.click(f'[data-signin="{who}"]')
        check((await pg.locator('nav button').all_inner_texts()) == tabs, f'{label} {name}: the visible tabs are exactly {tabs}')
        check(not await pg.locator('footer [data-go=signin]').is_visible(), f'{label} {name}: the footer Sign in link is hidden while signed in')
        await audit(views)
        for v in ALL_VIEWS:
            await pg.evaluate(f"location.hash = '#{v}'"); await pg.wait_for_timeout(150)
            if v in views:
                check(await pg.locator('#p-' + v).is_visible() and await pg.locator('#noaccess-body').inner_text() == '', f'{label} {name}: #{v} opens')
            else:
                check("You don't have access to this. Ask your admin." in await pg.inner_text('#noaccess-body'), f'{label} {name}: #{v} is refused')
                check(await pg.locator('#noaccess-body [data-go=signin]').count() == 1, f'{label} {name}: the refusal has a Sign in link')
        await pg.evaluate("location.hash = '#orders'"); await pg.wait_for_timeout(150)
        check("You don't have access" in await pg.inner_text('#noaccess-body'), f'{label} {name}: My orders is refused (customers only)')
        await pg.click('#noaccess-body [data-go=start]')
        check(await pg.locator('#p-' + views[0]).is_visible(), f'{label} {name}: the link goes back to {tabs[0]}')
    # customer (not signed in): only Order, every staff view refused
    await pg.reload(); await pg.wait_for_timeout(400)
    check((await pg.locator('nav button').all_inner_texts()) == ['Order'] and await pg.locator('footer [data-go=signin]').is_visible(), f'{label} customer: the only tab is Order, and the footer Sign in link shows')
    for v in ALL_VIEWS + ['orders']:
        await pg.evaluate(f"location.hash = '#{v}'"); await pg.wait_for_timeout(150)
        check("You don't have access" in await pg.inner_text('#noaccess-body'), f'{label} customer: #{v} is refused')
    await pg.evaluate("location.hash = '#order'"); await pg.wait_for_timeout(150)
    check(await pg.locator('#p-order').is_visible(), f'{label} customer: #order opens')
    # the combined person is listed with both roles ticked, and sees exactly those two sections
    await pg.click('#whoami [data-go=signin]'); await pg.click(f'[data-signin="{OWNER}"]'); await pg.click('nav [data-go=users]')
    check(await pg.locator(f'[data-roles-email="{DANA}"]:checked').evaluate_all('els => els.map(e => e.value)') == ['packing', 'counter'], f'{label} users: the sample person shows Packing and Counter ticked')
    check(await pg.locator(f'[data-roles-email="{OWNER}"]:checked').evaluate_all('els => els.map(e => e.value)') == ['owner'], f'{label} users: the owner shows only Owner ticked')
    # owner: users and access
    await pg.click('#whoami [data-go=signin]'); await pg.click(f'[data-signin="{OWNER}"]'); await pg.click('nav [data-go=users]')
    check('Maple Ashby' in await pg.inner_text('#users-body') and 'Removed people (1)' in await pg.inner_text('#users-body'), f'{label} users: list shows people and the removed one')
    await pg.click('#invite summary'); await pg.click('#send-invite')
    check('Fix: add the name' in await pg.inner_text('#users-body'), f'{label} users: invite checks the name')
    await pg.fill('#u-name', 'Priya Nair'); await pg.fill('#u-email', 'priya'); await pg.click('#send-invite')
    check('Fix: write the email' in await pg.inner_text('#users-body'), f'{label} users: invite checks the email')
    await pg.fill('#u-email', 'priya.nair@example.com'); await pg.check('#u-role-packing'); await pg.click('#send-invite')
    check('Invite saved for Priya Nair' in await pg.inner_text('#users-body') and 'Invited' in await pg.inner_text('#users-body'), f'{label} users: invite saved, shown as Invited')
    await pg.check('[data-roles-email="priya.nair@example.com"][value=counter]'); await pg.uncheck('[data-roles-email="priya.nair@example.com"][value=kitchen]'); await pg.uncheck('[data-roles-email="priya.nair@example.com"][value=packing]')
    check('Priya Nair is now Counter' in await pg.inner_text('#users-body'), f'{label} users: change roles with checkboxes')
    await pg.check('[data-roles-email="priya.nair@example.com"][value=packing]')
    check('Priya Nair is now Packing and Counter' in await pg.inner_text('#users-body'), f'{label} users: a person can hold two roles')
    await pg.click('[data-roles-email="maple.ashby@example.com"][value=kitchen]'); await pg.click('[data-roles-email="maple.ashby@example.com"][value=owner]')
    check('at least one Owner' in await pg.inner_text('#err-summary'), f'{label} users: the last Owner cannot be unticked')
    await pg.click('[data-roles-email="maple.ashby@example.com"][value=kitchen]')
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
    check('Day summary: Saturday Loaf Day' in st and 'Items sold' in st and 'Net takings' in st and '$90.55' in st, f'{label} day summary shows sold, collected, waste and takings')
    fam = await pg.evaluate("getComputedStyle(document.querySelector('.kpin')).fontFamily + '|' + getComputedStyle(document.querySelector('.kpin')).fontSize + '|' + getComputedStyle(document.querySelector('.kpin')).fontWeight")
    check(fam.startswith('"Open Sans"') and '32px' in fam and fam.endswith('700'), f'{label} KPI numbers are Open Sans 700 at 32px ({fam})')
    await pg.click('[data-closeday=E0]'); check('Lock Saturday Loaf Day?' in await pg.inner_text('#office-body'), f'{label} close the day asks first')
    await pg.click('[data-closeday-no]'); check('Lock Saturday' not in await pg.inner_text('#office-body'), f'{label} keep open cancels')
    await pg.click('[data-closeday=E0]'); await pg.click('[data-closeday-yes=E0]')
    check('closed and locked' in await pg.inner_text('#office-body') and 'Done' in await pg.inner_text('#office-body'), f'{label} the day is locked and shown as Done')
    check(await pg.locator('[data-closeday=E0]').count() == 0, f'{label} a locked day has no Close the day button')
    await pg.click('[data-closenow=E1]'); await pg.click('[data-daysum=E1]'); await pg.click('[data-closeday=E1]')
    check('Fix: 2 orders are still waiting' in await pg.inner_text('#err-summary') and await pg.locator('[data-closeday=E1]').is_enabled(), f'{label} day with waiting orders cannot be closed: the button stays on and a summary says why')
    # partly filled forms: buttons stay on, a summary lists each problem with a link, and each field has its own message
    async def summary_ok(name, ids, enabled_sel):
        sm = pg.locator('#err-summary'); await sm.wait_for()
        links = await sm.locator('a[data-focus]').evaluate_all('els => els.map(e => e.dataset.focus)')
        check(all(i in links for i in ids), f'{label} {name}: summary links to {ids} (got {links})')
        for i in ids:
            check(await pg.locator(f'#e-{i}').count() == 1 and await pg.locator(f'#{i}').get_attribute('aria-invalid') == 'true', f'{label} {name}: message under field {i}')
        await sm.locator(f'a[data-focus="{ids[0]}"]').click()
        check(await pg.evaluate("document.activeElement.id") == ids[0], f'{label} {name}: the first link moves focus to its field')
        check(await pg.locator(enabled_sel).is_enabled(), f'{label} {name}: the button stays on')
    await pg.click('#whoami [data-go=signin]'); await pg.click(f'[data-signin="{OWNER}"]'); await pg.click('nav [data-go=users]')
    await pg.click('#invite summary'); await pg.fill('#u-name', 'Priya Nair'); await pg.click('#send-invite')
    await summary_ok('invite form', ['u-email'], '#send-invite')
    await pg.fill('#u-name', ''); await pg.fill('#u-email', ''); await pg.click('#send-invite')
    await summary_ok('invite form, nothing filled', ['u-name', 'u-email'], '#send-invite')
    await pg.click('nav [data-go=office]'); await pg.click('[data-sub="o:settings"]'); await pg.fill('#d-pct', '99'); await pg.click('#disc-save')
    await summary_ok('discount form', ['d-pct'], '#disc-save')
    # back to a customer for the order flow
    await pg.click('#whoami [data-go=signin]'); await pg.click('#signin-body [data-go=order]')
    await pg.evaluate("document.querySelector('#demo-tools').open=true"); await pg.click('#reset'); await pg.wait_for_timeout(200); await pg.click('nav [data-go=order]')
    # order flow
    await pg.click('nav [data-go=order]'); await pg.click('#place')
    check('Fix: add your name' in await pg.inner_text('#err-summary'), f'{label} order: empty form shows Fix messages')
    check('All fields are needed unless marked optional.' in await pg.inner_text('#order-body') and 'Notes (optional)' in await pg.inner_text('#order-body'), f'{label} order: required fields are explained, Notes is marked optional')
    check(await pg.locator('#place').is_enabled(), f'{label} order: Place order is never greyed out')
    await pg.reload(); await pg.wait_for_timeout(300); await pg.click('nav [data-go=order]')
    await pg.click('[data-inc=COUNTRY]'); await pg.fill('#f-name', 'Maya Torres'); await pg.click('#place')
    sm = await pg.inner_text('#err-summary')
    check('Fix: add your email' in sm and 'Fix: choose a pickup time' in sm and 'Fix: add your name' not in sm, f'{label} order partly filled: summary lists only the missing email and pickup time')
    check(await pg.locator('#err-summary a[data-focus=f-email]').count() == 1 and await pg.locator('#err-summary a[data-focus=f-slot]').count() == 1, f'{label} order partly filled: each problem links to its field')
    check(await pg.locator('#e-email').count() == 1 and await pg.locator('#e-slot').count() == 1 and await pg.locator('#e-name').count() == 0, f'{label} order partly filled: a message under each missing field')
    await pg.click('#err-summary a[data-focus=f-email]'); check(await pg.evaluate("document.activeElement.id") == 'f-email', f'{label} order partly filled: the link focuses the email field')
    await pg.click('[data-dec=COUNTRY]'); await pg.click('[data-dec=COUNTRY]')
    check('Nothing to remove' in await pg.inner_text('#order-body') and await pg.locator('[data-dec=COUNTRY]').is_enabled(), f'{label} order: the minus button at 0 stays on and says why')
    await pg.click('[data-inc=COUNTRY]'); await pg.fill('#f-name', 'Maya Torres'); await pg.fill('#f-email', 'maya.torres@example.com'); await pg.check('input[value="10:00 am to 11:00 am"]')
    await pg.click('#place'); await pg.wait_for_timeout(300)
    check(await pg.locator('#p-checkout').is_visible() and await pg.locator('#confirm').count() == 0, f'{label} order: card payment comes first, no order number yet')
    await pg.click('[data-checkout=paid]'); await pg.wait_for_timeout(200)
    import re
    check(bool(re.search(r'SM-\d{4}', await pg.inner_text('#confirm'))), f'{label} order: number shown after save')
    check(await pg.locator('#order-body [data-another]').count()==1 and await pg.locator('[data-inc=COUNTRY]').count()==0, f'{label} order: confirmed view shows Place another order, menu hidden'); await pg.click('[data-another]'); await pg.wait_for_timeout(300)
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
    await summary_ok('customer sign-in', ['c-email'], '#c-send')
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
    check(all(x in mo for x in ['Paid', 'Being baked', 'Packed', 'Ready to collect', 'Collected']) and 'Ordered' not in mo.replace('Order SM', '') and 'to pay at pickup' not in mo and 'Pay at pickup' not in mo and 'View or cancel' in mo, f'{label} My orders: progress runs Paid to Collected, nothing to pay at pickup')
    await audit(['orders'])
    for h_ in ['kitchen', 'counter', 'office', 'reports', 'users', 'packing']:
        await pg.evaluate(f"location.hash = '#{h_}'"); await pg.wait_for_timeout(120)
        check("You don't have access" in await pg.inner_text('#noaccess-body'), f'{label} customer: #{h_} is refused')
    await pg.click('#noaccess-body [data-go=start]')
    check(await pg.locator('#p-orders').is_visible(), f'{label} customer: link goes back to My orders')
    await pg.click('nav [data-go=order]')
    check('Owner\'s offer: 5% off 6 or more items' in await pg.inner_text('#order-body') and 'Max 4 per order' in await pg.inner_text('#order-body'), f'{label} order: offer rule shown before anything is in the basket, Max per order')
    check(await pg.input_value('#f-email') == 'maple@example.com', f'{label} order: email filled from sign-in')
    ob0 = await pg.inner_text('#order-body')
    check('Pay at pickup' not in ob0 and 'pay at pickup' not in ob0 and await pg.locator('input[name=pay]').count() == 0 and 'Zelle' not in ob0, f'{label} order: no pay-at-pickup choice, card only')
    check('Credit from Dec 5' not in ob0, f'{label} order: no credit line while the basket is empty')
    # credit covers the whole order: no Demo checkout
    await pg.click('[data-inc=COUNTRY]'); await pg.fill('#f-name', 'Maple Ashby'); await pg.check('input[value="10:00 am to 11:00 am"]')
    bk = await pg.inner_text('.basket')
    check('Credit from Dec 5' in bk and '−$6.50' in bk and 'To pay by card' in bk and '$0.00' in bk and await pg.locator('#place').inner_text() == 'Place order', f'{label} order: credit is taken off first and shown as a line ({bk!r})')
    await pg.click('#place'); await pg.wait_for_timeout(1300)
    cf0 = await pg.inner_text('#confirm')
    check(await pg.locator('#checkout-body').is_hidden() and 'Paid with your credit' in cf0 and 'Order confirmed' in cf0, f'{label} order: credit covers everything, so the Demo checkout is skipped')
    check(await pg.locator('#order-body [data-another]').count()==1 and await pg.locator('[data-inc=COUNTRY]').count()==0, f'{label} order: confirmed view shows Place another order, menu hidden'); await pg.click('[data-another]'); await pg.wait_for_timeout(300)
    # part credit, part card: Demo checkout with the credit line
    for _ in range(4): await pg.click('[data-inc=COUNTRY]')
    await pg.fill('#f-name', 'Maple Ashby'); await pg.check('input[value="10:00 am to 11:00 am"]')
    bk = await pg.inner_text('.basket')
    check('Credit from Dec 5' in bk and '−$7.25' in bk and 'To pay by card' in bk and '$18.75' in bk and await pg.locator('#place').inner_text() == 'Place order and pay by card', f'{label} order: remaining credit then card ({bk!r})')
    n_before = await pg.evaluate('__demo.store().orders.length')
    await pg.click('#place'); await pg.wait_for_timeout(300)
    ck = await pg.inner_text('#checkout-body')
    check("Demo checkout: in the real system this is the payment provider's secure page (for example Stripe or Square). No card details are entered here." in ck, f'{label} checkout: clearly labelled demo page')
    check('Credit from Dec 5: −$7.25' in ck and 'Amount for your card $18.75' in ck and 'Order total $26.00' in ck, f'{label} checkout: credit line, then the amount for the card ({ck[-160:]!r})')
    check(await pg.locator('#checkout-body input, #checkout-body textarea, #checkout-body select').count() == 0 and await pg.locator('[data-checkout=paid]').count() == 1 and await pg.locator('[data-checkout=cancel]').count() == 1, f'{label} checkout: Pay and Cancel only, no card form')
    check(await pg.evaluate('__demo.store().orders.length') == n_before, f'{label} checkout: no order exists while the customer is on the checkout page')
    await pg.click('[data-checkout=cancel]'); await pg.wait_for_timeout(150)
    sm_ = await pg.inner_text('#s-msg')
    check('Not paid. Your order was not placed. Try again.' in sm_ and await pg.evaluate('__demo.store().orders.length') == n_before, f'{label} checkout: cancel leaves no order and says Not paid. Your order was not placed. Try again.')
    check(await pg.input_value('#f-name') == 'Maple Ashby' and 'Country loaf' in await pg.inner_text('.basket'), f'{label} checkout: after cancel the basket and details are kept')
    await pg.click('#place'); await pg.wait_for_timeout(300); await pg.click('[data-checkout=paid]'); await pg.wait_for_timeout(150)
    cf = await pg.inner_text('#confirm')
    check('Paid' in cf and '$18.75 by card and $7.25 credit' in cf and 'to pay at pickup' not in cf and await pg.evaluate('__demo.store().orders.length') == n_before + 1, f'{label} checkout: Pay saves the order, paid by card and credit ({cf!r})')
    n2 = await pg.evaluate("__demo.store().orders.filter(o=>o.eventId==='E1').length")
    check(n2 >= 4, f'{label} checkout: the new order is in the list')
    await pg.click('nav [data-go=orders]')
    await pg.locator('#orders-body [data-mine]').first.click()
    check('Paid. We are getting your order ready' in await pg.inner_text('#mine-body') and 'Pay when you collect' not in await pg.inner_text('#mine-body') and 'to pay at pickup' not in await pg.inner_text('#mine-body'), f'{label} private order page: paid, nothing to pay at pickup')
    await pg.click('nav [data-go=orders]')
    check('paid online' in (await pg.inner_text('#orders-body')) and (await pg.inner_text('#orders-body')).count('Order SM-') >= 3, f'{label} My orders: the new orders are listed as paid online')
    await pg.click('nav [data-go=order]'); await pg.fill('#f-name', 'Temp Name')
    await pg.click('#whoami [data-signout]'); await pg.wait_for_timeout(100)
    check(await pg.input_value('#f-name') == '' and await pg.input_value('#f-email') == '', f'{label} customer: sign out clears the name and email on the form')
    await cust_in(pg, 'lena@example.com')
    check(await pg.input_value('#f-name') == '' and await pg.input_value('#f-email') == 'lena@example.com', f'{label} customer: the form is filled only from the signed-in customer')
    await pg.click('#whoami [data-signout]'); await pg.wait_for_timeout(100)
    check((await pg.locator('nav button').all_inner_texts()) == ['Order'], f'{label} customer: Sign out goes back to Order only')
    # role pages
    await pg.evaluate("document.querySelector('#demo-tools').open=true"); await pg.click('#reset'); await pg.wait_for_timeout(200)
    cur['who'] = None
    await nav('office')
    # product images: bad type gives a Fix message, a PNG is kept and can be removed
    await nav('office'); await pg.click('[data-sub="o:menu"]')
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

    await nav('kitchen')
    kt = await pg.inner_text('#kitchen-body')
    check('4 of 5 items baked. 1 to go.' in kt and 'SKU' not in kt and 'Not started' in kt and 'Baked' in kt, f'{label} kitchen: progress box, no SKU column, statuses')
    await pg.click('[data-bakeby="COUNTRY:-1"]')
    check('In progress (2 of 3)' in await pg.inner_text('#kitchen-body') and '3 of 5 items baked. 2 to go.' in await pg.inner_text('#kitchen-body'), f'{label} kitchen: stepper shows In progress and updates the box')
    check('Country loaf: 2 of 3 baked' in await pg.inner_text('#kitchen-body'), f'{label} kitchen: a short confirmation names the item and the count')
    await pg.click('[data-bakeby="COUNTRY:1"]')
    await pg.fill('[data-bake=RYE]', '9'); await pg.press('[data-bake=RYE]', 'Tab')
    check('Fix: baked must be a whole number from 0 to 1' in await pg.inner_text('#kitchen-body'), f'{label} kitchen: too many baked gives a Fix message')
    await summary_ok('kitchen bake count', ['b-RYE'], '[data-bakeby="RYE:1"]')
    await pg.click('[data-bakeby="BUN:-1"]')
    check('cannot go lower' in await pg.inner_text('#err-summary') and await pg.locator('[data-bakeby="BUN:-1"]').is_enabled(), f'{label} kitchen: the minus button at 0 stays on and says why')
    check('Packing (' not in await pg.inner_text('#kitchen-body') and await pg.locator('[data-act=pack]').count() == 0, f'{label} kitchen: bakes only, no packing')
    await nav('packing')
    kp = await pg.inner_text('#packing-body')
    check('1 of 2 orders packed.' in kp and 'Waiting for baking' in kp and 'Packed' in kp, f'{label} packing: shows packed and waiting for baking')
    check(await pg.locator('[data-act=pack]').count() == 0 and await pg.locator('[data-sub="k:production"]').count() == 0, f'{label} packing: no Mark packed until baked')
    await nav('kitchen'); await pg.click('[data-bakeby="BUN:1"]')
    check('All baked.' in await pg.inner_text('#kitchen-body'), f'{label} kitchen: all baked')
    await nav('packing'); await pg.click('[data-act=pack]')
    check('2 of 2 orders packed.' in await pg.inner_text('#packing-body'), f'{label} packing: Mark packed works')
    await pg.locator('[data-act=unpack]').first.click(); await pg.wait_for_timeout(100)
    check('1 of 2 orders packed.' in await pg.inner_text('#packing-body') and await pg.locator('[data-act=pack]').count() == 1, f'{label} packing: Unpack puts the order back to To pack')
    await pg.click('[data-act=pack]'); check('2 of 2 orders packed.' in await pg.inner_text('#packing-body'), f'{label} packing: packed again')
    await nav('counter')
    ct = await pg.inner_text('#counter-body')
    check('Ready to collect (2)' in ct and await pg.locator('[data-act=collect]').count() == 2 and await pg.locator('[data-act=noshow]').count() == 2 and ct.count('Paid online') == 2, f'{label} counter: each ready row shows Paid online, Mark collected and Not collected')
    check(await pg.locator('[data-method], [data-open]').count() == 0 and not any(x in ct for x in ['Take payment', 'Paid by cash', 'Zelle', 'Venmo', 'Due ($)', 'due at pickup', 'Cash']), f'{label} counter: no payment buttons, no Due column, no cash or Zelle or Venmo')
    tabre = r'Collected \((\d)\)'
    async def paid_count(): return int(re.search(tabre, await pg.inner_text('#counter-body')).group(1))
    await pg.locator('tr:has-text("Maple Ashby") [data-act=collect]').click(); await pg.wait_for_timeout(200)
    check(await paid_count() == 1, f'{label} counter: Mark collected moves the order to Collected')
    await pg.click('[data-sub="c:paid"]')
    pt = await pg.inner_text('#counter-body')
    check('Payment' in pt and 'Paid online' in pt and 'Paid by' not in pt, f'{label} counter: collected tab says Paid online')
    tabs = await pg.evaluate("[...document.querySelectorAll('.subtab')].map(t => [t.innerText, t.getBoundingClientRect().height])")
    check(all(h_ < 60 for _, h_ in tabs) and any(x[0].startswith('Collected (') for x in tabs), f'{label} counter: tab labels fit on one line ({[x[0] for x in tabs]})')
    await pg.click('[data-act=undo]'); await pg.wait_for_timeout(100)
    check(await paid_count() == 0, f'{label} counter: undo puts it back')
    # no-show follows the owner's setting: the default is credit
    await pg.click('[data-sub="c:ready"]'); await pg.locator('tr:has-text("Maple Ashby") [data-act=noshow]').click(); await pg.wait_for_timeout(100)
    check('Not collected (1)' in await pg.inner_text('#counter-body'), f'{label} counter: not collected is counted')
    await pg.click('[data-sub="c:missed"]')
    ms = await pg.inner_text('#counter-body')
    check('Kept as credit' in ms and 'Keep as credit for the next order' in ms and await pg.locator('[data-act=refund], [data-act=credit]').count() == 0 and await pg.locator('#counter-body [data-act=undo]').count() == 1, f'{label} counter: Not collected followed the setting (kept as credit), Undo offered, no refund button')
    await nav('office'); await pg.click('[data-sub="o:orders"]')
    ms = await pg.inner_text('#office-body')
    ec = pg.locator('#office-body .card.lines', has_text='Dec 19')
    check('Not collected orders (3)' in ms and await ec.count() == 1 and await ec.locator('[data-payask^="refund"]').count() == 1 and await ec.locator('[data-act=uncredit]').count() == 1 and await pg.locator('[data-payask^="credit"]').count() == 0, f'{label} back office: Not collected orders list with Change to refund and Undo credit (last week credit and refund shown too)')
    check('Refunded' in await pg.locator('#office-body .card.lines', has_text='Rui Santos').inner_text() and 'cannot be undone' in await pg.locator('#office-body .card.lines', has_text='Rui Santos').inner_text(), f'{label} back office: last week\'s automatic refund reads Refunded, cannot be undone')
    await ec.locator('[data-payask^="refund"]').click()
    check('A refund cannot be undone' in await pg.inner_text('#office-body') and await pg.locator('#pay-note').count() == 1, f'{label} back office: Change to refund opens a confirm step that says it cannot be undone')
    await pg.click('[data-payno]'); check(await pg.locator('#pay-note').count() == 0, f'{label} back office: Go back closes the confirm step')
    await ec.locator('[data-act=uncredit]').click(); await pg.wait_for_timeout(100)
    check('Not collected orders (2)' in await pg.inner_text('#office-body') and await pg.locator('#office-body .card.lines', has_text='Dec 19').count() == 0, f'{label} back office: Undo credit puts the order back in Ready to collect')
    await nav('counter')
    await pg.click('[data-sub="c:ready"]')
    check('Ready to collect (2)' in await pg.inner_text('#counter-body'), f'{label} counter: the order is back in Ready to collect')
    await pg.locator('tr:has-text("Maple Ashby") [data-act=noshow]').click(); await pg.wait_for_timeout(100)
    await nav('office'); await pg.click('[data-sub="o:orders"]'); await ec.locator('[data-payask^="refund"]').click(); await pg.fill('#pay-note', 'Asked for a refund'); await pg.click('[data-payok]'); await pg.wait_for_timeout(100)
    check('Not collected orders (3)' in await pg.inner_text('#office-body') and 'Refunded' in await ec.inner_text() and 'Asked for a refund' in await ec.inner_text() and await ec.locator('[data-act=uncredit], [data-act=undo], [data-payask]').count() == 0, f'{label} back office: after a refund the order reads Refunded, with its note, and no undo')
    await nav('counter'); await pg.click('[data-sub="c:missed"]')
    mt = await pg.inner_text('tr:has-text("Maple Ashby")')
    check('Refunded' in await pg.locator('#counter-body tr:has-text("Maple Ashby") .pill').first.inner_text() and await pg.locator('tr:has-text("Maple Ashby") [data-act=undo]').count() == 0 and 'Refunded on' in mt, f'{label} counter: the refunded row reads Refunded, has no Undo')
    # the setting itself
    await nav('office'); await pg.click('[data-sub="o:settings"]')
    st_ = await pg.inner_text('#office-body')
    check('Not collected orders' in st_ and "Owner's offer" in st_ and await pg.locator('#pol').input_value() == 'credit' and 'Keep as credit for the next order' in await pg.locator('#pol').inner_text() and 'Refund' in await pg.locator('#pol').inner_text(), f'{label} settings: the no-show setting is there, default Keep as credit for the next order')
    await pg.select_option('#pol', 'refund'); await pg.click('#pol-save')
    st_ = await pg.inner_text('#office-body')
    check('Saved. Orders marked Not collected from now on: Refund.' in st_ and 'Last changed by Maple Ashby' in st_, f'{label} settings: saving the no-show setting is confirmed and logged')
    await pg.evaluate("(()=>{const st=__demo.store(),L={waitLock(){},releaseLock(){}};const r=Core.runSync(Core.orderGen(st,{ref:'web-zz9-testref01',eventId:'E1',name:'Zed Test',email:'zed@example.com',slot:'11:00 am to 12:00 pm',notes:'',paymentRef:'demo-pay-zed',lines:[{sku:'COUNTRY',qty:1}]}),L);r.order.packedAt=new Date().toISOString();})()")
    await nav('counter'); await pg.click('[data-sub="c:ready"]'); await pg.locator('tr:has-text("Zed Test") [data-act=noshow]').click(); await pg.wait_for_timeout(100); await pg.click('[data-sub="c:missed"]')
    check(await pg.locator('#counter-body tr:has-text("Zed Test") .pill:has-text("Refunded")').count() == 1 and 'Refund' in await pg.inner_text('#counter-body'), f'{label} counter: with the setting on Refund, Not collected refunds automatically')
    await nav('office'); await pg.click('[data-sub="o:settings"]'); await pg.select_option('#pol', 'credit'); await pg.click('#pol-save')
    await nav('counter'); await pg.click('[data-sub="c:ready"]'); await pg.locator('[data-act=collect]').first.click()
    await nav('reports')
    rt = await pg.inner_text('#reports-body')
    check('Takings by day' in rt and 'Period' in rt and 'This week' in rt and 'Reconcile Sat' in rt and 'net takings this month (Dec 1 to Dec 31, 2026)' in rt, f'{label} takings: headline names the period, period control, per-day table, next open day selected')
    hh = await pg.evaluate('document.documentElement.scrollHeight')
    check(w > 600 or hh < 2600, f'{label} takings: phone page is short enough ({hh}px, target under 2600)')
    check('Sat, Dec 5, 2026' in rt and '90.55' in rt and 'Reconciled' in rt and (w < 760 or ('Card taken ($)' in rt and 'Refunds ($)' in rt and 'Net ($)' in rt)), f'{label} takings: the per-day table lists card taken, refunds and net (phone: a list of days with the net)')
    check(not any(x in rt for x in ['Cash', 'Zelle', 'Venmo', 'float', 'Float', 'drawer', 'Card in person']), f'{label} takings: no cash, Zelle, Venmo, float or drawer anywhere')
    await pg.locator('[data-takeday=E0]:visible').click()
    rt = await pg.inner_text('#reports-body')
    check('Reconcile Sat, Dec 5, 2026' in rt and 'net takings this month' in rt and 'Card payments $' in rt and 'minus refunds $' in rt and 'Reconciled by Maple Ashby' in rt, f'{label} takings: net takings are card payments minus refunds, reconciled')
    check('Expected payout' in rt and 'Amount received' in rt and 'Difference' in rt and '90.55' in rt, f'{label} takings: the reconciled day shows net takings, expected payout and amount received')
    await pg.click('[data-sub="r:sales"]'); await pg.select_option('#r-day', 'all')
    import re as _re
    rs = await pg.inner_text('#reports-body')
    check('$121.05 net takings this month (Dec 1 to Dec 31, 2026) from 7 paid orders.' in rs and 'Period' in rs and 'All pickup days in this period' in rs, f'{label} reports: period line names the dates ({rs[:120]!r})')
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
    check('$90.55 net takings (Dec 1 to Dec 7, 2026) from 5 paid orders.' in rc, f'{label} reports: custom range works ({rc[:160]!r})')
    await pg.select_option('#r-day', 'E0')
    check('Saturday Loaf Day, ' in await pg.inner_text('#reports-body'), f'{label} reports: pickup day filter names the day')
    await pg.click('[data-sub="r:best"]')
    check('Country loaf' in await pg.inner_text('#reports-body'), f'{label} reports: best sellers')
    await pg.click('[data-sub="r:waste"]')
    wt_ = await pg.inner_text('#reports-body')
    check('Seeded rye' in wt_ and 'Missed (% of ordered)' in wt_ and 'Baked but not collected' in wt_ and 'Share' not in wt_, f'{label} reports: waste lists the missed items')
    # while orders are open, the reconcile block names the time and links to the pickup day
    await pg.click('[data-sub="r:takings"]'); await pg.click('[data-period=thismonth]'); await pg.locator('[data-takeday=E1]:visible').click()
    why = await pg.inner_text('#rec-why')
    check(re.search(r'Orders close \w{3}, \w{3} \d+, \d{4}, \d+:\d\d (am|pm)\. You can reconcile after that\.', why) is not None and await pg.locator('#rec-why [data-goto="office:dates"]').count() == 1 and await pg.locator('#take-save').is_enabled(), f'{label} takings: open orders give a reason that names the time, with a link, and the button stays on ({why!r})')
    await pg.click('#take-save'); check('You can reconcile after that' in await pg.inner_text('#err-summary') or 'close orders for' in await pg.inner_text('#err-summary'), f'{label} takings: pressing Mark reconciled while orders are open shows a summary')
    await pg.click('#rec-why [data-goto="office:dates"]'); check('Pickup dates' in await pg.inner_text('#office-body'), f'{label} takings: the link opens the pickup days'); await nav('reports')
    # takings for this week's day: close orders, count, mismatch, note, reconcile
    await pg.evaluate("__demo.store().getEvent('E1').cutoff = new Date(Date.now() - 1000).toISOString()")
    await pg.click('[data-sub="r:takings"]'); await pg.click('[data-period=thismonth]'); await pg.locator('[data-takeday=E1]:visible').click()
    check(await pg.input_value('#t-exp') == '11.50' and 'Net takings for this day: $11.50' in await pg.inner_text('#reports-body'), f'{label} takings: Expected payout starts at the net takings')
    await pg.fill('#t-rec', '10.25')
    tt = await pg.inner_text('#reports-body')
    check('The amounts do not match' in tt and 'short' in tt and '−1.25' in tt and '-1.25' not in tt, f'{label} takings: a difference shows the warning with the amount')
    check(await pg.locator('.stickybar #take-save').count() == 1 and 'Difference: −1.25' in await pg.inner_text('.stickybar'), f'{label} takings: Mark reconciled sits in a sticky bar with the difference')
    await pg.fill('#t-rec', ''); await pg.fill('#t-exp', ''); await pg.click('#take-save')
    await summary_ok('reconcile form', ['t-exp', 't-rec'], '#take-save')
    check('expected payout from the payment provider' in await pg.inner_text('#err-summary') and 'write the amount received' in await pg.inner_text('#err-summary'), f'{label} takings: both missing amounts are named')
    await pg.fill('#t-exp', '11.50'); await pg.fill('#t-rec', '10.25'); await pg.click('#take-save')
    check('Fix: write a note to explain the $1.25 short.' in await pg.inner_text('#reports-body'), f'{label} takings: a difference needs a note')
    await pg.fill('#tn-note', 'Provider fee taken off the payout'); await pg.click('#take-save')
    tt = await pg.inner_text('#reports-body')
    check('Reconciled by Maple Ashby' in tt and 'Provider fee' in tt and await pg.locator('[data-take]').count() == 0, f'{label} takings: reconciled, locked, note kept')
    # reopen: owner only, reason required and logged, before Close the day
    await pg.click('[data-reopen=ask]'); await pg.click('#reopen-yes')
    await summary_ok('reopen reconciliation', ['reopen-reason'], '#reopen-yes')
    await pg.fill('#reopen-reason', 'Counted the payout twice'); await pg.click('#reopen-yes'); await pg.wait_for_timeout(100)
    rt2 = await pg.inner_text('#reports-body')
    check('Reconciliation reopened' in rt2 and await pg.locator('#take-save').count() == 1 and 'Counted the payout twice' in rt2 and 'Maple Ashby reopened this' in rt2, f'{label} takings: reopened with the reason logged and shown, and the day can be entered again')
    await pg.fill('#t-rec', '11.50'); await pg.click('#take-save'); await pg.wait_for_timeout(100)
    check('Reconciled by Maple Ashby' in await pg.inner_text('#reports-body'), f'{label} takings: reconciled again after the reopen')
    await nav('office'); await pg.click('[data-sub="o:dates"]'); await pg.click('[data-daysum=E1]')
    ds = await pg.inner_text('#office-body')
    check('$11.50' in ds and 'card payments for this pickup day minus refunds' in ds, f'{label} day summary: net takings equal the Takings tab ($11.50)')
    await nav('counter')
    check(await pg.locator('[data-act=undo]').count() == 0 and 'reconciled and locked' in await pg.inner_text('#counter-body'), f'{label} counter: a reconciled day has no Undo')
    await nav('office'); await pg.click('[data-sub="o:settings"]')
    dt = await pg.inner_text('#office-body')
    check("Owner's offer is on." in dt and 'Last changed by' in dt, f'{label} discounts: tab shows the rule')
    await pg.fill('#d-pct', '60'); await pg.click('#disc-save')
    check('Fix: % off must be a whole number from 1 to 50.' in await pg.inner_text('#office-body'), f'{label} discounts: bad percent gives a Fix message')
    await pg.click('[data-sub="o:menu"]'); await pg.click('[data-sub="o:settings"]')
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
    mx = pg.locator('input[data-k=max]').first
    await mx.fill('3'); await mx.press('Tab'); await pg.wait_for_timeout(100)
    mm = await pg.inner_text('#menu-err')
    check(re.search(r'Saved: .+, max 3 per order', mm) is not None, f'{label} menu: the confirmation names the item and what changed ({mm!r})')
    nm = await pg.evaluate("[...document.querySelectorAll('#office-body textarea[data-k=name]')].filter(t=>t.scrollHeight>t.clientHeight+1).map(t=>t.value)")
    check(not nm, f'{label} menu: every item name shows in full {nm}')
    mh = await pg.inner_text('#office-body')
    check('Max per order' in mh and 'Still available' in mh and 'Limit' not in mh, f'{label} menu: Max per order and Still available headers')
    wk = await pg.evaluate("[...document.querySelectorAll('#office-body th')].filter(t=>t.scrollWidth>t.clientWidth+1||t.getBoundingClientRect().height>60).map(t=>t.textContent)")
    check(not wk or w < 760, f'{label} menu: headers stay on one line {wk}')
    await nav('office'); await pg.click('[data-sub="o:menu"]'); await pg.select_option('#o-date', 'E3')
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
