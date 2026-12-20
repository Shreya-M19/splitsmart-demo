'use client';

import { useEffect, useState } from 'react';
import { isSupabaseConfigured } from '../lib/supabaseClient';

const formatMoney = (value) =>
  `₹${Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

/**
 * Compute exact net balances and minimum-transfer settlement transactions ("Who pays whom")
 * purely from live group members and logged expenses.
 */
function computeSettlements(members, expenses) {
  const roster = Array.from(
    new Set([
      ...members,
      ...expenses.flatMap((e) => [e.paidBy, ...(Array.isArray(e.participants) ? e.participants : [])]),
    ].filter(Boolean))
  );

  const net = {};
  roster.forEach((m) => { net[m] = 0; });

  for (const exp of expenses) {
    const amt = Number(exp.amount || 0);
    if (amt <= 0) continue;
    const involved = Array.isArray(exp.participants) && exp.participants.length > 0
      ? exp.participants
      : (roster.length > 0 ? roster : [exp.paidBy || 'Member 1']);

    const share = amt / involved.length;
    if (exp.paidBy) {
      net[exp.paidBy] = (net[exp.paidBy] || 0) + amt;
    }
    for (const person of involved) {
      net[person] = (net[person] || 0) - share;
    }
  }

  const debtors = [];
  const creditors = [];
  for (const [person, bal] of Object.entries(net)) {
    if (bal < -0.01) debtors.push({ person, amount: -bal });
    else if (bal > 0.01) creditors.push({ person, amount: bal });
  }
  debtors.sort((a, b) => b.amount - a.amount);
  creditors.sort((a, b) => b.amount - a.amount);

  const transfers = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const pay = Math.min(debtors[i].amount, creditors[j].amount);
    if (pay > 0.01) {
      transfers.push({
        from: debtors[i].person,
        to: creditors[j].person,
        amount: Number(pay.toFixed(2)),
      });
    }
    debtors[i].amount -= pay;
    creditors[j].amount -= pay;
    if (debtors[i].amount <= 0.01) i++;
    if (creditors[j].amount <= 0.01) j++;
  }

  return { roster, net, transfers };
}

export default function Home() {
  const [members, setMembers] = useState([]);
  const [newMember, setNewMember] = useState('');
  const [sentence, setSentence] = useState('');
  const [expenses, setExpenses] = useState([]);
  const [latestSplit, setLatestSplit] = useState(null);
  const [storageSource, setStorageSource] = useState('loading');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetch('/api/expenses')
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data.members)) setMembers(data.members);
        if (Array.isArray(data.expenses)) {
          setExpenses(data.expenses);
          if (data.expenses.length > 0) setLatestSplit(data.expenses[0]);
        }
        setStorageSource(data.source || 'server-store');
      })
      .catch(() => setStorageSource('local'));
  }, []);

  const addMember = async () => {
    const clean = newMember.trim();
    if (!clean) return;
    setNewMember('');
    const res = await fetch('/api/expenses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'add_member', name: clean }),
    });
    const data = await res.json();
    if (Array.isArray(data.members)) setMembers(data.members);
  };

  const removeMember = async (name) => {
    const res = await fetch('/api/expenses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'remove_member', name }),
    });
    const data = await res.json();
    if (Array.isArray(data.members)) setMembers(data.members);
  };

  const handleSubmit = async () => {
    const text = sentence.trim();
    if (!text) {
      setError('Enter an expense sentence (e.g. "Dinner ₹1800 paid by Shreya between Shreya, Aisha and Raj").');
      return;
    }

    setLoading(true);
    setError('');

    try {
      const parseRes = await fetch('/api/parse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, members }),
      });
      const parsed = await parseRes.json();
      if (!parseRes.ok || !parsed.amount) {
        throw new Error(parsed?.error || 'Could not parse an expense amount from your sentence.');
      }

      const saveRes = await fetch('/api/expenses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed),
      });
      const savedState = await saveRes.json();
      if (!saveRes.ok) {
        throw new Error(savedState?.error || 'Failed to persist expense.');
      }

      setLatestSplit(savedState.expense);
      setExpenses(savedState.expenses || []);
      setMembers(savedState.members || []);
      setSentence('');
    } catch (err) {
      setError(err.message || 'Unable to process expense.');
    } finally {
      setLoading(false);
    }
  };

  const deleteExpense = async (id) => {
    const res = await fetch(`/api/expenses?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    const data = await res.json();
    setExpenses(data.expenses || []);
    setLatestSplit((data.expenses && data.expenses[0]) || null);
  };

  const clearAll = async () => {
    const res = await fetch('/api/expenses', { method: 'DELETE' });
    const data = await res.json();
    setExpenses(data.expenses || []);
    setMembers(data.members || []);
    setLatestSplit(null);
  };

  const totalSpend = expenses.reduce((s, item) => s + Number(item.amount || 0), 0);
  const { roster, transfers } = computeSettlements(members, expenses);

  return (
    <main style={styles.page}>
      <div style={styles.shell}>
        <header style={styles.header}>
          <div>
            <div style={styles.eyebrow}>contri_TTMM · Tu Tera Main Mera</div>
            <h1 style={styles.title}>Live Group Contri &amp; Settlement Engine</h1>
          </div>
          <div style={styles.badgeGroup}>
            <span style={styles.badge}>
              {latestSplit?.engine === 'gemini-ai' ? '✨ Gemini AI Parser' : '⚡ Live NLP Parser'}
            </span>
            <span style={styles.badgeSecondary}>
              {isSupabaseConfigured || storageSource === 'supabase' ? '🗄️ Supabase Live DB' : '🗄️ Live Server API Store'}
            </span>
          </div>
        </header>

        {/* Live Group Roster */}
        <section style={styles.panel}>
          <div style={styles.panelHeader}>1. Group Members ({roster.length})</div>
          <div style={styles.inputRow}>
            <input
              style={styles.input}
              value={newMember}
              onChange={(e) => setNewMember(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && addMember()}
              placeholder="Add group member name (or mention names directly in an expense below)"
              aria-label="Member name"
            />
            <button style={styles.secondaryBtn} onClick={addMember}>+ Add Member</button>
          </div>
          {roster.length > 0 && (
            <div style={styles.chipsRow}>
              {roster.map((m) => (
                <span key={m} style={styles.memberChip}>
                  {m}
                  <button style={styles.chipRemove} onClick={() => removeMember(m)} aria-label={`Remove ${m}`}>×</button>
                </span>
              ))}
            </div>
          )}
        </section>

        {/* Natural-Language Expense Input */}
        <section style={styles.panel}>
          <div style={styles.panelHeader}>2. Log a Contri in Plain English</div>
          <div style={styles.inputRow}>
            <input
              style={styles.input}
              value={sentence}
              onChange={(e) => setSentence(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSubmit()}
              placeholder='Try: "Dinner was ₹1,800 plus 5% gst paid by Shreya between Shreya, Aisha and Raj"'
              aria-label="Expense sentence"
            />
            <button style={styles.button} onClick={handleSubmit} disabled={loading}>
              {loading ? 'Splitting...' : 'Split & Save'}
            </button>
          </div>
          {error && <div style={styles.error}>{error}</div>}
        </section>

        {/* Live Summary Cards */}
        <section style={styles.summaryGrid}>
          <div style={styles.cardSummary}>
            <div style={styles.cardLabel}>Total Group Spend</div>
            <div style={styles.cardValue}>{formatMoney(totalSpend)}</div>
            <div style={styles.cardSub}>{expenses.length} logged expense{expenses.length === 1 ? '' : 's'}</div>
          </div>
          <div style={styles.cardSummary}>
            <div style={styles.cardLabel}>Active Participants</div>
            <div style={styles.cardValue}>{roster.length}</div>
            <div style={styles.cardSub}>
              {latestSplit ? `Latest split: ${latestSplit.people} ways` : 'Add members or log an expense'}
            </div>
          </div>
          <div style={styles.cardSummaryHighlight}>
            <div style={styles.cardLabelHighlight}>Latest Per-Person Share</div>
            <div style={styles.cardValueHighlight}>
              {latestSplit ? formatMoney(latestSplit.each) : '₹0'}
            </div>
            <div style={styles.cardSubHighlight}>
              {latestSplit ? `${latestSplit.description} (paid by ${latestSplit.paidBy})` : 'No expenses logged yet'}
            </div>
          </div>
        </section>

        {/* Who Pays Whom Settlement Graph */}
        <section style={styles.panel}>
          <div style={styles.panelHeader}>3. Minimum-Transfer Settlements (TTMM)</div>
          {transfers.length === 0 ? (
            <div style={styles.emptyBox}>
              {expenses.length === 0
                ? 'Log your first shared expense above to compute exact settlements.'
                : 'All group members are completely settled up!'}
            </div>
          ) : (
            <div style={styles.transferList}>
              {transfers.map((t, idx) => (
                <div key={idx} style={styles.transferRow}>
                  <span><strong>{t.from}</strong> pays <strong>{t.to}</strong></span>
                  <span style={styles.transferAmt}>{formatMoney(t.amount)}</span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Live Expense Ledger */}
        <section style={styles.panel}>
          <div style={styles.ledgerHeader}>
            <div style={styles.panelHeaderNoMargin}>4. Live Expense Ledger</div>
            {expenses.length > 0 && (
              <button style={styles.resetButton} onClick={clearAll}>Clear All</button>
            )}
          </div>

          {expenses.length === 0 ? (
            <div style={styles.emptyBox}>Ledger is empty — zero hardcoded rows. Add an expense above to begin.</div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={styles.table}>
                <thead>
                  <tr>
                    <th style={styles.th}>Description</th>
                    <th style={styles.th}>Paid By</th>
                    <th style={styles.th}>Total</th>
                    <th style={styles.th}>Split</th>
                    <th style={styles.th}>Each</th>
                    <th style={styles.th}></th>
                  </tr>
                </thead>
                <tbody>
                  {expenses.map((item) => (
                    <tr key={item.id}>
                      <td style={styles.td}>{item.description}</td>
                      <td style={styles.tdMuted}>{item.paidBy}</td>
                      <td style={styles.td}>{formatMoney(item.amount)}</td>
                      <td style={styles.tdMuted}>{item.people} ways</td>
                      <td style={styles.tdAccent}>{formatMoney(item.each)}</td>
                      <td style={styles.td}>
                        <button style={styles.deleteBtn} onClick={() => deleteExpense(item.id)}>Delete</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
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
    padding: '32px 16px 56px',
    color: '#0f172a',
    fontFamily: 'Inter, system-ui, sans-serif',
  },
  shell: { width: '100%', maxWidth: 980, display: 'grid', gap: 16 },
  header: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 },
  eyebrow: { fontSize: 12, fontWeight: 800, letterSpacing: '0.12em', textTransform: 'uppercase', color: '#2563eb' },
  title: { margin: '6px 0 0', fontSize: 'clamp(1.8rem, 4vw, 2.5rem)', lineHeight: 1.1, letterSpacing: '-0.03em' },
  badgeGroup: { display: 'flex', gap: 8, flexWrap: 'wrap' },
  badge: {
    background: '#dbeafe', color: '#1d4ed8', border: '1px solid rgba(29,78,216,0.2)',
    borderRadius: 999, padding: '8px 12px', fontWeight: 700, fontSize: 12,
  },
  badgeSecondary: {
    background: '#f1f5f9', color: '#334155', border: '1px solid #cbd5e1',
    borderRadius: 999, padding: '8px 12px', fontWeight: 700, fontSize: 12,
  },
  summaryGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16 },
  cardSummary: {
    background: '#ffffff', border: '1px solid #dfe8f7', borderRadius: 20,
    boxShadow: '0 18px 40px -24px rgba(15, 23, 42, 0.35)', padding: 20,
  },
  cardSummaryHighlight: {
    background: 'linear-gradient(135deg, #1d4ed8 0%, #0284c7 100%)', borderRadius: 20,
    boxShadow: '0 18px 40px -20px rgba(29, 78, 216, 0.55)', padding: 20, color: '#ffffff',
  },
  cardLabel: { color: '#64748b', fontSize: 12, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase' },
  cardLabelHighlight: { color: '#bfdbfe', fontSize: 12, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase' },
  cardValue: { marginTop: 10, fontSize: 'clamp(1.7rem, 3vw, 2.3rem)', fontWeight: 800, letterSpacing: '-0.04em' },
  cardValueHighlight: { marginTop: 10, fontSize: 'clamp(1.7rem, 3vw, 2.3rem)', fontWeight: 800, letterSpacing: '-0.04em', color: '#ffffff' },
  cardSub: { marginTop: 6, fontSize: 13, color: '#64748b', fontWeight: 500 },
  cardSubHighlight: { marginTop: 6, fontSize: 13, color: '#e0f2fe', fontWeight: 500 },
  panel: {
    background: '#ffffff', border: '1px solid #dfe8f7', borderRadius: 22,
    boxShadow: '0 18px 40px -24px rgba(15, 23, 42, 0.35)', padding: 20,
  },
  panelHeader: { fontWeight: 800, marginBottom: 12, fontSize: 17 },
  panelHeaderNoMargin: { fontWeight: 800, fontSize: 17 },
  ledgerHeader: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  inputRow: { display: 'flex', gap: 10, flexWrap: 'wrap' },
  input: {
    flex: 1, minWidth: 240, padding: '13px 15px', borderRadius: 14,
    border: '1px solid #dbe3f1', background: '#f8fafc', fontSize: 14.5, outline: 'none', color: '#0f172a',
  },
  button: {
    border: 'none', borderRadius: 14, background: 'linear-gradient(135deg, #2563eb, #0284c7)',
    color: '#ffffff', fontWeight: 800, fontSize: 14.5, padding: '13px 22px', cursor: 'pointer',
  },
  secondaryBtn: {
    border: '1px solid #bfdbfe', borderRadius: 14, background: '#eff6ff',
    color: '#1d4ed8', fontWeight: 700, fontSize: 14, padding: '13px 18px', cursor: 'pointer',
  },
  chipsRow: { display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  memberChip: {
    display: 'inline-flex', alignItems: 'center', gap: 6, background: '#eff6ff',
    border: '1px solid #bfdbfe', color: '#1e40af', borderRadius: 999, padding: '6px 12px', fontSize: 13, fontWeight: 700,
  },
  chipRemove: { border: 'none', background: 'transparent', color: '#64748b', fontSize: 15, cursor: 'pointer', padding: 0 },
  error: {
    marginTop: 10, color: '#b91c1c', background: '#fef2f2',
    border: '1px solid #fecaca', borderRadius: 12, padding: '10px 12px', fontSize: 13.5,
  },
  emptyBox: { color: '#64748b', fontSize: 14, padding: '12px 0' },
  transferList: { display: 'grid', gap: 8 },
  transferRow: {
    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
    padding: '12px 14px', borderRadius: 12, background: '#f0fdf4', border: '1px solid #bbf7d0', fontSize: 14.5,
  },
  transferAmt: { fontWeight: 800, color: '#15803d', fontSize: 15.5 },
  resetButton: {
    background: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c',
    borderRadius: 10, padding: '6px 12px', fontSize: 12.5, fontWeight: 700, cursor: 'pointer',
  },
  deleteBtn: {
    background: 'transparent', border: '1px solid #e2e8f0', color: '#64748b',
    borderRadius: 8, padding: '4px 10px', fontSize: 12, cursor: 'pointer',
  },
  table: { width: '100%', borderCollapse: 'collapse' },
  th: {
    textAlign: 'left', padding: '10px 8px', borderBottom: '1px solid #e2e8f0',
    color: '#64748b', fontSize: 11.5, fontWeight: 800, letterSpacing: '0.07em', textTransform: 'uppercase',
  },
  td: { padding: '12px 8px', borderBottom: '1px solid #f1f5f9', fontWeight: 700, fontSize: 14.5 },
  tdMuted: { padding: '12px 8px', borderBottom: '1px solid #f1f5f9', color: '#475569', fontWeight: 600, fontSize: 14 },
  tdAccent: { padding: '12px 8px', borderBottom: '1px solid #f1f5f9', color: '#1d4ed8', fontWeight: 800, fontSize: 15 },
};
