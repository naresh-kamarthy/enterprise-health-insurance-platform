import type { OutboxQueryModel, OutboxRecord } from '@ehim/eventing'
import { decryptField } from '../../platform/fieldEncryption.ts'

function decryptCoverageOutboxRecord(record: OutboxRecord): OutboxRecord {
  return {
    ...record,
    totalPremiumPaise:
      record.totalPremiumPaise == null
        ? record.totalPremiumPaise
        : decryptField<number>(record.totalPremiumPaise),
  }
}

/**
 * The outbox stores premium totals as ciphertext at rest. This adapter is used
 * only by the relay so Kafka receives the unchanged numeric event contract.
 */
export function decryptingCoverageOutboxModel(model: OutboxQueryModel): OutboxQueryModel {
  return {
    find(filter) {
      return {
        sort(sort) {
          return {
            limit(count) {
              return {
                async lean() {
                  const documents = await model
                    .find(filter)
                    .sort(sort)
                    .limit(count)
                    .lean()
                  return documents.map(decryptCoverageOutboxRecord)
                },
              }
            },
          }
        },
      }
    },
    findByIdAndUpdate(id, update) {
      return model.findByIdAndUpdate(id, update)
    },
  }
}
