import { describe, expect, it } from 'vitest';
import { formatDuur } from './format';

describe('formatDuur', () => {
  it.each([
    [42, '42 s'],
    [120, '2 min'],
    [3_725, '1 u 2 min'],
    [2 * 86_400 + 3 * 3_600 + 4 * 60, '2 d 3 u 4 min'],
  ])('%i seconden → %s', (sec, verwacht) => {
    expect(formatDuur(sec)).toBe(verwacht);
  });
});
