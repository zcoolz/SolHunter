// SolHunter Token Scoring System
// Scores pump.fun tokens from 0-100 based on safety and potential

// Load learned rug patterns from localStorage
function getLearnedRugPatterns() {
  try {
    const stored = localStorage.getItem('solhunter_rug_patterns');
    return stored ? JSON.parse(stored) : { creators: {}, stats: { totalRugs: 0 } };
  } catch {
    return { creators: {}, stats: { totalRugs: 0 } };
  }
}

// Scoring weights (total = 100)
// Rebalanced: momentum matters MORE than socials for pump.fun
const WEIGHTS = {
  momentum: 35,       // Real SOL growth rate - MOST IMPORTANT
  socials: 20,        // Has twitter, telegram, website
  holder: 20,         // Not dev-dumped, healthy distribution
  age: 15,            // Token age (sweet spot is 2-10 minutes)
  name: 10            // Symbol/name quality signals
};

/**
 * Calculate overall score for a pump.fun token
 * @param {Object} token - Token data from websocket
 * @returns {Object} { score, breakdown, grade, flags }
 */
export function calculateScore(token) {
  const breakdown = {
    socials: scoreSocials(token),
    momentum: scoreMomentum(token),
    holder: scoreHolderHealth(token),
    age: scoreAge(token),
    name: scoreName(token)
  };

  // Calculate weighted total
  const score = Math.round(
    (breakdown.socials * WEIGHTS.socials +
     breakdown.momentum * WEIGHTS.momentum +
     breakdown.holder * WEIGHTS.holder +
     breakdown.age * WEIGHTS.age +
     breakdown.name * WEIGHTS.name) / 100
  );

  // Generate flags (warnings/positives)
  const flags = generateFlags(token, breakdown);

  // Letter grade
  const grade = getGrade(score);

  return { score, breakdown, grade, flags };
}

/**
 * Score social presence (0-100)
 * Twitter = 40pts, Telegram = 30pts, Website = 30pts
 */
function scoreSocials(token) {
  let score = 0;

  if (token.twitter) {
    score += 40;
    // Bonus for non-generic twitter handles
    if (!isGenericSocial(token.twitter)) score += 5;
  }

  if (token.telegram) {
    score += 30;
  }

  if (token.website) {
    score += 25;
    // Bonus for custom domain (not linktree, etc)
    if (isCustomDomain(token.website)) score += 5;
  }

  return Math.min(100, score);
}

/**
 * Score momentum (0-100)
 * Based on real SOL deposited and growth rate
 * High SOL = high score regardless of socials
 */
function scoreMomentum(token) {
  const realSol = token.realSolInBondingCurve || 0;
  const peak = token.peakRealSol || realSol;

  // Base score from real SOL (0-60 pts) - more aggressive scaling
  // 0 SOL = 0pts, 5 SOL = 15pts, 20 SOL = 40pts, 50+ SOL = 60pts
  let solScore;
  if (realSol >= 50) solScore = 60;
  else if (realSol >= 30) solScore = 50;
  else if (realSol >= 15) solScore = 40;
  else if (realSol >= 5) solScore = 25;
  else solScore = realSol * 5; // 0-5 SOL = 0-25 pts

  // Growth health (0-40 pts)
  // Penalize if current is much lower than peak (dumping)
  let healthScore = 40;
  if (peak > 0) {
    const retention = realSol / peak;
    healthScore = retention * 40;
  }

  // Bonus for steady growth
  if (realSol >= 5 && realSol >= peak * 0.9) {
    healthScore += 10;
  }

  return Math.min(100, Math.round(solScore + healthScore));
}

/**
 * Score holder health (0-100)
 * Based on whether dev is dumping, distribution signals, creator history
 */
