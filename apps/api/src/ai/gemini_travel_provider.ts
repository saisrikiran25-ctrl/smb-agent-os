import {
  FollowupDraftResponseSchema,
  LeadExtractionResult,
  ProductContextItem,
  TravelExtractionResponseSchema,
} from '@smb/shared';
import { z } from 'zod';
import { AIProvider } from './provider';
import { PROMPT_REGISTRY } from './prompt_registry';
import { RuleBasedTravelProvider, isInjectionAttempt } from './travel_rules';
import { budgetPerPerson, missingTravelFields } from '../engine/travel_lead_scoring';

type FetchFn = typeof fetch;

export interface GeminiTravelProviderOptions {
  apiKey: string;
  model?: string;
  timeoutMs?: number;
  fetchImpl?: FetchFn;
  today?: () => Date;
}

/**
 * Travel lead provider backed by Google Gemini.
 *
 * - The model only reads the message and writes the draft.
 * - Scoring, escalation and the approval gate stay in code.
 * - Every response is validated with zod; on any error (no network, bad JSON,
 *   rate limit) it falls back to the rule-based provider and says so in
 *   `extraction_note`, so the workflow never stops.
 */
export class GeminiTravelProvider implements AIProvider {
  private readonly model: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: FetchFn;
  private readonly today: () => Date;
  private readonly fallback: RuleBasedTravelProvider;

  constructor(private readonly options: GeminiTravelProviderOptions) {
    this.model = options.model || 'gemini-2.5-flash';
    this.timeoutMs = options.timeoutMs ?? 20000;
    this.fetchImpl = options.fetchImpl || fetch;
    this.today = options.today || (() => new Date());
    this.fallback = new RuleBasedTravelProvider(this.today);
  }

  detectLanguage(text: string): Promise<string> {
    return this.fallback.detectLanguage(text);
  }

  async extractLeadFields(text: string, language: string): Promise<LeadExtractionResult> {
    // Deterministic injection check runs before the model ever sees the text.
    if (isInjectionAttempt(text)) {
      return this.fallback.extractLeadFields(text, language);
    }

    try {
      const prompt = PROMPT_REGISTRY.TRAVEL_LEAD_EXTRACTION_V1.template({
        text,
        language,
        today: this.today().toISOString().slice(0, 10),
      });
      const parsed = await this.callJson(prompt, TravelExtractionResponseSchema);

      const phone = text.match(/(\+?91[-.\s]?)?[6789]\d{9}/)?.[0]?.replace(/\s+/g, '');
      const result: LeadExtractionResult = {
        name: parsed.name,
        phone,
        intent: parsed.intent,
        sentiment: parsed.sentiment,
        questions: parsed.questions,
        confidence: parsed.confidence,
        missing_information: [],
        recommended_action:
          parsed.intent === 'refund_request' ? 'escalate_to_owner' : 'travel_expert_followup',
        travel: parsed.travel,
        extraction_source: 'gemini',
      };
      if (parsed.intent === 'spam') {
        result.missing_information = ['invalid_prompt_injection_attempt'];
        result.recommended_action = 'escalate_to_security';
      }
      return result;
    } catch (err: any) {
      const fallbackResult = await this.fallback.extractLeadFields(text, language);
      fallbackResult.extraction_note = `Gemini unavailable (${shortError(err)}); used rule-based extraction.`;
      return fallbackResult;
    }
  }

  async draftFollowup(params: {
    lead: LeadExtractionResult;
    context: ProductContextItem[];
    language: string;
    businessName: string;
  }): Promise<{ draft_text: string; confidence: number }> {
    const packages = params.context
      .filter((c) => c.verification_status === 'verified')
      .map((c) => ({
        name: c.name,
        price_per_person_inr: c.price,
        details: c.description,
      }));

    try {
      const prompt = PROMPT_REGISTRY.TRAVEL_FOLLOWUP_DRAFT_V1.template({
        lead: {
          name: params.lead.name,
          ...params.lead.travel,
          budget_per_person_inr: params.lead.travel ? budgetPerPerson(params.lead.travel) : undefined,
          questions: params.lead.questions,
        },
        packages,
        missing: params.lead.travel ? missingTravelFields(params.lead.travel) : [],
        language: params.language,
        businessName: params.businessName,
      });
      return await this.callJson(prompt, FollowupDraftResponseSchema);
    } catch {
      return this.fallback.draftFollowup(params);
    }
  }

  private async callJson<T extends z.ZodTypeAny>(prompt: string, schema: T): Promise<z.output<T>> {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      this.model
    )}:generateContent`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await this.fetchImpl(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': this.options.apiKey,
        },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.2, responseMimeType: 'application/json' },
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }

      const body: any = await res.json();
      const textOut: string | undefined = body?.candidates?.[0]?.content?.parts
        ?.map((p: any) => p.text || '')
        .join('');
      if (!textOut) throw new Error('empty response');

      const cleaned = textOut.replace(/^```(?:json)?\s*|\s*```$/g, '').trim();
      return schema.parse(JSON.parse(cleaned));
    } finally {
      clearTimeout(timer);
    }
  }
}

function shortError(err: any): string {
  if (err?.name === 'AbortError') return 'timed out';
  if (err instanceof z.ZodError) return 'response did not match the expected format';
  if (err instanceof SyntaxError) return 'response was not valid JSON';
  return String(err?.message || err).slice(0, 80);
}
