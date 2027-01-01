import { NotFoundException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { Repository } from 'typeorm';
import type { Env } from '../config/env.validation.js';
import type { Endpoint } from './endpoint.entity.js';
import { EndpointsService, generateSecret, toPublic } from './endpoints.service.js';
import { UpdateEndpointDto } from './dto/update-endpoint.dto.js';

function makeEndpoint(overrides: Partial<Endpoint> = {}): Endpoint {
  return {
    id: '11111111-1111-1111-1111-111111111111',
    url: 'https://example.com/hook',
    secret: 'whsec_test',
    description: 'original',
    previousSecret: null,
    previousSecretExpiresAt: null,
    eventTypes: [],
    enabled: true,
    createdAt: new Date(0),
    updatedAt: new Date(0),
    ...overrides,
  };
}

function makeService(stored: Endpoint | null, blockPrivateUrls = false) {
  const repository = {
    create: (data: Partial<Endpoint>) => Object.assign(makeEndpoint(), data),
    save: async (endpoint: Endpoint) => endpoint,
    find: async () => (stored ? [stored] : []),
    findOneBy: async () => stored,
    remove: async (endpoint: Endpoint) => endpoint,
  };
  const config = { get: () => blockPrivateUrls } as unknown as ConfigService<Env, true>;
  return new EndpointsService(repository as unknown as Repository<Endpoint>, config);
}

describe('EndpointsService', () => {
  it('generates a prefixed random secret on create', async () => {
    const created = await makeService(null).create({ url: 'https://example.com/hook' });
    expect(created.secret).toMatch(/^whsec_[0-9a-f]{48}$/);
    expect(created.description).toBeNull();
  });

  it('throws NotFoundException for unknown ids', async () => {
    await expect(makeService(null).findOne('missing')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('keeps existing fields when an update omits them', async () => {
    const service = makeService(makeEndpoint());
    // Instantiating the DTO reproduces the empty fields a real request produces.
    const dto = Object.assign(new UpdateEndpointDto(), { enabled: false });
    const updated = await service.update('11111111-1111-1111-1111-111111111111', dto);
    expect(updated.url).toBe('https://example.com/hook');
    expect(updated.description).toBe('original');
    expect(updated.enabled).toBe(false);
  });

  it('never exposes the secret in the public shape', () => {
    expect(toPublic(makeEndpoint())).not.toHaveProperty('secret');
    expect(generateSecret()).not.toBe(generateSecret());
  });

  it('replaces the secret when rotating', async () => {
    const rotated = await makeService(makeEndpoint()).rotateSecret('11111111-1111-1111-1111-111111111111');
    expect(rotated.secret).toMatch(/^whsec_[0-9a-f]{48}$/);
    expect(rotated.secret).not.toBe('whsec_test');
    expect(rotated.previousSecret).toBe('whsec_test');
    expect(rotated.previousSecretExpiresAt!.getTime()).toBeGreaterThan(Date.now());
    expect(toPublic(rotated)).not.toHaveProperty('previousSecret');
  });

  it('cannot rotate the secret of an unknown endpoint', async () => {
    await expect(makeService(null).rotateSecret('missing')).rejects.toBeInstanceOf(NotFoundException);
  });
});
