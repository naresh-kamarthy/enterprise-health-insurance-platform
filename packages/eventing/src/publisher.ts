import { Kafka } from 'kafkajs'

export interface EventPublisher {
  publish(topic: string, key: string | null, value: string): Promise<void>
  close(): Promise<void>
}

export type EventLogger = (obj: Record<string, unknown>, msg: string) => void

const noopLog: EventLogger = () => {}

export class ConsoleEventPublisher implements EventPublisher {
  private readonly log: EventLogger

  constructor(log: EventLogger = noopLog) {
    this.log = log
  }

  async publish(topic: string, key: string | null, value: string) {
    this.log(
      { topic, key, bytes: value.length },
      'platform event published via console publisher (no KAFKA_BROKERS configured)',
    )
  }

  async close() {}
}

export class KafkaEventPublisher implements EventPublisher {
  private readonly brokers: string[]
  private readonly clientId: string
  private readonly logger: EventLogger
  private producer: ReturnType<Kafka['producer']> | null = null

  constructor(options: {
    brokers: string[]
    clientId: string
    logger?: EventLogger
  }) {
    this.brokers = options.brokers
    this.clientId = options.clientId
    this.logger = options.logger ?? noopLog
  }

  private async getProducer() {
    if (!this.producer) {
      const kafka = new Kafka({
        clientId: this.clientId,
        brokers: this.brokers,
      })
      this.producer = kafka.producer()
      await this.producer.connect()
    }
    return this.producer
  }

  async publish(topic: string, key: string | null, value: string) {
    const producer = await this.getProducer()
    await producer.send({
      topic,
      messages: [{ key, value }],
    })
  }

  async close() {
    if (this.producer) {
      await this.producer.disconnect()
      this.producer = null
    }
  }
}

export interface EventPublisherConfig {
  brokers?: string | undefined
  clientId: string
  logger?: EventLogger
}

export function createEventPublisher(config: EventPublisherConfig): EventPublisher {
  const brokers = config.brokers
    ?.split(',')
    .map((broker) => broker.trim())
    .filter((broker) => broker.length > 0)

  if (brokers && brokers.length > 0) {
    return new KafkaEventPublisher({
      brokers,
      clientId: config.clientId,
      ...(config.logger ? { logger: config.logger } : {}),
    })
  }

  return new ConsoleEventPublisher(config.logger ?? noopLog)
}
