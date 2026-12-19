"""Overflow check: no pill, badge, button or label text wider than its box, and nothing
sticking out past its card or table. Headings may take two lines, never three. Visits every tab, sub-tab, opened detail and shot state
at 1280, 1024 and 390 wide. Run: python3 tests/overflow_check.py"""
PREP = "(()=>{const st=__demo.store();st.setBaked('E1','COUNTRY',3);st.setBaked('E1','RYE',1);st.orders.filter(o=>o.eventId==='E1'&&o.name==='Maple Ashby')[0].packedAt=new Date(Date.now()-3600000).toISOString()})()"
import asyncio, os, sys
from playwright.async_api import async_playwright
URL = 'file://' + os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'docs', 'index.html')
JS = r"""
() => {
  const out = [];
  const stacked = window.innerWidth < 760;
  const vis = e => { if (stacked && e.closest('thead')) return false; const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && !e.closest('[hidden],.hidden'); };
  const name = e => (e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).join('.') : '') + ' "' + (e.textContent || '').trim().slice(0, 30) + '"');
  const sel = '.pill,.badge,.flag,.btn,button,label,th,td,.thumb,summary,.hint,.chip';
  document.querySelectorAll(sel).forEach(e => {
    if (!vis(e) || e.closest('footer')) return;
    const cs = getComputedStyle(e);
    if (e.tagName === 'TD' || e.tagName === 'TH') { if (e.scrollWidth > e.clientWidth + 1) out.push('text wider than cell: ' + name(e)); return; }
    if (cs.display === 'inline' ) return;
    if (e.scrollWidth > e.clientWidth + 1) out.push('text wider than box: ' + name(e) + ' ' + e.scrollWidth + '>' + e.clientWidth);
  });
  const parentsSel = '.card,.tw,table,details,.cards > *,.sec,.wrap';
  document.querySelectorAll('.card *,.tw *,table *,details *').forEach(e => {
    if (!vis(e) || e.closest('footer') || e.closest('svg') ) return;
    const p = e.closest('.card,.tw,table,details'); if (!p || p === e) return;
    const a = e.getBoundingClientRect(), b = p.getBoundingClientRect();
    if (a.right > b.right + 1 || a.left < b.left - 1) out.push('sticks out of ' + p.tagName.toLowerCase() + '.' + p.className + ': ' + name(e));
  });
  // s9 Column widths: a heading may take two lines, never three
  if (!stacked) document.querySelectorAll('th').forEach(th => { if (!vis(th)) return; const rg = document.createRange(); rg.selectNodeContents(th); const tops = new Set([...rg.getClientRects()].map(r => Math.round(r.top))); if (tops.size > 2) out.push('header wraps to three lines: ' + th.textContent.trim()); });
  if (!stacked) document.querySelectorAll('.tw').forEach(tw => { if (vis(tw) && !tw.hasAttribute('data-wide') && tw.scrollWidth > tw.clientWidth + 1) out.push('table scrolls sideways: ' + tw.scrollWidth + '>' + tw.clientWidth + ' ' + (tw.textContent || '').trim().slice(0, 40)); });
  if (document.documentElement.scrollWidth > window.innerWidth + 1) out.push('page scrolls sideways');
  return out;
}
"""
async def NS(pg, name=None):
    row = f'tr:has-text("{name}")' if name else 'tbody tr:has(.rowtoggle)'
    tg = pg.locator(row + ' .rowtoggle').first
    if (await tg.get_attribute('aria-expanded')) != 'true': await tg.click()
    await pg.locator(row + ' + tr.panelrow [data-act=noshow]' if name else 'tr.panelrow [data-act=noshow]').first.click()
async def DAY(pg):
    # only a pickup day that has come can be reconciled: pretend it is the day after, with every order handed over
    await pg.evaluate("__setPretend(new __RealDate(2026,11,20,20).getTime()); __demo.store().orders.filter(o => o.eventId === 'E1' && o.status === 'new').forEach(o => { o.status = 'collected'; o.collectedAt = new Date().toISOString() }); __demo.go('reports')"); await pg.wait_for_timeout(120)
    if await pg.locator('[data-sub="r:recon"]').count(): await pg.click('[data-sub="r:recon"]')
    if not await pg.locator('#t-rec').count(): await pg.locator('[data-takeday=E1]:visible').first.click()
async def FILL(pg,sel,v):
    if await pg.locator(sel).count(): await pg.fill(sel,v)
