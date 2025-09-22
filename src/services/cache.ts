import dotenv from 'dotenv';
import { createClient, RedisClientType } from 'redis';
import { TokenMetadata } from './solana';

dotenv.config();

const CACHE_EXPIRATION_SECONDS = 86400; // 1 day

let redisClient: RedisClientType | null = null;
let isRedisReady = false;

async function getClient(): Promise<RedisClientType> {
  if (redisClient && isRedisReady) {
    return redisClient;
  }

  const client = createClient({
    url: process.env.REDIS_URL || 'redis://localhost:6379'
  });

  client.on('error', (err) => {
    console.error('redis client error:', err);
    isRedisReady = false;
  });

  client.on('ready', () => {
    console.log('redis client is ready.');
    isRedisReady = true;
  });

  client.on('end', () => {
    console.log('redis client connection closed.');
    isRedisReady = false;
  });

  try {
    await client.connect();
    redisClient = client as RedisClientType;
    return redisClient;
  } catch (error) {
    console.error('failed to connect to redis:', error);
    throw error;
  }
}

/**
 * retrieves token metadata from the cache.
 * @param mintAddress - the mint address to use as the cache key.
 * @returns the cached metadata, or null if not found.
 */
export async function getCachedMetadata(mintAddress: string): Promise<TokenMetadata | null> {
  try {
    const client = await getClient();
    const cachedData = await client.get(mintAddress);

    if (cachedData) {
      console.log(`cache hit for: ${mintAddress}`);
      return JSON.parse(cachedData) as TokenMetadata;
    }

    console.log(`cache miss for: ${mintAddress}`);
    return null;
  } catch (error) {
    console.error(`error getting from cache:`, error);
    return null; // fail gracefully by returning null
  }
}

/**
 * stores token metadata in the cache with a 1-day expiration.
 * @param mintAddress - the mint address to use as the cache key.
 * @param metadata - the metadata object to store.
 */
export async function setCachedMetadata(mintAddress: string, metadata: TokenMetadata): Promise<void> {
  try {
    const client = await getClient();
    await client.set(mintAddress, JSON.stringify(metadata), {
      EX: CACHE_EXPIRATION_SECONDS
    });
    console.log(`cache set for: ${mintAddress}`);
  } catch (error) {
    console.error(`error setting cache:`, error);
    // fail gracefully
  }
}

// initialize the connection on startup
getClient().catch(console.error);