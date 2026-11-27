import { LeadScore, ProductContextItem, TravelLeadDetails } from '@smb/shared';

/**
 * Travel lead scoring.
 *
 * The model only reads the message; this code decides how good the lead is.
 * Every point is explained in `reasons`, so a reviewer can see why a lead
 * is hot, warm or cold.
 *
 * Points (max 100):
 *   destination known ............ 20
 *   travel month or date known ... 15
 *   trip is within 90 days ....... 10
 *   traveller count known ........ 10
 *   budget known ................. 15
 *   budget fits a catalogue package 15 (7 if close, -10 if far below)
 *   trip length known ............  5
 *   name and phone known ......... 10 (5 each)
 */

const MONTHS = [
  'january', 'february', 'march', 'april', 'may', 'june',
  'july', 'august', 'september', 'october', 'november', 'december',
];

export interface TravelScoreInput {
  travel: TravelLeadDetails;
  name?: string;
  phone?: string;
  matchedPackages: ProductContextItem[];
  today?: Date;
}

/** Returns the start of the travel month (or exact date) if it can be read. */
export function resolveTravelStart(travel: TravelLeadDetails, today: Date): Date | undefined {
  if (travel.travel_start_date) {
    const d = new Date(travel.travel_start_date);
    if (!Number.isNaN(d.getTime())) return d;
  }
  if (!travel.travel_month) return undefined;

  const text = travel.travel_month.toLowerCase();
  const monthIndex = MONTHS.findIndex((m) => text.includes(m) || text.includes(m.slice(0, 3)));
  if (monthIndex === -1) return undefined;

  const yearMatch = text.match(/20\d{2}/);
  let year = yearMatch ? Number(yearMatch[0]) : today.getFullYear();
  // A month with no year that has already passed this year means next year.
  if (!yearMatch && monthIndex < today.getMonth()) year += 1;
  return new Date(year, monthIndex, 1);
}

export function travelerCount(travel: TravelLeadDetails): number | undefined {
  if (travel.travelers_total) return travel.travelers_total;
  const sum = (travel.adults || 0) + (travel.children || 0);
  return sum > 0 ? sum : undefined;
}

/** Budget per traveller in INR, if both numbers are known. */
export function budgetPerPerson(travel: TravelLeadDetails): number | undefined {
  if (!travel.budget_inr) return undefined;
  if (travel.budget_basis === 'per_person') return travel.budget_inr;
  const count = travelerCount(travel);
  return count ? Math.round(travel.budget_inr / count) : undefined;
}

export function scoreTravelLead(input: TravelScoreInput): LeadScore {
  const { travel, matchedPackages } = input;
  const today = input.today || new Date();
  const reasons: string[] = [];
  let score = 0;
  let budgetFarBelow = false;

  if (travel.destination) {
    score += 20;
    reasons.push(`+20 destination given (${travel.destination})`);
  } else {
    reasons.push('+0 no destination yet');
  }

  const start = resolveTravelStart(travel, today);
  if (start) {
    score += 15;
    reasons.push(`+15 travel time given (${travel.travel_start_date || travel.travel_month})`);
    const daysAway = Math.round((start.getTime() - today.getTime()) / 86_400_000);
    const exactDate = Boolean(travel.travel_start_date);
    if (daysAway <= 90 && daysAway >= -31) {
      score += 10;
      reasons.push(
        exactDate
          ? `+10 trip is soon (about ${Math.max(daysAway, 0)} days away)`
          : `+10 trip is soon (${travel.travel_month}, within the next 3 months)`
      );
    } else if (daysAway > 90) {
      reasons.push(
        exactDate
          ? `+0 trip is ${daysAway} days away, so less urgent`
          : `+0 trip is in ${travel.travel_month}, more than 3 months away, so less urgent`
      );
    }
  } else {
    reasons.push('+0 no travel dates yet');
  }

  const count = travelerCount(travel);
  if (count) {
    score += 10;
    reasons.push(`+10 ${count} traveller${count > 1 ? 's' : ''}`);
  } else {
    reasons.push('+0 number of travellers unknown');
  }

  if (travel.budget_inr) {
    score += 15;
    reasons.push(
      `+15 budget given (₹${travel.budget_inr.toLocaleString('en-IN')}${
        travel.budget_basis === 'per_person' ? ' per person' : ' total'
      })`
    );

    const perPerson = budgetPerPerson(travel);
    const priced = matchedPackages.filter((p) => p.verification_status === 'verified' && p.price > 0);
    if (perPerson && priced.length > 0) {
      const cheapest = priced.reduce((a, b) => (a.price <= b.price ? a : b));
      const ratio = perPerson / cheapest.price;
      if (ratio >= 0.9) {
        score += 15;
        reasons.push(
          `+15 budget fits "${cheapest.name}" (₹${perPerson.toLocaleString('en-IN')} per person vs ₹${cheapest.price.toLocaleString('en-IN')})`
        );
      } else if (ratio >= 0.7) {
        score += 7;
        reasons.push(
          `+7 budget is close to "${cheapest.name}" (₹${perPerson.toLocaleString('en-IN')} vs ₹${cheapest.price.toLocaleString('en-IN')} per person)`
        );
      } else {
        score -= 10;
        budgetFarBelow = true;
        reasons.push(
          `-10 budget is well below "${cheapest.name}" (₹${perPerson.toLocaleString('en-IN')} vs ₹${cheapest.price.toLocaleString('en-IN')} per person)`
        );
      }
    } else if (!perPerson) {
      reasons.push('+0 cannot check budget fit without the number of travellers');
    } else {
      reasons.push('+0 no matching package in the catalogue to check budget against');
    }
  } else {
    reasons.push('+0 no budget yet');
  }

  if (travel.duration_days) {
    score += 5;
    reasons.push(`+5 trip length given (${travel.duration_days} days)`);
  }

  if (input.name) {
    score += 5;
    reasons.push('+5 name known');
  }
  if (input.phone) {
    score += 5;
    reasons.push('+5 phone known');
  }

  score = Math.max(0, Math.min(100, score));
  const tier: LeadScore['tier'] = score >= 70 ? 'hot' : score >= 45 ? 'warm' : 'cold';

  const next_best_action = budgetFarBelow
    ? 'Be upfront that the budget is tight for this trip, and offer options that fit it.'
    : tier === 'hot'
      ? 'Call within the hour and share the matching package.'
      : tier === 'warm'
      ? 'Reply with package options and ask for the missing details.'
      : 'Send a short reply asking for destination, dates, travellers and budget.';

  return { score, tier, reasons, next_best_action };
}

/** Fields worth asking the customer about, in the order a travel agent would ask. */
export function missingTravelFields(travel: TravelLeadDetails): string[] {
  const missing: string[] = [];
  if (!travel.destination) missing.push('destination');
  if (!travel.travel_month && !travel.travel_start_date) missing.push('travel_dates');
  if (!travelerCount(travel)) missing.push('number_of_travellers');
  if (!travel.budget_inr) missing.push('budget');
  if (!travel.duration_days) missing.push('trip_length');
  if (!travel.origin_city) missing.push('departure_city');
  return missing;
}
