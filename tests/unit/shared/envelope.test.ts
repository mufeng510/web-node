import { fail, isApiResult, ok, unwrap } from '@shared/envelope';
import { describe, expect, it } from 'vitest';

describe('shared API envelope', () => {
  it('ok() 产出判别联合的成功分支，data 必填', () => {
    const result = ok({ id: '1' });
    expect(result).toEqual({ success: true, data: { id: '1' } });
    expect(isApiResult(result)).toBe(true);
    expect(unwrap(result)).toEqual({ id: '1' });
  });

  it('fail() 产出失败分支且不携带 data', () => {
    const result = fail({ code: 'BAD', message: 'something failed' });
    expect(result).toEqual({ success: false, error: { code: 'BAD', message: 'something failed' } });
    expect('data' in result).toBe(false);
    expect(() => unwrap(result)).toThrow('something failed');
  });

  it('isApiResult 只认带 success 字段的包络', () => {
    expect(isApiResult(null)).toBe(false);
    expect(isApiResult({ status: 'healthy' })).toBe(false);
    expect(isApiResult({ success: false })).toBe(true);
  });
});
