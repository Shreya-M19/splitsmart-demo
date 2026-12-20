import { NextResponse } from 'next/server';

function clampNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function normalizePayload(payload, fallback = {}) {
  if (!payload || typeof payload !== 'object') {
    return { amount: 0, people: 0, each: 0, description: 'Group expense', paidBy: 'Group', engine: 'smart-parser' };
  }

  const amount = clampNumber(payload.amount ?? payload.total ?? payload.bill ?? payload.value ?? fallback.amount ?? 0);
  const people = clampNumber(payload.people ?? payload.numPeople ?? payload.number_of_people ?? payload.groupSize ?? fallback.people ?? 0);
  const each = clampNumber(payload.each ?? payload.perPerson ?? payload.amountEach ?? payload.share ?? 0);

  const safePeople = Math.max(1, people || 1);
  const safeAmount = Math.max(0, amount);
  const safeEach = each > 0 ? each : safePeople > 0 ? Number((safeAmount / safePeople).toFixed(2)) : 0;

  return {
    amount: Number(safeAmount.toFixed(2)),
    people: safePeople,
    each: safeEach,
    description: String(payload.description || fallback.description || 'Group expense').trim(),
    paidBy: String(payload.paidBy || fallback.paidBy || 'You').trim(),
    engine: payload.engine || fallback.engine || 'smart-parser',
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

export function parseSentenceFallback(text) {
  const original = String(text || '').trim();
  const cleanText = original.replace(/,/g, '');

  // Detect optional tip/tax percentage e.g. "plus 10% tip" or "+ 5% gst"
  const tipMatch = cleanText.match(/(?:plus|\+|with)\s*(\d+(?:\.\d+)?)\s*%\s*(?:tip|tax|gst|service)?/i);
  const tipPct = tipMatch ? Number(tipMatch[1]) : 0;

  // Strip tip percentage before extracting bill amount
  const textNoTip = tipMatch ? cleanText.replace(tipMatch[0], ' ') : cleanText;

  // Currency-aware amount extraction (supports ₹, Rs., INR, $)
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

  // Detect number of people (numeric or named list)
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
    const namedMatch = original.match(/(?:between|among)\s+([A-Za-z ,&]+?)(?:$|\.|for|was)/i);
    if (namedMatch) {
      const names = namedMatch[1]
        .split(/,|\band\b|&/i)
        .map((s) => s.trim())
        .filter(Boolean);
      if (names.length >= 2) people = names.length;
    }
  }
  if (!people) people = 2;

  // Detect payer
  let paidBy = 'You';
  const paidMatch = original.match(/\b(?:paid\s+by|covered\s+by)\s+([A-Za-z][A-Za-z0-9_-]*)/i);
  if (paidMatch) {
    paidBy = paidMatch[1].charAt(0).toUpperCase() + paidMatch[1].slice(1);
  }

  // Extract concise description
  let desc = original
    .split(/\b(?:was|came\s+to|cost|for\s+₹|split|and\s+we)\b/i)[0]
    .replace(/(?:₹|rs\.?|inr|\$)\s*\d[\d,.]*/gi, '')
    .trim();
  if (!desc || desc.length > 48) desc = 'Shared Expense';
  desc = desc.charAt(0).toUpperCase() + desc.slice(1);

  const each = people > 0 ? Number((amount / people).toFixed(2)) : 0;
  return normalizePayload({ amount, people, each, description: desc, paidBy, engine: 'smart-parser' });
}

export async function POST(request) {
  try {
    const body = await request.json();
    const userText = String(body?.text || '').trim();

    if (!userText) {
      return NextResponse.json({ amount: 0, people: 0, each: 0, error: 'No text provided' }, { status: 400 });
    }

    const fallbackData = parseSentenceFallback(userText);
    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey) {
      return NextResponse.json(fallbackData);
    }

    try {
      const prompt = `Extract expense split details from this sentence and return ONLY valid JSON with keys: "description" (short string), "paidBy" (string, default "You"), "amount" (total number including any tip/tax), "people" (integer), "each" (number = amount/people). Sentence: "${userText}"`;

      const geminiResponse = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: {
              responseMimeType: 'application/json',
              temperature: 0,
            },
          }),
        },
      );

      if (!geminiResponse.ok) {
        throw new Error('Gemini unavailable');
      }

      const geminiData = await geminiResponse.json();
      const rawResponse = geminiData?.candidates?.[0]?.content?.parts?.map((part) => part.text).join('') || '{}';
      const parsed = cleanJSON(rawResponse);

      if (parsed) {
        return NextResponse.json(normalizePayload({ ...parsed, engine: 'gemini-ai' }, fallbackData));
      }
    } catch {
      // Gracefully fall back to built-in NLP rule parser
    }

    return NextResponse.json(fallbackData);
  } catch (error) {
    return NextResponse.json(
      { amount: 0, people: 0, each: 0, error: error.message || 'Unexpected parse error' },
      { status: 400 },
    );
  }
}
