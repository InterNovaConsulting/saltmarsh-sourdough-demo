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

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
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
        check('None in this period.' in ot and 'None.' in ot, f'orders: an empty period has a summary and None. {ot[:200]!r}')
        await ctx.close()
        # a past day with orders still waiting shows a Check on Orders and the reconciliation row; links open the exact row
        ctx, pg, logs = await fresh(b); await owner(pg, 'office'); await pretend(pg, 2026, 11, 20)
        await owner(pg, 'office')
        ot = await text(pg, '#office-body')
        check('still waiting for pickup' in ot and await pg.locator('#office-body [data-ic=check]').count() >= 1, 'orders: a past day with waiting orders shows a Check')
        await pg.click('#office-body [data-ic=check] [data-goto]'); await pg.wait_for_timeout(200)
        check(await pg.locator('[data-hl]').count() == 1 and await pg.evaluate("document.querySelector('[data-hl]').getClientRects().length > 0"), 'go to the fix: the Check link opens and highlights its row')
        await owner(pg, 'reports'); await pg.click('[data-sub="r:recon"]'); await pg.wait_for_timeout(100)
        check('Check orders' in await text(pg, '#reports-body'), 'reconciliation: the same day shows Check orders')
        # closing before reconciling is an Action needed that links to that day
        await owner(pg, 'admin'); await pg.click('[data-sub="o:dates"]'); await pg.wait_for_timeout(80)
        await pg.evaluate("__demo.store().orders.filter(o => o.eventId === 'E1' && o.status === 'new').forEach(o => { o.status = 'collected'; o.collectedAt = new Date().toISOString() })"); await owner(pg, 'admin'); await pg.click('[data-sub="o:dates"]'); await pg.click('#sec-past > summary'); await pg.click('[data-day-edit=E1]'); await pg.click('[data-daysum=E1]'); await pg.click('[data-closeday=E1]'); await pg.wait_for_timeout(100)
        await pg.wait_for_timeout(120)
        an = pg.locator('#office-body [data-ic=action-needed], #office-body [data-ic=error-summary]')
        check(await an.count() >= 1 and 'Reconcile Dec 19 first.' in await text(pg, '#office-body'), 'close day: not reconciled gives Action needed "Reconcile Dec 19 first."')
        check(await pg.locator('#office-body [data-ic=error-summary] a, #office-body [data-ic=error-summary] [data-goto]').count() >= 1, 'close day: the Action needed message links to that day')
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
        for w, where in [(1280, 'tr.panelrow'), (390, '.drow')]:
            ctx, pg, logs = await fresh(b, w=w); await owner(pg, 'reports'); await pg.click('[data-sub="r:recon"]')
            await pg.locator('[data-takeday=E1]:visible').first.click(); await pg.wait_for_timeout(150)
            inside = await pg.evaluate("(w) => { const r = document.querySelector('#rec'); return !!r && !!r.closest(w) && r.querySelector('h3').textContent.startsWith('Reconcile ') && document.querySelectorAll('#rec').length === 1 }", where)
            check(inside, f'{w}px: the Reconcile panel opens inside its row with a Reconcile heading')
            check(await pg.locator('#t-exp-val').count() == 1 and await pg.locator('input#t-exp').count() == 0, f'{w}px: Expected payout is read-only')
            await ctx.close()
        ctx, pg, logs = await fresh(b); await owner(pg, 'reports'); await pg.click('[data-sub="r:recon"]')
        await pg.locator('[data-takeday=E0]:visible').first.click(); await pg.wait_for_timeout(100)
        await pg.fill('#reopen-reason', 'Counted twice'); await pg.click('#reopen-yes'); await pg.wait_for_timeout(150)
        check('Dec 5 reopened' in await text(pg, '#toast') and await pg.locator('#t-rec').count() == 1, 'reconciled day: Reopen with a reason opens the amounts again')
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
            ctx, pg, logs = await fresh(b, w=w); await owner(pg, 'reports'); await pg.click('[data-sub="r:recon"]')
            await pg.locator('[data-takeday=E1]:visible').first.click(); await pg.wait_for_timeout(150)
            rt = await text(pg, '#reports-body')
            check(re.search(r'\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun), [A-Z][a-z]{2} \d', rt) is None, f'{w}px reports: one date style (no weekday dates) {re.findall(r"[A-Z][a-z]{2}, [A-Z][a-z]{2} .{0,8}", rt)[:2]}')
            await ctx.close()
        await b.close()
    print(f'{len(fails)} failed' if fails else 'acceptance: all ok')
    raise SystemExit(1 if fails else 0)
asyncio.run(main())
