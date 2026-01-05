import React, { useState, useEffect } from 'react';
import {
  runFullAnalysis,
  verifyTwitterAccount,
  fetchHolderAnalysis,
  fetchContractSafety,
  fetchCreatorHistory
} from '../solanaApi.js';
import './TokenAnalysis.css';

function TokenAnalysis({ token, onAnalysisComplete }) {
  const [analysis, setAnalysis] = useState(null);
  const [loading, setLoading] = useState(false);
  const [twitterStatus, setTwitterStatus] = useState(null);
  const [error, setError] = useState(null);

  // Run analysis when token changes
  const runAnalysis = async () => {
    if (!token) return;

    setLoading(true);
    setError(null);

    try {
      const result = await runFullAnalysis(token);
      setAnalysis(result);

      // Verify Twitter if available
      if (token.twitter) {
        const twitter = await verifyTwitterAccount(token.twitter);
        setTwitterStatus(twitter);
      }

      if (onAnalysisComplete) {
        onAnalysisComplete(result);
      }
    } catch (e) {
      setError('Analysis failed: ' + e.message);
    } finally {
      setLoading(false);
    }
  };

  if (!token) {
    return (
      <div className="token-analysis empty">
        Select a token to analyze
      </div>
    );
  }

  const getRiskColor = (level) => {
    if (level === 'DANGER') return 'var(--accent-red)';
    if (level === 'WARNING') return 'var(--accent-orange)';
    return 'var(--accent-green)';
  };

  return (
    <div className="token-analysis">
      <div className="analysis-header">
        <h4>Deep Analysis</h4>
        <button
          onClick={runAnalysis}
          disabled={loading}
          className="analyze-btn"
        >
          {loading ? 'Analyzing...' : analysis ? 'Re-analyze' : 'Analyze'}
        </button>
      </div>

      {error && <div className="analysis-error">{error}</div>}

      {loading && (
        <div className="analysis-loading">
          <div className="spinner"></div>
          <span>Running deep analysis...</span>
        </div>
      )}

      {analysis && !loading && (
        <div className="analysis-results">
          {/* Overall Risk Score */}
          <div className="risk-overview" style={{ borderColor: getRiskColor(analysis.riskLevel) }}>
            <div className="risk-score-display">
              <span className="risk-label">Risk Score</span>
              <span
                className="risk-score"
                style={{ color: getRiskColor(analysis.riskLevel) }}
              >
                {analysis.riskScore}/100
              </span>
              <span
                className="risk-level"
                style={{ background: getRiskColor(analysis.riskLevel) }}
              >
                {analysis.riskLevel}
              </span>
            </div>
            {analysis.riskFactors.length > 0 && (
              <div className="risk-factors">
                {analysis.riskFactors.map((factor, i) => (
                  <span key={i} className="risk-factor">{factor}</span>
                ))}
              </div>
            )}
          </div>

          {/* Holder Analysis */}
          {analysis.holders && (
            <div className="analysis-section">
              <h5>Holder Distribution</h5>
              <div className="analysis-grid">
                <div className={`analysis-stat ${analysis.holders.top1Percentage > 20 ? 'danger' : 'safe'}`}>
                  <span className="stat-label">Top Holder</span>
                  <span className="stat-value">{analysis.holders.top1Percentage.toFixed(1)}%</span>
                </div>
                <div className={`analysis-stat ${analysis.holders.top5Percentage > 60 ? 'danger' : 'safe'}`}>
                  <span className="stat-label">Top 5</span>
                  <span className="stat-value">{analysis.holders.top5Percentage.toFixed(1)}%</span>
                </div>
                <div className={`analysis-stat ${analysis.holders.top10Percentage > 80 ? 'danger' : 'safe'}`}>
                  <span className="stat-label">Top 10</span>
                  <span className="stat-value">{analysis.holders.top10Percentage.toFixed(1)}%</span>
                </div>
                <div className="analysis-stat">
                  <span className="stat-label">Holders</span>
                  <span className="stat-value">{analysis.holders.holderCount}</span>
                </div>
              </div>
              {analysis.holders.devHoldsLarge && (
                <div className="analysis-warning">
                  Dev likely holds large position (over 20%)
                </div>
              )}
            </div>
          )}

          {/* Contract Safety */}
          {analysis.contract && (
            <div className="analysis-section">
              <h5>Contract Safety</h5>
              <div className="analysis-grid">
                <div className={`analysis-stat ${analysis.contract.mintAuthorityRevoked ? 'safe' : 'danger'}`}>
                  <span className="stat-label">Mint</span>
                  <span className="stat-value">
                    {analysis.contract.mintAuthorityRevoked ? 'Revoked' : 'ACTIVE'}
                  </span>
                </div>
                <div className={`analysis-stat ${analysis.contract.freezeAuthorityRevoked ? 'safe' : 'danger'}`}>
                  <span className="stat-label">Freeze</span>
                  <span className="stat-value">
                    {analysis.contract.freezeAuthorityRevoked ? 'Revoked' : 'ACTIVE'}
                  </span>
                </div>
                {analysis.contract.lpLocked !== undefined && (
                  <div className={`analysis-stat ${analysis.contract.lpLocked ? 'safe' : 'warning'}`}>
                    <span className="stat-label">LP</span>
                    <span className="stat-value">
                      {analysis.contract.lpBurned ? 'Burned' : analysis.contract.lpLocked ? 'Locked' : 'Unlocked'}
                    </span>
                  </div>
                )}
                {analysis.contract.riskScore !== undefined && (
                  <div className="analysis-stat">
                    <span className="stat-label">Rugcheck</span>
                    <span className="stat-value">{analysis.contract.riskScore}</span>
                  </div>
                )}
              </div>
              {analysis.contract.warnings?.length > 0 && (
                <div className="contract-warnings">
                  {analysis.contract.warnings.map((w, i) => (
                    <div key={i} className="analysis-warning">{w}</div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Creator History */}
          {analysis.creator && (
            <div className="analysis-section">
              <h5>Creator History</h5>
              <div className="analysis-grid">
                <div className="analysis-stat">
                  <span className="stat-label">Tokens Created</span>
                  <span className="stat-value">{analysis.creator.totalTokensCreated}</span>
                </div>
                <div className={`analysis-stat ${analysis.creator.rugRate > 50 ? 'danger' : analysis.creator.rugRate > 30 ? 'warning' : 'safe'}`}>
                  <span className="stat-label">Rug Rate</span>
                  <span className="stat-value">{analysis.creator.rugRate.toFixed(0)}%</span>
                </div>
                <div className="analysis-stat safe">
                  <span className="stat-label">Graduated</span>
                  <span className="stat-value">{analysis.creator.graduatedCount}</span>
                </div>
                <div className="analysis-stat danger">
                  <span className="stat-label">Rugged</span>
                  <span className="stat-value">{analysis.creator.ruggedCount}</span>
                </div>
              </div>
              {analysis.creator.isSerialRugger && (
                <div className="analysis-danger">
                  SERIAL RUGGER - This creator has rugged multiple tokens!
                </div>
              )}
              {analysis.creator.recentTokens?.length > 0 && (
                <div className="creator-history">
                  <span className="history-label">Recent tokens:</span>
                  {analysis.creator.recentTokens.slice(0, 3).map((t, i) => (
                    <span key={i} className={`history-token ${t.isRugged ? 'rugged' : t.isGraduated ? 'graduated' : ''}`}>
                      ${t.symbol}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Bundle Detection */}
          {analysis.bundle && (
            <div className="analysis-section">
              <h5>Launch Analysis</h5>
              <div className="analysis-grid">
                <div className={`analysis-stat ${analysis.bundle.isBundled ? 'danger' : 'safe'}`}>
                  <span className="stat-label">Bundle</span>
                  <span className="stat-value">{analysis.bundle.bundleRisk}</span>
                </div>
                <div className="analysis-stat">
                  <span className="stat-label">Same Block TXs</span>
                  <span className="stat-value">{analysis.bundle.maxTxsInSingleBlock}</span>
                </div>
                <div className="analysis-stat">
                  <span className="stat-label">Rapid TXs</span>
                  <span className="stat-value">{analysis.bundle.rapidSuccessionCount}</span>
                </div>
              </div>
              {analysis.bundle.isBundled && (
                <div className="analysis-warning">
                  Coordinated buys detected at launch - possible insider activity
                </div>
              )}
            </div>
          )}

          {/* Twitter Verification */}
          {twitterStatus && (
            <div className="analysis-section">
              <h5>Twitter Verification</h5>
              <div className="twitter-status">
                {twitterStatus.exists === false ? (
                  <div className="twitter-danger">
                    @{twitterStatus.handle} - {twitterStatus.suspended ? 'SUSPENDED' : 'DOES NOT EXIST'}
                  </div>
                ) : twitterStatus.exists === true ? (
                  <div className="twitter-verified">
                    <span className="twitter-handle">@{twitterStatus.handle}</span>
                    {twitterStatus.followers !== null && (
                      <span className={`twitter-followers ${twitterStatus.isSuspicious ? 'low' : ''}`}>
                        {twitterStatus.followers.toLocaleString()} followers
                      </span>
                    )}
                    {twitterStatus.joinDate && (
                      <span className="twitter-joined">Joined {twitterStatus.joinDate}</span>
                    )}
                    {twitterStatus.isNew && (
                      <span className="twitter-warning">New account (under 100 followers)</span>
                    )}
                  </div>
                ) : (
                  <div className="twitter-unknown">
                    Could not verify - check manually
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {!analysis && !loading && (
        <div className="analysis-prompt">
          Click "Analyze" to run deep analysis on this token:
          <ul>
            <li>Holder distribution & whale detection</li>
            <li>Contract safety (mint/freeze authority)</li>
            <li>Creator history (serial rugger check)</li>
            <li>Bundle/coordinated buy detection</li>
            <li>Twitter account verification</li>
          </ul>
        </div>
      )}
    </div>
  );
}

export default TokenAnalysis;
