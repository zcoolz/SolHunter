// Solana API utilities for token analysis
// Uses public Solana RPC and Helius for holder/contract data

const HELIUS_API_KEY = ''; // User can add their free Helius API key
const SOLANA_RPC = 'https://api.mainnet-beta.solana.com';
const HELIUS_RPC = HELIUS_API_KEY ? `https://mainnet.helius-rpc.com/?api-key=${HELIUS_API_KEY}` : null;

// Rugcheck.xyz API for contract safety
const RUGCHECK_API = 'https://api.rugcheck.xyz/v1';

// Get the best available RPC
const getRPC = () => HELIUS_RPC || SOLANA_RPC;

/**
 * Fetch token holder distribution
 * Returns top holders with percentages
 */
export async function fetchHolderAnalysis(tokenAddress) {
  try {
    // Try Helius first (more reliable, has getTokenLargestAccounts)
    const rpc = getRPC();

    const response = await fetch(rpc, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'getTokenLargestAccounts',
        params: [tokenAddress]
      })
    });

    const data = await response.json();
    if (!data.result?.value) return null;

    const holders = data.result.value;

    // Get total supply for percentage calculation
    const supplyResponse = await fetch(rpc, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'getTokenSupply',
        params: [tokenAddress]
      })
    });

    const supplyData = await supplyResponse.json();
    const totalSupply = parseFloat(supplyData.result?.value?.uiAmount || 0);

    if (totalSupply === 0) return null;

    // Calculate percentages for top holders
    const topHolders = holders.slice(0, 10).map((h, index) => ({
      rank: index + 1,
      address: h.address,
      amount: parseFloat(h.uiAmount || 0),
      percentage: (parseFloat(h.uiAmount || 0) / totalSupply) * 100
    }));

    // Calculate totals
    const top10Total = topHolders.reduce((sum, h) => sum + h.percentage, 0);
    const top1Pct = topHolders[0]?.percentage || 0;
    const top5Pct = topHolders.slice(0, 5).reduce((sum, h) => sum + h.percentage, 0);

    return {
      topHolders,
      top1Percentage: top1Pct,
      top5Percentage: top5Pct,
      top10Percentage: top10Total,
      totalSupply,
      holderCount: holders.length,
      // Risk flags
      isConcentrated: top1Pct > 50 || top5Pct > 80,
      devHoldsLarge: top1Pct > 20, // Likely dev if #1 holder has >20%
    };
  } catch (e) {
    console.warn('Holder analysis failed:', e);
    return null;
  }
}

/**
 * Detect bundle/coordinated buys at launch
 * Looks for multiple buys in same block or within seconds
 */
export async function detectBundleBuys(tokenAddress, creationTimestamp) {
  try {
    // Get recent transactions for the token
    const rpc = getRPC();

    const response = await fetch(rpc, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'getSignaturesForAddress',
        params: [tokenAddress, { limit: 50 }]
      })
    });

    const data = await response.json();
    if (!data.result) return null;

    const signatures = data.result;

    // Look for transactions in rapid succession (within 2 seconds)
    const rapidTxs = [];
    let lastBlockTime = null;
    let bundleCount = 0;

    for (const sig of signatures) {
      if (lastBlockTime !== null) {
        const timeDiff = Math.abs(sig.blockTime - lastBlockTime);
        if (timeDiff <= 2) {
          bundleCount++;
        }
      }
      lastBlockTime = sig.blockTime;
    }

    // Check for same-block transactions (strong bundle indicator)
    const blocks = new Map();
    signatures.forEach(sig => {
      const slot = sig.slot;
      blocks.set(slot, (blocks.get(slot) || 0) + 1);
    });

    const sameBlockTxs = Array.from(blocks.values()).filter(count => count > 2);
    const hasSameBlockBundle = sameBlockTxs.length > 0;

    return {
      totalEarlyTxs: signatures.length,
      rapidSuccessionCount: bundleCount,
      sameBlockBundles: sameBlockTxs.length,
      maxTxsInSingleBlock: Math.max(...blocks.values(), 0),
      isBundled: hasSameBlockBundle || bundleCount > 5,
      bundleRisk: hasSameBlockBundle ? 'HIGH' : bundleCount > 5 ? 'MEDIUM' : 'LOW'
    };
  } catch (e) {
    console.warn('Bundle detection failed:', e);
    return null;
  }
}

/**
 * Check contract safety using Rugcheck.xyz API
 * Returns mint/freeze authority status, LP info
 */