async def run():
    bad = 0; checks = 0
    async with async_playwright() as p:
        b = await p.chromium.launch()
        for w in (1280, 1024, 390):
            ctx = await b.new_context(viewport={'width': w, 'height': 900}, is_mobile=(w < 700), has_touch=(w < 700))
            async def fresh(view=None, pack=False):
                pg = await ctx.new_page(); await pg.clock.set_fixed_time('2026-12-12T09:00:00'); await pg.goto(URL); await pg.wait_for_timeout(300); await pg.evaluate(PREP)
                if view in ('kitchen', 'packing', 'counter', 'office', 'reports', 'users', 'admin'):
                    await pg.evaluate("__demo.signIn('%s')" % {'kitchen': 'greta.lindqvist@example.com', 'packing': 'rafael.costa@example.com', 'counter': 'tariq.nolan@example.com'}.get(view, 'olivia.brandt@example.com'))
                if pack: await pg.evaluate("__demo.store().orders.filter(o => o.name === 'Jonas Pell' && o.eventId === 'E1')[0].packedAt = new Date().toISOString()")
                if view == 'users': await pg.click('nav [data-go=admin]'); await pg.click('.subnav [data-go=users]')
                elif view: await pg.click(f'nav [data-go={view}]')
                if view == 'counter': await pg.evaluate("__setPretend(new __RealDate(2026,11,19,20).getTime())"); await pg.click('nav [data-go=counter]')
                return pg
            async def OPEN(pg):
                await pg.click('#nav [data-go=office]'); await pg.wait_for_timeout(100)
                await pg.evaluate("document.querySelectorAll('#office-body details[data-sec]').forEach(d => { d.open = true })"); await pg.wait_for_timeout(80)
                for sm in await pg.locator('#office-body details.ordrow.staff > summary').all(): await sm.click()
            async def chk(pg, label):
                nonlocal bad, checks
                checks += 1
                res = await pg.evaluate(JS)
                if res:
                    bad += 1; print(f'FAIL {w}px {label}'); [print('   ', r) for r in sorted(set(res))[:12]]
                await pg.close()
            pg = await fresh(); await chk(pg, 'home is the order page')
            pg = await fresh('kitchen'); await chk(pg, 'kitchen')
            pg = await fresh('packing'); await chk(pg, 'packing')
            pg = await fresh('counter'); await chk(pg, 'counter ready for pickup')
            pg = await fresh('counter'); [await pg.click(x_) for x_ in ['#waiting summary','#topack summary'] if await pg.locator(x_).count()]; await chk(pg, 'counter waiting for baking open')
            pg = await fresh('kitchen'); await pg.click('[data-bakeby="COUNTRY:-1"]'); await chk(pg, 'kitchen in progress')
            pg = await fresh('kitchen'); await pg.fill('[data-bake=RYE]', '9'); await pg.press('[data-bake=RYE]', 'Tab'); await chk(pg, 'kitchen bake error')
            pg = await fresh('kitchen'); await pg.click('[data-bakeby="BUN:1"]'); await pg.evaluate("__demo.signIn('rafael.costa@example.com')"); await pg.click('nav [data-go=packing]'); await pg.click('[data-act=pack]'); await chk(pg, 'packing packed')
            pg = await fresh('counter', True); await chk(pg, 'counter, packed order with Mark picked up and Not picked up')
            pg = await fresh('counter', True); await pg.locator('[data-act=collect]').last.click(); await pg.wait_for_timeout(200)
            for sub in ('c:paid', 'c:missed'):
                loc = pg.locator(f'[data-sub="{sub}"]')
                if await loc.count(): await loc.click()
            await chk(pg, 'counter after collect')
            for sub in ('o:orders', 'o:menu', 'o:dates', 'o:settings', 'o:checks'):
                pg = await fresh('office' if sub == 'o:orders' else 'admin')
                loc = pg.locator(f'[data-sub="{sub}"]')
                if await loc.count(): await loc.click()
                await chk(pg, 'office ' + sub)
            pg = await fresh('office'); await pg.evaluate("document.querySelectorAll('#office-body details[data-sec]').forEach(d => { d.open = true })"); await pg.locator('#office-body details.ordrow.staff > summary').first.click(); await chk(pg, 'office orders, first row open')
            pg = await fresh('office'); await OPEN(pg); await chk(pg, 'office orders, Not picked up tile, rows open')
            pg = await fresh('office'); await pg.click('[data-tile=ready]'); await chk(pg, 'office orders, Ready for pickup tile')
            pg = await fresh('office'); await pg.click('[data-tile=waiting]'); await pg.locator('#office-body details.ordrow.staff > summary').first.click(); await pg.click('[data-reason-ask^="cancel"]'); await pg.click('[data-reason-yes]'); await chk(pg, 'office orders, cancel needs a reason')
            pg = await fresh('admin'); await pg.click('[data-sub="o:menu"]'); await pg.locator('[data-menu-edit]').first.click(); await chk(pg, 'menu, edit panel')
            pg = await fresh('admin'); await pg.click('[data-sub="o:menu"]'); await pg.click('[data-menu-add]'); await pg.click('[data-menu-save=new]'); await chk(pg, 'menu, add panel with errors')
            pg = await fresh('admin'); await pg.click('[data-sub="o:settings"]'); await pg.click('[data-set-edit=pol]'); await chk(pg, 'settings, policy panel')
            pg = await fresh('admin'); await pg.click('[data-sub="o:settings"]'); await pg.click('[data-set-edit=disc]'); await pg.fill('#d-pct', '60'); await pg.click('#disc-save'); await chk(pg, 'discount error')
            for per in ('thismonth', 'lastmonth', 'thisquarter', 'thisyear'):
                pg = await fresh('reports'); await pg.click('[data-sub="r:sales"]'); await pg.click(f'[data-period={per}]'); await chk(pg, 'reports period ' + per)
            pg = await fresh('reports'); await pg.click('[data-sub="r:sales"]'); await pg.fill('#r-from', '12/10/2026'); await pg.press('#r-from', 'Tab'); await pg.wait_for_timeout(100); await pg.fill('#r-to', '12/01/2026'); await pg.press('#r-to', 'Tab'); await chk(pg, 'reports custom error')
            pg = await fresh('reports'); await chk(pg, 'takings open day')
            pg = await fresh('reports'); await DAY(pg); await pg.fill('#t-rec', '1.00'); await chk(pg, 'takings mismatch warning')
            for sub in ('r:recon', 'r:sales', 'r:best', 'r:waste'):
                pg = await fresh('reports')
                loc = pg.locator(f'[data-sub="{sub}"]')
                if await loc.count(): await loc.click()
                await chk(pg, 'reports ' + sub)
            pg = await fresh('order'); await chk(pg, 'order empty')
            pg = await fresh('order'); await pg.click('[data-inc=COUNTRY]'); await pg.click('[data-inc=BUN]'); await pg.click('#place'); await chk(pg, 'order errors')
            pg = await fresh('order'); await pg.click('[data-inc=COUNTRY]'); await pg.click('[data-inc=BUN]'); await FILL(pg,'#f-name','Maya Torres'); await FILL(pg,'#f-email','maya.torres@example.com'); await pg.check('input[value="10:00 am to 11:00 am"]'); await chk(pg, 'order filled')
            pg = await fresh('order'); await pg.click('[data-inc=COUNTRY]'); await pg.click('[data-inc=BUN]'); await FILL(pg,'#f-name','Maya Torres'); await FILL(pg,'#f-email','maya.torres@example.com'); await pg.check('input[value="10:00 am to 11:00 am"]'); await pg.click('#place'); await pg.wait_for_timeout(300); await pg.click('[data-checkout=paid]'); await pg.wait_for_timeout(200); await chk(pg, 'order confirmed')
            pg = await fresh('order'); await pg.evaluate("document.querySelector('#demo-tools').open = true"); await pg.click('[data-trick=race]'); await pg.wait_for_timeout(1500); await chk(pg, 'order race')
            pg = await fresh('order'); await pg.click('#demo-tools summary'); await chk(pg, 'order demo tools open')
            pg = await fresh('order'); await pg.evaluate("__demo.store().events.filter(e => e.id === 'E1')[0].cutoff = new Date(Date.now() - 1000).toISOString(); __demo.go('order')"); await chk(pg, 'order, first date closed, next date preselected')
            pg = await fresh('order'); await pg.evaluate("__demo.store().getMenu('E1').forEach(m => m.stock = 0); __demo.go('order')"); await chk(pg, 'order, first date sold out')
            pg = await fresh('order'); await pg.locator('[data-event=E2]').click(); await chk(pg, 'order second event')
            pg = await fresh(); await pg.click('#whoami [data-go=signin]'); await chk(pg, 'staff sign-in')
            pg = await fresh('users'); await chk(pg, 'users with role checkboxes')
            pg = await fresh('counter', True); await NS(pg); await pg.evaluate("__demo.signIn('olivia.brandt@example.com')"); await pg.click('nav [data-go=office]'); await OPEN(pg); await pg.locator('[data-payask^="refund"]').last.click(); await chk(pg, 'back office refund confirm step')
            pg = await fresh('counter', True); await NS(pg); await pg.evaluate("__demo.signIn('olivia.brandt@example.com')"); await pg.click('nav [data-go=office]'); await OPEN(pg); await chk(pg, 'back office kept as credit with Undo credit')
            pg = await fresh('reports'); await pg.click('[data-sub="r:recon"]'); await pg.locator('[data-takeday=E0]:visible').click(); await pg.click('#reopen-yes'); await chk(pg, 'reopen reconciliation, reason missing')
            pg = await fresh(); await pg.evaluate("__demo.signIn('dana.whitfield@example.com')"); await chk(pg, 'Packing and Counter person')
            pg = await fresh(); await pg.evaluate("__demo.signIn('olivia.brandt@example.com')"); await pg.click('nav [data-go=admin]'); await pg.click('.subnav [data-go=users]'); await pg.click('[data-invite-open]'); await pg.uncheck('#u-role-kitchen'); await pg.click('#send-invite'); await chk(pg, 'invite with no role ticked')
            pg = await fresh(); await pg.click('#whoami [data-go=signin]'); await pg.evaluate("__demo.signIn('tomas.reyes@example.com')"); await chk(pg, 'sign-in blocked')
            pg = await fresh(); await pg.evaluate("location.hash='#office'"); await pg.wait_for_timeout(150); await chk(pg, 'no access screen')
            for who, tab in (('greta.lindqvist@example.com', 'Kitchen'), ('rafael.costa@example.com', 'Packing'), ('tariq.nolan@example.com', 'Counter')):
                pg = await fresh(); await pg.evaluate(f"__demo.signIn('{who}')"); await chk(pg, tab + ' role')
            pg = await fresh('admin'); await pg.click('[data-sub="o:dates"]'); await pg.click('[data-day-add]'); await chk(pg, 'pickup days, add form')
            pg = await fresh('admin'); await pg.click('[data-sub="o:dates"]'); await pg.click('[data-day-edit=E2]'); await chk(pg, 'pickup days, edit row')
            pg = await fresh('admin'); await pg.click('[data-sub="o:dates"]'); await pg.click('[data-day-add]'); await pg.click('[data-day-save=new]'); await chk(pg, 'pickup days, add form with errors')
            pg = await fresh('users'); await pg.click('[data-user-edit="rafael.costa@example.com"]'); await chk(pg, 'users, edit panel with name and email')
            pg = await fresh('office'); await pg.click('[data-ordper="thisquarter"]'); await chk(pg, 'owner orders, this quarter')
            pg = await fresh('admin'); await pg.click('[data-sub="o:dates"]'); await pg.click('#sec-past > summary'); await pg.click('[data-day-edit=E0]'); await pg.click('[data-daysum=E0]'); await chk(pg, 'day summary')
            pg = await fresh('admin'); await pg.click('[data-sub="o:dates"]'); await pg.click('#sec-past > summary'); await pg.click('[data-day-edit=E0]'); await pg.click('[data-daysum=E0]'); await pg.click('[data-closeday=E0]'); await chk(pg, 'day summary, lock question')
            pg = await fresh('admin'); await pg.click('[data-sub="o:dates"]'); await pg.click('#sec-past > summary'); await pg.click('[data-day-edit=E0]'); await pg.click('[data-daysum=E0]'); await pg.click('[data-closeday=E0]'); await pg.click('[data-closeday-yes=E0]'); await chk(pg, 'day summary, locked')
            pg = await fresh('admin'); await pg.click('[data-sub="o:dates"]'); await pg.click('[data-day-edit=E1]'); await pg.click('[data-closenow=E1]'); await pg.click('[data-daysum=E1]'); await chk(pg, 'day summary, orders waiting')
            pg = await fresh('users'); await chk(pg, 'users and access')
            pg = await fresh('users'); await pg.click('[data-invite-open]'); await pg.click('#send-invite'); await chk(pg, 'users invite errors')
            pg = await fresh('order'); await pg.click('[data-inc=COUNTRY]'); await FILL(pg,'#f-name','Maya Torres'); await pg.click('#place'); await chk(pg, 'order partly filled, summary with links')
            pg = await fresh('order'); [await pg.click('[data-inc=COUNTRY]') for _ in range(5)]; await chk(pg, 'order stepper at the max says why')
            pg = await fresh('order'); await pg.click('[data-dec=COUNTRY]'); await chk(pg, 'order stepper at 0 says why')
            pg = await fresh('order'); await pg.evaluate("__demo.store().events.filter(e => e.id === 'E1')[0].cutoff = new Date(Date.now() - 1000).toISOString()"); await pg.click('#place'); await chk(pg, 'order closed day, Place order shows a summary')
            pg = await fresh('users'); await pg.click('[data-invite-open]'); await pg.fill('#u-name', 'Priya Nair'); await pg.click('#send-invite'); await chk(pg, 'users invite, one field missing')
            pg = await fresh('reports'); await DAY(pg); await pg.click('#take-save'); await chk(pg, 'takings reconcile errors, summary')
            pg = await fresh('kitchen'); await pg.click('[data-bakeby="BUN:-1"]'); await chk(pg, 'kitchen bake at 0 says why')
            pg = await fresh(); await pg.click('#whoami [data-go=signin]'); await pg.click('[data-signin-customer]'); await pg.fill('#cs-email','maple@example.com'); await pg.click('#cs-go'); await chk(pg, 'customer signed in, New order')
            pg = await fresh('users'); await pg.click('details:has-text("What each role") summary'); await chk(pg, 'users, role guide open')
            pg = await fresh('users'); await pg.click('[data-user-edit="dana.whitfield@example.com"]'); await chk(pg, 'users, edit roles panel')
            pg = await fresh('users'); await pg.click('[data-invite-open]'); await chk(pg, 'users, invite panel')
            pg = await fresh('users'); await pg.click('[data-user-edit="tariq.nolan@example.com"]'); await pg.click('[data-remove="tariq.nolan@example.com"]'); await chk(pg, 'users remove question')
            pg = await fresh('order'); await pg.click('[data-inc=COUNTRY]'); await FILL(pg,'#f-name','Maya Torres'); await FILL(pg,'#f-email','maya.torres@example.com'); await pg.check('input[value="9:00 am to 10:00 am"]'); await pg.click('#place'); await pg.wait_for_timeout(300); await pg.click('[data-checkout=paid]'); await pg.wait_for_timeout(200); await pg.click('[data-vieworders]'); await chk(pg, 'my order (private link)')
            pg = await fresh('order'); await pg.click('[data-inc=COUNTRY]'); await FILL(pg,'#f-name','Maya Torres'); await FILL(pg,'#f-email','maya.torres@example.com'); await pg.check('input[value="9:00 am to 10:00 am"]'); await pg.click('#place'); await pg.wait_for_timeout(300); await pg.click('[data-checkout=paid]'); await pg.wait_for_timeout(200); await pg.click('[data-vieworders]'); await pg.click('[data-mine-ask]'); await chk(pg, 'my order, cancel question')
            pg = await fresh('counter', True); await NS(pg); await pg.click('[data-sub="c:missed"]'); await chk(pg, 'counter paid-online no-show, refund or credit')
            pg = await fresh('counter', True); await NS(pg); await pg.evaluate("__demo.signIn('olivia.brandt@example.com')"); await pg.click('nav [data-go=office]'); await OPEN(pg); await chk(pg, 'back office paid-online no-show, refund or credit'); pg = await fresh('counter', True); await NS(pg); await pg.evaluate("__demo.signIn('olivia.brandt@example.com')"); await pg.click('nav [data-go=office]'); await OPEN(pg); await chk(pg, 'back office kept as credit')
            pg = await fresh('counter', True); await NS(pg); await pg.evaluate("__demo.signIn('olivia.brandt@example.com')"); await pg.click('nav [data-go=office]'); await OPEN(pg); await pg.locator('[data-payask^="refund"]').last.click(); await pg.click('[data-payok]'); await pg.evaluate("__demo.signIn('tariq.nolan@example.com')"); await pg.click('nav [data-go=counter]'); await pg.click('[data-sub="c:missed"]'); await chk(pg, 'counter refunded row')
            pg = await fresh('reports'); await pg.click('[data-sub="r:recon"]'); await pg.locator('[data-takeday=E0]:visible').click(); await chk(pg, 'takings reconciled day')
            for per in ('thismonth', 'lastmonth', 'thisquarter', 'thisyear'):
                pg = await fresh('reports'); await pg.click('[data-period=' + per + ']'); await chk(pg, 'takings period ' + per)
            pg = await fresh('admin'); await pg.click('[data-sub="o:menu"]'); await chk(pg, 'menu names')
            async def cust(pg, email='maple@example.com'):
                await pg.click('#whoami [data-go=signin]'); await pg.click('[data-signin-customer]'); await pg.fill('#cs-email','maple@example.com'); await pg.click('#cs-go'); await pg.wait_for_timeout(150)
                await pg.click('nav [data-go=orders]'); await pg.wait_for_timeout(100)
            pg = await fresh(); await cust(pg); await chk(pg, 'my orders')
            pg = await fresh(); await cust(pg); await pg.locator('#orders-body details.ordrow:not([open]) summary').first.click(); await chk(pg, 'my orders, second row open')
            pg = await fresh(); await cust(pg); await pg.locator('#orders-body details.ordrow summary').first.click(); await pg.locator('[data-ord-ask]').first.click(); await chk(pg, 'my orders, cancel confirm')
            pg = await fresh(); await cust(pg); await pg.evaluate("location.hash='#counter'"); await pg.wait_for_timeout(150); await chk(pg, 'customer no access')
            pg = await fresh(); await cust(pg); await pg.click('nav [data-go=order]'); [await pg.click('[data-inc=COUNTRY]') for _ in range(4)]; await FILL(pg,'#f-name','Maple Ashby'); await pg.check('input[value="10:00 am to 11:00 am"]'); await chk(pg, 'order, credit line and card amount')
            pg = await fresh(); await cust(pg); await pg.click('nav [data-go=order]'); [await pg.click('[data-inc=COUNTRY]') for _ in range(4)]; await FILL(pg,'#f-name','Maple Ashby'); await pg.check('input[value="10:00 am to 11:00 am"]'); await pg.click('#place'); await pg.wait_for_timeout(300); await chk(pg, 'demo checkout')
            pg = await fresh(); await cust(pg); await pg.click('nav [data-go=order]'); [await pg.click('[data-inc=COUNTRY]') for _ in range(4)]; await FILL(pg,'#f-name','Maple Ashby'); await pg.check('input[value="10:00 am to 11:00 am"]'); await pg.click('#place'); await pg.wait_for_timeout(300); await pg.click('[data-checkout=cancel]'); await chk(pg, 'checkout cancelled, not paid')
            pg = await fresh(); await cust(pg); await pg.click('nav [data-go=order]'); [await pg.click('[data-inc=COUNTRY]') for _ in range(4)]; await FILL(pg,'#f-name','Maple Ashby'); await pg.check('input[value="10:00 am to 11:00 am"]'); await pg.click('#place'); await pg.wait_for_timeout(300); await pg.click('[data-checkout=paid]'); await chk(pg, 'checkout paid')
            pg = await fresh(); await cust(pg); await pg.click('nav [data-go=order]'); await pg.click('[data-inc=COUNTRY]'); await FILL(pg,'#f-name','Maple Ashby'); await pg.check('input[value="10:00 am to 11:00 am"]'); await pg.click('#place'); await pg.wait_for_timeout(1300); await chk(pg, 'credit covers the order, no checkout')
            pg = await fresh('admin'); await pg.click('[data-sub="o:settings"]'); await chk(pg, 'settings, no-show setting')
            pg = await fresh('admin'); await pg.click('[data-sub="o:settings"]'); await pg.click('[data-set-edit=pol]'); await pg.select_option('#pol', 'refund'); await pg.click('#pol-save'); await chk(pg, 'settings, saved')
            pg = await fresh('counter', True); await pg.click('[data-sub="c:paid"]'); await chk(pg, 'counter collected tab')
            pg = await fresh('counter', True); await pg.click('[data-sub="c:missed"]'); await chk(pg, 'counter not picked up tab, last week')
            await ctx.close()
        await b.close()
    print(f'overflow check: {checks} states, {"FAILED" if bad else "passed"}')
    sys.exit(1 if bad else 0)
asyncio.run(run())
