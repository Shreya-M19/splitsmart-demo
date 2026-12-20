'use client';

import { useEffect, useState } from 'react';
import { isSupabaseConfigured } from '../lib/supabaseClient';

const defaultResult = {
  description: 'Goa Beach Shack Dinner',
  paidBy: 'Aisha',
  amount: 2400,
  people: 4,
  each: 600,
  engine: 'smart-parser',
};

const examples = [
  'Dinner was ₹2,400 paid by Aisha and we split it 4 ways',
  'Movie night was ₹1,500 plus 10% gst split among 5 friends',
  'Cab bill came to ₹750 between Raj, Priya and Shreya',
  'Hotel stay ₹8,400 paid by Kabir for 4 of us',
];

const SEED_HISTORY = [
  { id: 'h-1', description: 'Goa Beach Shack Dinner', paidBy: 'Aisha', amount: 2400, people: 4, each: 600 },
  { id: 'h-2', description: 'Airport Cab', paidBy: 'Raj', amount: 600, people: 3, each: 200 },
];

const formatMoney = (value) =>
  `₹${Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

export default function Home() {
  const [sentence, setSentence] = useState(examples[0]);
  const [result, setResult] = useState(defaultResult);
  const [history, setHistory] = useState(SEED_HISTORY);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem('splitsmart.demo.history');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) setHistory(parsed);
      }
    } catch {}
  }, []);

  const persistHistory = (nextList) => {
    setHistory(nextList);
    try {
      localStorage.setItem('splitsmart.demo.history', JSON.stringify(nextList));
    } catch {}
  };

  const handleSubmit = async (customText) => {
    const text = (typeof customText === 'string' ? customText : sentence).trim();
    if (!text) {
      setError('Please enter an expense sentence to split.');
      return;
    }
    if (typeof customText === 'string') setSentence(customText);

    setLoading(true);
    setError('');

    try {
      const response = await fetch('/api/parse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      });

      const data = await response.json();
      if (!response.ok || !data || !data.amount) {
        throw new Error(data?.error || 'Could not find a valid bill amount in that sentence.');
      }

      const normalized = {
        id: 'h-' + Date.now(),
        description: data.description || 'Shared Expense',
        paidBy: data.paidBy || 'You',
        amount: Number(data.amount || 0),
        people: Number(data.people || 1),
        each: Number(data.each || 0),
        engine: data.engine || 'smart-parser',
      };

      setResult(normalized);
      persistHistory([normalized, ...history.slice(0, 14)]);
    } catch (err) {
      setError(err.message || 'Unable to parse the sentence.');
    } finally {
      setLoading(false);
    }
  };

  const clearHistory = () => {
    persistHistory(SEED_HISTORY);
  };

  const cumulativeTotal = history.reduce((s, item) => s + Number(item.amount || 0), 0);

  return (
    <main style={styles.page}>
      <div style={styles.shell}>
        <header style={styles.header}>
          <div>
            <div style={styles.eyebrow}>SplitSmart AI · Natural Language Expense Splitter</div>
            <h1 style={styles.title}>Group expense overview</h1>
          </div>
          <div style={styles.badgeGroup}>
            <span style={styles.badge}>
              {result.engine === 'gemini-ai' ? '✨ Gemini AI Active' : '⚡ Smart NLP Parser'}
            </span>
            <span style={styles.badgeSecondary}>
              {isSupabaseConfigured ? '🗄️ Supabase Connected' : '💾 Local Ledger Active'}
            </span>
          </div>
        </header>

        <section style={styles.summaryGrid}>
          <div style={styles.cardSummary}>
            <div style={styles.cardLabel}>Latest Bill ({result.description})</div>
            <div style={styles.cardValue}>{formatMoney(result.amount)}</div>
            <div style={styles.cardSub}>Paid by {result.paidBy}</div>
          </div>
          <div style={styles.cardSummary}>
            <div style={styles.cardLabel}>Split Ways</div>
            <div style={styles.cardValue}>{result.people}</div>
            <div style={styles.cardSub}>Equal participants</div>
          </div>
          <div style={styles.cardSummaryHighlight}>
            <div style={styles.cardLabelHighlight}>Each Person Pays</div>
            <div style={styles.cardValueHighlight}>{formatMoney(result.each)}</div>
            <div style={styles.cardSubHighlight}>Instant per-head share</div>
          </div>
        </section>

        <section style={styles.panel}>
          <div style={styles.panelHeader}>Ask SplitSmart in plain English</div>
          <div style={styles.inputRow}>
            <input
              style={styles.input}
              value={sentence}
              onChange={(e) => setSentence(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSubmit()}
              placeholder="e.g. Dinner was ₹2,400 paid by Aisha and we split it 4 ways"
              aria-label="Split sentence"
            />
            <button style={styles.button} onClick={() => handleSubmit()} disabled={loading}>
              {loading ? 'Splitting...' : 'Split & Log'}
            </button>
          </div>

          {error && <div style={styles.error}>{error}</div>}

          <div style={styles.examplesRow}>
            {examples.map((example) => (
              <button
                key={example}
                style={styles.exampleChip}
                onClick={() => handleSubmit(example)}
              >
                {example}
              </button>
            ))}
          </div>
        </section>

        <section style={styles.panel}>
          <div style={styles.ledgerHeader}>
            <div>
              <div style={styles.panelHeaderNoMargin}>Group Split Ledger</div>
              <div style={styles.ledgerSub}>
                {history.length} logged splits · Cumulative spend {formatMoney(cumulativeTotal)}
              </div>
            </div>
            <button style={styles.resetButton} onClick={clearHistory}>Reset Demo Ledger</button>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table style={styles.table}>
              <thead>
                <tr>
                  <th style={styles.th}>Expense</th>
                  <th style={styles.th}>Paid By</th>
                  <th style={styles.th}>Total</th>
                  <th style={styles.th}>People</th>
                  <th style={styles.th}>Each Pays</th>
                </tr>
              </thead>
              <tbody>
                {history.map((item) => (
                  <tr key={item.id}>
                    <td style={styles.td}>{item.description}</td>
                    <td style={styles.tdMuted}>{item.paidBy}</td>
                    <td style={styles.td}>{formatMoney(item.amount)}</td>
                    <td style={styles.tdMuted}>{item.people}</td>
                    <td style={styles.tdAccent}>{formatMoney(item.each)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </main>
  );
}

const styles = {
  page: {
    minHeight: '100vh',
    background: 'linear-gradient(135deg, #eef4ff 0%, #f8fafc 100%)',
    display: 'flex',
    alignItems: 'flex-start',
    justifyContent: 'center',
    padding: '36px 16px 56px',
    color: '#0f172a',
    fontFamily: 'Inter, system-ui, sans-serif',
  },
  shell: {
    width: '100%',
    maxWidth: 980,
    display: 'grid',
    gap: 18,
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 12,
  },
  eyebrow: {
    fontSize: 12,
    fontWeight: 800,
    letterSpacing: '0.12em',
    textTransform: 'uppercase',
    color: '#2563eb',
  },
  title: {
    margin: '6px 0 0',
    fontSize: 'clamp(1.9rem, 4vw, 2.6rem)',
    lineHeight: 1.1,
    letterSpacing: '-0.04em',
  },
  badgeGroup: {
    display: 'flex',
    gap: 8,
    flexWrap: 'wrap',
  },
  badge: {
    background: '#dbeafe',
    color: '#1d4ed8',
    border: '1px solid rgba(29,78,216,0.2)',
    borderRadius: 999,
    padding: '8px 12px',
    fontWeight: 700,
    fontSize: 12,
  },
  badgeSecondary: {
    background: '#f1f5f9',
    color: '#334155',
    border: '1px solid #cbd5e1',
    borderRadius: 999,
    padding: '8px 12px',
    fontWeight: 700,
    fontSize: 12,
  },
  summaryGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
    gap: 16,
  },
  cardSummary: {
    background: '#ffffff',
    border: '1px solid #dfe8f7',
    borderRadius: 20,
    boxShadow: '0 18px 40px -24px rgba(15, 23, 42, 0.35)',
    padding: 20,
  },
  cardSummaryHighlight: {
    background: 'linear-gradient(135deg, #1d4ed8 0%, #0284c7 100%)',
    borderRadius: 20,
    boxShadow: '0 18px 40px -20px rgba(29, 78, 216, 0.55)',
    padding: 20,
    color: '#ffffff',
  },
  cardLabel: {
    color: '#64748b',
    fontSize: 12,
    fontWeight: 700,
    letterSpacing: '0.06em',
    textTransform: 'uppercase',
  },
  cardLabelHighlight: {
    color: '#bfdbfe',
    fontSize: 12,
    fontWeight: 700,
    letterSpacing: '0.06em',
    textTransform: 'uppercase',
  },
  cardValue: {
    marginTop: 10,
    fontSize: 'clamp(1.7rem, 3vw, 2.4rem)',
    fontWeight: 800,
    letterSpacing: '-0.04em',
  },
  cardValueHighlight: {
    marginTop: 10,
    fontSize: 'clamp(1.7rem, 3vw, 2.4rem)',
    fontWeight: 800,
    letterSpacing: '-0.04em',
    color: '#ffffff',
  },
  cardSub: { marginTop: 6, fontSize: 13, color: '#64748b', fontWeight: 500 },
  cardSubHighlight: { marginTop: 6, fontSize: 13, color: '#e0f2fe', fontWeight: 500 },
  panel: {
    background: '#ffffff',
    border: '1px solid #dfe8f7',
    borderRadius: 22,
    boxShadow: '0 18px 40px -24px rgba(15, 23, 42, 0.35)',
    padding: 22,
  },
  panelHeader: {
    fontWeight: 800,
    marginBottom: 14,
    fontSize: 18,
  },
  panelHeaderNoMargin: {
    fontWeight: 800,
    fontSize: 18,
  },
  ledgerHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 12,
  },
  ledgerSub: { fontSize: 13, color: '#64748b', marginTop: 3 },
  resetButton: {
    background: '#f8fafc',
    border: '1px solid #cbd5e1',
    color: '#475569',
    borderRadius: 10,
    padding: '7px 12px',
    fontSize: 12.5,
    fontWeight: 700,
    cursor: 'pointer',
  },
  inputRow: {
    display: 'flex',
    gap: 12,
    flexWrap: 'wrap',
  },
  input: {
    flex: 1,
    minWidth: 240,
    padding: '15px 16px',
    borderRadius: 14,
    border: '1px solid #dbe3f1',
    background: '#f8fafc',
    fontSize: 15,
    outline: 'none',
    color: '#0f172a',
  },
  button: {
    border: 'none',
    borderRadius: 14,
    background: 'linear-gradient(135deg, #2563eb, #0284c7)',
    color: '#ffffff',
    fontWeight: 800,
    fontSize: 15,
    padding: '15px 24px',
    cursor: 'pointer',
    boxShadow: '0 16px 30px -18px rgba(37,99,235,0.85)',
  },
  error: {
    marginTop: 12,
    color: '#b91c1c',
    background: '#fef2f2',
    border: '1px solid #fecaca',
    borderRadius: 12,
    padding: '10px 12px',
    fontSize: 14,
  },
  examplesRow: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 14,
  },
  exampleChip: {
    background: '#eff6ff',
    border: '1px solid #bfdbfe',
    color: '#1d4ed8',
    borderRadius: 999,
    padding: '8px 13px',
    fontSize: 12.5,
    fontWeight: 700,
    cursor: 'pointer',
  },
  table: {
    width: '100%',
    borderCollapse: 'collapse',
    marginTop: 4,
  },
  th: {
    textAlign: 'left',
    padding: '12px 10px',
    borderBottom: '1px solid #e2e8f0',
    color: '#64748b',
    fontSize: 12,
    fontWeight: 800,
    letterSpacing: '0.07em',
    textTransform: 'uppercase',
  },
  td: {
    padding: '14px 10px',
    borderBottom: '1px solid #f1f5f9',
    fontWeight: 700,
    fontSize: 15,
  },
  tdMuted: {
    padding: '14px 10px',
    borderBottom: '1px solid #f1f5f9',
    color: '#475569',
    fontWeight: 600,
    fontSize: 14.5,
  },
  tdAccent: {
    padding: '14px 10px',
    borderBottom: '1px solid #f1f5f9',
    color: '#1d4ed8',
    fontWeight: 800,
    fontSize: 15.5,
  },
};