export async function fetchContractSafety(tokenAddress) {
  try {
    // First try Rugcheck API
    const rugcheckResponse = await fetch(`${RUGCHECK_API}/tokens/${tokenAddress}/report`);

    if (rugcheckResponse.ok) {
      const data = await rugcheckResponse.json();

      return {
        source: 'rugcheck',
        riskScore: data.score || 0,
        riskLevel: data.riskLevel || 'unknown',

        // Authority checks
        mintAuthority: data.mintAuthority || null,
        freezeAuthority: data.freezeAuthority || null,
        mintAuthorityRevoked: !data.mintAuthority || data.mintAuthority === null,
        freezeAuthorityRevoked: !data.freezeAuthority || data.freezeAuthority === null,

        // LP info
        lpLocked: data.lpLocked || false,
        lpLockedPct: data.lpLockedPercent || 0,
        lpBurned: data.lpBurned || false,

        // Risks array
        risks: data.risks || [],

        // Overall safety
        isSafe: data.score < 500 && !data.mintAuthority && !data.freezeAuthority,
        warnings: (data.risks || []).map(r => r.description || r.name)
      };
    }

    // Fallback to direct RPC check
    const rpc = getRPC();
    const mintResponse = await fetch(rpc, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'getAccountInfo',
        params: [tokenAddress, { encoding: 'jsonParsed' }]
      })
    });

    const mintData = await mintResponse.json();
    const parsed = mintData.result?.value?.data?.parsed?.info;

    if (parsed) {
      return {
        source: 'rpc',
        mintAuthority: parsed.mintAuthority || null,
        freezeAuthority: parsed.freezeAuthority || null,
        mintAuthorityRevoked: !parsed.mintAuthority,
        freezeAuthorityRevoked: !parsed.freezeAuthority,
        supply: parsed.supply,
        decimals: parsed.decimals,
        isSafe: !parsed.mintAuthority && !parsed.freezeAuthority,
        warnings: [
          parsed.mintAuthority ? 'Mint authority NOT revoked - can create more tokens' : null,
          parsed.freezeAuthority ? 'Freeze authority NOT revoked - can freeze your tokens' : null
        ].filter(Boolean)
      };
    }

    return null;
  } catch (e) {
    console.warn('Contract safety check failed:', e);
    return null;
  }
}

/**
 * Lookup creator history - find other tokens they've created
 * Helps identify serial ruggers
 */
export async function fetchCreatorHistory(creatorAddress) {
  try {
    // Use pump.fun API to find tokens by creator
    const response = await fetch(`https://frontend-api.pump.fun/coins/user-created-coins/${creatorAddress}?limit=20`);

    if (!response.ok) return null;

    const tokens = await response.json();

    if (!Array.isArray(tokens)) return null;

    // Analyze creator's track record
    const totalTokens = tokens.length;
    let ruggedCount = 0;
    let graduatedCount = 0;
    let activeCount = 0;

    const tokenHistory = tokens.map(t => {
      const isRugged = t.complete === false && t.market_cap < 1000; // Dead token
      const isGraduated = t.complete === true;

      if (isRugged) ruggedCount++;
      if (isGraduated) graduatedCount++;
      if (!isRugged && !isGraduated) activeCount++;

      return {
        tokenAddress: t.mint,
        symbol: t.symbol,
        name: t.name,
        createdAt: t.created_timestamp,
        marketCap: t.market_cap || 0,
        isGraduated,
        isRugged
      };
    });

    // Risk assessment
    const rugRate = totalTokens > 0 ? (ruggedCount / totalTokens) * 100 : 0;
    const isSerialCreator = totalTokens >= 5;
    const isSerialRugger = rugRate > 50 && totalTokens >= 3;

    return {
      creatorAddress,
      totalTokensCreated: totalTokens,
      ruggedCount,
      graduatedCount,
      activeCount,
      rugRate,
      isSerialCreator,
      isSerialRugger,
      riskLevel: isSerialRugger ? 'DANGER' : isSerialCreator && rugRate > 30 ? 'WARNING' : 'OK',
      recentTokens: tokenHistory.slice(0, 5)
    };
  } catch (e) {
    console.warn('Creator history lookup failed:', e);
    return null;
  }
}

/**
 * Verify Twitter account exists and get basic info
 * Uses nitter instances as Twitter API requires auth
 */
export async function verifyTwitterAccount(twitterUrl) {
  if (!twitterUrl) return null;

  try {
    // Extract handle from URL
    let handle = twitterUrl;
    if (twitterUrl.includes('twitter.com/') || twitterUrl.includes('x.com/')) {
      handle = twitterUrl.split('/').pop().split('?')[0];
    }

    if (!handle || handle.length < 1) return null;

    // Try to fetch from nitter (public Twitter mirror)
    // Multiple nitter instances for redundancy
    const nitterInstances = [
      'nitter.net',
      'nitter.1d4.us',
      'nitter.kavin.rocks'
    ];

    for (const instance of nitterInstances) {
      try {
        const response = await fetch(`https://${instance}/${handle}`, {
          headers: { 'User-Agent': 'Mozilla/5.0' }
        });

        if (response.ok) {
          const html = await response.text();

          // Check if account exists
          if (html.includes('User not found') || html.includes('does not exist')) {
            return {
              handle,
              exists: false,
              error: 'Account does not exist'
            };
          }

          // Check if suspended
          if (html.includes('suspended') || html.includes('Account suspended')) {
            return {
              handle,
              exists: false,
              suspended: true,
              error: 'Account suspended'
            };
          }

          // Try to extract follower count (very basic parsing)
          const followersMatch = html.match(/(\d+(?:,\d+)*)\s*Followers/i);
          const followers = followersMatch ? parseInt(followersMatch[1].replace(/,/g, '')) : null;

          // Check account age (look for join date)
          const joinMatch = html.match(/Joined\s+(\w+\s+\d{4})/i);
          const joinDate = joinMatch ? joinMatch[1] : null;

          return {
            handle,
            exists: true,
            followers,
            joinDate,
            isNew: followers !== null && followers < 100,
            isSuspicious: followers !== null && followers < 50,
            verified: true // We confirmed it exists
          };
        }
      } catch {
        continue; // Try next instance
      }
    }

    // If all nitter instances fail, return unknown status
    return {
      handle,
      exists: null,
      error: 'Could not verify - check manually'
    };
  } catch (e) {
    console.warn('Twitter verification failed:', e);
    return null;
  }
}

