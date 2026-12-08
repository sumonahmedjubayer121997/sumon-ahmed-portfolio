import { describe, expect, it } from 'vitest';
import { coolingUntil } from './journal';

describe('the seven-day rule', () => {
  it('holds a sale logged at emotional state 4 or 5 for seven days', () => {
    expect(coolingUntil({ action: 'sell', emotionalState: 5, entryDate: '2026-12-08' })).toBe('2026-12-15');
    expect(coolingUntil({ action: 'sell', emotionalState: 4, entryDate: '2026-12-28' })).toBe('2027-01-04');
  });

  it('does not apply to calm sales or to purchases', () => {
    expect(coolingUntil({ action: 'sell', emotionalState: 3, entryDate: '2026-12-08' })).toBeNull();
    expect(coolingUntil({ action: 'buy', emotionalState: 5, entryDate: '2026-12-08' })).toBeNull();
  });
});
