const assert = require('assert');
const { load, csv } = require('./load');
const { MockSpreadsheet, MockLock } = require('./mocks');
const ctx = load();
const { Core, MemStore, SheetStore } = ctx;

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log('  ok   ' + name); }
  catch (e) { fail++; console.log('  FAIL ' + name + '\n       ' + e.message); }
}
const T0 = Date.parse('2026-12-14T10:00:00Z');
const CUT = '2026-12-17T18:00:00Z';
function fresh(opts) {
  opts = opts || {};
  const events = [{ id: 'E1', name: 'Loaf Day', cutoff: CUT, status: 'open',
    slots: [{ label: '9:00 am to 10:00 am', capacity: opts.cap || 6 }, { label: '10:00 am to 11:00 am', capacity: 6 }] }];
  const menu = [
    { eventId: 'E1', sku: 'COUNTRY', name: 'Country loaf', priceCents: 650, stock: opts.countryStock == null ? 10 : opts.countryStock, maxPerOrder: 4 },
    { eventId: 'E1', sku: 'RYE', name: 'Seeded rye', priceCents: 725, stock: 5, maxPerOrder: 3 }
  ];
  return new MemStore(events, menu, []);
}
let n = 0;
function req(over) {
  return Object.assign({ ref: 'ref-' + (++n) + '-abcdefgh', eventId: 'E1', name: 'Test Person', email: 'test@example.com',
    slot: '9:00 am to 10:00 am', notes: '', lines: [{ sku: 'COUNTRY', qty: 1 }] }, over || {});
}
const now = () => T0;
const place = (store, r, o) => Core.runSync(Core.orderGen(store, r, Object.assign({ now }, o)), new MockLock());

console.log('Money and rounding');
test('toCents handles awkward decimals exactly', () => {
  assert.strictEqual(Core.toCents('4.15'), 415); assert.strictEqual(Core.toCents('0.1'), 10);
  assert.strictEqual(Core.toCents(4.15), 415); assert.strictEqual(Core.toCents('$6.50'), 650);
});
test('toCents rejects bad input', () => {
  ['', 'abc', '-1', '1.234', '1,50', null, undefined, NaN].forEach(v => assert.ok(isNaN(Core.toCents(v)), String(v)));
});
test('formatCents', () => { assert.strictEqual(Core.formatCents(5), '$0.05'); assert.strictEqual(Core.formatCents(2025), '$20.25'); });
test('bundle saving rounds half up to the cent', () => {
  // 6 x 1.10 = 6.60 ; 5% = 33 cents exactly
  const menu = [{ sku: 'A', name: 'A', priceCents: 110 }];
  assert.strictEqual(Core.computeTotals([{ sku: 'A', qty: 6 }], menu).savingCents, 33);
  // 6 x 1.01 = 6.06 ; 5% = 30.3 -> 30
  assert.strictEqual(Core.percentOf(606, 5), 30);
  // 6 x 1.09 = 6.54 ; 5% = 32.7 -> 33 ; 5% of 130 = 6.5 -> 7 (half up)
  assert.strictEqual(Core.percentOf(654, 5), 33); assert.strictEqual(Core.percentOf(130, 5), 7);
});
test('no saving under 6 items, saving at exactly 6', () => {
  const menu = [{ sku: 'A', name: 'A', priceCents: 650 }];
  assert.strictEqual(Core.computeTotals([{ sku: 'A', qty: 5 }], menu).savingCents, 0);
  const t = Core.computeTotals([{ sku: 'A', qty: 6 }], menu);
  assert.strictEqual(t.subtotalCents, 3900); assert.strictEqual(t.savingCents, 195); assert.strictEqual(t.totalCents, 3705);
});
test('totals ignore unknown items and zero quantities', () => {
  const t = Core.computeTotals([{ sku: 'A', qty: 0 }, { sku: 'ZZ', qty: 2 }, { sku: 'A', qty: 2 }], [{ sku: 'A', name: 'A', priceCents: 300 }]);
  assert.strictEqual(t.totalCents, 600);
});

