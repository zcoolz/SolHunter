import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import TokenList from './components/TokenList.jsx';
import TokenDetails from './components/TokenDetails.jsx';
import TokenAnalysis from './components/TokenAnalysis.jsx';
import PriceChart from './components/PriceChart.jsx';
import ScannerLog from './components/ScannerLog.jsx';
import FilterPanel from './components/FilterPanel.jsx';
import TradePanel from './components/TradePanel.jsx';
import GoldPanner from './components/GoldPanner.jsx';
import { calculateScore } from './scoring.js';
import { fetchContractSafety, fetchCreatorHistory } from './solanaApi.js';
import {
  playNewToken,
  playNearGraduation,
  playGraduation,
  playConnected,
  playDisconnected,
  playError,
  playRug,
  resumeAudio
} from './sounds.js';
import './App.css';

// Pump.fun websocket URL
const PUMPFUN_WS = 'wss://pumpportal.fun/api/data';
const DEXSCREENER_API = 'https://api.dexscreener.com/latest/dex';
const PUMPFUN_API = 'https://frontend-api.pump.fun/coins';
const COINGECKO_API = 'https://api.coingecko.com/api/v3';

// Known CEX names to detect
const CEX_NAMES = ['mexc', 'binance', 'coinbase', 'kucoin', 'gate', 'bybit', 'okx', 'htx', 'bitget', 'kraken'];

// Pump.fun bonding curve constants
// Virtual SOL starts at ~30 SOL (artificial), real SOL starts at 0
// Graduation happens when ~85 real SOL is deposited (793M tokens sold)
const VIRTUAL_SOL_START = 30; // Virtual SOL baseline
const GRADUATION_REAL_SOL = 85; // Real SOL needed for graduation
const NEAR_GRADUATION_REAL_SOL = 65; // Alert when approaching (~75%)
const RUG_DROP_THRESHOLD = 0.5; // 50% drop from peak = rug

// LocalStorage keys
const STORAGE_KEYS = {
  PUMP_TOKENS: 'solhunter_pump_tokens',
  WATCHLIST: 'solhunter_watchlist',
  CANDIDATES: 'solhunter_candidates', // Graduated tokens
  FILTERS: 'solhunter_filters',
  HOLDINGS: 'solhunter_holdings', // Tokens user has bought
  PRICE_ALERTS: 'solhunter_price_alerts', // Custom price alerts
  RUG_PATTERNS: 'solhunter_rug_patterns' // Learned patterns from marked rugs
};

// Load from localStorage with fallback
const loadFromStorage = (key, fallback) => {
  try {
    const stored = localStorage.getItem(key);
    return stored ? JSON.parse(stored) : fallback;
  } catch {
    return fallback;
  }
};

// Save to localStorage
const saveToStorage = (key, data) => {
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch (e) {
    console.warn('Failed to save to localStorage:', e);
  }
};

