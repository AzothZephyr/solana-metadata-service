import { Connection, PublicKey, AccountInfo } from '@solana/web3.js';
import { unpack, TokenMetadata as SplTokenMetadata } from '@solana/spl-token-metadata';
import { getMint, getExtensionTypes, ExtensionType, getMetadataPointerState, getTokenMetadata } from '@solana/spl-token';

// metadata program IDs
const METADATA_PROGRAMS = {
  METAPLEX: new PublicKey('metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s'), // metaplex standard
  TOKEN_2022: new PublicKey('TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'), // spl-token-2022 with extensions
  CORE: new PublicKey('CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d'), // metaplex core (newer standard)
} as const;

export interface TokenMetadata {
  name: string;
  symbol: string;
  uri: string;
  program: keyof typeof METADATA_PROGRAMS;
  rawData?: Buffer;
}

/**
 * attempts to read metadata from multiple programs
 * @param connection - solana RPC connection
 * @param mintAddress - the mint address of the SPL token
 * @returns Promise resolving to token metadata or null if not found
 */
export async function getSPLTokenMetadata(
  connection: Connection,
  mintAddress: string | PublicKey
): Promise<TokenMetadata | null> {
  const mintPubkey = typeof mintAddress === 'string'
    ? new PublicKey(mintAddress)
    : mintAddress;

  const mintInfo = await connection.getAccountInfo(mintPubkey);

  if (!mintInfo) {
    console.log('could not find mint account');
    return null;
  }

  // conditional logic based on program owner
  if (mintInfo.owner.equals(METADATA_PROGRAMS.TOKEN_2022)) {
    console.log('token 2022 program detected, attempting to fetch metadata...');
    let metadata = await getToken2022Metadata(connection, mintPubkey);
    if (metadata) {
      console.log('found metadata using token_2022 program');
      return metadata;
    }
    
    console.log('fallback to metaplex for token_2022');
    metadata = await getMetaplexMetadata(connection, mintPubkey);
    if (metadata) {
      console.log('found metadata using metaplex program');
      return metadata;
    }

  } else {
    console.log('standard spl token detected, attempting to fetch metadata...');
    let metadata = await getMetaplexMetadata(connection, mintPubkey);
    if (metadata) {
      console.log('found metadata using metaplex program');
      return metadata;
    }

    console.log('fallback to metaplex core');
    metadata = await getCoreMetadata(connection, mintPubkey);
    if (metadata) {
      console.log('found metadata using core program');
      return metadata;
    }
  }

  console.log('no metadata found across all supported programs');
  return null;
}


/**
 * reads metaplex standard metadata (raw account parsing)
 */
async function getMetaplexMetadata(
  connection: Connection,
  mintPubkey: PublicKey
): Promise<TokenMetadata | null> {
  try {
    // derive metadata PDA for metaplex
    const [metadataAddress] = await PublicKey.findProgramAddress(
      [
        Buffer.from('metadata'),
        METADATA_PROGRAMS.METAPLEX.toBuffer(),
        mintPubkey.toBuffer(),
      ],
      METADATA_PROGRAMS.METAPLEX
    );

    const accountInfo = await connection.getAccountInfo(metadataAddress);
    
    if (!accountInfo) {
      return null;
    }

    // parse metaplex metadata structure
    const metadata = parseMetaplexData(accountInfo.data);
    return {
      ...metadata,
      program: 'METAPLEX',
      rawData: accountInfo.data
    };

  } catch (error) {
    console.error('detailed error fetching metaplex metadata:', error);
    return null;
  }
}

/**
 * reads token-2022 metadata extensions
 */
