import { randomBytes } from 'node:crypto';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { Env } from '../config/env.validation.js';
import { isPrivateUrl } from '../security/private-url.js';
import type { CreateEndpointDto } from './dto/create-endpoint.dto.js';
import type { UpdateEndpointDto } from './dto/update-endpoint.dto.js';
import { Endpoint } from './endpoint.entity.js';

export type PublicEndpoint = Omit<Endpoint, 'secret' | 'previousSecret'>;

/** How long the old secret keeps signing after a rotation. */
export const SECRET_GRACE_MS = 24 * 60 * 60 * 1000;

export function generateSecret(): string {
  return `whsec_${randomBytes(24).toString('hex')}`;
}

export function toPublic(endpoint: Endpoint): PublicEndpoint {
  const { secret: _secret, previousSecret: _previousSecret, ...rest } = endpoint;
  return rest;
}

@Injectable()
export class EndpointsService {
  private readonly blockPrivateUrls: boolean;

  constructor(
    @InjectRepository(Endpoint) private readonly repository: Repository<Endpoint>,
    config: ConfigService<Env, true>,
  ) {
    this.blockPrivateUrls = config.get('BLOCK_PRIVATE_URLS', { infer: true });
  }

  /** Stops an endpoint from being used to reach the host's own network, when the deployment asks for it. */
  private assertReachableFromOutside(url: string): void {
    if (this.blockPrivateUrls && isPrivateUrl(url)) {
      throw new BadRequestException('url must not point at localhost or a private network');
    }
  }

  async create(dto: CreateEndpointDto): Promise<Endpoint> {
    this.assertReachableFromOutside(dto.url);
    const endpoint = this.repository.create({
      url: dto.url,
      description: dto.description ?? null,
      eventTypes: dto.eventTypes ?? [],
      secret: generateSecret(),
    });
    return this.repository.save(endpoint);
  }

  findAll(): Promise<Endpoint[]> {
    return this.repository.find({ order: { createdAt: 'DESC' } });
  }

  async findOne(id: string): Promise<Endpoint> {
    const endpoint = await this.repository.findOneBy({ id });
    if (!endpoint) throw new NotFoundException(`Endpoint ${id} not found`);
    return endpoint;
  }

  async update(id: string, dto: UpdateEndpointDto): Promise<Endpoint> {
    const endpoint = await this.findOne(id);
    if (dto.url !== undefined) this.assertReachableFromOutside(dto.url);
    // DTO classes declare every field, so skip the ones the client did not send.
    const changes = Object.fromEntries(Object.entries(dto).filter(([, value]) => value !== undefined));
    Object.assign(endpoint, changes);
    return this.repository.save(endpoint);
  }

  /** Replaces the signing secret. The caller gets the new one in the response, only this once. */
  async rotateSecret(id: string): Promise<Endpoint> {
    const endpoint = await this.findOne(id);
    endpoint.previousSecret = endpoint.secret;
    endpoint.previousSecretExpiresAt = new Date(Date.now() + SECRET_GRACE_MS);
    endpoint.secret = generateSecret();
    return this.repository.save(endpoint);
  }

  async remove(id: string): Promise<void> {
    const endpoint = await this.findOne(id);
    await this.repository.remove(endpoint);
  }
}
