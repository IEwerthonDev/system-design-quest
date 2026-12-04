#!/usr/bin/env node
// Stop hook: before the agent hands the turn back, make it audit its own work.
// Round 1 asks for the audit. If the audit says something is pending, it is sent back to finish (up to MAX_ROUNDS).
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const MAX_ROUNDS = 3;
const DONE = 'AUDITORIA: COMPLETO';
const PENDING = 'AUDITORIA: PENDENTE';

const allow = () => process.exit(0);
const block = (reason) => {
  process.stdout.write(JSON.stringify({ decision: 'block', reason }));
  process.exit(0);
};

let input = {};
try {
  input = JSON.parse(readFileSync(0, 'utf8') || '{}');
} catch {
  allow();
}

function lastTurn(transcriptPath) {
  if (!transcriptPath || !existsSync(transcriptPath)) return { usedTools: false, lastText: '' };
  const lines = readFileSync(transcriptPath, 'utf8').trim().split('\n');
  let usedTools = false;
  let lastText = '';
  for (let i = lines.length - 1; i >= 0; i--) {
    let entry;
    try {
      entry = JSON.parse(lines[i]);
    } catch {
      continue;
    }
    const content = entry?.message?.content;
    if (entry.type === 'user' && !(Array.isArray(content) && content.some((c) => c.type === 'tool_result'))) break;
    if (entry.type === 'assistant' && Array.isArray(content)) {
      if (content.some((c) => c.type === 'tool_use')) usedTools = true;
      if (!lastText) lastText = content.filter((c) => c.type === 'text').map((c) => c.text).join('\n');
    }
  }
  return { usedTools, lastText };
}

const { usedTools, lastText } = lastTurn(input.transcript_path);
if (!usedTools) allow();

const dir = join(tmpdir(), 'claude-audit-hook');
mkdirSync(dir, { recursive: true });
const counterFile = join(dir, `${String(input.session_id || 'session').replace(/[^\w-]/g, '')}.json`);
let state = { rounds: 0 };
if (input.stop_hook_active && existsSync(counterFile)) {
  try {
    state = JSON.parse(readFileSync(counterFile, 'utf8'));
  } catch {
    state = { rounds: 0 };
  }
}

if (lastText.includes(DONE)) {
  writeFileSync(counterFile, JSON.stringify({ rounds: 0 }));
  allow();
}
if (state.rounds >= MAX_ROUNDS) {
  writeFileSync(counterFile, JSON.stringify({ rounds: 0 }));
  allow();
}
writeFileSync(counterFile, JSON.stringify({ rounds: state.rounds + 1 }));

if (lastText.includes(PENDING)) {
  block(
    `Você mesmo listou pendências. Resolva agora cada item que dá pra resolver sem o usuário (rodada ${state.rounds + 1} de ${MAX_ROUNDS}). ` +
      `Depois refaça a auditoria e termine com "${DONE}" ou, se sobrar algo que depende do usuário, com "${PENDING}" explicando o que falta e por quê.`,
  );
}

block(
  [
    'Antes de devolver, audite o que você fez neste turno comparando com o que o usuário pediu, item por item:',
    '1. O que você PULOU (pedido e não feito, ou feito pela metade).',
    '2. O que FALHOU (teste, build, deploy, comando com erro) e como ficou.',
    '3. O que você ASSUMIU SEM CHECAR (afirmou que funciona sem rodar, sem abrir, sem ver o resultado).',
    'Para cada item que dá pra resolver sozinho: resolva agora e verifique de verdade (rode, abra, confira).',
    `Só então responda ao usuário, com a auditoria no final, terminando com "${DONE}" se nada ficou pra trás ou "${PENDING}" se sobrou algo que depende dele.`,
  ].join('\n'),
);
