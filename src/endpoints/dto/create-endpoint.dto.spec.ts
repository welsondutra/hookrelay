import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateEndpointDto } from './create-endpoint.dto.js';

async function errorsFor(input: Record<string, unknown>): Promise<string[]> {
  const errors = await validate(plainToInstance(CreateEndpointDto, input));
  return errors.map((error) => error.property);
}

describe('CreateEndpointDto', () => {
  const url = 'https://example.com/hook';

  it('accepts a URL without filters', async () => {
    expect(await errorsFor({ url })).toEqual([]);
  });

  it('accepts exact names, namespaces and the bare wildcard', async () => {
    expect(await errorsFor({ url, eventTypes: ['order.created', 'invoice.*', '*'] })).toEqual([]);
  });

  it('rejects patterns with spaces or a wildcard in the middle', async () => {
    expect(await errorsFor({ url, eventTypes: ['order created'] })).toEqual(['eventTypes']);
    expect(await errorsFor({ url, eventTypes: ['order.*.created'] })).toEqual(['eventTypes']);
  });

  it('rejects a filter list that is not an array of strings', async () => {
    expect(await errorsFor({ url, eventTypes: 'order.created' })).toEqual(['eventTypes']);
    expect(await errorsFor({ url, eventTypes: [42] })).toEqual(['eventTypes']);
  });

  it('limits how many filters one endpoint can have', async () => {
    const eventTypes = Array.from({ length: 51 }, (_, i) => `type.${i}`);
    expect(await errorsFor({ url, eventTypes })).toEqual(['eventTypes']);
  });
});
