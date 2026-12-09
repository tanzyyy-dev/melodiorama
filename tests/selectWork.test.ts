import { describe, expect, it } from 'vitest';
import { normalizeWorkId, selectWork, urlWithWorkId } from '../src/app/selectWork';

const ids = ['0001', '0002', '0003'];

describe('work selection', () => {
  it('honours a valid id', () => {
    expect(selectWork('?id=0002', ids)).toEqual({ id: '0002', reason: 'param' });
  });

  it('normalises short numeric ids', () => {
    expect(selectWork('?id=3', ids)).toEqual({ id: '0003', reason: 'param' });
    expect(normalizeWorkId(' 12 ')).toBe('0012');
  });

  it('picks randomly when no id is given', () => {
    expect(selectWork('', ids, () => 0)).toEqual({ id: '0001', reason: 'random' });
    expect(selectWork('', ids, () => 0.999)).toEqual({ id: '0003', reason: 'random' });
    expect(selectWork('?seed=5', ids, () => 0.5)).toEqual({ id: '0002', reason: 'random' });
  });

  it('falls back to a random work for unknown or malformed ids', () => {
    for (const q of ['?id=9999', '?id=abc', '?id=', '?id=00001', '?id=-1', '?id=%3Cscript%3E']) {
      const s = selectWork(q, ids, () => 0);
      expect(s).toEqual({ id: '0001', reason: 'invalid' });
    }
  });

  it('keeps other query parameters when writing the id', () => {
    expect(urlWithWorkId('https://x.test/melodiorama/?quality=1', '0002')).toBe('https://x.test/melodiorama/?quality=1&id=0002');
  });

  it('requires at least one work', () => {
    expect(() => selectWork('', [])).toThrow();
  });
});
