import { NextResponse } from 'next/server';

function clampNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function titleCaseName(s) {
  const t = String(s || '').trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : '';
}

function normalizePayload(payload, fallback = {}) {
  const amount = clampNumber(payload?.amount ?? payload?.total ?? fallback.amount ?? 0);
  const participants = Array.isArray(payload?.participants) && payload.participants.length > 0
    ? payload.participants.map(titleCaseName).filter(Boolean)
    : (fallback.participants || []);

  const rawPeople = clampNumber(payload?.people ?? payload?.numPeople ?? fallback.people ?? 0);
  const safePeople = Math.max(1, rawPeople || participants.length || 1);
  const safeAmount = Math.max(0, amount);
  const explicitEach = clampNumber(payload?.each ?? payload?.perPerson ?? 0);
  const safeEach = explicitEach > 0 ? explicitEach : Number((safeAmount / safePeople).toFixed(2));

  const paidBy = titleCaseName(payload?.paidBy || fallback.paidBy || participants[0] || '');

  return {
    amount: Number(safeAmount.toFixed(2)),
    people: safePeople,
    each: safeEach,
    description: String(payload?.description || fallback.description || 'Expense').trim(),
    paidBy,
    participants,
    engine: payload?.engine || fallback.engine || 'nlp-parser',
  };
}

function cleanJSON(rawText) {
  if (!rawText) return null;
  const trimmed = String(rawText).trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const jsonText = fenced ? fenced[1] : trimmed;
  try {
    return JSON.parse(jsonText);
  } catch {
    const objectMatch = jsonText.match(/\{[\s\S]*\}/);
    if (!objectMatch) return null;
    try {
      return JSON.parse(objectMatch[0]);
    } catch {
      return null;
    }
  }
}

export function parseSentenceLive(text, currentMembers = []) {
  const original = String(text || '').trim();
  const cleanText = original.replace(/,/g, '');

  // Optional percentage tip / GST / tax
  const tipMatch = cleanText.match(/(?:plus|\+|with)\s*(\d+(?:\.\d+)?)\s*%\s*(?:tip|tax|gst|service)?/i);
  const tipPct = tipMatch ? Number(tipMatch[1]) : 0;
  const textNoTip = tipMatch ? cleanText.replace(tipMatch[0], ' ') : cleanText;

  // Amount extraction
  const amountPatterns = [
    /(?:₹|rs\.?\s*|inr\s*|\$\s*)(\d+(?:\.\d+)?)/i,
    /(?:total|bill|cost|was|is|came\s+to|amount|charge|spent|paid)\s*(?:of)?\s*(?:₹|rs\.?|inr|\$)?\s*(\d+(?:\.\d+)?)/i,
    /(\d+(?:\.\d+)?)(?=\s*(?:rupees|rs|inr|split|between|among|for|of\s+us|people|persons?|friends?))/i,
    /\b(\d{2,}(?:\.\d+)?)\b/,
  ];

  let baseAmount = 0;
  for (const pat of amountPatterns) {
    const m = textNoTip.match(pat);
    if (m && m[1]) {
      baseAmount = Number(m[1]);
      break;
    }
  }
  const amount = tipPct > 0 ? baseAmount * (1 + tipPct / 100) : baseAmount;

  // Detect explicit payer e.g. "paid by Shreya" or "Shreya paid 1200"
  let paidBy = '';
  const paidAfter = original.match(/\b(?:paid\s+by|covered\s+by|by)\s+([A-Za-z][A-Za-z0-9_-]*)/i);
  const paidBefore = original.match(/^([A-Za-z][A-Za-z0-9_-]*)\s+(?:paid|spent|covered)\b/i);
  if (paidAfter) {
    paidBy = titleCaseName(paidAfter[1]);
  } else if (paidBefore) {
    paidBy = titleCaseName(paidBefore[1]);
  }

  // Detect named participants e.g. "between Aisha, Raj and Shreya"
  let participants = [];
  const namedMatch = original.match(/(?:between|among)\s+([A-Za-z ,&]+?)(?:$|\.|for\b|was\b|paid\b)/i);
  if (namedMatch && !/\d/.test(namedMatch[1])) {
    const candidateNames = namedMatch[1]
      .split(/,|\band\b|&/i)
      .map((s) => titleCaseName(s))
      .filter((w) => w && !/^(us|friends|people|all|everyone)$/i.test(w));
    if (candidateNames.length >= 2) {
      participants = candidateNames;
    }
  }

  // Numeric people count
  const peoplePatterns = [
    /(?:between|among|for|with|into|across)\s*(\d+)\s*(?:of\s+us|people|persons?|friends?|ppl|folks|guys|colleagues|way|ways)?/i,
    /(?:split|splitting|divide|divided)\s+(?:it\s+)?(?:equally\s+|evenly\s+)?(?:between\s+|among\s+|into\s+)?(\d+)\s*(?:way|ways|people|friends|of\s+us)?/i,
    /(\d+)\s*(?:of\s+us|people|persons?|friends?|ppl|folks|guys|way|ways)/i,
  ];

  let people = 0;
  for (const pat of peoplePatterns) {
    const m = textNoTip.match(pat);
    if (m && m[1]) {
      people = Number(m[1]);
      break;
    }
  }

  if (!people) {
    if (participants.length > 0) {
      people = participants.length;
    } else if (Array.isArray(currentMembers) && currentMembers.length > 0) {
      people = currentMembers.length;
      participants = [...currentMembers];
    } else {
      people = 1;
    }
  } else if (participants.length === 0 && Array.isArray(currentMembers) && currentMembers.length === people) {
    participants = [...currentMembers];
  }

  if (!paidBy) {
    paidBy = participants[0] || currentMembers[0] || 'Member 1';
  }

  // Concise description
  let desc = original
    .replace(/^[A-Za-z]+\s+(?:paid|spent|covered)\s+/i, '')
    .split(/\b(?:was|came\s+to|cost|paid\s+by|split|between|among|and\s+we)\b/i)[0]
    .replace(/(?:₹|rs\.?|inr|\$)?\s*\d[\d,.]*/gi, '')
    .trim();
  if (!desc || desc.length > 48) desc = 'Group Expense';
  desc = desc.charAt(0).toUpperCase() + desc.slice(1);

  const each = people > 0 ? Number((amount / people).toFixed(2)) : 0;
  return normalizePayload({ amount, people, each, description: desc, paidBy, participants, engine: 'nlp-parser' });
}

