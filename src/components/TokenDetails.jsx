import React, { useState } from 'react';
import { calculateScore, getScoreColor, getGradeColor } from '../scoring.js';
import './TokenDetails.css';

function TokenDetails({ token, holdings = [], onAddHolding, onRemoveHolding, onMarkRugged, onVerifySocials, onMarkCex, priceAlerts = [], onAddPriceAlert, onRemovePriceAlert }) {
  const [alertPrice, setAlertPrice] = useState('');
  const [alertDirection, setAlertDirection] = useState('above');
  if (!token) {
    return (
      <div className="token-details-empty">
        Select a token to view details
      </div>
    );
  }

  // Check if this token is in holdings
  const isHolding = holdings.some(h => h.tokenAddress === token.tokenAddress);
  const holdingData = holdings.find(h => h.tokenAddress === token.tokenAddress);

  // Check if token has socials but they're not verified
  const hasSocials = token.twitter || token.telegram || token.website;
  const socialsVerified = token.socialsVerified || false;

  const formatNumber = (num) => {
    if (!num) return 'N/A';
    if (num >= 1e6) return `$${(num / 1e6).toFixed(2)}M`;
    if (num >= 1e3) return `$${(num / 1e3).toFixed(2)}K`;
    return `$${num.toFixed(2)}`;
  };

  const formatAge = (timestamp) => {
    if (!timestamp) return 'Unknown';
    const ms = Date.now() - timestamp;
    const mins = Math.floor(ms / 60000);
    if (mins < 60) return `${mins} minutes`;
    const hours = Math.floor(mins / 60);
    return `${hours} hours`;
  };

  const copyAddress = () => {
    if (token.tokenAddress) {
      navigator.clipboard.writeText(token.tokenAddress);
    }
  };

  const openDexScreener = () => {
    const url = `https://dexscreener.com/solana/${token.tokenAddress}`;
    window.open(url, '_blank');
  };

  const openBirdeye = () => {
    const url = `https://birdeye.so/token/${token.tokenAddress}?chain=solana`;
    window.open(url, '_blank');
  };

  const openRugCheck = () => {
    const url = `https://rugcheck.xyz/tokens/${token.tokenAddress}`;
    window.open(url, '_blank');
  };

  const openPumpFun = () => {
    const url = `https://pump.fun/${token.tokenAddress}`;
    window.open(url, '_blank');
  };

  // Check if this is a pump.fun token (pre-DEX)
  const isPumpToken = token.source === 'pumpfun';

  return (
    <div className="token-details">
      {/* Header */}
      <div className="details-header">
        <div className="token-title">
          <span className="symbol">${token.symbol}</span>
          <span className="name">{token.name}</span>
        </div>
        <div className="token-actions">
          {isHolding ? (
            <button onClick={() => onRemoveHolding(token.tokenAddress)} className="holding-btn sold" title="Remove from holdings">
              Sold
            </button>
          ) : (
            <button onClick={() => onAddHolding(token)} className="holding-btn bought" title="Mark as bought">
              I Bought
            </button>
          )}
          {!token.isRugged && onMarkRugged && (
            <button onClick={() => onMarkRugged(token.tokenAddress)} className="rug-btn" title="Mark as rugged">
              Mark Rug
            </button>
          )}
          {!token.cexListings?.length && onMarkCex && (
            <button onClick={() => onMarkCex(token.tokenAddress)} className="cex-btn" title="Mark as CEX listed">
              +CEX
            </button>
          )}
          <button onClick={copyAddress} title="Copy Address">Copy</button>
          {isPumpToken && <button onClick={openPumpFun}>Pump.fun</button>}
          <button onClick={openDexScreener}>DEX</button>
          <button onClick={openBirdeye}>Birdeye</button>
          <button onClick={openRugCheck}>RugCheck</button>
        </div>
      </div>

      {/* Address */}
      <div className="details-address">
        <code>{token.tokenAddress}</code>
      </div>

      {/* Holding Info - show if this is a holding */}
      {isHolding && holdingData && (
        <div className="holding-info">
          <div className="holding-header">
            <span className="holding-badge">IN PORTFOLIO</span>
          </div>
          <div className="holding-stats">
            <div className="holding-stat">
              <span className="stat-label">Entry</span>
              <span className="stat-value">{(holdingData.boughtPrice || 0).toFixed(2)} SOL</span>
            </div>
            <div className="holding-stat">
              <span className="stat-label">Current</span>
              <span className="stat-value">{(token.realSolInBondingCurve || 0).toFixed(2)} SOL</span>
            </div>
            <div className="holding-stat">
              <span className="stat-label">Peak</span>
              <span className="stat-value">{(holdingData.peakSinceBuy || 0).toFixed(2)} SOL</span>
            </div>
            <div className="holding-stat">
              <span className="stat-label">Change</span>
              <span className={`stat-value ${(token.realSolInBondingCurve || 0) >= (holdingData.boughtPrice || 0) ? 'green' : 'red'}`}>
                {holdingData.boughtPrice > 0
                  ? `${(((token.realSolInBondingCurve || 0) - holdingData.boughtPrice) / holdingData.boughtPrice * 100).toFixed(1)}%`
                  : 'N/A'}
              </span>
            </div>
          </div>
          {holdingData.isRugged && (
            <div className="holding-warning">
              RUGGED - Consider selling immediately!
            </div>
          )}
        </div>
      )}

      {/* Stats Grid - Different for pump.fun vs DEX tokens */}
      {isPumpToken ? (
        <>
          {/* Score Section for Pump tokens */}
          {(() => {
            const scoreData = calculateScore(token);
            return (
              <div className="score-section">
                <div className="score-header">
                  <span className="score-grade" style={{ color: getGradeColor(scoreData.grade) }}>
                    {scoreData.grade}
                  </span>
                  <span className="score-number" style={{ color: getScoreColor(scoreData.score) }}>
                    {scoreData.score}/100
                  </span>
                  <span className="score-label">Safety Score</span>
                </div>
                <div className="score-breakdown">
                  <div className="score-bar">
                    <span className="bar-label">Socials</span>
                    <div className="bar-track">
                      <div className="bar-fill" style={{ width: `${scoreData.breakdown.socials}%`, background: getScoreColor(scoreData.breakdown.socials) }}></div>
                    </div>
                    <span className="bar-value">{scoreData.breakdown.socials}</span>
                  </div>
                  <div className="score-bar">
                    <span className="bar-label">Momentum</span>
                    <div className="bar-track">
                      <div className="bar-fill" style={{ width: `${scoreData.breakdown.momentum}%`, background: getScoreColor(scoreData.breakdown.momentum) }}></div>
                    </div>
                    <span className="bar-value">{scoreData.breakdown.momentum}</span>
                  </div>
                  <div className="score-bar">
                    <span className="bar-label">Health</span>
                    <div className="bar-track">
                      <div className="bar-fill" style={{ width: `${scoreData.breakdown.holder}%`, background: getScoreColor(scoreData.breakdown.holder) }}></div>
                    </div>
                    <span className="bar-value">{scoreData.breakdown.holder}</span>
                  </div>
                  <div className="score-bar">
                    <span className="bar-label">Timing</span>
                    <div className="bar-track">
                      <div className="bar-fill" style={{ width: `${scoreData.breakdown.age}%`, background: getScoreColor(scoreData.breakdown.age) }}></div>
                    </div>
                    <span className="bar-value">{scoreData.breakdown.age}</span>
                  </div>
                  <div className="score-bar">
                    <span className="bar-label">Name</span>
                    <div className="bar-track">
                      <div className="bar-fill" style={{ width: `${scoreData.breakdown.name}%`, background: getScoreColor(scoreData.breakdown.name) }}></div>
                    </div>
                    <span className="bar-value">{scoreData.breakdown.name}</span>
                  </div>
                </div>
                {scoreData.flags.length > 0 && (
                  <div className="score-flags">
                    {scoreData.flags.map((flag, i) => (
                      <span key={i} className={`flag ${flag.type}`}>{flag.text}</span>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}

          <div className="details-grid">
            <div className="stat-item">
              <span className="stat-label">Real SOL</span>
              <span className="stat-value">{(token.realSolInBondingCurve || 0).toFixed(2)} / 85</span>
            </div>
            <div className="stat-item">
              <span className="stat-label">Age</span>
              <span className="stat-value">{formatAge(token.timestamp)}</span>
            </div>
            <div className="stat-item">
              <span className="stat-label">Status</span>
              <span className={`stat-value ${token.isRugged ? 'rugged' : 'pump-status'}`}>
                {token.isRugged ? 'RUGGED' : 'Bonding Curve'}
              </span>
            </div>
            <div className="stat-item">
              <span className="stat-label">Creator</span>
              <span className="stat-value creator">{token.creator?.slice(0, 8) || 'N/A'}...</span>
            </div>
          </div>

          {/* Social Links */}
          <div className="social-links">
            {token.twitter && (
              <a href={token.twitter} target="_blank" rel="noopener noreferrer" className="social-link twitter">
                𝕏 Twitter
              </a>
            )}
            {token.telegram && (
              <a href={token.telegram} target="_blank" rel="noopener noreferrer" className="social-link telegram">
                ✈ Telegram
              </a>
            )}
            {token.website && (
              <a href={token.website} target="_blank" rel="noopener noreferrer" className="social-link website">
                🌐 Website
              </a>
            )}
            {!token.twitter && !token.telegram && !token.website && (
              <span className="no-socials">No social links</span>
            )}
          </div>

          {/* Fools Gold Warning - Show if has socials but not verified */}
          {hasSocials && !socialsVerified && (
            <div className="fools-gold-warning">
              <div className="warning-icon">⚠️</div>
              <div className="warning-text">
                <strong>FOOLS GOLD ALERT</strong>
                <p>Socials listed but NOT verified. Click links above to check they actually exist and are active before buying!</p>
              </div>
            </div>
          )}

          {/* Verification Controls */}
          {hasSocials && (
            <div className="verification-section">
              <label className="verify-checkbox">
                <input
                  type="checkbox"
                  checked={socialsVerified}
                  onChange={() => onVerifySocials && onVerifySocials(token.tokenAddress, !socialsVerified)}
                />
                <span className={socialsVerified ? 'verified' : ''}>
                  {socialsVerified ? '✓ Socials Verified' : 'Mark as Verified'}
                </span>
              </label>
              {socialsVerified && (
                <span className="verified-badge">VERIFIED</span>
              )}
            </div>
          )}
        </>
      ) : (
        <div className="details-grid">
          <div className="stat-item">
            <span className="stat-label">Liquidity</span>
            <span className="stat-value">{formatNumber(token.liquidity)}</span>
          </div>
          <div className="stat-item">
            <span className="stat-label">Market Cap</span>
            <span className="stat-value">{formatNumber(token.marketCap)}</span>
          </div>
          <div className="stat-item">
            <span className="stat-label">Volume 24h</span>
            <span className="stat-value">{formatNumber(token.volume24h)}</span>
          </div>
          <div className="stat-item">
            <span className="stat-label">Age</span>
            <span className="stat-value">{formatAge(token.pairCreatedAt || token.timestamp)}</span>
          </div>
          <div className="stat-item">
            <span className="stat-label">Price</span>
            <span className="stat-value">
              {token.priceUsd ? `$${token.priceUsd.toFixed(8)}` : 'N/A'}
            </span>
          </div>
          <div className="stat-item">
            <span className="stat-label">FDV</span>
            <span className="stat-value">{formatNumber(token.fdv)}</span>
          </div>
        </div>
      )}

      {/* CEX Listings - Show if token is listed on centralized exchanges */}
      {token.cexListings && token.cexListings.length > 0 && (
        <div className="cex-listings">
          <div className="cex-header">
            <span className="cex-icon">🏦</span>
            <span className="cex-title">CEX LISTED</span>
          </div>
          <div className="cex-badges">
            {token.cexListings.map((cex, i) => (
              <span key={i} className="cex-badge">{cex}</span>
            ))}
          </div>
          {token.pairCount > 1 && (
            <div className="cex-pairs">{token.pairCount} trading pairs</div>
          )}
        </div>
      )}

      {/* Graduated Badge - Show for graduated pump tokens */}
      {token.source === 'graduated' && (
        <div className="graduated-badge">
          <span className="grad-icon">🎓</span>
          <span className="grad-text">Graduated to Raydium</span>
          {token.graduatedAt && (
            <span className="grad-time">{formatAge(token.graduatedAt)} ago</span>
          )}
        </div>
      )}

      {/* Security Info */}
      {token.security && (
        <div className="details-security">
          <h4>Security</h4>
          <div className="security-grid">
            <div className={`security-item ${token.security.riskScore > 50 ? 'danger' : 'safe'}`}>
              <span className="sec-label">Risk Score</span>
              <span className="sec-value">{token.security.riskScore}</span>
            </div>
            <div className={`security-item ${token.security.mintAuthority === null ? 'safe' : 'danger'}`}>
              <span className="sec-label">Mint</span>
              <span className="sec-value">{token.security.mintAuthority === null ? 'Revoked' : 'Active'}</span>
            </div>
            <div className={`security-item ${token.security.freezeAuthority === null ? 'safe' : 'danger'}`}>
              <span className="sec-label">Freeze</span>
              <span className="sec-value">{token.security.freezeAuthority === null ? 'Revoked' : 'Active'}</span>
            </div>
            <div className={`security-item ${token.security.top10Percentage < 50 ? 'safe' : 'danger'}`}>
              <span className="sec-label">Top 10</span>
              <span className="sec-value">{token.security.top10Percentage?.toFixed(1)}%</span>
            </div>
          </div>
        </div>
      )}

      {/* Price Alerts Section */}
      {onAddPriceAlert && (
        <div className="price-alerts-section">
          <h4>Price Alerts</h4>
          <div className="alert-form">
            <select
              value={alertDirection}
              onChange={(e) => setAlertDirection(e.target.value)}
              className="alert-direction"
            >
              <option value="above">Above</option>
              <option value="below">Below</option>
            </select>
            <input
              type="number"
              value={alertPrice}
              onChange={(e) => setAlertPrice(e.target.value)}
              placeholder="Price (USD or SOL)"
              className="alert-price-input"
              step="0.000001"
            />
            <button
              onClick={() => {
                if (alertPrice && parseFloat(alertPrice) > 0) {
                  onAddPriceAlert(token, parseFloat(alertPrice), alertDirection);
                  setAlertPrice('');
                }
              }}
              className="alert-add-btn"
            >
              Set Alert
            </button>
          </div>
          {/* Show existing alerts for this token */}
          {priceAlerts.filter(a => a.tokenAddress === token.tokenAddress).length > 0 && (
            <div className="active-alerts">
              {priceAlerts
                .filter(a => a.tokenAddress === token.tokenAddress)
                .map(alert => (
                  <div key={alert.id} className="alert-item">
                    <span className="alert-info">
                      {alert.direction === 'above' ? '📈' : '📉'} {alert.direction} ${alert.targetPrice}
                    </span>
                    <button
                      onClick={() => onRemovePriceAlert(alert.id)}
                      className="alert-remove"
                    >
                      ×
                    </button>
                  </div>
                ))}
            </div>
          )}
        </div>
      )}

      {/* Source Badge */}
      {token.source && (
        <div className="token-source">
          Source: <span className="badge purple">{token.source.toUpperCase()}</span>
        </div>
      )}
    </div>
  );
}

export default TokenDetails;