console.log('Stock limits');
test('status words', () => {
  assert.strictEqual(Core.itemStatus(10).label, 'Available'); assert.strictEqual(Core.itemStatus(3).label, 'Only 3 left');
  assert.strictEqual(Core.itemStatus(1).label, 'Only 1 left'); assert.strictEqual(Core.itemStatus(0).label, 'Sold out');
});
test('order within stock is saved', () => { const s = fresh(); const r = place(s, req({ lines: [{ sku: 'COUNTRY', qty: 4 }] })); assert.ok(r.ok); assert.strictEqual(s.getSold('E1').COUNTRY, 4); });
test('cannot order more than is left', () => {
  const s = fresh({ countryStock: 3 }); const r = place(s, req({ lines: [{ sku: 'COUNTRY', qty: 4 }] }));
  assert.strictEqual(r.code, 'STOCK'); assert.strictEqual(r.conflicts[0].left, 3); assert.ok(/Fix:/.test(r.message)); assert.strictEqual(s.orders.length, 0);
});
test('sold out says so clearly', () => {
  const s = fresh({ countryStock: 1 }); place(s, req());
  const r = place(s, req()); assert.strictEqual(r.code, 'STOCK'); assert.ok(/just sold out/.test(r.message));
});
test('per-order limit enforced', () => { const r = place(fresh(), req({ lines: [{ sku: 'COUNTRY', qty: 5 }] })); assert.strictEqual(r.code, 'VALIDATION'); assert.ok(/limit for Country loaf is 4/.test(r.message)); });
test('cancelled orders give stock back', () => {
  const s = fresh({ countryStock: 1 }); const a = place(s, req()); a.order.status = 'cancelled';
  assert.ok(place(s, req()).ok);
});
test('slot capacity enforced', () => {
  const s = fresh({ cap: 1 }); place(s, req()); const r = place(s, req()); assert.strictEqual(r.code, 'SLOT_FULL');
});
test('bad quantities are caught', () => {
  [-1, 1.5, '2', NaN].forEach(q => { const r = place(fresh(), req({ lines: [{ sku: 'COUNTRY', qty: q }] })); assert.ok(!r.ok, 'qty ' + q); });
});
test('unknown item and repeated item are caught', () => {
  assert.ok(!place(fresh(), req({ lines: [{ sku: 'NOPE', qty: 1 }] })).ok);
  assert.ok(!place(fresh(), req({ lines: [{ sku: 'COUNTRY', qty: 1 }, { sku: 'COUNTRY', qty: 1 }] })).ok);
});
test('empty basket is caught', () => { const r = place(fresh(), req({ lines: [{ sku: 'COUNTRY', qty: 0 }] })); assert.ok(/at least one item/.test(r.message)); });

console.log('Form checks');
test('missing name, email, slot each give a Fix message', () => {
  const r = place(fresh(), req({ name: ' ', email: '', slot: '' }));
  assert.strictEqual(r.code, 'VALIDATION');
  const f = r.errors.map(e => e.field).sort(); assert.strictEqual(f.join(), 'email,name,slot');
  r.errors.forEach(e => assert.ok(e.message.startsWith('Fix:')));
});
test('bad email shapes rejected', () => { ['a', 'a@b', 'a b@c.com', '@c.com', 'a@.com'].forEach(e => assert.ok(!place(fresh(), req({ email: e })).ok, e)); });
test('unknown slot, overlong note and name rejected', () => {
  assert.ok(!place(fresh(), req({ slot: '3:00 am to 4:00 am' })).ok);
  assert.ok(!place(fresh(), req({ notes: 'x'.repeat(301) })).ok);
  assert.ok(!place(fresh(), req({ name: 'x'.repeat(81) })).ok);
});
test('missing order reference rejected', () => { assert.ok(!place(fresh(), req({ ref: '' })).ok); });
test('null request and unknown event handled', () => {
  assert.strictEqual(place(fresh(), null).code, 'BAD_REQUEST'); assert.strictEqual(place(fresh(), req({ eventId: 'E9' })).code, 'UNKNOWN_EVENT');
});
test('formula-looking text is made safe before it reaches the Sheet', () => {
  const s = fresh(); const r = place(s, req({ name: '=HYPERLINK("x")', notes: '+1' }));
  assert.ok(r.ok); assert.strictEqual(r.order.name[0], "'"); assert.strictEqual(r.order.notes[0], "'");
});

