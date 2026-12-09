import {
  decryptSecret,
  encryptSecret,
  generateScopedApiKey,
  hashPassword,
  maskSecret,
  verifyPassword,
} from '../../src/services/crypto';

describe('Crypto & Secret Protection', () => {
  it('encrypts and decrypts provider API keys via AES-256-GCM', () => {
    const secret = 'sk-proj-test-secret-1234567890';
    const enc = encryptSecret(secret);
    expect(enc.ciphertext).not.toContain('sk-proj');
    const dec = decryptSecret(enc.ciphertext, enc.iv, enc.tag);
    expect(dec).toBe(secret);
  });

  it('rejects tampered ciphertext/auth-tag', () => {
    const enc = encryptSecret('sk-secret-key-999');
    expect(() => decryptSecret(enc.ciphertext, enc.iv, 'AAAAAAAAAAAAAAAAAAAAAA==')).toThrow();
  });

  it('hashes and verifies passwords accurately', async () => {
    const hash = await hashPassword('AgentSphere#2026!');
    expect(await verifyPassword('AgentSphere#2026!', hash)).toBe(true);
    expect(await verifyPassword('WrongPassword!', hash)).toBe(false);
  });

  it('generates prefixed scoped API keys and masks secrets', () => {
    const k = generateScopedApiKey();
    expect(k.rawKey.startsWith('ask_live_')).toBe(true);
    expect(k.hash).toHaveLength(64);
    expect(maskSecret('sk-abcdef123456')).toBe('sk-a••••3456');
  });
});
