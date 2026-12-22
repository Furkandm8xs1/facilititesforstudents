import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';

import {
  parseAccountSearch,
  parseCashDepositInput,
  parseCashDepositReversalInput,
} from './wallet.input';

const idempotencyKey = 'cb2b4f01-ed3a-4be8-a839-d2f4fc985121';
const userProfileId = '8c96fef3-bf77-470e-ae6a-22103df6dd3d';

describe('wallet input', () => {
  it('converts whole TL to minor units', () => {
    expect(
      parseCashDepositInput({
        userProfileId,
        amountTl: '125',
        idempotencyKey,
      }),
    ).toEqual({
      userProfileId,
      amountMinor: 12_500n,
      idempotencyKey,
    });
  });

  it('rejects fractional TL values', () => {
    expect(() =>
      parseCashDepositInput({
        userProfileId,
        amountTl: '125,50',
        idempotencyKey,
      }),
    ).toThrow(BadRequestException);
  });

  it('requires a reason for full reversal', () => {
    expect(() =>
      parseCashDepositReversalInput('0d5af6b8-1e22-4a50-ad85-53db06315217', {
        reason: '',
        idempotencyKey,
      }),
    ).toThrow(BadRequestException);
  });

  it('accepts student codes (1-170) and multi-field search queries, rejecting 1-char text', () => {
    expect(parseAccountSearch('')).toBeNull();
    expect(parseAccountSearch('5')).toBe('5');
    expect(parseAccountSearch('26')).toBe('26');
    expect(parseAccountSearch('  Ahmet   Çetin ')).toBe('Ahmet Çetin');
    expect(parseAccountSearch('ahmet@example.com')).toBe('ahmet@example.com');
    expect(parseAccountSearch('+90555')).toBe('+90555');
    expect(() => parseAccountSearch('a')).toThrow(BadRequestException);
  });
});
