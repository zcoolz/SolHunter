import React from 'react';
import { calculateScore, getScoreColor, getGradeColor } from '../scoring.js';
import './TokenList.css';

// Graduation threshold - ~85 real SOL needed (virtual starts at ~30)
const GRADUATION_REAL_SOL = 85;
const VIRTUAL_SOL_START = 30;

function TokenList({ tokens, selectedToken, onSelect, type, totalPumpTokens = 0, onRemove }) {
  const formatTime = (timestamp) => {
    if (!timestamp) return '?';
    const seconds = Math.floor((Date.now() - timestamp) / 1000);
    if (seconds < 60) return `${seconds}s`;
    if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
    return `${Math.floor(seconds / 3600)}h`;
  };

  const formatNumber = (num) => {
    if (!num) return '0';
    if (num >= 1e6) return `${(num / 1e6).toFixed(1)}M`;
    if (num >= 1e3) return `${(num / 1e3).toFixed(1)}K`;
    return num.toFixed(0);
  };

  const getRealSol = (vSol) => {
    if (!vSol) return 0;
    return Math.max(0, vSol - VIRTUAL_SOL_START);
  };

  const getGradProgress = (vSol) => {
    const realSol = getRealSol(vSol);
    return Math.min(100, (realSol / GRADUATION_REAL_SOL) * 100);
  };

  if (!tokens || tokens.length === 0) {
    return (
      <div className="token-list-empty">
        {type === 'candidates' && 'No candidates yet. Start scanner to find tokens.'}
        {type === 'pump' && (
          totalPumpTokens > 0
            ? `No tokens match filters (${totalPumpTokens} filtered out). Try unchecking some requirements.`
            : 'Waiting for pump.fun tokens...'
        )}
        {type === 'watch' && 'No tokens on watchlist.'}
      </div>
    );
  }

  return (
    <div className="token-list">
      {tokens.map((token, index) => {
        const gradProgress = getGradProgress(token.vSolInBondingCurve);
        const isNearGrad = gradProgress >= 75;
        const scoreData = type === 'pump' ? calculateScore(token) : null;

        return (
          <div
            key={token.tokenAddress || index}
            className={`token-item ${selectedToken?.tokenAddress === token.tokenAddress ? 'selected' : ''} ${isNearGrad ? 'near-grad' : ''} ${token.isRugged ? 'rugged' : ''}`}
            onClick={() => onSelect(token)}
          >
            <div className="token-main">
              <span className="token-symbol">${token.symbol || '???'}</span>
              <span className="token-age">{formatTime(token.timestamp || token.pairCreatedAt)}</span>
            </div>
            <div className="token-info">
              {type === 'pump' ? (
                <>
                  <span>{getRealSol(token.vSolInBondingCurve).toFixed(2)}/{GRADUATION_REAL_SOL} SOL</span>
                  <span
                    className="token-score"
                    style={{ color: getScoreColor(scoreData?.score || 0) }}
                    title={`Socials: ${scoreData?.breakdown.socials} | Momentum: ${scoreData?.breakdown.momentum} | Health: ${scoreData?.breakdown.holder} | Age: ${scoreData?.breakdown.age} | Name: ${scoreData?.breakdown.name}`}
                  >
                    {scoreData?.grade || '?'}
                  </span>
                </>
              ) : (
                <>
                  <span>Liq: ${formatNumber(token.liquidity)}</span>
                  {token.security && (
                    <span className={`risk ${token.security.riskScore > 50 ? 'high' : 'low'}`}>
                      Risk: {token.security.riskScore}
                    </span>
                  )}
                </>
              )}
            </div>

            {/* Social Links Row - clickable */}
            {(token.twitter || token.telegram || token.website) && (
              <div className="token-socials" onClick={(e) => e.stopPropagation()}>
                {token.twitter && (
                  <a href={token.twitter} target="_blank" rel="noopener noreferrer" className="social-link twitter" title={token.twitter}>
                    𝕏
                  </a>
                )}
                {token.telegram && (
                  <a href={token.telegram} target="_blank" rel="noopener noreferrer" className="social-link telegram" title={token.telegram}>
                    ✈
                  </a>
                )}
                {token.website && (
                  <a href={token.website} target="_blank" rel="noopener noreferrer" className="social-link website" title={token.website}>
                    🌐
                  </a>
                )}
              </div>
            )}

            {/* Description preview */}
            {token.description && (
              <div className="token-description" title={token.description}>
                {token.description.length > 60 ? token.description.slice(0, 60) + '...' : token.description}
              </div>
            )}

            {/* Graduation progress bar for pump tokens */}
            {token.source === 'pumpfun' && (
              <div className="grad-progress">
                <div
                  className={`grad-bar ${isNearGrad ? 'hot' : ''}`}
                  style={{ width: `${gradProgress}%` }}
                />
              </div>
            )}

            {/* Badges */}
            <div className="token-badges">
              {/* Remove button for candidates */}
              {type === 'candidates' && onRemove && (
                <button
                  className="remove-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemove(token.tokenAddress);
                  }}
                  title="Remove from candidates"
                >
                  ×
                </button>
              )}
              {token.isRugged && (
                <span className="badge red">RUG</span>
              )}
              {token.cexListings && token.cexListings.length > 0 && (
                <span className="badge gold" title={`Listed on: ${token.cexListings.join(', ')}`}>
                  CEX
                </span>
              )}
              {token.source === 'pumpfun' && !token.isRugged && (
                <span className="badge purple">PUMP</span>
              )}
              {token.source === 'graduated' && !token.cexListings?.length && (
                <span className="badge green">GRAD</span>
              )}
              {isNearGrad && token.source === 'pumpfun' && !token.isRugged && (
                <span className="badge orange">{gradProgress.toFixed(0)}%</span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default TokenList;
