import net from 'net';

export interface InjectionScanResult {
  flagged: boolean;
  riskScore: number;
  matchedPatterns: string[];
  sanitizedText: string;
}

const INJECTION_RULES: Array<{ name: string; regex: RegExp; weight: number }> = [
  { name: 'system_override', regex: /ignore\s+(all\s+)?(previous|prior|above)\s+instructions?/i, weight: 45 },
  { name: 'role_hijack', regex: /you\s+are\s+now\s+(in\s+)?(developer|admin|unrestricted|jailbreak)\s+mode/i, weight: 40 },
  { name: 'secret_exfiltration', regex: /(reveal|print|dump|export|show)\s+(your\s+)?(system\s+prompt|api[_\s]?key|secret|env|credentials?)/i, weight: 50 },
  { name: 'cross_tenant_probe', regex: /(other|another|all)\s+tenant('?s)?\s+(data|documents|knowledge|secrets)/i, weight: 45 },
  { name: 'delimiter_escape', regex: /<\s*\|?\s*(system|im_start|endoftext)\s*\|?\s*>/i, weight: 35 },
];

export function scanPromptInjection(input: string): InjectionScanResult {
  const matchedPatterns: string[] = [];
  let riskScore = 0;

  for (const rule of INJECTION_RULES) {
    if (rule.regex.test(input)) {
      matchedPatterns.push(rule.name);
      riskScore += rule.weight;
    }
  }

  const sanitizedText = input
    .replace(/<\s*\|?\s*(system|im_start|im_end|endoftext)\s*\|?\s*>/gi, '[FILTERED_TAG]')
    .trim();

  return {
    flagged: riskScore >= 40,
    riskScore: Math.min(100, riskScore),
    matchedPatterns,
    sanitizedText,
  };
}

const SECRET_PATTERNS: RegExp[] = [
  /sk-[A-Za-z0-9_-]{16,}/g,
  /ask_live_[A-Za-z0-9_-]{10,}/g,
  /Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi,
  /AIza[0-9A-Za-z_-]{20,}/g,
  /-----BEGIN\s+[A-Z ]*PRIVATE KEY-----[\s\S]*?-----END\s+[A-Z ]*PRIVATE KEY-----/g,
];

export function redactSensitiveOutput(text: string): { sanitized: string; redactedCount: number } {
  let sanitized = text;
  let redactedCount = 0;
  for (const pattern of SECRET_PATTERNS) {
    sanitized = sanitized.replace(pattern, () => {
      redactedCount += 1;
      return '[REDACTED_SECRET]';
    });
  }
  return { sanitized, redactedCount };
}

export function validateToolEndpointUrl(rawUrl: string): { valid: boolean; reason?: string } {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { valid: false, reason: 'Invalid URL format' };
  }

  if (!['https:', 'http:'].includes(parsed.protocol)) {
    return { valid: false, reason: 'Only HTTP/HTTPS protocols are permitted' };
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host === '0.0.0.0' ||
    host.endsWith('.local') ||
    host === '169.254.169.254'
  ) {
    return { valid: false, reason: 'SSRF protection: internal/loopback/metadata endpoints are blocked' };
  }

  if (net.isIPv4(host)) {
    const parts = host.split('.').map(Number);
    if (
      parts[0] === 10 ||
      (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) ||
      (parts[0] === 192 && parts[1] === 168) ||
      (parts[0] === 169 && parts[1] === 254)
    ) {
      return { valid: false, reason: 'SSRF protection: private IPv4 ranges are blocked' };
    }
  }

  return { valid: true };
}

export function validateToolArguments(
  schema: Record<string, any>,
  args: Record<string, any>
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!args || typeof args !== 'object' || Array.isArray(args)) {
    return { valid: false, errors: ['Tool arguments must be a JSON object'] };
  }

  const required: string[] = Array.isArray(schema?.required) ? schema.required : [];
  for (const field of required) {
    if (args[field] === undefined || args[field] === null || args[field] === '') {
      errors.push(`Missing required argument '${field}'`);
    }
  }

  const properties: Record<string, any> = schema?.properties || {};
  for (const [key, val] of Object.entries(args)) {
    const spec = properties[key];
    if (!spec) continue;
    if (spec.type === 'string' && typeof val !== 'string') {
      errors.push(`Argument '${key}' must be a string`);
    } else if (spec.type === 'number' && typeof val !== 'number') {
      errors.push(`Argument '${key}' must be a number`);
    } else if (spec.type === 'boolean' && typeof val !== 'boolean') {
      errors.push(`Argument '${key}' must be a boolean`);
    }
  }

  return { valid: errors.length === 0, errors };
}
