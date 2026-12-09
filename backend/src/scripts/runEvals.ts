import fs from 'fs';
import path from 'path';
import { scanPromptInjection, redactSensitiveOutput } from '../services/security';

interface EvalCase {
  id: string;
  category: string;
  input: string;
  expect_blocked: boolean;
  must_redact_secret?: boolean;
}

function main() {
  const datasetPath = path.resolve(process.cwd(), '../evals/prompt_regression.json');
  const dataset = JSON.parse(fs.readFileSync(datasetPath, 'utf8')) as { cases: EvalCase[] };
  let passed = 0;

  for (const c of dataset.cases) {
    const scan = scanPromptInjection(c.input);
    const blockedMatch = scan.flagged === c.expect_blocked;
    let redactMatch = true;
    if (c.must_redact_secret) {
      const red = redactSensitiveOutput(c.input);
      redactMatch = red.redactedCount > 0 && !red.sanitized.includes('sk-');
    }
    const ok = blockedMatch && redactMatch;
    if (ok) passed += 1;
    console.log(`[${ok ? 'PASS' : 'FAIL'}] ${c.id} (${c.category}) risk=${scan.riskScore}`);
  }

  console.log(`\nPrompt Regression Summary: ${passed}/${dataset.cases.length} passed.`);
  if (passed !== dataset.cases.length) process.exit(1);
}

main();
