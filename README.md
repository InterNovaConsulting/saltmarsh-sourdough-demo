# Saltmarsh Sourdough: order page with stock limits

**Live demo:** https://internovaconsulting.github.io/saltmarsh-sourdough-demo/


**InterNova demo build with invented data.** No real client. *Connecting what is. Creating what's next.* Saltmarsh Sourdough is an invented bakery. The people, prices, dates and emails (all example.com) are made up. No real payment handles are used.

## What it does
A small bakery sells bread on pickup days only. Stock is tiny, so the same loaf must never be sold twice. The page is split by role. The top menu is Order, Kitchen, Counter, Back office and Reports. Each page opens with a plain-words box that says what is happening and the decision the page supports.

- **Home.** Warm, phone-first. Drawn pictures (no photos). One clear button: "Order for pickup".
- **Order (customer).** Two pickup days open at once, each with its own menu, stock, pickup times and cut-off. Items say "Available", "Only 2 left" or "Sold out" in words, with an icon and colour. Per-order limits. Correct totals (5% off 6 or more items, rounded half up). Payment is "pay at pickup (cash, Zelle or Venmo)". The order number shows only after the order is saved.
- **Kitchen.** Tabs: To bake (the production list: how much of each item) and Packing (the packing list by pickup time (who gets what, with notes).
- **Counter.** Tabs: To collect, Collected, Not collected. "Collect" opens the order, and staff pick the payment method (cash, Zelle or Venmo). Staff can mark an order Not collected, and undo a mistake.
- **Back office.** Tabs: Orders (opens first), Menu (prices, stock, order limits, and an image button on each row), Pickup days (close, announce) and Checks (data checks). Order numbers show only in opened detail or confirmation, not in list rows. Checks give plain "Fix:" messages, and a pickup date cannot be announced until they pass.
- **Reports.** Tabs: Sales (by item, with gross sales, discounts and net sales), Best sellers, and Waste. Filter by pickup date or see all.
- **Photos.** The home page loads `docs/assets/hero.jpg` and every product loads `docs/assets/products/<SKU>.jpg` (copies also sit in `assets/`). The files must stay beside `docs/index.html` for GitHub Pages. Until real photos arrive, a calm placeholder shows. In Back office, each menu row has Add image, Change and Remove (JPEG or PNG, up to 2 MB, with plain Fix messages). In this demo the images are kept in the browser only.
- **Demo tools.** A small link at the bottom right of the footer opens the edge-case buttons (someone else orders the last loaf, the same race with no lock, a double tap, the cut-off passing) and "Reset data". The app screens carry no demo wording.

Open `docs/index.html` in any browser. Nothing else is needed. The InterNova logo is loaded from `assets/internova-logo.png` (shown on navy only).

## Process map (one page)
Process first: this map comes before any build. On a real job it is agreed in writing with the client before work starts, and every process document is checked before it goes to a client.

**1. Who**
| Role | What they do | Decides |
|---|---|---|
| Customer | Picks a pickup day, orders, pays at pickup | What to buy |
| Owner / baker | Sets direction, reads reports | How much to bake, what to keep or drop, prices |
| Kitchen team | Bakes and packs | Nothing alone. They follow the lists |
| Counter staff | Hand over orders, take payment, mark no-shows | Nothing alone. They follow the pickup list |
| Back office | Sets up menu, prices, stock, pickup days; fixes data | Nothing alone. The owner signs off |

**2. Data in**
- **Setup (back office).** Per pickup day: name, pickup date, pickup times with capacity, order cut-off, menu items with unit price, stock and order limit. Entered in the Sheet (Events and Menu tabs) or on the Back office page.
- **Checks on setup.** Data checks run before a day opens: name, times, capacity, valid cut-off before pickup, at least one item, no duplicate SKU, price, stock (whole number, 0 or more), order limit (1 or more). Each failure gives a "Fix:" message.
- **Correction and sign-off.** Back office corrects. The owner signs off by pressing Announce, which only works when the checks pass.
- **Orders arrive** from the Order page. Checks at save, under the lock: stock, order limit, cut-off, slot capacity, name, email, pickup time. A repeat tap with the same reference returns the same order.

**3. Work, for each pickup day**
| Step | Who | What can go wrong | Handled by |
|---|---|---|---|
| Open orders | Back office | Setup mistake | Data checks |
| Orders until cut-off | Customer | Last loaf ordered twice; double tap | Lock; same reference saves once |
| Production | Kitchen | Bake too much or too little | Production list, final after cut-off |
| Packing | Kitchen | Wrong bag for the slot | Packing list by pickup time, with notes |
| Pickup | Counter | Wrong order handed over | Pickup list by order number |
| No-shows | Counter | Marked by mistake | Undo; stock is not returned (it was baked) |
| Payment at pickup | Counter | Method not recorded; two tills collect the same order | Method required; the second till is told "already collected" |
| Cancel before pickup | Back office | Stock lost | Cancel gives the stock back |

**4. Information out**
| Report | Decision it supports |
|---|---|
| Production list per day | How much of each item to bake |
| Packing list per pickup time | How to pack and in what order |
| Pickup list (to collect, collected, not collected) | Who to hand over to, and what money is due |
| Sales by item, with gross, discounts and net | Which prices and bundles to keep |
| Best sellers | What to bake more of |
| Waste (baked, not collected) by item | What to bake less of, and whether to take payment up front |

**5. Control**
- **Access by role.** In the real Sheet, share the Back office tabs only with back office staff and the owner. Counter staff get the Counter view only. This demo shows all roles on one page so you can see each.
- **Audit trail.** The Orders tab is the order log. Each row has the order number, reference, time, status, payment method, amount and collected time. Never delete rows.
- **Errors.** Every refusal shows a "Fix:" message. Nothing is half saved.
- **Backups.** Make a copy of the Sheet after each pickup day (File > Make a copy). Version history is a second safety net.
- **Same lock.** Counter actions use the same script lock as orders, so two devices cannot collect the same order twice.

## How it is built
The website is one page kept online free. Orders are written into the owner's own Google Sheet by a small script (Google Apps Script) in the owner's Google account. The script handles one order at a time with a lock, checks the stock again, and only then writes the order and gives the order number.

## How a client would use it
1. Copy the tabs in `src/csv/` into a Google Sheet (Events, Menu, Orders, Subscribers). Production, Packing and Sales tabs are written by the "Refresh reports" step (`refreshReports` in `Code.gs`).
2. In Apps Script, paste the `.gs` files from `src/` and `appsscript.json`.
3. Deploy as a web app (Deploy menu in Apps Script), executing as the owner.
4. Point the website's order button at that address.
5. Each week: add an Events row and Menu rows, set stock, press Bakery > Announce. On pickup day the counter uses the Counter page to collect and take payment.

## Sheet layout
- **Events:** event_id, name, pickup_date, cutoff (ISO date and time), status (draft, open, closed), slots (separated by `|`), slot_capacity.
- **Menu:** one row per item per event: event_id, sku, name, description, price, stock, max_per_order, active.
- **Orders:** written by the script, never by hand: order_number, ref, event_id, created_at, name, email, slot, notes, items (`SKU:qty;SKU:qty`), total, payment, status, payment_method, paid_amount, collected_at. The last three are filled at the counter. Status is new, collected, noshow or cancelled.
- **Subscribers:** name, email, wants_announcements.
- Stock left is worked out as stock minus sold in the Orders tab. Cancelling an order (status `cancelled`) gives the stock back.

## What it costs to run
Nothing new. The page is one static file that can sit on free hosting, and the script and Sheet live in the owner's Google account. Check Google's current limits page for email and script run limits before launch (not verified here, see `docs/FACTS.md`).

## How it was tested
`npm test` (Node 18 or later, no packages) runs 67 checks against the real `.gs` files with a mock Sheet and mock lock: money and rounding, stock limits, slot capacity, form checks, cut-off at the exact second, duplicate submissions, simultaneous orders (25 customers for 7 loaves sells exactly 7; the same race with no lock oversells, which proves the test can catch the problem), counter actions (payment method required, no double collect, two counter devices at once, no-show, undo, cancel), the kitchen and packing lists, data checks, and report maths (gross less discounts equals net equals money taken; waste; best sellers). `python3 tests/browser_check.py` (Playwright) then clicks every path in every role page at desktop and phone width, checks the console, and measures spacing: the gap above every section, under every heading, between a label and its field, and between fields are all equal. A second Node check confirms the page holds the current copy of the shared code. Screenshots are in `screenshots/` (desktop and phone).

To change the shared rules, edit `src/core.gs`, then run `node tools/build.js` to refresh `docs/index.html`.

## What could go wrong and how it is handled
- **Two people order the last loaf.** The script lock makes orders wait their turn. The second person sees a clear message, the basket updates, and they can adjust.
- **Double tap or slow connection.** The button locks, and every order carries a reference. The same reference returns the same order number and saves once.
- **Cut-off passes while someone types.** The time is checked again at save. They are told to choose another event.
- **Missing name, email or pickup time.** "Fix:" messages say what to do, in words and with an icon.
- **Pickup slot full.** Refused with a message to choose another time.
- **The script is busy or the lock times out.** The customer is asked to press the button again. Nothing is half saved.
- **Names or notes starting with `=`.** Made safe so they cannot run as spreadsheet formulas.
- **Owner types a bad price or stock.** Rejected with a "Fix:" message in the demo. In the real Sheet, add data validation to the Menu columns.
- **Owner lowers stock below what is sold.** Existing orders stay. New orders are refused.
- **Bad cut-off date in the Sheet.** The event stays closed.
- **Two counter devices collect the same order.** The lock lets one through. The other sees "already collected".
- **Order marked collected or not collected by mistake.** Undo puts it back to waiting.
- **Setup mistake.** Data checks stop the pickup date opening until fixed.

## Handover guide
1. **Weekly routine.** Add the event on the Events tab (status `draft`). Add its Menu rows with stock and limits. Press Bakery > Announce to open it and email subscribers.
2. **During orders.** Watch the Orders tab. Cancel an order by typing `cancelled` in its status cell. Do not delete rows or change order numbers or refs.
3. **Changing stock.** Edit the stock number on the Menu tab. The page picks it up on the next visit.
4. **Closing early.** Change the status to `closed`.
5. **Baking and packing lists.** Use the Kitchen page, or run Refresh reports to fill the Production, Packing and Sales tabs (see `src/csv/totals_example.csv` for the layout).
6. **If something looks wrong.** Check the Orders tab first. It is the single source of truth.
7. **Changing the script.** Edit, then redeploy as a new version. Orders in flight are protected by the lock.

## Terms used
Standard retail and bakery wording, kept the same on every screen. No tax is charged in this demo, so no tax terms appear. These are common trade terms, not quoted from an official list.

| On screen | Meaning |
|---|---|
| SKU | Stock keeping unit: the short code for an item |
| Price | Price for one item |
| Stock | Quantity put on sale for that pickup date |
| Sold, Remaining | Quantity ordered, and stock minus sold |
| Order limit | Most of one item allowed in one order |
| Availability | Available, Only N left, Sold out |
| Order cut-off | Last moment to place an order |
| Discount | 5% off an order of 6 or more items, rounded half up to the cent |
| Subtotal, Total | Before and after the discount |
| Amount due at pickup | What the customer pays on collection (cash, Zelle or Venmo) |
| Pickup date, pickup time | The collection day and time window |
| Production list | The bakery's list of how much of each item to bake |
| Orders | The order log, one row per order |
| Packing list | Each live order by pickup time: who, what, notes |
| Pickup list | Orders to collect, collected and not collected, with amount due |
| Collected | Order handed over and paid (status `collected`) |
| Not collected | Order not picked up (status `noshow`, usually called a no-show) |
| Payment method | Cash, Zelle or Venmo, taken at pickup |
| Gross sales | Item prices times quantity, before discounts |
| Net sales | Gross sales less discounts. Equals the money taken |
| Waste | Items baked but not collected, at unit price |
| Best sellers | Items ranked by quantity collected |
| Data checks | Setup checks run before a pickup date opens |

## What a real launch needs
- **A domain name** for the website (the one real cost), and a hosting choice. Free static hosting is enough.
- **A final look at the stock rules** with the owner: low-stock threshold (3), per-order limits, bundle saving (5% off 6 or more), slot sizes, and cut-off time.
- **The real payment handles** shown at pickup, added as plain text by the owner.
- **A real confirmation email** wording, and a check of Google's email limits.
- **A live test** with the owner's real Sheet and a few friends ordering at once.
- Real photos and the bakery's real name, text, and prices. The bakery here is invented.

## Folder
- `docs/index.html` the demo page; `docs/FACTS.md` Google facts checked; `assets/internova-logo.png` the InterNova logo (for dark backgrounds)
- `src/` Apps Script (`core.gs`, `Code.gs`, `SheetStore.gs`, `MemStore.gs`, `appsscript.json`) and `csv/` Sheet layouts
- `tests/` Node tests and mocks; `tools/` page build; `screenshots/`

---
InterNova demo build with invented data. Connecting what is. Creating what's next.
