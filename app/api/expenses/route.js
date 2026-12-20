import { NextResponse } from 'next/server';
import { promises as fs } from 'fs';
import path from 'path';
import os from 'os';
import { supabase, isSupabaseConfigured } from '../../../lib/supabaseClient';

const STORE_PATH = path.join(os.tmpdir(), 'contri_ttmm_live_ledger.json');

async function readLocalStore() {
  try {
    const raw = await fs.readFile(STORE_PATH, 'utf-8');
    const data = JSON.parse(raw);
    return {
      members: Array.isArray(data.members) ? data.members : [],
      expenses: Array.isArray(data.expenses) ? data.expenses : [],
    };
  } catch {
    return { members: [], expenses: [] };
  }
}

async function writeLocalStore(state) {
  await fs.writeFile(STORE_PATH, JSON.stringify(state, null, 2), 'utf-8');
}

export async function GET() {
  if (isSupabaseConfigured && supabase) {
    try {
      const { data, error } = await supabase
        .from('expenses')
        .select('*')
        .order('created_at', { ascending: false });
      if (!error && Array.isArray(data)) {
        const members = Array.from(
          new Set(
            data.flatMap((r) => [r.paid_by, ...(Array.isArray(r.participants) ? r.participants : [])]).filter(Boolean)
          )
        );
        return NextResponse.json({
          source: 'supabase',
          members,
          expenses: data.map((r) => ({
            id: r.id,
            description: r.name || r.description || 'Expense',
            paidBy: r.paid_by || 'Member',
            amount: Number(r.amount || 0),
            people: Number(r.people || (r.participants?.length || 1)),
            each: Number(r.each || Number(r.amount || 0) / Math.max(1, r.people || 1)),
            participants: Array.isArray(r.participants) ? r.participants : [],
            createdAt: r.created_at,
          })),
        });
      }
    } catch {
      // Fall through to persistent server file store if table isn't provisioned yet
    }
  }

  const store = await readLocalStore();
  return NextResponse.json({ source: 'server-store', ...store });
}

export async function POST(request) {
  try {
    const body = await request.json();

    // Action: add/remove member
    if (body.action === 'add_member') {
      const name = String(body.name || '').trim();
      if (!name) return NextResponse.json({ error: 'Member name required' }, { status: 400 });
      const store = await readLocalStore();
      if (!store.members.some((m) => m.toLowerCase() === name.toLowerCase())) {
        store.members.push(name);
        await writeLocalStore(store);
      }
      return NextResponse.json(store);
    }

    if (body.action === 'remove_member') {
      const name = String(body.name || '').trim();
      const store = await readLocalStore();
      store.members = store.members.filter((m) => m !== name);
      await writeLocalStore(store);
      return NextResponse.json(store);
    }

    // Action: log a real parsed expense
    const expense = {
      id: 'exp-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
      description: String(body.description || 'Shared Expense').trim(),
      paidBy: String(body.paidBy || '').trim(),
      amount: Number(body.amount || 0),
      people: Math.max(1, Number(body.people || 1)),
      each: Number(body.each || 0),
      participants: Array.isArray(body.participants) ? body.participants : [],
      engine: body.engine || 'live-parser',
      createdAt: new Date().toISOString(),
    };

    if (!expense.amount || expense.amount <= 0) {
      return NextResponse.json({ error: 'Positive expense amount required' }, { status: 400 });
    }

    if (isSupabaseConfigured && supabase) {
      try {
        await supabase.from('expenses').insert([{
          name: expense.description,
          paid_by: expense.paidBy,
          amount: expense.amount,
        }]);
      } catch {}
    }

    const store = await readLocalStore();
    const discovered = [expense.paidBy, ...expense.participants].filter(Boolean);
    for (const person of discovered) {
      if (!store.members.some((m) => m.toLowerCase() === person.toLowerCase())) {
        store.members.push(person);
      }
    }
    store.expenses = [expense, ...store.expenses];
    await writeLocalStore(store);
    return NextResponse.json({ expense, ...store });
  } catch (err) {
    return NextResponse.json({ error: err.message || 'Failed to save expense' }, { status: 400 });
  }
}

export async function DELETE(request) {
  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');
  const store = await readLocalStore();
  if (id) {
    store.expenses = store.expenses.filter((e) => e.id !== id);
  } else {
    store.expenses = [];
    store.members = [];
  }
  await writeLocalStore(store);
  return NextResponse.json(store);
}
