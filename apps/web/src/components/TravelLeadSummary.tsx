import React, { useState } from 'react';
import { Flame, Thermometer, Snowflake, MapPin, ChevronDown, ChevronUp, Cpu } from 'lucide-react';

const TIER_STYLE: Record<string, { label: string; cls: string; Icon: React.FC<any> }> = {
  hot: { label: 'HOT', cls: 'bg-rose-500/15 text-rose-300 border-rose-500/40', Icon: Flame },
  warm: { label: 'WARM', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/40', Icon: Thermometer },
  cold: { label: 'COLD', cls: 'bg-sky-500/15 text-sky-300 border-sky-500/40', Icon: Snowflake },
};

const MISSING_LABEL: Record<string, string> = {
  destination: 'Destination',
  travel_dates: 'Travel dates',
  number_of_travellers: 'Number of travellers',
  budget: 'Budget',
  trip_length: 'Trip length',
  departure_city: 'Departure city',
};

const TRIP_LABEL: Record<string, string> = {
  family: 'Family',
  honeymoon: 'Honeymoon',
  friends: 'Friends',
  solo: 'Solo',
  corporate: 'Corporate',
  group_tour: 'Group tour',
  pilgrimage: 'Pilgrimage',
  other: 'Other',
};

export function parseMaybeJson(value: any): any {
  if (typeof value !== 'string') return value || {};
  try {
    return JSON.parse(value);
  } catch {
    return {};
  }
}

function travellers(t: any): string | undefined {
  const total = t.travelers_total || (t.adults || 0) + (t.children || 0);
  if (!total) return undefined;
  if (t.adults || t.children) {
    const parts = [];
    if (t.adults) parts.push(`${t.adults} adult${t.adults > 1 ? 's' : ''}`);
    if (t.children) parts.push(`${t.children} child${t.children > 1 ? 'ren' : ''}`);
    return `${total} (${parts.join(', ')})`;
  }
  return String(total);
}

function budget(t: any): string | undefined {
  if (!t.budget_inr) return undefined;
  return `₹${Number(t.budget_inr).toLocaleString('en-IN')}${t.budget_basis === 'per_person' ? ' per person' : ' total'}`;
}

export const ScoreBadge: React.FC<{ score?: any }> = ({ score }) => {
  if (!score) return null;
  const style = TIER_STYLE[score.tier] || TIER_STYLE.cold;
  const Icon = style.Icon;
  return (
    <span className={`inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-lg border text-xs font-bold ${style.cls}`}>
      <Icon className="w-3.5 h-3.5" />
      <span>
        {style.label} · {score.score}/100
      </span>
    </span>
  );
};

export const TravelLeadSummary: React.FC<{ lead: any; compact?: boolean }> = ({ lead, compact }) => {
  const [showReasons, setShowReasons] = useState(!compact);
  const t = lead?.travel || {};
  const score = lead?.lead_score;

  const rows: Array<[string, string | undefined]> = [
    ['Customer', lead?.name],
    ['Destination', t.destination],
    ['From', t.origin_city],
    ['When', t.travel_start_date || t.travel_month],
    ['Trip length', t.duration_days ? `${t.duration_days} days` : undefined],
    ['Travellers', travellers(t)],
    ['Trip type', t.trip_type ? TRIP_LABEL[t.trip_type] || t.trip_type : undefined],
    ['Budget', budget(t)],
  ];

  const missing: string[] = (lead?.missing_information || []).filter((m: string) => MISSING_LABEL[m]);
  const requests: string[] = t.special_requests || [];

  return (
    <div className="space-y-3 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <ScoreBadge score={score} />
        {lead?.extraction_source && (
          <span className="inline-flex items-center space-x-1 px-2 py-1 rounded-lg bg-slate-900 border border-slate-800 text-[11px] text-slate-400">
            <Cpu className="w-3 h-3" />
            <span>Read by {lead.extraction_source === 'claude' ? 'Claude' : 'rule-based fallback'}</span>
          </span>
        )}
      </div>

      {lead?.extraction_note && lead?.extraction_source !== 'claude' && (
        <p className="text-[11px] text-amber-300/90 bg-amber-500/10 border border-amber-500/20 rounded-lg px-2.5 py-1.5">
          {lead.extraction_note}
        </p>
      )}

      <div className="grid grid-cols-2 gap-x-4 gap-y-1.5">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between py-1 border-b border-slate-900">
            <span className="text-slate-400">{label}</span>
            <span className={`font-medium text-right ${value ? 'text-slate-200' : 'text-slate-600'}`}>
              {value || '—'}
            </span>
          </div>
        ))}
      </div>

      {requests.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {requests.map((r) => (
            <span key={r} className="px-2 py-0.5 rounded-md bg-indigo-500/10 border border-indigo-500/30 text-indigo-200 text-[11px]">
              {r}
            </span>
          ))}
        </div>
      )}

      {missing.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-slate-400">Still needed:</span>
          {missing.map((m) => (
            <span key={m} className="px-2 py-0.5 rounded-md bg-slate-900 border border-slate-800 text-slate-300 text-[11px]">
              {MISSING_LABEL[m]}
            </span>
          ))}
        </div>
      )}

      {score && (
        <div className="bg-slate-950/60 rounded-lg border border-slate-800 p-2.5 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-slate-300 font-semibold flex items-center space-x-1.5">
              <MapPin className="w-3.5 h-3.5 text-indigo-400" />
              <span>Next step: {score.next_best_action}</span>
            </span>
            <button
              type="button"
              onClick={() => setShowReasons((s) => !s)}
              className="text-[11px] text-slate-400 hover:text-slate-200 flex items-center space-x-0.5"
            >
              <span>Why this score</span>
              {showReasons ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            </button>
          </div>
          {showReasons && (
            <ul className="space-y-0.5 font-mono text-[11px] text-slate-400">
              {score.reasons.map((r: string) => (
                <li key={r} className={r.startsWith('-') ? 'text-rose-300' : r.startsWith('+0') ? 'text-slate-500' : 'text-emerald-300'}>
                  {r}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
};
