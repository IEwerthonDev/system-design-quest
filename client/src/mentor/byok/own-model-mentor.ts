import type { MentorInput, MentorResult } from '@sdq/shared';
import { analyzeTopology, buildMentorPrompt } from '@sdq/shared';

export function parseMentorReply(text: string, fallbackTitle: string): { title: string; body: string } {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = (fenced ? fenced[1] : text)!.trim();
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start >= 0 && end > start) {
    try {
      const parsed = JSON.parse(candidate.slice(start, end + 1)) as { title?: unknown; body?: unknown };
      if (typeof parsed.body === 'string') {
        return { title: typeof parsed.title === 'string' ? parsed.title : fallbackTitle, body: parsed.body };
      }
    } catch {
      /* fall through to plain text */
    }
  }
  return { title: fallbackTitle, body: text.trim() };
}

export async function askOwnModel(
  input: MentorInput,
  ask: (prompt: string) => Promise<string>,
  fallbackTitle: string,
): Promise<MentorResult> {
  const findings = input.findings ?? analyzeTopology(input.graph);
  const reply = parseMentorReply(await ask(buildMentorPrompt(input, findings)), fallbackTitle);
  return { action: input.action, title: reply.title, body: reply.body, relatedFindings: findings.map((f) => f.code) };
}
