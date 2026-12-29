import { BadRequestException, Body, Controller, Get, Headers, HttpCode, Param, ParseIntPipe, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { CreateEventDto } from './dto/create-event.dto.js';
import type { Event } from './event.entity.js';
import { EventsService, type IngestResult } from './events.service.js';

@Controller('events')
export class EventsController {
  constructor(private readonly events: EventsService) {}

  @Get()
  list(@Query('limit', new ParseIntPipe({ optional: true })) limit?: number): Promise<Event[]> {
    return this.events.list(limit);
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string): Promise<Event> {
    return this.events.findOne(id);
  }

  @Post()
  @HttpCode(202)
  ingest(@Body() dto: CreateEventDto, @Headers('idempotency-key') idempotencyKey?: string): Promise<IngestResult> {
    if (idempotencyKey && idempotencyKey.length > 200) {
      throw new BadRequestException('Idempotency-Key must be at most 200 characters');
    }
    return this.events.ingest(dto, idempotencyKey);
  }
}
