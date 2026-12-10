import { describe, expect, it } from 'vitest';
import { normalizeWorkId } from '../src/app/selectWork';

describe('work id in the URL', () => {
  it('normalises short numeric ids', () => {
    expect(normalizeWorkId('0002')).toBe('0002');
    expect(normalizeWorkId('3')).toBe('0003');
    expect(normalizeWorkId(' 12 ')).toBe('0012');
  });

  it('rejects malformed ids so the selector is shown instead', () => {
    for (const q of [null, 'abc', '', '00001', '-1', '<script>']) expect(normalizeWorkId(q)).toBeNull();
  });
});
