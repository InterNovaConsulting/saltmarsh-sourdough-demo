# Saltmarsh Sourdough: order page that cannot oversell

**InterNova demo build with invented data.** No real client. *Connecting what is. Creating what's next.* Saltmarsh Sourdough is an invented bakery. The people, prices, dates and emails (all example.com) are made up. No real payment handles are used.

## What it does
A small bakery sells bread on pickup days only. Stock is tiny, so the same loaf must never be sold twice. People sign in with one or more roles (Customer, Kitchen, Packing, Counter or Owner), and a person sees only what their roles give them. Every page opens with a plain-words box that says what is happening and what the page is for.

- **Home.** Warm, phone-first, with a photo banner. One clear button: "Order for pickup".
- **Order (customer, no account).** Two pickup days open at once, each with its own menu, stock, pickup times and cut-off. Items say "Available", "Only 2 left" or "Sold out" in words, with an icon and colour. "Max 4 per order" on each item. Correct totals. The owner's offer (5% off 6 or more items to start with) shows as a note above the menu, before anything is in the basket, and as its own line with a minus sign in the basket, rounded half up. At checkout the customer chooses "Pay now by card" or "Pay at pickup (cash, card, Zelle or Venmo)". Pay now opens a clearly labelled demo checkout page, see "Card payment" below. The order number shows only after the order is saved. The confirmation holds a private link so the customer can view or cancel their own order before the cut-off.
- **My orders (signed-in customer).** Each order shows its full progress: Ordered, Paid (or Pay at pickup), Being baked, Packed, Ready to collect, Collected. Buttons to view or cancel it.
- **Kitchen.** To bake only: each item shows Quantity, how many are Baked (a stepper), and a status (Not started, In progress, Baked). The box says, for example, "4 of 5 items baked. 1 to go."
- **Packing.** A separate role and page. Each order shows To pack, Packed or Waiting for baking, with a Mark packed button once its items are baked. Kitchen cannot pack and Packing cannot bake. Packing can also press Unpack on an order until it is collected.
- **Counter.** Ready to collect, Paid and collected ("Collected" on a phone), Not collected. Orders that are not packed yet wait in a closed list and cannot be handed over. "Collect" opens a payment step with four buttons: Paid by cash, Paid by card, Paid by Zelle, Paid by Venmo. An order already paid online shows "Paid online", has no payment step, and can be marked collected or Not collected. A paid-online order marked Not collected goes to the owner, who chooses Refund (simulated, shown as Refunded, out of the takings) or Keep as credit (stays in the takings). Neither choice blocks reconciling or Close the day. Staff can mark an order Not collected, and undo a mistake until the day is reconciled.
- **Back office (owner).** Orders (order number and discount shown by default, more columns on request), Menu (price, stock, Max per order, Still available, image buttons), Pickup days (announce, close, Day summary and Close the day), Discounts (the owner's offer, with a change log) and Checks (data checks with buttons that jump to the fix).
- **Reports (owner).** Takings, then Sales, Best sellers and Waste, all with a Period (This week, Last week, This month, Last month or Custom dates, written mm/dd/yyyy) and a pickup day. Dates are US style ("Sat, Dec 19, 2026") and weeks run Sunday to Saturday. **Takings is one rule everywhere: money received for that pickup day, which is card paid online plus payments taken at collection.** The Takings tab, the Day summary and the Reports headline show the same figure. Takings shows each day in the period (a table on desktop, two-line rows on a phone). Pick a day to count the drawer: a three-column table (Method, Expected, Counted) with the difference under each field, and a sticky Mark reconciled bar. Kitchen, Packing, Counter, Menu and Reports open on the next pickup day that is still taking orders.
- **Money decisions (owner, in Back office).** A paid-online order that was not collected waits for the owner. Refund and Keep as credit each open a confirm step with an optional note. The refund step says it cannot be undone. Keep as credit can be undone with Undo credit until Close the day. After either choice the row reads Refunded or Kept as credit.
- **Reconcile (owner).** While orders are open, the page says when they close ("Orders close Thu, Dec 17, 6:00 pm. You can reconcile after that.") with a link to the pickup day. The owner can press Reopen reconciliation, give a required reason, and count again. Who, when and why are logged. This is allowed only before Close the day.
- **Confirmations.** Kitchen shows "Country loaf: 3 of 4 baked". Menu edits name what changed ("Saved: Honey rolls (box of 4), max 4 per order").
- **Users and access (owner).** Who can sign in, with each person's roles as checkboxes. Invite (tick one or more roles), change roles and remove (with a question first). One sample person, Dana Whitfield, holds both Packing and Counter and sees exactly those two sections.
- **Photos.** `docs/assets/hero.jpg` and `docs/assets/products/<SKU>.jpg` load beside `docs/index.html` (needed for GitHub Pages). A calm placeholder shows if one is missing. In Back office each menu row has Add image, Change and Remove (JPEG or PNG, up to 2 MB). In this demo the images stay in the browser only.
- **Demo tools.** A small panel in the footer holds the edge-case buttons (someone else orders the last loaf, the same race with no lock, a double tap, the cut-off passing) and "Reset data". The sign-in page shows a one-line "Demo sign-in" marker. The other screens carry no demo wording.

### Card payment (demo)
"Pay now by card" saves the order as pending and opens a demo checkout page: "Demo checkout: in the real system this is the payment provider's secure page (for example Stripe or Square). No card details are entered here." It has two buttons, Pay and Cancel, and never a card form. Pay marks the order "Paid online". Cancel keeps the order, shows "Not paid", and offers "Pay now by card" again or "Pay at pickup instead". In a real build the provider's page takes the card, and the provider tells the script whether it worked. The order's payment column holds the state (Pay at pickup, Card online (pending), Card online (paid), Card online (not paid), Card online (refunded)). Cancelling an order that was paid online marks it refunded.

### Customer sign-in (demo)
A customer can sign in with an email and a 6-digit code. In the demo the code is shown on screen as "Demo code". A real build emails it. Signing out, or switching customer, clears the order form. A signed-in customer sees only My orders and Order. Opening any other page shows the no-access page with a Sign in link. The private order link still works without signing in.

Open `docs/index.html` in any browser. Nothing else is needed.

## Sign-in in a real build
- **Staff use Google sign-in.** The script is deployed as a web app that runs as the user accessing it, so Google tells the script who is calling. Customers need no account.
- **The script checks the role on every call.** It reads the signed-in email itself (`Session.getActiveUser().getEmail()`), looks it up in the Users tab, and refuses anything that role may not do. The page never says who it is. A removed user is refused at once.
- **Pages by role.** A person sees only what their roles give them. If they hold two roles they get both, and nothing else. See the access table below.
- **Actions by role.** Mark baked: Kitchen. Mark packed: Packing. Collect, Not collected and Undo: Counter. Cancel, Refund, Keep as credit, discount rule, reconcile, Close the day and users: Owner. The script checks this on every call, whatever the page sends.
- **Customers cancel with a private token** that is part of their link. It works only before the cut-off.
- In this demo the staff sign-in lists roles (Owner, Kitchen, Packing, Counter, Packing and Counter, and a Removed user that shows the blocked page), not names. The sample person's name shows only after sign-in, in the header. In the real system everyone signs in with their own Google account.

### Access table
| Role | Sees | Can do |
|---|---|---|
| Customer | Order. My orders after signing in with an email and a code | Order, pay by card or at pickup, follow and cancel their own orders |
| Kitchen | Kitchen | Record what is baked |
| Packing | Packing | Mark orders packed once baked |
| Counter | Counter | Hand over orders, take payment, mark not collected, undo |
| Owner | Back office, Reports, Users and access | Prices, stock, pickup days, cancel, refund or keep as credit, reconcile, close the day, manage users |
| Packing and Counter (one person, two roles) | Packing and Counter, nothing else | Mark packed, then hand over and take payment |

Every other view is refused, including when someone types its address (the part after `#`). The browser check tests each role, the combined person and a signed-out customer.
- Google facts used here are listed with links in `docs/FACTS.md`. Settings differ between deployments, so test with a real second account before launch.

## Process map (one page)
Process first: this map comes before any build. On a real job it is agreed in writing with the client before work starts, and every process document is checked before it goes to a client.

**1. Who**
| Role | How they sign in | What they do | Decides |
|---|---|---|---|
| Customer | No account, or email and code | Picks a pickup day, orders, pays by card or at pickup, follows and can cancel their own order | What to buy |
| Owner | Google sign-in | Sets prices, discount, pickup days and users. Reconciles takings. Closes the day. Reads reports | How much to bake, what to keep or drop, prices |
| Kitchen | Google sign-in | Bakes | Nothing alone. They follow the list |
| Packing | Google sign-in | Packs baked orders by pickup time | Nothing alone. They follow the list |
| Counter | Google sign-in | Hands over packed orders, takes payment, marks not collected | Nothing alone. They follow the list |

**2. Data in**
- **Setup (owner).** Per pickup day: name, pickup date, pickup times with capacity, order cut-off, menu items with price, stock and a maximum per order. The name must match the date (a "Saturday" day must fall on a Saturday).
- **Discount rule (owner).** On or off, the percent off, and the number of items needed. New orders use the rule at the time. Orders already placed keep theirs. Every change is logged with who and when. A real build could add one-off discounts for a single order, but only with the owner's permission and a written reason.
- **Checks on setup.** Run before a day opens: name, weekday, times, capacity, a valid cut-off before pickup, at least one item, no duplicate SKU, price, stock, maximum per order. Each failure gives a "Fix:" message.
- **Orders arrive** from the Order page. Checks at save, under the lock: stock, maximum per order, cut-off, slot capacity, name, email, pickup time. A repeat tap with the same reference returns the same order.
- **Kitchen, packing and counter records.** Items baked, orders packed, payment method and amount.
- **Counts at the end of the day.** The cash float, and the amounts counted or received for Cash, Zelle, Venmo, Card in person and Card online.

**3. Work, for each pickup day**
| Step | Who | What can go wrong | Handled by |
|---|---|---|---|
| Open orders | Owner | Setup mistake | Data checks; Announce only works when they pass |
| Orders until cut-off | Customer | Last loaf ordered twice; double tap | Lock; same reference saves once |
| Bake | Kitchen | Bake too much or too little | To bake list, final after cut-off; progress shown per item |
| Pack | Packing | Packed before it is baked; wrong bag | Mark packed refused until every item is baked; packing list by pickup time |
| Hand over | Counter | Handed over before packing | No Collect button until packed; the script refuses it too |
| Payment | Customer or Counter | Method not recorded; two tills collect the same order; paid online and again at the till | Method required; the second till is told "already collected"; an order paid online shows "Paid online" and has no payment step |
| Not collected | Counter | Marked by mistake | Undo; stock is not returned (it was baked) |
| Cancel before pickup | Owner or the customer | Stock lost | Cancel gives the stock back |
| Reconcile takings | Owner | Drawer or app does not match | Total takings equal the paid orders. Expected cash = float + cash taken. Difference shown with a required note; who and when saved; payments locked |
| Close the day | Owner | Closed with orders still waiting or takings not counted | Refused with a "Fix:" message; then the summary is saved and the day is locked |

**Statuses.** Words on screen, what they mean, who acts next, the buttons, and where the item goes.

*Orders*
| Status | Meaning | Who acts next | Buttons | Goes to |
|---|---|---|---|---|
| Being prepared (staff see "Not packed yet") | Saved. Not packed | Packing | Mark packed, Unpack (Packing); Cancel (Owner, or the customer before the cut-off) | Ready to collect, or Cancelled |
| Ready to collect | Packed and waiting | Counter | Collect, then Paid by cash, card, Zelle or Venmo (or Mark collected if paid online); Not collected | Paid and collected, or Not collected |
| Paid and collected | Handed over and paid, with method and time | Nobody | Undo (until the day is reconciled) | Locked when reconciled; counts in takings and sales |
| Not collected | Not picked up | Owner reads Waste | Undo (until reconciled) | Counts in Waste |
| Not collected, paid online | Paid by card but not picked up | Owner | Refund (cannot be undone), Keep as credit (Undo credit until Close the day), each with a confirm step | Refunded (out of takings) or Kept as credit (stays in takings) |
| Cancelled | Cancelled. An order paid online is refunded | Nobody | None | Stock goes back on sale |

*Items to bake*
| Status | Meaning | Who acts next | Buttons | Goes to |
|---|---|---|---|---|
| Not started | None baked | Kitchen | Stepper + | In progress |
| In progress (2 of 3) | Some baked | Kitchen | Stepper - and + | Baked |
| Baked | All baked | Packing | Stepper - | Orders can be packed |

*Online payment*
| Status | Meaning | Who acts next | Buttons | Goes to |
|---|---|---|---|---|
| Pay at pickup | The customer pays at the counter | Counter | Paid by cash, card, Zelle or Venmo | Paid and collected |
| Card online (pending) | Waiting on the demo checkout | Customer | Pay, Cancel | Paid online or Not paid |
| Paid online | Paid by card before pickup | Counter | Mark collected | Paid and collected |
| Not paid | The card payment did not go through | Customer | Pay now by card, Pay at pickup instead | Paid online or Pay at pickup |
| Refunded | Order cancelled, or not collected and refunded | Nobody | None | Counts as no takings |
| Credit | Not collected, money kept as credit | Owner | Undo | Stays in takings |

*Packing*
| Status | Meaning | Who acts next | Buttons | Goes to |
|---|---|---|---|---|
| Waiting for baking | Some items not baked | Kitchen | None | To pack |
| To pack | All items baked | Packing | Mark packed | Packed |
| Packed (with time) | In the bag | Counter | None | Ready to collect |

*Pickup days*
| Status | Meaning | Who acts next | Buttons | Goes to |
|---|---|---|---|---|
| Not open yet | Draft. Not shown to customers | Owner | Announce (after the checks pass) | Open |
| Open | Taking orders until the cut-off | Customers | Close now | Closed |
| Closed | Cut-off passed. Bake, pack, collect | Kitchen, Counter | Day summary | Reconciled once takings are counted |
| Reconciled | Takings counted and signed. Payments locked | Owner | Day summary, then Close the day | Done |
| Done | Closed and locked with its summary | Nobody | None | Stays as the record |

**4. Information out**
| Report | Decision it supports |
|---|---|
| To bake list | How much of each item to bake, and how far along |
| Packing list by pickup time | How to pack, and what is ready |
| Ready to collect list | Who to hand over to, and what money is due |
| Takings by day and by payment method (Cash, Zelle, Venmo, Card in person, Card online) | Whether the drawer and the payment apps match the app |
| Day summary (saved when the day is closed) | The record of the day: sold, collected, not collected, waste, takings |
| Sales by item for a period, with gross, discounts and net | Which prices and discounts to keep |
| Best sellers | What to bake more of |
| Waste (baked, not collected) | What to bake less of, and whether to take payment up front |

**5. Control**
- **Access by role.** The script checks the role on every call (see "Sign-in in a real build").
- **Audit trail.** The Orders tab is the order log: order number, reference, time, status, payment state and method, amount, packed and collected times, and the discount used. The reconciliation and the discount changes are logged with name and time. Never delete rows.
- **Errors.** Every refusal shows a "Fix:" message. Nothing is half saved.
- **Locks.** Orders, baking, packing, payments, reconciling and closing the day all use the same script lock, so two devices cannot clash.
- **Backups.** Make a copy of the Sheet after each pickup day (File > Make a copy). Version history is a second safety net.

## How it is built
The website is one page kept online free. Orders are written into the owner's own Google Sheet by a small script (Google Apps Script) in the owner's Google account. The script handles one request at a time with a lock, checks the role and the stock again, and only then writes and gives the order number.

## How a client would use it
1. Copy the tabs in `src/csv/` into a Google Sheet: Events, Menu, Orders, Subscribers, Users, DaySummaries, Reconciliation, Settings and SettingsLog.
2. In Apps Script, paste the `.gs` files from `src/` and `appsscript.json`.
3. Deploy as a web app that runs as the user accessing it, so staff sign in with Google. Customers use the order page without an account.
4. Point the website's order button at that address.
5. Each week: add an Events row and Menu rows, set stock, press Announce. On pickup day the Kitchen bakes and packs, the Counter collects and takes payment, and the owner reconciles the takings and closes the day.

## Sheet layout
- **Events:** event_id, name, pickup_date, cutoff (ISO date and time), status (draft, open, closed, done), slots (separated by `|`), slot_capacity.
- **Menu:** one row per item per event: event_id, sku, name, description, price, stock, max_per_order, active, baked (filled in by the Kitchen).
- **Orders:** written by the script, never by hand: order_number, ref, event_id, created_at, name, email, slot, notes, items (`SKU:qty;SKU:qty`), total, payment (Pay at pickup, Card online (pending, paid, not paid or refunded)), status, payment_method, paid_amount, collected_at, token (the private link), packed_at, discount_percent, discount_min_items, discount_amount. Status is new, collected, noshow or cancelled.
- **Users:** name, email, roles (one or more of owner, kitchen, packing, counter, joined with a semicolon like packing;counter), status (active, invited, removed), last_active.
- **DaySummaries:** one row per closed day: the numbers saved when the day was locked.
- **Reconciliation:** one row per payment method per day: expected, counted, difference, note, who and when.
- **Settings and SettingsLog:** the discount rule, and a line for each change with who and when.
- **Subscribers:** name, email, wants_announcements.
- Stock left is worked out as stock minus sold in the Orders tab. Cancelling an order (status `cancelled`) gives the stock back.

## What it costs to run
Nothing new. The page is one static file that can sit on free hosting, and the script and Sheet live in the owner's Google account. Check Google's current limits page for email and script run limits before launch (not verified here, see `docs/FACTS.md`).

## How it was tested
`npm test` (Node 18 or later, no packages) runs 117 checks against the real `.gs` files with a mock Sheet and mock lock: money and rounding, stock, slot capacity, form checks, cut-off at the exact second, duplicate submissions, simultaneous orders (25 customers for 7 loaves sells exactly 7; the same race with no lock oversells, which proves the test can catch the problem), roles and access (every action refused for the wrong role, Packing and Kitchen kept apart, removed users, customer cancel by token), customer sign-in with the demo code, baking and packing rules, the counter gate, payment methods, card payment (pending, paid, not paid, refund on cancel), takings and reconciliation (card split, total equals paid orders, expected cash = float + cash taken, difference needs a note, locking), the discount rule (on, off, bounds, new orders only), order progress for the customer, the day summary and Close the day, report periods (weeks start on Sunday, To not before From), and a check that every pickup day name matches the weekday of its date. It also checks that `docs/index.html` holds the current script code.

`python3 tests/browser_check.py` drives the page in a real browser at desktop and phone width: sign-in and roles, the blocked page, users, spacing measured in pixels, same-size fields, no figures in the heading font, customer sign-in with the demo code, My orders, the demo card checkout (Pay and Cancel), the kitchen, packing, counter, takings, discount and report flows, and the order flow with its edge cases. `python3 tests/overflow_check.py` opens 264 screen states at three widths and fails if any text is wider than its box. Both need Playwright for Python and Chromium.

To change the shared rules, edit `src/core.gs`, then run `node tools/build.js` to refresh `docs/index.html`.

## What could go wrong and how it is handled
- **Two people order the last loaf.** The script lock makes orders wait their turn. The second person sees a clear message, the basket updates, and they can adjust.
- **Double tap or slow connection.** The button locks, and every order carries a reference. The same reference returns the same order number and saves once.
- **Cut-off passes while someone types.** The time is checked again at save. They are told to choose another event.
- **Missing name, email or pickup time.** "Fix:" messages say what to do, in words and with an icon.
- **Pickup slot full.** Refused with a message to choose another time.
- **The script is busy or the lock times out.** The customer is asked to press the button again. Nothing is half saved.
- **Names or notes starting with `=`.** Made safe so they cannot run as spreadsheet formulas.
- **Owner types a bad price, stock or discount.** Rejected with a "Fix:" message. In the real Sheet, add data validation to the Menu columns.
- **Owner lowers stock below what is sold.** Existing orders stay. New orders are refused.
- **Bad cut-off date in the Sheet.** The event stays closed.
- **Pickup day name says the wrong weekday.** The checks refuse to announce it.
- **Card payment fails or is cancelled.** The order is kept and shown as Not paid. The customer can try again or pay at pickup.
- **Handing over an order that is not packed or not baked.** No Collect button, and the script refuses it too.
- **Two counter devices collect the same order.** The lock lets one through. The other sees "already collected".
- **Order marked paid or not collected by mistake.** Undo puts it back, until the day is reconciled.
- **The till or a payment app does not match.** The difference is shown, a note is required, and who signed it off is saved.
- **Someone opens a page they may not use.** "You don't have access to this. Ask your admin."
- **Setup mistake.** Data checks stop the pickup date opening until fixed, with buttons that jump to the fix.

## Handover guide
1. **Weekly routine.** Add the event on the Events tab (status `draft`). Add its Menu rows with stock and Max per order. Press Announce to open it and email subscribers.
2. **During orders.** Watch the Orders tab. Cancel an order from Back office. Do not delete rows or change order numbers or refs.
3. **Changing stock.** Edit the stock on the Menu tab. The page picks it up on the next visit.
4. **Changing the discount.** Back office, Discounts. New orders use it from then on.
5. **Pickup day.** Kitchen bakes, Packing packs, Counter collects. The owner counts the till and the payment apps in Reports, Takings, marks it reconciled, then closes the day from Pickup days.
6. **People.** Users and access: invite, change role, remove.
7. **If something looks wrong.** Check the Orders tab first. It is the single source of truth.
8. **Changing the script.** Edit, then redeploy as a new version. Orders in flight are protected by the lock.

## Terms used
Standard retail and bakery wording, kept the same on every screen. No tax is charged in this demo, so no tax terms appear. These are common trade terms, not quoted from an official list.

| On screen | Meaning |
|---|---|
| SKU | Stock keeping unit: the short code for an item (kept in the data, not shown to staff) |
| Price | Price for one item |
| Stock | Quantity put on sale for that pickup day |
| Still available | Stock minus items ordered |
| Max per order | Most of one item one customer can order |
| Availability | Available, Only N left, Sold out |
| Order cut-off | Last moment to place an order |
| Owner's offer | Percent off an order with at least a set number of items, rounded half up to the cent. Set by the owner |
| Subtotal, Total | Before and after the discount |
| Amount due | What the customer pays on collection (cash, card, Zelle or Venmo) |
| Pickup day, pickup time | The collection day and time window |
| To bake | How much of each item to bake, and how many are baked |
| Packed | The order is in its bag, ready for the counter |
| Ready to collect | Packed and waiting at the counter |
| Paid and collected | Handed over and paid (status `collected`) |
| Not collected | Not picked up (status `noshow`, usually called a no-show) |
| Missed | Items in orders that were not collected (shown in Sales and Waste) |
| Payment method | Cash, Card, Zelle or Venmo |
| Paid online | Paid by card on the checkout page before pickup |
| Card in person | Card taken at the counter |
| Card online | Card paid before pickup |
| Taken | Money received for the pickup day: card paid online plus payments taken at collection. Excludes the float |
| Takings | The money taken for a pickup day, by payment method. Equals the sum of the paid orders |
| Float | The cash in the drawer before the first customer, used to give change. Shown on its own line, outside the takings |
| Expected | For cash, the float plus cash taken. For the other methods, the takings |
| Cash up, reconciliation | Counting the till and the payment apps and comparing them with what the app recorded |
| Difference | Counted minus expected. Short means money is missing. Over means there is more than expected |
| Gross sales | Item prices times quantity, before discounts |
| Net sales | Gross sales less discounts. Equals the money taken |
| Waste | Items baked but not collected, at unit price |
| Best sellers | Items ranked by quantity collected |
| Period | The dates a report covers. Weeks start on Sunday. Custom dates are mm/dd/yyyy |
| Packing | The role that packs baked orders |
| Day summary | The day's numbers: sold, collected, not collected, waste, takings |
| Done | The day is closed and locked |
| Data checks | Setup checks run before a pickup day opens |

Cash-up wording follows common point-of-sale guides, for example [Shopify, balancing a cash drawer](https://www.shopify.com/retail/balancing-a-cash-drawer) ("A starting balance, or float, provides cash for change") and [Lightspeed, balancing a cash register](https://www.lightspeedhq.com/blog/balance-cash-register/) (an overage means more money than the recorded sales).

## What a real launch needs
- **A domain name** for the website (the one real cost), and a hosting choice. Free static hosting is enough.
- **A final look at the stock rules** with the owner: low-stock threshold (3), Max per order, the owner's offer (5% off 6 or more by default), slot sizes, and cut-off time.
- **A real card provider** (for example Stripe or Square) in place of the demo checkout, and the real payment handles for Zelle and Venmo shown at pickup.
- **A real confirmation email** wording, and a check of Google's email limits.
- **A live test** with the owner's real Sheet and a few friends ordering at once.
- Real photos and the bakery's real name, text, and prices. The bakery here is invented.

## Folder
- `docs/index.html` the demo page; `docs/assets/` its photos and logo; `docs/FACTS.md` Google facts checked
- `src/` Apps Script (`core.gs`, `Code.gs`, `SheetStore.gs`, `MemStore.gs`, `appsscript.json`) and `csv/` Sheet layouts
- `tests/` Node and browser tests and mocks; `tools/` page build; `screenshots/`

---
InterNova demo build with invented data. Connecting what is. Creating what's next.
