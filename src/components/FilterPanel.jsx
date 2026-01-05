import React from 'react';
import './FilterPanel.css';

// Filter presets
const FILTER_PRESETS = {
  safe: {
    name: 'Safe',
    description: 'Score 60+, Twitter required',
    filters: {
      requireTwitter: true,
      requireTelegram: false,
      requireWebsite: false,
      minScore: 60,
      hideLowGrades: true,
      minLiquidity: 5000,
      requireMintRevoked: true,
      requireFreezeRevoked: true,
      maxRiskScore: 40,
      maxTop10HolderPct: 40
    }
  },
  balanced: {
    name: 'Balanced',
    description: 'Score 40+, moderate filters',
    filters: {
      requireTwitter: false,
      requireTelegram: false,
      requireWebsite: false,
      minScore: 40,
      hideLowGrades: true,
      minLiquidity: 1000,
      requireMintRevoked: true,
      requireFreezeRevoked: true,
      maxRiskScore: 50,
      maxTop10HolderPct: 50
    }
  },
  yolo: {
    name: 'YOLO',
    description: 'No filters, see everything',
    filters: {
      requireTwitter: false,
      requireTelegram: false,
      requireWebsite: false,
      minScore: 0,
      hideLowGrades: false,
      minLiquidity: 0,
      requireMintRevoked: false,
      requireFreezeRevoked: false,
      maxRiskScore: 100,
      maxTop10HolderPct: 100
    }
  }
};

function FilterPanel({ filters, setFilters }) {
  const toggleFilter = (key) => {
    setFilters(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const updateValue = (key, value) => {
    setFilters(prev => ({ ...prev, [key]: parseFloat(value) || 0 }));
  };

  // Detect current preset based on filters
  const getCurrentPreset = () => {
    for (const [key, preset] of Object.entries(FILTER_PRESETS)) {
      const match = Object.entries(preset.filters).every(
        ([filterKey, filterValue]) => filters[filterKey] === filterValue
      );
      if (match) return key;
    }
    return 'custom';
  };

  const applyPreset = (presetKey) => {
    if (presetKey === 'custom') return;
    const preset = FILTER_PRESETS[presetKey];
    if (preset) {
      setFilters(prev => ({ ...prev, ...preset.filters }));
    }
  };

  const currentPreset = getCurrentPreset();

  return (
    <div className="filter-panel-content">
      {/* Preset Selector */}
      <div className="filter-section preset-section">
        <h4>Quick Presets</h4>
        <div className="preset-selector">
          <select
            value={currentPreset}
            onChange={(e) => applyPreset(e.target.value)}
            className="preset-dropdown"
          >
            <option value="safe">Safe - Score 60+</option>
            <option value="balanced">Balanced - Score 40+</option>
            <option value="yolo">YOLO - No Filters</option>
            {currentPreset === 'custom' && <option value="custom">Custom</option>}
          </select>
        </div>
        <div className="preset-description">
          {currentPreset === 'custom'
            ? 'Custom filter settings'
            : FILTER_PRESETS[currentPreset]?.description}
        </div>
      </div>

      {/* Pump.fun Filters */}
      <div className="filter-section">
        <h4>Pump.fun Filters</h4>
        <label className="filter-toggle highlight">
          <input
            type="checkbox"
            checked={filters.hideLowGrades}
            onChange={() => toggleFilter('hideLowGrades')}
          />
          <span>Hide D & F Grades</span>
        </label>
        <label className="filter-toggle">
          <input
            type="checkbox"
            checked={filters.requireTwitter}
            onChange={() => toggleFilter('requireTwitter')}
          />
          <span>Require Twitter</span>
        </label>
        <label className="filter-toggle">
          <input
            type="checkbox"
            checked={filters.requireTelegram}
            onChange={() => toggleFilter('requireTelegram')}
          />
          <span>Require Telegram</span>
        </label>
        <label className="filter-toggle">
          <input
            type="checkbox"
            checked={filters.requireWebsite}
            onChange={() => toggleFilter('requireWebsite')}
          />
          <span>Require Website</span>
        </label>
        <div className="filter-input">
          <label>Min Score</label>
          <input
            type="number"
            value={filters.minScore || 0}
            onChange={(e) => updateValue('minScore', e.target.value)}
            min={0}
            max={100}
            placeholder="0"
          />
        </div>
      </div>

      {/* DEX/Graduated Token Filters */}
      <div className="filter-section">
        <h4>DEX Token Filters</h4>
        <label className="filter-toggle">
          <input
            type="checkbox"
            checked={filters.requireMintRevoked}
            onChange={() => toggleFilter('requireMintRevoked')}
          />
          <span>Mint Revoked</span>
        </label>
        <label className="filter-toggle">
          <input
            type="checkbox"
            checked={filters.requireFreezeRevoked}
            onChange={() => toggleFilter('requireFreezeRevoked')}
          />
          <span>Freeze Revoked</span>
        </label>
        <div className="filter-input">
          <label>Min Liquidity ($)</label>
          <input
            type="number"
            value={filters.minLiquidity}
            onChange={(e) => updateValue('minLiquidity', e.target.value)}
          />
        </div>
        <div className="filter-input">
          <label>Max Risk Score</label>
          <input
            type="number"
            value={filters.maxRiskScore}
            onChange={(e) => updateValue('maxRiskScore', e.target.value)}
            max={100}
          />
        </div>
        <div className="filter-input">
          <label>Max Top 10 Holders (%)</label>
          <input
            type="number"
            value={filters.maxTop10HolderPct}
            onChange={(e) => updateValue('maxTop10HolderPct', e.target.value)}
            max={100}
          />
        </div>
      </div>
    </div>
  );
}

export default FilterPanel;
