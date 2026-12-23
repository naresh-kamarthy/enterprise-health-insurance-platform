import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { env } from '../../config/env.ts'

export interface DocumentStore {
  put(storageKey: string, bytes: Buffer): Promise<void>
  get(storageKey: string): Promise<Buffer | undefined>
}

class LocalDocumentStore implements DocumentStore {
  private readonly rootDir: string

  constructor(rootDir: string) {
    this.rootDir = path.resolve(rootDir)
  }

  private filePath(storageKey: string) {
    const resolved = path.resolve(this.rootDir, storageKey)
    if (!resolved.startsWith(this.rootDir + path.sep)) {
      throw new Error('Invalid storage key')
    }
    return resolved
  }

  async put(storageKey: string, bytes: Buffer) {
    const filePath = this.filePath(storageKey)
    await mkdir(path.dirname(filePath), { recursive: true })
    await writeFile(filePath, bytes)
  }

  async get(storageKey: string) {
    try {
      return await readFile(this.filePath(storageKey))
    } catch {
      return undefined
    }
  }
}

/**
 * S3-compatible object storage (AWS S3, MinIO, Cloudflare R2, ...).
 * Objects are always private: access is brokered by the claims service after
 * authorization checks, never through public URLs. When S3_ACCESS_KEY_ID /
 * S3_SECRET_ACCESS_KEY are unset the AWS default credential provider chain is
 * used (instance roles, IRSA, shared config).
 */
class S3DocumentStore implements DocumentStore {
  private readonly client: S3Client
  private readonly bucket: string

  constructor() {
    if (!env.S3_BUCKET) {
      throw new Error('S3_BUCKET is required for the s3 document storage driver')
    }
    this.bucket = env.S3_BUCKET
    this.client = new S3Client({
      region: env.S3_REGION,
      ...(env.S3_ENDPOINT ? { endpoint: env.S3_ENDPOINT } : {}),
      forcePathStyle: env.S3_FORCE_PATH_STYLE,
      ...(env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY
        ? {
            credentials: {
              accessKeyId: env.S3_ACCESS_KEY_ID,
              secretAccessKey: env.S3_SECRET_ACCESS_KEY,
            },
          }
        : {}),
    })
  }

  async put(storageKey: string, bytes: Buffer) {
    // No ACL is sent: modern buckets enforce BucketOwnerEnforced/Object
    // Ownership, which rejects per-object ACLs. Access stays private because
    // every read/write is brokered by claims-service after authorization.
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: storageKey,
        Body: bytes,
      }),
    )
  }

  async get(storageKey: string) {
    try {
      const response = await this.client.send(
        new GetObjectCommand({ Bucket: this.bucket, Key: storageKey }),
      )
      if (!response.Body) return undefined
      return Buffer.from(await response.Body.transformToByteArray())
    } catch (error) {
      const name = (error as { name?: string }).name
      if (name === 'NoSuchKey' || name === 'NotFound') return undefined
      throw error
    }
  }
}

export function createDocumentStore(): DocumentStore {
  if (env.DOCUMENT_STORAGE_DRIVER === 's3') {
    return new S3DocumentStore()
  }
  return new LocalDocumentStore(env.DOCUMENT_STORAGE_DIR)
}
