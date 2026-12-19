import { Lidmo } from '../Lidmo.node';

describe('Lidmo node scaffold', () => {
	it('exposes the node name', () => {
		expect(new Lidmo().description.name).toBe('lidmo');
	});
});
