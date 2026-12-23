# Platform eventing runbook

Week 13 introduced versioned domain events flowing from producer services to
consumers over Kafka, with a transactional-outbox relay on the producer side
and an idempotent inbox on the consumer side.

## Architecture

```text
coverage-service ─┐
claims-service  ──┼─> <domain>events outbox collection ──relay──> Kafka topic
                  │                                             │
member-service <──┴─────────────────────────────────────────────┘
        │  consumer group: member-service-events
        ▼
   member_events inbox (dedupe by eventId) + processed_events claims
        │
        ▼
   GET /api/v1/members/me/events
```

finance-service consumes the same topics (group `finance-service-events`) into
latest-state read-model facts for commissions and reports — see README.

- **Contracts** (`@ehim/contracts`): `platformEventEnvelopeSchema` (eventId,
  type, version=1, occurredAt, aggregateId, memberId, coverageId, payload),
  `platformEventTopics`, `eventTopicForType`, per-event-type payload schemas
  in `platformEventPayloadSchemas`, and `memberEvent*` schemas for the inbox
  API.
- **`@ehim/eventing`**: envelope mapping (`envelopeFromOutbox`), outbox relay
  (`startOutboxRelay`/`publishOutboxBatch`), Kafka publisher/consumer
  (`createEventPublisher`, `startKafkaConsumer`), and
  `processConsumedMessage` (dedupe claim → bounded retries → DLQ).

## Topics

| Topic                              | Event types                                             |
| ---------------------------------- | ------------------------------------------------------- |
| `ehim.coverage.events.v1`          | `coverage.enrollment.activated`, `coverage.renewal.*`   |
| `ehim.eligibility.events.v1`       | reserved (future eligibility events)                    |
| `ehim.authorization.events.v1`     | `claims.prior_authorization.*`                          |
| `ehim.claim.events.v1`             | `claims.claim.*`, `claims.document.*`                   |
| `ehim.agent.events.v1`             | `agents.agent.*`                                        |
| `ehim.payment.events.v1`           | `payments.payment.initiated`, `payments.payment.state_changed` |
| `<topic>.dlq`                      | dead-lettered messages (see below)                      |

## Configuration

All services share the root `.env`:

- `KAFKA_BROKERS` — comma-separated broker list. **Unset** → producers use
  `ConsoleEventPublisher` (logs only) and the member and finance consumers are disabled.
  Dev broker: `docker compose up -d kafka`, then `KAFKA_BROKERS=localhost:9092`.
- Kafka client IDs are fixed per service in code (`coverage-service`,
  `claims-service`, `member-service`, `finance-service`, `payments-service`,
  `agent-service`);
  consumer groups are `member-service-events` and `finance-service-events`.
- `EVENT_RELAY_INTERVAL_MS` — outbox poll interval for producers
  (default 5000).

## Producer guarantees

- Outbox rows are written in the **same Mongo transaction** as the domain
  change; the relay publishes asynchronously and marks `publishedAt`.
- Schema-invalid rows are dead-lettered immediately (`deadLettered: true`,
  `lastPublishError`) so they cannot block the ordered queue.
- Publish failures increment `publishAttempts`/`lastPublishError`; after 25
  attempts the row is dead-lettered. The relay stops the batch on first
  failure and retries on the next tick.
- Publish ordering within a service follows `occurredAt`.

## Consumer guarantees (member-service)

- `processed_events` collection provides an atomic `eventId` claim —
  duplicate deliveries are skipped (`duplicate` outcome).
- Handler failures retry up to 3 attempts with exponential backoff
  (200 ms base), then publish to `<topic>.dlq` and **release** the claim so
  a replay can reprocess.
- Malformed envelopes go straight to the DLQ without claiming.
- If the DLQ publish itself fails, the claim is retained and the error
  propagates so the offset stays uncommitted and the broker redelivers.
- Consumed events with a `memberId` are stored in `member_events` (dedupe by
  `_id = eventId`) and exposed at `GET /api/v1/members/me/events?limit=`.

## Replay runbook

**Replay a dead-lettered event:**

1. Inspect the DLQ topic (`<topic>.dlq`) — each message contains
   `originalTopic`, `reason` (`INVALID_EVENT` | `HANDLER_FAILED`), `error`,
   `key`, and the original `value`.
2. For `HANDLER_FAILED`, the processed-event claim was released, so fix the
   handler/root cause and republish the original `value` to `originalTopic`
   (e.g. with `kafkacat`/`kcat` or a small producer script). The consumer
   will reclaim and reprocess it.
3. For `INVALID_EVENT`, the payload violates the registered contract —
   either fix the producer outbox row and re-drive the relay, or publish a
   corrected envelope manually.

**Re-drive unpublished outbox rows (producer side):**

```js
// in the service's Mongo DB, reset stuck rows:
db.<outboxCollection>.updateMany(
  { deadLettered: true },
  { $set: { deadLettered: false, publishAttempts: 0 }, $unset: { lastPublishError: '' } }
)
```

Outbox collections (mongoose defaults): coverage `ehimcoverageevents`,
claims `ehimintakeevents` and `ehimdocumentevents`, payments
`ehimpaymentevents`. The consumer inbox collections are `ehimmemberevents`
and `ehimprocessedevents`.

**Reset consumer progress:** the consumer group is
`member-service-events`. Deleting the `processed_events` entries for an
event allows reprocessing, but the inbox `member_events._id` dedupe still
applies — delete the corresponding `member_events` doc first if the inbox
write itself must be redone.

## Realtime delivery (Week 14)

Socket.IO endpoints on the domain services complement the REST/eventing
paths; the API gateway proxies HTTP only, so browsers connect to the service
origin directly in development (`VITE_CLAIMS_SERVICE_URL`,
`VITE_MEMBER_SERVICE_URL`).

- **member-service** (`/socket.io`): handshake `auth.token` must be a valid
  access JWT and resolve to a member profile; the socket joins
  `member:<memberId>` and receives `member.event` payloads (same shape as
  `GET /api/v1/members/me/events`) whenever the inbox consumer stores an
  event.
- **claims-service** (`/socket.io`): same JWT handshake; clients emit
  `subscribe { kind: 'claim' | 'priorAuthorization', id }`. The server
  applies the same visibility rules as the REST read endpoints (submitter,
  owning provider org, or broad staff roles) before joining
  `<kind>:<id>`; unauthorized subscriptions get `intake.error` with
  `FORBIDDEN`. On subscribe the current record is emitted as an
  `intake.update` snapshot, and every intake mutation (create, review
  start, decision) pushes `intake.update` to the room.
- REST read APIs (`GET /api/v1/members/me/events`, claim/PA GETs) remain
  the recovery path when sockets are unavailable.

## Adding a new event type

1. Add the event type to the producing module's outbox/event union.
2. Register a strict payload schema in `platformEventPayloadSchemas`
   (`packages/contracts`) and map the type prefix in `eventTopicForType` if
   it introduces a new topic.
3. Emit via the outbox repository (same transaction as the write).
4. The relay validates against the contract before publishing — an
   unregistered type is dead-lettered, never sent.
