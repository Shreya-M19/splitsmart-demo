# SplitSmart AI Demo (`splitsmart-demo`)

[![Live Demo on Vercel](https://img.shields.io/badge/Live_Demo-splitsmart--demo--kappa.vercel.app-2563eb?style=flat-square&logo=vercel)](https://splitsmart-demo-kappa.vercel.app)

An AI-ready natural-language group expense splitter built with **Next.js 14 (App Router)**, **Gemini API** (with zero-key NLP fallback), and **Supabase / localStorage** ledger persistence.

---

## ✨ Features

- **Natural-Language Bill Splitting (`/api/parse`)**: Type plain English sentences like `"Dinner was ₹2,400 paid by Aisha and we split it 4 ways"` or `"Movie night was ₹1,500 plus 10% gst split among 5 friends"`.
- **Dual Parsing Engine**:
  - Uses **Gemini 2.5 Flash** automatically when `GEMINI_API_KEY` is set.
  - Falls back seamlessly to a built-in currency, tip/GST, payer, and named-participant NLP parser when running without API keys.
- **Persistent Group Split Ledger**: Tracks split history and cumulative group spend in `localStorage`, with null-safe Supabase client readiness (`lib/supabaseClient.js`) and SQL schemas in `supabase/`.

---

## 🚀 Run Locally

```bash
npm install
npm run dev
```

---

## ☁️ Deploy on Vercel

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/Shreya-M19/splitsmart-demo)
