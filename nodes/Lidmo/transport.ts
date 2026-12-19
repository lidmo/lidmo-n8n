export function normalizeBaseUrl(u: string): string {
	return u.replace(/\/+$/, '');
}
