async function testEndpoint(mintAddress, tokenSymbol) {
  console.log(`\n--- testing: ${tokenSymbol} (${mintAddress}) ---`);
  try {
    const response = await fetch(`http://localhost:3000/metadata/${mintAddress}`);
    const data = await response.json();

    if (response.ok) {
      console.log('✅ success:');
      console.log(data);
    } else {
      console.error(`❌ error (${response.status}):`);
      console.error(data);
    }
  } catch (error) {
    console.error('💥 critical error:', error.message);
  }
}

const tokens = [
  { symbol: 'ADX', address: 'AuQaustGiaqxRvj2gtCdrd22PBzTn8kM3kEPEkZCtuDw' },
  { symbol: 'FARTCOIN', address: '9BB6NFEcjBCtnNLFko2FqVQBq8HHM13kCyYcdQbgpump' },
  { symbol: 'PUMP', address: 'pumpCmXqMfrsAkQ5r49WcJnRayYRqmXz6ae8H7H9Dfn' }
];

(async () => {
  for (const token of tokens) {
    await testEndpoint(token.address, token.symbol);
  }
})();