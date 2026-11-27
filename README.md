# splitsmart 💸🇮🇳

> **Split bills with friends in Indian Rupees (`₹`) without headaches, confusing math, or chasing people for money.**

Imagine you and your friends go on a trip or order pizza together:
- **Aarav** pays for dinner 🍕
- **Diya** pays for the cab 🚕
- **Rohan** pays for snacks 🥤

Instead of scribbles on paper or sending ten tiny payments back and forth, **`splitsmart`** keeps one clean shared notebook:
1. You write down who paid (or **snap a photo of the bill** and let the app read the items for you).
2. You attach your **GPay / PhonePe / Paytm QR screenshot**.
3. Friends scan your QR, pay, and upload a **payment screenshot** as proof.
4. You verify their screenshot in one click — and everyone is **squared up**!

---

## Table of Contents

1. [What Makes `splitsmart` Special?](#what-makes-splitsmart-special)
2. [How to Use It (5 Easy Steps)](#how-to-use-it-5-easy-steps)
3. [How to Run It on Your Computer](#how-to-run-it-on-your-computer)
4. [Quick Ways to Test Everything Right Away](#quick-ways-to-test-everything-right-away)
5. [All Commands Cheat Sheet](#all-commands-cheat-sheet)
6. [Inside the Folders (Code Map for Beginners)](#inside-the-folders-code-map-for-beginners)
7. [Settings & Frequently Asked Questions](#settings--frequently-asked-questions)

---

## What Makes `splitsmart` Special?

### 1. Made for Indian Rupees (`₹`)
Every bill, balance, budget, and transfer is shown in **`₹`**. Behind the scenes, math is done in **exact paise** (`100 paise = ₹1`) so rounding errors never cause missing rupees.

### 2. Switch Between English and Hindi (`EN / हिन्दी`)
Click **`EN`** or **`हिन्दी`** in the top bar at any time to switch the entire website between English and Hindi. There is also a **Sun / Moon** button right next to it for Light Mode and Dark Mode.

### 3. Home Page First, Sign In When Using Features (`Sign In` / `Account & QR`)
Before signing in, you see the clean **`splitsmart` home page** with **zero groups** loaded — and whenever you click any feature (**`New Group`**, **`Join Group`**, **`Scan Bill`**, **`Add Expense`**, **`Settle Up`**, or **`AI Trip Planner`**), `splitsmart` asks you to sign in first:
- Click **`Sign In`** → **`Create Account`** (or try one of the 1-click Demo Accounts).
- Save your **UPI ID** (for example `name@okicici`) and **QR Code Screenshot** once in **`Account & QR`**, and it automatically attaches to every group you join!

### 4. Share a Group ID (`SS-XXXX`) With Friends
When a signed-in user creates a group (**`New Group`**), it automatically gets a short secret code like **`SS-4829`** and a shareable link (`/?code=SS-4829`).
- Send the code or link using **`Copy ID`** or **`Copy Link`**.
- Friends sign in, click **`Join Group`**, and type the code to join right away.

### 5. Four Ways to Split Any Expense (`Add Expense`)
When you log an expense (Food, Travel, Stay, Groceries, Bills & WiFi, or Other), choose who owes what:
- **Equal** — Split evenly among selected friends.
- **Exact ₹** — Type the exact rupee amount for each person.
- **Percent %** — Split by percentages (total must equal 100%).
- **Shares (x)** — Give weights like `1x`, `1.5x`, or `2x`.

You can also mark bills as **One-time**, **Weekly**, or **Monthly**, and even attach your **QR Screenshot (`Upload QR SS`)** right inside the expense.

### 6. Magic Bill Scanner (`Scan Bill` — Tesseract OCR)
Hate typing every item from a long restaurant bill?
1. Click **`Scan Bill`**.
2. Upload a bill photo (**`Upload Bill Photo`**), paste receipt text (**`Paste Bill Text`**), or click **`Try Sample Bill`**.
3. `splitsmart` reads the bill using **Tesseract OCR** and maps each row into the editable **Expenditure Table** columns — **Item**, **Qty**, **Price (₹)** (price of each), and **Amount (₹)** — along with **Tax / GST**, **Tip / Service**, and **Discount**.
4. Tick which friends shared each dish, then click **`Save to Group Expenses`**.

### 7. Pay by QR & Verify Payment Screenshots (`Pay & Upload SS` → `View SS & Verify`)
No more *"Bro, did you actually send the money?"*:
1. **Payee shares QR:** The person who paid uploads their GPay/PhonePe/Paytm **QR Screenshot** (or enters a UPI ID so `splitsmart` draws a QR code automatically).
2. **Friend pays & uploads proof:** The person who owes clicks **`Pay & Upload SS`** (or **`Settle Up`**), scans the QR (or taps **`Open UPI App`**), pays, and uploads their **Payment Confirmation Screenshot**.
3. **Payee verifies it:** The payment enters **`Pending Verification`**. The receiver inspects the screenshot via **`View SS & Verify`** and clicks **`Verify & Confirm Payment`** (or **`Reject Proof`** with a reason if something looks wrong).

### 8. Smart Debt Simplifier (`Simplified` vs `Raw`)
Suppose Aarav owes Diya ₹200 and Diya owes Rohan ₹200. Instead of two separate transfers, `splitsmart`'s math engine simplifies the group into **minimum transfers** (Aarav → Rohan ₹200). You can toggle between **`Simplified`** and **`Raw`** anytime.

### 9. AI Trip Planner (`AI Trip Planner`)
Not sure how much a trip will cost before you go? Click the floating **AI** button at the bottom-right corner anytime:
- Enter your **Destination** (or pick **`Surprise me`**), **Total Group Budget (`₹`)**, **Number of Travellers**, **Days**, and **Trip Style** (`Budget`, `Balanced`, `Comfort`, `Adventure`, `Chill`).
- Get a day-by-day itinerary, per-person & per-day `₹` breakdown (`Stay`, `Travel`, `Food`, `Activities`), feasibility check (`Comfortable` / `Good Fit` / `Tight Budget`), alternative budget-fit destinations, and a **1-click button to create a Separate Trip Budget Group** (kept completely separate from regular expense-splitting groups) — assuming members already contributed upfront to the Trip Leader so the balance starts at your budget and the leader simply keeps deducting expenses from it!
- Works right out of the box with the built-in Smart Rupee Engine (and automatically upgrades to **Live Gemini AI** if you set `GEMINI_API_KEY`).

### 10. Charts, Budgets, Live Sync & Exports
- **`Set Budget`:** Track total group spending against a rupee target.
- **`Viewing as:`** Filter the view to see what *one specific person* paid, owes, or gets back.
- **`Analytics & Debt Graph`:** View category spending charts, an interactive debt-flow graph, daily spending trends, and "Paid Out-of-Pocket vs. Fair Share".
- **`Audit Log`:** A clear history log of every added expense, edit, budget update, and verified payment.
- **`Live Sync`:** Open tabs update automatically in real time using Server-Sent Events (SSE).
- **Share & Download:** Click **`CSV`** to download a spreadsheet, **`Share Summary`** to copy a clean text summary for WhatsApp, or **`Print`** for a printable statement.

---

## How to Use It (5 Easy Steps)

1. **Sign In First:** Click **`Sign In`** (or try one of the 1-click demo accounts) and optionally save your payment QR screenshot under **`Account & QR`**. (Groups are hidden until you sign in.)
2. **Create or Join a Group:** Click **`New Group`** to make one (you get a code like `SS-XXXX`), or click **`Join Group`** and enter your friend's code.
3. **Add What You Paid:** Click **`Add Expense`** (or **`Scan Bill`** to read a receipt photo automatically) and choose who owes you.
4. **Pay What You Owe:** Look under **Who Owes Whom**, click **`Pay & Upload SS`**, scan your friend's QR, and upload your payment screenshot.
5. **Verify & Celebrate:** If someone uploaded a screenshot for you, click **`View SS & Verify`** → **`Verify & Confirm Payment`**. Done!

---

## How to Run It on Your Computer

### Before You Start: Check Node.js
You need **Node.js v24 or newer** installed on your computer (because `splitsmart` uses Node's built-in SQLite database and native TypeScript support — no separate database software needed!).

Check your version in Terminal / Command Prompt:

```bash
node -v
```

Make sure it prints `v24.x.x` or newer.

### Start `splitsmart` in 3 Commands

```bash
# 1. Go into the project folder (skip git clone if you already downloaded it)
git clone https://github.com/Frigus15/splitsmart.git
cd splitsmart

# 2. Download all needed packages
npm install

# 3. Start both the frontend website and backend server together
npm run dev
```

Now open your browser and visit:

- **Website (what you click & use):** `http://localhost:5173`
- **Backend API (runs quietly behind the scenes):** `http://localhost:3001`

> **Tip:** Vite on port `5173` automatically forwards `/api/...` requests to the backend on port `3001`. So you only need to open **`http://localhost:5173`**!

---

## Quick Ways to Test Everything Right Away

When you start `splitsmart` for the first time with an empty database, it automatically creates a ready-made demo group so you don't stare at a blank screen!

You can log in with **1 click** inside the **`Sign In`** popup using any of these built-in demo accounts (password for all four is **`demo1234`**):

| Name | Email | Password |
| :--- | :--- | :--- |
| **Aarav** | `aarav@splitsmart.in` | `demo1234` |
| **Diya** | `diya@splitsmart.in` | `demo1234` |
| **Rohan** | `rohan@splitsmart.in` | `demo1234` |
| **Meera** | `meera@splitsmart.in` | `demo1234` |

Want to test the **Bill Scanner** without taking a photo first? Open **`Scan Bill`** and click **`Try Sample Bill`**.

---

## All Commands Cheat Sheet

| Command | What It Does (In Plain Words) |
| :--- | :--- |
| `npm run dev` | Starts **both** the website (`:5173`) and the backend server (`:3001`) at the same time. Use this while developing or testing. |
| `npm run dev:server` | Starts **only** the backend server (`server/index.ts`) and restarts automatically when you edit backend files. |
| `npm run dev:client` | Starts **only** the Vite frontend (`vite`). |
| `npm run build` | Checks all TypeScript code for errors (`tsc --noEmit`) and builds a fast production bundle inside `dist/`. |
| `npm start` | Runs the production server (`node server/index.ts`). If `dist/` exists, it serves both the website and API together on `http://localhost:3001`. |
| `npm run typecheck` | Runs TypeScript error checking without building files. |
| `npm test` | Runs all automated backend, API, and split-math tests (`tests/*.test.ts`). |

---

## Inside the Folders (Code Map for Beginners)

Here is what every folder and main file in `splitsmart` is responsible for:

```text
splitsmart/
├── index.html                  # The main HTML shell that loads the React app
├── package.json                # Project name, packages, and npm commands
├── vite.config.ts              # Frontend dev server settings (port 5173 + /api proxy to 3001)
├── tsconfig.json               # TypeScript compiler settings
│
├── scripts/
│   └── dev.mjs                 # Starts backend + frontend together for `npm run dev`
│
├── shared/                     # Code shared by BOTH frontend and backend
│   ├── splitEngine.ts          # Exact-paise math engine & minimum-transfer solver
│   └── types.ts                # Shared TypeScript shapes (Group, Expense, Settlement, User, etc.)
│
├── server/                     # The Backend ("brain + memory")
│   ├── index.ts                # Loads .env, connects MongoDB Atlas (if MONGODB_URI is set) or SQLite, & serves dist/
│   ├── store.ts                # Shared database interface, password hashing, error classes & group helpers
│   ├── mongoDb.ts              # MongoDB Atlas store + auto-migration from existing SQLite data
│   ├── db.ts                   # Local SQLite database fallback (`node:sqlite`) + snapshot exporter
│   ├── demoSeed.ts             # Shared demo accounts & trip fixtures
│   ├── routes.ts               # All async REST API endpoints (/api/auth, /api/groups, OCR, SSE live sync)
│   ├── ocr.ts                  # Reads bill images & text using Tesseract OCR (`tesseract.js`)
│   └── tripPlanner.ts          # AI Trip Planner by budget (₹) & travellers (+ optional Gemini API)
│
├── src/                        # The Frontend ("screens you see and click")
│   ├── main.tsx                # React entry point
│   ├── App.tsx                 # Main layout, top bar, group switcher, tabs, live sync, waving AI mascot
│   ├── i18n.tsx                # English (`en`) and Hindi (`hi`) dictionary
│   ├── index.css               # Tailwind CSS v4 styling + light/dark mode + mascot wave keyframes
│   ├── api/client.ts           # Talks to the backend `/api/...` routes
│   ├── utils/image.ts          # Compresses QR/proof images & preprocesses bill photos for OCR
│   └── components/             # Each popup & panel on screen:
│       ├── HomeLanding.tsx     # Signed-out home page with interactive feature cards
│       ├── AiMascotAvatar.tsx  # Animated pink robot cutout with waving hand & speech bubble
│       ├── AuthModal.tsx       # Sign in, Sign up, 1-click demo accounts, My Account & QR
│       ├── GroupModals.tsx     # New Group, Join Group by ID, Manage Members
│       ├── ExpenseModal.tsx    # Add/Edit Expense + Upload QR Screenshot
│       ├── BillOcrModal.tsx    # Scan Bill photo/text → Editable Expenditure Table
│       ├── ExpenseList.tsx     # List of expenses & payments + search/filter
│       ├── BalancePanel.tsx    # Member balances + Who Owes Whom (Simplified / Raw) + Verification queue
│       ├── UpiQrModal.tsx      # Shows QR to scan & lets debtor upload payment proof screenshot
│       ├── VerifyProofModal.tsx# Lets payee inspect payment screenshot & Verify or Reject
│       ├── SettleModal.tsx     # Record or submit a direct payment
│       ├── SummaryStrip.tsx    # Top cards (Total Spend & Budget, Pending to Settle, Optimizer, Members)
│       ├── AnalyticsPanel.tsx  # Charts & Interactive Debt-Flow Graph
│       ├── ActivityLogPanel.tsx# Group Audit Log
│       ├── TripPlannerModal.tsx# AI Trip & Budget Planner (creates trip groups in 1 click)
│       └── Avatar.tsx          # Colorful user/member initials badge
│
├── tests/                      # Automated checks to make sure math & APIs don't break
│   ├── splitEngine.test.ts     # Tests for equal, exact, percent, shares & debt simplification
│   └── api.test.ts             # Tests for signup, login, groups, expenses, OCR & proof verification
│
└── data/                       # Created automatically when running (ignored by Git)
    └── splitsmart.db           # Your local SQLite database file
```

---

## Settings & Frequently Asked Questions

### Connecting MongoDB Atlas (`.env`) & Optional Environment Variables
You can run locally out of the box with zero configuration (using SQLite fallback), OR connect **MongoDB Atlas** so all users, groups, expenses, and receipts are stored in the cloud:

1. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
2. Paste your **MongoDB Atlas** connection string into `.env`:
   ```env
   MONGODB_URI="mongodb+srv://<username>:<password>@<cluster>.mongodb.net/?retryWrites=true&w=majority&appName=splitsmart"
   MONGODB_DB_NAME=splitsmart
   ```
3. Run `npm run dev` (or `npm start`) — the server logs `(database: mongodb)` and automatically imports any existing groups/accounts from `data/splitsmart.db` if your MongoDB database is empty!

| Variable | Default | What It Controls |
| :--- | :--- | :--- |
| `MONGODB_URI` | *(unset → SQLite)* | Connects `server/mongoDb.ts` to MongoDB Atlas instead of local SQLite. |
| `MONGODB_DB_NAME` | `splitsmart` | Database name used inside your MongoDB cluster. |
| `PORT` | `3001` | Port the Express backend listens on (`server/index.ts`). |
| `SPLITSMART_DB_PATH` | `data/splitsmart.db` | Custom path where the SQLite database file is saved (`server/db.ts`). |
| `GEMINI_API_KEY` | *(optional)* | Enables Live Gemini AI inside the **AI Trip Planner** (`server/tripPlanner.ts`). Falls back cleanly to the built-in Smart Rupee Engine when unset. |

### What If `node:sqlite` or `.ts` Fails to Run?
Make sure `node -v` shows **Node v24 or newer**. Older Node versions (like Node 18 or 20) do not support `node:sqlite` and direct `.ts` execution out of the box.

### How Do I Reset Everything Back to Fresh Demo Data?
1. Stop the app (`Ctrl + C` in Terminal).
2. Delete the `data/` folder.
3. Run `npm run dev` again — `splitsmart` creates a clean database and seeds the demo group automatically.

### Why Aren't `node_modules/`, `dist/`, or `data/` on GitHub?
Look inside [`.gitignore`](./.gitignore):
- `node_modules/` is huge and gets recreated anytime by running `npm install`.
- `dist/` is built anytime by running `npm run build`.
- `data/` (`*.db`) contains personal local data on your computer, so each person keeps their own database private when they run the app.
