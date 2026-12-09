import { Body, Controller, Get, HttpCode, Param, ParseIntPipe, ParseUUIDPipe, Post, Query } from '@nestjs/common';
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
  ingest(@Body() dto: CreateEventDto): Promise<IngestResult> {
    return this.events.ingest(dto);
  }
}
