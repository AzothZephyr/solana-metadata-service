import { Router, Request, Response } from 'express';
import { Connection, PublicKey } from '@solana/web3.js';
import { getSPLTokenMetadata } from '../services/solana';
import { getCachedMetadata, setCachedMetadata } from '../services/cache';

const router = Router();
const connection = new Connection(process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com');

router.get('/:mintAddress', async (req: Request, res: Response) => {
  const { mintAddress } = req.params;

  if (!mintAddress) {
    return res.status(400).json({ error: 'mint address is required' });
  }

  try {
    const useCache = process.env.ENABLE_CACHE === 'true';

    // 1. check cache first (if enabled)
    if (useCache) {
      const cachedMetadata = await getCachedMetadata(mintAddress);
      if (cachedMetadata) {
        const { rawData, ...rest } = cachedMetadata;
        return res.json(rest);
      }
    }

    // 2. if cache miss or disabled, fetch from solana
    const mintPubkey = new PublicKey(mintAddress);
    const metadata = await getSPLTokenMetadata(connection, mintPubkey);

    if (metadata) {
      // 3. store in cache for future requests (if enabled)
      if (useCache) {
        await setCachedMetadata(mintAddress, metadata);
      }
      
      const { rawData, ...rest } = metadata;
      res.json(rest);
    } else {
      res.status(404).json({ error: `metadata not found for mint address: ${mintAddress}` });
    }
  } catch (error) {
    console.error('error fetching metadata:', error);
    if (error instanceof Error && error.message.includes('Invalid public key')) {
        return res.status(400).json({ error: 'invalid mint address provided' });
    }
    res.status(500).json({ error: 'an internal error occurred while fetching metadata' });
  }
});

export default router;