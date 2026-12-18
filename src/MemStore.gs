/**
 * In-memory store with the same methods as SheetStore.
 * Used by the demo page and the tests. Not used in the real Apps Script project.
 */
function MemStore(events, menu, orders, users) {
  this.events = events; this.menu = menu; this.orders = orders || []; this.users = users || [];
  this.discount = { on: true, percent: 5, minItems: 6 };
  this.noshowPolicy = Core.DEFAULT_POLICY; this.policyLog = [];
  this.discountLog = [{ at: '2026-12-01T09:00:00Z', by: 'Olivia Brandt', on: true, percent: 5, minItems: 6 }];
}
MemStore.prototype.getUsers = function () { return this.users; };
MemStore.prototype.getEvent = function (id) { return this.events.filter(function (e) { return e.id === id; })[0] || null; };
MemStore.prototype.getMenu = function (id) { return this.menu.filter(function (m) { return m.eventId === id && m.active !== false; }); };
MemStore.prototype.getSold = function (id) {
  var sold = {};
  this.orders.forEach(function (o) {
    if (o.eventId !== id || o.status === 'cancelled') return;
    o.lines.forEach(function (l) { sold[l.sku] = (sold[l.sku] || 0) + l.qty; });
  });
  return sold;
};
MemStore.prototype.getSlotCounts = function (id) {
  var c = {};
  this.orders.forEach(function (o) { if (o.eventId === id && o.status !== 'cancelled') c[o.slot] = (c[o.slot] || 0) + 1; });
  return c;
};
MemStore.prototype.findByRef = function (ref) { return this.orders.filter(function (o) { return o.ref === ref; })[0] || null; };
MemStore.prototype.appendOrder = function (o) {
  var yr = new Date(o.createdAt || Date.now()).getFullYear(), pre = 'ORD-' + yr + '-', n = this.orders.filter(function (x) { return String(x.orderNumber).indexOf(pre) === 0; }).length;
  var saved = Object.assign({}, o, { orderNumber: Core.nextOrderNumber(n, yr) });
  this.orders.push(saved);
  return saved;
};
MemStore.prototype.getOrders = function (id) { return this.orders.filter(function (o) { return !id || o.eventId === id; }); };
MemStore.prototype.getOrder = function (num) { return this.orders.filter(function (o) { return o.orderNumber === num; })[0] || null; };
MemStore.prototype.updateOrder = function (num, fields) { var o = this.getOrder(num); if (!o) return null; Object.keys(fields).forEach(function (k) { o[k] = fields[k]; }); return o; };
MemStore.prototype.menuAll = function () { return this.menu; };
MemStore.prototype.closeEvent = function (id, summary, iso) { var e = this.getEvent(id); e.status = 'done'; e.summary = summary; e.closedAt = iso; return e; };
MemStore.prototype.setBaked = function (eventId, sku, n) { this.menu.forEach(function (x) { if (x.eventId === eventId && x.sku === sku) x.baked = n; }); };
MemStore.prototype.getRecon = function (id) { var e = this.getEvent(id); return (e && e.recon) || null; };
MemStore.prototype.saveRecon = function (id, rec) { this.getEvent(id).recon = rec; };
MemStore.prototype.reopenEvent = function (id) { var e = this.getEvent(id); e.status = 'open'; e.closedAt = null; return e; };
MemStore.prototype.clearRecon = function (id, log) { var e = this.getEvent(id); e.recon = null; (e.reopenLog = e.reopenLog || []).push(log); };
MemStore.prototype.getReopenLog = function (id) { return (this.getEvent(id).reopenLog || []).slice(); };
MemStore.prototype.getDiscountRule = function () { return this.discount; };
MemStore.prototype.getDiscountLog = function () { return this.discountLog; };
MemStore.prototype.saveDiscount = function (rule, by, at) { this.discount = rule; this.discountLog.unshift({ at: at, by: by, on: rule.on, percent: rule.percent, minItems: rule.minItems }); };
MemStore.prototype.getNoshowPolicy = function () { return this.noshowPolicy; };
MemStore.prototype.saveNoshowPolicy = function (policy, by, at) { this.noshowPolicy = policy; this.policyLog.unshift({ at: at, by: by, policy: policy }); };
MemStore.prototype.getPolicyLog = function () { return this.policyLog; };
