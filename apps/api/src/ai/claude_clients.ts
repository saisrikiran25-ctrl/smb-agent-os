import Anthropic from '@anthropic-ai/sdk';
import { spawn, spawnSync } from 'node:child_process';

/**
 * Two ways to reach Claude for one JSON answer:
 *
 * - ClaudeApiJsonClient: the official Anthropic SDK (needs ANTHROPIC_API_KEY or
 *   ANTHROPIC_AUTH_TOKEN). Use this for any real deployment.
 * - ClaudeCodeJsonClient: Claude Code in headless mode (`claude -p`), which uses
 *   the Claude login already on this machine. Handy for local demos, no key needed.
 *
 * Both return parsed JSON that matches the given JSON Schema; the caller still
 * validates it with zod before using it.
 */
export interface ClaudeJsonRequest {
  system: string;
  prompt: string;
  schema: Record<string, unknown>;
}

export interface ClaudeJsonClient {
  /** Shown in the UI, e.g. "Claude API" or "Claude Code". */
  readonly via: string;
  readonly model: string;
  completeJson(request: ClaudeJsonRequest): Promise<unknown>;
}

export type ClaudeEffort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';

export class ClaudeApiJsonClient implements ClaudeJsonClient {
  readonly via = 'Claude API';
  private readonly client: Anthropic;

  constructor(
    readonly model: string,
    private readonly effort: ClaudeEffort,
    client?: Anthropic
  ) {
    this.client = client || new Anthropic();
  }

  async completeJson({ system, prompt, schema }: ClaudeJsonRequest): Promise<unknown> {
    const response = await this.client.beta.messages.create({
      model: this.model,
      max_tokens: 16000,
      // If a safety classifier declines, the API retries on a fallback model in the same call.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system,
      messages: [{ role: 'user', content: prompt }],
      output_config: {
        effort: this.effort,
        format: { type: 'json_schema', schema },
      },
    });

    if (response.stop_reason === 'refusal') {
      throw new Error('Claude declined this request');
    }
    if (response.stop_reason === 'max_tokens') {
      throw new Error('Claude response was cut off');
    }
    const text = response.content
      .map((block) => (block.type === 'text' ? block.text : ''))
      .join('');
    return JSON.parse(text);
  }
}

export class ClaudeCodeJsonClient implements ClaudeJsonClient {
  readonly via = 'Claude Code';

  constructor(
    readonly model: string,
    private readonly effort: ClaudeEffort,
    private readonly command = process.env.CLAUDE_CODE_PATH || 'claude',
    private readonly timeoutMs = 90000
  ) {}

  completeJson({ system, prompt, schema }: ClaudeJsonRequest): Promise<unknown> {
    const args = [
      '-p',
      '--output-format', 'json',
      '--json-schema', JSON.stringify(schema),
      // A pure text task: no tools, no MCP servers, nothing saved to session history.
      '--tools', '',
      '--strict-mcp-config',
      '--no-session-persistence',
      '--model', this.model,
      '--effort', this.effort,
      '--system-prompt', system,
    ];

    return new Promise((resolve, reject) => {
      const child = spawn(this.command, args, { stdio: ['pipe', 'pipe', 'pipe'], shell: false });
      let stdout = '';
      let stderr = '';
      const timer = setTimeout(() => {
        child.kill();
        reject(new Error('Claude Code timed out'));
      }, this.timeoutMs);

      child.stdout.on('data', (d) => (stdout += d));
      child.stderr.on('data', (d) => (stderr += d));
      child.on('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
      child.on('close', (code) => {
        clearTimeout(timer);
        try {
          const out = JSON.parse(stdout);
          if (out.is_error || code !== 0) {
            reject(new Error(`Claude Code error: ${String(out.result || stderr || code).slice(0, 120)}`));
            return;
          }
          resolve(out.structured_output ?? JSON.parse(out.result));
        } catch {
          reject(new Error(`Claude Code returned unreadable output: ${(stderr || stdout).slice(0, 120)}`));
        }
      });

      // The untrusted customer message goes in through stdin, never as a command-line argument.
      child.stdin.end(prompt);
    });
  }
}

/** True if the `claude` command is installed and answers. Checked once at startup. */
export function isClaudeCodeAvailable(command = process.env.CLAUDE_CODE_PATH || 'claude'): boolean {
  try {
    const res = spawnSync(command, ['--version'], { encoding: 'utf8', timeout: 15000, shell: false });
    return res.status === 0 && /claude code/i.test(res.stdout || '');
  } catch {
    return false;
  }
}