function scoreHolderHealth(token) {
  let score = 50; // Start neutral

  const realSol = token.realSolInBondingCurve || 0;
  const peak = token.peakRealSol || realSol;

  // Check for rug/dump
  if (token.isRugged) {
    return 0; // Rugged = 0
  }

  // CRITICAL: Serial rugger = massive penalty
  if (token.isSerialRugger) {
    return 5; // Almost zero - serial ruggers are extremely dangerous
  }

  // Check against LEARNED rug patterns (from manually marked rugs)
  const learnedPatterns = getLearnedRugPatterns();
  if (token.creator && learnedPatterns.creators[token.creator]) {
    const rugCount = learnedPatterns.creators[token.creator];
    if (rugCount >= 3) {
      token.isLearnedRugger = true;
      return 5; // Known serial rugger from our data
    } else if (rugCount >= 2) {
      token.isLearnedRugger = true;
      score -= 50; // Strong penalty for repeat offender
    } else if (rugCount >= 1) {
      score -= 30; // Creator has rugged before (we marked it)
    }
  }

  // Creator history penalty
  if (token.creatorHistory) {
    if (token.creatorHistory.rugRate > 50) {
      score -= 40; // High rug rate = huge penalty
    } else if (token.creatorHistory.rugRate > 30) {
      score -= 25; // Medium rug rate = significant penalty
    } else if (token.creatorHistory.rugRate > 10) {
      score -= 10; // Some rug history = minor penalty
    }
    // Bonus for successful graduates
    if (token.creatorHistory.graduatedCount > 0) {
      score += 15; // Creator has graduated tokens before = good sign
    }
  }

  // Retention ratio
  if (peak > 0) {
    const retention = realSol / peak;
    if (retention >= 0.95) score += 30; // Very healthy
    else if (retention >= 0.8) score += 20; // Healthy
    else if (retention >= 0.6) score += 5; // Slight concern
    else score -= 20; // Major sells happening
  }

  // Early momentum is good sign
  if (realSol >= 3 && getTokenAgeMinutes(token) < 5) {
    score += 20; // Fast early interest
  }

  return Math.max(0, Math.min(100, score));
}

/**
 * Score token age (0-100)
 * Sweet spot is 2-10 minutes (can still get in early, has proven interest)
 */
function scoreAge(token) {
  const minutes = getTokenAgeMinutes(token);

  if (minutes < 1) return 40; // Too new, risky
  if (minutes < 2) return 60; // Very new
  if (minutes < 5) return 100; // Sweet spot - early but proven
  if (minutes < 10) return 90; // Still good
  if (minutes < 20) return 70; // Getting older
  if (minutes < 30) return 50; // Old but might still move
  return 30; // Stale
}

/**
 * Detect Cyrillic/Unicode lookalike characters (common scam tactic)
 * Returns true if name contains non-ASCII lookalikes
 */
function hasLookalikeChars(text) {
  // Common Cyrillic lookalikes: А=A, В=B, С=C, Е=E, Н=H, К=K, М=M, О=O, Р=P, Т=T, Х=X, а=a, е=e, о=o, р=p, с=c, у=y
  // Greek lookalikes: Α=A, Β=B, Ε=E, Η=H, Ι=I, Κ=K, Μ=M, Ν=N, Ο=O, Ρ=P, Τ=T, Υ=Y, Χ=X
  // Check if any character is outside standard ASCII but looks like a letter
  const cyrillicRange = /[\u0400-\u04FF]/; // Cyrillic block
  const greekRange = /[\u0370-\u03FF]/; // Greek block
  const otherLookalikes = /[\u0100-\u024F\u1E00-\u1EFF]/; // Extended Latin (accented chars that look normal)

  return cyrillicRange.test(text) || greekRange.test(text) || otherLookalikes.test(text);
}

/**
 * Check if name has mixed scripts (half Latin, half Cyrillic = definitely scam)
 */
function hasMixedScripts(text) {
  const hasLatin = /[a-zA-Z]/.test(text);
  const hasCyrillic = /[\u0400-\u04FF]/.test(text);
  return hasLatin && hasCyrillic;
}

/**
 * Score token name/symbol quality (0-100)
 * Flags low-effort or scammy patterns
 */
function scoreName(token) {
  const symbol = (token.symbol || '').toUpperCase();
  const name = (token.name || '').toLowerCase();

  let score = 50; // Start neutral

  // CRITICAL: Cyrillic/lookalike characters = SCAM (like "Раder" pretending to be "Pader")
  if (hasLookalikeChars(symbol) || hasLookalikeChars(name)) {
    score -= 50; // Major penalty for Unicode tricks
    token.hasLookalikeChars = true; // Flag for display
  }

  // Even worse: mixed scripts (some Latin + some Cyrillic)
  if (hasMixedScripts(symbol) || hasMixedScripts(name)) {
    score -= 30; // Additional penalty
    token.hasMixedScripts = true;
  }

  // Red flags
  const redFlags = ['TEST', 'SCAM', 'RUG', 'FAKE', 'AAA', 'ZZZ', '123'];
  if (redFlags.some(flag => symbol.includes(flag) || name.includes(flag))) {
    score -= 30;
  }

  // Random character spam (like "ASDFGH")
  if (symbol.length > 5 && !/[AEIOU]/.test(symbol)) {
    score -= 20; // No vowels = probably random
  }

  // Very short or generic
  if (symbol.length <= 2) score -= 10;

  // Positive signals
  const trendingTerms = ['PEPE', 'DOGE', 'SHIB', 'MOON', 'PUMP', 'MEME', 'AI', 'GPT', 'TRUMP', 'ELON'];
  if (trendingTerms.some(term => symbol.includes(term) || name.includes(term))) {
    score += 20; // Trending narrative
  }

  // Has a real-ish name (not just random chars)
  if (name.length > 3 && /^[a-z\s]+$/i.test(name)) {
    score += 15;
  }

  return Math.max(0, Math.min(100, score));
}

