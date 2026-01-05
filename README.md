# SolHunter

Real-time Solana token scanner focused on pump.fun graduation tracking and early token discovery.

![SolHunter Screenshot](screenshot.png)

## Features

### Token Scanning
- **Real-time pump.fun websocket** - Live feed of new token launches
- **Graduation tracking** - Monitor tokens approaching the 85 SOL graduation threshold
- **DEXScreener integration** - Track graduated tokens on Raydium
- **Automatic cleanup** - Old tokens purged, keeping the list fresh

### Smart Scoring System
- **A+ to F grading** - Tokens scored on socials, momentum, holder health, age, and name quality
- **Filter presets** - Safe, Balanced, YOLO modes
- **Custom filters** - Require Twitter/Telegram/Website, min score, hide low grades

### Portfolio Management
- **Holdings tracker** - Mark tokens you bought, they stay pinned at top
- **Candidates list** - Graduated tokens ready for research
- **Watchlist** - Save interesting tokens for later
- **Price alerts** - Get notified when tokens hit target prices

### Risk Detection
- **Rug detection** - Alerts when bonding curve drops 50%+ from peak
- **Serial rugger flags** - Warns if creator has history of rugs
- **CEX listing detection** - Highlights tokens listed on MEXC, Binance, etc.

### Gold Panner Theme
- Visual gold panning animation while scanning
- Nugget stats showing token flow
- Real-time progress indicators

## Tech Stack

- **React 18** - UI framework
- **Vite** - Build tool
- **Electron** - Desktop wrapper (optional)
- **lightweight-charts** - TradingView-style charts
- **pump.fun WebSocket** - Real-time token data
- **DEXScreener API** - Price/liquidity data

## Getting Started

```bash
# Install dependencies
npm install

# Run in browser (development)
npm start

# Run as Electron app
npm run electron-dev
```

## Project Structure

```
src/
  App.jsx           # Main application logic
  App.css           # Global styles
  scoring.js        # Token grading algorithm
  sounds.js         # Audio alerts
  solanaApi.js      # Solana RPC helpers
  components/
    TokenList.jsx   # Token list with badges
    TokenDetails.jsx# Detailed token view
    PriceChart.jsx  # TradingView chart
    FilterPanel.jsx # Filter controls
    GoldPanner.jsx  # Scanning animation
    TradePanel.jsx  # Quick trade UI
    ScannerLog.jsx  # Activity log
```

## Key Constants

- `GRADUATION_REAL_SOL = 85` - SOL needed to graduate to Raydium
- `VIRTUAL_SOL_START = 30` - pump.fun's virtual SOL baseline
- `RUG_DROP_THRESHOLD = 0.5` - 50% drop triggers rug alert

## LocalStorage Keys

- `solhunter_pump_tokens` - Active pump.fun tokens
- `solhunter_candidates` - Graduated tokens
- `solhunter_holdings` - User's portfolio
- `solhunter_watchlist` - Saved tokens
- `solhunter_filters` - Filter settings
- `solhunter_price_alerts` - Custom alerts
- `solhunter_rug_patterns` - Learned rug creator addresses

## API Endpoints Used

- `wss://pumpportal.fun/api/data` - pump.fun real-time feed
- `https://frontend-api.pump.fun/coins` - Token metadata
- `https://api.dexscreener.com/latest/dex` - Price data

## License

MIT

## Disclaimer

This tool is for informational purposes only. Always DYOR. Trading memecoins is extremely risky - never invest more than you can afford to lose.
