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
  function computeTotals(lines, menu) {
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
    var saving = units >= BUNDLE_MIN_ITEMS ? percentOf(subtotal, BUNDLE_PERCENT) : 0;
    return { lines: out, units: units, subtotalCents: subtotal, savingCents: saving, totalCents: subtotal - saving };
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
      if (q > m.maxPerOrder) { errs.push({ field: 'items', sku: l.sku, message: 'Fix: the limit for ' + m.name + ' is ' + m.maxPerOrder + ' per order. Lower the number.' }); continue; }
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
    var totals = computeTotals(lines, menu);

    yield { op: 'think', what: 'stock looks fine, getting ready to save' };

    yield { op: 'write', what: 'writes the order into the log' };
    var saved = store.appendOrder({
      ref: req.ref, eventId: req.eventId, createdAt: new Date(nowMs).toISOString(),
      name: safeCell(String(req.name).trim()), email: safeCell(String(req.email).trim()),
      slot: req.slot, notes: safeCell(String(req.notes || '').trim()),
      lines: lines, totalCents: totals.totalCents, payment: 'Pay at pickup', status: 'new'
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
  var PAYMENT_METHODS = ['Cash', 'Zelle', 'Venmo'];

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

  /** Counter staff actions. Returns {ok, fields} or {ok:false, message}. Pure: the store applies the fields. */
  function actionOrder(order, action, opts) {
    opts = opts || {};
    var st = order.status;
    if (st === 'cancelled') return { ok: false, message: 'Fix: this order was cancelled. It cannot be changed.' };
    if (action === 'collect') {
      if (st === 'collected') return { ok: false, message: 'Fix: this order is already collected and paid.' };
      if (st === 'no-show') return { ok: false, message: 'Fix: this order is marked not collected. Press Undo first.' };
      if (PAYMENT_METHODS.indexOf(opts.method) < 0) return { ok: false, message: 'Fix: choose how the customer paid: Cash, Zelle or Venmo.' };
      return { ok: true, fields: { status: 'collected', paymentMethod: opts.method, paidCents: order.totalCents, collectedAt: new Date(opts.now || Date.now()).toISOString() } };
    }
    if (action === 'noshow') {
      if (st !== 'new') return { ok: false, message: 'Fix: only an order still waiting to be collected can be marked not collected.' };
      return { ok: true, fields: { status: 'no-show', paymentMethod: '', paidCents: 0, collectedAt: '' } };
    }
    if (action === 'undo') {
      if (st === 'new') return { ok: false, message: 'Fix: this order is still waiting to be collected. There is nothing to undo.' };
      return { ok: true, fields: { status: 'new', paymentMethod: '', paidCents: 0, collectedAt: '' } };
    }
    if (action === 'cancel') {
      if (st !== 'new') return { ok: false, message: 'Fix: only an order still waiting to be collected can be cancelled. Press Undo first.' };
      return { ok: true, fields: { status: 'cancelled', paymentMethod: '', paidCents: 0, collectedAt: '' } };
    }
    return { ok: false, message: 'Fix: that action is not known.' };
  }

  /** Same one-at-a-time rule for staff actions, so two counter devices cannot both take payment. */
  function* actionGen(store, req, opts) {
    opts = opts || {};
    yield { op: 'lock', what: 'asks for the one-at-a-time lock' };
    yield { op: 'read', what: 'reads the order' };
    var order = store.getOrder(req.orderNumber);
    if (!order) return { ok: false, code: 'NOT_FOUND', message: 'Fix: that order number was not found.' };
    var r = actionOrder(order, req.action, { method: req.method, now: typeof opts.now === 'function' ? opts.now() : Date.now() });
    if (!r.ok) return { ok: false, code: 'STATE', message: r.message };
    yield { op: 'write', what: 'saves the change to the order' };
    return { ok: true, order: store.updateOrder(req.orderNumber, r.fields) };
  }

  function ratePercent(n, d) { return d > 0 ? Math.floor((n * 200 + d) / (2 * d)) : 0; }   // half up

  /** Sales and waste by item. eventIds = list of pickup dates, or null for all. */
  function salesReport(orders, menu, eventIds) {
    var price = {}, name = {};
    menu.forEach(function (m) { price[m.eventId + '|' + m.sku] = m.priceCents; if (!name[m.sku]) name[m.sku] = m.name; });
    var rows = {}, t = { orders: 0, collectedOrders: 0, noshowOrders: 0, ordered: 0, collected: 0, uncollected: 0, waiting: 0, grossCents: 0, discountCents: 0, netCents: 0, wasteCents: 0 };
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
      if (!items.length) bad('Fix: add at least one item to ' + nm + '.');
      var seen = {};
      items.forEach(function (m) {
        if (seen[m.sku]) bad('Fix: ' + m.name + ' appears twice on ' + nm + '.'); seen[m.sku] = true;
        if (!(m.priceCents >= 1)) bad('Fix: set a price for ' + m.name + ' on ' + nm + '.');
        if (!(m.stock >= 0) || m.stock !== Math.floor(m.stock)) bad('Fix: stock for ' + m.name + ' on ' + nm + ' must be a whole number, 0 or more.');
        if (!(m.maxPerOrder >= 1)) bad('Fix: the order limit for ' + m.name + ' on ' + nm + ' must be 1 or more.');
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
    checkImage: checkImage, IMAGE_MAX_BYTES: IMAGE_MAX_BYTES,
    PAYMENT_METHODS: PAYMENT_METHODS, productionList: productionList, packingList: packingList, pickupCounts: pickupCounts, actionOrder: actionOrder, actionGen: actionGen, ratePercent: ratePercent, salesReport: salesReport, bestSellers: bestSellers, checkSetup: checkSetup, ordersFor: ordersFor,
    LOW_STOCK_AT: LOW_STOCK_AT, BUNDLE_MIN_ITEMS: BUNDLE_MIN_ITEMS, BUNDLE_PERCENT: BUNDLE_PERCENT,
    toCents: toCents, formatCents: formatCents, percentOf: percentOf,
    stockLeft: stockLeft, itemStatus: itemStatus, isOpen: isOpen, toMs: toMs,
    computeTotals: computeTotals, checkForm: checkForm, safeCell: safeCell, nextOrderNumber: nextOrderNumber,
    orderGen: orderGen, runSync: runSync, runInterleaved: runInterleaved, stockMessage: stockMessage
  };
})();
