/**
 * In-memory store with the same methods as SheetStore.
 * Used by the demo page and the tests. Not used in the real Apps Script project.
 */
function MemStore(events, menu, orders) {
  this.events = events; this.menu = menu; this.orders = orders || [];
}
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
  var saved = Object.assign({}, o, { orderNumber: Core.nextOrderNumber(this.orders.length) });
  this.orders.push(saved);
  return saved;
};
MemStore.prototype.getOrders = function (id) { return this.orders.filter(function (o) { return !id || o.eventId === id; }); };
MemStore.prototype.getOrder = function (num) { return this.orders.filter(function (o) { return o.orderNumber === num; })[0] || null; };
MemStore.prototype.updateOrder = function (num, fields) { var o = this.getOrder(num); if (!o) return null; Object.keys(fields).forEach(function (k) { o[k] = fields[k]; }); return o; };
