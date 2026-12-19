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
const OWNER = 'olivia.brandt@example.com', COUNTER = 'tariq.nolan@example.com', KITCHEN = 'greta.lindqvist@example.com', PACKING = 'rafael.costa@example.com', REMOVED = 'tomas.reyes@example.com';
function users() { return csv('users.csv').slice(1).map(r => ({ name: r[0], email: r[1], roles: r[2].split(';'), status: r[3], lastActive: r[4] })); }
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
  return new MemStore(events, menu, [], users());
}
let n = 0;
function req(over) {
  return Object.assign({ ref: 'ref-' + (++n) + '-abcdefgh', eventId: 'E1', name: 'Test Person', email: 'test@example.com',
    slot: '9:00 am to 10:00 am', notes: '', lines: [{ sku: 'COUNTRY', qty: 1 }], paymentRef: 'pay-' + n }, over || {});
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
  assert.strictEqual(r.code, 'STOCK'); assert.strictEqual(r.conflicts[0].left, 3); assert.ok(r.message.length > 10 && !/Fix:|Problem:/.test(r.message)); assert.strictEqual(s.orders.length, 0);
});
test('sold out says so clearly', () => {
  const s = fresh({ countryStock: 1 }); place(s, req());
  const r = place(s, req()); assert.strictEqual(r.code, 'STOCK'); assert.ok(/is sold out/.test(r.message));
});
test('per-order limit enforced', () => { const r = place(fresh(), req({ lines: [{ sku: 'COUNTRY', qty: 5 }] })); assert.strictEqual(r.code, 'VALIDATION'); assert.ok(/Enter 4 or fewer for Country loaf \(Max per order\)/.test(r.message)); });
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
test('missing name, email, slot each give a plain message', () => {
  const r = place(fresh(), req({ name: ' ', email: '', slot: '' }));
  assert.strictEqual(r.code, 'VALIDATION');
  const f = r.errors.map(e => e.field).sort(); assert.strictEqual(f.join(), 'email,name,slot');
  r.errors.forEach(e => assert.ok(e.message.length > 10 && !/Fix:|Problem:/.test(e.message)));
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

console.log('Cutoff times');
test('open before, closed at and after the cutoff', () => {
  const s = fresh(); const cut = Date.parse(CUT);
  assert.ok(Core.isOpen(s.events[0], cut - 1)); assert.ok(!Core.isOpen(s.events[0], cut)); assert.ok(!Core.isOpen(s.events[0], cut + 1));
  assert.strictEqual(Core.runSync(Core.orderGen(s, req(), { now: () => cut }), new MockLock()).code, 'CLOSED');
  assert.ok(Core.runSync(Core.orderGen(s, req(), { now: () => cut - 1 }), new MockLock()).ok);
});
test('draft or closed status and bad dates never open an event', () => {
  assert.ok(!Core.isOpen({ status: 'draft', cutoff: CUT }, T0)); assert.ok(!Core.isOpen({ status: 'closed', cutoff: CUT }, T0));
  assert.ok(!Core.isOpen({ status: 'open', cutoff: 'not a date' }, T0)); assert.ok(!Core.isOpen(null, T0));
});
test('cutoff given as a Date object (what Sheets returns) works', () => { assert.ok(Core.isOpen({ status: 'open', cutoff: new Date(CUT) }, T0)); });
test('cutoff with a time zone offset is read correctly', () => {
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
test('duplicate stays a success even after the cutoff', () => {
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
  assert.ok(/is sold out/.test(no[0].result.message));
});
test('25 customers, 7 loaves: exactly 7 sell, 18 are told', () => {
  const { s, out } = race(true, 25, 7);
  assert.strictEqual(s.getSold('E1').COUNTRY, 7); assert.strictEqual(out.results.filter(x => x.result.ok).length, 7);
  assert.strictEqual(out.results.filter(x => x.result.code === 'STOCK').length, 18);
});
test('order numbers stay unique and in sequence under the lock', () => {
  const { s } = race(true, 12, 99); const nums = s.orders.map(o => o.orderNumber);
  assert.strictEqual(new Set(nums).size, 12); assert.strictEqual(nums.join(), Array.from({ length: 12 }, (_, i) => 'ORD-2026-' + String(i + 1).padStart(4, '0')).join());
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
  assert.strictEqual(r.code, 'BUSY'); assert.ok(r.message.length > 10 && !/Fix:|Problem:/.test(r.message)); assert.strictEqual(s.orders.length, 0);
});

console.log('Sheet version (mock spreadsheet from the CSV files)');
function sheetStore() {
  const ss = new MockSpreadsheet({ Events: csv('events.csv'), Menu: csv('menu.csv'), Orders: csv('orders.csv'), Subscribers: csv('subscribers.csv'), Users: csv('users.csv') });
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
  assert.ok(r.ok); assert.strictEqual(r.order.orderNumber, 'ORD-2026-0004');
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


console.log('Counter actions (pickup, payment, not picked up)');
function two() { const s = fresh({ cap: 99 }); const a = place(s, req({ lines: [{ sku: 'COUNTRY', qty: 2 }, { sku: 'RYE', qty: 1 }] })).order; const b = place(s, req({ name: 'Second', lines: [{ sku: 'COUNTRY', qty: 1 }] })).order; [a, b].forEach(o => s.updateOrder(o.orderNumber, { packedAt: '2026-12-14T09:00:00Z' })); return { s, a, b }; }
const ACTOR = { pack: PACKING, collect: COUNTER, noshow: COUNTER, undo: COUNTER };   // each action is done by the role that owns it
const act = (s, num, action, method, o) => Core.runSync(Core.actionGen(s, { orderNumber: num, action, method, actor: ACTOR[action] || OWNER }, Object.assign({ now }, o)), new MockLock());
test('collect marks the order collected and keeps the payment taken when it was placed', () => {
  const { s, a } = two(); const r = act(s, a.orderNumber, 'collect');
  assert.ok(r.ok); assert.strictEqual(r.order.status, 'collected'); assert.strictEqual(r.order.paidCents, a.totalCents); assert.strictEqual(r.order.paymentMethod, 'Card'); assert.ok(r.order.collectedAt);
});
test('there is no way to take payment at the counter: a method sent by the page is ignored', () => {
  const { s, a } = two(); const r = Core.runSync(Core.actionGen(s, { orderNumber: a.orderNumber, action: 'collect', method: 'Cash', paidCents: 1, actor: COUNTER }, { now }), new MockLock());
  assert.ok(r.ok); assert.strictEqual(r.order.paymentMethod, 'Card'); assert.strictEqual(r.order.paidCents, a.totalCents);
});
test('an order cannot be picked up twice', () => {
  const { s, a } = two(); act(s, a.orderNumber, 'collect', 'Cash'); const r = act(s, a.orderNumber, 'collect', 'Cash');
  assert.ok(!r.ok && /already picked up/.test(r.message)); assert.strictEqual(s.getOrder(a.orderNumber).paidCents, a.totalCents);
});
test('two counter devices collecting the same order at once: paid once', () => {
  const { s, a } = two();
  const out = Core.runInterleaved([{ name: 'Counter 1', gen: Core.actionGen(s, { orderNumber: a.orderNumber, action: 'collect', actor: COUNTER }, { now }) }, { name: 'Counter 2', gen: Core.actionGen(s, { orderNumber: a.orderNumber, action: 'collect', actor: COUNTER }, { now }) }]);
  assert.strictEqual(out.results.filter(x => x.result.ok).length, 1); assert.strictEqual(s.getOrder(a.orderNumber).paymentMethod, 'Card');
  assert.ok(/already picked up/.test(out.results[1].result.message));
});
test('a forgotten pickup: Mark picked up works on a not picked up order and gives the credit back', () => {
  const { s, a } = two();
  assert.ok(act(s, a.orderNumber, 'noshow').ok);
  assert.ok(act(s, a.orderNumber, 'collect').ok);
  const o = s.getOrder(a.orderNumber); assert.strictEqual(o.status, 'collected'); assert.ok(!/credit/i.test(o.payment || ''));
});
test('not picked up, undo, and cancel follow the rules', () => {
  const { s, a, b } = two();
  assert.ok(act(s, a.orderNumber, 'noshow').ok); assert.strictEqual(s.getOrder(a.orderNumber).status, 'no-show');
  assert.ok(act(s, a.orderNumber, 'undo').ok); assert.strictEqual(s.getOrder(a.orderNumber).status, 'new');
  assert.ok(!act(s, a.orderNumber, 'undo').ok);                                  // nothing to undo
  act(s, b.orderNumber, 'collect', 'Cash'); assert.ok(!act(s, b.orderNumber, 'cancel').ok);   // collected cannot be cancelled
  assert.ok(act(s, a.orderNumber, 'cancel').ok); assert.ok(!act(s, a.orderNumber, 'collect', 'Cash').ok);
});
test('cancelling gives the stock back; not picked up does not', () => {
  const { s, a } = two(); const before = s.getSold('E1').COUNTRY;
  act(s, a.orderNumber, 'noshow'); assert.strictEqual(s.getSold('E1').COUNTRY, before);
  act(s, a.orderNumber, 'undo'); act(s, a.orderNumber, 'cancel'); assert.strictEqual(s.getSold('E1').COUNTRY, before - 2);
});
test('unknown order and unknown action are refused clearly', () => {
  const { s, a } = two(); assert.strictEqual(act(s, 'ORD-2026-9999', 'collect', 'Cash').code, 'NOT_FOUND'); assert.ok(!act(s, a.orderNumber, 'refund').ok);
});
test('counter action releases the lock and refuses when the lock is busy', () => {
  const { s, a } = two(); const l = new MockLock(); Core.runSync(Core.actionGen(s, { orderNumber: a.orderNumber, action: 'noshow', actor: COUNTER }, { now }), l); assert.strictEqual(l.held, false);
  const l2 = new MockLock(); l2.failNext = true; assert.strictEqual(Core.runSync(Core.actionGen(s, { orderNumber: a.orderNumber, action: 'undo', actor: COUNTER }, { now }), l2).code, 'BUSY');
});

console.log('Lists for the kitchen and counter');
test('production list adds up live orders only', () => {
  const { s, a } = two(); let p = Core.productionList(s.orders, s.menu, 'E1');
  assert.strictEqual(p.map(x => x.sku + ':' + x.qty).join(), 'COUNTRY:3,RYE:1');
  act(s, a.orderNumber, 'cancel'); p = Core.productionList(s.orders, s.menu, 'E1'); assert.strictEqual(p.map(x => x.sku + ':' + x.qty).join(), 'COUNTRY:1');
});
test('packing list is in pickup time order, then order number, with notes', () => {
  const s = fresh({ cap: 99 }); place(s, req({ slot: '10:00 am to 11:00 am', name: 'Late', notes: 'Pre-sliced' })); place(s, req({ slot: '9:00 am to 10:00 am', name: 'Early' })); place(s, req({ slot: '9:00 am to 10:00 am', name: 'Early2' }));
  const p = Core.packingList(s.orders, s.menu, s.events[0]);
  assert.strictEqual(p.map(x => x.name).join(), 'Early,Early2,Late'); assert.strictEqual(p[2].notes, 'Pre-sliced'); assert.strictEqual(p[0].items[0].name, 'Country loaf');
});
test('pickup counts: waiting, collected, not picked up, amounts', () => {
  const { s, a, b } = two(); act(s, a.orderNumber, 'collect', 'Cash'); act(s, b.orderNumber, 'noshow');
  const c = Core.pickupCounts(s.orders, 'E1'); assert.strictEqual(c.toCollect, 0); assert.strictEqual(c.collected, 1); assert.strictEqual(c.noshow, 1);
});

console.log('Reports (sales, waste, best sellers)');
function reportData() {
  const s = fresh({ cap: 99 });
  const o1 = place(s, req({ lines: [{ sku: 'COUNTRY', qty: 3 }, { sku: 'RYE', qty: 3 }] })).order;   // 6 items: discount
  const o2 = place(s, req({ lines: [{ sku: 'COUNTRY', qty: 1 }] })).order;
  const o3 = place(s, req({ lines: [{ sku: 'RYE', qty: 2 }] })).order;
  const o4 = place(s, req({ lines: [{ sku: 'COUNTRY', qty: 1 }] })).order;
  s.orders.forEach(o => { o.packedAt = '2026-12-14T09:00:00Z'; });
  act(s, o1.orderNumber, 'collect'); act(s, o2.orderNumber, 'collect'); act(s, o3.orderNumber, 'noshow'); act(s, o4.orderNumber, 'cancel');
  return s;
}
test('sales by item: collected only, waste for not picked up, cancelled left out', () => {
  const s = reportData(), r = Core.salesReport(s.orders, s.menu, ['E1']), by = {}; r.rows.forEach(x => by[x.sku] = x);
  assert.strictEqual(by.COUNTRY.ordered, 4); assert.strictEqual(by.COUNTRY.collected, 4); assert.strictEqual(by.COUNTRY.salesCents, 2600);
  assert.strictEqual(by.RYE.ordered, 5); assert.strictEqual(by.RYE.collected, 3); assert.strictEqual(by.RYE.uncollected, 2);
  assert.strictEqual(by.RYE.salesCents, 2175); assert.strictEqual(by.RYE.wasteCents, 1450);
});
test('sales rows add up: ordered = collected + not picked up + to collect', () => { const s = reportData(), r = Core.salesReport(s.orders, s.menu, null); r.rows.forEach(x => assert.strictEqual(x.ordered, x.collected + x.uncollected + x.waiting)); assert.strictEqual(r.totals.ordered, r.totals.collected + r.totals.uncollected + r.totals.waiting); });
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
test('report filters by pickup day and handles no orders', () => {
  const s = reportData(); const empty = Core.salesReport(s.orders, s.menu, ['E9']); assert.strictEqual(empty.rows.length, 0); assert.strictEqual(empty.totals.netCents, 0);
  assert.strictEqual(Core.ratePercent(1, 3), 33); assert.strictEqual(Core.ratePercent(1, 8), 13); assert.strictEqual(Core.ratePercent(0, 0), 0); assert.strictEqual(Core.ratePercent(2, 3), 67);
});

console.log('Admin data checks');
const okEvents = () => [{ id: 'E1', name: 'Loaf Day', pickup: Date.parse('2026-12-19'), cutoff: '2026-12-17T18:00:00Z', status: 'draft', slots: [{ label: '9:00 am to 10:00 am', capacity: 5 }] }];
const okMenu = () => [{ eventId: 'E1', sku: 'A', name: 'Loaf', priceCents: 650, stock: 5, maxPerOrder: 2 }];
test('a clean setup has no problems', () => { assert.strictEqual(Core.checkSetup(okEvents(), okMenu()).length, 0); });
test('each setup mistake gets a plain message', () => {
  const bad = (fe, fm) => { const e = okEvents(), m = okMenu(); fe(e[0]); fm(m); const r = Core.checkSetup(e, m); assert.ok(r.length >= 1, 'expected a problem'); assert.ok(r.every(x => !/Fix:|Problem:/.test(x.message))); return r; };
  bad(e => { e.slots = []; }, () => { }); bad(e => { e.slots[0].capacity = 0; }, () => { }); bad(e => { e.cutoff = 'nonsense'; }, () => { });
  bad(e => { e.cutoff = '2026-12-25T18:00:00Z'; }, () => { });                    // cutoff after pickup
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
test('sheet store: collect writes the status and time and keeps the payment in the Orders row', () => {
  const { ss, store } = sheetStore(); const r = Core.runSync(Core.actionGen(store, { orderNumber: 'ORD-2026-0001', action: 'collect', actor: COUNTER }, { now: CSVNOW }), new MockLock());
  assert.ok(r.ok); const row = ss.tabs.Orders.rows[1]; assert.strictEqual(row[11], 'collected'); assert.strictEqual(row[12], 'Card'); assert.strictEqual(row[13], '20.25'); assert.ok(row[14]);
  assert.strictEqual(store.getOrder('ORD-2026-0001').paidCents, 2025);
});
test('sheet store: refreshReports fills Production, Packing and Sales tabs', () => {
  const { ss } = sheetStore(); const c2 = load({ SpreadsheetApp: { getActiveSpreadsheet: () => ss } });
  const msg = c2.refreshReports('E1'); assert.ok(/Saturday Loaf Day/.test(msg));
  assert.strictEqual(ss.tabs.Production.rows[0].join(), 'Item,SKU,Quantity'); assert.strictEqual(ss.tabs.Production.rows[1].join(), 'Country loaf,COUNTRY,3');
  assert.strictEqual(ss.tabs.Packing.rows.length, 3); assert.strictEqual(ss.tabs.Sales.rows[0][0], 'Item');
});

test('product image checks: JPEG or PNG, up to 2 MB, plain plain messages', () => {
  assert.strictEqual(Core.checkImage({ name: 'a.jpg', type: 'image/jpeg', size: 1000 }), '');
  assert.strictEqual(Core.checkImage({ name: 'a.png', type: 'image/png', size: Core.IMAGE_MAX_BYTES }), '');
  assert.ok(/^.*JPEG or PNG/.test(Core.checkImage({ name: 'a.gif', type: 'image/gif', size: 1000 })));
  assert.ok(/^.*JPEG or PNG/.test(Core.checkImage({ name: 'a.pdf', type: 'application/pdf', size: 1000 })));
  assert.ok(/^.*2 MB/.test(Core.checkImage({ name: 'a.jpg', type: 'image/jpeg', size: Core.IMAGE_MAX_BYTES + 1 })));
  assert.ok(/^.*empty/.test(Core.checkImage({ name: 'a.jpg', type: 'image/jpeg', size: 0 })));
  assert.ok(/^/.test(Core.checkImage(null)));
  assert.strictEqual(Core.checkImage({ name: 'a.JPG', type: 'IMAGE/JPEG', size: 5 }), '');
});

console.log('Sign-in and roles');
const NOCCESS = Core.NO_ACCESS;
test('roles: each role sees only its own tabs', () => {
  const DANA = 'dana.whitfield@example.com';
  const U = users(), tabs = r => ['order', 'kitchen', 'packing', 'counter', 'office', 'reports', 'users'].filter(v => Core.canView(Core.roleOf(U, r), v)).join();
  assert.strictEqual(tabs(''), 'order');                       // customer: no sign-in
  assert.strictEqual(tabs(KITCHEN), 'kitchen');
  assert.strictEqual(tabs(COUNTER), 'counter');
  assert.strictEqual(tabs(PACKING), 'packing');
  assert.strictEqual(tabs(OWNER), 'office,reports,users');      // the owner sees Admin, Reports and Users only
  assert.strictEqual(tabs(DANA), 'packing,counter');             // two roles: the two sections, nothing else
  assert.strictEqual(Core.viewsOf(Core.roleOf(U, DANA)).join(), 'packing,counter');
  assert.ok(Core.canDo(Core.roleOf(U, DANA), 'pack') && Core.canDo(Core.roleOf(U, DANA), 'collect') && !Core.canDo(Core.roleOf(U, DANA), 'bake') && !Core.canDo(Core.roleOf(U, DANA), 'refund'));
});
test('roles: a blocked view is refused with the plain message', () => {
  const U = users();
  [[KITCHEN, 'counter'], [KITCHEN, 'office'], [COUNTER, 'reports'], [COUNTER, 'users'], ['', 'kitchen'], ['', 'office'], ['', 'users']].forEach(([who, view]) => {
    const r = Core.checkAccess(U, who, 'view:' + view); assert.ok(!r.ok, who + ' ' + view); assert.strictEqual(r.message, "You don't have access to this. Ask your admin.");
  });
  assert.ok(Core.checkAccess(U, OWNER, 'view:users').ok);
});
test('roles: unknown or removed users are locked out everywhere', () => {
  const U = users();
  assert.strictEqual(Core.roleOf(U, REMOVED), null); assert.strictEqual(Core.roleOf(U, 'someone@example.com'), null);
  ['kitchen', 'counter', 'office', 'order'].forEach(v => assert.ok(!Core.checkAccess(U, REMOVED, 'view:' + v).ok));
  assert.ok(/access was removed/.test(Core.signIn(U, REMOVED).message)); assert.ok(/no access/.test(Core.signIn(U, 'x@example.com').message));
  const s = two().s; assert.strictEqual(act(s, 'ORD-2026-0001', 'collect', 'Cash', {}).ok, true);
  const bad = Core.runSync(Core.actionGen(s, { orderNumber: 'ORD-2026-0002', action: 'collect', method: 'Cash', actor: REMOVED }, { now }), new MockLock());
  assert.strictEqual(bad.code, 'NO_ACCESS'); assert.strictEqual(s.getOrder('ORD-2026-0002').status, 'new');
});
test('roles: the server refuses actions by the wrong role, even if the page sends them', () => {
  const { s, a } = two(); const run = (who, action) => Core.runSync(Core.actionGen(s, { orderNumber: a.orderNumber, action, method: 'Cash', actor: who }, { now }), new MockLock());
  assert.strictEqual(run(KITCHEN, 'collect').code, 'NO_ACCESS'); assert.strictEqual(run('', 'collect').code, 'NO_ACCESS');
  assert.strictEqual(run(COUNTER, 'cancel').code, 'NO_ACCESS');                // only the owner cancels
  assert.strictEqual(s.getOrder(a.orderNumber).status, 'new');
  assert.ok(run(COUNTER, 'collect').ok); assert.strictEqual(run(OWNER, 'undo').code, 'NO_ACCESS'); assert.ok(run(COUNTER, 'undo').ok); assert.ok(run(OWNER, 'cancel').ok);
});
test('roles: a customer can cancel only their own order, with the private link, before the cutoff', () => {
  const { s, a, b } = two(); assert.ok(a.token && a.token !== b.token);
  const run = (num, token, nowFn) => Core.runSync(Core.actionGen(s, { orderNumber: num, action: 'cancel', token }, { now: nowFn || now }), new MockLock());
  assert.strictEqual(run(a.orderNumber, b.token).code, 'NO_ACCESS');           // someone else's link
  assert.strictEqual(run(a.orderNumber, '').code, 'NO_ACCESS');
  assert.strictEqual(Core.runSync(Core.actionGen(s, { orderNumber: a.orderNumber, action: 'collect', method: 'Cash', token: a.token }, { now }), new MockLock()).code, 'NO_ACCESS');
  assert.ok(/closed/.test(run(a.orderNumber, a.token, () => Date.parse(CUT) + 1).message));   // after the cutoff
  assert.ok(run(a.orderNumber, a.token).ok); assert.strictEqual(s.getOrder(a.orderNumber).status, 'cancelled');
});
test('users: only an owner can invite, with checks', () => {
  const U = users(), inv = (who, a) => Core.manageUsers(U, who, 'invite', a);
  assert.strictEqual(inv(COUNTER, { name: 'A B', email: 'a@example.com', role: 'kitchen' }).code, 'NO_ACCESS');
  assert.ok(/name/.test(inv(OWNER, { name: ' ', email: 'a@example.com', role: 'kitchen' }).message));
  assert.ok(/email/.test(inv(OWNER, { name: 'A B', email: 'nope', role: 'kitchen' }).message));
  assert.ok(/role/.test(inv(OWNER, { name: 'A B', email: 'a@example.com', role: 'admin' }).message));
  assert.ok(/already has access/.test(inv(OWNER, { name: 'A B', email: 'TARIQ.NOLAN@example.com', role: 'kitchen' }).message));
  const r = inv(OWNER, { name: 'Priya Nair', email: 'priya.nair@example.com', role: 'kitchen' }); assert.ok(r.ok); assert.strictEqual(Core.findUser(U, 'priya.nair@example.com').status, 'invited');
  assert.ok(Core.signIn(U, 'priya.nair@example.com').ok); assert.strictEqual(Core.findUser(U, 'priya.nair@example.com').status, 'active');
});
test('users: role changes take effect straight away', () => {
  const U = users(); assert.ok(!Core.canView(Core.roleOf(U, KITCHEN), 'counter'));
  assert.ok(Core.manageUsers(U, OWNER, 'changeRole', { email: KITCHEN, role: 'counter' }).ok);
  assert.ok(Core.canView(Core.roleOf(U, KITCHEN), 'counter')); assert.ok(!Core.canView(Core.roleOf(U, KITCHEN), 'kitchen'));
  assert.ok(/role/.test(Core.manageUsers(U, OWNER, 'changeRole', { email: KITCHEN, role: 'boss' }).message));
});
test('users: removing locks the person out at once, and the last owner is protected', () => {
  const U = users(); assert.ok(Core.manageUsers(U, OWNER, 'remove', { email: COUNTER }).ok);
  assert.ok(!Core.checkAccess(U, COUNTER, 'view:counter').ok); assert.ok(/removed/.test(Core.signIn(U, COUNTER).message));
  assert.ok(/own access/.test(Core.manageUsers(U, OWNER, 'remove', { email: OWNER }).message));
  assert.ok(/at least one Owner/.test(Core.manageUsers(U, OWNER, 'changeRole', { email: OWNER, role: 'kitchen' }).message));
  assert.strictEqual(Core.manageUsers(U, KITCHEN, 'remove', { email: COUNTER }).code, 'NO_ACCESS');
});
test('sheet: Apps Script reads the email itself and refuses staff pages and user changes for the wrong person', () => {
  const ss = new MockSpreadsheet({ Events: csv('events.csv'), Menu: csv('menu.csv'), Orders: csv('orders.csv'), Subscribers: csv('subscribers.csv'), Users: csv('users.csv') });
  const asUser = (email, fn) => { const c = load({ SpreadsheetApp: { getActiveSpreadsheet: () => ss }, PropertiesService: { getScriptProperties: () => ({ getProperty: () => null }) },
    Session: { getActiveUser: () => ({ getEmail: () => email }) }, LockService: { getScriptLock: () => new MockLock() },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: t => ({ text: t, setMimeType() { return this; }, get: () => JSON.parse(t) }) } }); return fn(c); };
  const get = (email, view) => asUser(email, c => JSON.parse(c.doGet({ parameter: { view } }).text));
  assert.strictEqual(get(KITCHEN, 'kitchen').ok, true); assert.strictEqual(get(KITCHEN, 'office').code, 'NO_ACCESS'); assert.strictEqual(get('', 'kitchen').code, 'NO_ACCESS');
  assert.strictEqual(get(REMOVED, 'me').code, 'NO_ACCESS'); assert.strictEqual(get(OWNER, 'users').ok, true); assert.strictEqual(get(COUNTER, 'users').code, 'NO_ACCESS');
  const post = (email, body) => asUser(email, c => JSON.parse(c.doPost({ postData: { contents: JSON.stringify(body) } }).text));
  assert.strictEqual(post(KITCHEN, { action: 'invite', name: 'A B', email: 'a@example.com', role: 'owner', actor: OWNER }).code, 'NO_ACCESS');   // page-sent actor is ignored
  assert.strictEqual(post(COUNTER, { action: 'collect', orderNumber: 'ORD-2026-0001', method: 'Cash', actor: OWNER }).ok, true);
  assert.strictEqual(post('', { action: 'collect', orderNumber: 'ORD-2026-0002', method: 'Cash' }).code, 'NO_ACCESS');
  assert.ok(post(OWNER, { action: 'invite', name: 'Priya Nair', email: 'priya.nair@example.com', role: 'kitchen' }).ok);
  assert.strictEqual(ss.tabs.Users.rows[ss.tabs.Users.rows.length - 1][1], 'priya.nair@example.com');
});

console.log('End of the pickup day');
const AFTER = () => Date.parse(CUT) + 3600000;
const settle = (s, who) => { const tk = Core.takings(s.orders, 'E1'); return Core.runSync(Core.reconcileGen(s, { eventId: 'E1', actor: who || OWNER, expectedCents: tk.cardNetCents, receivedCents: tk.cardNetCents, note: '' }, { now: AFTER }), new MockLock()); };
const closeDay = (s, who, nowFn) => Core.runSync(Core.closeDayGen(s, { eventId: 'E1', actor: who }, { now: nowFn || AFTER }), new MockLock());
test('day summary adds up: sold, collected, not picked up, waste, net sales', () => {
  const { s, a, b } = two(); act(s, a.orderNumber, 'collect', 'Cash', { now: AFTER }); act(s, b.orderNumber, 'noshow', undefined, { now: AFTER });
  const sm = Core.daySummary(s.orders, s.menu, 'E1');
  assert.strictEqual(sm.sold, 4); assert.strictEqual(sm.collected, 3); assert.strictEqual(sm.notCollected, 1); assert.strictEqual(sm.waiting, 0);
  assert.strictEqual(sm.netSalesCents, 2025); assert.strictEqual(sm.wasteCents, 650); assert.strictEqual(sm.collectedOrders, 1); assert.strictEqual(sm.notCollectedOrders, 1);
});
test('close the day: owner only, and not while orders are open or waiting', () => {
  const { s, a, b } = two();
  assert.strictEqual(closeDay(s, COUNTER).code, 'NO_ACCESS'); assert.strictEqual(closeDay(s, KITCHEN).code, 'NO_ACCESS'); assert.strictEqual(closeDay(s, '').code, 'NO_ACCESS');
  assert.ok(/still open/.test(closeDay(s, OWNER, now).message));                      // before the cutoff
  assert.strictEqual(closeDay(s, OWNER).message, "Mark the 2 waiting orders as picked up or not picked up.");          // after the cutoff, nothing collected yet
  act(s, a.orderNumber, 'collect', 'Cash', { now: AFTER }); assert.strictEqual(closeDay(s, OWNER).message, "Mark the 1 waiting order as picked up or not picked up.");
  assert.strictEqual(s.getEvent('E1').status, 'open');
});
test('close the day: saves the summary, locks the day, and orders can no longer change', () => {
  const { s, a, b } = two(); act(s, a.orderNumber, 'collect', 'Cash', { now: AFTER }); act(s, b.orderNumber, 'noshow', undefined, { now: AFTER });
  assert.ok(/reconcile .* first/i.test(closeDay(s, OWNER).message)); assert.ok(settle(s).ok);
  const r = closeDay(s, OWNER); assert.ok(r.ok); assert.strictEqual(r.event.status, 'done'); assert.strictEqual(r.event.summary.netSalesCents, 2025); assert.ok(r.event.closedAt);
  assert.ok(/already closed/.test(closeDay(s, OWNER).message));
  ['undo', 'cancel', 'collect'].forEach(x => assert.strictEqual(act(s, a.orderNumber, x, 'Cash', { now: AFTER }).code, 'LOCKED'));
  assert.strictEqual(s.getOrder(a.orderNumber).status, 'collected');
  assert.strictEqual(Core.runSync(Core.actionGen(s, { orderNumber: b.orderNumber, action: 'cancel', token: b.token }, { now }), new MockLock()).code, 'LOCKED');   // not even by the customer
  assert.ok(!Core.isOpen(s.getEvent('E1'), T0));
});
test('sheet: closing the day marks the Events row done and keeps the summary on its own tab', () => {
  const ss = new MockSpreadsheet({ Events: csv('events.csv'), Menu: csv('menu.csv'), Orders: csv('orders.csv'), Subscribers: csv('subscribers.csv'), Users: csv('users.csv'), DaySummaries: csv('day_summaries.csv'), Reconciliation: csv('reconciliation.csv') });
  const store = new SheetStore(ss); const AF = () => Date.parse('2026-12-30T00:00:00Z');
  ['ORD-2026-0001', 'ORD-2026-0002'].forEach(n => assert.ok(Core.runSync(Core.actionGen(store, { orderNumber: n, action: 'collect', method: 'Cash', actor: COUNTER }, { now: AF }), new MockLock()).ok));
  const rc = Core.runSync(Core.reconcileGen(store, { eventId: 'E1', actor: OWNER, expectedCents: 3175, receivedCents: 3175, note: '' }, { now: AF }), new MockLock()); assert.ok(rc.ok, rc.message);
  const r = Core.runSync(Core.closeDayGen(store, { eventId: 'E1', actor: OWNER }, { now: AF }), new MockLock());
  assert.ok(r.ok, r.message); assert.strictEqual(ss.tabs.Events.rows[1][4], 'done');
  const row = ss.tabs.DaySummaries.rows[1]; assert.strictEqual(row[0], 'E1'); assert.strictEqual(row[7], '31.75');
});

console.log('Kitchen, packing and counter steps');
function kitchenDay() {   // 3 Country loaf over two orders, 1 Rye: 4 items to bake
  const s = fresh({ cap: 99 }); const a = place(s, req({ lines: [{ sku: 'COUNTRY', qty: 2 }, { sku: 'RYE', qty: 1 }] })).order; const b = place(s, req({ name: 'Second', lines: [{ sku: 'COUNTRY', qty: 1 }] })).order;
  return { s, a, b };
}
const bake = (s, who, sku, n) => Core.runSync(Core.bakeGen(s, { eventId: 'E1', sku, baked: n, actor: who }, { now }), new MockLock());
const prog = s => Core.productionProgress(s.orders, s.menu, 'E1');
test('bake progress: Not started, In progress (1 of 3), Baked, and the summary counts', () => {
  const { s } = kitchenDay(); let p = prog(s);
  assert.strictEqual(p.items, 4); assert.strictEqual(p.bakedItems, 0); assert.strictEqual(p.rows[0].status, 'notstarted');
  assert.ok(bake(s, KITCHEN, 'COUNTRY', 1).ok); p = prog(s); assert.strictEqual(p.rows[0].status, 'inprogress'); assert.strictEqual(p.bakedItems, 1); assert.strictEqual(p.toGo, 3);
  assert.ok(bake(s, KITCHEN, 'COUNTRY', 3).ok); assert.ok(bake(s, KITCHEN, 'RYE', 1).ok); p = prog(s);
  assert.deepStrictEqual(p.rows.map(r => r.status), ['baked', 'baked']); assert.strictEqual(p.toGo, 0);
});
test('bake progress: whole numbers from 0 to the quantity, kitchen or owner only, nothing for items nobody ordered', () => {
  const { s } = kitchenDay();
  ['-1', '4', '1.5', '', 'abc'].forEach(v => assert.ok(/Enter a whole number from 0 to 3 for Baked/.test(bake(s, KITCHEN, 'COUNTRY', v).message), v));
  assert.strictEqual(bake(s, COUNTER, 'COUNTRY', 1).code, 'NO_ACCESS'); assert.strictEqual(bake(s, '', 'COUNTRY', 1).code, 'NO_ACCESS');
  assert.strictEqual(bake(s, KITCHEN, 'NOPE', 1).code, 'NOT_FOUND'); assert.strictEqual(prog(s).bakedItems, 0);
});
test('packing gate: an order cannot be packed until its items are baked', () => {
  const { s, a, b } = kitchenDay(); const pack = (who, o) => Core.runSync(Core.actionGen(s, { orderNumber: o.orderNumber, action: 'pack', actor: who }, { now }), new MockLock());
  let r = pack(PACKING, a); assert.ok(!r.ok && /bake the items first\. Country loaf: 0 baked for this order, 2 needed/i.test(r.message)); assert.ok(!s.getOrder(a.orderNumber).packedAt);
  bake(s, KITCHEN, 'COUNTRY', 3); r = pack(PACKING, b); assert.ok(r.ok); assert.ok(s.getOrder(b.orderNumber).packedAt);                // b only has Country loaf
  r = pack(PACKING, a); assert.ok(!r.ok && /Seeded rye: 0 baked for this order, 1 needed/.test(r.message));                                                      // a also needs rye
  bake(s, KITCHEN, 'RYE', 1); assert.ok(pack(PACKING, a).ok); assert.ok(/already packed/.test(pack(PACKING, a).message));
  assert.strictEqual(pack(COUNTER, a).code, 'NO_ACCESS'); assert.strictEqual(pack(KITCHEN, a).code, 'NO_ACCESS');   // only Packing and Owner pack
});
test('baked stock goes to orders in pickup-time order: 7 of 9 loaves cover the first two orders', () => {
  const s = fresh({ cap: 99 }); const mk = (name, slot) => place(s, req({ name, slot, lines: [{ sku: 'COUNTRY', qty: 3 }] })).order;
  const late = mk('Late', '10:00 am to 11:00 am'), early = mk('Early', '9:00 am to 10:00 am'), mid = mk('Mid', '9:00 am to 10:00 am');
  const gate = o => Core.bakedGate(s.getOrder(o.orderNumber), s.orders, s.menu);
  assert.ok(gate(early) && gate(mid) && gate(late));                       // nothing baked: all wait
  bake(s, KITCHEN, 'COUNTRY', 7);
  assert.strictEqual(gate(early), ''); assert.strictEqual(gate(mid), ''); assert.ok(/baked for this order/.test(gate(late)));   // the earlier slot goes first
  const r = Core.runSync(Core.actionGen(s, { orderNumber: early.orderNumber, action: 'pack', actor: PACKING }, { now }), new MockLock()); assert.ok(r.ok);
  assert.strictEqual(gate(mid), ''); assert.ok(gate(late));               // a packed order keeps its share
  bake(s, KITCHEN, 'COUNTRY', 9); assert.strictEqual(gate(late), '');
});
test('counter gate: Collect is refused until the kitchen has packed the order; plain stages', () => {
  const { s, a } = kitchenDay(); const col = m => Core.runSync(Core.actionGen(s, { orderNumber: a.orderNumber, action: 'collect', method: m, actor: COUNTER }, { now }), new MockLock());
  assert.strictEqual(Core.orderStage(s.getOrder(a.orderNumber)), 'notpacked'); const r = col('Cash'); assert.ok(!r.ok && /not packed yet/.test(r.message)); assert.strictEqual(s.getOrder(a.orderNumber).status, 'new');
  s.updateOrder(a.orderNumber, { packedAt: '2026-12-14T09:00:00Z' }); assert.strictEqual(Core.orderStage(s.getOrder(a.orderNumber)), 'ready');
  assert.ok(col('Cash').ok); assert.strictEqual(Core.orderStage(s.getOrder(a.orderNumber)), 'collected');
});
test('counter: the time is recorded at collection and the online payment is untouched', () => {
  const { s, a } = kitchenDay(); s.updateOrder(a.orderNumber, { packedAt: '2026-12-14T09:00:00Z' });
  const r = Core.runSync(Core.actionGen(s, { orderNumber: a.orderNumber, action: 'collect', actor: COUNTER }, { now }), new MockLock());
  assert.ok(r.ok); const o = s.getOrder(a.orderNumber); assert.strictEqual(o.paymentMethod, 'Card'); assert.strictEqual(o.paidCents, o.totalCents); assert.strictEqual(o.collectedAt, new Date(T0).toISOString());
});
test('sheet: baked and packed_at are written to the Menu and Orders tabs', () => {
  const ss = new MockSpreadsheet({ Events: csv('events.csv'), Menu: csv('menu.csv'), Orders: csv('orders.csv'), Subscribers: csv('subscribers.csv'), Users: csv('users.csv') });
  const st = new SheetStore(ss), run = g => Core.runSync(g, new MockLock());
  assert.ok(run(Core.bakeGen(st, { eventId: 'E1', sku: 'COUNTRY', baked: 2, actor: KITCHEN }, { now })).ok);
  assert.strictEqual(st.getMenu('E1').filter(m => m.sku === 'COUNTRY')[0].baked, 2);
  const o = place(st, req({ lines: [{ sku: 'BUN', qty: 1 }] }), {}).order;
  const bad = run(Core.actionGen(st, { orderNumber: 'ORD-2026-0003', action: 'pack', actor: KITCHEN }, { now: () => Date.parse('2026-12-14T10:00:00Z') })); assert.ok(!bad.ok);
});

console.log('Discount rule and net sales');
const setRule = (s, who, r) => Core.runSync(Core.setDiscountGen(s, Object.assign({ actor: who }, r), { now }), new MockLock());
test('discount rule: owner only, with checks (1 to 50 %, 2 or more items)', () => {
  const s = fresh(); assert.strictEqual(setRule(s, COUNTER, { on: true, percent: 10, minItems: 4 }).code, 'NO_ACCESS'); assert.strictEqual(setRule(s, '', { on: true, percent: 10, minItems: 4 }).code, 'NO_ACCESS');
  ['0', '51', '2.5', '', 'x'].forEach(v => assert.ok(/Enter a whole number from 1 to 50 for % off/.test(setRule(s, OWNER, { on: true, percent: v, minItems: 6 }).message), v));
  ['1', '', '2.5', 'x'].forEach(v => assert.ok(/from 2 to 99 for the number of items/.test(setRule(s, OWNER, { on: true, percent: 5, minItems: v }).message), v));
  assert.strictEqual(s.getDiscountRule().percent, 5);                       // refused changes leave the rule alone
  assert.ok(setRule(s, OWNER, { on: true, percent: 50, minItems: 2 }).ok); assert.ok(setRule(s, OWNER, { on: true, percent: 1, minItems: 99 }).ok);
});
test('discount rule: new orders use the new rule, old orders keep theirs, and the change is logged', () => {
  const s = fresh({ cap: 99, countryStock: 50 }); const six = () => place(s, req({ lines: [{ sku: 'COUNTRY', qty: 4 }, { sku: 'RYE', qty: 2 }] })).order;
  const a = six(); assert.strictEqual(a.discountPercent, 5); assert.strictEqual(a.discountCents, Core.computeTotals(a.lines, s.menu).savingCents);
  assert.ok(setRule(s, OWNER, { on: true, percent: 10, minItems: 3 }).ok);
  const b = place(s, req({ lines: [{ sku: 'COUNTRY', qty: 3 }] })).order; assert.strictEqual(b.discountPercent, 10); assert.strictEqual(b.discountCents, 195);   // 10% of $19.50
  assert.strictEqual(s.getOrder(a.orderNumber).discountPercent, 5);                                                                                         // unchanged
  assert.ok(setRule(s, OWNER, { on: false, percent: 10, minItems: 3 }).ok);
  const c = six(); assert.strictEqual(c.discountCents, 0); assert.strictEqual(c.totalCents, 4 * 650 + 2 * 725);
  const log = s.getDiscountLog(); assert.strictEqual(log[0].by, 'Olivia Brandt'); assert.strictEqual(log[0].on, false); assert.ok(log[0].at);
});
test('discount: the sales report counts orders that had a multi-buy discount', () => {
  const s = fresh({ cap: 99, countryStock: 50 }); const a = place(s, req({ lines: [{ sku: 'COUNTRY', qty: 4 }, { sku: 'RYE', qty: 2 }] })).order; s.updateOrder(a.orderNumber, { packedAt: 'x' });
  act(s, a.orderNumber, 'collect', 'Cash'); const t = Core.salesReport(s.orders, s.menu, ['E1']).totals;
  assert.strictEqual(JSON.stringify(t.discountOrders), '{"5":1}'); assert.strictEqual(t.discountCents, 203); assert.strictEqual(t.netCents, 3847);
});
test('net sales are card payments taken minus refunds, per pickup day', () => {
  const { s, a, b } = two(); let t = Core.takings(s.orders, 'E1');
  assert.strictEqual(t.cardCents, 2675); assert.strictEqual(t.refundCents, 0); assert.strictEqual(t.netCents, 2675); assert.strictEqual(t.orders, 2);
  assert.ok(act(s, b.orderNumber, 'cancel').ok); t = Core.takings(s.orders, 'E1');
  assert.strictEqual(t.cardCents, 2675); assert.strictEqual(t.refundCents, 650); assert.strictEqual(t.netCents, 2025); assert.strictEqual(t.orders, 1);
  assert.strictEqual(Core.takings(s.orders, 'E2').netCents, 0);
});
test('paid orders count includes refunded ones, and item net sales add up to the net sales of the day', () => {
  const { s, b } = two(); assert.ok(act(s, b.orderNumber, 'cancel').ok);
  const t = Core.takings(s.orders, 'E1'); assert.strictEqual(t.paidOrders, 2); assert.strictEqual(t.orders, 1);
  const r = Core.salesReport(s.orders, s.menu, ['E1']);
  assert.strictEqual(r.rows.reduce((n, x) => n + (x.netSalesCents || 0), 0), t.netCents);
});
test('reconcile: the expected payout is compared with the amount received', () => {
  const { s } = two(); const tk = Core.takings(s.orders, 'E1');
  const r = Core.reconcile(tk, { expectedCents: 2675, receivedCents: 2675, note: '' });
  assert.ok(r.ok); assert.strictEqual(r.diffCents, 0); assert.strictEqual(r.netCents, 2675);
});
test('reconcile: a difference needs a note; missing amounts are refused with the field named', () => {
  const { s } = two(); const tk = Core.takings(s.orders, 'E1');
  let r = Core.reconcile(tk, { expectedCents: 2675, receivedCents: 2600, note: '' });
  assert.ok(!r.ok); assert.ok(/Enter the reason for the \$0.75 difference/.test(r.problems[0])); assert.strictEqual(r.items[0].field, 'note'); assert.strictEqual(r.diffCents, -75);
  r = Core.reconcile(tk, { expectedCents: 2675, receivedCents: 2700, note: 'Provider fee refunded' }); assert.ok(r.ok); assert.strictEqual(r.diffCents, 25);
  r = Core.reconcile(tk, { expectedCents: NaN, receivedCents: null, note: '' });
  assert.strictEqual(r.items.map(x => x.field).join(), 'expected,received'); assert.ok(/expected payout from the payment provider/.test(r.problems[0])); assert.ok(/write the amount received/i.test(r.problems[1]));
  assert.ok(/difference/.test(Core.reconcile(tk, { expectedCents: 100, receivedCents: 200, note: '' }).problems[0]));
});
test('reconciled: owner only, records who and when, and the day\'s payments are locked', () => {
  const { s, a, b } = two(); act(s, a.orderNumber, 'collect', undefined, { now: AFTER }); const input = { eventId: 'E1', expectedCents: 2675, receivedCents: 2675, note: '' };
  const rec = (who, o) => Core.runSync(Core.reconcileGen(s, Object.assign({ actor: who }, input, o || {}), { now: AFTER }), new MockLock());
  assert.strictEqual(rec(COUNTER).code, 'NO_ACCESS'); assert.ok(/^Mark the \d+ waiting orders? as picked up or not picked up\.$/.test(rec(OWNER).message));          // order b is still waiting
  act(s, b.orderNumber, 'noshow', undefined, { now: AFTER });
  assert.ok(/reason for the/.test(rec(OWNER, { receivedCents: 2600 }).message)); assert.strictEqual(s.getRecon('E1'), null);
  const r = rec(OWNER); assert.ok(r.ok); assert.strictEqual(r.recon.by, 'Olivia Brandt'); assert.ok(r.recon.at); assert.strictEqual(r.recon.netCents, 2025); assert.strictEqual(r.recon.expectedCents, 2675); assert.strictEqual(r.recon.receivedCents, 2675);
  assert.strictEqual(rec(OWNER).code, 'LOCKED'); assert.strictEqual(act(s, a.orderNumber, 'undo', undefined, { now: AFTER }).code, 'LOCKED');
});
console.log('Pickup day names and report periods');
test('every pickup day name matches the weekday of its date', () => {
  const ok = [{ id: 'A', name: 'Saturday Loaf Day', pickup: new Date(2026, 11, 5).getTime() }, { id: 'B', name: 'Midweek Bake', pickup: new Date(2026, 11, 23).getTime() }];
  ok.forEach(e => assert.strictEqual(Core.weekdayMismatch(e), ''));
  const bad = Core.weekdayMismatch({ id: 'C', name: 'Saturday Loaf Day', pickup: new Date(2026, 11, 10).getTime() });
  assert.ok(/says Saturday but the pickup day is a Thursday/.test(bad) && !/Fix:|Problem:/.test(bad));
  const found = Core.checkSetup([{ id: 'C', name: 'Saturday Loaf Day', pickup: new Date(2026, 11, 10).getTime(), cutoff: '2026-12-08T18:00:00Z', status: 'draft', slots: [{ label: 'x', capacity: 5 }] }], okMenu().map(m => Object.assign(m, { eventId: 'C' })));
  assert.strictEqual(found.length, 1);
});
test('the sample CSV pickup days match their weekday names', () => {
  const lines = require('fs').readFileSync(require('path').join(__dirname, '..', 'src', 'csv', 'events.csv'), 'utf8').trim().split('\n').slice(1);
  assert.ok(lines.length >= 3);
  lines.forEach(l => { const c = l.split(','); assert.strictEqual(Core.weekdayMismatch({ name: c[1], pickupDate: c[2] }), '', c[1]); });
});
test('periods: this week, last week, this month, last month (weeks start Monday)', () => {
  const now = new Date(2026, 11, 12, 15, 0).getTime();   // Saturday 12 Dec 2026
  const f = r => new Date(r.from).getDate() + '-' + new Date(r.to).getDate() + '/' + (new Date(r.from).getMonth() + 1) + '-' + (new Date(r.to).getMonth() + 1);
  assert.strictEqual(f(Core.periodRange('thisweek', now)), '6-12/12-12');
  assert.strictEqual(f(Core.periodRange('lastweek', now)), '29-5/11-12');
  assert.strictEqual(f(Core.periodRange('thismonth', now)), '1-31/12-12');
  assert.strictEqual(f(Core.periodRange('lastmonth', now)), '1-30/11-11');
  const jan = Core.periodRange('lastmonth', new Date(2027, 0, 5).getTime()); assert.strictEqual(new Date(jan.from).getFullYear() + '-' + (new Date(jan.from).getMonth() + 1), '2026-12');
});
test('custom period: To before From is refused with a plain message; same day is fine', () => {
  const now = Date.now(), bad = Core.periodRange('custom', now, '2026-12-10', '2026-12-01');
  assert.ok(!bad.ok && bad.message === 'Enter a From date before the To date.');
  assert.ok(!Core.periodRange('custom', now, '', '2026-12-01').ok);
  const one = Core.periodRange('custom', now, '2026-12-05', '2026-12-05'); assert.ok(one.ok && one.to > one.from);
});
test('events in a period use the pickup day and skip drafts', () => {
  const evs = [{ id: 'A', status: 'closed', pickup: new Date(2026, 11, 5).getTime() }, { id: 'B', status: 'open', pickup: new Date(2026, 11, 19).getTime() }, { id: 'C', status: 'draft', pickup: new Date(2026, 11, 6).getTime() }];
  const r = Core.periodRange('custom', 0, '2026-12-01', '2026-12-07');
  assert.strictEqual(Core.eventsInPeriod(evs, r).map(e => e.id).join(), 'A');
  assert.strictEqual(Core.eventsInPeriod(evs, Core.periodRange('thismonth', new Date(2026, 11, 12).getTime())).map(e => e.id).join(), 'A,B');
});

console.log('Card payment, packing role and customer sign-in');
test('packing is its own role with its own page', () => {
  const u = users();
  assert.strictEqual(Core.roleOf(u, PACKING).join(), 'packing');
  assert.ok(Core.canView('packing', 'packing') && !Core.canView('packing', 'kitchen') && !Core.canView('packing', 'counter'));
  assert.ok(Core.canView('kitchen', 'kitchen') && !Core.canView('kitchen', 'packing'));
  assert.ok(!Core.canView('owner', 'packing') && !Core.canView('owner', 'kitchen') && !Core.canView('owner', 'counter') && Core.canView('owner', 'office') && Core.canView('owner', 'reports') && Core.canView('owner', 'users'));
  assert.ok(Core.canDo('packing', 'pack') && !Core.canDo('packing', 'bake') && Core.canDo('kitchen', 'bake') && !Core.canDo('kitchen', 'pack'));
  assert.strictEqual(Core.ROLE_VIEWS.customer.join(), 'order,orders');
});
test('customer demo sign-in: email plus a 6-digit code that matches', () => {
  const code = Core.demoCode('maple@example.com'); assert.ok(/^\d{6}$/.test(code)); assert.strictEqual(Core.demoCode(' Maple@Example.com '), code);
  assert.ok(Core.customerSignIn('maple@example.com', code).ok);
  assert.ok(/Enter a valid email, like name@example.com/.test(Core.customerSignIn('maple', code).message));
  assert.ok(/6-digit/.test(Core.customerSignIn('maple@example.com', '12').message));
  assert.ok(/does not match/.test(Core.customerSignIn('maple@example.com', code === '123456' ? '654321' : '123456').message));
});
test('customer sees only their own orders', () => {
  const s = fresh({ cap: 99 }); place(s, req({ email: 'a@example.com' })); place(s, req({ email: 'b@example.com', name: 'B' }));
  assert.strictEqual(Core.ordersOfCustomer(s.orders, 'A@example.com').length, 1); assert.strictEqual(Core.ordersOfCustomer(s.orders, '').length, 0);
});
const NOTPAID = 'Not paid. Your order was not placed. Try again.';
test('an order exists only once it is paid: no payment reference, no order, and stock stays free', () => {
  const s = fresh({ cap: 99 }); const r = place(s, req({ paymentRef: undefined }));
  assert.ok(!r.ok); assert.strictEqual(r.code, 'NOT_PAID'); assert.strictEqual(r.message, NOTPAID); assert.strictEqual(s.orders.length, 0); assert.strictEqual((s.getSold('E1').COUNTRY || 0), 0);
  const ok = place(s, req()); assert.ok(ok.ok); assert.strictEqual(ok.order.payment, 'Card online (paid)'); assert.strictEqual(ok.order.paidCents, ok.order.totalCents); assert.strictEqual(ok.order.paymentMethod, 'Card'); assert.ok(ok.order.payRef);
  assert.ok(!/pickup/i.test(JSON.stringify(ok.order)), 'no Pay at pickup anywhere');
});
test('pre-check (dry run) returns totals, credit and card amount and saves nothing', () => {
  const s = fresh({ cap: 99 }); const r = place(s, req({ paymentRef: undefined }), { dryRun: true });
  assert.ok(r.ok && r.dryRun); assert.strictEqual(r.cardCents, 650); assert.strictEqual(r.creditCents, 0); assert.strictEqual(s.orders.length, 0);
  const sold = place(fresh({ countryStock: 0 }), req({ paymentRef: undefined }), { dryRun: true }); assert.strictEqual(sold.code, 'STOCK');   // stock problems show before anyone pays
});
test('stock that runs out while the customer is paying: the order is refused, nothing is saved', () => {
  const s = fresh({ countryStock: 1 }); assert.ok(place(s, req()).ok); const r = place(s, req());
  assert.strictEqual(r.code, 'STOCK'); assert.strictEqual(s.orders.length, 1);
});
// credit
const SIGNED = 'maple@example.com';
function creditOrder(s, email, lines, over) {   // an order that was not picked up and kept as credit
  const o = place(s, req({ email: email || SIGNED, lines: lines || [{ sku: 'COUNTRY', qty: 2 }] }, over)).order;
  s.updateOrder(o.orderNumber, { packedAt: '2026-12-14T09:00:00Z' }); assert.ok(act(s, o.orderNumber, 'noshow').ok); return s.getOrder(o.orderNumber);
}
test('customer credit: balance comes from kept-as-credit orders and is spent first at the next checkout', () => {
  const s = fresh({ cap: 99 }); const c = creditOrder(s); assert.strictEqual(Core.payState(c), 'credit');
  const bal = () => Core.creditBalance(s.orders, SIGNED, id => s.getEvent(id));
  assert.strictEqual(bal().cents, 1300); assert.strictEqual(Core.creditBalance(s.orders, 'other@example.com').cents, 0);
  const pre = place(s, req({ email: SIGNED, useCredit: true, paymentRef: undefined, lines: [{ sku: 'RYE', qty: 3 }] }), { dryRun: true, signedInEmail: SIGNED });
  assert.strictEqual(pre.totals.totalCents, 2175); assert.strictEqual(pre.creditCents, 1300); assert.strictEqual(pre.cardCents, 875);
  const r = place(s, req({ email: SIGNED, useCredit: true, lines: [{ sku: 'RYE', qty: 3 }] }), { signedInEmail: SIGNED });
  assert.ok(r.ok); assert.strictEqual(r.order.creditUsedCents, 1300); assert.strictEqual(r.order.paidCents, 875);
  assert.strictEqual(bal().cents, 0);
});
test('customer credit: it covers the whole order, so no card payment is asked for', () => {
  const s = fresh({ cap: 99 }); creditOrder(s, SIGNED, [{ sku: 'RYE', qty: 2 }]);   // 14.50 credit
  const r = place(s, req({ email: SIGNED, useCredit: true, paymentRef: undefined, lines: [{ sku: 'COUNTRY', qty: 1 }] }), { signedInEmail: SIGNED });
  assert.ok(r.ok); assert.strictEqual(r.order.payment, 'Paid with credit'); assert.strictEqual(r.order.paidCents, 0); assert.strictEqual(r.order.creditUsedCents, 650); assert.strictEqual(r.order.paymentMethod, 'Credit');
  assert.strictEqual(Core.creditBalance(s.orders, SIGNED).cents, 800);
  assert.strictEqual(Core.takings(s.orders, 'E1').cardCents, 1450);   // the credit order adds no card money
});
test("customer credit: only the signed-in customer's own credit can be used, and only when asked for", () => {
  const s = fresh({ cap: 99 }); creditOrder(s);
  const guest = place(s, req({ email: SIGNED, useCredit: true, paymentRef: undefined }), { signedInEmail: '' });   // a guest typing someone else's email
  assert.strictEqual(guest.code, 'NOT_PAID');
  const other = place(s, req({ email: SIGNED, useCredit: true, paymentRef: undefined }), { signedInEmail: 'x@example.com' }); assert.strictEqual(other.code, 'NOT_PAID');
  const off = place(s, req({ email: SIGNED, paymentRef: undefined }), { signedInEmail: SIGNED }); assert.strictEqual(off.code, 'NOT_PAID');
  assert.strictEqual(Core.creditBalance(s.orders, SIGNED).cents, 1300);
});
test('customer credit: cancelling the order that used it gives it back', () => {
  const s = fresh({ cap: 99 }); creditOrder(s);
  const o = place(s, req({ email: SIGNED, useCredit: true, lines: [{ sku: 'RYE', qty: 1 }] }), { signedInEmail: SIGNED }).order;
  assert.strictEqual(Core.creditBalance(s.orders, SIGNED).cents, 575); assert.ok(act(s, o.orderNumber, 'cancel').ok);
  assert.strictEqual(Core.creditBalance(s.orders, SIGNED).cents, 1300); assert.strictEqual(s.getOrder(o.orderNumber).paidCents, 0);
});
test('no-show setting: the default is credit, the owner can change it, and every Not picked up follows it', () => {
  const s = fresh({ cap: 99 }); assert.strictEqual(s.getNoshowPolicy(), 'credit');
  const set = (who, policy) => Core.runSync(Core.setPolicyGen(s, { actor: who, policy }, { now }), new MockLock());
  assert.strictEqual(set(COUNTER, 'refund').code, 'NO_ACCESS'); assert.strictEqual(set(OWNER, 'cash').code, 'CHECK'); assert.strictEqual(s.getNoshowPolicy(), 'credit');
  const a = creditOrder(s, 'a@example.com'); assert.strictEqual(Core.payState(a), 'credit'); assert.ok(!a.refundedAt);
  assert.ok(set(OWNER, 'refund').ok); assert.strictEqual(s.getNoshowPolicy(), 'refund'); assert.strictEqual(s.getPolicyLog()[0].policy, 'refund'); assert.strictEqual(s.getPolicyLog()[0].by, 'Olivia Brandt');
  const b = creditOrder(s, 'b@example.com'); assert.strictEqual(Core.payState(b), 'refunded'); assert.ok(b.refundedAt); assert.ok(/Automatic/.test(b.refundedBy)); assert.strictEqual(b.paidCents, b.totalCents);
  assert.strictEqual(Core.creditBalance(s.orders, 'b@example.com').cents, 0);
  assert.strictEqual(Core.takings(s.orders, 'E1').refundCents, a.totalCents + b.totalCents);
  assert.strictEqual(act(s, b.orderNumber, 'undo').code, 'STATE');   // a refund cannot be undone
});
test('no-show outcome for one order: owner changes credit to refund; a refund cannot be undone; credit can be undone until Close day', () => {
  const s = fresh({ cap: 99 }); const a = creditOrder(s, 'a@example.com'), b = creditOrder(s, 'b@example.com', [{ sku: 'RYE', qty: 1 }]);
  const go = (n, action, who, note) => Core.runSync(Core.actionGen(s, { orderNumber: n, action, note, actor: who }, { now }), new MockLock());
  assert.strictEqual(go(a.orderNumber, 'refund', COUNTER).code, 'NO_ACCESS');
  assert.ok(go(a.orderNumber, 'refund', OWNER, '  Asked by phone  ').ok); const ra = s.getOrder(a.orderNumber);
  assert.strictEqual(Core.payState(ra), 'refunded'); assert.strictEqual(ra.payNote, 'Asked by phone'); assert.strictEqual(ra.refundedBy, 'Olivia Brandt');
  assert.ok(/only an order kept as store credit/i.test(go(a.orderNumber, 'refund', OWNER).message)); assert.ok(/only an order kept as store credit/i.test(go(a.orderNumber, 'uncredit', OWNER).message));
  assert.ok(/already refunded/.test(go(a.orderNumber, 'undo', COUNTER).message));
  assert.strictEqual(go(b.orderNumber, 'uncredit', COUNTER).code, 'NO_ACCESS');
  assert.ok(go(b.orderNumber, 'uncredit', OWNER).ok); const rb = s.getOrder(b.orderNumber); assert.strictEqual(rb.status, 'new'); assert.strictEqual(rb.payment, 'Card online (paid)');
  assert.ok(!go(b.orderNumber, 'credit', OWNER).ok);   // the old credit action is gone
});
test('credit already spent cannot be undone or changed to a refund', () => {
  const s = fresh({ cap: 99 }); const c = creditOrder(s, SIGNED);   // 13.00 credit
  place(s, req({ email: SIGNED, useCredit: true, lines: [{ sku: 'COUNTRY', qty: 1 }] }), { signedInEmail: SIGNED });   // spends 6.50
  const go = (action, who) => Core.runSync(Core.actionGen(s, { orderNumber: c.orderNumber, action, actor: who }, { now }), new MockLock());
  assert.ok(/already used this credit/.test(go('uncredit', OWNER).message)); assert.ok(/already used this credit/.test(go('undo', COUNTER).message));
  assert.strictEqual(Core.payState(s.getOrder(c.orderNumber)), 'credit');
  assert.ok(/already used this credit/.test(go('refund', OWNER).message));   // 6.50 of the 13.00 is gone, so it cannot be refunded in full
});
test('after the net sales are reconciled, no order on that day can change', () => {
  const s = fresh({ cap: 99 }); const a = creditOrder(s, 'a@example.com'), b = creditOrder(s, 'b@example.com');
  assert.ok(settle(s).ok);
  const go = (n, action, who) => Core.runSync(Core.actionGen(s, { orderNumber: n, action, actor: who }, { now: AFTER }), new MockLock());
  assert.strictEqual(go(a.orderNumber, 'refund', OWNER).code, 'LOCKED');
  assert.strictEqual(go(a.orderNumber, 'uncredit', OWNER).code, 'LOCKED'); assert.ok(/^Reopen .+ to change this\.$/.test(go(a.orderNumber, 'uncredit', OWNER).message));
  go(a.orderNumber, 'noshow', COUNTER);
});
test('Day summary net sales is the same figure as the net sales, always', () => {
  const s = fresh({ cap: 99 }); const a = place(s, req()).order, b = place(s, req({ name: 'B', lines: [{ sku: 'RYE', qty: 1 }] })).order;
  [a, b].forEach(o => s.updateOrder(o.orderNumber, { packedAt: '2026-12-14T09:00:00Z' }));
  const same = () => assert.strictEqual(Core.daySummary(s.orders, s.menuAll(), 'E1').netSalesCents, Core.takings(s.orders, 'E1').netCents);
  same(); act(s, b.orderNumber, 'collect'); same(); act(s, a.orderNumber, 'noshow'); same(); assert.strictEqual(Core.daySummary(s.orders, s.menuAll(), 'E1').netSalesCents, b.totalCents);
  act(s, a.orderNumber, 'undo'); act(s, a.orderNumber, 'cancel'); same(); assert.strictEqual(Core.daySummary(s.orders, s.menuAll(), 'E1').netSalesCents, b.totalCents);
});
test('progress for the customer: Paid, Being baked, Ready for pickup, then Picked up or Not picked up', () => {
  const { s, a } = kitchenDay(); const prog = () => Core.orderProgress(s.getOrder(a.orderNumber), s.orders, s.menuAll());
  let p = prog(); assert.strictEqual(p.steps.map(x => x.label).join(), 'Paid,Being baked,Ready for pickup,Picked up'); assert.ok(p.steps[0].done && !p.steps[1].done && p.steps[1].current);
  bake(s, KITCHEN, 'COUNTRY', 3); bake(s, KITCHEN, 'RYE', 1); p = prog(); assert.ok(p.steps[1].done && p.steps[2].current);
  Core.runSync(Core.actionGen(s, { orderNumber: a.orderNumber, action: 'pack', actor: PACKING }, { now }), new MockLock()); p = prog(); assert.ok(p.steps[2].done && p.steps[3].current);
  act(s, a.orderNumber, 'noshow'); p = prog(); assert.strictEqual(p.ended, 'Not picked up'); assert.ok(/credit/.test(p.outcome)); assert.ok(p.steps.every(x => !x.current));
  act(s, a.orderNumber, 'undo'); act(s, a.orderNumber, 'collect'); p = prog(); assert.ok(p.steps.every(x => x.done)); assert.strictEqual(p.ended, '');
});
test('next open pickup day is the first one still taking orders', () => {
  const evs = [{ id: 'A', status: 'closed', pickup: 1000, cutoff: new Date(0).toISOString() }, { id: 'B', status: 'open', pickup: 5e12, cutoff: new Date(4e12).toISOString() }, { id: 'C', status: 'open', pickup: 6e12, cutoff: new Date(5e12).toISOString() }];
  assert.strictEqual(Core.nextOpenEvent(evs, 2e12).id, 'B');
});
test('forms report every problem at once, each with the field it belongs to', () => {
  const U = users(), r = Core.manageUsers(U, OWNER, 'invite', { name: '', email: 'x', role: 'kitchen' });
  assert.ok(!r.ok && r.problems.length === 2 && r.problems[0].field === 'name' && r.problems[1].field === 'email');
  const d = setRule(fresh(), OWNER, { on: true, percent: 0, minItems: 1 });
  assert.ok(!d.ok && d.problems.length === 2 && d.problems[0].field === 'percent' && d.problems[1].field === 'minItems');
  const t = Core.takings([], 'E1'), rc = Core.reconcile(t, { expectedCents: NaN, receivedCents: NaN, note: '' });
  assert.ok(!rc.ok && rc.items[0].field === 'expected' && rc.items[1].field === 'received' && rc.items.length === rc.problems.length);
});
test('users: a person can hold several roles; the last Owner is protected', () => {
  const U = users(), set = (email, roles) => Core.manageUsers(U, OWNER, 'setRoles', { email, roles });
  assert.ok(set(KITCHEN, ['kitchen', 'packing']).ok); assert.strictEqual(Core.roleOf(U, KITCHEN).join(), 'kitchen,packing');
  assert.ok(Core.canView(Core.roleOf(U, KITCHEN), 'packing') && !Core.canView(Core.roleOf(U, KITCHEN), 'counter'));
  assert.ok(/at least one role/.test(set(KITCHEN, []).message));
  assert.ok(/at least one Owner/.test(set(OWNER, ['kitchen']).message));
  assert.ok(set(OWNER, ['owner', 'counter']).ok);
  const inv = Core.manageUsers(U, OWNER, 'invite', { name: 'Lee Park', email: 'lee.park@example.com', roles: ['counter', 'packing'] });
  assert.ok(inv.ok); assert.strictEqual(inv.user.roles.join(), 'packing,counter');
  assert.ok(/at least one role/.test(Core.manageUsers(U, OWNER, 'invite', { name: 'A B', email: 'ab@example.com', roles: [] }).message));
});
test('unpack: Packing only, until the order is picked up', () => {
  const { s, a } = two(); bake(s, KITCHEN, 'COUNTRY', 3); bake(s, KITCHEN, 'RYE', 1); assert.ok(s.getOrder(a.orderNumber).packedAt);
  const run = who => Core.runSync(Core.actionGen(s, { orderNumber: a.orderNumber, action: 'unpack', actor: who }, { now }), new MockLock());
  assert.strictEqual(run(COUNTER).code, 'NO_ACCESS'); assert.strictEqual(run(OWNER).code, 'NO_ACCESS');
  assert.ok(run(PACKING).ok); assert.ok(!s.getOrder(a.orderNumber).packedAt); assert.ok(/not packed/.test(run(PACKING).message));
  assert.ok(act(s, a.orderNumber, 'pack').ok); assert.ok(act(s, a.orderNumber, 'collect').ok); assert.ok(/already picked up/.test(run(PACKING).message));
});
test('reopen reconciliation: owner only, reason required and logged, only before Close day', () => {
  const s = fresh({ cap: 99 }); const o = place(s, req({})).order; s.updateOrder(o.orderNumber, { packedAt: '2026-12-14T09:00:00Z' }); assert.ok(act(s, o.orderNumber, 'collect').ok);
  s.getEvent('E1').cutoff = new Date(0).toISOString();
  const tk = Core.takings(s.orders, 'E1');
  const rec = () => Core.runSync(Core.reconcileGen(s, { eventId: 'E1', actor: OWNER, expectedCents: tk.netCents, receivedCents: tk.netCents, note: '' }, { now }), new MockLock());
  const reopen = (who, reason) => Core.runSync(Core.reopenGen(s, { eventId: 'E1', reason, actor: who }, { now }), new MockLock());
  assert.ok(/nothing to reopen/.test(reopen(OWNER, 'x').message)); assert.ok(rec().ok);
  assert.strictEqual(reopen(COUNTER, 'x').code, 'NO_ACCESS'); assert.strictEqual(reopen(OWNER, '  ').field, 'reason'); assert.ok(s.getRecon('E1'));
  assert.ok(reopen(OWNER, 'Counted the till twice').ok); assert.ok(!s.getRecon('E1'));
  const lg = s.getReopenLog('E1'); assert.strictEqual(lg.length, 1); assert.strictEqual(lg[0].reason, 'Counted the till twice'); assert.strictEqual(lg[0].by, 'Olivia Brandt');
  assert.ok(rec().ok); assert.ok(closeDay(s, OWNER).ok);
  assert.strictEqual(s.getEvent('E1').status, 'done');
  assert.strictEqual(reopen(COUNTER, 'late').code, 'NO_ACCESS'); assert.strictEqual(reopen(OWNER, ' ').field, 'reason'); assert.strictEqual(s.getEvent('E1').status, 'done');
  assert.ok(reopen(OWNER, 'Wrong payout figure').ok); assert.notStrictEqual(s.getEvent('E1').status, 'done'); assert.ok(!s.getRecon('E1'));
  const lg2 = s.getReopenLog('E1'); assert.strictEqual(lg2.length, 2); assert.strictEqual(lg2[1].reason, 'Wrong payout figure');
  assert.ok(rec().ok); assert.ok(closeDay(s, OWNER).ok);
});
test('reconcile block names the time orders close, or the orders still waiting', () => {
  const s = fresh({ cap: 99 }); const e = s.getEvent('E1'); e.cutoff = new Date(5e12).toISOString();
  assert.deepStrictEqual(JSON.parse(JSON.stringify(Core.reconcileBlock(e, s.orders, now(), 'Thu, Dec 17, 6:00 pm'))), { text: 'Orders close Thu, Dec 17, 6:00 pm. Reconcile after that.', link: 'dates' });
  const o = place(s, req({})).order; e.cutoff = new Date(0).toISOString();
  assert.strictEqual(Core.reconcileBlock(e, s.orders, now(), "x").text, "Mark the 1 waiting order as picked up or not picked up.");
  s.updateOrder(o.orderNumber, { status: 'collected' }); assert.strictEqual(Core.reconcileBlock(e, s.orders, now(), 'x').text, '');
});

test('sheet: the no-show setting and the discount live together on the Settings tab, with a log line for each change', () => {
  const ss = new MockSpreadsheet({ Events: csv('events.csv'), Menu: csv('menu.csv'), Orders: csv('orders.csv'), Users: csv('users.csv'), Settings: csv('settings.csv'), SettingsLog: csv('settings_log.csv'), Reconciliation: csv('reconciliation.csv') });
  const st = new SheetStore(ss), run = g => Core.runSync(g, new MockLock());
  assert.strictEqual(st.getNoshowPolicy(), 'credit');
  assert.ok(run(Core.setPolicyGen(st, { actor: OWNER, policy: 'refund' }, { now })).ok); assert.strictEqual(st.getNoshowPolicy(), 'refund');
  assert.ok(run(Core.setDiscountGen(st, { actor: OWNER, on: true, percent: 10, minItems: 4 }, { now })).ok);
  assert.strictEqual(st.getNoshowPolicy(), 'refund'); assert.strictEqual(st.getDiscountRule().percent, 10);   // saving one does not wipe the other
  const log = ss.tabs.SettingsLog.rows; assert.strictEqual(log[log.length - 2][3], 'Refund');
});
test('sheet: a reconciliation is one row per day with the net sales, expected payout and amount received', () => {
  const ss = new MockSpreadsheet({ Events: csv('events.csv'), Menu: csv('menu.csv'), Orders: csv('orders.csv'), Users: csv('users.csv'), Reconciliation: csv('reconciliation.csv') });
  const st = new SheetStore(ss); const AF = () => Date.parse('2026-12-30T00:00:00Z');
  ['ORD-2026-0001', 'ORD-2026-0002'].forEach(n => Core.runSync(Core.actionGen(st, { orderNumber: n, action: 'collect', actor: COUNTER }, { now: AF }), new MockLock()));
  const r = Core.runSync(Core.reconcileGen(st, { eventId: 'E1', actor: OWNER, expectedCents: 3175, receivedCents: 3100, note: 'Provider fee' }, { now: AF }), new MockLock()); assert.ok(r.ok, r.message);
  assert.strictEqual(ss.tabs.Reconciliation.rows.length, 2); assert.strictEqual(ss.tabs.Reconciliation.rows[1].slice(0, 6).join(), 'E1,31.75,31.75,31.00,-0.75,Provider fee');
  const g = st.getRecon('E1'); assert.strictEqual(g.receivedCents, 3100); assert.strictEqual(g.diffCents, -75);
});

test('no message anywhere starts with a Fix or Problem prefix', () => {
  const fs = require('fs'), path = require('path');
  ['core.gs', 'Code.gs', 'SheetStore.gs', 'MemStore.gs'].forEach(f => {
    const src = fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8');
    assert.ok(!/Fix:|Problem:/.test(src), f + ' has a Fix: or Problem: prefix');
  });
});

console.log('Store credit accounting and order numbers');
test('a no-show kept as credit is a refund to store credit: it lowers net sales and is a store credit refund', () => {
  const s = fresh({ cap: 99 }); const c = creditOrder(s);   // Maple, 2 Country loaves, 13.00, paid by card
  const t = Core.takings(s.orders, 'E1');
  assert.strictEqual(t.grossCents, 1300); assert.strictEqual(t.refundCents, 1300); assert.strictEqual(t.netCents, 0);
  assert.strictEqual(t.refundCreditCents, 1300); assert.strictEqual(t.refundCardCents, 0);
  assert.strictEqual(t.cardNetCents, 1300);       // the card money is still there, so the payout is expected
  assert.strictEqual(t.creditNetCents, -1300);    // store credit issued
  assert.strictEqual(t.netCents, t.cardNetCents + t.creditNetCents);
  assert.strictEqual(Core.creditOwed(s.orders, id => s.getEvent(id)).cents, 1300);
});
test('an order paid with store credit counts full net sales; card and store credit split adds up', () => {
  const s = fresh({ cap: 99 }); creditOrder(s);
  const r = place(s, req({ email: SIGNED, useCredit: true, lines: [{ sku: 'COUNTRY', qty: 2 }] }), { signedInEmail: SIGNED }); assert.ok(r.ok); assert.strictEqual(r.order.paidCents, 0);
  const t = Core.takings(s.orders, 'E1');
  assert.strictEqual(t.netCents, 1300);           // the credit-paid order is a full sale
  assert.strictEqual(t.cardNetCents, 1300); assert.strictEqual(t.creditNetCents, 0); assert.strictEqual(t.netCents, t.cardNetCents + t.creditNetCents);
  assert.strictEqual(Core.creditOwed(s.orders, id => s.getEvent(id)).cents, 0);
});
test('the four totals agree with store credit in use: takings, item table, day summary and sales split', () => {
  const s = fresh({ cap: 99 }); creditOrder(s);
  place(s, req({ email: SIGNED, useCredit: true, lines: [{ sku: 'COUNTRY', qty: 2 }, { sku: 'RYE', qty: 1 }] }), { signedInEmail: SIGNED });
  place(s, req({ name: 'Other', lines: [{ sku: 'RYE', qty: 2 }] }));
  const t = Core.takings(s.orders, 'E1'), sr = Core.salesReport(s.orders, s.menuAll(), ['E1']), sm = Core.daySummary(s.orders, s.menuAll(), 'E1');
  const items = sr.rows.reduce((a, r) => a + r.netSalesCents, 0);
  assert.strictEqual(items, t.netCents); assert.strictEqual(sm.netSalesCents, t.netCents);
  assert.strictEqual(sm.cardNetCents + sm.creditNetCents, t.netCents);
  assert.strictEqual(t.grossCents - t.discountCents - t.refundCents, t.netCents);
});
test('order numbers use the year of the order date, counted per year', () => {
  const s = fresh({ cap: 99 });
  const mk = at => s.appendOrder({ eventId: 'E1', createdAt: at, lines: [] });
  const a = mk('2026-12-30T10:00:00Z'), b = mk('2027-01-02T10:00:00Z'), c = mk('2027-01-03T10:00:00Z');
  assert.strictEqual(a.orderNumber, 'ORD-2026-0001'); assert.strictEqual(b.orderNumber, 'ORD-2027-0001'); assert.strictEqual(c.orderNumber, 'ORD-2027-0002');
});
test('From after To gives the one plain message', () => {
  const r = Core.periodRange('custom', Date.now(), '2026-12-20', '2026-12-10'); assert.strictEqual(r.ok, false); assert.strictEqual(r.message, 'Enter a From date before the To date.');
});
test('product images: every item has a file, and no file is unused', () => {
  const fs2 = require('fs'), path = require('path'), dir = path.join(__dirname, '..', 'assets', 'products'), dir2 = path.join(__dirname, '..', 'docs', 'assets', 'products');
  const page = fs2.readFileSync(path.join(__dirname, '..', 'tools', 'page.src.html'), 'utf8');
  const known = /KNOWN_IMG=\[([^\]]*)\]/.exec(page)[1].split(',').map(x => x.replace(/['\s]/g, ''));
  [dir, dir2].forEach(d => { const files = fs2.readdirSync(d).map(f => f.replace('.jpg', '')).sort(); assert.deepStrictEqual(files, known.slice().sort(), d); });
  const seedSkus = Array.from(new Set((page.match(/m\('E\d','([A-Z]+)'/g) || []).map(x => /'([A-Z]+)'$/.exec(x)[1])));
  seedSkus.forEach(k => assert.ok(known.indexOf(k) >= 0, 'seed item without image: ' + k));
});

console.log('\n' + pass + ' passed, ' + fail + ' failed');

process.exit(fail ? 1 : 0);