console.log('Cut-off times');
test('open before, closed at and after the cut-off', () => {
  const s = fresh(); const cut = Date.parse(CUT);
  assert.ok(Core.isOpen(s.events[0], cut - 1)); assert.ok(!Core.isOpen(s.events[0], cut)); assert.ok(!Core.isOpen(s.events[0], cut + 1));
  assert.strictEqual(Core.runSync(Core.orderGen(s, req(), { now: () => cut }), new MockLock()).code, 'CLOSED');
  assert.ok(Core.runSync(Core.orderGen(s, req(), { now: () => cut - 1 }), new MockLock()).ok);
});
test('draft or closed status and bad dates never open an event', () => {
  assert.ok(!Core.isOpen({ status: 'draft', cutoff: CUT }, T0)); assert.ok(!Core.isOpen({ status: 'closed', cutoff: CUT }, T0));
  assert.ok(!Core.isOpen({ status: 'open', cutoff: 'not a date' }, T0)); assert.ok(!Core.isOpen(null, T0));
});
test('cut-off given as a Date object (what Sheets returns) works', () => { assert.ok(Core.isOpen({ status: 'open', cutoff: new Date(CUT) }, T0)); });
test('cut-off with a time zone offset is read correctly', () => {
  const ev = { status: 'open', cutoff: '2026-12-17T18:00:00-05:00' };   // 23:00 UTC
  assert.ok(Core.isOpen(ev, Date.parse('2026-12-17T22:59:59Z'))); assert.ok(!Core.isOpen(ev, Date.parse('2026-12-17T23:00:00Z')));
});

console.log('Duplicate submissions');
test('same reference twice saves one order and returns the same number', () => {
  const s = fresh(); const r = req(); const a = place(s, r), b = place(s, r);
  assert.ok(a.ok && b.ok); assert.strictEqual(b.duplicate, true); assert.strictEqual(a.order.orderNumber, b.order.orderNumber); assert.strictEqual(s.orders.length, 1);
});
test('duplicate stays a success even if stock has since run out', () => {
  const s = fresh({ countryStock: 1 }); const r = req(); place(s, r); assert.ok(place(s, r).ok);
});
test('duplicate stays a success even after the cut-off', () => {
  const s = fresh(); const r = req(); place(s, r);
  assert.ok(Core.runSync(Core.orderGen(s, r, { now: () => Date.parse(CUT) + 1000 }), new MockLock()).duplicate);
});
test('ten simultaneous taps of one order, with the lock, save once', () => {
  const s = fresh(); const r = req();
  const out = Core.runInterleaved(Array.from({ length: 10 }, (_, i) => ({ name: 'tap' + i, gen: Core.orderGen(s, r, { now }) })));
  assert.strictEqual(s.orders.length, 1); assert.ok(out.results.every(x => x.result.ok));
});
test('different references with the same details are separate orders', () => { const s = fresh(); place(s, req()); place(s, req()); assert.strictEqual(s.orders.length, 2); });

