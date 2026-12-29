import { Inject, Injectable, Logger } from '@nestjs/common';
import { DeleteObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { randomUUID } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import sharp from 'sharp';
import { AppError } from '../common/errors.js';
import { CONFIG, type Config } from '../config.js';

const FORMATS = new Set(['jpeg', 'png', 'webp']);

/**
 * Product pictures. `s3` works with any S3-compatible store (Cloudflare R2, AWS S3, MinIO).
 * `local` writes to a folder and is meant for development.
 */
@Injectable()
export class StorageService {
  private readonly log = new Logger(StorageService.name);
  private readonly s3: S3Client | null;
  readonly localDir: string;

  constructor(@Inject(CONFIG) private readonly config: Config) {
    this.localDir = resolve(config.LOCAL_UPLOAD_DIR);
    this.s3 =
      config.STORAGE_DRIVER === 's3'
        ? new S3Client({
            region: config.S3_REGION,
            endpoint: config.S3_ENDPOINT,
            forcePathStyle: Boolean(config.S3_ENDPOINT),
            credentials: { accessKeyId: config.S3_ACCESS_KEY_ID!, secretAccessKey: config.S3_SECRET_ACCESS_KEY! },
          })
        : null;
  }

  /** Re-encodes the upload, which drops location metadata and anything that isn't really a picture. */
  async saveImage(input: Buffer): Promise<string> {
    let body: Buffer;
    try {
      const image = sharp(input, { limitInputPixels: 50_000_000 });
      const { format } = await image.metadata();
      if (!format || !FORMATS.has(format)) throw new Error(`Unsupported format ${format}`);
      body = await image.rotate().resize(1000, 1000, { fit: 'cover', withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
    } catch {
      throw new AppError('BAD_IMAGE', 'Use a JPG, PNG or WebP picture.');
    }
    const key = `${randomUUID()}.webp`;
    if (this.s3) {
      await this.s3.send(
        new PutObjectCommand({
          Bucket: this.config.S3_BUCKET,
          Key: key,
          Body: body,
          ContentType: 'image/webp',
          CacheControl: 'public, max-age=31536000, immutable',
        }),
      );
    } else {
      await mkdir(this.localDir, { recursive: true });
      await writeFile(join(this.localDir, key), body);
    }
    return key;
  }

  /** Never fails the request: a leftover file is harmless. */
  async remove(key: string | null) {
    if (!key || key.startsWith('/')) return;
    try {
      if (this.s3) await this.s3.send(new DeleteObjectCommand({ Bucket: this.config.S3_BUCKET, Key: key }));
      else await rm(join(this.localDir, key), { force: true });
    } catch (error) {
      this.log.warn(`Couldn't delete ${key}: ${String(error)}`);
    }
  }

  url(key: string | null): string | null {
    if (!key || key.startsWith('/')) return key;
    if (this.s3) return `${this.config.S3_PUBLIC_URL!.replace(/\/$/, '')}/${key}`;
    return `/api/files/${key}`;
  }
}
