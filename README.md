# splitsmart

An advanced full-stack **Indian Rupee (`₹`)** group expense splitter with **Account Sign-In**, **Unique Group IDs**, **Uploaded QR Screenshots**, **Payment Proof Verification**, **Bill OCR → Expenditure Table**, and **EN / हिन्दी** switching.

## Core Workflows

1. **Sign In & Save Forever (`Account & QR`)**: Create an account or sign in (including 1-click demo accounts `aarav@splitsmart.in`, `diya@splitsmart.in`, `rohan@splitsmart.in`, `meera@splitsmart.in` — password `demo1234`) to keep all created/joined groups, UPI IDs, and QR screenshots safely stored across sessions.
2. **Create or Join by Group ID (`SS-XXXX`)**: Every group gets a unique code (`SS-XXXX`) and shareable URL (`/?code=SS-XXXX`) so friends can join seamlessly.
3. **Add Expenditures & Upload QR Screenshot**: Add expenses (`Equal`, `Exact ₹`, `Percent %`, `Shares`) or scan a bill via **Tesseract OCR** (`Scan Bill`) to generate an editable **Expenditure Table**, and upload your GPay/PhonePe/Paytm **QR Screenshot** so anyone owing you can pay immediately.
4. **Pay & Upload Payment Screenshot → Payee Verification**: Debtors scan the payee's uploaded QR screenshot (or generated UPI QR), pay, and upload their **Payment Confirmation Screenshot**. The payment enters **Pending Verification** until the payee inspects the screenshot and clicks **Verify & Confirm Payment**.
5. **Analytics, Debt Graph, Budgets & Exports**: Track group budgets, switch **Viewing as** any member, inspect the interactive SVG debt-flow graph, view the audit log, export CSV, copy WhatsApp summaries, or print PDF statements.

## Run Locally

```bash
npm install
npm run dev
```

- Frontend: `http://localhost:5173`
- Backend API: `http://localhost:3001`

## Production Build & Start

```bash
npm run build
npm start
```

## Tests

```bash
npm test
```
