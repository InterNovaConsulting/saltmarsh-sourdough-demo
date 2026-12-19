# Saltmarsh Sourdough: an order page that cannot oversell

**InterNova demo build with invented data.** Saltmarsh Sourdough is an invented micro-bakery. The people, prices, dates and emails (all example.com) are made up. No real payment is taken. Open `docs/index.html` in any browser. Nothing else is needed.

## What it shows

A small bakery sells bread on pickup days only. Stock is tiny, so the same loaf must never be sold twice. Customers order and pay by card. The kitchen, packing, counter and owner each get their own screens, and each person sees only what their roles allow. Prices are in dollars and dates are written like Dec 19, 2026.

## Roles and screens

| Role | Sees | Does |
|---|---|---|
| Customer | New order. My orders after signing in with an email | Chooses a pickup day, orders, pays by card, follows and cancels their own order |
| Kitchen | Kitchen | Records how many of each item are baked |
| Packing | Packing | Marks orders ready for pickup |
| Counter | Counter | Hands orders over, or marks them not picked up |
| Owner | Orders, Reports, Admin (Admin is always last) | Everything else: prices, stock, pickup days, refunds, reconciliation, closing the day, users |
| Packing and Counter | Packing and Counter | One person holding two roles sees exactly those two screens |

Any other screen is refused, including when someone types its address. In the demo, sign-in is one tap per role. A real build uses a Google account for staff and an email with a 6-digit code for customers. The script checks the role on every call, whatever the page sends.

## Customer screens

**New order** is one page of numbered steps, in this order. 1 Your details: your name and email. 2 Pickup day and time: choose the pickup day (each day shows Available, Closed or Sold out, and the earliest open day is selected), then the pickup time. 3 Products and quantities: add items from that day's menu, with stock shown in words ("Only 2 left", "Sold out") and "Max per order" on each item. 4 Notes and basket: add notes if you want. The basket shows the volume discount as its own line with a minus sign, and any store credit used, then "Place order". Required fields say "(required)" and optional ones say "(optional)". Place order first checks the order without saving it, then opens a demo checkout page. The checkout and the confirmation repeat the customer's notes. Pay saves the order as paid. An order paid fully by store credit skips the demo checkout and is saved at once. Cancel leaves no order and keeps the basket. An order exists only once it is paid, and the order number shows only after that. The confirmation holds a private link to view or cancel the order before the cutoff.

**My orders** opens with a summary box and one "Place new order" button on the page. Upcoming and Past follow, by pickup day, newest first. Each order is one row with one status pill, and the row shows the date with its year. It opens to show the items, a count such as "1 of 4 done" above the progress list (Paid, Being baked, Ready for pickup, Picked up) and "Cancel order". Cancelling asks first ("Cancel order" or "Keep order") and says where the money goes, for example "$11.25 refunded to card, $13.75 returned to store credit." The cancelled row says the same sentence, with the Cancelled pill, and stays under Upcoming until its pickup day has passed. An order not picked up shows one pill and one sentence about the money.

## Staff screens

Kitchen, Packing and Counter show only today and future pickup days and open on the nearest one.

- **Kitchen.** For each item: quantity to bake, how many are baked (a stepper) and a status (Not started, In progress, Baked).
- **Packing.** Baked stock goes to orders in pickup-time order. An order shows Waiting for baking or Ready to pack. "Mark ready for pickup" moves it on, and "Undo" puts it back until it is picked up. The summary reads like "1 of 3 packed".
- **Counter.** Ready for pickup, Picked up and Not picked up. Orders still waiting for baking or packing sit in closed sections and cannot be handed over. The summary reads "x of y picked up". "Mark picked up" is on the row. "Mark not picked up" is in the opened row, and only after the pickup time has ended. It asks first and says where the money goes ("$24.75 kept as store credit for Jonas Pell."). Nobody takes payment at the counter. Only one section is open at a time.
- **Orders (owner).** All orders for the chosen period. The summary names the period ("All orders", "This month" or the typed dates). Six tiles always show, zeros included: Waiting for baking, Ready to pack, Ready for pickup, Picked up, Not picked up and Cancelled. When a pickup day ends, every order nobody collected becomes Not picked up on its own, with the money handled by the owner's setting; if the counter forgot to record a pickup, "Mark picked up" on that row puts it right. They add up to the summary line. An empty period says "None in this period." once, with all six tiles at zero. Each status is a closed section with its count. A past day with orders still waiting shows the Action needed line "Mark the 2 waiting orders as picked up or not picked up." with a link that opens that day's orders. Once a day is reconciled or closed its orders cannot change: every row of that day (waiting, picked up, not picked up, refunded or cancelled) says "Reopen Dec 5 to change this." and the link opens the reopen dialog. An order not picked up and refunded by the setting reads "Not picked up: refunded." A cancelled order says where the money went, in the same words the customer sees. On other days the owner can cancel an order, change a not picked up order to a refund, or undo store credit.
- **Reports (owner).** Reconciliation, Sales, Best sellers and Waste, all following one period (This month, Last month, This quarter, This year, or From and To dates). The period opens on the one that holds the latest past pickup day with orders. Dates can be typed as Dec 30, 2026, 12/30/2026, 2026-12-30 or 30 Dec 2026. Net sales means gross sales, minus discounts, minus refunds, and it is the same figure on every tab. The Reconciliation table lists each pickup day with Paid orders, Net sales, Store credit, Expected payout, Received, Difference and Status. Expected payout is the card total and is shown, not typed. Press Reconcile on a day to enter the amount received. A pickup day still to come shows Upcoming, with no Reconcile button, and the script refuses it until the day has come. Amounts not entered yet read "Not yet received". While orders still wait, the panel shows one Action needed line, "Mark the 2 waiting orders as picked up or not picked up.", which opens Orders for that day; Close day uses the same line. The summary reads the same on every tab ("Dec 1 to Dec 31, 2026: $107.30 net sales; 1 of 3 reconciled."), and an empty period says "None in this period." A payout difference is an Action needed, with the field "Reason for the $1.75 difference", until a reason is saved. After that it is a Check, in the table, in the panel and here alike, and its link highlights the day's row. Close day in the Reconcile panel opens the day summary with Close day ready. "Store credit owed" follows the period.
- **Admin (owner).** Maintain menu, Maintain pickup days, Maintain settings, Maintain checks and Maintain users. Maintain pickup days lists Upcoming and Past days. Statuses read Not open yet, Open for orders, Orders closed and Day closed. Every row has one Edit button, and the edit panel holds the rest (image, publish, close orders, day summary, remove access). A reconciled or closed day is locked everywhere: its row has a "Reopen Dec 5" link, Edit opens a read-only view with the day summary that says "Reopen Dec 5 to change this.", Maintain menu shows no Add or Edit for it, and the script refuses any change to it. A removed user opens as a read-only view, and Last active shows in the user's panel. An image change is kept only when Save changes is pressed. Add a user opens with no role ticked, and several roles read like "Kitchen, Packing and Counter". Settings holds what happens to an order that is not picked up (keep as store credit, the default, or refund) and the volume discount, each with a change log. Maintain checks lists data problems and links to the fix. Maintain users shows a role guide and who has access.

