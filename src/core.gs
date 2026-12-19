/**
 * Saltmarsh Sourdough (invented demo bakery).
 * Core rules: money, stock, cutoff, validation, and the order handler.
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

  /* ---------- stock and cutoff ---------- */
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
    return nowMs < c;                       // at the exact cutoff it is closed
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
    if (!name) errs.push({ field: 'name', message: 'Enter your name.' });
    else if (name.length > MAX_NAME) errs.push({ field: 'name', message: 'Enter a name of ' + MAX_NAME + ' letters or fewer.' });
    var email = String(req.email || '').trim();
    if (!email) errs.push({ field: 'email', message: 'Enter a valid email, like name@example.com.' });
    else if (!EMAIL_RE.test(email)) errs.push({ field: 'email', message: 'Enter a valid email, like name@example.com.' });
    var slots = (event && event.slots) || [];
    var slotOk = false;
    for (var i = 0; i < slots.length; i++) if (slots[i].label === req.slot) slotOk = true;
    if (!req.slot) errs.push({ field: 'slot', message: 'Select a pickup time.' });
    else if (!slotOk) errs.push({ field: 'slot', message: 'Select a pickup time on offer for this pickup day.' });
    if (String(req.notes || '').length > MAX_NOTES) errs.push({ field: 'notes', message: 'Enter a note of ' + MAX_NOTES + ' characters or fewer.' });
    var lines = req.lines || [], any = false, seen = {};
    for (var j = 0; j < lines.length; j++) {
      var l = lines[j], q = l.qty;
      if (q === 0 || q === undefined || q === null || q === '') continue;
      var m = null;
      for (var k = 0; k < menu.length; k++) if (menu[k].sku === l.sku) m = menu[k];
      if (!m) { errs.push({ field: 'items', message: 'One item in your basket is not on this pickup day\'s menu. Remove it.' }); continue; }
      if (seen[l.sku]) { errs.push({ field: 'items', message: '' + m.name + ' appears twice. Combine it into one line.' }); continue; }
      seen[l.sku] = true;
      if (typeof q !== 'number' || q !== Math.floor(q) || q < 0) { errs.push({ field: 'items', sku: l.sku, message: 'Enter a whole number for ' + m.name + '.' }); continue; }
      if (q > m.maxPerOrder) { errs.push({ field: 'items', sku: l.sku, message: 'Enter ' + m.maxPerOrder + ' or fewer for ' + m.name + ' (Max per order).' }); continue; }
      any = true;
    }
    if (!any && !errs.some(function (e) { return e.field === 'items'; })) errs.push({ field: 'items', message: 'Select at least one item.' });
    if (!req.ref || !/^[A-Za-z0-9_-]{8,64}$/.test(String(req.ref))) errs.push({ field: 'ref', message: 'Refresh the page and try again (order reference missing).' });
    return errs;
  }

  /** Stops spreadsheet formulas sneaking in through names or notes. */
  function safeCell(v) {
    var s = String(v == null ? '' : v);
    return /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
  }

  /** ORD-YYYY-NNNN: sequential per year, no gaps, never reused. count = orders already numbered in that year. */
  function nextOrderNumber(count, year) {
    var n = String(count + 1);
    while (n.length < 4) n = '0' + n;
    return 'ORD-' + (year || 2026) + '-' + n;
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

    if (!req || typeof req !== 'object') return { ok: false, code: 'BAD_REQUEST', message: 'The order was not received. Try again.' };
    if (useLock) yield { op: 'lock', what: 'asks for the one-at-a-time lock' };

    yield { op: 'read', what: 'reads the event, menu and what is already sold' };
    var event = store.getEvent(req.eventId);
    if (!event) return { ok: false, code: 'UNKNOWN_EVENT', message: 'That pickup day could not be found. Go back and choose a pickup day.' };

    var dup = store.findByRef(req.ref);
    if (dup) return { ok: true, duplicate: true, order: dup };

    if (!isOpen(event, nowMs)) {
      return { ok: false, code: 'CLOSED', message: 'Ordering for ' + event.name + ' has closed. Choose another pickup day.' };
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
      return { ok: false, code: 'SLOT_FULL', slot: slot.label, message: 'The ' + slot.label + ' pickup time is now full. Choose another time.' };
    }
    var totals = computeTotals(lines, menu, store.getDiscountRule ? store.getDiscountRule() : DEFAULT_DISCOUNT);
    // Credit from an earlier no-show is used first. The card pays the rest. Only a signed-in customer's own credit is used.
    var bal = req.useCredit && opts.signedInEmail && String(opts.signedInEmail).toLowerCase() === String(req.email || '').trim().toLowerCase() && store.getOrders ? creditBalance(store.getOrders(), req.email, function (id) { return store.getEvent(id); }) : { cents: 0, fromMs: null };
    var creditUsed = Math.min(bal.cents, totals.totalCents), cardCents = totals.totalCents - creditUsed;
    if (opts.dryRun) return { ok: true, dryRun: true, totals: totals, creditCents: creditUsed, creditFromMs: creditUsed ? bal.fromMs : null, cardCents: cardCents };
    if (cardCents > 0 && !req.paymentRef) return { ok: false, code: 'NOT_PAID', message: 'Not paid. Your order was not placed. Try again.' };

    yield { op: 'think', what: 'sees enough stock and gets ready to save' };

    yield { op: 'write', what: 'writes the order into the log' };
    var saved = store.appendOrder({
      ref: req.ref, eventId: req.eventId, createdAt: new Date(nowMs).toISOString(),
      name: safeCell(String(req.name).trim()), email: safeCell(String(req.email).trim()),
      slot: req.slot, notes: safeCell(String(req.notes || '').trim()),
      lines: lines, totalCents: totals.totalCents, discountCents: totals.savingCents, discountPercent: totals.discountPercent, discountMinItems: totals.discountMinItems,
      payment: cardCents > 0 ? 'Card online (paid)' : 'Paid with credit', paymentMethod: cardCents > 0 ? 'Card' : 'Credit', paidCents: cardCents,
      creditUsedCents: creditUsed, creditFrom: creditUsed && bal.fromMs ? new Date(bal.fromMs).toISOString() : '', payRef: String(req.paymentRef || ''), status: 'new',
      token: opts.token || makeToken(req.ref)
    });
    return { ok: true, order: saved, totals: totals, creditCents: creditUsed, cardCents: cardCents };
  }

  function stockMessage(conflicts) {
    var parts = conflicts.map(function (c) {
      return c.left === 0 ? c.name + ' is sold out.' : 'Only ' + c.left + ' ' + c.name + ' left.';
    });
    return parts.join(' ') + ' Update your basket.';
  }

  /** Runs one order start to finish. lock = { waitLock(), releaseLock() } (Apps Script style). */
  function runSync(gen, lock) {
    var held = false;
    try {
      var r = gen.next();
      while (!r.done) {
        if (r.value && r.value.op === 'lock' && !held) {
          try { lock.waitLock(); held = true; }
          catch (e) { return { ok: false, code: 'BUSY', message: 'System busy. Place the order again.' }; }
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
  /** Every order is paid when it is placed. payment is 'Card online (paid)' or 'Paid with credit'. After a no-show it becomes credit or refunded. */
  function payState(o) {
    var p = String(o.payment || '');
    return p === 'Card online (refunded)' ? 'refunded' : p === 'Card online (credit)' ? 'credit' : 'paid';
  }
  function paidOnline(o) { return payState(o) === 'paid'; }
  var NOSHOW_POLICIES = ['credit', 'refund'];
  var DEFAULT_POLICY = 'credit';
  var POLICY_LABELS = { credit: 'Keep as store credit for the next order', refund: 'Refund' };
  /** What the order was paid with before any no-show outcome. */
  function basePayment(o) { return o.paidCents > 0 ? 'Card online (paid)' : 'Paid with credit'; }
  /**
   * Credit a customer holds, worked out from their orders. A no-show kept as credit adds the order total.
   * Credit used on an order is spent, unless the order was cancelled or refunded, which gives it back.
   * fromMs = pickup day of the latest order that created credit. rawCents can go below zero only if something is wrong.
   */
  function creditBalance(orders, email, getEvent) {
    var e = String(email || '').trim().toLowerCase(), raw = 0, from = null;
    if (!e) return { cents: 0, rawCents: 0, fromMs: null };
    (orders || []).forEach(function (o) {
      if (String(o.email).toLowerCase() !== e) return;
      var used = o.creditUsedCents || 0, k = payState(o);
      var back = o.status === 'cancelled' || (o.status === 'no-show' && k === 'refunded');
      if (!back) raw -= used;
      if (o.status === 'no-show' && k === 'credit') {
        raw += o.totalCents;
        var ev = getEvent ? getEvent(o.eventId) : null, pm = ev ? toMs(ev.pickup != null ? ev.pickup : ev.pickupDate) : null;
        if (pm != null && (from === null || pm > from)) from = pm;
      }
    });
    return { cents: Math.max(0, raw), rawCents: raw, fromMs: from };
  }
  /** Demo sign-in for customers: an email and a 6-digit code. The page shows the code as "Demo code". A real build emails it. */
  function demoCode(email) {
    var h = 7, str = String(email || '').trim().toLowerCase() + '|demo-code';
    for (var i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
    return String(100000 + (h % 900000));
  }
  function customerSignIn(email, code) {
    var e = String(email || '').trim();
    if (!EMAIL_RE.test(e)) return { ok: false, field: 'email', message: 'Enter a valid email, like name@example.com.' };
    var c = String(code || '').trim();
    if (!/^\d{6}$/.test(c)) return { ok: false, field: 'code', message: 'Enter the 6-digit code.' };
    if (c !== demoCode(e)) return { ok: false, field: 'code', message: 'That code does not match. Use the Demo code shown on this page.' };
    return { ok: true, email: e.toLowerCase() };
  }
  function ordersOfCustomer(orders, email) {
    var e = String(email || '').trim().toLowerCase();
    return orders.filter(function (o) { return e && String(o.email).toLowerCase() === e; });
  }
  /** Steps a customer sees. An order exists only once it is paid, so Paid is always done. outcome says what happened to the money after a no-show or cancel. */
  function orderProgress(o, orders, menu) {
    var gone = o.status === 'cancelled' || o.status === 'no-show', col = o.status === 'collected';
    var steps = [
      { key: 'paid', label: 'Paid', done: true },
      { key: 'baked', label: 'Being baked', done: col || !!o.packedAt || bakedGate(o, orders, menu) === '' },
      { key: 'ready', label: 'Ready for pickup', done: col || !!o.packedAt },
      { key: 'collected', label: 'Picked up', done: col }
    ];
    var cur = -1; steps.forEach(function (x, i) { if (cur < 0 && !x.done) cur = i; });
    steps.forEach(function (x, i) { x.current = !gone && i === cur; });
    var k = payState(o), outcome = '';
    if (o.status === 'no-show') outcome = k === 'credit' ? 'Store credit for your next order' : k === 'refunded' ? 'Refunded' : '';
    if (o.status === 'cancelled') outcome = 'Refunded';
    return { steps: steps, ended: gone ? (o.status === 'cancelled' ? 'Cancelled' : 'Not picked up') : '', outcome: outcome };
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
    var r = { toCollect: 0, collected: 0, noshow: 0 };
    liveOrders(orders, eventId).forEach(function (o) {
      if (o.status === 'collected') r.collected++;
      else if (o.status === 'no-show') r.noshow++;
      else r.toCollect++;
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
  var ACTION_ROLES = { collect: ['counter'], noshow: ['counter', 'owner'], undo: ['counter'], cancel: ['owner'], refund: ['owner'], policy: ['owner'], closeday: ['owner'], discount: ['owner'], reconcile: ['owner'], bake: ['kitchen'], pack: ['packing'], unpack: ['packing'], uncredit: ['owner'], reopen: ['owner'] };
  var ROLE_INFO = {
    customer: { sees: 'New order, and My orders after signing in with an email', does: 'Places orders.' },
    kitchen: { sees: 'Kitchen', does: 'Bakes bread to meet order demand.' },
    packing: { sees: 'Packing', does: 'Packs the orders.' },
    counter: { sees: 'Counter', does: 'Hands orders to customers.' },
    owner: { sees: 'Orders, Reports, Admin', does: 'Manages the bakery, its reports and its users.' }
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
    if (!u) return { ok: false, message: 'This email has no access. Ask your admin to invite you.' };
    if (u.status === 'removed') return { ok: false, message: 'Your access was removed. Ask your admin.' };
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
  function roleText(roles) { var l = [].concat(roles || []).map(function (r) { return ROLE_LABELS[r]; }); return l.length > 1 ? l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1] : l.join(''); }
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
      if (!name) probs.push({ field: 'name', message: 'Enter the name.' });
      if (!USER_EMAIL_RE.test(email)) probs.push({ field: 'email', message: 'Enter a valid email, like name@example.com.' });
      if (!rl) probs.push({ field: 'role', message: 'Select at least one role.' });
      if (probs.length) return { ok: false, message: probs[0].message, field: probs[0].field, problems: probs };
      u = findUser(users, email);
      if (u && u.status !== 'removed') return { ok: false, field: 'email', message: 'Enter another email. ' + u.email + ' already has access.' };
      if (u) { u.name = safeCell(name); u.roles = rl; delete u.role; u.status = 'invited'; u.lastActive = ''; return { ok: true, user: u, message: 'User added: ' + u.name + '.' }; }
      u = { name: safeCell(name), email: email, roles: rl, status: 'invited', lastActive: '' };
      users.push(u);
      return { ok: true, user: u, message: 'User added: ' + u.name + '.' };
    }
    u = findUser(users, a.email);
    if (op === 'restore' && u && u.status === 'removed') {
      var rr = cleanRoles(a) || userRoles(u);
      u.roles = rr; delete u.role; u.status = u.prevStatus || 'invited'; delete u.prevStatus;
      return { ok: true, user: u, message: u.name + ' has access again.' };
    }
    if (!u || u.status === 'removed') return { ok: false, message: 'That person was not found.' };
    var lastOwner = userRoles(u).indexOf('owner') > -1 && activeOwners(users).length < 2;
    if (op === 'changeRole' || op === 'setRoles') {
      var nr = cleanRoles(a);
      if (!nr) return { ok: false, field: 'role', message: 'Select at least one role.' };
      if (lastOwner && nr.indexOf('owner') < 0) return { ok: false, message: 'There must be at least one Owner. Make someone else an Owner first.' };
      u.roles = nr; delete u.role;
      return { ok: true, user: u, message: u.name + ' is now ' + roleText(u.roles) + '.' };
    }
    if (op === 'remove') {
      if (String(u.email).toLowerCase() === String(actorEmail).toLowerCase()) return { ok: false, message: 'You cannot remove your own access.' };
      if (lastOwner) return { ok: false, message: 'There must be at least one Owner.' };
      u.prevStatus = u.status; u.status = 'removed';
      return { ok: true, user: u, message: u.name + ' no longer has access.' };
    }
    return { ok: false, message: 'That change is not known.' };
  }
  /** Customer cancel from the private link: the token must match, and only before the cutoff. */
  function customerCancelOk(order, token, event, nowMs) {
    if (!order || !token || order.token !== token) return { ok: false, message: NO_ACCESS };
    if (nowMs >= toMs(event.cutoff)) return { ok: false, message: 'Orders for this pickup day are closed.' };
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
  /** Start of a pickup slot label like "10:00 am to 11:00 am", in minutes, so slots sort in time order. */
  /** Minutes after midnight when the pickup time ends ("9:00 am to 10:00 am" gives 600). A single time counts as its own end. */
  function slotEndMinutes(label) {
    var all = String(label || '').match(/(\d{1,2}):(\d{2})\s*(am|pm)/ig) || [];
    return all.length ? slotMinutes(all[all.length - 1]) : 0;
  }
  function slotMinutes(label) {
    var m = /(\d{1,2}):(\d{2})\s*(am|pm)/i.exec(String(label || ''));
    if (!m) return 0;
    return ((+m[1]) % 12 + (/pm/i.test(m[3]) ? 12 : 0)) * 60 + (+m[2]);
  }
  /**
   * Baked stock goes to orders in pickup-time order. Orders already packed or picked up use their share first.
   * An order whose items are all covered is ready to pack. An earlier order that is short keeps the stock it needs, so a later order cannot jump the queue.
   * Returns { orderNumber: '' } when ready, or a plain message when it still waits.
   */
  function bakeAllocation(orders, menu, eventId) {
    var left = {}, names = {}, out = {};
    menu.forEach(function (m) { if (m.eventId === eventId) { left[m.sku] = m.baked || 0; names[m.sku] = m.name; } });
    var live = orders.filter(function (o) { return o.eventId === eventId && o.status !== 'cancelled'; });
    live.filter(function (o) { return o.packedAt || o.status === 'collected' || o.status === 'no-show'; }).forEach(function (o) {
      o.lines.forEach(function (l) { left[l.sku] = (left[l.sku] || 0) - l.qty; }); out[o.orderNumber] = '';
    });
    live.filter(function (o) { return !(o.packedAt || o.status === 'collected' || o.status === 'no-show'); })
      .sort(function (a, b) { return (slotMinutes(a.slot) - slotMinutes(b.slot)) || (a.orderNumber < b.orderNumber ? -1 : 1); })
      .forEach(function (o) {
        var short = o.lines.filter(function (l) { return (left[l.sku] || 0) < l.qty; })[0];
        if (!short) { o.lines.forEach(function (l) { left[l.sku] -= l.qty; }); out[o.orderNumber] = ''; return; }
        out[o.orderNumber] = 'Bake the items first. ' + (names[short.sku] || short.sku) + ': ' + Math.max(0, left[short.sku] || 0) + ' baked for this order, ' + short.qty + ' needed.';
        o.lines.forEach(function (l) { if ((left[l.sku] || 0) < l.qty) left[l.sku] = 0; });
      });
    return out;
  }
  /** Is every item of this order baked and set aside for it? Returns '' or a plain message. */
  function bakedGate(order, orders, menu) {
    if (order.status === 'cancelled') return '';
    var g = bakeAllocation(orders, menu, order.eventId)[order.orderNumber];
    return g === undefined ? '' : g;
  }
  /** What an order is, in plain words: waiting-not-packed, ready, collected, noshow, cancelled. */
  function orderStage(o) {
    return o.status === 'new' ? (o.packedAt ? 'ready' : 'notpacked') : o.status === 'collected' ? 'collected' : o.status === 'no-show' ? 'noshow' : 'cancelled';
  }
  /** A reconciled or closed day is locked: nothing on it changes until the owner reopens it. */
  function dayLocked(store, ev) { return !!ev && (String(ev.status).toLowerCase() === 'done' || !!(store && store.getRecon && store.getRecon(ev.id))); }
  function lockedMessage(ev) { var d = ev ? new Date(toMs(ev.pickup != null ? ev.pickup : ev.pickupDate)) : null; return 'Reopen ' + (!d || isNaN(d.getTime()) ? 'the day' : ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][d.getMonth()] + ' ' + d.getDate()) + ' to change this.'; }
  /** The one sentence for orders that still wait on a past pickup day, used by Reconcile and Close day. */
  function waitingMessage(n) { return 'Mark the ' + n + ' waiting order' + (n === 1 ? '' : 's') + ' as picked up or not picked up.'; }
  /** Kitchen sets how many of one item are baked. */
  function* bakeGen(store, req, opts) {
    opts = opts || {};
    var acc = checkAccess(store.getUsers ? store.getUsers() : [], req.actor, 'action:bake');
    if (!acc.ok) return { ok: false, code: 'NO_ACCESS', message: acc.message };
    yield { op: 'lock', what: 'asks for the one-at-a-time lock' };
    var ev = store.getEvent(req.eventId);
    if (dayLocked(store, ev)) return { ok: false, code: 'LOCKED', message: lockedMessage(ev) };
    var row = productionProgress(store.getOrders(req.eventId), store.menuAll ? store.menuAll() : store.getMenu(req.eventId), req.eventId).rows.filter(function (r) { return r.sku === req.sku; })[0];
    if (!row) return { ok: false, code: 'NOT_FOUND', message: 'Nobody has ordered that item for this pickup day.' };
    var n = Number(req.baked);
    if (req.baked === '' || req.baked == null || !isFinite(n) || n !== Math.floor(n) || n < 0 || n > row.qty)
      return { ok: false, code: 'VALUE', message: 'Enter a whole number from 0 to ' + row.qty + ' for Baked.' };
    yield { op: 'write', what: 'saves how many are baked' };
    store.setBaked(req.eventId, req.sku, n);
    return { ok: true, baked: n, qty: row.qty, status: bakeStatus(row.qty, n) };
  }

  /** Counter staff actions. Returns {ok, fields} or {ok:false, message}. Pure: the store applies the fields. */
  function actionOrder(order, action, opts) {
    opts = opts || {};
    var st = order.status;
    if (st === 'cancelled') return { ok: false, message: 'This order was cancelled. It cannot be changed.' };
    if (action === 'pack') {
      if (st !== 'new') return { ok: false, message: 'Only an order not yet picked up can be packed.' };
      if (order.packedAt) return { ok: false, message: 'This order is already packed.' };
      if (opts.bakedGate) return { ok: false, message: opts.bakedGate };
      return { ok: true, fields: { packedAt: new Date(opts.now || Date.now()).toISOString() } };
    }
    if (action === 'unpack') {
      if (st === 'collected') return { ok: false, message: 'This order was already picked up, so it cannot be unpacked.' };
      if (st !== 'new') return { ok: false, message: 'Only an order not yet picked up can be unpacked.' };
      if (!order.packedAt) return { ok: false, message: 'This order is not packed.' };
      return { ok: true, fields: { packedAt: '' } };
    }
    if (action === 'uncredit') {
      if (st !== 'no-show' || payState(order) !== 'credit') return { ok: false, message: 'Only an order kept as store credit can be set back.' };
      return { ok: true, fields: { status: 'new', collectedAt: '', payment: basePayment(order), payNote: '' } };
    }
    if (action === 'collect') {
      if (st === 'collected') return { ok: false, message: 'This order is already picked up.' };
      if (st === 'no-show') {
        // Fixes a pickup the counter forgot to record: the order is picked up after all, so any store credit goes back.
        if (payState(order) === 'refunded') return { ok: false, message: 'This payment was already refunded, so the order cannot be marked picked up.' };
        return { ok: true, fields: { status: 'collected', collectedAt: new Date(opts.now || Date.now()).toISOString(), noshowAt: '', payment: basePayment(order), payNote: '' } };
      }
      if (st === 'new' && !order.packedAt) return { ok: false, message: 'This order is not packed yet. Packing marks it packed first.' };
      return { ok: true, fields: { status: 'collected', collectedAt: new Date(opts.now || Date.now()).toISOString() } };
    }
    if (action === 'noshow') {
      if (st !== 'new') return { ok: false, message: 'Only an order not yet picked up can be marked not picked up.' };
      // The owner's no-show setting decides. The customer already paid, so the money is kept as credit or refunded.
      if (opts.policy === 'refund') return { ok: true, fields: { status: 'no-show', collectedAt: '', noshowAt: new Date(opts.now || Date.now()).toISOString(), payment: 'Card online (refunded)', refundedAt: new Date(opts.now || Date.now()).toISOString(), refundedBy: 'Automatic (no-show setting)', payNote: '' } };
      return { ok: true, fields: { status: 'no-show', collectedAt: '', noshowAt: new Date(opts.now || Date.now()).toISOString(), payment: 'Card online (credit)', payNote: '' } };
    }
    if (action === 'undo') {
      if (st === 'new') return { ok: false, message: 'This order is not yet picked up. There is nothing to undo.' };
      if (payState(order) === 'refunded') return { ok: false, message: 'This payment was already refunded, so the order cannot go back to Ready for pickup.' };
      if (payState(order) === 'credit') return { ok: true, fields: { status: 'new', collectedAt: '', payment: basePayment(order), payNote: '' } };
      return { ok: true, fields: { status: 'new', collectedAt: '' } };
    }
    if (action === 'refund') {
      // Only for one order the owner decides to change from credit to refund. A refund cannot be undone.
      if (st !== 'no-show' || payState(order) !== 'credit') return { ok: false, message: 'Only an order kept as store credit can be changed to a refund.' };
      return { ok: true, fields: { payment: 'Card online (refunded)', refundedAt: new Date(opts.now || Date.now()).toISOString(), refundedBy: opts.by || '', payNote: String(opts.note || '').trim().slice(0, 200) } };
    }
    if (action === 'cancel') {
      if (st !== 'new') return { ok: false, message: 'Only an order not yet picked up can be cancelled. Press Undo first.' };
      // The card part is refunded. Credit used on the order goes back on the customer's balance.
      if (order.paidCents > 0) return { ok: true, fields: { status: 'cancelled', payment: 'Card online (refunded)', refundedAt: new Date(opts.now || Date.now()).toISOString(), refundedBy: opts.by || 'Customer', collectedAt: '' } };
      return { ok: true, fields: { status: 'cancelled', collectedAt: '' } };
    }
    return { ok: false, message: 'That action is not known.' };
  }



  /** Plain plain message, or '' when the discount rule is fine. */
  function discountProblems(r) {
    var p = Number(r.percent), n = Number(r.minItems), out = [];
    if (r.percent === '' || r.percent == null || !isFinite(p) || p !== Math.floor(p) || p < 1 || p > 50) out.push({ field: 'percent', message: 'Enter a whole number from 1 to 50 for % off.' });
    if (r.minItems === '' || r.minItems == null || !isFinite(n) || n !== Math.floor(n) || n < 2 || n > 99) out.push({ field: 'minItems', message: 'Enter a whole number from 2 to 99 for the number of items.' });
    return out;
  }
  function checkDiscountRule(r) {
    var p = Number(r.percent), n = Number(r.minItems);
    if (r.percent === '' || r.percent == null || !isFinite(p) || p !== Math.floor(p) || p < 1 || p > 50) return 'Enter a whole number from 1 to 50 for % off.';
    if (r.minItems === '' || r.minItems == null || !isFinite(n) || n !== Math.floor(n) || n < 2 || n > 99) return 'Enter a whole number from 2 to 99 for the number of items.';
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

  /** Owner chooses what happens to a paid order that is not picked up. Applies to new Not picked up marks. Logged. */
  function* setPolicyGen(store, req, opts) {
    opts = opts || {};
    var nowMs = typeof opts.now === 'function' ? opts.now() : Date.now();
    var users = store.getUsers ? store.getUsers() : [], acc = checkAccess(users, req.actor, 'action:policy');
    if (!acc.ok) return { ok: false, code: 'NO_ACCESS', message: acc.message };
    if (NOSHOW_POLICIES.indexOf(req.policy) < 0) return { ok: false, code: 'CHECK', message: 'Select what happens to an order that is not picked up.' };
    yield { op: 'lock', what: 'asks for the one-at-a-time lock' };
    var who = findUser(users, req.actor);
    yield { op: 'write', what: 'saves the setting and the log line' };
    store.saveNoshowPolicy(req.policy, who ? who.name : String(req.actor), new Date(nowMs).toISOString());
    return { ok: true, policy: req.policy };
  }

  /* ---------- net sales and end-of-day reconciliation ---------- */
  /**
   * Sales for one pickup day. Every order is paid when it is placed (card, store credit, or both).
   * Net sales = gross - discounts - refunds. Refunds include no-shows kept as store credit (a refund to store credit).
   * cardNetCents is what the payment provider should pay out. creditNetCents is store credit used less store credit issued.
   */
  function takings(orders, eventId) {
    var out = { orders: 0, paidOrders: 0, cardCents: 0, discountCents: 0, grossCents: 0, refundCents: 0, refundCardCents: 0, refundCreditCents: 0,
      netCents: 0, cardNetCents: 0, creditNetCents: 0, creditUsedCents: 0 };
    orders.forEach(function (o) {
      if (o.eventId !== eventId) return;
      var card = o.paidCents || 0, cred = o.creditUsedCents || 0, total = o.totalCents != null ? o.totalCents : card + cred, disc = o.discountCents || 0, st = payState(o);
      var gone = o.status === 'cancelled' || st === 'refunded', toCredit = o.status === 'no-show' && st === 'credit';
      out.paidOrders++; out.cardCents += card; out.creditUsedCents += cred; out.discountCents += disc; out.grossCents += total + disc;
      if (gone) { out.refundCents += total; out.refundCardCents += card; out.refundCreditCents += cred; } else out.orders++;
      if (toCredit) { out.refundCents += total; out.refundCreditCents += total; }   // a no-show kept as credit is a refund to store credit
    });
    out.netCents = out.grossCents - out.discountCents - out.refundCents;
    out.cardNetCents = out.cardCents - out.refundCardCents;        // what the payment provider should pay out
    out.creditNetCents = out.creditUsedCents - out.refundCreditCents;
    return out;
  }
  /** Store credit owed to customers right now, and how many customers hold some. */
  function creditOwed(orders, getEvent, asOfMs) {
    if (asOfMs != null) {
      orders = (orders || []).filter(function (o) { return !o.createdAt || toMs(o.createdAt) <= asOfMs; }).map(function (o) {
        if (o.status !== 'no-show') return o;
        var ev = getEvent ? getEvent(o.eventId) : null, at = o.noshowAt ? toMs(o.noshowAt) : (ev ? toMs(ev.pickup != null ? ev.pickup : ev.pickupDate) + 86400000 : 0);
        if (at <= asOfMs) return o;
        var c = {}; for (var k in o) c[k] = o[k]; c.status = 'new'; c.payment = basePayment(o); return c;
      });
    }
    var seen = {}, cents = 0, n = 0;
    (orders || []).forEach(function (o) {
      var e = String(o.email || '').toLowerCase(); if (!e || seen[e]) return; seen[e] = 1;
      var c = creditBalance(orders, e, getEvent).cents; if (c > 0) { cents += c; n++; }
    });
    return { cents: cents, customers: n };
  }
  /**
   * Compare the payment provider's payout with what arrived. input = { expectedCents, receivedCents, note }.
   * Any difference needs a note. Returns { ok, netCents, expectedCents, receivedCents, diffCents, note, problems, items }.
   */
  function reconcile(t, input) {
    var problems = [], items = [], e = input.expectedCents, r = input.receivedCents, note = String(input.note || '').trim();
    function bad(field, msg) { problems.push(msg); items.push({ field: field, message: msg }); }
    var haveE = typeof e === 'number' && isFinite(e) && e >= 0, haveR = typeof r === 'number' && isFinite(r) && r >= 0;
    if (!haveE) bad('expected', 'Write the expected payout from the payment provider, like 76.80.');
    if (!haveR) bad('received', 'Write the amount received, like 76.80.');
    var diff = haveE && haveR ? r - e : null;
    if (diff !== null && diff !== 0 && !note) bad('note', 'Enter the reason for the ' + formatCents(Math.abs(diff)) + ' difference.');
    return { ok: problems.length === 0, netCents: t.netCents, expectedCents: haveE ? e : null, receivedCents: haveR ? r : null, diffCents: diff, note: note, problems: problems, items: items };
  }
  /** Owner marks the day reconciled. Records who and when. The day's payments are then locked. */
  function* reconcileGen(store, req, opts) {
    opts = opts || {};
    var nowMs = typeof opts.now === 'function' ? opts.now() : Date.now();
    var users = store.getUsers ? store.getUsers() : [], acc = checkAccess(users, req.actor, 'action:reconcile');
    if (!acc.ok) return { ok: false, code: 'NO_ACCESS', message: acc.message };
    yield { op: 'lock', what: 'asks for the one-at-a-time lock' };
    var ev = store.getEvent(req.eventId);
    if (!ev) return { ok: false, code: 'NOT_FOUND', message: 'That pickup day was not found.' };
    if (String(ev.status).toLowerCase() === 'done' || store.getRecon(req.eventId)) return { ok: false, code: 'LOCKED', message: 'This day is already reconciled.' };
    if (String(ev.status).toLowerCase() === 'draft' || isOpen(ev, nowMs)) return { ok: false, code: 'STATE', message: 'Close orders for ' + ev.name + ' before you reconcile its payments.' };
    if (toMs(ev.pickup) > nowMs) return { ok: false, code: 'STATE', message: 'Reconcile ' + ev.name + ' after the pickup day.' };
    var waiting = store.getOrders(req.eventId).filter(function (o) { return o.status === 'new'; }).length;
    if (waiting) return { ok: false, code: 'WAITING', message: waitingMessage(waiting) };
    var r = reconcile(takings(store.getOrders(req.eventId), req.eventId), req);
    if (!r.ok) return { ok: false, code: 'CHECK', message: r.problems[0], problems: r.problems, items: r.items };
    var who = findUser(users, req.actor);
    yield { op: 'write', what: 'saves the reconciliation' };
    var rec = { netCents: r.netCents, expectedCents: r.expectedCents, receivedCents: r.receivedCents, diffCents: r.diffCents, note: r.note, by: who ? who.name : String(req.actor), byEmail: String(req.actor), at: new Date(nowMs).toISOString() };
    store.saveRecon(req.eventId, rec);
    return { ok: true, recon: rec };
  }

  /** Same one-at-a-time rule for staff actions, so two counter devices cannot both mark the same order. */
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
    if (!order) return { ok: false, code: 'NOT_FOUND', message: 'That order number was not found.' };
    if (req.token) {
      var c = customerCancelOk(order, req.token, store.getEvent(order.eventId), nowMs);
      if (!c.ok) return { ok: false, code: 'NO_ACCESS', message: c.message };
    }
    var evt = store.getEvent(order.eventId);
    if (dayLocked(store, evt)) return { ok: false, code: 'LOCKED', message: lockedMessage(evt) };
    var who = findUser(store.getUsers ? store.getUsers() : [], req.actor);
    if (req.action === 'undo' || req.action === 'uncredit' || req.action === 'refund') {
      // Credit that was already spent on a later order cannot be taken back.
      var cur = order.status === 'no-show' && payState(order) === 'credit' && store.getOrders ? creditBalance(store.getOrders(), order.email, function (id) { return store.getEvent(id); }) : null;
      if (cur && cur.rawCents - order.totalCents + (req.action === 'refund' ? (order.creditUsedCents || 0) : 0) < 0) return { ok: false, code: 'STATE', message: 'The customer already used this credit on another order, so it cannot be changed.' };
    }
    var policy = store.getNoshowPolicy ? store.getNoshowPolicy() : DEFAULT_POLICY;
    var r = actionOrder(order, req.action, { note: req.note, policy: policy, now: nowMs, by: who ? who.name : '', bakedGate: req.action === 'pack' ? bakedGate(order, store.getOrders(order.eventId), store.menuAll ? store.menuAll() : store.getMenu(order.eventId)) : '' });
    if (!r.ok) return { ok: false, code: 'STATE', message: r.message };
    var byKey = { pack: 'packedBy', collect: 'collectedBy', noshow: 'noshowBy' }[req.action];
    if (byKey && who) r.fields[byKey] = who.name;
    yield { op: 'write', what: 'saves the change to the order' };
    return { ok: true, order: store.updateOrder(req.orderNumber, r.fields) };
  }


  /* ---------- end of the pickup day ---------- */
  /** The day's numbers. Cancelled orders are left out. net sales = card payments for the day minus refunds (one rule, shared with Reports). */
  function daySummary(orders, menu, eventId) {
    var t = salesReport(orders, menu, [eventId]).totals;
    return { orders: t.orders, sold: t.ordered, collectedOrders: t.collectedOrders, collected: t.collected, notCollectedOrders: t.noshowOrders,
      notCollected: t.uncollected, waiting: t.waiting, wasteCents: t.wasteCents, netSalesCents: takings(orders, eventId).netCents, cardNetCents: takings(orders, eventId).cardNetCents, creditNetCents: takings(orders, eventId).creditNetCents };
  }
  /** '' when the day can be closed, else a plain plain message. */
  function closeDayCheck(event, orders, menu, nowMs, recon) {
    if (!event) return 'That pickup day was not found.';
    if (String(event.status).toLowerCase() === 'done') return 'This day is already closed.';
    if (String(event.status).toLowerCase() === 'draft') return 'This pickup day was never opened for orders.';
    if (isOpen(event, nowMs)) return 'Orders are still open for ' + event.name + '. Close orders in Maintain pickup days first.';
    var w = daySummary(orders, menu, event.id).waiting, n = orders.filter(function (o) { return o.eventId === event.id && o.status === 'new'; }).length;
    if (n > 0 || w > 0) return waitingMessage(n || 1);
    if (!recon) { var pd = new Date(toMs(event.pickup)); return 'Reconcile ' + ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][pd.getMonth()] + ' ' + pd.getDate() + ' first.'; }
    return '';
  }
  /** Owner closes the day: the summary is saved with the day and the day is locked. Same lock as orders. */
  /** Owner reopens a reconciliation, or a closed day (which reopens its reconciliation too). A reason is required and logged. */
  function* reopenGen(store, req, opts) {
    opts = opts || {};
    var nowMs = typeof opts.now === 'function' ? opts.now() : Date.now();
    var users = store.getUsers ? store.getUsers() : [], acc = checkAccess(users, req.actor, 'action:reopen');
    if (!acc.ok) return { ok: false, code: 'NO_ACCESS', message: acc.message };
    yield { op: 'lock', what: 'asks for the one-at-a-time lock' };
    var ev = store.getEvent(req.eventId);
    if (!ev) return { ok: false, code: 'NOT_FOUND', message: 'That pickup day was not found.' };
    var wasDone = String(ev.status).toLowerCase() === 'done';
    if (!wasDone && !store.getRecon(req.eventId)) return { ok: false, code: 'STATE', message: 'There is nothing to reopen.' };
    var reason = String(req.reason || '').trim();
    if (!reason) return { ok: false, code: 'CHECK', field: 'reason', message: 'Enter a reason for reopening.' };
    var who = findUser(users, req.actor);
    yield { op: 'write', what: wasDone ? 'reopens the day and the reconciliation, and logs the reason' : 'reopens the reconciliation and logs the reason' };
    if (wasDone) store.reopenEvent(req.eventId);
    store.clearRecon(req.eventId, { by: who ? who.name : String(req.actor), at: new Date(nowMs).toISOString(), reason: reason.slice(0, 300) });
    return { ok: true };
  }
  /** Why a day cannot be reconciled yet, in plain words. Empty text means it can. link says where to look. */
  function reconcileBlock(event, orders, nowMs, cutText) {
    if (!event) return { text: '', link: '' };
    if (String(event.status).toLowerCase() === 'draft') return { text: 'This pickup day has not opened for orders yet.', link: 'dates' };
    if (toMs(event.pickup) > nowMs) return { text: 'Reconcile after the pickup day.', link: 'dates', upcoming: true };
    if (isOpen(event, nowMs)) return { text: 'Orders close ' + cutText + '. Reconcile after that.', link: 'dates' };
    var n = orders.filter(function (o) { return o.eventId === event.id && o.status === 'new'; }).length;
    if (n) return { text: waitingMessage(n), link: 'orders' };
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

  /** Sales and waste by item. eventIds = list of pickup days, or null for all. */
  function salesReport(orders, menu, eventIds) {
    var price = {}, name = {};
    menu.forEach(function (m) { price[m.eventId + '|' + m.sku] = m.priceCents; if (!name[m.sku]) name[m.sku] = m.name; });
    var rows = {}, t = { discountOrders: {}, orders: 0, collectedOrders: 0, noshowOrders: 0, ordered: 0, collected: 0, uncollected: 0, waiting: 0, grossCents: 0, discountCents: 0, netCents: 0, wasteCents: 0 };
    orders.forEach(function (o) {
      if (o.status === 'cancelled' || (eventIds && eventIds.indexOf(o.eventId) < 0)) return;
      t.orders++;
      var gross = 0, sub = 0, kept = payState(o) === 'paid', given = 0, paidTot = o.totalCents || 0;
      o.lines.forEach(function (l) { sub += (price[o.eventId + '|' + l.sku] || 0) * l.qty; });
      o.lines.forEach(function (l, i) {
        var r = rows[l.sku] || (rows[l.sku] = { sku: l.sku, name: name[l.sku] || l.sku, ordered: 0, collected: 0, uncollected: 0, waiting: 0, salesCents: 0, netSalesCents: 0, wasteCents: 0 });
        var p = price[o.eventId + '|' + l.sku] || 0;
        r.ordered += l.qty; t.ordered += l.qty;
        if (kept && sub > 0) { var part = i === o.lines.length - 1 ? paidTot - given : Math.round(paidTot * p * l.qty / sub); given += part; r.netSalesCents += part; }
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
  /** '' when the weekday in a pickup day's name matches its date, else a plain plain message. */
  function weekdayMismatch(e) {
    var pick = toMs(e.pickup != null ? e.pickup : e.pickupDate);
    if (isNaN(pick)) return '';
    var raw = e.pickup != null ? e.pickup : e.pickupDate, ymd = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(raw));
    var actual = WEEKDAYS[(ymd ? new Date(+ymd[1], +ymd[2] - 1, +ymd[3]) : new Date(pick)).getDay()], said = null;
    WEEKDAYS.forEach(function (d) { if (new RegExp('\\b' + d + '\\b', 'i').test(String(e.name || ''))) said = d; });
    return said && said !== actual ? '' + e.name + ' says ' + said + ' but the pickup day is a ' + actual + '. Change the name or the date.' : '';
  }

  /* ---------- report periods (US weeks start on Sunday) ---------- */
  function dayStart(ms) { var d = new Date(ms); d.setHours(0, 0, 0, 0); return d; }
  /** kind: thisweek, lastweek, thismonth, lastmonth, thisquarter, thisyear, custom. For custom pass from and to as yyyy-mm-dd. Returns { ok, from, to (ms, whole days), message }. */
  function periodRange(kind, nowMs, fromStr, toStr) {
    var t = dayStart(nowMs), a, b;
    if (kind === 'thisweek' || kind === 'lastweek') {
      a = new Date(t); a.setDate(a.getDate() - a.getDay() - (kind === 'lastweek' ? 7 : 0));
      b = new Date(a); b.setDate(b.getDate() + 6);
    } else if (kind === 'thismonth' || kind === 'lastmonth') {
      var off = kind === 'lastmonth' ? -1 : 0;
      a = new Date(t.getFullYear(), t.getMonth() + off, 1); b = new Date(t.getFullYear(), t.getMonth() + off + 1, 0);
    } else if (kind === 'thisquarter') {
      var q0 = Math.floor(t.getMonth() / 3) * 3; a = new Date(t.getFullYear(), q0, 1); b = new Date(t.getFullYear(), q0 + 3, 0);
    } else if (kind === 'thisyear') {
      a = new Date(t.getFullYear(), 0, 1); b = new Date(t.getFullYear(), 11, 31);
    } else {
      var re = /^(\d{4})-(\d{2})-(\d{2})$/, fa = re.exec(String(fromStr || '')), fb = re.exec(String(toStr || ''));
      if (!fa || !fb) return { ok: false, message: 'Enter a From date and a To date.' };
      a = new Date(+fa[1], +fa[2] - 1, +fa[3]); b = new Date(+fb[1], +fb[2] - 1, +fb[3]);
      if (b < a) return { ok: false, message: 'Enter a From date before the To date.' };
    }
    var end = new Date(b); end.setHours(23, 59, 59, 999);
    return { ok: true, from: a.getTime(), to: end.getTime() };
  }
  /** Pickup days (not drafts) whose pickup day is inside the period. */
  function eventsInPeriod(events, range) {
    return events.filter(function (e) { var p = toMs(e.pickup != null ? e.pickup : e.pickupDate); return String(e.status).toLowerCase() !== 'draft' && p >= range.from && p <= range.to; });
  }

  /** Admin data checks. Returns a list of {eventId, message}; empty means all clear. */
  function checkSetup(events, menu) {
    var out = [];
    events.forEach(function (e) {
      var nm = e.name || e.id, items = menu.filter(function (m) { return m.eventId === e.id && m.active !== false; });
      function bad(msg) { out.push({ eventId: e.id, message: msg }); }
      if (!String(e.name || '').trim()) bad('Give pickup day ' + e.id + ' a name.');
      if (!e.slots || !e.slots.length) bad('Add at least one pickup time to ' + nm + '.');
      else e.slots.forEach(function (s) { if (!(s.capacity >= 1)) bad('Set how many orders the ' + s.label + ' pickup time can take for ' + nm + '.'); });
      var cut = toMs(e.cutoff), pick = toMs(e.pickup != null ? e.pickup : e.pickupDate);
      if (isNaN(cut)) bad('Set a valid order cutoff for ' + nm + '.');
      else if (!isNaN(pick) && cut > pick) bad('The order cutoff for ' + nm + ' must be before the pickup day.');
      var wd = weekdayMismatch(e);
      if (wd) bad(wd);
      if (!items.length) bad('Add at least one item to ' + nm + '.');
      var seen = {};
      items.forEach(function (m) {
        if (seen[m.sku]) bad('' + m.name + ' appears twice on ' + nm + '.'); seen[m.sku] = true;
        if (!(m.priceCents >= 1)) bad('Set a price for ' + m.name + ' on ' + nm + '.');
        if (!(m.stock >= 0) || m.stock !== Math.floor(m.stock)) bad('Stock for ' + m.name + ' on ' + nm + ' must be a whole number, 0 or more.');
        if (!(m.maxPerOrder >= 1)) bad('Max per order for ' + m.name + ' on ' + nm + ' must be 1 or more.');
      });
    });
    return out;
  }

  var IMAGE_TYPES = ['image/jpeg', 'image/png'], IMAGE_MAX_BYTES = 2 * 1024 * 1024;
  // Check a product image before it is kept. Returns '' when fine, else a plain plain message.
  function checkImage(file) {
    if (!file || !file.name) return 'Choose an image file.';
    if (IMAGE_TYPES.indexOf(String(file.type || '').toLowerCase()) < 0) return 'The image must be a JPEG or PNG file.';
    if (!(file.size > 0)) return 'This image file is empty. Choose another one.';
    if (file.size > IMAGE_MAX_BYTES) return 'The image is over 2 MB. Choose a smaller file.';
    return '';
  }

  return {
    ROLES: ROLES, STAFF_ROLES: STAFF_ROLES, ROLE_LABELS: ROLE_LABELS, ROLE_VIEWS: ROLE_VIEWS, ROLE_INFO: ROLE_INFO, NO_ACCESS: NO_ACCESS,
    makeToken: makeToken, findUser: findUser, roleOf: roleOf, canView: canView, canDo: canDo, viewsOf: viewsOf, userRoles: userRoles, roleText: roleText, checkAccess: checkAccess, signIn: signIn, manageUsers: manageUsers, customerCancelOk: customerCancelOk,
    bakeStatus: bakeStatus, productionProgress: productionProgress, bakedGate: bakedGate, bakeAllocation: bakeAllocation, slotMinutes: slotMinutes, slotEndMinutes: slotEndMinutes, orderStage: orderStage, bakeGen: bakeGen,
    takings: takings, creditOwed: creditOwed, reconcile: reconcile, setPolicyGen: setPolicyGen, creditBalance: creditBalance, NOSHOW_POLICIES: NOSHOW_POLICIES, DEFAULT_POLICY: DEFAULT_POLICY, POLICY_LABELS: POLICY_LABELS, basePayment: basePayment, reconcileGen: reconcileGen,
    daySummary: daySummary, closeDayCheck: closeDayCheck, closeDayGen: closeDayGen, reopenGen: reopenGen, reconcileBlock: reconcileBlock,
    DEFAULT_DISCOUNT: DEFAULT_DISCOUNT, checkDiscountRule: checkDiscountRule, setDiscountGen: setDiscountGen,
    weekdayMismatch: weekdayMismatch, periodRange: periodRange, eventsInPeriod: eventsInPeriod,
    checkImage: checkImage, IMAGE_MAX_BYTES: IMAGE_MAX_BYTES,
    payState: payState, dayLocked: dayLocked, lockedMessage: lockedMessage, waitingMessage: waitingMessage, paidOnline: paidOnline, demoCode: demoCode, customerSignIn: customerSignIn, ordersOfCustomer: ordersOfCustomer, orderProgress: orderProgress, nextOpenEvent: nextOpenEvent, productionList: productionList, packingList: packingList, pickupCounts: pickupCounts, actionOrder: actionOrder, actionGen: actionGen, ratePercent: ratePercent, salesReport: salesReport, bestSellers: bestSellers, checkSetup: checkSetup, ordersFor: ordersFor,
    LOW_STOCK_AT: LOW_STOCK_AT, BUNDLE_MIN_ITEMS: BUNDLE_MIN_ITEMS, BUNDLE_PERCENT: BUNDLE_PERCENT,
    toCents: toCents, formatCents: formatCents, percentOf: percentOf,
    stockLeft: stockLeft, itemStatus: itemStatus, isOpen: isOpen, toMs: toMs,
    computeTotals: computeTotals, checkForm: checkForm, safeCell: safeCell, nextOrderNumber: nextOrderNumber,
    orderGen: orderGen, runSync: runSync, runInterleaved: runInterleaved, stockMessage: stockMessage
  };
})();
