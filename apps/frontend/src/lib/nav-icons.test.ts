import { NAV_REGISTRY } from '@erp71/shared-types';
import { NAV_ICON_MAP } from './nav-icons';

describe('NAV_ICON_MAP', () => {
    it('NAV_ICON_MAP has Video', () => {
        expect(NAV_ICON_MAP).toHaveProperty('Video');
        expect(NAV_ICON_MAP).toHaveProperty('Phone');
        expect(NAV_ICON_MAP.Video).toBeDefined();
    });

    it('covers every NAV_REGISTRY icon name', () => {
        const missing = [...new Set(Object.values(NAV_REGISTRY).map((e) => e.icon))]
            .filter((name) => !NAV_ICON_MAP[name]);
        expect(missing).toEqual([]);
    });
});
