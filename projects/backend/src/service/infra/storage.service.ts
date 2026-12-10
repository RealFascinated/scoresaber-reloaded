import { SSRCache } from "@ssr/common/cache";
import { env } from "@ssr/common/env";
import Logger, { type ScopedLogger } from "@ssr/common/logger";
import { getS3BucketName, StorageBucket } from "@ssr/common/minio-buckets";
import { TimeUnit } from "@ssr/common/utils/time-utils";
import { S3Client } from "bun";
import AnalyticsService from "./analytics.service";

export default class StorageService {
  private static readonly logger: ScopedLogger = Logger.withTopic("Storage");
  private static readonly CACHE = new SSRCache({
    maxObjects: 5_000,
    ttl: TimeUnit.toMillis(TimeUnit.Minute, 10),
  });
  private static readonly STORAGE_FILE_CACHE_ID = "s3_file_content";

  private static readonly S3_CLIENT = new S3Client({
    accessKeyId: env.S3_ACCESS_KEY,
    secretAccessKey: env.S3_SECRET_KEY,
    region: env.S3_REGION,
    endpoint: env.S3_ENDPOINT,
  });

  private static getFileRef(bucket: StorageBucket, filename: string) {
    return StorageService.S3_CLIENT.file(filename, {
      bucket: getS3BucketName(bucket),
    });
  }

  constructor() {
    this.initBuckets();
  }

  /**
   * Gets a file from Minio.
   *
   * @param bucket the bucket to get the file from
   * @param filename the filename to get
   * @returns the file
   */
  public static async getFile(bucket: StorageBucket, filename: string) {
    const cacheKey = `${bucket}:${filename}`;
    const cached = StorageService.CACHE.get<Buffer>(cacheKey);
    if (cached !== undefined) {
      AnalyticsService.counter("cache_hits", {
        cache_id: StorageService.STORAGE_FILE_CACHE_ID,
        mode: "MEMORY",
      }).add(1);
      return cached;
    }
    AnalyticsService.counter("cache_misses", {
      cache_id: StorageService.STORAGE_FILE_CACHE_ID,
      mode: "MEMORY",
    }).add(1);

    try {
      const s3file = StorageService.getFileRef(bucket, filename);
      const bytes = await s3file.arrayBuffer();
      const file = Buffer.from(bytes);
      StorageService.CACHE.set(cacheKey, file);
      return file;
    } catch (error) {
      if (!StorageService.isNotFoundError(error as Error & { code?: string })) {
        StorageService.logger.warn(`Failed to read file from S3 (${bucket}/${filename}): ${error}`);
      }
      return undefined;
    }
  }

  private static isNotFoundError(error: Error | string | number | boolean | null | undefined | object) {
    const code = typeof error === "object" && error !== null && "code" in error ? error.code : undefined;
    return code === "NoSuchKey" || code === "ERR_S3_NO_SUCH_KEY";
  }

  /**
   * Saves a file to Minio.
   *
   * @param bucket the bucket to save to
   * @param filename the filename to save as
   * @param data the data to save
   * @returns true if the file was saved, false if the save failed
   */
  public static async saveFile(bucket: StorageBucket, filename: string, data: Buffer) {
    try {
      const s3file = StorageService.getFileRef(bucket, filename);
      await s3file.write(data);
      StorageService.CACHE.set(`${bucket}:${filename}`, data);
      return true;
    } catch (error) {
      StorageService.logger.error(`Failed to save file to S3: ${error}`);
      return false;
    }
  }

  /**
   * Removes a file from Minio.
   *
   * @param bucket the bucket to remove from
   * @param filename the filename to remove
   */
  public static async deleteFile(bucket: StorageBucket, filename: string) {
    try {
      const s3file = StorageService.getFileRef(bucket, filename);
      await s3file.delete();
      StorageService.CACHE.remove(`${bucket}:${filename}`);
    } catch (error) {
      StorageService.logger.error(`Failed to delete file from S3: ${error}`);
    }
  }

  public async initBuckets() {
    for (const bucket of Object.values(StorageBucket)) {
      try {
        await StorageService.S3_CLIENT.list(
          { maxKeys: 1 },
          {
            bucket: getS3BucketName(bucket),
          }
        );
      } catch (error) {
        StorageService.logger.warn(
          `S3 bucket not accessible (must exist already): ${getS3BucketName(bucket)} (${error})`
        );
      }
    }
  }
}
