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

/**
 * Who is asking? Staff open the web app deployed as "User accessing the web app", so Google tells the
 * script their email. A customer deployment runs as the owner and has no email, so customers are blank.
 * The email always comes from here, never from the page.
 */
function actor_() {
  try { return Session.getActiveUser().getEmail() || ''; } catch (err) { return ''; }
}

var STAFF_USER_OPS_ = { invite: 'invite', changeRole: 'changeRole', remove: 'remove' };

/** Website asks: what events are open, and how much is left? Staff pages ask with ?view=... and are checked. */
function doGet(e) {
  var store = getStore_();
  var view = e && e.parameter && e.parameter.view;
  if (view) {
    var users = store.getUsers(), who = actor_();
    if (view === 'me') {                                   // sign-in step for staff
      var r = Core.signIn(users, who, Date.now());
      if (r.ok) store.saveUsers(users);
      return json_(r.ok ? { ok: true, name: r.user.name, roles: Core.userRoles(r.user), views: Core.viewsOf(Core.userRoles(r.user)) } : { ok: false, code: 'NO_ACCESS', message: r.message });
    }
    var acc = Core.checkAccess(users, who, 'view:' + view);   // checked on every call
    if (!acc.ok) return json_({ ok: false, code: 'NO_ACCESS', message: acc.message });
    if (view === 'users') return json_({ ok: true, users: users });
    return json_({ ok: true, events: store._rows('Events'), menu: store._rows('Menu'), orders: store.getOrders() });
  }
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
  req.actor = actor_();                                    // never trust an email sent by the page
  if (STAFF_USER_OPS_[req.action]) {                       // Users and access: owner only, checked inside manageUsers
    var store = getStore_(), users = store.getUsers();
    var res = Core.manageUsers(users, req.actor, STAFF_USER_OPS_[req.action], req);
    if (res.ok) store.saveUsers(users);
    return json_(res);
  }
  var lock = LockService.getScriptLock();
  if (req.action === 'setDiscount') return json_(Core.runSync(Core.setDiscountGen(getStore_(), req), lock));  // owner only, checked inside
  if (req.action === 'reconcile') return json_(Core.runSync(Core.reconcileGen(getStore_(), req), lock));  // owner only, checked inside
  if (req.action === 'setPolicy') return json_(Core.runSync(Core.setPolicyGen(getStore_(), req), lock));  // owner only, checked inside
  if (req.action === 'bake') return json_(Core.runSync(Core.bakeGen(getStore_(), req), lock));       // kitchen only, checked inside
  if (req.action === 'reopenReconciliation') return json_(Core.runSync(Core.reopenGen(getStore_(), req), lock));   // owner only, before Close the day
  if (req.action === 'closeDay') return json_(Core.runSync(Core.closeDayGen(getStore_(), req), lock));   // owner only, checked inside
  // Counter actions (collect, noshow, undo, cancel) and new orders use the same lock.
  // New orders are saved only once they are paid. The payment provider's confirmation is checked here in a real build.
  // Credit is used only when the customer has signed in with their email and code.
  var signed = Core.customerSignIn(req.email, req.customerCode);
  var orderOpts = { signedInEmail: signed.ok ? signed.email : '', dryRun: req.action === 'checkOrder' };
  var gen = req.action && req.action !== 'checkOrder' ? Core.actionGen(getStore_(), req) : Core.orderGen(getStore_(), req, orderOpts);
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