/**
 * Generate warning/positive flags
 */
function generateFlags(token, breakdown) {
  const flags = [];

  // Positive flags
  if (token.twitter && token.telegram && token.website) {
    flags.push({ type: 'positive', text: 'Full socials' });
  }
  if (breakdown.momentum >= 80) {
    flags.push({ type: 'positive', text: 'Strong momentum' });
  }
  if (breakdown.age >= 90) {
    flags.push({ type: 'positive', text: 'Perfect timing' });
  }

  // Warning flags
  if (token.isRugged) {
    flags.push({ type: 'danger', text: 'RUGGED' });
  }
  if (token.isSerialRugger) {
    flags.push({ type: 'danger', text: 'SERIAL RUGGER' });
  }
  if (!token.twitter && !token.telegram) {
    flags.push({ type: 'warning', text: 'No socials' });
  }
  // Fools Gold warning - has socials but not manually verified
  const hasSocials = token.twitter || token.telegram || token.website;
  if (hasSocials && !token.socialsVerified) {
    flags.push({ type: 'unverified', text: 'UNVERIFIED SOCIALS' });
  }
  if (breakdown.holder < 40) {
    flags.push({ type: 'warning', text: 'Unhealthy selling' });
  }
  if (breakdown.name < 40) {
    flags.push({ type: 'warning', text: 'Suspicious name' });
  }
  // Creator history warnings
  if (token.creatorHistory) {
    if (token.creatorHistory.rugRate > 50) {
      flags.push({ type: 'danger', text: `${token.creatorHistory.rugRate.toFixed(0)}% rug rate` });
    } else if (token.creatorHistory.rugRate > 30) {
      flags.push({ type: 'warning', text: `${token.creatorHistory.rugRate.toFixed(0)}% rug rate` });
    }
    if (token.creatorHistory.graduatedCount > 0) {
      flags.push({ type: 'positive', text: `${token.creatorHistory.graduatedCount} graduated` });
    }
  }

  // Unicode/Cyrillic scam detection
  if (token.hasLookalikeChars) {
    flags.push({ type: 'danger', text: 'FAKE CHARS' });
  }
  if (token.hasMixedScripts) {
    flags.push({ type: 'danger', text: 'MIXED UNICODE' });
  }

  // Learned rug pattern detection (from our "Mark Rug" clicks)
  if (token.isLearnedRugger) {
    flags.push({ type: 'danger', text: 'KNOWN RUGGER' });
  }

  const minutes = getTokenAgeMinutes(token);
  if (minutes > 30) {
    flags.push({ type: 'warning', text: 'Stale token' });
  }

  return flags;
}

/**
 * Get letter grade from score
 */
function getGrade(score) {
  if (score >= 90) return 'A+';
  if (score >= 80) return 'A';
  if (score >= 70) return 'B';
  if (score >= 60) return 'C';
  if (score >= 50) return 'D';
  return 'F';
}

/**
 * Helper: Get token age in minutes
 */
function getTokenAgeMinutes(token) {
  if (!token.timestamp) return 999;
  return (Date.now() - token.timestamp) / 60000;
}

/**
 * Helper: Check if social link is generic/placeholder
 */
function isGenericSocial(url) {
  if (!url) return true;
  const generic = ['twitter.com/home', 'twitter.com/explore', 'x.com/home'];
  return generic.some(g => url.includes(g));
}

/**
 * Helper: Check if website is custom domain
 */
function isCustomDomain(url) {
  if (!url) return false;
  const generic = ['linktree', 'linktr.ee', 'bio.link', 'carrd.co', 'beacons.ai'];
  return !generic.some(g => url.includes(g));
}

/**
 * Get score color for display
 */
export function getScoreColor(score) {
  if (score >= 80) return 'var(--accent-green)';
  if (score >= 60) return 'var(--accent-yellow)';
  if (score >= 40) return 'var(--accent-orange)';
  return 'var(--accent-red)';
}

/**
 * Get grade color for display
 */
export function getGradeColor(grade) {
  if (grade.startsWith('A')) return 'var(--accent-green)';
  if (grade === 'B') return 'var(--accent-yellow)';
  if (grade === 'C') return 'var(--accent-orange)';
  return 'var(--accent-red)';
}