async function getToken2022Metadata(
  connection: Connection,
  mintPubkey: PublicKey
): Promise<TokenMetadata | null> {
  try {
    const mint = await getMint(connection, mintPubkey, "confirmed", METADATA_PROGRAMS.TOKEN_2022);
    const extensions = getExtensionTypes(mint.tlvData);

    // handles tokens that have metadata pointer extension
    if (extensions.includes(ExtensionType.MetadataPointer)) {
        const metadataPointer = getMetadataPointerState(mint);
        if (metadataPointer && metadataPointer.metadataAddress) {
            const tokenMetadata = await getTokenMetadata(connection, metadataPointer.metadataAddress);
            if (tokenMetadata) {
                return {
                    name: tokenMetadata.name,
                    symbol: tokenMetadata.symbol,
                    uri: tokenMetadata.uri,
                    program: 'TOKEN_2022',
                };
            }
        }
    }

    // handles tokens that have the metadata extension
    if (extensions.includes(ExtensionType.TokenMetadata)) {
        const splMetadata: SplTokenMetadata = unpack(mint.tlvData);
        return {
            name: splMetadata.name,
            symbol: splMetadata.symbol,
            uri: splMetadata.uri,
            program: 'TOKEN_2022',
            rawData: mint.tlvData,
        };
    }
    
    console.log('no supported token-2022 metadata extension found for mint:', mintPubkey.toBase58());
    return null;

  } catch (error) {
    console.error('detailed error fetching token-2022 metadata:', error);
    return null;
  }
}

/**
 * reads metaplex core metadata
 */
async function getCoreMetadata(
  connection: Connection,
  mintPubkey: PublicKey
): Promise<TokenMetadata | null> {
  try {
    // core assets are stored directly at the mint address
    const accountInfo = await connection.getAccountInfo(mintPubkey);
    
    if (!accountInfo || !accountInfo.owner.equals(METADATA_PROGRAMS.CORE)) {
      return null;
    }

    const metadata = parseCoreData(accountInfo.data);
    return {
      ...metadata,
      program: 'CORE',
      rawData: accountInfo.data
    };

  } catch (error) {
    console.error('detailed error fetching core metadata:', error);
    return null;
  }
}

/**
 * parses metaplex metadata account data
 */
function parseMetaplexData(data: Buffer): { name: string; symbol: string; uri: string } {
  try {
    // metaplex metadata structure (simplified)
    // skip the key (1 byte) and update authority (32 bytes) and mint (32 bytes)
    let offset = 1 + 32 + 32;
    
    // read name length (4 bytes) then name
    const nameLen = data.readUInt32LE(offset);
    offset += 4;
    const name = data.slice(offset, offset + nameLen).toString('utf8').replace(/\0/g, '');
    offset += nameLen;
    
    // read symbol length (4 bytes) then symbol
    const symbolLen = data.readUInt32LE(offset);
    offset += 4;
    const symbol = data.slice(offset, offset + symbolLen).toString('utf8').replace(/\0/g, '');
    offset += symbolLen;
    
    // read uri length (4 bytes) then uri
    const uriLen = data.readUInt32LE(offset);
    offset += 4;
    const uri = data.slice(offset, offset + uriLen).toString('utf8').replace(/\0/g, '');
    
    return { name, symbol, uri };
    
  } catch (error) {
    console.log('error parsing metaplex data:', error);
    return { name: '', symbol: '', uri: '' };
  }
}


/**
 * parses metaplex core asset data
 */
function parseCoreData(data: Buffer): { name: string; symbol: string; uri: string } {
  try {
    // metaplex core has a different structure than standard metadata
    // this is a simplified implementation
    let offset = 0;
    
    // skip core asset header
    const key = data.readUInt8(offset);
    offset += 1;
    
    if (key !== 1) { // not a core asset
      return { name: '', symbol: '', uri: '' };
    }
    
    // skip owner (32 bytes) and update authority (33 bytes)
    offset += 32 + 33;
    
    // read name (variable length string)
    const nameLen = data.readUInt32LE(offset);
    offset += 4;
    const name = data.slice(offset, offset + nameLen).toString('utf8');
    offset += nameLen;
    
    // read uri (variable length string)
    const uriLen = data.readUInt32LE(offset);
    offset += 4;
    const uri = data.slice(offset, offset + uriLen).toString('utf8');
    
    return { 
      name, 
      symbol: '', // core assets don't always have symbols
      uri 
    };
    
  } catch (error) {
    console.log('error parsing core data:', error);
    return { name: '', symbol: '', uri: '' };
  }
}