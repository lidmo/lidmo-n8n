import { normalizeBaseUrl } from '../transport';

test('normalizeBaseUrl strips a single trailing slash', () => {
	expect(normalizeBaseUrl('https://api-bsp.lidmo.app/')).toBe('https://api-bsp.lidmo.app');
});

test('normalizeBaseUrl leaves a clean url unchanged', () => {
	expect(normalizeBaseUrl('https://api-bsp.lidmo.app')).toBe('https://api-bsp.lidmo.app');
});
