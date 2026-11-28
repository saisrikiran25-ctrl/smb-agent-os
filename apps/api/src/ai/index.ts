import { AIProvider, MockAIProvider } from './provider';
import { ClaudeTravelProvider } from './claude_travel_provider';
import { RuleBasedTravelProvider } from './travel_rules';
import {
  ClaudeApiJsonClient,
  ClaudeCodeJsonClient,
  ClaudeEffort,
  ClaudeJsonClient,
  isClaudeCodeAvailable,
} from './claude_clients';

export type BusinessVertical = 'travel' | 'agro';

/** Which business the demo runs as. Set BUSINESS_VERTICAL=agro for the original demo. */
export function getBusinessVertical(): BusinessVertical {
  return process.env.BUSINESS_VERTICAL === 'agro' ? 'agro' : 'travel';
}

const EFFORTS: ClaudeEffort[] = ['low', 'medium', 'high', 'xhigh', 'max'];

function claudeModel(): string {
  return process.env.CLAUDE_MODEL || 'claude-opus-5-5';
}

function claudeEffort(): ClaudeEffort {
  const e = process.env.CLAUDE_EFFORT as ClaudeEffort;
  // Reading an enquiry and writing a short reply is a simple task, so low effort keeps replies fast.
  return EFFORTS.includes(e) ? e : 'low';
}

let cachedClient: ClaudeJsonClient | null | undefined;

/**
 * Picks how to reach Claude, in this order:
 *   1. CLAUDE_BRAIN=rules            -> no model, rule-based reader only
 *   2. ANTHROPIC_API_KEY / AUTH_TOKEN -> Claude API through the official SDK
 *   3. `claude` installed and logged in -> Claude Code headless mode
 *   4. otherwise                       -> rule-based reader
 * CLAUDE_BRAIN=api or CLAUDE_BRAIN=claude-code forces one of the Claude paths.
 */
export function getClaudeClient(): ClaudeJsonClient | null {
  if (cachedClient !== undefined) return cachedClient;
  const mode = (process.env.CLAUDE_BRAIN || 'auto').toLowerCase();
  const hasApiCredentials = Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);

  if (mode === 'rules') {
    cachedClient = null;
  } else if (mode === 'api' || (mode === 'auto' && hasApiCredentials)) {
    cachedClient = new ClaudeApiJsonClient(claudeModel(), claudeEffort());
  } else if (mode === 'claude-code' || (mode === 'auto' && isClaudeCodeAvailable())) {
    cachedClient = new ClaudeCodeJsonClient(claudeModel(), claudeEffort());
  } else {
    cachedClient = null;
  }
  return cachedClient;
}

/** Human-readable description of the active AI engine, shown in the UI. */
export function describeAIEngine(): { vertical: BusinessVertical; engine: string; model?: string; via?: string } {
  const vertical = getBusinessVertical();
  if (vertical === 'agro') return { vertical, engine: 'rules (original demo)' };
  const client = getClaudeClient();
  if (client) return { vertical, engine: 'claude', model: client.model, via: client.via };
  return { vertical, engine: 'rules (Claude not connected)' };
}

export function createAIProvider(): AIProvider {
  if (getBusinessVertical() === 'agro') return new MockAIProvider();
  const client = getClaudeClient();
  return client ? new ClaudeTravelProvider({ client }) : new RuleBasedTravelProvider();
}
