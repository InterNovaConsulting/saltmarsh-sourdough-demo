/**
 * Reads and writes the owner's Google Sheet.
 * Tabs: Events, Menu, Orders, Subscribers (layouts are in src/csv).
 * Same methods as MemStore, so the order handler does not know the difference.
 */
function SheetStore(spreadsheet) { this.ss = spreadsheet; }

SheetStore.prototype._rows = function (tab) {
  var values = this.ss.getSheetByName(tab).getDataRange().getValues();
  var head = values[0], out = [];
  for (var r = 1; r < values.length; r++) {
    if (values[r].every(function (c) { return c === '' || c === null; })) continue;
    var o = {};
    for (var c = 0; c < head.length; c++) o[head[c]] = values[r][c];
    out.push(o);
  }
  return out;
};

SheetStore.prototype.getEvent = function (id) {
  var row = this._rows('Events').filter(function (e) { return String(e.event_id) === String(id); })[0];
  if (!row) return null;
  var cap = parseInt(row.slot_capacity, 10) || 0;
  var slots = String(row.slots).split('|').map(function (s) { return s.trim(); }).filter(Boolean)
    .map(function (label) { return { label: label, capacity: cap }; });
  var cutoff = row.cutoff instanceof Date ? row.cutoff.toISOString() : String(row.cutoff);
  return { id: String(row.event_id), name: row.name, pickupDate: String(row.pickup_date), cutoff: cutoff, status: row.status, slots: slots };
};

SheetStore.prototype.getMenu = function (id) {
  return this._rows('Menu').filter(function (m) { return String(m.event_id) === String(id) && String(m.active).toUpperCase() !== 'NO'; })
    .map(function (m) {
      return { eventId: String(m.event_id), sku: String(m.sku), name: m.name, description: m.description,
        priceCents: Core.toCents(m.price), stock: parseInt(m.stock, 10) || 0, maxPerOrder: parseInt(m.max_per_order, 10) || 1, active: true };
    });
};

SheetStore.prototype._orders = function () {
  return this._rows('Orders').map(function (o) {
    return { orderNumber: o.order_number, ref: String(o.ref), eventId: String(o.event_id), slot: o.slot, status: o.status,
      name: o.name, email: o.email, notes: o.notes, createdAt: o.created_at instanceof Date ? o.created_at.toISOString() : String(o.created_at),
      totalCents: Core.toCents(o.total), payment: o.payment, paymentMethod: o.payment_method || '', paidCents: Core.toCents(o.paid_amount || 0) || 0, collectedAt: o.collected_at || '',
      lines: String(o.items).split(';').filter(Boolean).map(function (p) { var a = p.split(':'); return { sku: a[0], qty: parseInt(a[1], 10) || 0 }; }) };
  });
};
SheetStore.prototype.getOrders = function (id) { return this._orders().filter(function (o) { return !id || o.eventId === String(id); }); };
SheetStore.prototype.getOrder = function (num) { return this._orders().filter(function (o) { return o.orderNumber === num; })[0] || null; };
SheetStore.prototype.updateOrder = function (num, f) {
  var sheet = this.ss.getSheetByName('Orders'), values = sheet.getDataRange().getValues(), head = values[0];
  var col = function (n) { return head.indexOf(n) + 1; };
  for (var r = 1; r < values.length; r++) {
    if (values[r][head.indexOf('order_number')] === num) {
      if (f.status !== undefined) sheet.getRange(r + 1, col('status')).setValue(f.status);
      if (f.paymentMethod !== undefined) sheet.getRange(r + 1, col('payment_method')).setValue(f.paymentMethod);
      if (f.paidCents !== undefined) sheet.getRange(r + 1, col('paid_amount')).setValue((f.paidCents / 100).toFixed(2));
      if (f.collectedAt !== undefined) sheet.getRange(r + 1, col('collected_at')).setValue(f.collectedAt);
      return this.getOrder(num);
    }
  }
  return null;
};

SheetStore.prototype.getSold = function (id) {
  var sold = {};
  this._orders().forEach(function (o) {
    if (o.eventId !== String(id) || o.status === 'cancelled') return;
    o.lines.forEach(function (l) { sold[l.sku] = (sold[l.sku] || 0) + l.qty; });
  });
  return sold;
};

SheetStore.prototype.getSlotCounts = function (id) {
  var c = {};
  this._orders().forEach(function (o) { if (o.eventId === String(id) && o.status !== 'cancelled') c[o.slot] = (c[o.slot] || 0) + 1; });
  return c;
};

SheetStore.prototype.findByRef = function (ref) {
  var hit = this._orders().filter(function (o) { return o.ref === String(ref); })[0];
  return hit || null;
};

SheetStore.prototype.appendOrder = function (o) {
  var sheet = this.ss.getSheetByName('Orders');
  var count = Math.max(0, sheet.getLastRow() - 1);
  var orderNumber = Core.nextOrderNumber(count);
  var items = o.lines.map(function (l) { return l.sku + ':' + l.qty; }).join(';');
  sheet.appendRow([orderNumber, o.ref, o.eventId, o.createdAt, o.name, o.email, o.slot, o.notes, items,
    (o.totalCents / 100).toFixed(2), o.payment, o.status, '', '', '']);
  return Object.assign({}, o, { orderNumber: orderNumber, paymentMethod: '', paidCents: 0, collectedAt: '' });
};
