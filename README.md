# Saltmarsh Sourdough: order page that cannot oversell

**InterNova demo build with invented data.** No real client. *Connecting what is. Creating what's next.* Saltmarsh Sourdough is an invented bakery. The people, prices, dates and emails (all example.com) are made up. No real payment handles are used.

## Label standards

Every visible label uses the common US bakery, retail or accounting word. "Source" names the convention each word follows (Shopify and Square order and sales reports, QuickBooks accounting, bakery production sheets). The last column says whether it was changed in the latest pass.

| Current wording | Standard US term and where it comes from | Changed? |
|---|---|---|
| Orders, Reports, Admin (top tabs); Kitchen, Packing, Counter | Plain job names used on bakery and retail floors | No |
| Maintain menu, Maintain pickup days, Maintain settings, Maintain checks, Maintain users | InterNova portfolio naming for admin screens (set by the owner of the demos, kept on purpose) | No |
| Ready for pickup | Order status in Shopify and most US retail "order pickup" | Yes (was Ready to collect) |
| Picked up / Not picked up / Mark picked up | Order pickup status in US retail (was Collected, Not collected, Mark collected) | Yes |
| To pick up | Same family (was To collect) | Yes |
| Waiting for baking, Ready to pack, Ready for pickup, Picked up, Not picked up | One set of status words everywhere (tiles, pills, sections, owner and staff). "Not packed" is gone | Yes |
| Mark as packed, Undo packed | Packing action wording | Yes (was Unpack) |
| Close orders (stop taking orders), Close day (lock the day) | Short action names | Yes (were Close now, Close the day) |
| Not started, In progress, Baked, To bake, Quantity | Bakery production-sheet wording | No |
| Store credit | Retail term for money kept for a later purchase | Yes (was Kept as credit) |
| Refunded, Refunds | Retail and accounting | No |
| Volume discount | Retail term for "% off when you buy N or more" | Yes (was Owner's offer) |
| Max per order | Retail "purchase limit" shown as a plain phrase | No |
| Order cutoff | US spelling | Yes (was Order cut-off) |
| Publish (a pickup day) | Standard action to make something visible to customers | Yes (was Announce) |
| Pickup day, Pickup day, Pickup time | Retail pickup wording | No |
| Gross sales, Refunds, Net sales | Accounting and Square/Shopify sales reports: gross minus refunds is net | No (introduced in the Reports pass) |
| Net sales (one definition: gross sales before discount, minus Discounts, minus Refunds; a no-show kept as store credit is a refund to store credit) | Same figure in the headline, the item table and Best sellers | Yes (the picked-up sales measures are gone) |
| Waste at menu price | What the unsold items would have sold for | Yes (was Waste value) |
| Items sold, Best sellers, Waste | Bakery and retail reporting; "Waste" is the bakery word for unsold product | No |
| Not picked up (% of ordered) | Share of ordered items not picked up | Yes (was Missed) |
| Reconciliation, Payment reconciliation, Expected, Received, Difference, Reconciled | Accounting terms for matching a payout to recorded sales | No |
| Paid orders, Order, Customer, Amount | Retail order lists | No |
| Day summary | End-of-day summary used in cafes and retail | No |
| Period, From, To, This month, Last month, This quarter, This year | Standard report date filters | No |
| Paid, Being baked, Packed, Ready for pickup, Picked up (customer progress) | Order tracking steps | Partly (last two reworded) |
| Edit, Add a menu item, Add a user, Remove access, Save changes, Cancel, Change | Standard admin buttons | No (Remove moved from the row into Edit) |
| Switch role, Sign in | Standard account wording | No |
| Demo checkout | Fixed wording for the payment step (kept exactly) | No |

**One action button per table row.** A row shows at most one action button. More actions sit in the opened row: Users has Edit on every row (your own too, and removed people, where Edit restores them), and Remove access is inside the Edit panel except on your own row. Counter rows have Mark picked up, and Not picked up is inside the opened row. Menu and Settings rows have Edit only (image buttons are inside the Edit panel). A browser check fails if any row shows two action buttons. Quantity steppers (minus and plus) are controls, not action buttons.

## What it does
A small bakery sells bread on pickup days only. Stock is tiny, so the same loaf must never be sold twice. People sign in with one or more roles (Customer, Kitchen, Packing, Counter or Owner), and a person sees only what their roles give them. Every page opens with a plain-words box that says what is happening and what the page is for.

- **Home is the order page.** Warm, phone-first, with a photo banner and a short intro. Directly below is one block, "Place your order": choose a pickup day (each date has an "Available", "Closed" or "Sold out" pill and the earliest available date is preselected), then the menu for that date, pickup time, your details and checkout. The old #home and #order links land on the same page.
- **Order (customer, no account).** A hero picture carries the name and one line of text. The order form then runs in order: Your details (name, email), Pickup (date, then time), Your order (the menu for that date), Notes (optional), and the basket with Place order. Changing the date changes the menu and the basket checks, and error messages are listed in the same order as the page. Two pickup days are available at once, each with its own menu, stock, pickup times and cutoff. Items say "Available", "Only 2 left" or "Sold out" in words, with an icon and colour. "Max 4 per order" on each item. Correct totals. The volume discount (5% off 6 or more items to start with) shows as a note above the menu and as its own line with a minus sign in the basket, rounded half up. **The customer pays by card when they order, and only then.** There is no "pay at pickup". Place order first checks the order (stock, pickup time) without saving anything, then opens a clearly labelled demo checkout page, see "Card payment" below. **An order exists only once it is paid**, and the order number shows only after that. A signed-in customer who holds credit from an earlier missed pickup sees it applied first, as its own line ("Credit from Dec 5: −$13.75"), and the card pays the rest. If the credit covers everything there is no checkout. The confirmation holds a private link so the customer can view or cancel their own order before the cutoff.
- **My orders (signed-in customer).** Two plain sections, Upcoming and Past, newest first. Every order is one collapsed row (order number, pickup, total, one status pill) that opens with a tap or Enter to show the items, progress and a "Cancel my order" button next to "Place new order". Cancelling asks first and says where the money goes. Coming from "View my orders" on the confirmation scrolls to the order and highlights it, still collapsed. A guest sees only the one order from the private link, with a "Sign in with your email to see all your orders" line. Progress: Paid, Being baked, Packed, Ready for pickup, then Picked up. An order that was not picked up reads "Not picked up" with what happened to the money: kept as credit for the next order, or refunded.
- **Kitchen.** To bake only: each item shows Quantity, how many are Baked (a stepper), and a status (Not started, In progress, Baked). The summary is one line, for example "4 of 5 baked so far; orders close Thu, Dec 17, 6:00 pm."
- **Kitchen, Packing and Counter show only today and future pickup days.** The picker sits at the top and opens on the nearest pickup day from today (today if it is one), not the next day open for orders. Maintain menu opens on the same day. If every pickup day is past, it shows the latest.
- **Packing.** A separate role and page. Each order shows Ready to pack, Packed or Waiting for baking. Baked stock goes to orders in pickup-time order, so 7 of 9 Country loaves already lets the earlier orders show Ready to pack with a Mark as packed button; the rest wait. Baked counts are shared by all roles and apply at once. Kitchen cannot pack and Packing cannot bake. Packing can also press Undo packed on an order until it is picked up.
- **Counter.** Ready for pickup, Picked up, Not picked up. Orders that are not packed yet wait in two closed lists (Waiting for baking and Ready to pack) and cannot be handed over. **Nobody takes payment at the counter.** Each Ready row shows the order number first and a "Mark picked up" button; a "Not picked up" button sits in the opened row. A day that has not arrived yet shows "On pickup day" instead of the button. Not picked up follows the owner's setting automatically (see Settings below): the money is kept as credit or refunded. The Not picked up tab shows the outcome of each order. Credit can be undone with Undo until the day is reconciled. A refund cannot be undone.
- **Messages have three levels.** Action needed (maroon bold headline, maroon bar, warning icon): something is wrong, such as a payout difference or a failed data check. Check (navy bold headline starting "Check", gold bar): needs a look but may be fine. Info (blue bar). The headline carries the colour and the detail below is plain text. Each Action needed or Check item is a link that opens the place to deal with it (a payout difference opens that day's reconcile detail; a failed data check opens Maintain menu or Maintain pickup days). Wording is short and business-like: labels name the data, buttons name the action.
- **Empty lists** on every screen say just "None.", with no extra explanation line.
- **Orders (owner).** All orders, past and future. The Period (All orders, This month, Last month, This quarter, This year, or From and To) filters them. The tiles are the order statuses for what is shown, in process order (Waiting for baking, Ready to pack, Ready for pickup, and Picked up or Not picked up when there is one), and they add up to the count in the summary ("3 upcoming orders: 1 waiting for baking, 1 ready to pack, 1 ready for pickup."). Pills use the same words as the tiles. Orders that were not picked up stay in their own Not picked up section here, with the refund or store credit action. The History log stays in Reports.
- **Admin (owner).** Menu (price, stock, Max per order, Description, one Availability column, Edit), Pickup days (Add a pickup day, and one Edit per row that opens every field plus Publish, Close orders and Day summary; Close day asks "Check: close Dec 23?"; past days sit in a closed Past list), Settings and Checks (data checks with buttons that jump to the fix). **Settings** holds two things: "Not picked up orders" (the choice between "Keep as credit for the next order", the default, and "Refund", with a change log) and the volume discount (the discount, with its own change log).
- **Reports (owner).** Reconciliation, then Sales, Best sellers and Waste. The Period (This month, Last month, This quarter, This year, or typed From and To dates like Dec 13, 2026) sits at the top, above the summary box, and every number on every tab follows it. A past period shows final figures. **One rule everywhere: Gross sales are sales before discount, Discounts are taken off at checkout, Refunds are money paid back, and Net sales are gross minus discounts minus refunds.** A no-show kept as store credit is a refund to store credit, so it lowers Net sales for the day of the original order. An order paid with store credit counts its full price as Net sales. The Reconciliation detail splits the day into Card and Store credit, the Paid orders table has a Paid with column and a Refunded to column, the Day summary shows Card and Store credit, and the Reconciliation tab shows the store credit still owed to customers. Expected payout is the Card amount. The Sales tab headline reads "$141.30 net sales from Dec 1 to Dec 31, 2026: $160.80 gross sales minus $0.00 discounts minus $19.50 refunds, 9 paid orders." The Sales tab lists items in process order (Ordered, To pick up, Picked up, Not picked up, Net sales) with a Total row; the item net sales add up to the headline. The **Reconciliation** tab is headed "Payment reconciliation", with a table "By pickup day": Pickup day, Paid orders, Gross sales, Discounts, Refunds, Net sales, Payout received, Difference, Status (Reconciled, Not yet, Check difference), Action (View). Below 1100 px each day is a card with the same View button. No processing fees are shown. Future days show Not yet and no Received amount. Pick a day to reconcile it against the payout.
- **Not picked up orders (owner, in Orders).** The setting decides each order automatically. The owner can change one order: **Change to refund** opens a confirm step with an optional note and says "A refund cannot be undone". **Undo credit** puts the order back in Ready for pickup and works until Close day, even after reconciling. Credit that the customer has already spent cannot be undone or refunded ("The customer already used this credit"). After a reconcile, changing to a refund needs the reconciliation to be reopened first, because it changes the net sales.
- **Reconcile (owner).** While orders are open, the page says when they close ("Orders close Thu, Dec 17, 6:00 pm. Reconcile after that.") with a link to the pickup day. The owner compares the day's net sales with the payment provider's payout (Expected payout and Amount received, a note if they differ). The owner can press Reopen reconciliation, give a required reason, and enter the amounts again. Who, when and why are logged. This is allowed only before Close day.
- **Confirmations.** Kitchen shows "Country loaf: 3 of 4 baked". Menu edits name what changed ("Saved: Honey rolls (box of 4), max 4 per order").
- **Maintain users (owner).** Who can sign in, with each person's roles as checkboxes. Invite (tick one or more roles), change roles and remove (with a question first). One sample person, Dana Whitfield, holds both Packing and Counter and sees exactly those two sections.
- **Photos.** `docs/assets/hero.jpg` and `docs/assets/products/<SKU>.jpg` load beside `docs/index.html` (needed for GitHub Pages). A calm placeholder shows if one is missing. In Admin each menu row has Add image, Change and Remove (JPEG or PNG, up to 2 MB). In this demo the images stay in the browser only.
- **Demo tools.** A small panel in the footer starts with "Today is <real date>." and a "Pretend today is" date field, then holds the edge-case buttons (shown on the order page only) (someone else orders the last loaf, the same race with no lock, a double tap, the cutoff passing) and "Reset data". The sign-in page shows a one-line "Demo sign-in" marker. The other screens carry no demo wording.

### Card payment (demo)
"Place order and pay by card" first checks the order without saving it, then opens a demo checkout page: "Demo checkout: in the real system this is the payment provider's secure page (for example Stripe or Square). No card details are entered here." It shows the order, any credit line, and the amount for the card. It has two buttons, Pay and Cancel, and never a card form. Pay saves the order as paid. **Cancel leaves no order** and returns to the Order page with the basket and details kept, showing "Not paid. Your order was not placed. Try again." If the last loaf sells out while the customer is paying, the order is refused and the message says the card was not charged. In a real build the provider's page takes the card and the script saves the order only when the provider confirms the payment (a payment reference). Stock is held for a few minutes during payment, and if stock ran out anyway the script refunds the payment automatically.

### Customer credit and the no-show setting
A paid order that is not picked up follows the owner's setting (Admin, Settings): **Keep as credit for the next order** (the default) or **Refund**. Credit belongs to the customer's email. It is worked out from the Orders tab: each order kept as credit adds its total, and each order that used credit subtracts what it used (cancelling gives it back). At checkout the credit is used first and the card pays the rest. **Credit is used only when the customer has signed in with their email and code, and the form email is their own**, so nobody can spend another person's credit by typing their email. The script checks this itself on every order.

### Customer sign-in (demo)
In the demo, sign-in is one tap per role. Customer asks for an email and shows every order placed with it. The staff roles are Kitchen, Packing, Counter, Owner, and one combined "Packing and Counter" person. The header then reads "Signed in as {name}, {role}" with one link, Switch role. There is no Sign out. A real build has customers sign in with an email and a 6-digit code (`Core.customerSignIn`) and staff with their own Google account. Switching role clears the order form. A signed-in customer sees only New order and My orders. Customers can still order without signing in. Opening a page your role cannot use shows a calm no-access card with one link back. The private order link works without signing in.

Open `docs/index.html` in any browser. Nothing else is needed.

## Sign-in in a real build
- **Staff use Google sign-in.** The script is deployed as a web app that runs as the user accessing it, so Google tells the script who is calling. Customers need no account.
- **The script checks the role on every call.** It reads the signed-in email itself (`Session.getActiveUser().getEmail()`), looks it up in the Users tab, and refuses anything that role may not do. The page never says who it is. A removed user is refused at once.
- **Pages by role.** A person sees only what their roles give them. If they hold two roles they get both, and nothing else. See the access table below.
- **Actions by role.** Mark baked: Kitchen. Mark packed: Packing. Mark picked up, Not picked up and Undo: Counter. Cancel, change a Not picked up order to a refund, Undo credit, the no-show setting, discount rule, reconcile, Close day and users: Owner. The script checks this on every call, whatever the page sends.
- **Customers cancel with a private token** that is part of their link. It works only before the cutoff.
- In this demo the staff sign-in lists roles (Owner, Kitchen, Packing, Counter, and Packing and Counter), not names. The sample person's name shows only after sign-in, in the header. In the real system everyone signs in with their own Google account. The owner removes someone in Maintain users, and that person can no longer sign in.

### Access table
| Role | Sees | Can do |
|---|---|---|
| Customer | New order. My orders after signing in with an email and a code | Places orders |
| Kitchen | Kitchen | Bakes bread to meet order demand |
| Packing | Packing | Packs the orders |
| Counter | Counter | Hands orders to customers |
| Owner | Orders, Reports, Admin (Maintain users last) | Prices, stock, pickup days, cancel, no-show setting, change a not-picked up order to a refund, undo credit, reconcile, close the day, manage users |
| Packing and Counter (one person, two roles) | Packing and Counter, nothing else | Packs orders and hands them to customers |

Every other view is refused, including when someone types its address (the part after `#`). The browser check tests each role, the combined person and a signed-out customer.
- Google facts used here are listed with links in `docs/FACTS.md`. Settings differ between deployments, so test with a real second account before launch.

## Process map (one page)
Process first: this map comes before any build. On a real job it is agreed in writing with the client before work starts, and every process document is checked before it goes to a client.

**1. Who**
| Role | How they sign in | What they do | Decides |
|---|---|---|---|
| Customer | No account, or email and code in a real build | Picks a pickup day, orders and pays by card, follows and can cancel their own order | What to buy |
| Owner | Google sign-in | Sets prices, discount, pickup days and users. Reconciles payments. Closes the day. Reads reports | How much to bake, what to keep or drop, prices |
| Kitchen | Google sign-in | Bakes | Nothing alone. They follow the list |
| Packing | Google sign-in | Packs baked orders by pickup time | Nothing alone. They follow the list |
| Counter | Google sign-in | Hands over packed orders, marks not picked up | Nothing alone. They follow the list |

**2. Data in**
- **Setup (owner).** Per pickup day: name, pickup day, pickup times with capacity, order cutoff, menu items with price, stock and a maximum per order. The name must match the date (a "Saturday" day must fall on a Saturday).
- **Discount rule (owner).** On or off, the percent off, and the number of items needed. New orders use the rule at the time. Orders already placed keep theirs. Every change is logged with who and when. A real build could add one-off discounts for a single order, but only with the owner's permission and a written reason.
- **No-show setting (owner).** What happens to a paid order that is not picked up: keep as credit (default) or refund. Changes are logged with who and when.
- **Checks on setup.** Run before a day opens: name, weekday, times, capacity, a valid cutoff before pickup, at least one item, no duplicate SKU, price, stock, maximum per order. Each failure gives a plain message.
- **Orders arrive** from the Order page, only after the card payment. Checks at save, under the lock: payment reference, stock, maximum per order, cutoff, slot capacity, name, email, pickup time. A repeat tap with the same reference returns the same order.
- **Kitchen, packing and counter records.** Items baked, orders packed, orders picked up or not picked up.
- **Payout check at the end of the day.** The expected payout from the payment provider and the amount received.

**3. Work, for each pickup day**
| Step | Who | What can go wrong | Handled by |
|---|---|---|---|
| Open orders | Owner | Setup mistake | Data checks; Publish only works when they pass |
| Orders until cutoff | Customer | Last loaf ordered twice; double tap | Lock; same reference saves once |
| Bake | Kitchen | Bake too much or too little | To bake list, final after cutoff; progress shown per item |
| Pack | Packing | Packed before it is baked; wrong bag | Mark packed refused until every item is baked; packing list by pickup time |
| Hand over | Counter | Handed over before packing | No Mark picked up button until packed; the script refuses it too |
| Payment | Customer | Card not paid; double payment | An order exists only once it is paid. Cancel at checkout leaves no order. Credit is applied first and shown as a line |
| Not picked up | Not picked up. The owner's setting kept the money as credit or refunded it | Owner reads Waste | Undo while it is credit (until reconciled). Owner: Change to refund, Undo credit | Counts in Waste |
| Cancel before pickup | Owner or the customer | Stock lost | Cancel gives the stock back |
| Reconcile payments | Owner | Provider payout does not match the app | Net sales = gross sales minus discounts minus refunds; the expected payout is the Card part. Expected payout and Amount received; a difference needs a note; who and when saved; payments locked |
| Close day | Owner | Closed with orders still waiting or payout not checked | Refused with a plain message; then the summary is saved and the day is locked |

**Statuses.** Words on screen, what they mean, who acts next, the buttons, and where the item goes.

*Orders*
| Status | Meaning | Who acts next | Buttons | Goes to |
|---|---|---|---|---|
| Being prepared (staff see Waiting for baking or Ready to pack) | Saved | Packing | Mark as packed, Undo packed (Packing); Cancel (Owner, or the customer before the cutoff) | Ready for pickup, or Cancelled |
| Ready for pickup | Packed, paid and waiting | Counter | Mark picked up; Not picked up | Picked up, or Not picked up |
| Picked up | Handed over (the order was paid when it was placed) | Nobody | Undo (until the day is reconciled) | Locked when reconciled; counts in net sales and Sales |
| Not picked up | Not picked up | Owner reads Waste | Undo (until reconciled) | Counts in Waste |
| Cancelled | Cancelled. An order paid online is refunded | Nobody | None | Stock goes back on sale |

*Items to bake*
| Status | Meaning | Who acts next | Buttons | Goes to |
|---|---|---|---|---|
| Not started | None baked | Kitchen | Stepper + | In progress |
| In progress (2 of 3) | Some baked | Kitchen | Stepper - and + | Baked |
| Baked | All baked | Packing | Stepper - | Orders can be packed |

*Payment*
| Status | Meaning | Who acts next | Buttons | Goes to |
|---|---|---|---|---|
| Paid | Paid by card (and credit) when the order was placed. There is no unpaid order | Kitchen | None | Picked up, or Not picked up |
| Paid with credit | The customer's credit covered everything. No card payment | Kitchen | None | Picked up, or Not picked up |
| Not paid (checkout cancelled) | No order was made. The basket is kept | Customer | Place order again | Paid |
| Store credit | Not picked up. The money becomes credit for the next order | Owner | Undo credit (until Close day), Change to refund | Ready for pickup, Refunded, or spent on the next order |
| Refunded | Order cancelled, or not picked up and refunded. Cannot be undone | Nobody | None | Out of the net sales |

*Packing*
| Status | Meaning | Who acts next | Buttons | Goes to |
|---|---|---|---|---|
| Waiting for baking | Some items not baked | Kitchen | None | Ready to pack |
| Ready to pack | All items baked | Packing | Mark as packed | Packed |
| Packed (with time) | In the bag | Counter | None | Ready for pickup |

*Pickup days*
| Status | Meaning | Who acts next | Buttons | Goes to |
|---|---|---|---|---|
| Not open yet | Draft. Not shown to customers | Owner | Publish (after the checks pass) | Open |
| Open | Taking orders until the cutoff | Customers | Close orders | Closed |
| Closed | Cutoff passed. Bake, pack, hand over | Kitchen, Counter | Day summary | Reconciled once the payout is checked |
| Reconciled | Payout checked and signed. Payments locked | Owner | Day summary, then Close day | Done |
| Done | Closed and locked with its summary | Nobody | None | Stays as the record |

**4. Information out**
| Report | Decision it supports |
|---|---|
| To bake list | How much of each item to bake, and how far along |
| Packing list by pickup time | How to pack, and what is ready |
| Ready for pickup list | Who to hand over to. Every order is already paid |
| Reconciliation by pickup day (paid orders, expected, received, refunds, difference) | Whether the payment provider's payout matches the app |
| Day summary (saved when the day is closed) | The record of the day: sold, picked up, not picked up, waste, net sales |
| Sales by item for a period, with gross, discounts and net | Which prices and discounts to keep |
| Best sellers | What to bake more of |
| Waste (baked, not picked up) | What to bake less of |

**5. Control**
- **Access by role.** The script checks the role on every call (see "Sign-in in a real build").
- **Audit trail.** The Orders tab is the order log: order number, reference, time, status, payment state, card amount, credit used and its date, the payment reference, packed and picked up times, and the discount used. The reconciliation, the no-show setting and the discount changes are logged with name and time. Never delete rows.
- **Errors.** Every refusal shows one plain sentence that says what to do. Nothing is half saved.
- **Locks.** Orders, baking, packing, payments, reconciling and closing the day all use the same script lock, so two devices cannot clash.
- **Backups.** Make a copy of the Sheet after each pickup day (File > Make a copy). Version history is a second safety net.

## How it is built
The website is one page kept online free. Orders are written into the owner's own Google Sheet by a small script (Google Apps Script) in the owner's Google account. The script handles one request at a time with a lock, checks the role and the stock again, and only then writes and gives the order number.

## How a client would use it
1. Copy the tabs in `src/csv/` into a Google Sheet: Events, Menu, Orders, Subscribers, Users, DaySummaries, Reconciliation, Settings and SettingsLog.
2. In Apps Script, paste the `.gs` files from `src/` and `appsscript.json`.
3. Deploy as a web app that runs as the user accessing it, so staff sign in with Google. Customers use the order page without an account.
4. Point the website's order button at that address.
5. Each week: add an Events row and Menu rows, set stock, press Publish. On pickup day the Kitchen bakes and packs, the Counter hands over, and the owner reconciles the payout and closes the day.

## Sheet layout
- **Events:** event_id, name, pickup_date, cutoff (ISO date and time), status (draft, open, closed, done), slots (separated by `|`), slot_capacity.
- **Menu:** one row per item per event: event_id, sku, name, description, price, stock, max_per_order, active, baked (filled in by the Kitchen).
- **Orders:** written by the script, never by hand: order_number, ref, event_id, created_at, name, email, slot, notes, items (`SKU:qty;SKU:qty`), total, payment (Card online (paid), Paid with credit, Card online (credit), Card online (refunded)), status, payment_method (Card or Credit), paid_amount (the card part), collected_at, token (the private link), packed_at, discount_percent, discount_min_items, discount_amount, refunded_at, refunded_by, pay_note, credit_used, credit_from, pay_ref (the payment provider's reference). Status is new, picked up, no-show or cancelled.
- **Users:** name, email, roles (one or more of owner, kitchen, packing, counter, joined with a semicolon like packing;counter), status (active, invited, removed), last_active.
- **DaySummaries:** one row per closed day: the numbers saved when the day was locked.
- **Reconciliation:** one row per pickup day: net_sales, expected_payout, amount_received, difference, note, who and when.
- **Settings and SettingsLog:** the discount rule and the no-show setting (credit or refund), and a line for each change with who and when.
- **Subscribers:** name, email, wants_announcements.
- Stock left is worked out as stock minus sold in the Orders tab. Cancelling an order (status `cancelled`) gives the stock back.

## What it costs to run
Nothing new. The page is one static file that can sit on free hosting, and the script and Sheet live in the owner's Google account. Check Google's current limits page for email and script run limits before launch (not verified here, see `docs/FACTS.md`).

## How it was tested
`npm test` (Node 18 or later, no packages) runs 132 checks (store credit accounting, order numbers by order year, image files, plus a browser seed test that sets today to each weekday, Monday to Sunday) against the real `.gs` files with a mock Sheet and mock lock: money and rounding, stock, slot capacity, form checks, cutoff at the exact second, duplicate submissions, simultaneous orders (25 customers for 7 loaves sells exactly 7; the same race with no lock oversells, which proves the test can catch the problem), roles and access (every action refused for the wrong role, Packing and Kitchen kept apart, removed users, customer cancel by token), customer sign-in, baking and packing rules, the counter gate, orders that exist only once paid (no payment, no order), customer credit (used first, covers everything, only for the signed-in customer, given back on cancel, cannot be undone once spent), the no-show setting (credit or refund, applied automatically, one order changed to a refund, a refund cannot be undone), net sales (card taken minus refunds) and reconciliation against the provider's payout (a difference needs a note, locking), the discount rule (on, off, bounds, new orders only), order progress for the customer, the day summary and Close day, report periods (weeks start on Sunday, To not before From), and a check that every pickup day name matches the weekday of its date. It also checks that `docs/index.html` holds the current script code.

`python3 tests/browser_check.py` drives the page in a real browser at desktop and phone width: sign-in and roles, the blocked page, users, spacing measured in pixels, same-size fields, no figures in the heading font, customer sign-in, My orders, the demo card checkout (credit line, Pay and Cancel, Not paid message, no order left behind), the kitchen, packing, counter (no payment buttons), no-show settings, takings and payout reconciliation, discount and report flows, and the order flow with its edge cases. `python3 tests/overflow_check.py` opens every screen state (including pickup day add and edit, users edit and the order filters) at 1280, 1024 and 390 px wide and fails if any text is wider than its box. Both need Playwright for Python and Chromium.

The shared InterNova rules check reads this page and `tests/app_map.json`, once at 1280 pixels and once at 390. The map holds facts only: roles, tabs allowed per role, the sign-in step and the date style. The page carries the `data-ic` markup the check reads. Dates in forms are typed as text, like Dec 30, 2026.

Pickup days added by the owner take orders as soon as they are published. On a past pickup day the owner marks each open order Not picked up in Orders, which applies the no-show setting. Staff screens show only today and later pickup days and say None. when there are none. Every form marks each field (required) or (optional). A save with nothing changed says No changes to save.

Staff screens: Orders (three tiles that filter the list, then collapsed order rows with a History log; Cancel and Undo credit need a reason, which the demo page keeps but the Sheet does not store), Reports, and Admin with Maintain menu, Maintain pickup days, Maintain settings, Maintain checks and Maintain users. Admin lists come first and Edit opens a panel under the row. Error messages are one plain sentence that says what to do, under a heading such as "Check these 2 things". No message starts with "Fix:" or "Problem:", and the browser check scans the visible text for both.

To change the shared rules, edit `src/core.gs`, then run `node tools/build.js` to refresh `docs/index.html`.

## What could go wrong and how it is handled
- **Two people order the last loaf.** The script lock makes orders wait their turn. The second person sees a clear message, the basket updates, and they can adjust.
- **Double tap or slow connection.** The button locks, and every order carries a reference. The same reference returns the same order number and saves once.
- **Cutoff passes while someone types.** The time is checked again at save. They are told to choose another event.
- **Missing name, email or pickup time.** Plain messages say what to do, in words and with an icon.
- **Pickup slot full.** Refused with a message to choose another time.
- **The script is busy or the lock times out.** The customer is asked to press the button again. Nothing is half saved.
- **Names or notes starting with `=`.** Made safe so they cannot run as spreadsheet formulas.
- **Owner types a bad price, stock or discount.** Rejected with a plain message. In the real Sheet, add data validation to the Menu columns.
- **Owner lowers stock below what is sold.** Existing orders stay. New orders are refused.
- **Bad cutoff date in the Sheet.** The event stays closed.
- **Pickup day name says the wrong weekday.** The checks refuse to announce it.
- **Card payment fails or is cancelled.** No order is made. The customer sees "Not paid. Your order was not placed. Try again." and keeps their basket.
- **Handing over an order that is not packed or not baked.** No Mark picked up button, and the script refuses it too.
- **Two counter devices hand over the same order.** The lock lets one through. The other sees "already picked up".
- **Order marked picked up or not picked up by mistake.** Undo puts it back, until the day is reconciled (a refund cannot be undone).
- **The provider's payout does not match the app.** The difference is shown, a note is required, and who signed it off is saved.
- **Someone opens a page they may not use.** "You don't have access to this. Ask your admin."
- **Setup mistake.** Data checks stop the pickup day opening until fixed, with buttons that jump to the fix.

## Handover guide
1. **Weekly routine.** Add the event on the Events tab (status `draft`). Add its Menu rows with stock and Max per order. Press Publish to open it and email subscribers.
2. **During orders.** Watch the Orders tab. Cancel an order from Admin. Do not delete rows or change order numbers or refs.
3. **Changing stock.** Edit the stock on the Menu tab. The page picks it up on the next visit.
4. **Changing the discount or the no-show setting.** Admin, Settings. New orders use the discount from then on. The no-show setting applies to orders marked Not picked up from then on.
5. **Pickup day.** Kitchen bakes, Packing packs, Counter hands over (everything is already paid). The owner compares the day's net sales with the payment provider's payout in Reports, Reconciliation, marks it reconciled, then closes the day from Pickup days.
6. **People.** Maintain users: invite, change role, remove.
7. **If something looks wrong.** Check the Orders tab first. It is the single source of truth.
8. **Changing the script.** Edit, then redeploy as a new version. Orders in flight are protected by the lock.

## Terms used
Standard retail and bakery wording, kept the same on every screen. No tax is charged in this demo, so no tax terms appear. These are common trade terms, not quoted from an official list.

| On screen | Meaning |
|---|---|
| SKU | Stock keeping unit: the short code for an item (kept in the data, not shown to staff) |
| Price | Price for one item |
| Stock | Quantity put on sale for that pickup day |
| Available | Stock minus items ordered |
| Max per order | Most of one item one customer can order |
| Availability | Available, Only N left, Sold out |
| Order cutoff | Last moment to place an order |
| Volume discount | Percent off an order with at least a set number of items, rounded half up to the cent. Set by the owner |
| Subtotal, Total | Before and after the discount |
| Pickup day, pickup time | The day customers pick up and time window |
| To bake | How much of each item to bake, and how many are baked |
| Packed | The order is in its bag, ready for the counter |
| Ready for pickup | Packed and waiting at the counter |
| Picked up | Handed over (status `picked up`) |
| Not picked up | Not picked up (status `noshow`, usually called a no-show) |
| Missed | Items in orders that were not picked up (shown in Sales and Waste) |
| Payment | Card online (paid), paid with credit, kept as credit or refunded |
| Paid online | Paid by card on the checkout page when the order was placed |
| Credit | Money kept for a customer after a missed pickup. Used first at their next checkout |
| Card taken | Card payments for the pickup day |
| Net sales | Gross sales minus discounts minus refunds (including no-shows kept as store credit). Equals the sum of the item net sales |
| Expected payout | What the payment provider says it will pay out for the day. It starts at the net sales |
| Amount received | What actually arrived |
| Reconcile | Comparing the provider's payout with the net sales the app recorded |
| Difference | Amount received minus expected payout. Short means money is missing. Over means there is more than expected. A note is needed if it is not zero |
| Gross sales | Item prices times quantity, before discounts |
| Net sales | Gross sales less discounts, for picked up orders |
| Waste | Items baked but not picked up, at unit price |
| Best sellers | Items ranked by quantity picked up |
| Period | The dates a report covers. Weeks start on Sunday. Custom dates are mm/dd/yyyy |
| Packing | The role that packs baked orders |
| Day summary | The day's numbers: sold, picked up, not picked up, waste, net sales |
| Done | The day is closed and locked |
| Data checks | Setup checks run before a pickup day opens |


## What a real launch needs
- **A domain name** for the website (the one real cost), and a hosting choice. Free static hosting is enough.
- **A final look at the stock rules** with the owner: low-stock threshold (3), Max per order, the volume discount (5% off 6 or more by default), slot sizes, and cutoff time.
- **A real card provider** (for example Stripe or Square) in place of the demo checkout. The order is saved only when the provider confirms the payment, stock is held while the customer pays, and a payment that comes in after the stock ran out is refunded automatically. Refunds are made through the provider.
- **A real confirmation email** wording, and a check of Google's email limits.
- **A live test** with the owner's real Sheet and a few friends ordering at once.
- Real photos and the bakery's real name, text, and prices. The bakery here is invented.

## Folder
- `docs/index.html` the demo page; `docs/assets/` its photos and logo; `docs/FACTS.md` Google facts checked
- `src/` Apps Script (`core.gs`, `Code.gs`, `SheetStore.gs`, `MemStore.gs`, `appsscript.json`) and `csv/` Sheet layouts
- `tests/` Node and browser tests and mocks; `tools/` page build; `screenshots/`

---
InterNova demo build with invented data. Connecting what is. Creating what's next.


Confirmations use a headline that starts "Check:" and names the action and the item. With no open pickup days the order page shows only "No pickup days available."

Saves say what changed, for example "Tariq Nolan's email updated." Order numbers use the year of the order date. A menu item with no image shows the standard tile and makes no file request. Date fields take Dec 13, 2026, 12/13/2026 or 2026-12-13 and open a text keyboard on a phone. The page uses "pickup day" everywhere.
