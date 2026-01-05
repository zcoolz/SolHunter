import React, { useMemo } from 'react';
import './PriceChart.css';

// Graduation threshold
const GRADUATION_REAL_SOL = 85;

function PriceChart({ token }) {
  if (!token) {
    return (
      <div className="price-chart-empty">
        Select a token to view chart
      </div>
    );
  }

  // For pump.fun tokens still on bonding curve, show pump.fun chart
  // For DEX tokens, show DEXScreener chart
  const isPumpToken = token.source === 'pumpfun';

  // DEXScreener embed URL
  const dexScreenerUrl = `https://dexscreener.com/solana/${token.tokenAddress}?embed=1&theme=dark&trades=0&info=0`;

  // Pump.fun page URL (for link)
  const pumpFunUrl = `https://pump.fun/${token.tokenAddress}`;

  // Calculate bonding curve visualization data
  const bondingCurveData = useMemo(() => {
    if (!isPumpToken) return null;

    const realSol = token.realSolInBondingCurve || 0;
    const peak = token.peakRealSol || realSol;
    const progress = (realSol / GRADUATION_REAL_SOL) * 100;

    return {
      realSol,
      peak,
      progress: Math.min(100, progress),
      remaining: Math.max(0, GRADUATION_REAL_SOL - realSol),
      isHealthy: realSol >= peak * 0.8, // Within 20% of peak
    };
  }, [token, isPumpToken]);

  return (
    <div className="price-chart">
      <div className="chart-header">
        <div className="chart-title">
          ${token.symbol} Chart
        </div>
        <div className="chart-source">
          {isPumpToken ? 'pump.fun' : 'DEXScreener'}
        </div>
      </div>

      <div className="chart-container">
        {isPumpToken ? (
          <div className="pump-chart">
            {/* Bonding Curve Visualization */}
            <div className="bonding-curve-viz">
              <div className="curve-header">
                <span className="curve-label">Bonding Curve Progress</span>
                <span className="curve-value">{bondingCurveData?.progress.toFixed(1)}%</span>
              </div>

              {/* Main progress bar */}
              <div className="curve-bar-container">
                <div className="curve-bar-track">
                  <div
                    className={`curve-bar-fill ${bondingCurveData?.progress >= 75 ? 'hot' : ''}`}
                    style={{ width: `${bondingCurveData?.progress || 0}%` }}
                  />
                  {/* Peak marker */}
                  {bondingCurveData?.peak > bondingCurveData?.realSol && (
                    <div
                      className="peak-marker"
                      style={{ left: `${Math.min(100, (bondingCurveData.peak / GRADUATION_REAL_SOL) * 100)}%` }}
                      title={`Peak: ${bondingCurveData.peak.toFixed(2)} SOL`}
                    />
                  )}
                </div>
                <div className="curve-labels">
                  <span>0</span>
                  <span>21</span>
                  <span>42</span>
                  <span>63</span>
                  <span>85 SOL</span>
                </div>
              </div>

              {/* Stats row */}
              <div className="curve-stats">
                <div className="curve-stat">
                  <span className="stat-label">Deposited</span>
                  <span className="stat-value green">{bondingCurveData?.realSol.toFixed(2)} SOL</span>
                </div>
                <div className="curve-stat">
                  <span className="stat-label">Peak</span>
                  <span className="stat-value">{bondingCurveData?.peak.toFixed(2)} SOL</span>
                </div>
                <div className="curve-stat">
                  <span className="stat-label">To Graduate</span>
                  <span className="stat-value yellow">{bondingCurveData?.remaining.toFixed(2)} SOL</span>
                </div>
                <div className="curve-stat">
                  <span className="stat-label">Health</span>
                  <span className={`stat-value ${bondingCurveData?.isHealthy ? 'green' : 'red'}`}>
                    {bondingCurveData?.isHealthy ? 'Good' : 'Dumping'}
                  </span>
                </div>
              </div>
            </div>

            {/* Link to pump.fun for full chart */}
            <div className="pump-link">
              <a href={pumpFunUrl} target="_blank" rel="noopener noreferrer">
                View Full Chart on Pump.fun
              </a>
            </div>
          </div>
        ) : (
          <iframe
            src={dexScreenerUrl}
            title={`${token.symbol} chart`}
            frameBorder="0"
            allow="clipboard-write"
            allowFullScreen
          />
        )}
      </div>
    </div>
  );
}

export default PriceChart;