console.log('Lock behaviour (simulated simultaneous orders)');
function race(useLock, count, stock) {
  const s = fresh({ countryStock: stock, cap: 99 });
  const threads = Array.from({ length: count }, (_, i) => ({ name: 'C' + i, gen: Core.orderGen(s, req({ name: 'Customer ' + i }), { now, useLock }) }));
  const out = Core.runInterleaved(threads); return { s, out };
}
test('WITHOUT the lock the last loaf is oversold (this shows the problem)', () => {
  const { s } = race(false, 2, 1); assert.strictEqual(s.getSold('E1').COUNTRY, 2);
});
test('WITH the lock the last loaf sells exactly once', () => {
  const { s, out } = race(true, 2, 1);
  assert.strictEqual(s.getSold('E1').COUNTRY, 1);
  const oks = out.results.filter(x => x.result.ok), no = out.results.filter(x => !x.result.ok);
  assert.strictEqual(oks.length, 1); assert.strictEqual(no.length, 1); assert.strictEqual(no[0].result.code, 'STOCK');
  assert.ok(/just sold out/.test(no[0].result.message));
});
test('25 customers, 7 loaves: exactly 7 sell, 18 are told', () => {
  const { s, out } = race(true, 25, 7);
  assert.strictEqual(s.getSold('E1').COUNTRY, 7); assert.strictEqual(out.results.filter(x => x.result.ok).length, 7);
  assert.strictEqual(out.results.filter(x => x.result.code === 'STOCK').length, 18);
});
test('order numbers stay unique and in sequence under the lock', () => {
  const { s } = race(true, 12, 99); const nums = s.orders.map(o => o.orderNumber);
  assert.strictEqual(new Set(nums).size, 12); assert.strictEqual(nums.join(), Array.from({ length: 12 }, (_, i) => 'SM-' + String(i + 1).padStart(4, '0')).join());
});
test('trace shows the second customer waiting', () => {
  const { out } = race(true, 2, 1); assert.ok(out.trace.some(t => /waits/.test(t.text))); assert.ok(out.trace.some(t => /let go of the lock/.test(t.text)));
});
test('lock is always released, even after a turned-away order', () => {
  const s = fresh(); const lock = new MockLock(); Core.runSync(Core.orderGen(s, req({ name: '' }), { now }), lock);
  assert.strictEqual(lock.held, false);
  const l2 = new MockLock(); Core.runSync(Core.orderGen(s, req(), { now }), l2); assert.strictEqual(l2.log.join(), 'lock,release');
});
test('lock is released if the store throws', () => {
  const s = fresh(); s.appendOrder = () => { throw new Error('Sheet unavailable'); }; const lock = new MockLock();
  assert.throws(() => Core.runSync(Core.orderGen(s, req(), { now }), lock), /Sheet unavailable/); assert.strictEqual(lock.held, false);
});
test('if the lock cannot be taken, the customer gets a clear busy message and nothing is saved', () => {
  const s = fresh(); const lock = new MockLock(); lock.failNext = true;
  const r = Core.runSync(Core.orderGen(s, req(), { now }), lock);
  assert.strictEqual(r.code, 'BUSY'); assert.ok(/Fix:/.test(r.message)); assert.strictEqual(s.orders.length, 0);
});

console.log('Sheet version (mock spreadsheet from the CSV files)');
function sheetStore() {
  const ss = new MockSpreadsheet({ Events: csv('events.csv'), Menu: csv('menu.csv'), Orders: csv('orders.csv'), Subscribers: csv('subscribers.csv') });
  return { ss, store: new SheetStore(ss) };
}
const CSVNOW = () => Date.parse('2026-12-12T10:00:00Z');
test('CSV events and menus load with their own stock', () => {
  const { store } = sheetStore();
  assert.strictEqual(store.getEvent('E1').slots.length, 3); assert.strictEqual(store.getMenu('E1').length, 4); assert.strictEqual(store.getMenu('E2').length, 4);
  assert.strictEqual(store.getMenu('E1')[0].priceCents, 650); assert.strictEqual(store.getSold('E1').COUNTRY, 3);
});
test('sheet store: order is appended with the next number and a text items column', () => {
  const { ss, store } = sheetStore();
  const r = Core.runSync(Core.orderGen(store, req({ lines: [{ sku: 'BUN', qty: 1 }] }), { now: CSVNOW }), new MockLock());
  assert.ok(r.ok); assert.strictEqual(r.order.orderNumber, 'SM-0004');
  const last = ss.tabs.Orders.rows[ss.tabs.Orders.rows.length - 1]; assert.strictEqual(last[8], 'BUN:1'); assert.strictEqual(last[9], '5.00');
});
test('sheet store: the 3 honey rolls in E1 sell out then refuse', () => {
  const { store } = sheetStore();
  assert.ok(Core.runSync(Core.orderGen(store, req({ lines: [{ sku: 'BUN', qty: 2 }] }), { now: CSVNOW }), new MockLock()).ok);   // 1 already sold, 2 left
  const r = Core.runSync(Core.orderGen(store, req({ lines: [{ sku: 'BUN', qty: 1 }] }), { now: CSVNOW }), new MockLock());
  assert.strictEqual(r.code, 'STOCK');
});
test('sheet store: duplicate ref found in the log', () => {
  const { store } = sheetStore(); const r = req(); Core.runSync(Core.orderGen(store, r, { now: CSVNOW }), new MockLock());
  const b = Core.runSync(Core.orderGen(store, r, { now: CSVNOW }), new MockLock()); assert.strictEqual(b.duplicate, true);
});
test('sheet store: draft event E3 refuses orders', () => {
  const { store } = sheetStore(); store.ss.tabs.Menu.rows.push(['E3', 'COUNTRY', 'Country loaf', 'x', '6.50', '5', '4', 'YES']);
  assert.strictEqual(Core.runSync(Core.orderGen(store, req({ eventId: 'E3', slot: '10:00 am to 11:00 am' }), { now: CSVNOW }), new MockLock()).code, 'CLOSED');
});
test('sheet store: race on the Sheet version also sells the last item once', () => {
  const { store } = sheetStore();
  const out = Core.runInterleaved([0, 1].map(i => ({ name: 'C' + i, gen: Core.orderGen(store, req({ lines: [{ sku: 'BUN', qty: 2 }] }), { now: CSVNOW }) })));
  assert.strictEqual(out.results.filter(x => x.result.ok).length, 1);
});


