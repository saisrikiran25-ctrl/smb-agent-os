import { AIProvider, MockAIProvider } from './provider';
import { GeminiTravelProvider } from './gemini_travel_provider';
import { RuleBasedTravelProvider } from './travel_rules';

export type BusinessVertical = 'travel' | 'agro';

/** Which business the demo runs as. Set BUSINESS_VERTICAL=agro for the original demo. */
export function getBusinessVertical(): BusinessVertical {
  return process.env.BUSINESS_VERTICAL === 'agro' ? 'agro' : 'travel';
}

/** Human-readable description of the active AI engine, shown in the UI. */
export function describeAIEngine(): { vertical: BusinessVertical; engine: string; model?: string } {
  const vertical = getBusinessVertical();
  if (vertical === 'agro') return { vertical, engine: 'rules (original demo)' };
  if (process.env.GEMINI_API_KEY) {
    return { vertical, engine: 'gemini', model: process.env.GEMINI_MODEL || 'gemini-2.5-flash' };
  }
  return { vertical, engine: 'rules (no GEMINI_API_KEY set)' };
}

export function createAIProvider(): AIProvider {
  if (getBusinessVertical() === 'agro') return new MockAIProvider();
  const apiKey = process.env.GEMINI_API_KEY;
  if (apiKey) {
    return new GeminiTravelProvider({ apiKey, model: process.env.GEMINI_MODEL });
  }
  return new RuleBasedTravelProvider();
}