export async function POST(request) {
  try {
    const body = await request.json();
    const userText = String(body?.text || '').trim();
    const currentMembers = Array.isArray(body?.members) ? body.members : [];

    if (!userText) {
      return NextResponse.json({ error: 'Please enter an expense description and amount.' }, { status: 400 });
    }

    const fallbackData = parseSentenceLive(userText, currentMembers);
    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey) {
      if (!fallbackData.amount) {
        return NextResponse.json({ error: 'No numeric bill amount detected in your input.' }, { status: 400 });
      }
      return NextResponse.json(fallbackData);
    }

    try {
      const rosterHint = currentMembers.length > 0 ? `Active group roster: ${currentMembers.join(', ')}.` : '';
      const prompt = `Extract expense split details from this sentence. ${rosterHint} Return ONLY valid JSON with keys: "description" (string), "paidBy" (string), "participants" (array of strings if named, else empty array), "amount" (total number including any GST/tip), "people" (integer), "each" (number = amount/people). Sentence: "${userText}"`;

      const geminiResponse = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: 'application/json', temperature: 0 },
          }),
        },
      );

      if (geminiResponse.ok) {
        const geminiData = await geminiResponse.json();
        const rawResponse = geminiData?.candidates?.[0]?.content?.parts?.map((part) => part.text).join('') || '{}';
        const parsed = cleanJSON(rawResponse);
        if (parsed && Number(parsed.amount) > 0) {
          return NextResponse.json(normalizePayload({ ...parsed, engine: 'gemini-ai' }, fallbackData));
        }
      }
    } catch {
      // Fall back cleanly to live NLP parser
    }

    if (!fallbackData.amount) {
      return NextResponse.json({ error: 'No numeric bill amount detected in your input.' }, { status: 400 });
    }
    return NextResponse.json(fallbackData);
  } catch (error) {
    return NextResponse.json(
      { error: error.message || 'Unexpected parse error' },
      { status: 400 },
    );
  }
}
