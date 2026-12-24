import { describe, expect, it } from 'vitest';
import { PAW_PRINT_CAPE_COLOURS, resolvePawPrintCape } from '../src/extras/pawPrintCape';

const ownCape = '#5e35b1';

describe('paw print cape resolution', () => {
  it('uses the hero cape when no saved dress-up entry exists', () => {
    expect(resolvePawPrintCape(ownCape, null, 1)).toBe(ownCape);
    expect(resolvePawPrintCape(ownCape, '{"2":{"cape":3}}', 1)).toBe(ownCape);
  });

  it('uses the saved colour for the requested player', () => {
    const saved = '{"1":{"cape":2},"2":{"cape":6}}';
    expect(resolvePawPrintCape(ownCape, saved, 1)).toBe('#1565c0');
    expect(resolvePawPrintCape(ownCape, saved, 2)).toBe('#00838f');
  });

  it('uses the hero cape for zero, missing, unreadable, or invalid values', () => {
    expect(resolvePawPrintCape(ownCape, '{"1":{"cape":0}}', 1)).toBe(ownCape);
    expect(resolvePawPrintCape(ownCape, '{broken', 1)).toBe(ownCape);
    for (const cape of [-1, 7, 1.5, '2', null]) {
      expect(resolvePawPrintCape(ownCape, JSON.stringify({ 1: { cape } }), 1)).toBe(ownCape);
    }
    expect(PAW_PRINT_CAPE_COLOURS).toEqual(['#c62828', '#1565c0', '#2e7d32', '#ef6c00', '#6a1b9a', '#00838f']);
  });
});
