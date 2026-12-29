# hookrelay

Reliable webhook delivery as a service. Register endpoints, send events, and
hookrelay delivers them with signed payloads, retries with exponential backoff
and a dead-letter queue for deliveries that never succeed.

A web dashboard lives in [hookrelay-dashboard](https://github.com/welsondutra/hookrelay-dashboard).

## Stack

- NestJS 12 with TypeScript
- PostgreSQL 16 with TypeORM
- Vitest and oxlint
- Docker Compose for local development

## Getting started

```bash
cp .env.example .env        # set DATABASE_PASSWORD
docker compose up -d db
npm install
npm run start:dev
```

## API

| Method | Path | Description |
| ------ | ---- | ----------- |
| `POST` | `/endpoints` | Register a URL. The signing secret is returned once, in this response. |
| `GET` | `/endpoints` | List endpoints (without secrets). |
| `PATCH` | `/endpoints/:id` | Change the URL, description, event type filters or enable/disable it. |
| `POST` | `/endpoints/:id/rotate-secret` | Issue a new signing secret. The old one keeps signing for 24 hours. |
| `DELETE` | `/endpoints/:id` | Remove an endpoint and its deliveries. |
| `POST` | `/events` | Ingest an event. One delivery is queued per subscribed endpoint. Accepts `Idempotency-Key`. |
| `GET` | `/events` | List recent events, newest first (`limit`, max 200). |
| `GET` | `/events/:id` | Fetch one event with its payload. |
| `GET` | `/deliveries` | List deliveries, filter with `status`, `endpointId`, `eventId` and `limit`. |
| `GET` | `/deliveries/stats` | Number of pending, delivered and failed deliveries. |
| `GET` | `/deliveries/:id/attempts` | Attempt history of a delivery: status code, error and duration per request. |
| `POST` | `/deliveries/:id/redeliver` | Requeue a delivery that exhausted its attempts. |
| `GET` | `/health` | Liveness and database check. |

### Example

```bash
curl -X POST localhost:3000/endpoints \
  -H 'content-type: application/json' \
  -d '{"url": "https://example.com/hooks"}'

curl -X POST localhost:3000/events \
  -H 'content-type: application/json' \
  -d '{"type": "order.created", "payload": {"id": 42}}'
```

## How delivery works

1. An event is stored and one `pending` delivery is created for every enabled endpoint subscribed to its type, in a single transaction.
2. A background worker claims due deliveries with `FOR UPDATE SKIP LOCKED`, so several instances can run side by side.
3. Each request is a JSON `POST` with a configurable timeout (10 seconds by default) and these headers:
   - `x-hookrelay-signature`: `t=<unix seconds>,v1=<HMAC-SHA256 of "<t>.<body>">`
   - `x-hookrelay-event` and `x-hookrelay-delivery`
4. Any 2xx answer marks the delivery as `delivered`. Anything else schedules a retry with exponential backoff and jitter (30s base, 1h cap by default).
5. After the last attempt the delivery becomes `failed`. It stays visible in `GET /deliveries?status=failed` and can be requeued with the redeliver endpoint.

### Event type filters

An endpoint can subscribe to specific events with `eventTypes`. Without it (or with an empty list) the endpoint receives everything.

```bash
curl -X POST localhost:3000/endpoints \
  -H 'content-type: application/json' \
  -d '{"url": "https://example.com/hooks", "eventTypes": ["order.created", "invoice.*"]}'
```

| Pattern | Matches |
| ------- | ------- |
| `order.created` | that exact type only |
| `order.*` | every type under the `order.` namespace, including `order.item.added` |
| `*` | every type |

Events that no endpoint subscribes to are still stored, with zero deliveries.

### Attempt history

Every request is recorded, so you can see why a delivery is retrying or ended up in the dead-letter state:

```bash
curl localhost:3000/deliveries/<id>/attempts
```

```json
[
  { "attemptNumber": 1, "succeeded": false, "statusCode": 503, "error": "Endpoint answered with HTTP 503", "durationMs": 212 },
  { "attemptNumber": 2, "succeeded": true, "statusCode": 200, "error": null, "durationMs": 87 }
]
```

Attempts are deleted together with their delivery. Error messages are capped at 500 characters.

### Verifying a signature

Recompute the HMAC over `"<t>.<raw body>"` with the endpoint secret, compare it with `v1` using a constant-time comparison, and reject timestamps older than a few minutes to block replays. `src/signing/signature.ts` is a reference implementation.

### Rotating a secret

`POST /endpoints/:id/rotate-secret` returns a new secret. For the next 24 hours every request carries two `v1` values in the signature header, one per secret, so a receiver can be updated at any moment in that window without rejecting events. A receiver should accept the request if any `v1` matches.

Rotating again inside the window replaces the previous secret with the one being retired.

### Idempotent ingestion

Send an `Idempotency-Key` header (up to 200 characters) when a producer may retry a request:

```bash
curl -X POST localhost:3000/events \
  -H 'content-type: application/json' \
  -H 'idempotency-key: order-42-created' \
  -d '{"type": "order.created", "payload": {"id": 42}}'
```

A repeated key returns the original event and schedules nothing new, even when the requests arrive at the same time. Keys are kept as long as the event is, and the body of a repeated request is ignored.

## Configuration

See [.env.example](.env.example). Delivery tuning: `DELIVERY_POLL_INTERVAL_MS`, `DELIVERY_BASE_DELAY_MS`, `DELIVERY_MAX_ATTEMPTS` and `DELIVERY_TIMEOUT_MS`.

On `SIGTERM` the service stops polling and finishes the batch in progress before closing the database connection. Give your process manager a stop timeout longer than `DELIVERY_TIMEOUT_MS`.

Clients that call the API from a browser need their origin in `CORS_ORIGINS`, a comma separated list (for example `http://localhost:3001`). It is empty by default, which keeps CORS disabled.

## Scripts

```bash
npm test          # unit tests
npm run test:e2e  # needs the database from docker compose, runs the whole delivery flow
npm run lint
npm run build
```

## Roadmap

- [x] Typed configuration and database connection
- [x] Endpoint registry (CRUD)
- [x] Event ingestion
- [x] HMAC signed deliveries
- [x] Retries with exponential backoff
- [x] Dead-letter state and manual redelivery
- [x] Per-endpoint event type filters
- [x] Delivery attempt history
- [x] [Dashboard](https://github.com/welsondutra/hookrelay-dashboard) (separate repository)

## License

MIT