console.log('Counter actions (pickup, payment, not collected)');
function two() { const s = fresh({ cap: 99 }); const a = place(s, req({ lines: [{ sku: 'COUNTRY', qty: 2 }, { sku: 'RYE', qty: 1 }] })).order; const b = place(s, req({ name: 'Second', lines: [{ sku: 'COUNTRY', qty: 1 }] })).order; return { s, a, b }; }
const act = (s, num, action, method, o) => Core.runSync(Core.actionGen(s, { orderNumber: num, action, method }, Object.assign({ now }, o)), new MockLock());
test('collect takes payment in full with the method and time', () => {
  const { s, a } = two(); const r = act(s, a.orderNumber, 'collect', 'Zelle');
  assert.ok(r.ok); assert.strictEqual(r.order.status, 'collected'); assert.strictEqual(r.order.paidCents, a.totalCents); assert.strictEqual(r.order.paymentMethod, 'Zelle');
});
test('collect needs a payment method from the list', () => {
  const { s, a } = two(); ['', 'Bitcoin', undefined].forEach(m => { const r = act(s, a.orderNumber, 'collect', m); assert.ok(!r.ok && /Fix: choose how the customer paid/.test(r.message)); });
  assert.strictEqual(a.status, 'new');
});
test('an order cannot be collected twice', () => {
  const { s, a } = two(); act(s, a.orderNumber, 'collect', 'Cash'); const r = act(s, a.orderNumber, 'collect', 'Cash');
  assert.ok(!r.ok && /already collected/.test(r.message)); assert.strictEqual(s.getOrder(a.orderNumber).paidCents, a.totalCents);
});
test('two counter devices collecting the same order at once: paid once', () => {
  const { s, a } = two();
  const out = Core.runInterleaved([{ name: 'Counter 1', gen: Core.actionGen(s, { orderNumber: a.orderNumber, action: 'collect', method: 'Cash' }, { now }) }, { name: 'Counter 2', gen: Core.actionGen(s, { orderNumber: a.orderNumber, action: 'collect', method: 'Venmo' }, { now }) }]);
  assert.strictEqual(out.results.filter(x => x.result.ok).length, 1); assert.strictEqual(s.getOrder(a.orderNumber).paymentMethod, 'Cash');
  assert.ok(/already collected/.test(out.results[1].result.message));
});
test('not collected, undo, and cancel follow the rules', () => {
  const { s, a, b } = two();
  assert.ok(act(s, a.orderNumber, 'noshow').ok); assert.strictEqual(s.getOrder(a.orderNumber).status, 'no-show');
  assert.ok(!act(s, a.orderNumber, 'collect', 'Cash').ok);                       // must undo first
  assert.ok(act(s, a.orderNumber, 'undo').ok); assert.strictEqual(s.getOrder(a.orderNumber).status, 'new');
  assert.ok(!act(s, a.orderNumber, 'undo').ok);                                  // nothing to undo
  act(s, b.orderNumber, 'collect', 'Cash'); assert.ok(!act(s, b.orderNumber, 'cancel').ok);   // collected cannot be cancelled
  assert.ok(act(s, a.orderNumber, 'cancel').ok); assert.ok(!act(s, a.orderNumber, 'collect', 'Cash').ok);
});
test('cancelling gives the stock back; not collected does not', () => {
  const { s, a } = two(); const before = s.getSold('E1').COUNTRY;
  act(s, a.orderNumber, 'noshow'); assert.strictEqual(s.getSold('E1').COUNTRY, before);
  act(s, a.orderNumber, 'undo'); act(s, a.orderNumber, 'cancel'); assert.strictEqual(s.getSold('E1').COUNTRY, before - 2);
});
test('unknown order and unknown action are refused clearly', () => {
  const { s, a } = two(); assert.strictEqual(act(s, 'SM-9999', 'collect', 'Cash').code, 'NOT_FOUND'); assert.ok(!act(s, a.orderNumber, 'refund').ok);
});
test('counter action releases the lock and refuses when the lock is busy', () => {
  const { s, a } = two(); const l = new MockLock(); Core.runSync(Core.actionGen(s, { orderNumber: a.orderNumber, action: 'noshow' }, { now }), l); assert.strictEqual(l.held, false);
  const l2 = new MockLock(); l2.failNext = true; assert.strictEqual(Core.runSync(Core.actionGen(s, { orderNumber: a.orderNumber, action: 'undo' }, { now }), l2).code, 'BUSY');
});

