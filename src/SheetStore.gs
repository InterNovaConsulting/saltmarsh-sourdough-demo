/**
 * Reads and writes the owner's Google Sheet.
 * Tabs: Events, Menu, Orders, Subscribers (layouts are in src/csv).
 * Same methods as MemStore, so the order handler does not know the difference.
 */
function SheetStore(spreadsheet) { this.ss = spreadsheet; }

SheetStore.prototype._rows = function (tab) {
  var sheet = this.ss.getSheetByName(tab);
  if (!sheet) return [];   // a tab that was never created (Users, Reconciliation) simply has no rows yet
  var values = sheet.getDataRange().getValues();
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
        priceCents: Core.toCents(m.price), baked: parseInt(m.baked, 10) || 0, stock: parseInt(m.stock, 10) || 0, maxPerOrder: parseInt(m.max_per_order, 10) || 1, active: true };
    });
};

SheetStore.prototype._orders = function () {
  return this._rows('Orders').map(function (o) {
    return { orderNumber: o.order_number, ref: String(o.ref), eventId: String(o.event_id), slot: o.slot, status: o.status,
      name: o.name, email: o.email, notes: o.notes, createdAt: o.created_at instanceof Date ? o.created_at.toISOString() : String(o.created_at),
      totalCents: Core.toCents(o.total), payment: o.payment, paymentMethod: o.payment_method || '', paidCents: Core.toCents(o.paid_amount || 0) || 0, collectedAt: o.collected_at || '', refundedAt: o.refunded_at || '', payNote: o.pay_note || '', creditUsedCents: Core.toCents(o.credit_used || 0) || 0, creditFrom: o.credit_from instanceof Date ? o.credit_from.toISOString() : String(o.credit_from || ''), payRef: String(o.pay_ref || ''), refundedBy: o.refunded_by || '', packedAt: o.packed_at instanceof Date ? o.packed_at.toISOString() : String(o.packed_at || ''), token: String(o.token || ''),
      discountCents: Core.toCents(o.discount_amount || 0) || 0, discountPercent: parseInt(o.discount_percent, 10) || 0, discountMinItems: parseInt(o.discount_min_items, 10) || 0,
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
      if (f.payment !== undefined) sheet.getRange(r + 1, col('payment')).setValue(f.payment);
      if (f.packedAt !== undefined) sheet.getRange(r + 1, col('packed_at')).setValue(f.packedAt);
      if (f.refundedAt !== undefined && col('refunded_at') > 0) sheet.getRange(r + 1, col('refunded_at')).setValue(f.refundedAt);
      if (f.refundedBy !== undefined && col('refunded_by') > 0) sheet.getRange(r + 1, col('refunded_by')).setValue(f.refundedBy);
      if (f.payNote !== undefined && col('pay_note') > 0) sheet.getRange(r + 1, col('pay_note')).setValue(f.payNote);
      if (f.creditUsedCents !== undefined && col('credit_used') > 0) sheet.getRange(r + 1, col('credit_used')).setValue((f.creditUsedCents / 100).toFixed(2));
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
  var yr = new Date(o.createdAt || Date.now()).getFullYear(), pre = 'ORD-' + yr + '-';
  var nums = sheet.getLastRow() > 1 ? sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getValues() : [];
  var count = nums.filter(function (r) { return String(r[0]).indexOf(pre) === 0; }).length;
  var orderNumber = Core.nextOrderNumber(count, yr);
  var items = o.lines.map(function (l) { return l.sku + ':' + l.qty; }).join(';');
  var head = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  var v = { order_number: orderNumber, ref: o.ref, event_id: o.eventId, created_at: o.createdAt, name: o.name, email: o.email, slot: o.slot, notes: o.notes, items: items,
    total: (o.totalCents / 100).toFixed(2), payment: o.payment, status: o.status, payment_method: o.paymentMethod || '', paid_amount: ((o.paidCents || 0) / 100).toFixed(2),
    token: o.token || '', discount_percent: o.discountPercent || 0, discount_min_items: o.discountMinItems || 0, discount_amount: ((o.discountCents || 0) / 100).toFixed(2),
    credit_used: ((o.creditUsedCents || 0) / 100).toFixed(2), credit_from: o.creditFrom || '', pay_ref: o.payRef || '' };
  sheet.appendRow(head.map(function (h) { return v[h] === undefined ? '' : v[h]; }));
  return Object.assign({}, o, { orderNumber: orderNumber, collectedAt: '' });
};

/** Users tab: name, email, roles (one or more, joined with a semicolon, like packing;counter), status (active, invited, removed), last_active. */
SheetStore.prototype.getUsers = function () {
  return this._rows('Users').map(function (u) {
    return { name: String(u.name), email: String(u.email), roles: String(u.roles).toLowerCase().split(/[;,]/).map(function (r) { return r.trim(); }).filter(String), status: String(u.status).toLowerCase(),
      lastActive: u.last_active instanceof Date ? u.last_active.toISOString() : String(u.last_active || '') };
  });
};
/** Writes the whole Users list back (it is short). Called after Core.manageUsers or Core.signIn. */
SheetStore.prototype.saveUsers = function (users) {
  var sh = this.ss.getSheetByName('Users');
  sh.getRange(2, 1, Math.max(1, sh.getLastRow() - 1), 5).clearContent();
  if (users.length) sh.getRange(2, 1, users.length, 5).setValues(users.map(function (u) { return [u.name, u.email, Core.userRoles(u).join(';'), u.status, u.lastActive || '']; }));
};

/** All menu rows (every pickup date), so the day summary can price old orders. */
SheetStore.prototype.menuAll = function () {
  var self = this;
  return this._rows('Events').reduce(function (all, e) { return all.concat(self.getMenu(e.event_id)); }, []);
};
/** Locks the day: status becomes done (column E of Events) and the summary is kept on the DaySummaries tab. */
SheetStore.prototype.closeEvent = function (id, summary, iso) {
  var sheet = this.ss.getSheetByName('Events'), rows = sheet.getDataRange().getValues();
  for (var r = 1; r < rows.length; r++) {
    if (String(rows[r][0]) === String(id)) { sheet.getRange(r + 1, 5).setValue('done'); break; }
  }
  this.ss.getSheetByName('DaySummaries').appendRow([id, iso, summary.orders, summary.sold, summary.collected, summary.notCollected,
    (summary.wasteCents / 100).toFixed(2), (summary.netSalesCents / 100).toFixed(2)]);
  return this.getEvent(id);
};

/** Reopens a closed day: status goes back to open (column E of Events). The saved summary row stays as history. */
SheetStore.prototype.reopenEvent = function (id) {
  var sheet = this.ss.getSheetByName('Events'), rows = sheet.getDataRange().getValues();
  for (var r = 1; r < rows.length; r++) {
    if (String(rows[r][0]) === String(id)) { sheet.getRange(r + 1, 5).setValue('open'); break; }
  }
  return this.getEvent(id);
};

/** Kitchen progress: how many of one item are baked, kept in the Menu tab (column baked). */
SheetStore.prototype.setBaked = function (eventId, sku, n) {
  var sheet = this.ss.getSheetByName('Menu'), values = sheet.getDataRange().getValues(), head = values[0], c = head.indexOf('baked') + 1;
  for (var r = 1; r < values.length; r++) {
    if (String(values[r][head.indexOf('event_id')]) === String(eventId) && String(values[r][head.indexOf('sku')]) === String(sku)) sheet.getRange(r + 1, c).setValue(n);
  }
};

/** Reconciliation tab: one row per pickup day with the net sales, the expected payout, the amount received, who and when. */
SheetStore.prototype.getRecon = function (id) {
  var r = this._rows('Reconciliation').filter(function (x) { return String(x.event_id) === String(id); })[0];
  if (!r) return null;
  return { netCents: Core.toCents(r.net_sales), expectedCents: Core.toCents(r.expected_payout), receivedCents: Core.toCents(r.amount_received), diffCents: Core.toCents(r.amount_received) - Core.toCents(r.expected_payout), note: r.note || '', by: r.reconciled_by, at: String(r.reconciled_at) };
};
SheetStore.prototype.saveRecon = function (id, rec) {
  var f = function (c) { return (c / 100).toFixed(2); };
  this.ss.getSheetByName('Reconciliation').appendRow([id, f(rec.netCents), f(rec.expectedCents), f(rec.receivedCents), f(rec.diffCents), rec.note, rec.by, rec.at]);
};

/** Reopening a reconciliation: the old rows are set aside (their event id is renamed) and the reason is logged on the ReconLog tab. */
SheetStore.prototype.clearRecon = function (id, log) {
  var sh = this.ss.getSheetByName('Reconciliation');
  if (sh) {
    var values = sh.getDataRange().getValues();
    for (var r = 1; r < values.length; r++) if (String(values[r][0]) === String(id)) sh.getRange(r + 1, 1).setValue('reopened-' + id);
  }
  var lg = this.ss.getSheetByName('ReconLog') || this.ss.insertSheet('ReconLog');
  lg.appendRow([id, log.at, log.by, log.reason]);
};
SheetStore.prototype.getReopenLog = function (id) {
  return this._rows('ReconLog').filter(function (r) { return String(r.event_id) === String(id); }).map(function (r) { return { at: String(r.at), by: r.by, reason: r.reason }; });
};

/** Settings tab (key, value) holds the multi-buy discount and the no-show setting. SettingsLog keeps who changed what and when. */
SheetStore.prototype._settings = function () { var kv = {}; this._rows('Settings').forEach(function (r) { kv[r.key] = r.value; }); return kv; };
SheetStore.prototype._writeSettings = function (kv) {
  var sh = this.ss.getSheetByName('Settings'), rows = [['key', 'value']];
  Object.keys(kv).forEach(function (k) { rows.push([k, kv[k]]); });
  sh.clearContents();
  sh.getRange(1, 1, rows.length, 2).setValues(rows);
};
SheetStore.prototype.getDiscountRule = function () {
  var kv = this._settings();
  if (kv.discount_percent === undefined) return Core.DEFAULT_DISCOUNT;
  return { on: String(kv.discount_on).toLowerCase() === 'yes', percent: parseInt(kv.discount_percent, 10), minItems: parseInt(kv.discount_min_items, 10) };
};
SheetStore.prototype.saveDiscount = function (rule, by, at) {
  var kv = this._settings();
  kv.discount_on = rule.on ? 'yes' : 'no'; kv.discount_percent = rule.percent; kv.discount_min_items = rule.minItems;
  this._writeSettings(kv);
  this.ss.getSheetByName('SettingsLog').appendRow([at, by, 'Multi-buy discount', (rule.on ? 'On' : 'Off') + ', ' + rule.percent + '% off, at least ' + rule.minItems + ' items']);
};
SheetStore.prototype.getNoshowPolicy = function () {
  var p = this._settings().noshow_policy;
  return Core.NOSHOW_POLICIES.indexOf(p) > -1 ? p : Core.DEFAULT_POLICY;
};
SheetStore.prototype.saveNoshowPolicy = function (policy, by, at) {
  var kv = this._settings(); kv.noshow_policy = policy; this._writeSettings(kv);
  this.ss.getSheetByName('SettingsLog').appendRow([at, by, 'Not collected orders', Core.POLICY_LABELS[policy]]);
};
SheetStore.prototype.getDiscountLog = function () {
  return this._rows('SettingsLog').filter(function (r) { return r.setting === 'Multi-buy discount'; }).map(function (r) { return { at: String(r.changed_at), by: r.changed_by, text: r.change }; }).reverse();
};
SheetStore.prototype.getPolicyLog = function () {
  return this._rows('SettingsLog').filter(function (r) { return r.setting === 'Not collected orders'; }).map(function (r) { return { at: String(r.changed_at), by: r.changed_by, text: r.change }; }).reverse();
};
