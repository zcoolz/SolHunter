import React, { useState, useEffect, useRef } from 'react';
import './GoldPanner.css';

// Checks the panner runs through
const PANNING_CHECKS = [
  { id: 'websocket', label: 'Streaming tokens...', icon: '🌊' },
  { id: 'socials', label: 'Checking socials...', icon: '🐦' },
  { id: 'momentum', label: 'Analyzing momentum...', icon: '📈' },
  { id: 'health', label: 'Evaluating health...', icon: '💪' },
  { id: 'timing', label: 'Checking timing...', icon: '⏰' },
  { id: 'name', label: 'Scanning name...', icon: '🔤' },
  { id: 'creator', label: 'Checking creator...', icon: '👤' },
  { id: 'holders', label: 'Analyzing holders...', icon: '👥' },
  { id: 'contract', label: 'Verifying contract...', icon: '📜' },
  { id: 'bundle', label: 'Detecting bundles...', icon: '📦' },
];

function GoldPanner({ isScanning, stats, serialRuggerAlerts = [] }) {
  const [currentCheck, setCurrentCheck] = useState(0);
  const [particles, setParticles] = useState([]);
  const panRef = useRef(null);

  // Cycle through checks while scanning
  useEffect(() => {
    if (!isScanning) return;

    const interval = setInterval(() => {
      setCurrentCheck(prev => (prev + 1) % PANNING_CHECKS.length);
    }, 800);

    return () => clearInterval(interval);
  }, [isScanning]);

  // Generate flowing particles (sediment/gold)
  useEffect(() => {
    if (!isScanning) {
      setParticles([]);
      return;
    }

    const interval = setInterval(() => {
      const isGold = Math.random() > 0.85; // 15% chance of gold
      const newParticle = {
        id: Date.now() + Math.random(),
        isGold,
        left: Math.random() * 100,
        duration: 2 + Math.random() * 2,
        delay: Math.random() * 0.5,
        size: isGold ? 6 + Math.random() * 4 : 3 + Math.random() * 3,
      };

      setParticles(prev => [...prev.slice(-30), newParticle]);
    }, 150);

    return () => clearInterval(interval);
  }, [isScanning]);

  // Remove old particles
  useEffect(() => {
    const cleanup = setInterval(() => {
      setParticles(prev => prev.filter(p => Date.now() - p.id < 5000));
    }, 1000);
    return () => clearInterval(cleanup);
  }, []);

  return (
    <div className="gold-panner">
      {/* Serial Rugger Alert Banner */}
      {serialRuggerAlerts.length > 0 && (
        <div className="rugger-banner">
          <div className="rugger-banner-content">
            <span className="rugger-icon">🚨</span>
            <div className="rugger-scroll">
              {serialRuggerAlerts.map((alert, i) => (
                <span key={i} className="rugger-alert">
                  ${alert.symbol} by {alert.creator?.slice(0, 8)}... - SERIAL RUGGER ({alert.rugRate}% rug rate)
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Panning Animation Container */}
      <div className="panner-container" ref={panRef}>
        {/* Water stream */}
        <div className={`water-stream ${isScanning ? 'flowing' : ''}`}>
          <div className="water-ripple"></div>
          <div className="water-ripple delay-1"></div>
          <div className="water-ripple delay-2"></div>
        </div>

        {/* Flowing particles */}
        <div className="particles-container">
          {particles.map(p => (
            <div
              key={p.id}
              className={`particle ${p.isGold ? 'gold' : 'sediment'}`}
              style={{
                left: `${p.left}%`,
                width: p.size,
                height: p.size,
                animationDuration: `${p.duration}s`,
                animationDelay: `${p.delay}s`,
              }}
            />
          ))}
        </div>

        {/* Gold pan */}
        <div className={`gold-pan ${isScanning ? 'shaking' : ''}`}>
          <div className="pan-rim"></div>
          <div className="pan-bottom">
            {isScanning && (
              <div className="pan-contents">
                <div className="gold-flecks">
                  {[...Array(stats?.pumpTokens > 0 ? Math.min(stats.pumpTokens, 20) : 0)].map((_, i) => (
                    <div
                      key={i}
                      className="gold-fleck"
                      style={{
                        left: `${20 + Math.random() * 60}%`,
                        top: `${20 + Math.random() * 60}%`,
                        animationDelay: `${i * 0.1}s`,
                      }}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Current check display */}
        <div className={`check-display ${isScanning ? 'active' : ''}`}>
          {isScanning ? (
            <>
              <span className="check-icon">{PANNING_CHECKS[currentCheck].icon}</span>
              <span className="check-label">{PANNING_CHECKS[currentCheck].label}</span>
            </>
          ) : (
            <span className="check-idle">Click Start to begin panning</span>
          )}
        </div>

        {/* Stats nuggets */}
        {stats && (
          <div className="panner-stats">
            <div className="stat-nugget">
              <span className="nugget-icon">⛏️</span>
              <span className="nugget-value">{stats.pumpTokens || 0}</span>
              <span className="nugget-label">Mined</span>
            </div>
            <div className="stat-nugget gold">
              <span className="nugget-icon">✨</span>
              <span className="nugget-value">{stats.graduations || 0}</span>
              <span className="nugget-label">Gold</span>
            </div>
            <div className="stat-nugget">
              <span className="nugget-icon">📊</span>
              <span className="nugget-value">{stats.candidates || 0}</span>
              <span className="nugget-label">Candidates</span>
            </div>
          </div>
        )}
      </div>

      {/* Scrolling check list - always rendered to prevent layout shift */}
      <div className={`checks-scroll ${!isScanning ? 'hidden' : ''}`}>
        <div className="checks-track">
          {PANNING_CHECKS.map((check, i) => (
            <div
              key={check.id}
              className={`check-item ${i === currentCheck ? 'active' : ''} ${i < currentCheck ? 'done' : ''}`}
            >
              <span className="check-icon">{check.icon}</span>
              <span className="check-text">{check.label}</span>
              {i < currentCheck && <span className="check-done">✓</span>}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default GoldPanner;