console.log('Lists for the kitchen and counter');
test('production list adds up live orders only', () => {
  const { s, a } = two(); let p = Core.productionList(s.orders, s.menu, 'E1');
  assert.strictEqual(p.map(x => x.sku + ':' + x.qty).join(), 'COUNTRY:3,RYE:1');
  act(s, a.orderNumber, 'cancel'); p = Core.productionList(s.orders, s.menu, 'E1'); assert.strictEqual(p.map(x => x.sku + ':' + x.qty).join(), 'COUNTRY:1');
});
test('packing list is in pickup time order, then order number, with notes', () => {
  const s = fresh({ cap: 99 }); place(s, req({ slot: '10:00 am to 11:00 am', name: 'Late', notes: 'No bag' })); place(s, req({ slot: '9:00 am to 10:00 am', name: 'Early' })); place(s, req({ slot: '9:00 am to 10:00 am', name: 'Early2' }));
  const p = Core.packingList(s.orders, s.menu, s.events[0]);
  assert.strictEqual(p.map(x => x.name).join(), 'Early,Early2,Late'); assert.strictEqual(p[2].notes, 'No bag'); assert.strictEqual(p[0].items[0].name, 'Country loaf');
});
test('pickup counts: waiting, collected, not collected, amounts', () => {
  const { s, a, b } = two(); act(s, a.orderNumber, 'collect', 'Cash'); act(s, b.orderNumber, 'noshow');
  const c = Core.pickupCounts(s.orders, 'E1'); assert.strictEqual(c.toCollect, 0); assert.strictEqual(c.collected, 1); assert.strictEqual(c.noshow, 1); assert.strictEqual(c.takenCents, a.totalCents);
});

