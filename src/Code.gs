/**
 * Saltmarsh Sourdough order endpoint (invented demo bakery).
 * Deploy as a web app, "Execute as: Me". The website posts orders here.
 * One order is handled at a time: the script lock makes later orders wait.
 */
var SHEET_ID_PROPERTY = 'SHEET_ID';   // set once in Project Settings > Script properties

function getStore_() {
  var id = PropertiesService.getScriptProperties().getProperty(SHEET_ID_PROPERTY);
  return new SheetStore(id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet());
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/** Website asks: what events are open, and how much is left? (no lock needed, read only) */
function doGet(e) {
  var store = getStore_();
  var events = store._rows('Events').filter(function (r) { return String(r.status).toLowerCase() === 'open'; });
  var out = events.map(function (r) {
    var ev = store.getEvent(r.event_id), sold = store.getSold(ev.id);
    ev.menu = store.getMenu(ev.id).map(function (m) { m.left = Core.stockLeft(m.stock, sold[m.sku] || 0); m.status = Core.itemStatus(m.left).label; return m; });
    ev.open = Core.isOpen(ev, Date.now());
    return ev;
  });
  return json_({ ok: true, events: out });
}

/** Website posts an order as JSON text. */
function doPost(e) {
  var req;
  try { req = JSON.parse(e.postData.contents); }
  catch (err) { return json_({ ok: false, code: 'BAD_REQUEST', message: 'Fix: the order did not arrive. Please try again.' }); }
  var lock = LockService.getScriptLock();
  // Counter actions (collect, noshow, undo, cancel) and new orders use the same lock.
  var gen = req.action ? Core.actionGen(getStore_(), req) : Core.orderGen(getStore_(), req);
  var result = Core.runSync(gen, lock);
  return json_(result);
}

/** Owner runs this from the Sheet menu: opens an event and emails the Subscribers tab. */
function announceEvent(eventId) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var events = ss.getSheetByName('Events');
  var rows = events.getDataRange().getValues();
  for (var r = 1; r < rows.length; r++) {
    if (String(rows[r][0]) === String(eventId)) {
      events.getRange(r + 1, 5).setValue('open');          // column E = status
      var subs = ss.getSheetByName('Subscribers').getDataRange().getValues().slice(1);
      subs.forEach(function (s) {
        if (String(s[2]).toLowerCase() === 'yes') {
          MailApp.sendEmail(s[1], 'New pickup day: ' + rows[r][1], 'Orders are open for ' + rows[r][1] + '. Order before the cut-off.');
        }
      });
      return 'Announced ' + rows[r][1];
    }
  }
  throw new Error('Event not found: ' + eventId);
}

/** Writes the Production, Packing and Sales tabs for one pickup date, from the Orders tab. */
function refreshReports(eventId) {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), store = new SheetStore(ss), ev = store.getEvent(eventId);
  var menu = store.getMenu(eventId), orders = store.getOrders();
  function put(tab, rows) {
    var sh = ss.getSheetByName(tab) || ss.insertSheet(tab);
    sh.clearContents();
    sh.getRange(1, 1, rows.length, rows[0].length).setValues(rows);
  }
  put('Production', [['Item', 'SKU', 'Quantity']].concat(Core.productionList(orders, menu, eventId).map(function (r) { return [r.name, r.sku, r.qty]; })));
  put('Packing', [['Pickup time', 'Order number', 'Name', 'Items', 'Notes', 'Total']].concat(Core.packingList(orders, menu, ev).map(function (r) {
    return [r.slot, r.orderNumber, r.name, r.items.map(function (i) { return i.qty + ' x ' + i.name; }).join(', '), r.notes, (r.totalCents / 100).toFixed(2)]; })));
  var rep = Core.salesReport(orders, menu, [eventId]);
  put('Sales', [['Item', 'Ordered', 'Collected', 'Not collected', 'Sales', 'Waste value']].concat(rep.rows.map(function (r) {
    return [r.name, r.ordered, r.collected, r.uncollected, (r.salesCents / 100).toFixed(2), (r.wasteCents / 100).toFixed(2)]; })));
  return 'Reports refreshed for ' + ev.name;
}

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Bakery')
    .addItem('Announce an event...', 'announcePrompt_')
    .addToUi();
}
function announcePrompt_() {
  var ui = SpreadsheetApp.getUi();
  var answer = ui.prompt('Which event id should open and be emailed?');
  if (answer.getSelectedButton() === ui.Button.OK) ui.alert(announceEvent(answer.getResponseText().trim()));
}