## Messages

There are three levels. **Action needed** (maroon) means something is wrong, such as a payout difference or a failed data check. **Check** (gold) needs a look but may be fine. **Info** (blue) is a hint. The headline carries the colour and the detail below is plain text. Success messages are toasts, never boxes, and a toast clears when the role or screen changes. Error summaries are one component: white with a 2px maroon border. Every Action needed and Check item is a link that opens and highlights the place to deal with it. Empty lists say "None." and every list has a summary box, even when empty. Errors are listed together at the top of the form, each linking to its field, and they clear as soon as the field is valid. Every page with sections has an Expand all or Collapse all link, and sections show a count only while closed.

## Words used

One word per thing, everywhere: Ready for pickup, Picked up, Not picked up, Store credit, Refunded, Mark not picked up, Undo, Net sales, Reconciliation, Pickup day, Order cutoff. The only fixed wording is the "Demo checkout" heading on the payment step.

## Process in one page

1. **Set up (owner).** Add a pickup day with times and cutoff, add menu items with price, stock and a maximum per order. Data checks run first, and Publish works only when they pass.
2. **Orders (customer).** Orders are saved one at a time under a lock, so the last loaf cannot sell twice. A repeat tap with the same payment reference saves one order.
3. **Bake (kitchen), pack (packing), hand over (counter).** Each step is refused until the step before it is done.
4. **Not picked up.** The owner's setting keeps the money as store credit or refunds it. Credit belongs to the customer's email and is used first on the next order, only when the customer has signed in.
5. **Reconcile (owner).** Compare net sales with the payment provider's payout. A difference needs a note. Who and when is logged. The Reconcile panel opens inside the day's row. Expected payout is shown, not typed. The owner can reopen a reconciled day with a reason, which is logged.
6. **Close day (owner).** Refused with a plain message until the payout is reconciled. Then the summary is saved and the day is locked. The owner can still reopen a closed day (Reopen Dec 5) with a reason. The reason is logged and the amounts are entered again.

## How it is built

One web page plus a small Google Apps Script in the owner's own Google account. The script handles one request at a time with a lock, checks the role and the stock again, and only then writes the order and returns the number. The shared logic is in `src/core.gs`. It runs in Apps Script, in the page and in the tests. `tools/build.js` writes the single page `docs/index.html`.

## Setting it up for a client

1. Copy the tabs in `src/csv/` into a Google Sheet: Events, Menu, Orders, Subscribers, Users, DaySummaries, Reconciliation, Settings and SettingsLog.
2. In Apps Script, paste the `.gs` files from `src/` and `appsscript.json`.
3. Deploy as a web app that runs as the user accessing it, so staff sign in with Google.
4. Point the website's order button at that address.
5. Each week: add a pickup day and menu rows, set stock, publish. Make a copy of the Sheet after each pickup day.

## Demo tools

The small "Demo tools" link in the footer shows today's real date, a "Pretend today is" field, two jump buttons ("Pickup day Dec 26, 8:00 pm" and "The day after") that move the pretend date to the next seeded pickup day, the order-page edge cases and Reset data. Typing any date, or pressing "Use real date", rebuilds the sample data around that date, the same as opening the page with `?today=2027-06-15`. The sample data is built relative to today, so the demo, its flows and its checks work on any real date and at any hour.

## Checks

- `npm test` runs the logic tests, checks the built page is current, and clicks through the screens to confirm every behaviour QA asked for (`tests/acceptance_check.py`).
- `npm run test:browser` clicks every path at desktop and phone widths and checks that nothing overflows.
- The shared InterNova rules check reads `docs/index.html` with `tests/app_map.json`. It must report "ALL RULES PASS" at 1280, 1024 and 390 pixels wide, on the plain page, every date variant and every flow in the map.
