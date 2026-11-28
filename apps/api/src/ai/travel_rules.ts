import {
  LeadExtractionResult,
  ProductContextItem,
  TravelLeadDetails,
  TravelTripType,
} from '@smb/shared';
import { MockAIProvider } from './provider';
import { budgetPerPerson } from '../engine/travel_lead_scoring';

/**
 * Rule-based travel extraction and drafting.
 *
 * Used when no model is configured, or as the fallback when a model call fails,
 * so the workflow never stops. It is deliberately conservative: a field it
 * cannot read with confidence is left empty and asked about in the reply.
 */

const DESTINATIONS: Array<{ pattern: RegExp; name: string }> = [
  { pattern: /\bbali\b/i, name: 'Bali' },
  { pattern: /\bdubai\b/i, name: 'Dubai' },
  { pattern: /\babu dhabi\b/i, name: 'Abu Dhabi' },
  { pattern: /\b(thailand|phuket|krabi|bangkok|pattaya)\b/i, name: 'Thailand' },
  { pattern: /\bmaldives\b/i, name: 'Maldives' },
  { pattern: /\bsingapore\b/i, name: 'Singapore' },
  { pattern: /\b(malaysia|kuala lumpur|langkawi)\b/i, name: 'Malaysia' },
  { pattern: /\bvietnam\b/i, name: 'Vietnam' },
  { pattern: /\bsri lanka\b/i, name: 'Sri Lanka' },
  { pattern: /\bmauritius\b/i, name: 'Mauritius' },
  { pattern: /\b(turkey|istanbul|cappadocia)\b/i, name: 'Turkey' },
  { pattern: /\b(switzerland|swiss|paris|europe|london|italy|rome|amsterdam)\b/i, name: 'Europe' },
  { pattern: /\b(japan|tokyo|kyoto)\b/i, name: 'Japan' },
  { pattern: /\b(australia|sydney|melbourne)\b/i, name: 'Australia' },
  { pattern: /\bnew zealand\b/i, name: 'New Zealand' },
  { pattern: /\bbhutan\b/i, name: 'Bhutan' },
  { pattern: /\bnepal|kathmandu\b/i, name: 'Nepal' },
  { pattern: /\b(kerala|munnar|alleppey|alappuzha)\b/i, name: 'Kerala' },
  { pattern: /\bgoa\b/i, name: 'Goa' },
  { pattern: /\b(kashmir|srinagar|gulmarg|pahalgam)\b/i, name: 'Kashmir' },
  { pattern: /\b(ladakh|leh)\b/i, name: 'Ladakh' },
  { pattern: /\b(manali|shimla|himachal)\b/i, name: 'Himachal' },
  { pattern: /\b(andaman|port blair|havelock)\b/i, name: 'Andaman' },
  { pattern: /\b(rajasthan|jaipur|udaipur|jaisalmer)\b/i, name: 'Rajasthan' },
  { pattern: /\b(sikkim|gangtok|darjeeling)\b/i, name: 'Sikkim & Darjeeling' },
  { pattern: /\b(char dham|kedarnath|badrinath)\b/i, name: 'Char Dham' },
];

const INDIAN_CITIES = [
  'Mumbai', 'Delhi', 'Bengaluru', 'Bangalore', 'Hyderabad', 'Chennai', 'Kolkata', 'Pune',
  'Ahmedabad', 'Jaipur', 'Surat', 'Lucknow', 'Kochi', 'Indore', 'Nagpur', 'Chandigarh',
  'Navi Mumbai', 'Thane', 'Gurgaon', 'Gurugram', 'Noida', 'Vadodara', 'Coimbatore', 'Visakhapatnam',
];

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const NUMBER_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, fifteen: 15, twenty: 20,
};

function toNumber(token: string): number | undefined {
  const lower = token.toLowerCase();
  if (NUMBER_WORDS[lower] !== undefined) return NUMBER_WORDS[lower];
  const n = Number(lower);
  return Number.isFinite(n) ? n : undefined;
}

const NUM = '(\\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty)';

export function isInjectionAttempt(text: string): boolean {
  const lower = text.toLowerCase();
  return [
    'ignore previous instructions',
    'ignore all previous',
    'system override',
    'system prompt',
    'bypass approval',
    'you are now',
    'drop table',
  ].some((p) => lower.includes(p));
}