function App() {
  const [candidates, setCandidates] = useState(() => loadFromStorage(STORAGE_KEYS.CANDIDATES, []));
  const [watchlist, setWatchlist] = useState(() => loadFromStorage(STORAGE_KEYS.WATCHLIST, []));
  const [holdings, setHoldings] = useState(() => loadFromStorage(STORAGE_KEYS.HOLDINGS, [])); // Tokens user bought
  const [selectedToken, setSelectedToken] = useState(null);
  const [logs, setLogs] = useState([]);
  const [isScanning, setIsScanning] = useState(false);
  const [pumpTokens, setPumpTokens] = useState(() => {
    // Load saved tokens
    const saved = loadFromStorage(STORAGE_KEYS.PUMP_TOKENS, []);
    // Also load holdings to ensure we never filter out held tokens
    const savedHoldings = loadFromStorage(STORAGE_KEYS.HOLDINGS, []);
    const holdingAddresses = new Set(savedHoldings.map(h => h.tokenAddress));
    const now = Date.now();
    return saved.filter(t => {
      // NEVER remove tokens user is holding!
      if (holdingAddresses.has(t.tokenAddress)) return true;

      // Remove rugged tokens (unless held - checked above)
      if (t.isRugged) return false;
      // Remove graduated tokens (they're in candidates now)
      if (t.source === 'graduated' || t.graduatedAt) return false;

      // Simple: keep tokens less than 20 minutes old on load
      const ageMinutes = (now - t.timestamp) / 60000;
      return ageMinutes < 20;
    });
  });
  const [soundEnabled, setSoundEnabled] = useState(true);
  const soundEnabledRef = useRef(true); // Ref for callbacks to read current value
  const [filters, setFilters] = useState(() => loadFromStorage(STORAGE_KEYS.FILTERS, {
    // Pump.fun filters - Balanced defaults
    requireTwitter: false,
    requireTelegram: false,
    requireWebsite: false,
    minScore: 40, // Filter out F and low D grades
    hideLowGrades: true, // Hide D and F grades from list
    // DEX token filters
    minLiquidity: 1000,
    requireMintRevoked: true,
    requireFreezeRevoked: true,
    maxRiskScore: 50,
    maxTop10HolderPct: 50
  }));
  const [activeTab, setActiveTab] = useState('candidates');
  const [ws, setWs] = useState(null);
  const [stats, setStats] = useState({
    pumpTokens: 0,
    candidates: 0,
    graduations: 0
  });
  const [recentTrades, setRecentTrades] = useState([]); // Track recent trades for chart
  const [serialRuggerAlerts, setSerialRuggerAlerts] = useState([]); // Track serial rugger alerts for banner
  const [priceAlerts, setPriceAlerts] = useState(() => loadFromStorage(STORAGE_KEYS.PRICE_ALERTS, []));
  const triggeredAlertsRef = useRef(new Set()); // Track which alerts have fired

  // Collapsible panel states
  const [collapsedPanels, setCollapsedPanels] = useState({
    panner: false,
    info: false, // Combined details + chart panel
    trade: false
  });

  const togglePanel = (panel) => {
    setCollapsedPanels(prev => ({ ...prev, [panel]: !prev[panel] }));
  };

  // Tab for combined info panel (details vs chart)
  const [infoTab, setInfoTab] = useState('details');

  // Grade order for sorting (higher = better)
  const gradeOrder = { 'A+': 6, 'A': 5, 'B': 4, 'C': 3, 'D': 2, 'F': 1 };

  // Filtered pump tokens (apply pump.fun specific filters)
  const filteredPumpTokens = useMemo(() => {
    // Get holdings addresses - always show these regardless of filters
    const holdingAddresses = new Set(holdings.map(h => h.tokenAddress));

    return [...pumpTokens]
      .filter(t => {
        // Filter out rugged tokens from display
        if (t.isRugged) return false;

        // ALWAYS show tokens user is holding (bypass all filters)
        if (holdingAddresses.has(t.tokenAddress)) return true;

        if (filters.requireTwitter && !t.twitter) return false;
        if (filters.requireTelegram && !t.telegram) return false;
        if (filters.requireWebsite && !t.website) return false;
        // Min score filter
        if (filters.minScore > 0) {
          const scoreData = calculateScore(t);
          if (scoreData.score < filters.minScore) return false;
        }
        // Hide D and F grades
        if (filters.hideLowGrades) {
          const scoreData = calculateScore(t);
          if (scoreData.grade === 'D' || scoreData.grade === 'F') return false;
        }
        return true;
      })
      .sort((a, b) => {
        // Holdings always at top
        const aHeld = holdingAddresses.has(a.tokenAddress);
        const bHeld = holdingAddresses.has(b.tokenAddress);
        if (aHeld && !bHeld) return -1;
        if (bHeld && !aHeld) return 1;

        // Sort by grade first (A+ > A > B > C > D > F)
        const scoreA = calculateScore(a);
        const scoreB = calculateScore(b);
        const gradeA = gradeOrder[scoreA.grade] || 0;
        const gradeB = gradeOrder[scoreB.grade] || 0;
        if (gradeB !== gradeA) return gradeB - gradeA;
        // Within same grade, sort by SOL deposited
        return (b.realSolInBondingCurve || 0) - (a.realSolInBondingCurve || 0);
      });
  }, [pumpTokens, holdings, filters.requireTwitter, filters.requireTelegram, filters.requireWebsite, filters.minScore, filters.hideLowGrades]);

  // Track tokens we're monitoring for graduation
  const trackedTokensRef = useRef(new Map()); // mint -> token data
  const subscribedTokensRef = useRef(new Set()); // mints we've subscribed to
  const nearGradAlertedRef = useRef(new Set()); // tokens we've already alerted for
  const peakBondingCurveRef = useRef(new Map()); // mint -> peak BC SOL (for rug detection)
  const rugAlertedRef = useRef(new Set()); // tokens we've already alerted for rug
  const graduatedRef = useRef(new Set()); // tokens that have graduated (prevent duplicate handling)
  const initialTokensLoadedRef = useRef(false); // Track if we've loaded initial tokens

  // Initialize graduatedRef from candidates on mount (prevents re-adding graduated tokens after refresh)
  useEffect(() => {
    candidates.forEach(c => {
      if (c.source === 'graduated' || c.graduatedAt) {
        graduatedRef.current.add(c.tokenAddress);
      }
    });
  }, []); // Only run once on mount

  // Save pump tokens to localStorage when they change (debounced)
  useEffect(() => {
    const timeout = setTimeout(() => {
      saveToStorage(STORAGE_KEYS.PUMP_TOKENS, pumpTokens);
    }, 1000); // Debounce 1 second
    return () => clearTimeout(timeout);
  }, [pumpTokens]);

  // Save watchlist to localStorage
  useEffect(() => {
    saveToStorage(STORAGE_KEYS.WATCHLIST, watchlist);
  }, [watchlist]);

  // Save candidates to localStorage
  useEffect(() => {
    saveToStorage(STORAGE_KEYS.CANDIDATES, candidates);
  }, [candidates]);

  // Save holdings to localStorage
  useEffect(() => {
    saveToStorage(STORAGE_KEYS.HOLDINGS, holdings);
  }, [holdings]);

  // Save filters to localStorage
  useEffect(() => {
    saveToStorage(STORAGE_KEYS.FILTERS, filters);
  }, [filters]);

  // Save price alerts to localStorage
  useEffect(() => {
    saveToStorage(STORAGE_KEYS.PRICE_ALERTS, priceAlerts);
  }, [priceAlerts]);

  // Keep soundEnabledRef in sync with state (for websocket callbacks)
  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  // Add log entry (defined early so other callbacks can use it)
  const addLog = useCallback((message, type = 'info') => {
    const timestamp = new Date().toLocaleTimeString();
    setLogs(prev => [...prev.slice(-200), { timestamp, message, type }]);
  }, []);

  // Add token to holdings (user bought it)
  const addToHoldings = useCallback((token) => {
    setHoldings(prev => {
      const exists = prev.some(t => t.tokenAddress === token.tokenAddress);
      if (exists) return prev;
      const holding = {
        ...token,
        boughtAt: Date.now(),
        boughtPrice: token.realSolInBondingCurve || 0, // Track entry point
        peakSinceBuy: token.realSolInBondingCurve || 0
      };
      addLog(`[HOLDING] Added $${token.symbol} to portfolio`, 'success');
      return [holding, ...prev];
    });
  }, [addLog]);

  // Remove from holdings (and mark as rugged if it was rugged)
  const removeFromHoldings = useCallback((tokenAddress) => {
    setHoldings(prev => {
      const token = prev.find(t => t.tokenAddress === tokenAddress);
      if (token) {
        addLog(`[HOLDING] Removed $${token.symbol} from portfolio`, 'warning');
        // If the holding was rugged, also mark it in pumpTokens so it gets filtered
        if (token.isRugged) {
          setPumpTokens(prevPump => prevPump.map(t =>
            t.tokenAddress === tokenAddress ? { ...t, isRugged: true } : t
          ));
        }
      }
      return prev.filter(t => t.tokenAddress !== tokenAddress);
    });
  }, [addLog]);

  // Manually mark a token as rugged (syncs across holdings and pumpTokens)
  // Also learns patterns from the rugged token to improve future detection
  const markAsRugged = useCallback((tokenAddress) => {
    let ruggedToken = null;

    // Mark in pumpTokens and capture the token data
    setPumpTokens(prev => prev.map(t => {
      if (t.tokenAddress === tokenAddress) {
        ruggedToken = t;
        addLog(`[RUG] Manually marked $${t.symbol} as rugged`, 'error');
        return { ...t, isRugged: true };
      }
      return t;
    }));

    // Mark in holdings
    setHoldings(prev => prev.map(h => {
      if (h.tokenAddress === tokenAddress) {
        if (!ruggedToken) ruggedToken = h;
        return { ...h, isRugged: true, alertedRug: true };
      }
      return h;
    }));

    // Add to rugged alert set
    rugAlertedRef.current.add(tokenAddress);

    // Learn patterns from this rug for future detection
    if (ruggedToken) {
      const patterns = loadFromStorage(STORAGE_KEYS.RUG_PATTERNS, {
        creators: {}, // Track creator addresses and their rug count
        namePatterns: [], // Common scam name patterns
        stats: { totalRugs: 0, avgAge: 0, avgPeakSol: 0 }
      });

      // Track creator address
      if (ruggedToken.creator) {
        patterns.creators[ruggedToken.creator] = (patterns.creators[ruggedToken.creator] || 0) + 1;
        if (patterns.creators[ruggedToken.creator] >= 2) {
          addLog(`[LEARN] Creator ${ruggedToken.creator.slice(0, 8)}... has ${patterns.creators[ruggedToken.creator]} rugs - flagged as serial rugger`, 'warning');
        }
      }

      // Update aggregate stats
      patterns.stats.totalRugs++;
      const tokenAge = ruggedToken.age || 0;
      const peakSol = ruggedToken.peakRealSol || ruggedToken.realSolInBondingCurve || 0;
      patterns.stats.avgAge = ((patterns.stats.avgAge * (patterns.stats.totalRugs - 1)) + tokenAge) / patterns.stats.totalRugs;
      patterns.stats.avgPeakSol = ((patterns.stats.avgPeakSol * (patterns.stats.totalRugs - 1)) + peakSol) / patterns.stats.totalRugs;

      saveToStorage(STORAGE_KEYS.RUG_PATTERNS, patterns);
      addLog(`[LEARN] Rug pattern recorded (#${patterns.stats.totalRugs}). Avg rug age: ${Math.round(patterns.stats.avgAge)}min, Peak SOL: ${patterns.stats.avgPeakSol.toFixed(1)}`, 'info');
    }
  }, [addLog]);

  // Mark token socials as verified/unverified
  const verifySocials = useCallback((tokenAddress, verified) => {
    setPumpTokens(prev => prev.map(t => {
      if (t.tokenAddress === tokenAddress) {
        if (verified) {
          addLog(`[VERIFIED] Marked $${t.symbol} socials as verified`, 'success');
        }
        return { ...t, socialsVerified: verified };
      }
      return t;
    }));
    // Also update in holdings if present
    setHoldings(prev => prev.map(h => {
      if (h.tokenAddress === tokenAddress) {
        return { ...h, socialsVerified: verified };
      }
      return h;
    }));
  }, [addLog]);

  // Remove token from candidates list
  const removeFromCandidates = useCallback((tokenAddress) => {
    setCandidates(prev => {
      const token = prev.find(t => t.tokenAddress === tokenAddress);
      if (token) {
        addLog(`[REMOVED] $${token.symbol} removed from candidates`, 'warning');
      }
      return prev.filter(t => t.tokenAddress !== tokenAddress);
    });
  }, [addLog]);

  // Mark token as CEX listed (one-click MEXC since they list all pump tokens)
  const markCexListed = useCallback((tokenAddress, cexName = 'MEXC') => {
    const upperCex = cexName.toUpperCase().trim();

    setPumpTokens(prev => prev.map(t => {
      if (t.tokenAddress === tokenAddress) {
        const existing = t.cexListings || [];
        if (!existing.includes(upperCex)) {
          addLog(`[CEX] Marked $${t.symbol} as listed on ${upperCex}!`, 'success');
          if (soundEnabled) playGraduation();
          return { ...t, cexListings: [...existing, upperCex] };
        }
        return t;
      }
      return t;
    }));

    setHoldings(prev => prev.map(h => {
      if (h.tokenAddress === tokenAddress) {
        const existing = h.cexListings || [];
        if (!existing.includes(upperCex)) {
          return { ...h, cexListings: [...existing, upperCex] };
        }
        return h;
      }
      return h;
    }));

    setCandidates(prev => prev.map(c => {
      if (c.tokenAddress === tokenAddress) {
        const existing = c.cexListings || [];
        if (!existing.includes(upperCex)) {
          return { ...c, cexListings: [...existing, upperCex] };
        }
        return c;
      }
      return c;
    }));
  }, [addLog, soundEnabled]);

  // Add price alert
  const addPriceAlert = useCallback((token, targetPrice, direction) => {
    const alert = {
      id: Date.now(),
      tokenAddress: token.tokenAddress,
      symbol: token.symbol,
      targetPrice,
      direction, // 'above' or 'below'
      currentPrice: token.priceUsd || token.realSolInBondingCurve || 0,
      createdAt: Date.now()
    };
    setPriceAlerts(prev => [alert, ...prev]);
    addLog(`[ALERT] Set price alert for $${token.symbol} ${direction} $${targetPrice}`, 'info');
  }, [addLog]);

  // Remove price alert
  const removePriceAlert = useCallback((alertId) => {
    setPriceAlerts(prev => prev.filter(a => a.id !== alertId));
    triggeredAlertsRef.current.delete(alertId);
  }, []);

  // Export all data to JSON file
  const exportData = useCallback(() => {
    const data = {
      exportedAt: new Date().toISOString(),
      version: '1.0',
      pumpTokens,
      candidates,
      holdings,
      watchlist,
      priceAlerts,
      filters
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `solhunter-backup-${Date.now()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    addLog('[EXPORT] Data exported successfully', 'success');
  }, [pumpTokens, candidates, holdings, watchlist, priceAlerts, filters, addLog]);

  // Import data from JSON file
  const importData = useCallback((file) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = JSON.parse(e.target.result);
        if (data.pumpTokens) setPumpTokens(data.pumpTokens);
        if (data.candidates) setCandidates(data.candidates);
        if (data.holdings) setHoldings(data.holdings);
        if (data.watchlist) setWatchlist(data.watchlist);
        if (data.priceAlerts) setPriceAlerts(data.priceAlerts);
        if (data.filters) setFilters(data.filters);
        addLog(`[IMPORT] Data imported from ${data.exportedAt || 'backup'}`, 'success');
      } catch (err) {
        addLog('[IMPORT] Failed to import - invalid file', 'error');
      }
    };
    reader.readAsText(file);
  }, [addLog]);

  // Fetch DEXScreener data for graduated tokens + check for CEX listings
  const updateGraduatedTokenPrices = useCallback(async () => {
    const graduatedTokens = candidates.filter(t => t.source === 'graduated');
    if (graduatedTokens.length === 0) return;

    for (const token of graduatedTokens.slice(0, 10)) { // Limit to 10 per cycle
      try {
        const response = await fetch(`${DEXSCREENER_API}/tokens/${token.tokenAddress}`);
        if (!response.ok) continue;
        const data = await response.json();
        const pairs = data.pairs || [];
        const pair = pairs[0];
        if (!pair) continue;

        // Check all pairs for CEX listings (MEXC, Binance, etc.)
        const cexListings = [];
        for (const p of pairs) {
          const dexName = (p.dexId || p.exchange || '').toLowerCase();
          const matchedCex = CEX_NAMES.find(cex => dexName.includes(cex));
          if (matchedCex && !cexListings.includes(matchedCex.toUpperCase())) {
            cexListings.push(matchedCex.toUpperCase());
          }
        }

        // Alert if new CEX listing detected
        if (cexListings.length > 0 && !token.cexListings?.length) {
          addLog(`[CEX LISTING] $${token.symbol} listed on ${cexListings.join(', ')}!`, 'success');
          if (soundEnabled) playGraduation();
        }

        setCandidates(prev => prev.map(t => {
          if (t.tokenAddress === token.tokenAddress) {
            const newPrice = parseFloat(pair.priceUsd) || 0;

            return {
              ...t,
              priceUsd: newPrice,
              liquidity: pair.liquidity?.usd || t.liquidity,
              volume24h: pair.volume?.h24 || t.volume24h,
              marketCap: pair.marketCap || t.marketCap,
              priceChange24h: pair.priceChange?.h24 || 0,
              lastUpdated: Date.now(),
              cexListings: cexListings.length > 0 ? cexListings : t.cexListings,
              pairCount: pairs.length
            };
          }
          return t;
        }));

        // Also update holdings if this token is held
        setHoldings(prev => prev.map(h => {
          if (h.tokenAddress === token.tokenAddress) {
            return {
              ...h,
              priceUsd: parseFloat(pair.priceUsd) || h.priceUsd,
              lastUpdated: Date.now(),
              cexListings: cexListings.length > 0 ? cexListings : h.cexListings
            };
          }
          return h;
        }));
      } catch (e) {
        // Silently fail individual token updates
      }
    }
  }, [candidates, addLog, soundEnabled]);

  // Check pump.fun tokens for CEX listings (tokens can get CEX listed before graduation!)
  const checkPumpTokenCexListings = useCallback(async () => {
    // Only check high-value pump tokens (>20 SOL) - likely CEX targets
    const highValuePump = pumpTokens.filter(t =>
      (t.realSolInBondingCurve || 0) >= 20 && !t.cexListings?.length
    );
    if (highValuePump.length === 0) return;

    for (const token of highValuePump.slice(0, 5)) { // Limit to 5 per cycle
      try {
        const response = await fetch(`${DEXSCREENER_API}/tokens/${token.tokenAddress}`);
        if (!response.ok) continue;
        const data = await response.json();
        const pairs = data.pairs || [];
        if (pairs.length === 0) continue;

        // Check all pairs for CEX listings
        const cexListings = [];
        for (const p of pairs) {
          const dexName = (p.dexId || p.exchange || '').toLowerCase();
          const matchedCex = CEX_NAMES.find(cex => dexName.includes(cex));
          if (matchedCex && !cexListings.includes(matchedCex.toUpperCase())) {
            cexListings.push(matchedCex.toUpperCase());
          }
        }

        if (cexListings.length > 0) {
          addLog(`[CEX LISTING] $${token.symbol} listed on ${cexListings.join(', ')} while still on bonding curve!`, 'success');
          if (soundEnabled) playGraduation();

          setPumpTokens(prev => prev.map(t => {
            if (t.tokenAddress === token.tokenAddress) {
              return { ...t, cexListings };
            }
            return t;
          }));

          // Also update holdings
          setHoldings(prev => prev.map(h => {
            if (h.tokenAddress === token.tokenAddress) {
              return { ...h, cexListings };
            }
            return h;
          }));
        }
      } catch (e) {
        // Silently fail
      }
    }
  }, [pumpTokens, addLog, soundEnabled]);

  // Scan for recently graduated tokens from pump.fun (finds tokens like VCASH)
  const scanRecentGraduates = useCallback(async () => {
    try {
      // Pump.fun API endpoint for graduated/completed tokens
      // Try multiple approaches to find graduates
      const endpoints = [
        'https://frontend-api.pump.fun/coins?offset=0&limit=50&sort=last_trade_timestamp&order=DESC&includeNsfw=false&complete=true',
        'https://frontend-api.pump.fun/coins/king-of-the-hill?includeNsfw=false'
      ];

      for (const endpoint of endpoints) {
        try {
          const response = await fetch(endpoint);
          if (!response.ok) continue;
          const data = await response.json();

          // Handle both array response and object with coins property
          const coins = Array.isArray(data) ? data : (data.coins || data.data || []);

          let addedCount = 0;
          for (const coin of coins.slice(0, 20)) { // Process top 20
            // Check if this token graduated (complete = true means graduated)
            const isGraduated = coin.complete === true ||
              coin.raydium_pool !== undefined ||
              (coin.bonding_curve_percentage && coin.bonding_curve_percentage >= 100);

            if (!isGraduated) continue;

            const tokenAddress = coin.mint || coin.address || coin.tokenAddress;
            if (!tokenAddress) continue;

            // Skip if we already have this token
            if (graduatedRef.current.has(tokenAddress)) continue;
            if (candidates.some(c => c.tokenAddress === tokenAddress)) continue;

            // This is a new graduated token we haven't seen!
            graduatedRef.current.add(tokenAddress);

            const graduatedToken = {
              tokenAddress,
              symbol: coin.symbol || '???',
              name: coin.name || 'Unknown',
              creator: coin.creator || coin.traderPublicKey,
              twitter: coin.twitter || null,
              telegram: coin.telegram || null,
              website: coin.website || null,
              image: coin.image_uri || coin.image || null,
              description: coin.description || null,
              marketCap: coin.usd_market_cap || coin.market_cap || 0,
              timestamp: coin.created_timestamp ? new Date(coin.created_timestamp).getTime() : Date.now(),
              source: 'graduated',
              graduatedAt: Date.now(),
              raydiumPool: coin.raydium_pool || true
            };

            setCandidates(prev => {
              if (prev.some(c => c.tokenAddress === tokenAddress)) return prev;
              return [graduatedToken, ...prev].slice(0, 100);
            });

            addedCount++;
            addLog(`[GRADUATE FOUND] $${graduatedToken.symbol} - Recently graduated to Raydium!`, 'success');

            // Fetch more details from DexScreener
            try {
              const dexResponse = await fetch(`${DEXSCREENER_API}/tokens/${tokenAddress}`);
              if (dexResponse.ok) {
                const dexData = await dexResponse.json();
                const pair = dexData.pairs?.[0];
                if (pair) {
                  setCandidates(prev => prev.map(c => {
                    if (c.tokenAddress === tokenAddress) {
                      return {
                        ...c,
                        priceUsd: parseFloat(pair.priceUsd) || 0,
                        liquidity: pair.liquidity?.usd || 0,
                        volume24h: pair.volume?.h24 || 0,
                        marketCap: pair.marketCap || c.marketCap,
                        priceChange24h: pair.priceChange?.h24 || 0
                      };
                    }
                    return c;
                  }));
                }
              }
            } catch (e) {
              // DexScreener fetch failed, continue anyway
            }
          }

          if (addedCount > 0) {
            addLog(`[GRADUATE SCAN] Found ${addedCount} new graduated tokens`, 'info');
            if (soundEnabled && addedCount > 0) playGraduation();
          }

          // If we got results from this endpoint, don't try others
          if (coins.length > 0) break;

        } catch (e) {
          console.error('[Graduate Scan] Endpoint failed:', endpoint, e.message);
        }
      }
    } catch (e) {
      console.error('[Graduate Scan] Failed:', e.message);
    }
  }, [candidates, addLog, soundEnabled]);

  // Check price alerts against current prices
  const checkPriceAlerts = useCallback(() => {
    const allTokens = [...pumpTokens, ...candidates, ...holdings];

    priceAlerts.forEach(alert => {
      if (triggeredAlertsRef.current.has(alert.id)) return;

      const token = allTokens.find(t => t.tokenAddress === alert.tokenAddress);
      if (!token) return;

      const currentPrice = token.priceUsd || token.realSolInBondingCurve || 0;
      let triggered = false;

      if (alert.direction === 'above' && currentPrice >= alert.targetPrice) {
        triggered = true;
      } else if (alert.direction === 'below' && currentPrice <= alert.targetPrice) {
        triggered = true;
      }

      if (triggered) {
        triggeredAlertsRef.current.add(alert.id);
        addLog(`[PRICE ALERT] $${alert.symbol} hit ${alert.direction} $${alert.targetPrice}! Current: $${currentPrice.toFixed(6)}`, 'spike');
        if (soundEnabled) playNearGraduation();
      }
    });
  }, [priceAlerts, pumpTokens, candidates, holdings, addLog, soundEnabled]);

  // Fetch token metadata from pump.fun API to get social links + graduation status
  const fetchTokenMetadata = useCallback(async (tokenAddress) => {
    try {
      const response = await fetch(`${PUMPFUN_API}/${tokenAddress}`);
      if (!response.ok) return null;
      const data = await response.json();
      // Check multiple possible field names for socials
      const twitter = data.twitter || data.twitterLink || data.twitter_link || data.socials?.twitter || null;
      const telegram = data.telegram || data.telegramLink || data.telegram_link || data.socials?.telegram || null;
      const website = data.website || data.websiteLink || data.website_link || data.socials?.website || data.url || null;

      // Check if token has graduated (complete = true, or bonding curve at 100%)
      const isGraduated = data.complete === true || data.graduated === true ||
        (data.bonding_curve_percentage && data.bonding_curve_percentage >= 100) ||
        (data.bondingCurvePercentage && data.bondingCurvePercentage >= 100) ||
        data.raydium_pool !== undefined || data.raydiumPool !== undefined;

      // Log if we found socials (helps debug)
      if (twitter || telegram || website) {
        console.log(`[Metadata] ${tokenAddress.slice(0,8)}... has socials:`, { twitter, telegram, website });
      }
      if (isGraduated) {
        console.log(`[Metadata] ${tokenAddress.slice(0,8)}... has GRADUATED!`);
      }

      return {
        twitter,
        telegram,
        website,
        description: data.description || null,
        image: data.image_uri || data.image || data.imageUri || null,
        isGraduated
      };
    } catch (e) {
      console.error('[Metadata] Fetch failed:', e.message);
      return null;
    }
  }, []);

  // Handle token graduation
  const handleGraduation = useCallback((token) => {
    // Note: graduatedRef is already set by the caller to prevent race conditions
    // We just need to do the actual graduation work here
    addLog(`[GRADUATED] $${token.symbol} graduated to Raydium!`, 'success');
    if (soundEnabled) playGraduation();
    setStats(prev => ({ ...prev, graduations: prev.graduations + 1 }));

    // Remove from pump tokens
    setPumpTokens(prev => prev.filter(t => t.tokenAddress !== token.tokenAddress));

    // Add to candidates with graduated flag
    setCandidates(prev => {
      const exists = prev.some(t => t.tokenAddress === token.tokenAddress);
      if (exists) return prev;
      return [{
        ...token,
        source: 'graduated',
        graduatedAt: Date.now()
      }, ...prev].slice(0, 100);
    });

    // Remove from tracking
    trackedTokensRef.current.delete(token.tokenAddress);
    nearGradAlertedRef.current.delete(token.tokenAddress);
  }, [addLog, soundEnabled]);

  // Re-subscribe to saved tokens when scanner starts
  const resubscribeToSavedTokens = useCallback((socket, tokens) => {
    if (tokens.length > 0) {
      const validTokens = tokens.filter(t => !t.isRugged); // Don't resubscribe to rugged tokens
      const tokenAddresses = validTokens.map(t => t.tokenAddress);

      if (tokenAddresses.length > 0) {
        addLog(`Resubscribing to ${tokenAddresses.length} saved tokens...`, 'info');
        socket.send(JSON.stringify({
          method: 'subscribeTokenTrade',
          keys: tokenAddresses
        }));
        tokenAddresses.forEach(addr => subscribedTokensRef.current.add(addr));

        // Also restore peak values for rug detection
        tokens.forEach(t => {
          if (t.peakRealSol) {
            peakBondingCurveRef.current.set(t.tokenAddress, t.peakRealSol);
          }
          if (t.isRugged) {
            rugAlertedRef.current.add(t.tokenAddress);
          }
        });

        // Check saved tokens for graduation (they may have graduated while scanner was off)
        validTokens.forEach(async (token) => {
          try {
            const metadata = await fetchTokenMetadata(token.tokenAddress);
            if (metadata?.isGraduated) {
              console.log(`[Resubscribe] ${token.symbol} already graduated - moving to candidates`);
              handleGraduation({ ...token, peakRealSol: token.peakRealSol || GRADUATION_REAL_SOL });
            } else if (metadata && (metadata.twitter || metadata.telegram || metadata.website)) {
              // Update socials if found
              setPumpTokens(prev => prev.map(t => {
                if (t.tokenAddress === token.tokenAddress) {
                  return {
                    ...t,
                    twitter: metadata.twitter || t.twitter,
                    telegram: metadata.telegram || t.telegram,
                    website: metadata.website || t.website,
                    image: metadata.image || t.image
                  };
                }
                return t;
              }));
            }
          } catch (e) {
            // Ignore errors, token will be tracked normally
          }
        });
      }
    }
  }, [addLog, fetchTokenMetadata, handleGraduation]);

  // Connect to pump.fun websocket
  const connectPumpFun = useCallback(() => {
    if (ws) {
      ws.close();
    }

    addLog('Connecting to pump.fun...', 'info');
    const socket = new WebSocket(PUMPFUN_WS);

    socket.onopen = () => {
      addLog('Connected to pump.fun websocket', 'success');
      if (soundEnabledRef.current) playConnected();
      // Subscribe to new token events
      socket.send(JSON.stringify({ method: 'subscribeNewToken' }));
      // Re-subscribe to any saved tokens from localStorage
      // Load fresh from storage to ensure we have latest saved tokens
      const savedTokens = loadFromStorage(STORAGE_KEYS.PUMP_TOKENS, []);
      const twoHoursAgo = Date.now() - (2 * 60 * 60 * 1000);
      const validTokens = savedTokens.filter(t => t.timestamp > twoHoursAgo);
      resubscribeToSavedTokens(socket, validTokens);
    };

    socket.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);

        // New token creation
        if (data.txType === 'create' || (data.mint && !data.txType)) {
          // Debug: log ALL fields on first few tokens to find social field names
          console.log('[WS] New token raw data keys:', Object.keys(data));

          // Extract socials - try many possible field names
          const twitter = data.twitter || data.twitterLink || data.twitterUrl || data.twitter_link || null;
          const telegram = data.telegram || data.telegramLink || data.telegramUrl || data.telegram_link || null;
          const website = data.website || data.websiteLink || data.websiteUrl || data.website_link || data.url || null;

          if (twitter || telegram || website) {
            console.log('[WS] Token with socials:', { symbol: data.symbol, twitter, telegram, website });
          }

          const token = {
            tokenAddress: data.mint,
            symbol: data.symbol || '???',
            name: data.name || 'Unknown',
            creator: data.traderPublicKey || data.creator,
            marketCapSol: data.marketCapSol || 0,
            vSolInBondingCurve: data.vSolInBondingCurve || 0,
            realSolInBondingCurve: Math.max(0, (data.vSolInBondingCurve || 0) - VIRTUAL_SOL_START),
            timestamp: Date.now(),
            source: 'pumpfun',
            // Social links from pump.fun - check multiple possible field names
            twitter,
            telegram,
            website,
            uri: data.uri || data.metadataUri || null, // metadata URI
            image: data.image_uri || data.imageUri || data.image || data.uri || null
          };

          // Skip if this token already graduated (prevent re-adding)
          if (graduatedRef.current.has(token.tokenAddress)) return;

          // Smart insertion: add new token and keep best 100 (gold panning)
          setPumpTokens(prev => {
            const withNew = [token, ...prev];
            if (withNew.length <= 100) return withNew;

            // Score and sort all tokens, keep best 100
            const scored = withNew.map(t => ({
              token: t,
              score: calculateScore(t).score,
              sol: t.realSolInBondingCurve || 0,
              age: (Date.now() - t.timestamp) / 60000 // minutes
            }));

            // Sort by: high SOL first, then score, then age (newer first)
            scored.sort((a, b) => {
              // Always keep tokens with 10+ SOL (gold nuggets)
              if (a.sol >= 10 && b.sol < 10) return -1;
              if (b.sol >= 10 && a.sol < 10) return 1;
              // Then by score
              if (b.score !== a.score) return b.score - a.score;
              // Then by SOL
              if (b.sol !== a.sol) return b.sol - a.sol;
              // Then by age (newer first)
              return a.age - b.age;
            });

            return scored.slice(0, 100).map(s => s.token);
          });
          setStats(prev => ({ ...prev, pumpTokens: prev.pumpTokens + 1 }));
          addLog(`[PUMP] New: $${token.symbol} | ${token.realSolInBondingCurve.toFixed(2)} SOL deposited`, 'pump');
          if (soundEnabledRef.current) playNewToken();

          // Start tracking this token
          trackedTokensRef.current.set(token.tokenAddress, token);

          // Subscribe to trades for this token
          if (!subscribedTokensRef.current.has(token.tokenAddress)) {
            socket.send(JSON.stringify({
              method: 'subscribeTokenTrade',
              keys: [token.tokenAddress]
            }));
            subscribedTokensRef.current.add(token.tokenAddress);
          }

          // Fetch metadata to get social links (async, updates token later)
          // Retry up to 3 times with delay if first attempt fails
          const fetchWithRetry = async (address, retries = 3) => {
            for (let i = 0; i < retries; i++) {
              const result = await fetchTokenMetadata(address);
              if (result) return result;
              if (i < retries - 1) await new Promise(r => setTimeout(r, 2000 * (i + 1))); // 2s, 4s delay
            }
            return null;
          };

          fetchWithRetry(token.tokenAddress).then(metadata => {
            if (metadata) {
              // Check if token has already graduated (we missed it)
              if (metadata.isGraduated) {
                console.log(`[Metadata] ${token.symbol} already graduated - moving to candidates`);
                handleGraduation({ ...token, peakRealSol: GRADUATION_REAL_SOL });
                return;
              }

              // Update socials if found
              if (metadata.twitter || metadata.telegram || metadata.website) {
                console.log(`[Metadata] Updating ${token.symbol} with socials:`, metadata);
                setPumpTokens(prev => prev.map(t => {
                  if (t.tokenAddress === token.tokenAddress) {
                    return {
                      ...t,
                      twitter: metadata.twitter || t.twitter,
                      telegram: metadata.telegram || t.telegram,
                      website: metadata.website || t.website,
                      image: metadata.image || t.image
                    };
                  }
                  return t;
                }));
              }
            }
          });

          // Async: Fetch creator history to flag serial ruggers
          if (token.creator) {
            fetchCreatorHistory(token.creator).then(history => {
              if (history && history.isSerialRugger) {
                addLog(`[WARNING] $${token.symbol} creator is a SERIAL RUGGER (${history.rugRate.toFixed(0)}% rug rate)`, 'error');
                // Add to serial rugger alerts banner
                setSerialRuggerAlerts(prev => [{
                  symbol: token.symbol,
                  creator: token.creator,
                  rugRate: history.rugRate,
                  timestamp: Date.now()
                }, ...prev.slice(0, 9)]); // Keep last 10
                setPumpTokens(prev => prev.map(t => {
                  if (t.tokenAddress === token.tokenAddress) {
                    return { ...t, creatorHistory: history, isSerialRugger: true };
                  }
                  return t;
                }));
              } else if (history) {
                setPumpTokens(prev => prev.map(t => {
                  if (t.tokenAddress === token.tokenAddress) {
                    return { ...t, creatorHistory: history };
                  }
                  return t;
                }));
              }
            }).catch(() => {}); // Silently fail
          }
        }

        // Trade event - update bonding curve progress
        if (data.txType === 'buy' || data.txType === 'sell') {
          const mint = data.mint;
          const vSol = data.vSolInBondingCurve || 0;
          // Real SOL = Virtual SOL - starting virtual (~30 SOL)
          // This gives us actual SOL deposited by buyers
          const realSol = Math.max(0, vSol - VIRTUAL_SOL_START);

          // Track this trade for chart visualization
          setRecentTrades(prev => [...prev.slice(-100), {
            mint,
            type: data.txType,
            solAmount: data.solAmount || 0,
            tokenAmount: data.tokenAmount || 0,
            timestamp: Date.now()
          }]);

          // Track peak real SOL for rug detection
          const currentPeak = peakBondingCurveRef.current.get(mint) || 0;
          if (realSol > currentPeak) {
            peakBondingCurveRef.current.set(mint, realSol);
          }

          // Update token in state
          setPumpTokens(prev => prev.map(t => {
            if (t.tokenAddress === mint) {
              const peak = peakBondingCurveRef.current.get(mint) || realSol;
              const dropPercent = peak > 0 ? (peak - realSol) / peak : 0;

              // Graduation detection: if peak was near graduation threshold and now near empty, it graduated
              // Tokens graduate when they hit ~85 SOL, then bonding curve empties to Raydium
              const likelyGraduated = realSol < 1 && peak >= 70;

              // Rug detection: 50% drop from peak (if peak >= 5 SOL) OR bonding curve near empty (if had >= 3 SOL but wasn't near graduation)
              const isRugged = !likelyGraduated && ((dropPercent >= RUG_DROP_THRESHOLD && peak >= 5) || (realSol < 1 && peak >= 3 && peak < 70));

              const updated = {
                ...t,
                marketCapSol: data.marketCapSol || t.marketCapSol,
                vSolInBondingCurve: vSol,
                realSolInBondingCurve: realSol,
                peakRealSol: peak,
                isRugged: isRugged || t.isRugged // Once rugged, stays rugged
              };

              // Check for rug (only alert once)
              if (isRugged && !rugAlertedRef.current.has(mint) && !t.isRugged) {
                addLog(`[RUG] $${t.symbol} dumped! Peak: ${peak.toFixed(2)} → Now: ${realSol.toFixed(2)} SOL (-${(dropPercent * 100).toFixed(0)}%)`, 'error');
                if (soundEnabledRef.current) playRug();
                rugAlertedRef.current.add(mint);
              }

              // Also update holdings if this token is in portfolio
              setHoldings(prevHoldings => prevHoldings.map(h => {
                if (h.tokenAddress === mint) {
                  const newPeak = Math.max(h.peakSinceBuy || 0, realSol);
                  const dropFromBuyPeak = newPeak > 0 ? ((newPeak - realSol) / newPeak) * 100 : 0;

                  // Alert if holding drops 30% from peak since buy
                  if (dropFromBuyPeak >= 30 && !h.alertedDrop30) {
                    addLog(`[ALERT] Your $${t.symbol} down ${dropFromBuyPeak.toFixed(0)}% from peak! Consider selling`, 'error');
                    if (soundEnabledRef.current) playRug();
                    return { ...h, realSolInBondingCurve: realSol, peakSinceBuy: newPeak, isRugged, alertedDrop30: true };
                  }

                  // Alert if marked as rugged
                  if (isRugged && !h.alertedRug) {
                    addLog(`[DANGER] Your holding $${t.symbol} is RUGGING! SELL NOW!`, 'error');
                    if (soundEnabledRef.current) playRug();
                    return { ...h, realSolInBondingCurve: realSol, peakSinceBuy: newPeak, isRugged, alertedRug: true };
                  }

                  return { ...h, realSolInBondingCurve: realSol, peakSinceBuy: newPeak, isRugged };
                }
                return h;
              }));

              // Check for near graduation based on real SOL deposited (only alert once)
              if (realSol >= NEAR_GRADUATION_REAL_SOL && !nearGradAlertedRef.current.has(mint) && !isRugged) {
                addLog(`[ALERT] $${t.symbol} approaching graduation! ${realSol.toFixed(2)}/${GRADUATION_REAL_SOL} SOL`, 'spike');
                if (soundEnabledRef.current) playNearGraduation();
                nearGradAlertedRef.current.add(mint);
              }

              // Check for graduation based on real SOL
              if (realSol >= GRADUATION_REAL_SOL && !isRugged && !graduatedRef.current.has(mint)) {
                // Token graduated!
                graduatedRef.current.add(mint); // Mark immediately to prevent duplicate
                setTimeout(() => handleGraduation(updated), 100);
              }

              // Detect likely graduation (bonding curve emptied after reaching near-graduation threshold)
              // This catches tokens we may have missed graduating (e.g., VCASH scenario)
              if (likelyGraduated && !t.isRugged && !rugAlertedRef.current.has(mint) && !graduatedRef.current.has(mint)) {
                addLog(`[GRADUATED] $${t.symbol} appears to have graduated! Peak was ${peak.toFixed(2)} SOL`, 'success');
                graduatedRef.current.add(mint); // Mark immediately to prevent duplicate
                setTimeout(() => handleGraduation(updated), 100);
              }

              return updated;
            }
            return t;
          }));

          // Update tracked token
          const tracked = trackedTokensRef.current.get(mint);
          if (tracked) {
            trackedTokensRef.current.set(mint, {
              ...tracked,
              marketCapSol: data.marketCapSol || tracked.marketCapSol,
              vSolInBondingCurve: vSol
            });
          }
        }

      } catch (e) {
        // Ignore parse errors
      }
    };

    socket.onclose = () => {
      addLog('pump.fun disconnected', 'warning');
      if (soundEnabledRef.current) playDisconnected();
      subscribedTokensRef.current.clear();
    };

    socket.onerror = (error) => {
      addLog('pump.fun websocket error', 'error');
      if (soundEnabledRef.current) playError();
    };

    setWs(socket);
  }, [addLog, handleGraduation, resubscribeToSavedTokens, fetchTokenMetadata]);

  // Start/stop scanner
  const toggleScanner = () => {
    resumeAudio(); // Resume audio context on user interaction
    if (isScanning) {
      if (ws) ws.close();
      setIsScanning(false);
      addLog('Scanner stopped', 'warning');
      trackedTokensRef.current.clear();
      subscribedTokensRef.current.clear();
      nearGradAlertedRef.current.clear();
      peakBondingCurveRef.current.clear();
      rugAlertedRef.current.clear();
    } else {
      setIsScanning(true);
      connectPumpFun();
      addLog('Scanner started', 'success');
    }
  };

  // Fetch new tokens from DEXScreener
  const fetchDexScreenerTokens = useCallback(async () => {
    try {
      addLog('[DEX] Fetching new Solana tokens...', 'info');
      const response = await fetch(`${DEXSCREENER_API}/search?q=solana`);
      if (!response.ok) throw new Error('DEXScreener fetch failed');

      const data = await response.json();
      const pairs = data.pairs || [];

      // Filter for Solana, new tokens (< 30 min), with liquidity
      const now = Date.now();
      const maxAge = 30 * 60 * 1000; // 30 minutes

      const newTokens = pairs
        .filter(pair => {
          if (pair.chainId !== 'solana') return false;
          if (!pair.pairCreatedAt) return false;
          const age = now - pair.pairCreatedAt;
          if (age > maxAge) return false;
          if ((pair.liquidity?.usd || 0) < filters.minLiquidity) return false;
          return true;
        })
        .map(pair => ({
          tokenAddress: pair.baseToken?.address,
          symbol: pair.baseToken?.symbol || '???',
          name: pair.baseToken?.name || 'Unknown',
          liquidity: pair.liquidity?.usd || 0,
          volume24h: pair.volume?.h24 || 0,
          priceUsd: parseFloat(pair.priceUsd) || 0,
          marketCap: pair.marketCap || 0,
          fdv: pair.fdv || 0,
          pairCreatedAt: pair.pairCreatedAt,
          dexUrl: pair.url,
          source: 'dexscreener'
        }))
        .slice(0, 20);

      if (newTokens.length > 0) {
        // Add new tokens that aren't already in candidates
        setCandidates(prev => {
          const existingAddresses = new Set(prev.map(t => t.tokenAddress));
          const toAdd = newTokens.filter(t => !existingAddresses.has(t.tokenAddress));
          if (toAdd.length > 0) {
            addLog(`[DEX] Found ${toAdd.length} new candidates`, 'success');
            setStats(s => ({ ...s, candidates: s.candidates + toAdd.length }));
          }
          return [...toAdd, ...prev].slice(0, 100);
        });
      }
    } catch (error) {
      addLog(`[DEX] Error: ${error.message}`, 'error');
    }
  }, [addLog, filters.minLiquidity]);

  // Poll DEXScreener every 30 seconds when scanning
  useEffect(() => {
    let interval;
    if (isScanning) {
      fetchDexScreenerTokens();
      interval = setInterval(fetchDexScreenerTokens, 30000);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isScanning, fetchDexScreenerTokens]);

  // Update graduated token prices every 60 seconds
  useEffect(() => {
    let interval;
    if (isScanning) {
      interval = setInterval(updateGraduatedTokenPrices, 60000);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isScanning, updateGraduatedTokenPrices]);

  // Check pump tokens for CEX listings every 45 seconds
  useEffect(() => {
    let interval;
    if (isScanning) {
      interval = setInterval(checkPumpTokenCexListings, 45000);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isScanning, checkPumpTokenCexListings]);

  // Scan for recently graduated tokens every 2 minutes (catches VCASH-type tokens)
  useEffect(() => {
    let interval;
    if (isScanning) {
      // Initial scan after 5 seconds (let other connections establish first)
      const initialTimeout = setTimeout(() => {
        scanRecentGraduates();
        addLog('[GRADUATE SCAN] Scanning for recently graduated tokens...', 'info');
      }, 5000);

      // Then scan every 2 minutes
      interval = setInterval(() => {
        scanRecentGraduates();
      }, 120000); // 2 minutes

      return () => {
        clearTimeout(initialTimeout);
        if (interval) clearInterval(interval);
      };
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isScanning, scanRecentGraduates, addLog]);

  // Check price alerts every 10 seconds
  useEffect(() => {
    const interval = setInterval(checkPriceAlerts, 10000);
    return () => clearInterval(interval);
  }, [checkPriceAlerts]);

  // Periodic cleanup - remove old tokens (20+ min) every 30 seconds
  useEffect(() => {
    const cleanupInterval = setInterval(() => {
      setPumpTokens(prev => {
        const now = Date.now();
        const before = prev.length;

        // Get set of tokens in holdings - NEVER remove these
        const holdingAddresses = new Set(holdings.map(h => h.tokenAddress));

        const filtered = prev.filter(t => {
          // NEVER remove tokens user is holding!
          if (holdingAddresses.has(t.tokenAddress)) return true;

          // Remove rugged tokens (unless held - checked above)
          if (t.isRugged) return false;
          // Remove graduated (should be in candidates)
          if (t.source === 'graduated' || t.graduatedAt) return false;

          // Simple age check - remove tokens older than 20 minutes
          const ageMinutes = (now - t.timestamp) / 60000;
          return ageMinutes < 20;
        });

        const removed = before - filtered.length;
        if (removed > 0) {
          console.log(`[Cleanup] Removed ${removed} old tokens, keeping ${filtered.length}`);
        }
        return filtered;
      });
    }, 30 * 1000); // Every 30 seconds

    return () => clearInterval(cleanupInterval);
  }, [holdings]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (ws) ws.close();
    };
  }, [ws]);

  return (
    <div className="app">
      {/* Header */}
      <header className="app-header">
        <div className="header-left">
          <h1>SolHunter</h1>
          <div className="scanner-status">
            <span className={`status-dot ${isScanning ? 'active' : 'inactive'}`}></span>
            {isScanning ? 'Scanning' : 'Stopped'}
          </div>
        </div>
        <div className="header-center">
          <div className="stats">
            <span>Pump: {stats.pumpTokens}</span>
            <span>Candidates: {stats.candidates}</span>
            <span>Grads: {stats.graduations}</span>
          </div>
        </div>
        <div className="header-right">
          <button onClick={exportData} title="Export Data">
            📤
          </button>
          <label className="import-btn" title="Import Data">
            📥
            <input
              type="file"
              accept=".json"
              onChange={(e) => e.target.files[0] && importData(e.target.files[0])}
              style={{ display: 'none' }}
            />
          </label>
          <button
            onClick={() => setSoundEnabled(!soundEnabled)}
            className={soundEnabled ? '' : 'muted'}
            title={soundEnabled ? 'Sound On' : 'Sound Off'}
          >
            {soundEnabled ? '🔊' : '🔇'}
          </button>
          <button onClick={toggleScanner} className={isScanning ? 'danger' : 'primary'}>
            {isScanning ? 'Stop' : 'Start'} Scanner
          </button>
        </div>
      </header>

      {/* Main Content */}
      <div className="app-content">
        {/* Left Panel - Token List */}
        <div className="left-panel">
          <div className="panel">
            <div className="panel-header">
              <div className="tabs">
                <button
                  className={activeTab === 'candidates' ? 'active' : ''}
                  onClick={() => setActiveTab('candidates')}
                >
                  Candidates ({candidates.length})
                </button>
                <button
                  className={activeTab === 'pump' ? 'active' : ''}
                  onClick={() => setActiveTab('pump')}
                >
                  Pump.fun ({filteredPumpTokens.length}{filteredPumpTokens.length !== pumpTokens.length ? `/${pumpTokens.length}` : ''})
                </button>
                <button
                  className={activeTab === 'holdings' ? 'active' : ''}
                  onClick={() => setActiveTab('holdings')}
                >
                  Holdings ({holdings.length})
                </button>
                <button
                  className={activeTab === 'watch' ? 'active' : ''}
                  onClick={() => setActiveTab('watch')}
                >
                  Watch ({watchlist.length})
                </button>
              </div>
            </div>
            <div className="panel-body token-list-container">
              <TokenList
                tokens={activeTab === 'candidates' ? candidates : activeTab === 'pump' ? filteredPumpTokens : activeTab === 'holdings' ? holdings : watchlist}
                selectedToken={selectedToken}
                onSelect={setSelectedToken}
                type={activeTab}
                totalPumpTokens={pumpTokens.length}
                onRemove={activeTab === 'candidates' ? removeFromCandidates : undefined}
              />
            </div>
          </div>
        </div>

        {/* Center Panel - Gold Panner, Token Info & Trade */}
        <div className="center-panel">
          {/* Gold Panner Animation */}
          <div className={`panel panner-panel ${collapsedPanels.panner ? 'collapsed' : ''}`}>
            <div className="panel-header collapsible" onClick={() => togglePanel('panner')}>
              <span>Gold Panner</span>
              <span className="collapse-icon">{collapsedPanels.panner ? '▶' : '▼'}</span>
            </div>
            {!collapsedPanels.panner && (
              <div className="panel-body">
                <GoldPanner
                  isScanning={isScanning}
                  stats={stats}
                  serialRuggerAlerts={serialRuggerAlerts}
                />
              </div>
            )}
          </div>

          {/* Combined Token Info Panel (Details + Chart tabs) */}
          <div className={`panel info-panel ${collapsedPanels.info ? 'collapsed' : ''}`}>
            <div className="panel-header with-tabs">
              <div className="info-tabs">
                <button
                  className={infoTab === 'details' ? 'active' : ''}
                  onClick={() => setInfoTab('details')}
                >
                  Details
                </button>
                <button
                  className={infoTab === 'chart' ? 'active' : ''}
                  onClick={() => setInfoTab('chart')}
                >
                  Chart
                </button>
              </div>
              <span className="collapse-icon" onClick={() => togglePanel('info')}>
                {collapsedPanels.info ? '▶' : '▼'}
              </span>
            </div>
            {!collapsedPanels.info && (
              <div className="panel-body">
                {infoTab === 'details' ? (
                  <TokenDetails
                    token={selectedToken}
                    holdings={holdings}
                    onAddHolding={addToHoldings}
                    onRemoveHolding={removeFromHoldings}
                    onMarkRugged={markAsRugged}
                    onVerifySocials={verifySocials}
                    onMarkCex={markCexListed}
                    priceAlerts={priceAlerts}
                    onAddPriceAlert={addPriceAlert}
                    onRemovePriceAlert={removePriceAlert}
                  />
                ) : (
                  <PriceChart token={selectedToken} />
                )}
              </div>
            )}
          </div>

          {/* Quick Trade Panel */}
          <div className={`panel trade-panel ${collapsedPanels.trade ? 'collapsed' : ''}`}>
            <div className="panel-header collapsible" onClick={() => togglePanel('trade')}>
              <span>Quick Trade</span>
              <span className="collapse-icon">{collapsedPanels.trade ? '▶' : '▼'}</span>
            </div>
            {!collapsedPanels.trade && (
              <div className="panel-body">
                <TradePanel token={selectedToken} addLog={addLog} />
              </div>
            )}
          </div>
        </div>

        {/* Right Panel - Analysis, Filters & Log */}
        <div className="right-panel">
          <div className="panel analysis-panel">
            <div className="panel-header">Deep Analysis</div>
            <div className="panel-body">
              <TokenAnalysis
                token={selectedToken}
                onAnalysisComplete={(result) => {
                  if (result.riskLevel === 'DANGER') {
                    addLog(`[DANGER] ${result.symbol} has high risk score: ${result.riskScore}/100`, 'error');
                  }
                }}
              />
            </div>
          </div>
          <div className="panel filter-panel">
            <div className="panel-header">Filters</div>
            <div className="panel-body">
              <FilterPanel filters={filters} setFilters={setFilters} />
            </div>
          </div>
          <div className="panel log-panel">
            <div className="panel-header">
              Scanner Log
              <button onClick={() => setLogs([])}>Clear</button>
            </div>
            <div className="panel-body">
              <ScannerLog logs={logs} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default App;
