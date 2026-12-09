import { resolveAuthScope } from './token-scope';

describe('resolveAuthScope', () => {
    it('maps shopper to shopper', () => {
        expect(resolveAuthScope('shopper')).toBe('shopper');
    });

    it('treats an unknown scope as app', () => {
        expect(resolveAuthScope('not-a-scope')).toBe('app');
        expect(resolveAuthScope(undefined)).toBe('app');
    });
});
