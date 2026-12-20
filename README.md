# contri_TTMM (`Tu Tera Main Mera`)

[![Live Demo on Vercel](https://img.shields.io/badge/Live_Demo-splitsmart--demo--kappa.vercel.app-2563eb?style=flat-square&logo=vercel)](https://splitsmart-demo-kappa.vercel.app)

**contri_TTMM** is a 100% live, seed-free natural-language group expense splitter and minimum-transfer settlement engine built with **Next.js 14 (App Router)**, **Gemini 2.5 Flash / NLP Parser (`/api/parse`)**, and **Supabase + `/api/expenses` REST persistence**.

---

## ✨ Key Features

- **Zero Hardcoded Seed Data**: Starts cleanly from an empty ledger—add real group members directly or mention them naturally inside any expense sentence.
- **Natural-Language Contri Parsing (`POST /api/parse`)**: Supports `₹`/`Rs.`/`$`, percentage GST/tip (`"plus 5% gst"`), explicit payers (`"paid by Shreya"`), and named participant lists (`"between Shreya, Aisha and Raj"`).
- **Minimum-Transfer Settlement Solver**: Automatically computes exact `Who Pays Whom` transfers that settle the entire group in the fewest possible transactions.
- **Live Backend Persistence (`GET/POST/DELETE /api/expenses`)**: Reads and writes directly to Supabase when `NEXT_PUBLIC_SUPABASE_URL` & `NEXT_PUBLIC_SUPABASE_ANON_KEY` are configured, or persists via the server API store.

---

## 🚀 Run Locally

```bash
npm install
npm run dev
```