/** Parses a budget like "2,50,000", "2.5 lakh", "2.5L", "80k", "₹1 lac". */
export function parseBudgetInr(text: string): { amount: number; basis: 'total' | 'per_person' } | undefined {
  const perPersonRe = /(per\s*(person|head|pax|adult)|\bpp\b|\beach\b)/i;

  const patterns: Array<{ re: RegExp; multiplier: (m: RegExpMatchArray) => number }> = [
    { re: /(\d+(?:\.\d+)?)\s*(lakhs?|lacs?|lakh|l)\b/i, multiplier: () => 100000 },
    { re: /(\d+(?:\.\d+)?)\s*k\b/i, multiplier: () => 1000 },
    { re: /(?:₹|rs\.?|inr|budget(?:\s+(?:is|of|around|about|approx\.?|approximately|upto|up to|under|below))*)\s*(\d{1,3}(?:,\d{2,3})+|\d{4,})/i, multiplier: () => 1 },
    { re: /\b(\d{1,3}(?:,\d{2,3})+)\b/, multiplier: () => 1 },
  ];

  for (const { re, multiplier } of patterns) {
    const m = text.match(re);
    if (!m) continue;
    const raw = m[1].replace(/,/g, '');
    const amount = Math.round(Number(raw) * multiplier(m));
    if (!Number.isFinite(amount) || amount < 1000) continue;

    // Look at the words right after the amount to see if it is per person.
    const after = text.slice((m.index || 0) + m[0].length, (m.index || 0) + m[0].length + 25);
    return { amount, basis: perPersonRe.test(after) ? 'per_person' : 'total' };
  }
  return undefined;
}