console.log('Reports (sales, waste, best sellers)');
function reportData() {
  const s = fresh({ cap: 99 });
  const o1 = place(s, req({ lines: [{ sku: 'COUNTRY', qty: 3 }, { sku: 'RYE', qty: 3 }] })).order;   // 6 items: discount
  const o2 = place(s, req({ lines: [{ sku: 'COUNTRY', qty: 1 }] })).order;
  const o3 = place(s, req({ lines: [{ sku: 'RYE', qty: 2 }] })).order;
  const o4 = place(s, req({ lines: [{ sku: 'COUNTRY', qty: 1 }] })).order;
  act(s, o1.orderNumber, 'collect', 'Cash'); act(s, o2.orderNumber, 'collect', 'Zelle'); act(s, o3.orderNumber, 'noshow'); act(s, o4.orderNumber, 'cancel');
  return s;
}
test('sales by item: collected only, waste for not collected, cancelled left out', () => {
  const s = reportData(), r = Core.salesReport(s.orders, s.menu, ['E1']), by = {}; r.rows.forEach(x => by[x.sku] = x);
  assert.strictEqual(by.COUNTRY.ordered, 4); assert.strictEqual(by.COUNTRY.collected, 4); assert.strictEqual(by.COUNTRY.salesCents, 2600);
  assert.strictEqual(by.RYE.ordered, 5); assert.strictEqual(by.RYE.collected, 3); assert.strictEqual(by.RYE.uncollected, 2);
  assert.strictEqual(by.RYE.salesCents, 2175); assert.strictEqual(by.RYE.wasteCents, 1450);
});
test('sales rows add up: ordered = collected + not collected + to collect', () => { const s = reportData(), r = Core.salesReport(s.orders, s.menu, null); r.rows.forEach(x => assert.strictEqual(x.ordered, x.collected + x.uncollected + x.waiting)); assert.strictEqual(r.totals.ordered, r.totals.collected + r.totals.uncollected + r.totals.waiting); });
test('totals: gross, discount, net reconcile to the order totals taken', () => {
  const s = reportData(), t = Core.salesReport(s.orders, s.menu, null).totals;
  assert.strictEqual(t.grossCents, 4775);                       // 2600 + 2175
  assert.strictEqual(t.discountCents, 206);                     // order 1: 6 items, 5% of 41.25 = 2.0625, rounds to 2.06
  assert.strictEqual(t.netCents, t.grossCents - t.discountCents);
  const taken = s.orders.filter(o => o.status === 'collected').reduce((n, o) => n + o.paidCents, 0); assert.strictEqual(t.netCents, taken);
  assert.strictEqual(t.wasteCents, 1450); assert.strictEqual(t.collectedOrders, 2); assert.strictEqual(t.noshowOrders, 1); assert.strictEqual(t.orders, 3);
});
test('best sellers sorted by quantity collected, ties by sales then name', () => {
  const rows = [{ name: 'B', collected: 3, salesCents: 300 }, { name: 'A', collected: 3, salesCents: 300 }, { name: 'C', collected: 5, salesCents: 100 }, { name: 'Z', collected: 0, salesCents: 0 }];
  assert.strictEqual(Core.bestSellers(rows).map(x => x.name).join(), 'C,A,B');
});
test('report filters by pickup date and handles no orders', () => {
  const s = reportData(); const empty = Core.salesReport(s.orders, s.menu, ['E9']); assert.strictEqual(empty.rows.length, 0); assert.strictEqual(empty.totals.netCents, 0);
  assert.strictEqual(Core.ratePercent(1, 3), 33); assert.strictEqual(Core.ratePercent(1, 8), 13); assert.strictEqual(Core.ratePercent(0, 0), 0); assert.strictEqual(Core.ratePercent(2, 3), 67);
});