/**
 * Fetch fresh wallet detection
 * Check if early buyers are new wallets (sniper indicator)
 */
export async function detectFreshWallets(tokenAddress) {
  try {
    const rpc = getRPC();

    // Get token accounts (holders)
    const response = await fetch(rpc, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'getTokenLargestAccounts',
        params: [tokenAddress]
      })
    });

    const data = await response.json();
    if (!data.result?.value) return null;

    const holders = data.result.value.slice(0, 10);
    let freshWalletCount = 0;
    const walletAnalysis = [];

    // Check each top holder's wallet age
    for (const holder of holders) {
      const ownerResponse = await fetch(rpc, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'getSignaturesForAddress',
          params: [holder.address, { limit: 1, before: null }]
        })
      });

      const ownerData = await ownerResponse.json();
      const firstTx = ownerData.result?.[0];

      if (firstTx) {
        const walletAge = Date.now() / 1000 - firstTx.blockTime;
        const isNew = walletAge < 86400; // Less than 24 hours old

        if (isNew) freshWalletCount++;

        walletAnalysis.push({
          address: holder.address.slice(0, 8) + '...',
          ageHours: Math.round(walletAge / 3600),
          isNew
        });
      }
    }

    return {
      analyzedWallets: walletAnalysis.length,
      freshWalletCount,
      freshWalletPct: (freshWalletCount / walletAnalysis.length) * 100,
      isSuspicious: freshWalletCount >= 3,
      wallets: walletAnalysis
    };
  } catch (e) {
    console.warn('Fresh wallet detection failed:', e);
    return null;
  }
}

/**
 * Combined analysis - run all checks
 */
export async function runFullAnalysis(token) {
  const results = {
    tokenAddress: token.tokenAddress,
    symbol: token.symbol,
    timestamp: Date.now()
  };

  // Run analyses in parallel for speed
  const [holders, contract, creator, bundle] = await Promise.all([
    fetchHolderAnalysis(token.tokenAddress),
    fetchContractSafety(token.tokenAddress),
    token.creator ? fetchCreatorHistory(token.creator) : null,
    detectBundleBuys(token.tokenAddress, token.timestamp)
  ]);

  results.holders = holders;
  results.contract = contract;
  results.creator = creator;
  results.bundle = bundle;

  // Calculate overall risk score (0-100, higher = more risky)
  let riskScore = 0;
  const riskFactors = [];

  // Holder concentration risk
  if (holders?.top1Percentage > 50) {
    riskScore += 30;
    riskFactors.push('Single holder owns >50%');
  } else if (holders?.top1Percentage > 20) {
    riskScore += 15;
    riskFactors.push('Top holder owns >20%');
  }

  if (holders?.top10Percentage > 80) {
    riskScore += 20;
    riskFactors.push('Top 10 own >80%');
  }

  // Contract risk
  if (contract && !contract.mintAuthorityRevoked) {
    riskScore += 25;
    riskFactors.push('Mint authority NOT revoked');
  }

  if (contract && !contract.freezeAuthorityRevoked) {
    riskScore += 20;
    riskFactors.push('Freeze authority NOT revoked');
  }

  // Creator risk
  if (creator?.isSerialRugger) {
    riskScore += 40;
    riskFactors.push(`Serial rugger (${creator.rugRate.toFixed(0)}% rug rate)`);
  } else if (creator?.rugRate > 30) {
    riskScore += 20;
    riskFactors.push(`Creator has ${creator.rugRate.toFixed(0)}% rug rate`);
  }

  // Bundle risk
  if (bundle?.isBundled) {
    riskScore += 15;
    riskFactors.push('Coordinated launch buys detected');
  }

  results.riskScore = Math.min(100, riskScore);
  results.riskLevel = riskScore >= 60 ? 'DANGER' : riskScore >= 30 ? 'WARNING' : 'SAFE';
  results.riskFactors = riskFactors;

  return results;
}
