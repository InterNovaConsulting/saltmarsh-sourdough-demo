/**
 * Saltmarsh Sourdough (invented demo bakery).
 * Core rules: money, stock, cut-off, validation, and the order handler.
 * Plain JavaScript with no Google calls, so the same file runs in Apps Script,
 * in the demo page and in the Node tests.
 */
var Core = (function () {
  var LOW_STOCK_AT = 3;
  var BUNDLE_MIN_ITEMS = 6;      // 6 or more items in one order
  var BUNDLE_PERCENT = 5;        // 5 percent off, rounded half up to the cent
  var MAX_NOTES = 300;
  var MAX_NAME = 80;

  /* ---------- money (always whole cents, never floats) ---------- */
  function toCents(value) {
    if (typeof value === 'number') {
      return isFinite(value) && value >= 0 ? Math.round(value * 100) : NaN;
    }
    var s = String(value == null ? '' : value).trim().replace(/^\$/, '');
    if (!/^\d+(\.\d{1,2})?$/.test(s)) return NaN;
    var parts = s.split('.');
    var frac = ((parts[1] || '') + '00').slice(0, 2);
    return parseInt(parts[0], 10) * 100 + parseInt(frac, 10);
  }
  function formatCents(c) {
    var sign = c < 0 ? '-' : '';
    c = Math.abs(c);
    var d = Math.floor(c / 100), r = c % 100;
    return sign + '$' + d + '.' + (r < 10 ? '0' : '') + r;
  }
  function percentOf(cents, pct) {          // round half up, integers only
    return Math.floor((cents * pct + 50) / 100);
  }

  /* ---------- stock and cut-off ---------- */
  function stockLeft(stock, sold) { return Math.max(0, (stock | 0) - (sold | 0)); }
  function itemStatus(left) {
    if (left <= 0) return { key: 'soldout', label: 'Sold out' };
    if (left <= LOW_STOCK_AT) return { key: 'low', label: 'Only ' + left + ' left' };
    return { key: 'available', label: 'Available' };
  }
  function toMs(t) {
    if (t instanceof Date) return t.getTime();
    if (typeof t === 'number') return t;
    return Date.parse(t);
  }
  function isOpen(event, nowMs) {
    if (!event || String(event.status).toLowerCase() !== 'open') return false;
    var c = toMs(event.cutoff);
    if (isNaN(c)) return false;            // a bad date closes the event, never opens it
    return nowMs < c;                       // at the exact cut-off it is closed
  }

  /* ---------- totals ---------- */
  /** The multi-buy discount rule. The owner sets it in Back office; new orders use whatever is set at the time. */
  var DEFAULT_DISCOUNT = { on: true, percent: BUNDLE_PERCENT, minItems: BUNDLE_MIN_ITEMS };
  function computeTotals(lines, menu, rule) {
    rule = rule || DEFAULT_DISCOUNT;
    var bySku = {}, i;
    for (i = 0; i < menu.length; i++) bySku[menu[i].sku] = menu[i];
    var subtotal = 0, units = 0, out = [];
    for (i = 0; i < lines.length; i++) {
      var m = bySku[lines[i].sku];
      var q = lines[i].qty | 0;
      if (!m || q < 1) continue;
      var lineTotal = m.priceCents * q;
      subtotal += lineTotal; units += q;
      out.push({ sku: m.sku, name: m.name, qty: q, unitCents: m.priceCents, lineCents: lineTotal });
    }
    var saving = rule.on && units >= rule.minItems ? percentOf(subtotal, rule.percent) : 0;
    return { lines: out, units: units, subtotalCents: subtotal, savingCents: saving, totalCents: subtotal - saving,
      discountPercent: saving ? rule.percent : 0, discountMinItems: rule.minItems, ruleOn: !!rule.on, rulePercent: rule.percent };
  }

  /* ---------- checks that need no stock data ---------- */
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  function checkForm(req, event, menu) {
    var errs = [];
    var name = String(req.name || '').trim();
    if (!name) errs.push({ field: 'name', message: 'Fix: add your name so we can find your order at pickup.' });
    else if (name.length > MAX_NAME) errs.push({ field: 'name', message: 'Fix: shorten your name to ' + MAX_NAME + ' letters or fewer.' });
    var email = String(req.email || '').trim();
    if (!email) errs.push({ field: 'email', message: 'Fix: add your email so we can send your order number.' });
    else if (!EMAIL_RE.test(email)) errs.push({ field: 'email', message: 'Fix: check your email. It should look like name@example.com.' });
    var slots = (event && event.slots) || [];
    var slotOk = false;
    for (var i = 0; i < slots.length; i++) if (slots[i].label === req.slot) slotOk = true;
    if (!req.slot) errs.push({ field: 'slot', message: 'Fix: choose a pickup time.' });
    else if (!slotOk) errs.push({ field: 'slot', message: 'Fix: that pickup time is not on offer for this event. Choose another.' });
    if (String(req.notes || '').length > MAX_NOTES) errs.push({ field: 'notes', message: 'Fix: shorten your note to ' + MAX_NOTES + ' characters or fewer.' });
    var lines = req.lines || [], any = false, seen = {};
    for (var j = 0; j < lines.length; j++) {
      var l = lines[j], q = l.qty;
      if (q === 0 || q === undefined || q === null || q === '') continue;
      var m = null;
      for (var k = 0; k < menu.length; k++) if (menu[k].sku === l.sku) m = menu[k];
      if (!m) { errs.push({ field: 'items', message: 'Fix: one item in your basket is not on this event\'s menu. Remove it.' }); continue; }
      if (seen[l.sku]) { errs.push({ field: 'items', message: 'Fix: ' + m.name + ' appears twice. Combine it into one line.' }); continue; }
      seen[l.sku] = true;
      if (typeof q !== 'number' || q !== Math.floor(q) || q < 0) { errs.push({ field: 'items', sku: l.sku, message: 'Fix: use a whole number for ' + m.name + '.' }); continue; }
      if (q > m.maxPerOrder) { errs.push({ field: 'items', sku: l.sku, message: 'Fix: Max per order for ' + m.name + ' is ' + m.maxPerOrder + '. Lower the number.' }); continue; }
      any = true;
    }
    if (!any && !errs.some(function (e) { return e.field === 'items'; })) errs.push({ field: 'items', message: 'Fix: add at least one item to your basket.' });
    if (!req.ref || !/^[A-Za-z0-9_-]{8,64}$/.test(String(req.ref))) errs.push({ field: 'ref', message: 'Fix: refresh the page and try again (order reference missing).' });
    return errs;
  }

  /** Stops spreadsheet formulas sneaking in through names or notes. */
  function safeCell(v) {
    var s = String(v == null ? '' : v);
    return /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
  }

  function nextOrderNumber(count) {
    var n = String(count + 1);
    while (n.length < 4) n = '0' + n;
    return 'SM-' + n;
  }

  /* ---------- the order handler ----------
   * A generator: each "yield" is a point where another order could slip in.
   * Real run: runSync() drives it. Demo and tests: runInterleaved() mixes several.
   * store needs: getEvent(id), getMenu(id), getSold(id), getSlotCounts(id),
   *              findByRef(ref), appendOrder(order) -> saved order with number.
   */
  function* orderGen(store, req, opts) {
    opts = opts || {};
    var useLock = opts.useLock !== false;
    var nowMs = typeof opts.now === 'function' ? opts.now() : Date.now();

    if (!req || typeof req !== 'object') return { ok: false, code: 'BAD_REQUEST', message: 'Fix: the order did not arrive. Please try again.' };
    if (useLock) yield { op: 'lock', what: 'asks for the one-at-a-time lock' };

    yield { op: 'read', what: 'reads the event, menu and what is already sold' };
    var event = store.getEvent(req.eventId);
    if (!event) return { ok: false, code: 'UNKNOWN_EVENT', message: 'That pickup event could not be found. Fix: go back and choose an event.' };

    var dup = store.findByRef(req.ref);
    if (dup) return { ok: true, duplicate: true, order: dup };

    if (!isOpen(event, nowMs)) {
      return { ok: false, code: 'CLOSED', message: 'Ordering for ' + event.name + ' has closed. Fix: choose another pickup event.' };
    }
    var menu = store.getMenu(req.eventId);
    var sold = store.getSold(req.eventId);
    var slotCounts = store.getSlotCounts(req.eventId);

    var errs = checkForm(req, event, menu);
    if (errs.length) return { ok: false, code: 'VALIDATION', errors: errs, message: errs[0].message };

    var conflicts = [], lines = [];
    for (var i = 0; i < req.lines.length; i++) {
      var l = req.lines[i];
      if (!l.qty) continue;
      var m = menu.filter(function (x) { return x.sku === l.sku; })[0];
      var left = stockLeft(m.stock, sold[m.sku] || 0);
      if (l.qty > left) conflicts.push({ sku: m.sku, name: m.name, wanted: l.qty, left: left });
      lines.push({ sku: l.sku, qty: l.qty });
    }
    if (conflicts.length) {
      return { ok: false, code: 'STOCK', conflicts: conflicts, message: stockMessage(conflicts) };
    }
    var slot = event.slots.filter(function (s) { return s.label === req.slot; })[0];
    if (slot.capacity && (slotCounts[slot.label] || 0) >= slot.capacity) {
      return { ok: false, code: 'SLOT_FULL', slot: slot.label, message: 'The ' + slot.label + ' pickup time is now full. Fix: choose another time.' };
    }
    var totals = computeTotals(lines, menu, store.getDiscountRule ? store.getDiscountRule() : DEFAULT_DISCOUNT);

    yield { op: 'think', what: 'stock looks fine, getting ready to save' };

    yield { op: 'write', what: 'writes the order into the log' };
    var saved = store.appendOrder({
      ref: req.ref, eventId: req.eventId, createdAt: new Date(nowMs).toISOString(),
      name: safeCell(String(req.name).trim()), email: safeCell(String(req.email).trim()),
      slot: req.slot, notes: safeCell(String(req.notes || '').trim()),
      lines: lines, totalCents: totals.totalCents, discountCents: totals.savingCents, discountPercent: totals.discountPercent, discountMinItems: totals.discountMinItems,
      payment: req.pay === 'card' ? 'Card online (pending)' : 'Pay at pickup', status: 'new',
      token: opts.token || makeToken(req.ref)
    });
    return { ok: true, order: saved, totals: totals };
  }

  function stockMessage(conflicts) {
    var parts = conflicts.map(function (c) {
      return c.left === 0 ? c.name + ' has just sold out' : 'only ' + c.left + ' ' + c.name + ' left (you asked for ' + c.wanted + ')';
    });
    var gone = conflicts.some(function (c) { return c.left === 0; });
    return 'Sorry, ' + parts.join(' and ') + '. Fix: ' + (gone ? 'choose something else, or lower the other numbers' : 'lower the number') + ', then place your order again.';
  }

  /** Runs one order start to finish. lock = { waitLock(), releaseLock() } (Apps Script style). */
  function runSync(gen, lock) {
    var held = false;
    try {
      var r = gen.next();
      while (!r.done) {
        if (r.value && r.value.op === 'lock' && !held) {
          try { lock.waitLock(); held = true; }
          catch (e) { return { ok: false, code: 'BUSY', message: 'We are busy saving other orders. Fix: wait a moment and press Place order again.' }; }
        }
        r = gen.next();
      }
      return r.value;
    } finally { if (held) lock.releaseLock(); }
  }

  /** Mixes several orders one step at a time, like simultaneous visitors. */
  function runInterleaved(threads) {
    var holder = null, trace = [], round = 0, guard = 0;
    var ts = threads.map(function (t) { return { name: t.name, gen: t.gen, done: false, result: null, next: null, waitLogged: false }; });
    ts.forEach(function (t) { var r = t.gen.next(); if (r.done) { t.done = true; t.result = r.value; trace.push({ who: t.name, text: 'finished at once: ' + (t.result.ok ? 'saved' : t.result.code) }); } else t.next = r.value; });
    while (ts.some(function (t) { return !t.done; }) && guard++ < 1000) {
      round++;
      ts.forEach(function (t) {
        if (t.done) return;
        if (t.next && t.next.op === 'lock') {
          if (holder && holder !== t) { if (!t.waitLogged) { trace.push({ who: t.name, text: 'waits, the lock is busy' }); t.waitLogged = true; } return; }
          holder = t; trace.push({ who: t.name, text: 'got the lock' });
        } else if (t.next) trace.push({ who: t.name, text: t.next.what });
        var r = t.gen.next();
        if (r.done) {
          t.done = true; t.result = r.value;
          trace.push({ who: t.name, text: r.value.ok ? 'saved as ' + r.value.order.orderNumber : 'turned away (' + r.value.code + ')' });
          if (holder === t) { holder = null; trace.push({ who: t.name, text: 'let go of the lock' }); }
        } else t.next = r.value;
      });
    }
    return { results: ts.map(function (t) { return { name: t.name, result: t.result }; }), trace: trace };
  }


  /* ---------- pickup day work: lists, counter actions, reports, setup checks ---------- */
  var PAYMENT_METHODS = ['Cash', 'Card', 'Zelle', 'Venmo'];
  var RECON_METHODS = ['Cash', 'Zelle', 'Venmo', 'Card in person', 'Card online'];
  /** How an order is being paid: pickup, pending (card checkout open), paid (online), unpaid (checkout cancelled), refunded. Kept in the order's payment column. */
  function payState(o) {
    var p = String(o.payment || '');
    return p === 'Card online (paid)' ? 'paid' : p === 'Card online (pending)' ? 'pending' : p === 'Card online (not paid)' ? 'unpaid' : p === 'Card online (refunded)' ? 'refunded' : p === 'Card online (credit)' ? 'credit' : 'pickup';
  }
  function paidOnline(o) { return payState(o) === 'paid'; }
  /** Money received online and still held: paid, or kept as credit after a no-show. */
  function onlineHeld(o) { var k = payState(o); return k === 'paid' || k === 'credit'; }
  /** Demo checkout result. The customer proves it is their order with the private token. A real build gets this from the payment provider. */
  function* payOnlineGen(store, req, opts) {
    opts = opts || {};
    yield { op: 'lock', what: 'asks for the one-at-a-time lock' };
    var o = store.getOrder(req.orderNumber);
    if (!o) return { ok: false, code: 'NOT_FOUND', message: 'Fix: that order number was not found.' };
    if (!req.token || o.token !== req.token) return { ok: false, code: 'NO_ACCESS', message: NO_ACCESS };
    if (o.status !== 'new') return { ok: false, code: 'STATE', message: 'Fix: only an order still waiting to be collected can be paid for online.' };
    var st = payState(o);
    if (st === 'paid') return { ok: true, duplicate: true, order: o };
    var f;
    if (req.result === 'paid') f = { payment: 'Card online (paid)', paymentMethod: 'Card', paidCents: o.totalCents };
    else if (req.result === 'cancel') f = { payment: 'Card online (not paid)', paymentMethod: '', paidCents: 0 };
    else if (req.result === 'retry') f = { payment: 'Card online (pending)' };
    else if (req.result === 'pickup') f = { payment: 'Pay at pickup' };
    else return { ok: false, code: 'VALUE', message: 'Fix: that payment result is not known.' };
    yield { op: 'write', what: 'saves the payment result' };
    return { ok: true, order: store.updateOrder(req.orderNumber, f) };
  }
  /** Which takings row an order's money belongs in. Null when nothing was paid. */
  function takingKey(o) {
    if (!(o.paidCents > 0) || o.status === 'cancelled') return null;
    if (o.paymentMethod === 'Card') return onlineHeld(o) ? 'Card online' : 'Card in person';
    return o.paymentMethod;
  }
  /** Demo sign-in for customers: an email and a 6-digit code. The page shows the code as "Demo code". A real build emails it. */
  function demoCode(email) {
    var h = 7, str = String(email || '').trim().toLowerCase() + '|demo-code';
    for (var i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
    return String(100000 + (h % 900000));
  }
  function customerSignIn(email, code) {
    var e = String(email || '').trim();
    if (!EMAIL_RE.test(e)) return { ok: false, field: 'email', message: 'Fix: write your email like name@example.com.' };
    var c = String(code || '').trim();
    if (!/^\d{6}$/.test(c)) return { ok: false, field: 'code', message: 'Fix: write the 6-digit code.' };
    if (c !== demoCode(e)) return { ok: false, field: 'code', message: 'Fix: that code does not match. Use the Demo code shown on this page.' };
    return { ok: true, email: e.toLowerCase() };
  }
  function ordersOfCustomer(orders, email) {
    var e = String(email || '').trim().toLowerCase();
    return orders.filter(function (o) { return e && String(o.email).toLowerCase() === e; });
  }
  /** Steps a customer sees: Ordered, Paid (or Pay at pickup), Being baked, Packed, Ready to collect, Collected. */
  function orderProgress(o, orders, menu) {
    var gone = o.status === 'cancelled' || o.status === 'no-show', col = o.status === 'collected';
    var steps = [
      { key: 'ordered', label: 'Ordered', done: true },
      { key: 'paid', label: paidOnline(o) || col ? 'Paid' : 'Pay at pickup', done: paidOnline(o) || col },
      { key: 'baked', label: 'Being baked', done: col || !!o.packedAt || bakedGate(o, orders, menu) === '' },
      { key: 'packed', label: 'Packed', done: col || !!o.packedAt },
      { key: 'ready', label: 'Ready to collect', done: col || !!o.packedAt },
      { key: 'collected', label: 'Collected', done: col }
    ];
    var cur = -1; steps.forEach(function (x, i) { if (cur < 0 && !x.done && x.key !== 'paid') cur = i; });
    steps.forEach(function (x, i) { x.current = !gone && i === cur; });
    return { steps: steps, ended: gone ? (o.status === 'cancelled' ? 'Cancelled' : 'Not collected') : '' };
  }
  /** The next pickup day customers can still order for, else the next one coming, else the latest. */
  function nextOpenEvent(events, nowMs) {
    var live = events.filter(function (e) { return String(e.status).toLowerCase() !== 'draft'; }).sort(function (a, b) { return toMs(a.pickup != null ? a.pickup : a.pickupDate) - toMs(b.pickup != null ? b.pickup : b.pickupDate); });
    return live.filter(function (e) { return isOpen(e, nowMs); })[0] || live.filter(function (e) { return toMs(e.pickup != null ? e.pickup : e.pickupDate) >= nowMs - 86400000 && String(e.status).toLowerCase() !== 'done'; })[0] || live[live.length - 1] || null;
  }

  function ordersFor(orders, eventId) { return orders.filter(function (o) { return o.eventId === eventId; }); }
  function liveOrders(orders, eventId) { return ordersFor(orders, eventId).filter(function (o) { return o.status !== 'cancelled'; }); }

  /** What the kitchen bakes: total quantity of each item over all live orders. */
  function productionList(orders, menu, eventId) {
    var by = {};
    liveOrders(orders, eventId).forEach(function (o) { o.lines.forEach(function (l) { by[l.sku] = (by[l.sku] || 0) + l.qty; }); });
    return menu.filter(function (m) { return m.eventId === eventId && by[m.sku]; })
      .map(function (m) { return { sku: m.sku, name: m.name, qty: by[m.sku] }; });
  }

  /** What goes in each bag: one row per live order, in pickup time order. */
  function packingList(orders, menu, event) {
    var names = {};
    menu.forEach(function (m) { if (m.eventId === event.id) names[m.sku] = m.name; });
    var order = {};
    event.slots.forEach(function (s, i) { order[s.label] = i; });
    return liveOrders(orders, event.id).map(function (o) {
      return { slot: o.slot, orderNumber: o.orderNumber, name: o.name, notes: o.notes || '', status: o.status, totalCents: o.totalCents,
        items: o.lines.map(function (l) { return { name: names[l.sku] || l.sku, qty: l.qty }; }) };
    }).sort(function (a, b) {
      var d = (order[a.slot] == null ? 99 : order[a.slot]) - (order[b.slot] == null ? 99 : order[b.slot]);
      return d || (a.orderNumber < b.orderNumber ? -1 : 1);
    });
  }

  function pickupCounts(orders, eventId) {
    var r = { toCollect: 0, collected: 0, noshow: 0, dueCents: 0, takenCents: 0 };
    liveOrders(orders, eventId).forEach(function (o) {
      if (o.status === 'collected') { r.collected++; r.takenCents += o.paidCents || 0; }
      else if (o.status === 'no-show') r.noshow++;
      else { r.toCollect++; r.dueCents += o.totalCents; }
    });
    return r;
  }


  /* ---------- sign-in and roles ----------
   * Four roles. Customers have no account: they see the Order page and, through a private link
   * in their confirmation, their own order. Staff are people in the Users tab.
   * Every server call goes through checkAccess. The page is never trusted. */
  var ROLES = ['customer', 'kitchen', 'packing', 'counter', 'owner'];
  var STAFF_ROLES = ['kitchen', 'packing', 'counter', 'owner'];
  var ROLE_LABELS = { customer: 'Customer', kitchen: 'Kitchen', packing: 'Packing', counter: 'Counter', owner: 'Owner' };
  var ROLE_VIEWS = { customer: ['order', 'orders'], kitchen: ['kitchen'], packing: ['packing'], counter: ['counter'], owner: ['office', 'reports', 'users'] };
  var ACTION_ROLES = { collect: ['counter'], noshow: ['counter'], undo: ['counter'], cancel: ['owner'], refund: ['owner'], credit: ['owner'], closeday: ['owner'], discount: ['owner'], reconcile: ['owner'], bake: ['kitchen'], pack: ['packing'], unpack: ['packing'], uncredit: ['owner'], reopen: ['owner'] };
  var ROLE_INFO = {
    customer: { sees: 'Order, and My orders after signing in with an email and a code', does: 'Place an order, pay now by card or at pickup, follow and cancel their own orders.' },
    kitchen: { sees: 'Kitchen', does: 'See what to bake and record how much is baked.' },
    packing: { sees: 'Packing', does: 'See each order and mark it packed once its items are baked.' },
    counter: { sees: 'Counter', does: 'Hand over orders, take payment, mark not collected.' },
    owner: { sees: 'Back office, Reports, Users and access', does: 'Set prices, stock and pickup days, cancel orders, refund or keep as credit, reconcile, close the day, manage users.' }
  };
  var NO_ACCESS = "You don't have access to this. Ask your admin.";

  function makeToken(ref) {   // demo token. A real build uses Utilities.getUuid() so it cannot be guessed.
    var h = 5381, str = String(ref) + '|saltmarsh';
    for (var i = 0; i < str.length; i++) h = ((h * 33) ^ str.charCodeAt(i)) >>> 0;
    return 'p-' + h.toString(36) + String(ref).replace(/[^a-z0-9]/gi, '').slice(-6).toLowerCase();
  }
  function findUser(users, email) {
    var e = String(email || '').trim().toLowerCase();
    return (users || []).filter(function (u) { return String(u.email).toLowerCase() === e; })[0] || null;
  }
  /** A person's roles as a list. Old data with one `role` still works. */
  function userRoles(u) { return (u && (u.roles || (u.role ? [u.role] : []))).map(function (r) { return String(r).toLowerCase(); }); }
  /** Roles of whoever is asking. No email = a customer. Unknown or removed staff = null (blocked). A person with two roles gets both. */
  function roleOf(users, email) {
    if (!email) return ['customer'];
    var u = findUser(users, email);
    return u && u.status !== 'removed' ? userRoles(u) : null;
  }
  function canView(roles, view) { var list = roles == null ? [] : [].concat(roles); return list.some(function (r) { return (ROLE_VIEWS[r] || []).indexOf(view) > -1; }); }
  function canDo(roles, action) { var list = roles == null ? [] : [].concat(roles); return list.some(function (r) { return (ACTION_ROLES[action] || []).indexOf(r) > -1; }); }
  /** Views a person can open, in the order of ROLE_ORDER. */
  function viewsOf(roles) { var out = []; [].concat(roles || []).forEach(function (r) { (ROLE_VIEWS[r] || []).forEach(function (v) { if (out.indexOf(v) < 0) out.push(v); }); }); return out; }
  /** need = 'view:kitchen' or 'action:collect'. Returns {ok, role} or {ok:false, message}. */
  function checkAccess(users, email, need) {
    var role = roleOf(users, email), p = String(need).split(':');
    var ok = p[0] === 'view' ? canView(role, p[1]) : p[0] === 'action' ? canDo(role, p[1]) : false;
    return ok ? { ok: true, role: role } : { ok: false, role: role, message: NO_ACCESS };
  }
  /** Demo sign-in. Real staff use Google sign-in; the script then reads the signed-in email. */
  function signIn(users, email, nowMs) {
    var u = findUser(users, email);
    if (!u) return { ok: false, message: 'Fix: this email has no access. Ask your admin to invite you.' };
    if (u.status === 'removed') return { ok: false, message: 'Fix: your access was removed. Ask your admin.' };
    u.status = 'active'; u.lastActive = new Date(nowMs || Date.now()).toISOString();
    return { ok: true, user: u };
  }
  /** Roles from a.roles (list) or a.role (one). Returns a clean list, or null if empty or not known. */
  function cleanRoles(a) {
    var list = a.roles != null ? [].concat(a.roles) : a.role != null ? [a.role] : [];
    var out = [];
    for (var i = 0; i < list.length; i++) { var r = String(list[i]).toLowerCase(); if (STAFF_ROLES.indexOf(r) < 0) return null; if (out.indexOf(r) < 0) out.push(r); }
    return out.length ? STAFF_ROLES.filter(function (r) { return out.indexOf(r) > -1; }) : null;
  }
  function roleText(roles) { return [].concat(roles || []).map(function (r) { return ROLE_LABELS[r]; }).join(' and '); }
  var USER_EMAIL_RE = /^[^\s@,;]+@[^\s@,;]+\.[A-Za-z]{2,}$/;
  function activeOwners(users) { return users.filter(function (u) { return userRoles(u).indexOf('owner') > -1 && u.status !== 'removed'; }); }
  /** Owner-only user changes. op: invite | changeRole | remove. Changes the list in place. */
  function manageUsers(users, actorEmail, op, a) {
    var acc = checkAccess(users, actorEmail, 'view:users');
    if (!acc.ok) return { ok: false, code: 'NO_ACCESS', message: NO_ACCESS };
    a = a || {};
    var u;
    if (op === 'invite') {
      var name = String(a.name || '').trim(), email = String(a.email || '').trim(), probs = [], rl = cleanRoles(a);
      if (!name) probs.push({ field: 'name', message: 'Fix: add the name of the person you are inviting.' });
      if (!USER_EMAIL_RE.test(email)) probs.push({ field: 'email', message: 'Fix: write the email like name@example.com.' });
      if (!rl) probs.push({ field: 'role', message: 'Fix: choose at least one role: Kitchen, Packing, Counter or Owner.' });
      if (probs.length) return { ok: false, message: probs[0].message, field: probs[0].field, problems: probs };
      u = findUser(users, email);
      if (u && u.status !== 'removed') return { ok: false, field: 'email', message: 'Fix: ' + u.email + ' already has access. Use Change role instead.' };
      if (u) { u.name = safeCell(name); u.roles = rl; delete u.role; u.status = 'invited'; u.lastActive = ''; return { ok: true, user: u, message: 'Invite saved for ' + u.name + '.' }; }
      u = { name: safeCell(name), email: email, roles: rl, status: 'invited', lastActive: '' };
      users.push(u);
      return { ok: true, user: u, message: 'Invite saved for ' + u.name + '.' };
    }
    u = findUser(users, a.email);
    if (!u || u.status === 'removed') return { ok: false, message: 'Fix: that person was not found.' };
    var lastOwner = userRoles(u).indexOf('owner') > -1 && activeOwners(users).length < 2;
    if (op === 'changeRole' || op === 'setRoles') {
      var nr = cleanRoles(a);
      if (!nr) return { ok: false, field: 'role', message: 'Fix: choose at least one role: Kitchen, Packing, Counter or Owner.' };
      if (lastOwner && nr.indexOf('owner') < 0) return { ok: false, message: 'Fix: there must be at least one Owner. Make someone else an Owner first.' };
      u.roles = nr; delete u.role;
      return { ok: true, user: u, message: u.name + ' is now ' + roleText(u.roles) + '.' };
    }
    if (op === 'remove') {
      if (String(u.email).toLowerCase() === String(actorEmail).toLowerCase()) return { ok: false, message: 'Fix: you cannot remove your own access.' };
      if (lastOwner) return { ok: false, message: 'Fix: there must be at least one Owner.' };
      u.status = 'removed';
      return { ok: true, user: u, message: u.name + ' no longer has access.' };
    }
    return { ok: false, message: 'Fix: that change is not known.' };
  }
  /** Customer cancel from the private link: the token must match, and only before the cut-off. */
  function customerCancelOk(order, token, event, nowMs) {
    if (!order || !token || order.token !== token) return { ok: false, message: NO_ACCESS };
    if (nowMs >= toMs(event.cutoff)) return { ok: false, message: 'Fix: orders for this pickup day have closed. Please ask at the counter.' };
    return { ok: true };
  }


  /* ---------- kitchen progress ---------- */
  function bakeStatus(qty, baked) { return !(baked > 0) ? 'notstarted' : baked >= qty ? 'baked' : 'inprogress'; }
  /** To bake list with progress. baked lives on the menu item (Menu tab, column baked). */
  function productionProgress(orders, menu, eventId) {
    var rows = productionList(orders, menu, eventId).map(function (r) {
      var m = menu.filter(function (x) { return x.eventId === eventId && x.sku === r.sku; })[0], b = (m && m.baked) || 0;
      return { sku: r.sku, name: r.name, qty: r.qty, baked: b, status: bakeStatus(r.qty, b) };
    });
    var items = 0, done = 0;
    rows.forEach(function (r) { items += r.qty; done += Math.min(r.baked, r.qty); });
    return { rows: rows, items: items, bakedItems: done, toGo: items - done };
  }
  /** Is every item of this order baked? Returns '' or a plain Fix message. */
  function bakedGate(order, orders, menu) {
    var prog = productionProgress(orders, menu, order.eventId).rows, msg = '';
    order.lines.forEach(function (l) {
      var r = prog.filter(function (x) { return x.sku === l.sku; })[0];
      if (r && r.status !== 'baked' && !msg) msg = 'Fix: bake the items first. ' + r.name + ' is ' + Math.min(r.baked, r.qty) + ' of ' + r.qty + ' baked.';
    });
    return msg;
  }
  /** What an order is, in plain words: waiting-not-packed, ready, collected, noshow, cancelled. */
  function orderStage(o) {
    return o.status === 'new' ? (o.packedAt ? 'ready' : 'notpacked') : o.status === 'collected' ? 'collected' : o.status === 'no-show' ? 'noshow' : 'cancelled';
  }
  /** Kitchen sets how many of one item are baked. */
  function* bakeGen(store, req, opts) {
    opts = opts || {};
    var acc = checkAccess(store.getUsers ? store.getUsers() : [], req.actor, 'action:bake');
    if (!acc.ok) return { ok: false, code: 'NO_ACCESS', message: acc.message };
    yield { op: 'lock', what: 'asks for the one-at-a-time lock' };
    var ev = store.getEvent(req.eventId);
    if (ev && String(ev.status).toLowerCase() === 'done') return { ok: false, code: 'LOCKED', message: 'Fix: this pickup day is closed and locked.' };
    var row = productionProgress(store.getOrders(req.eventId), store.menuAll ? store.menuAll() : store.getMenu(req.eventId), req.eventId).rows.filter(function (r) { return r.sku === req.sku; })[0];
    if (!row) return { ok: false, code: 'NOT_FOUND', message: 'Fix: nobody has ordered that item for this pickup date.' };
    var n = Number(req.baked);
    if (req.baked === '' || req.baked == null || !isFinite(n) || n !== Math.floor(n) || n < 0 || n > row.qty)
      return { ok: false, code: 'VALUE', message: 'Fix: baked must be a whole number from 0 to ' + row.qty + '.' };
    yield { op: 'write', what: 'saves how many are baked' };
    store.setBaked(req.eventId, req.sku, n);
    return { ok: true, baked: n, qty: row.qty, status: bakeStatus(row.qty, n) };
  }

  /** Counter staff actions. Returns {ok, fields} or {ok:false, message}. Pure: the store applies the fields. */
  function actionOrder(order, action, opts) {
    opts = opts || {};
    var st = order.status;
    if (st === 'cancelled') return { ok: false, message: 'Fix: this order was cancelled. It cannot be changed.' };
    if (action === 'pack') {
      if (st !== 'new') return { ok: false, message: 'Fix: only an order still waiting to be collected can be packed.' };
      if (order.packedAt) return { ok: false, message: 'Fix: this order is already packed.' };
      if (opts.bakedGate) return { ok: false, message: opts.bakedGate };
      return { ok: true, fields: { packedAt: new Date(opts.now || Date.now()).toISOString() } };
    }
    if (action === 'unpack') {
      if (st === 'collected') return { ok: false, message: 'Fix: this order was already collected, so it cannot be unpacked.' };
      if (st !== 'new') return { ok: false, message: 'Fix: only an order still waiting to be collected can be unpacked.' };
      if (!order.packedAt) return { ok: false, message: 'Fix: this order is not packed.' };
      return { ok: true, fields: { packedAt: '' } };
    }
    if (action === 'uncredit') {
      if (st !== 'no-show' || payState(order) !== 'credit') return { ok: false, message: 'Fix: only an order kept as credit can be set back.' };
      return { ok: true, fields: { payment: 'Card online (paid)', payNote: '' } };
    }
    if (action === 'collect') {
      if (st === 'collected') return { ok: false, message: 'Fix: this order is already collected and paid.' };
      if (st === 'no-show') return { ok: false, message: 'Fix: this order is marked not collected. Press Undo first.' };
      if (st === 'new' && !order.packedAt) return { ok: false, message: 'Fix: this order is not packed yet. The kitchen marks it packed first.' };
      if (paidOnline(order)) return { ok: true, fields: { status: 'collected', paymentMethod: 'Card', paidCents: order.totalCents, collectedAt: new Date(opts.now || Date.now()).toISOString() } };
      if (PAYMENT_METHODS.indexOf(opts.method) < 0) return { ok: false, message: 'Fix: choose how the customer paid: Cash, Card, Zelle or Venmo.' };
      return { ok: true, fields: { status: 'collected', paymentMethod: opts.method, paidCents: order.totalCents, collectedAt: new Date(opts.now || Date.now()).toISOString() } };
    }
    if (action === 'noshow') {
      if (st !== 'new') return { ok: false, message: 'Fix: only an order still waiting to be collected can be marked not collected.' };
      if (paidOnline(order)) return { ok: true, fields: { status: 'no-show', collectedAt: '' } };
      return { ok: true, fields: { status: 'no-show', paymentMethod: '', paidCents: 0, collectedAt: '' } };
    }
    if (action === 'undo') {
      if (st === 'new') return { ok: false, message: 'Fix: this order is still waiting to be collected. There is nothing to undo.' };
      if (payState(order) === 'refunded') return { ok: false, message: 'Fix: this payment was already refunded, so the order cannot go back to Ready to collect.' };
      if (payState(order) === 'credit') return { ok: true, fields: { status: 'new', collectedAt: '', payment: 'Card online (paid)' } };
      if (paidOnline(order)) return { ok: true, fields: { status: 'new', collectedAt: '' } };
      return { ok: true, fields: { status: 'new', paymentMethod: '', paidCents: 0, collectedAt: '' } };
    }
    if (action === 'refund' || action === 'credit') {
      if (st !== 'no-show' || payState(order) !== 'paid') return { ok: false, message: 'Fix: only a paid-online order marked not collected can be refunded or kept as credit.' };
      if (action === 'credit') return { ok: true, fields: { payment: 'Card online (credit)', payNote: String(opts.note || '').trim().slice(0, 200) } };
      return { ok: true, fields: { payment: 'Card online (refunded)', paymentMethod: '', paidCents: 0, refundedAt: new Date(opts.now || Date.now()).toISOString(), refundedBy: opts.by || '', payNote: String(opts.note || '').trim().slice(0, 200) } };
    }
    if (action === 'cancel') {
      if (st !== 'new') return { ok: false, message: 'Fix: only an order still waiting to be collected can be cancelled. Press Undo first.' };
      if (paidOnline(order)) return { ok: true, fields: { status: 'cancelled', payment: 'Card online (refunded)', paymentMethod: '', paidCents: 0, collectedAt: '' } };
      return { ok: true, fields: { status: 'cancelled', paymentMethod: '', paidCents: 0, collectedAt: '' } };
    }
    return { ok: false, message: 'Fix: that action is not known.' };
  }



  /** Plain Fix message, or '' when the discount rule is fine. */
  function discountProblems(r) {
    var p = Number(r.percent), n = Number(r.minItems), out = [];
    if (r.percent === '' || r.percent == null || !isFinite(p) || p !== Math.floor(p) || p < 1 || p > 50) out.push({ field: 'percent', message: 'Fix: % off must be a whole number from 1 to 50.' });
    if (r.minItems === '' || r.minItems == null || !isFinite(n) || n !== Math.floor(n) || n < 2 || n > 99) out.push({ field: 'minItems', message: 'Fix: the number of items must be a whole number, 2 or more.' });
    return out;
  }
  function checkDiscountRule(r) {
    var p = Number(r.percent), n = Number(r.minItems);
    if (r.percent === '' || r.percent == null || !isFinite(p) || p !== Math.floor(p) || p < 1 || p > 50) return 'Fix: % off must be a whole number from 1 to 50.';
    if (r.minItems === '' || r.minItems == null || !isFinite(n) || n !== Math.floor(n) || n < 2 || n > 99) return 'Fix: the number of items must be a whole number, 2 or more.';
    return '';
  }
  /** Owner changes the multi-buy discount. New orders use it; existing orders keep what they were placed with. Logged. */
  function* setDiscountGen(store, req, opts) {
    opts = opts || {};
    var nowMs = typeof opts.now === 'function' ? opts.now() : Date.now();
    var users = store.getUsers ? store.getUsers() : [], acc = checkAccess(users, req.actor, 'action:discount');
    if (!acc.ok) return { ok: false, code: 'NO_ACCESS', message: acc.message };
    var bad = checkDiscountRule(req);
    if (bad) return { ok: false, code: 'CHECK', message: bad, problems: discountProblems(req) };
    yield { op: 'lock', what: 'asks for the one-at-a-time lock' };
    var rule = { on: req.on === true || req.on === 'on', percent: Number(req.percent), minItems: Number(req.minItems) };
    var who = findUser(users, req.actor);
    yield { op: 'write', what: 'saves the rule and the log line' };
    store.saveDiscount(rule, who ? who.name : String(req.actor), new Date(nowMs).toISOString());
    return { ok: true, rule: rule };
  }

  /* ---------- takings and end-of-day reconciliation ---------- */
  /** Money taken for one pickup day, by payment method, from the payments recorded at the counter. */
  function takingsByMethod(orders, eventId) {
    var out = { methods: {}, totalCents: 0, orders: 0 };
    RECON_METHODS.forEach(function (m) { out.methods[m] = { method: m, orders: 0, cents: 0 }; });
    orders.forEach(function (o) {
      if (o.eventId !== eventId) return;
      var m = out.methods[takingKey(o)]; if (!m) return;
      m.orders++; m.cents += o.paidCents || 0; out.orders++; out.totalCents += o.paidCents || 0;
    });
    return out;
  }
  /**
   * Compare what the app recorded with what was counted. input = { floatCents, counted: {Cash, Zelle, Venmo} (cents),
   * notes: {Cash, Zelle, Venmo} }. Expected cash = float + cash takings. Any difference needs a note.
   * Returns { ok, rows, totals, problems } where problems are plain Fix messages.
   */
  function reconcile(takings, input) {
    var problems = [], items = [], rows = [], tot = { orders: 0, takenCents: 0, expectedCents: 0, countedCents: 0, diffCents: 0 };
    var fl = input.floatCents;
    if (!(fl >= 0)) { problems.push('Fix: write the float like 50.00. It is the cash in the till before the first customer.'); items.push({ field: 'float', message: problems[problems.length - 1] }); }
    RECON_METHODS.forEach(function (m) {
      var t = takings.methods[m], exp = t.cents + (m === 'Cash' && fl >= 0 ? fl : 0), c = input.counted ? input.counted[m] : null, note = String((input.notes && input.notes[m]) || '').trim();
      if ((c == null || isNaN(c)) && exp === 0) c = 0;   // nothing expected, nothing to count
      var have = c != null && !isNaN(c) && c >= 0, diff = have ? c - exp : null;
      if (!have) { problems.push('Fix: write the ' + (m === 'Cash' ? 'cash counted in the drawer' : m + ' amount received') + ', like 0.00.'); items.push({ field: 'counted:' + m, message: problems[problems.length - 1] }); }
      else if (diff !== 0 && !note) { problems.push('Fix: write a note to explain the ' + formatCents(Math.abs(diff)) + (diff < 0 ? ' short' : ' over') + ' for ' + m + '.'); items.push({ field: 'note:' + m, message: problems[problems.length - 1] }); }
      rows.push({ method: m, orders: t.orders, takingsCents: t.cents, expectedCents: exp, countedCents: have ? c : null, diffCents: diff, note: note });
      tot.orders += t.orders; tot.expectedCents += exp; tot.takenCents += t.cents;
      if (have) { tot.countedCents += c; tot.diffCents += diff; }
    });
    return { ok: problems.length === 0, rows: rows, totals: tot, problems: problems, items: items };
  }
  /** Owner marks the takings reconciled. Records who and when. The day's payments are then locked. */
  function* reconcileGen(store, req, opts) {
    opts = opts || {};
    var nowMs = typeof opts.now === 'function' ? opts.now() : Date.now();
    var users = store.getUsers ? store.getUsers() : [], acc = checkAccess(users, req.actor, 'action:reconcile');
    if (!acc.ok) return { ok: false, code: 'NO_ACCESS', message: acc.message };
    yield { op: 'lock', what: 'asks for the one-at-a-time lock' };
    var ev = store.getEvent(req.eventId);
    if (!ev) return { ok: false, code: 'NOT_FOUND', message: 'Fix: that pickup date was not found.' };
    if (String(ev.status).toLowerCase() === 'done' || store.getRecon(req.eventId)) return { ok: false, code: 'LOCKED', message: 'Fix: the takings for this day are already reconciled and locked.' };
    if (String(ev.status).toLowerCase() === 'draft' || isOpen(ev, nowMs)) return { ok: false, code: 'STATE', message: 'Fix: close orders for ' + ev.name + ' before you reconcile the takings.' };
    var waiting = store.getOrders(req.eventId).filter(function (o) { return o.status === 'new'; }).length;
    if (waiting) return { ok: false, code: 'STATE', message: 'Fix: ' + waiting + ' order' + (waiting === 1 ? ' is' : 's are') + ' still waiting to be collected. Mark each one at the Counter first.' };
    var r = reconcile(takingsByMethod(store.getOrders(req.eventId), req.eventId), req);
    if (!r.ok) return { ok: false, code: 'CHECK', message: r.problems[0], problems: r.problems, items: r.items };
    var who = findUser(users, req.actor);
    yield { op: 'write', what: 'saves the reconciliation' };
    var rec = { floatCents: req.floatCents, rows: r.rows, totals: r.totals, by: who ? who.name : String(req.actor), byEmail: String(req.actor), at: new Date(nowMs).toISOString() };
    store.saveRecon(req.eventId, rec);
    return { ok: true, recon: rec };
  }

  /** Same one-at-a-time rule for staff actions, so two counter devices cannot both take payment. */
  function* actionGen(store, req, opts) {
    opts = opts || {};
    var nowMs = typeof opts.now === 'function' ? opts.now() : Date.now();
    // Access is checked first, on the server, for every call. req.actor is set by the script, not the page.
    if (!req.token) {
      var acc = checkAccess(store.getUsers ? store.getUsers() : [], req.actor, 'action:' + req.action);
      if (!acc.ok) return { ok: false, code: 'NO_ACCESS', message: acc.message };
    } else if (req.action !== 'cancel') return { ok: false, code: 'NO_ACCESS', message: NO_ACCESS };
    yield { op: 'lock', what: 'asks for the one-at-a-time lock' };
    yield { op: 'read', what: 'reads the order' };
    var order = store.getOrder(req.orderNumber);
    if (!order) return { ok: false, code: 'NOT_FOUND', message: 'Fix: that order number was not found.' };
    if (req.token) {
      var c = customerCancelOk(order, req.token, store.getEvent(order.eventId), nowMs);
      if (!c.ok) return { ok: false, code: 'NO_ACCESS', message: c.message };
    }
    var evt = store.getEvent(order.eventId);
    if (evt && String(evt.status).toLowerCase() === 'done') return { ok: false, code: 'LOCKED', message: 'Fix: this pickup day is closed and locked. Orders can no longer change.' };
    if (store.getRecon && store.getRecon(order.eventId) && req.action !== 'pack' && req.action !== 'uncredit') return { ok: false, code: 'LOCKED', message: 'Fix: the takings for this day are reconciled and locked. Orders can no longer change.' };
    var who = findUser(store.getUsers ? store.getUsers() : [], req.actor);
    var r = actionOrder(order, req.action, { note: req.note, method: req.method, now: nowMs, by: who ? who.name : '', bakedGate: req.action === 'pack' ? bakedGate(order, store.getOrders(order.eventId), store.menuAll ? store.menuAll() : store.getMenu(order.eventId)) : '' });
    if (!r.ok) return { ok: false, code: 'STATE', message: r.message };
    yield { op: 'write', what: 'saves the change to the order' };
    return { ok: true, order: store.updateOrder(req.orderNumber, r.fields) };
  }


  /* ---------- end of the pickup day ---------- */
  /** The day's numbers. Cancelled orders are left out. takings = money received for the day: card paid online plus payments taken at collection (one rule, shared with Reports). */
  function daySummary(orders, menu, eventId) {
    var t = salesReport(orders, menu, [eventId]).totals;
    return { orders: t.orders, sold: t.ordered, collectedOrders: t.collectedOrders, collected: t.collected, notCollectedOrders: t.noshowOrders,
      notCollected: t.uncollected, waiting: t.waiting, wasteCents: t.wasteCents, takingsCents: takingsByMethod(orders, eventId).totalCents };
  }
  /** '' when the day can be closed, else a plain Fix message. */
  function closeDayCheck(event, orders, menu, nowMs, recon) {
    if (!event) return 'Fix: that pickup date was not found.';
    if (String(event.status).toLowerCase() === 'done') return 'Fix: this day is already closed and locked.';
    if (String(event.status).toLowerCase() === 'draft') return 'Fix: this pickup date was never opened for orders.';
    if (isOpen(event, nowMs)) return 'Fix: orders are still open for ' + event.name + '. Press Close now on the Pickup days tab first.';
    var w = daySummary(orders, menu, event.id).waiting, n = orders.filter(function (o) { return o.eventId === event.id && o.status === 'new'; }).length;
    if (n > 0 || w > 0) return 'Fix: ' + n + ' order' + (n === 1 ? ' is' : 's are') + ' still waiting to be collected. Mark each one as collected or not collected at the Counter first.';
    if (!recon) return 'Fix: reconcile the takings first. Open Reports, then Takings.';
    return '';
  }
  /** Owner closes the day: the summary is saved with the day and the day is locked. Same lock as orders. */
  /** Owner reopens a reconciliation (before Close the day). A reason is required and logged. */
  function* reopenGen(store, req, opts) {
    opts = opts || {};
    var nowMs = typeof opts.now === 'function' ? opts.now() : Date.now();
    var users = store.getUsers ? store.getUsers() : [], acc = checkAccess(users, req.actor, 'action:reopen');
    if (!acc.ok) return { ok: false, code: 'NO_ACCESS', message: acc.message };
    yield { op: 'lock', what: 'asks for the one-at-a-time lock' };
    var ev = store.getEvent(req.eventId);
    if (!ev) return { ok: false, code: 'NOT_FOUND', message: 'Fix: that pickup date was not found.' };
    if (String(ev.status).toLowerCase() === 'done') return { ok: false, code: 'LOCKED', message: 'Fix: this day is closed and locked. A closed day cannot be reopened.' };
    if (!store.getRecon(req.eventId)) return { ok: false, code: 'STATE', message: 'Fix: the takings for this day are not reconciled, so there is nothing to reopen.' };
    var reason = String(req.reason || '').trim();
    if (!reason) return { ok: false, code: 'CHECK', field: 'reason', message: 'Fix: write why you are reopening the reconciliation.' };
    var who = findUser(users, req.actor);
    yield { op: 'write', what: 'reopens the reconciliation and logs the reason' };
    store.clearRecon(req.eventId, { by: who ? who.name : String(req.actor), at: new Date(nowMs).toISOString(), reason: reason.slice(0, 300) });
    return { ok: true };
  }
  /** Why a day cannot be reconciled yet, in plain words. Empty text means it can. link says where to look. */
  function reconcileBlock(event, orders, nowMs, cutText) {
    if (!event) return { text: '', link: '' };
    if (String(event.status).toLowerCase() === 'draft') return { text: 'This pickup day has not opened for orders yet.', link: 'dates' };
    if (isOpen(event, nowMs)) return { text: 'Orders close ' + cutText + '. You can reconcile after that.', link: 'dates' };
    var n = orders.filter(function (o) { return o.eventId === event.id && o.status === 'new'; }).length;
    if (n) return { text: n + ' order' + (n === 1 ? ' is' : 's are') + ' still waiting to be collected. Mark each one at the Counter first.', link: 'orders' };
    return { text: '', link: '' };
  }
  function* closeDayGen(store, req, opts) {
    opts = opts || {};
    var nowMs = typeof opts.now === 'function' ? opts.now() : Date.now();
    var acc = checkAccess(store.getUsers ? store.getUsers() : [], req.actor, 'action:closeday');
    if (!acc.ok) return { ok: false, code: 'NO_ACCESS', message: acc.message };
    yield { op: 'lock', what: 'asks for the one-at-a-time lock' };
    yield { op: 'read', what: 'reads the day' };
    var ev = store.getEvent(req.eventId), orders = store.getOrders(req.eventId), menu = store.getMenu(req.eventId);
    var bad = closeDayCheck(ev, orders, menu, nowMs, store.getRecon ? store.getRecon(req.eventId) : null);
    if (bad) return { ok: false, code: 'STATE', message: bad };
    var summary = daySummary(store.getOrders(), store.menuAll ? store.menuAll() : menu, req.eventId);
    yield { op: 'write', what: 'saves the summary and locks the day' };
    store.closeEvent(req.eventId, summary, new Date(nowMs).toISOString());
    return { ok: true, summary: summary, event: store.getEvent(req.eventId) };
  }

  function ratePercent(n, d) { return d > 0 ? Math.floor((n * 200 + d) / (2 * d)) : 0; }   // half up

  /** Sales and waste by item. eventIds = list of pickup dates, or null for all. */
  function salesReport(orders, menu, eventIds) {
    var price = {}, name = {};
    menu.forEach(function (m) { price[m.eventId + '|' + m.sku] = m.priceCents; if (!name[m.sku]) name[m.sku] = m.name; });
    var rows = {}, t = { discountOrders: {}, orders: 0, collectedOrders: 0, noshowOrders: 0, ordered: 0, collected: 0, uncollected: 0, waiting: 0, grossCents: 0, discountCents: 0, netCents: 0, wasteCents: 0 };
    orders.forEach(function (o) {
      if (o.status === 'cancelled' || (eventIds && eventIds.indexOf(o.eventId) < 0)) return;
      t.orders++;
      var gross = 0;
      o.lines.forEach(function (l) {
        var r = rows[l.sku] || (rows[l.sku] = { sku: l.sku, name: name[l.sku] || l.sku, ordered: 0, collected: 0, uncollected: 0, waiting: 0, salesCents: 0, wasteCents: 0 });
        var p = price[o.eventId + '|' + l.sku] || 0;
        r.ordered += l.qty; t.ordered += l.qty;
        if (o.status === 'collected') { r.collected += l.qty; r.salesCents += p * l.qty; t.collected += l.qty; gross += p * l.qty; }
        else if (o.status === 'no-show') { r.uncollected += l.qty; r.wasteCents += p * l.qty; t.uncollected += l.qty; t.wasteCents += p * l.qty; }
        else { r.waiting += l.qty; t.waiting += l.qty; }
      });
      if (o.status === 'collected' && o.discountPercent > 0) t.discountOrders[o.discountPercent] = (t.discountOrders[o.discountPercent] || 0) + 1;
      if (o.status === 'collected') { t.collectedOrders++; t.grossCents += gross; t.netCents += o.totalCents; t.discountCents += gross - o.totalCents; }
      if (o.status === 'no-show') t.noshowOrders++;
    });
    var list = Object.keys(rows).map(function (k) { return rows[k]; }).sort(function (a, b) { return a.name < b.name ? -1 : a.name > b.name ? 1 : 0; });
    return { rows: list, totals: t };
  }

  function bestSellers(rows) {
    return rows.filter(function (r) { return r.collected > 0; }).slice()
      .sort(function (a, b) { return (b.collected - a.collected) || (b.salesCents - a.salesCents) || (a.name < b.name ? -1 : 1); });
  }

  var WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  /** '' when the weekday in a pickup day's name matches its date, else a plain Fix message. */
  function weekdayMismatch(e) {
    var pick = toMs(e.pickup != null ? e.pickup : e.pickupDate);
    if (isNaN(pick)) return '';
    var raw = e.pickup != null ? e.pickup : e.pickupDate, ymd = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(raw));
    var actual = WEEKDAYS[(ymd ? new Date(+ymd[1], +ymd[2] - 1, +ymd[3]) : new Date(pick)).getDay()], said = null;
    WEEKDAYS.forEach(function (d) { if (new RegExp('\\b' + d + '\\b', 'i').test(String(e.name || ''))) said = d; });
    return said && said !== actual ? 'Fix: ' + e.name + ' says ' + said + ' but the pickup date is a ' + actual + '. Change the name or the date.' : '';
  }

  /* ---------- report periods (US weeks start on Sunday) ---------- */
  function dayStart(ms) { var d = new Date(ms); d.setHours(0, 0, 0, 0); return d; }
  /** kind: thisweek, lastweek, thismonth, lastmonth, custom. For custom pass from and to as yyyy-mm-dd. Returns { ok, from, to (ms, whole days), message }. */
  function periodRange(kind, nowMs, fromStr, toStr) {
    var t = dayStart(nowMs), a, b;
    if (kind === 'thisweek' || kind === 'lastweek') {
      a = new Date(t); a.setDate(a.getDate() - a.getDay() - (kind === 'lastweek' ? 7 : 0));
      b = new Date(a); b.setDate(b.getDate() + 6);
    } else if (kind === 'thismonth' || kind === 'lastmonth') {
      var off = kind === 'lastmonth' ? -1 : 0;
      a = new Date(t.getFullYear(), t.getMonth() + off, 1); b = new Date(t.getFullYear(), t.getMonth() + off + 1, 0);
    } else {
      var re = /^(\d{4})-(\d{2})-(\d{2})$/, fa = re.exec(String(fromStr || '')), fb = re.exec(String(toStr || ''));
      if (!fa || !fb) return { ok: false, message: 'Fix: choose both a From date and a To date.' };
      a = new Date(+fa[1], +fa[2] - 1, +fa[3]); b = new Date(+fb[1], +fb[2] - 1, +fb[3]);
      if (b < a) return { ok: false, message: 'Fix: the To date must not be before the From date.' };
    }
    var end = new Date(b); end.setHours(23, 59, 59, 999);
    return { ok: true, from: a.getTime(), to: end.getTime() };
  }
  /** Pickup days (not drafts) whose pickup date is inside the period. */
  function eventsInPeriod(events, range) {
    return events.filter(function (e) { var p = toMs(e.pickup != null ? e.pickup : e.pickupDate); return String(e.status).toLowerCase() !== 'draft' && p >= range.from && p <= range.to; });
  }

  /** Back office data checks. Returns a list of {eventId, message}; empty means all clear. */
  function checkSetup(events, menu) {
    var out = [];
    events.forEach(function (e) {
      var nm = e.name || e.id, items = menu.filter(function (m) { return m.eventId === e.id && m.active !== false; });
      function bad(msg) { out.push({ eventId: e.id, message: msg }); }
      if (!String(e.name || '').trim()) bad('Fix: give pickup date ' + e.id + ' a name.');
      if (!e.slots || !e.slots.length) bad('Fix: add at least one pickup time to ' + nm + '.');
      else e.slots.forEach(function (s) { if (!(s.capacity >= 1)) bad('Fix: set how many orders the ' + s.label + ' pickup time can take for ' + nm + '.'); });
      var cut = toMs(e.cutoff), pick = toMs(e.pickup != null ? e.pickup : e.pickupDate);
      if (isNaN(cut)) bad('Fix: set a valid order cut-off for ' + nm + '.');
      else if (!isNaN(pick) && cut > pick) bad('Fix: the order cut-off for ' + nm + ' must be before the pickup date.');
      var wd = weekdayMismatch(e);
      if (wd) bad(wd);
      if (!items.length) bad('Fix: add at least one item to ' + nm + '.');
      var seen = {};
      items.forEach(function (m) {
        if (seen[m.sku]) bad('Fix: ' + m.name + ' appears twice on ' + nm + '.'); seen[m.sku] = true;
        if (!(m.priceCents >= 1)) bad('Fix: set a price for ' + m.name + ' on ' + nm + '.');
        if (!(m.stock >= 0) || m.stock !== Math.floor(m.stock)) bad('Fix: stock for ' + m.name + ' on ' + nm + ' must be a whole number, 0 or more.');
        if (!(m.maxPerOrder >= 1)) bad('Fix: Max per order for ' + m.name + ' on ' + nm + ' must be 1 or more.');
      });
    });
    return out;
  }

  var IMAGE_TYPES = ['image/jpeg', 'image/png'], IMAGE_MAX_BYTES = 2 * 1024 * 1024;
  // Check a product image before it is kept. Returns '' when fine, else a plain Fix message.
  function checkImage(file) {
    if (!file || !file.name) return 'Fix: choose an image file.';
    if (IMAGE_TYPES.indexOf(String(file.type || '').toLowerCase()) < 0) return 'Fix: the image must be a JPEG or PNG file.';
    if (!(file.size > 0)) return 'Fix: this image file is empty. Choose another one.';
    if (file.size > IMAGE_MAX_BYTES) return 'Fix: the image is over 2 MB. Choose a smaller file.';
    return '';
  }

  return {
    ROLES: ROLES, STAFF_ROLES: STAFF_ROLES, ROLE_LABELS: ROLE_LABELS, ROLE_VIEWS: ROLE_VIEWS, ROLE_INFO: ROLE_INFO, NO_ACCESS: NO_ACCESS,
    makeToken: makeToken, findUser: findUser, roleOf: roleOf, canView: canView, canDo: canDo, viewsOf: viewsOf, userRoles: userRoles, roleText: roleText, checkAccess: checkAccess, signIn: signIn, manageUsers: manageUsers, customerCancelOk: customerCancelOk,
    bakeStatus: bakeStatus, productionProgress: productionProgress, bakedGate: bakedGate, orderStage: orderStage, bakeGen: bakeGen,
    takingsByMethod: takingsByMethod, reconcile: reconcile, reconcileGen: reconcileGen,
    daySummary: daySummary, closeDayCheck: closeDayCheck, closeDayGen: closeDayGen, reopenGen: reopenGen, reconcileBlock: reconcileBlock,
    DEFAULT_DISCOUNT: DEFAULT_DISCOUNT, checkDiscountRule: checkDiscountRule, setDiscountGen: setDiscountGen,
    weekdayMismatch: weekdayMismatch, periodRange: periodRange, eventsInPeriod: eventsInPeriod,
    checkImage: checkImage, IMAGE_MAX_BYTES: IMAGE_MAX_BYTES,
    PAYMENT_METHODS: PAYMENT_METHODS, RECON_METHODS: RECON_METHODS, payState: payState, paidOnline: paidOnline, onlineHeld: onlineHeld, payOnlineGen: payOnlineGen, takingKey: takingKey, demoCode: demoCode, customerSignIn: customerSignIn, ordersOfCustomer: ordersOfCustomer, orderProgress: orderProgress, nextOpenEvent: nextOpenEvent, productionList: productionList, packingList: packingList, pickupCounts: pickupCounts, actionOrder: actionOrder, actionGen: actionGen, ratePercent: ratePercent, salesReport: salesReport, bestSellers: bestSellers, checkSetup: checkSetup, ordersFor: ordersFor,
    LOW_STOCK_AT: LOW_STOCK_AT, BUNDLE_MIN_ITEMS: BUNDLE_MIN_ITEMS, BUNDLE_PERCENT: BUNDLE_PERCENT,
    toCents: toCents, formatCents: formatCents, percentOf: percentOf,
    stockLeft: stockLeft, itemStatus: itemStatus, isOpen: isOpen, toMs: toMs,
    computeTotals: computeTotals, checkForm: checkForm, safeCell: safeCell, nextOrderNumber: nextOrderNumber,
    orderGen: orderGen, runSync: runSync, runInterleaved: runInterleaved, stockMessage: stockMessage
  };
})();
