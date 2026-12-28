import { Controller, Get, Param, ParseEnumPipe, ParseIntPipe, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { DeliveriesService, type DeliveryStats } from './deliveries.service.js';
import type { DeliveryAttempt } from './delivery-attempt.entity.js';
import type { Delivery, DeliveryStatus } from './delivery.entity.js';

const STATUSES: DeliveryStatus[] = ['pending', 'delivered', 'failed'];

@Controller('deliveries')
export class DeliveriesController {
  constructor(private readonly deliveries: DeliveriesService) {}

  @Get()
  list(
    @Query('status', new ParseEnumPipe(STATUSES, { optional: true })) status?: DeliveryStatus,
    @Query('endpointId', new ParseUUIDPipe({ optional: true })) endpointId?: string,
    @Query('eventId', new ParseUUIDPipe({ optional: true })) eventId?: string,
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
  ): Promise<Delivery[]> {
    return this.deliveries.list({ status, endpointId, eventId, limit });
  }

  // Declared before ':id', otherwise "stats" would be read as a delivery id.
  @Get('stats')
  stats(): Promise<DeliveryStats> {
    return this.deliveries.stats();
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string): Promise<Delivery> {
    return this.deliveries.findOne(id);
  }

  @Get(':id/attempts')
  attempts(@Param('id', ParseUUIDPipe) id: string): Promise<DeliveryAttempt[]> {
    return this.deliveries.listAttempts(id);
  }

  @Post(':id/redeliver')
  redeliver(@Param('id', ParseUUIDPipe) id: string): Promise<Delivery> {
    return this.deliveries.redeliver(id);
  }
}
