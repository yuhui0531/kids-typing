import { describe, expect, it } from 'vitest';
import { BADGES } from '../../content/badges';
import { badgeIllustrations } from './badges';

describe('badge illustrations', () => {
  it('gives every awarded badge its own silhouette and artwork', () => {
    expect(Object.keys(badgeIllustrations).sort()).toEqual(BADGES.map((badge) => badge.id).sort());

    const illustrations = Object.values(badgeIllustrations);
    expect(new Set(illustrations.map((art) => art?.outline)).size).toBe(BADGES.length);
    expect(new Set(illustrations.map((art) => art?.motif)).size).toBe(BADGES.length);
  });
});
