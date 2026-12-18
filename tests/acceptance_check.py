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
        await b.close()
    print(f'{len(fails)} failed' if fails else 'acceptance: all ok')
    raise SystemExit(1 if fails else 0)
asyncio.run(main())
