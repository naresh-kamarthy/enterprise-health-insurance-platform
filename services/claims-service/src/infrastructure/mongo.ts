import mongoose from 'mongoose'
import { env } from '../config/env.ts'
import { logger } from '../platform/logger.ts'

let connectionPromise: Promise<typeof mongoose> | null = null

/**
 * Connects to the MongoDB database using Mongoose.
 * @throws Will throw an error if the MONGODB_URI environment variable is not set.
 * @returns A promise that resolves to the Mongoose connection instance.
 */
export async function connectMongo() {
  if (!env.MONGODB_URI) {
    throw new Error('MONGODB_URI is required for MongoDB persistence')
  }

  if (!connectionPromise) {
    connectionPromise = mongoose
      .connect(env.MONGODB_URI, {
        dbName: env.MONGODB_DB_NAME,
        serverSelectionTimeoutMS: env.MONGODB_SERVER_SELECTION_TIMEOUT_MS,
        autoIndex: env.NODE_ENV !== 'production',
      })
      .then((connection) => {
        logger.info({ dbName: env.MONGODB_DB_NAME }, 'MongoDB connected')
        return connection
      })
      .catch((error) => {
        connectionPromise = null
        throw error
      })
  }

  return connectionPromise
}

/**
 * Disconnects from the MongoDB database if a connection is established.
 * @returns A promise that resolves when the disconnection is complete.
 */
export async function disconnectMongo() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect()
    logger.info('MongoDB disconnected')
  }
}