console.log('Back office data checks');
const okEvents = () => [{ id: 'E1', name: 'Loaf Day', pickup: Date.parse('2026-12-19'), cutoff: '2026-12-17T18:00:00Z', status: 'draft', slots: [{ label: '9:00 am to 10:00 am', capacity: 5 }] }];
const okMenu = () => [{ eventId: 'E1', sku: 'A', name: 'Loaf', priceCents: 650, stock: 5, maxPerOrder: 2 }];
test('a clean setup has no problems', () => { assert.strictEqual(Core.checkSetup(okEvents(), okMenu()).length, 0); });
test('each setup mistake gets a Fix message', () => {
  const bad = (fe, fm) => { const e = okEvents(), m = okMenu(); fe(e[0]); fm(m); const r = Core.checkSetup(e, m); assert.ok(r.length >= 1, 'expected a problem'); assert.ok(r.every(x => x.message.startsWith('Fix:'))); return r; };
  bad(e => { e.slots = []; }, () => { }); bad(e => { e.slots[0].capacity = 0; }, () => { }); bad(e => { e.cutoff = 'nonsense'; }, () => { });
  bad(e => { e.cutoff = '2026-12-25T18:00:00Z'; }, () => { });                    // cut-off after pickup
  bad(() => { }, m => { m.length = 0; }); bad(() => { }, m => { m[0].priceCents = NaN; }); bad(() => { }, m => { m[0].stock = -1; });
  bad(() => { }, m => { m[0].stock = 2.5; }); bad(() => { }, m => { m[0].maxPerOrder = 0; }); bad(() => { }, m => { m.push(Object.assign({}, m[0])); });
});
test('inactive items are not checked and an event with only inactive items has no items', () => {
  const m = okMenu(); m[0].active = false; const r = Core.checkSetup(okEvents(), m); assert.strictEqual(r.length, 1); assert.ok(/at least one item/.test(r[0].message));
});
test('the seeded CSV setup passes the checks', () => {
  const { store } = sheetStore(); const evs = ['E1', 'E2'].map(id => store.getEvent(id)); const menu = [].concat(store.getMenu('E1'), store.getMenu('E2'));
  assert.strictEqual(Core.checkSetup(evs, menu).length, 0);
});

console.log('Sheet version: counter actions and report tabs');
test('sheet store: collect writes status, method, amount and time into the Orders row', () => {
  const { ss, store } = sheetStore(); const r = Core.runSync(Core.actionGen(store, { orderNumber: 'SM-0001', action: 'collect', method: 'Venmo' }, { now: CSVNOW }), new MockLock());
  assert.ok(r.ok); const row = ss.tabs.Orders.rows[1]; assert.strictEqual(row[11], 'collected'); assert.strictEqual(row[12], 'Venmo'); assert.strictEqual(row[13], '20.25'); assert.ok(row[14]);
  assert.strictEqual(store.getOrder('SM-0001').paidCents, 2025);
});
test('sheet store: refreshReports fills Production, Packing and Sales tabs', () => {
  const { ss } = sheetStore(); const c2 = load({ SpreadsheetApp: { getActiveSpreadsheet: () => ss } });
  const msg = c2.refreshReports('E1'); assert.ok(/Saturday Loaf Day/.test(msg));
  assert.strictEqual(ss.tabs.Production.rows[0].join(), 'Item,SKU,Quantity'); assert.strictEqual(ss.tabs.Production.rows[1].join(), 'Country loaf,COUNTRY,3');
  assert.strictEqual(ss.tabs.Packing.rows.length, 3); assert.strictEqual(ss.tabs.Sales.rows[0][0], 'Item');
});

console.log('\n' + pass + ' passed, ' + fail + ' failed');
test('product image checks: JPEG or PNG, up to 2 MB, plain Fix messages', () => {
  assert.strictEqual(Core.checkImage({ name: 'a.jpg', type: 'image/jpeg', size: 1000 }), '');
  assert.strictEqual(Core.checkImage({ name: 'a.png', type: 'image/png', size: Core.IMAGE_MAX_BYTES }), '');
  assert.ok(/^Fix: .*JPEG or PNG/.test(Core.checkImage({ name: 'a.gif', type: 'image/gif', size: 1000 })));
  assert.ok(/^Fix: .*JPEG or PNG/.test(Core.checkImage({ name: 'a.pdf', type: 'application/pdf', size: 1000 })));
  assert.ok(/^Fix: .*2 MB/.test(Core.checkImage({ name: 'a.jpg', type: 'image/jpeg', size: Core.IMAGE_MAX_BYTES + 1 })));
  assert.ok(/^Fix: .*empty/.test(Core.checkImage({ name: 'a.jpg', type: 'image/jpeg', size: 0 })));
  assert.ok(/^Fix: /.test(Core.checkImage(null)));
  assert.strictEqual(Core.checkImage({ name: 'a.JPG', type: 'IMAGE/JPEG', size: 5 }), '');
});

process.exit(fail ? 1 : 0);
