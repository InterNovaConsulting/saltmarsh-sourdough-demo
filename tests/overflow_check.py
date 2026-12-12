"""Overflow check: no pill, badge, button or label text wider than its box, and nothing
sticking out past its card or table. Visits every tab, sub-tab, opened detail and shot state
at 1280, 1024 and 390 wide. Run: python3 tests/overflow_check.py"""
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
  if (document.documentElement.scrollWidth > window.innerWidth + 1) out.push('page scrolls sideways');
  return out;
}
"""
async def run():
    bad = 0; checks = 0
    async with async_playwright() as p:
        b = await p.chromium.launch()
        for w in (1280, 1024, 390):
            ctx = await b.new_context(viewport={'width': w, 'height': 900}, is_mobile=(w < 700), has_touch=(w < 700))
            async def fresh(view=None):
                pg = await ctx.new_page(); await pg.goto(URL); await pg.wait_for_timeout(300)
                if view: await pg.click(f'nav [data-go={view}]')
                return pg
            async def chk(pg, label):
                nonlocal bad, checks
                checks += 1
                res = await pg.evaluate(JS)
                if res:
                    bad += 1; print(f'FAIL {w}px {label}'); [print('   ', r) for r in sorted(set(res))[:12]]
                await pg.close()
            pg = await fresh(); await chk(pg, 'home')
            pg = await fresh(); await pg.click('details:has-text("How ordering works") summary'); await chk(pg, 'home, how it works open')
            for sub in ('k:bake', 'k:packing'):
                pg = await fresh('kitchen')
                loc = pg.locator(f'[data-sub="{sub}"]')
                if await loc.count(): await loc.click()
                await chk(pg, 'kitchen ' + sub)
            pg = await fresh('counter'); await chk(pg, 'counter to collect')
            pg = await fresh('counter'); await pg.click('[data-open]'); await chk(pg, 'counter detail')
            pg = await fresh('counter'); await pg.click('[data-open]'); await pg.click('[data-act=collect][data-method=Cash]'); await pg.wait_for_timeout(200)
            for sub in ('c:collected', 'c:noshow'):
                loc = pg.locator(f'[data-sub="{sub}"]')
                if await loc.count(): await loc.click()
            await chk(pg, 'counter after collect')
            for sub in ('o:orders', 'o:menu', 'o:dates', 'o:checks'):
                pg = await fresh('office')
                loc = pg.locator(f'[data-sub="{sub}"]')
                if await loc.count(): await loc.click()
                await chk(pg, 'office ' + sub)
            pg = await fresh('office'); await pg.click('#earlier summary'); await chk(pg, 'office earlier orders open')
            pg = await fresh('office'); await pg.locator('button:has-text("Show all columns")').click(); await chk(pg, 'office all columns')
            for sub in ('r:sales', 'r:best', 'r:waste'):
                pg = await fresh('reports')
                loc = pg.locator(f'[data-sub="{sub}"]')
                if await loc.count(): await loc.click()
                await chk(pg, 'reports ' + sub)
            pg = await fresh('order'); await chk(pg, 'order empty')
            pg = await fresh('order'); await pg.click('[data-inc=COUNTRY]'); await pg.click('[data-inc=BUN]'); await pg.click('#place'); await chk(pg, 'order errors')
            pg = await fresh('order'); await pg.click('[data-inc=COUNTRY]'); await pg.click('[data-inc=BUN]'); await pg.fill('#f-name', 'Maya Torres'); await pg.fill('#f-email', 'maya.torres@example.com'); await pg.check('input[value="10:00 am to 11:00 am"]'); await chk(pg, 'order filled')
            pg = await fresh('order'); await pg.click('[data-inc=COUNTRY]'); await pg.click('[data-inc=BUN]'); await pg.fill('#f-name', 'Maya Torres'); await pg.fill('#f-email', 'maya.torres@example.com'); await pg.check('input[value="10:00 am to 11:00 am"]'); await pg.click('#place'); await pg.wait_for_timeout(1300); await chk(pg, 'order confirmed')
            pg = await fresh('order'); await pg.click('#demo-tools summary'); await pg.click('[data-trick=race]'); await pg.wait_for_timeout(1500); await chk(pg, 'order race')
            pg = await fresh('order'); await pg.click('#demo-tools summary'); await chk(pg, 'order demo tools open')
            pg = await fresh('order'); await pg.locator('[data-event=E2]').click(); await chk(pg, 'order second event')
            await ctx.close()
        await b.close()
    print(f'overflow check: {checks} states, {"FAILED" if bad else "passed"}')
    sys.exit(1 if bad else 0)
asyncio.run(run())