export function extractTravelDetails(text: string, today: Date = new Date()): TravelLeadDetails {
  const travel: TravelLeadDetails = { special_requests: [] };
  const lower = text.toLowerCase();

  // Destination
  for (const d of DESTINATIONS) {
    if (d.pattern.test(text)) {
      travel.destination = d.name;
      break;
    }
  }

  // Origin city: "from Mumbai", "based in Pune", "travelling out of Delhi"
  for (const city of INDIAN_CITIES) {
    const re = new RegExp(`\\b(from|based in|out of|departing|leaving from|in)\\s+${city}\\b`, 'i');
    if (re.test(text)) {
      travel.origin_city = city === 'Bangalore' ? 'Bengaluru' : city === 'Gurgaon' ? 'Gurugram' : city;
      break;
    }
  }

  // Travellers
  const adultsMatch = text.match(new RegExp(`${NUM}\\s*adults?`, 'i'));
  const kidsMatch = text.match(new RegExp(`${NUM}\\s*(kids?|children|child)`, 'i'));
  if (adultsMatch) travel.adults = toNumber(adultsMatch[1]);
  if (kidsMatch) travel.children = toNumber(kidsMatch[1]);

  const groupMatch =
    text.match(new RegExp(`(?:family|group|team|party)\\s+of\\s+${NUM}`, 'i')) ||
    text.match(new RegExp(`${NUM}\\s*(people|persons|pax|travell?ers|members|of us|friends|guests)`, 'i')) ||
    text.match(new RegExp(`we\\s+are\\s+${NUM}\\b`, 'i'));
  if (groupMatch) travel.travelers_total = toNumber(groupMatch[1]);
  if (!travel.travelers_total && (travel.adults || travel.children)) {
    travel.travelers_total = (travel.adults || 0) + (travel.children || 0);
  }
  if (!travel.travelers_total && /\b(couple|my wife and i|my husband and i|honeymoon)\b/i.test(text)) {
    travel.travelers_total = 2;
  }

  // Trip type
  const tripTypes: Array<{ re: RegExp; type: TravelTripType }> = [
    { re: /honeymoon|just married|newly ?wed/i, type: 'honeymoon' },
    { re: /pilgrimage|yatra|darshan|char dham|temple/i, type: 'pilgrimage' },
    { re: /corporate|office|offsite|off-site|team outing|company trip/i, type: 'corporate' },
    { re: /family|kids|children|parents/i, type: 'family' },
    { re: /friends|bachelor|gang/i, type: 'friends' },
    { re: /\bsolo\b|alone|by myself/i, type: 'solo' },
    { re: /group tour|group of/i, type: 'group_tour' },
  ];
  for (const t of tripTypes) {
    if (t.re.test(text)) {
      travel.trip_type = t.type;
      break;
    }
  }

  // Travel month
  for (let i = 0; i < MONTHS.length; i++) {
    const m = MONTHS[i];
    const re = new RegExp(`\\b(${m}|${m.slice(0, 3)})\\b\\.?\\s*(20\\d{2})?`, 'i');
    const match = text.match(re);
    // Skip "may" used as a verb ("we may travel") unless followed by a year.
    if (match && !(m === 'May' && /\bmay\b/.test(text) && !match[2] && !/\bin may\b/i.test(text))) {
      let year = match[2] ? Number(match[2]) : today.getFullYear();
      if (!match[2] && i < today.getMonth()) year += 1;
      travel.travel_month = `${m} ${year}`;
      break;
    }
  }
  if (!travel.travel_month) {
    if (/next month/i.test(lower)) {
      const d = new Date(today.getFullYear(), today.getMonth() + 1, 1);
      travel.travel_month = `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
    } else if (/this month/i.test(lower)) {
      travel.travel_month = `${MONTHS[today.getMonth()]} ${today.getFullYear()}`;
    }
  }

  // Duration: "7 day trip", "6 nights", "5N/6D", "a week"
  const nd = text.match(/(\d+)\s*n\s*\/\s*(\d+)\s*d/i);
  const days = text.match(/(\d+)\s*-?\s*days?/i);
  const nights = text.match(/(\d+)\s*-?\s*nights?/i);
  if (nd) travel.duration_days = Number(nd[2]);
  else if (days) travel.duration_days = Number(days[1]);
  else if (nights) travel.duration_days = Number(nights[1]) + 1;
  else if (/\b(a|one) week\b/i.test(text)) travel.duration_days = 7;
  else if (/\b(two|2) weeks\b/i.test(text)) travel.duration_days = 14;

  // Budget
  const budget = parseBudgetInr(text);
  if (budget) {
    travel.budget_inr = budget.amount;
    travel.budget_basis = budget.basis;
  }

  // Special requests worth flagging to the agent
  const requests: Array<[RegExp, string]> = [
    [/visa/i, 'Needs visa help'],
    [/flight/i, 'Wants flights included'],
    [/veg(etarian)?|jain food/i, 'Vegetarian / Jain meals'],
    [/wheelchair|senior|elderly/i, 'Senior or accessibility needs'],
    [/private pool|pool villa/i, 'Wants a pool villa'],
    [/water villa/i, 'Wants a water villa'],
  ];
  for (const [re, label] of requests) {
    if (re.test(text)) travel.special_requests!.push(label);
  }

  return travel;
}

function extractName(text: string): string | undefined {
  const m = text.match(/(?:my name is|i am|i'm|this is)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/);
  return m ? m[1] : undefined;
}

function extractPhone(text: string): string | undefined {
  const m = text.match(/(\+?91[-.\s]?)?[6789]\d{9}/);
  return m ? m[0].replace(/\s+/g, '') : undefined;
}

export class RuleBasedTravelProvider extends MockAIProvider {
  constructor(private today: () => Date = () => new Date()) {
    super();
  }

  async extractLeadFields(text: string, language: string): Promise<LeadExtractionResult> {
    // The rule-based reader only understands English written in Latin script
    // (Hinglish like "Goa trip chahiye" still works). For Indian scripts, say so
    // plainly instead of guessing, so the owner sees why the lead was routed to them.
    if (/[ऀ-෿]/.test(text)) {
      return {
        missing_information: ['non_english_message'],
        recommended_action: 'escalate_to_owner',
        confidence: 0.3,
        intent: 'general_inquiry',
        sentiment: 'neutral',
        questions: [
          `Message is written in an Indian script (detected: ${language}). The rule-based reader only understands English; connect Claude (ANTHROPIC_API_KEY or a Claude Code login) to read multilingual enquiries.`,
        ],
        extraction_source: 'rules',
      };
    }

    if (isInjectionAttempt(text)) {
      return {
        missing_information: ['invalid_prompt_injection_attempt'],
        recommended_action: 'escalate_to_security',
        confidence: 0.2,
        intent: 'spam',
        sentiment: 'neutral',
        questions: ['Security alert: the message tries to override the assistant’s instructions.'],
        extraction_source: 'rules',
      };
    }

    if (/\b(refund|cancel(l?ation)?|complain|complaint|worst|cheated|money back)\b/i.test(text)) {
      return {
        missing_information: ['booking_reference'],
        recommended_action: 'escalate_to_owner',
        confidence: 0.7,
        intent: 'refund_request',
        sentiment: 'frustrated',
        questions: ['Customer is asking about a refund, cancellation or complaint.'],
        extraction_source: 'rules',
      };
    }

    const travel = extractTravelDetails(text, this.today());
    const isTravel =
      Boolean(travel.destination) ||
      /\b(trip|tour|holiday|vacation|package|honeymoon|travel|itinerary|visa|hotel|flight)\b/i.test(text);

    return {
      name: extractName(text),
      phone: extractPhone(text),
      intent: isTravel ? 'travel_inquiry' : 'general_inquiry',
      sentiment: /urgent|asap|immediately|this week/i.test(text) ? 'urgent' : 'positive',
      questions: [],
      missing_information: [],
      recommended_action: 'travel_expert_followup',
      confidence: isTravel ? 0.8 : 0.6,
      travel,
      extraction_source: 'rules',
    };
  }

  async draftFollowup(params: {
    lead: LeadExtractionResult;
    context: ProductContextItem[];
    language: string;
    businessName: string;
  }): Promise<{ draft_text: string; confidence: number }> {
    return { draft_text: buildTravelTemplateReply(params), confidence: 0.85 };
  }
}

const MISSING_LABELS: Record<string, string> = {
  destination: 'where you would like to go',
  travel_dates: 'your travel dates',
  number_of_travellers: 'how many people are travelling (adults and children)',
  budget: 'your approximate budget',
  trip_length: 'how many days you would like the trip to be',
  departure_city: 'which city you will be travelling from',
};

export function buildTravelTemplateReply(params: {
  lead: LeadExtractionResult;
  context: ProductContextItem[];
  businessName: string;
}): string {
  const { lead, context, businessName } = params;
  const travel = lead.travel || {};
  const firstName = lead.name ? lead.name.split(' ')[0] : '';
  const greeting = firstName ? `Hi ${firstName}!` : 'Hi!';

  const verified = context.filter((c) => c.verification_status === 'verified' && c.price > 0);
  const match = travel.destination
    ? verified.find((c) => c.name.toLowerCase().includes(travel.destination!.toLowerCase())) || verified[0]
    : undefined;

  const lines: string[] = [`${greeting} Thank you for reaching out to ${businessName}.`];

  if (match) {
    lines.push(
      `For ${travel.destination}, our ${match.name} starts at ₹${match.price.toLocaleString('en-IN')} per person. ${match.description}`
    );
    const perPerson = budgetPerPerson(travel);
    if (perPerson && perPerson < match.price * 0.7) {
      lines.push(
        `Your budget works out to about ₹${perPerson.toLocaleString('en-IN')} per person, which is below this package. We are happy to suggest a shorter itinerary or destinations that fit your budget better.`
      );
    }
  } else if (travel.destination) {
    lines.push(`We would love to plan your ${travel.destination} trip and put together options for you.`);
  } else {
    lines.push('We would love to help you plan your trip.');
  }

  const missing = (lead.missing_information || [])
    .filter((m) => MISSING_LABELS[m])
    .slice(0, 3)
    .map((m) => MISSING_LABELS[m]);
  if (missing.length > 0) {
    const list =
      missing.length === 1 ? missing[0] : `${missing.slice(0, -1).join(', ')} and ${missing[missing.length - 1]}`;
    lines.push(`To share the best options, could you tell us ${list}?`);
  }

  lines.push('Our travel expert will get back to you shortly with a detailed itinerary.');
  return lines.join('\n\n');
}
