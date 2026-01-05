import React, { useState } from 'react';
import './TradePanel.css';

const SOL_MINT = 'So11111111111111111111111111111111111111112';

function TradePanel({ token, addLog }) {
  const [amount, setAmount] = useState('0.1');

  const quickAmounts = ['0.05', '0.1', '0.25', '0.5', '1'];

  const openPumpFun = () => {
    if (!token?.tokenAddress) return;
    window.open(`https://pump.fun/${token.tokenAddress}`, '_blank');
    addLog(`Opening pump.fun for $${token.symbol}...`, 'info');
  };

  const openJupiter = (action) => {
    if (!token?.tokenAddress) return;
    const inputMint = action === 'buy' ? SOL_MINT : token.tokenAddress;
    const outputMint = action === 'buy' ? token.tokenAddress : SOL_MINT;
    window.open(`https://jup.ag/swap/${inputMint}-${outputMint}`, '_blank');
    addLog(`Opening Jupiter to ${action} $${token.symbol}...`, 'info');
  };

  const isPumpToken = token?.source === 'pumpfun';

  return (
    <div className="trade-panel-content">
      {!token ? (
        <div className="trade-empty">Select a token</div>
      ) : (
        <>
          <div className="trade-header">
            <span className="trade-symbol">${token.symbol}</span>
            <div className="quick-amounts">
              {quickAmounts.map(amt => (
                <button
                  key={amt}
                  onClick={() => setAmount(amt)}
                  className={amount === amt ? 'active' : ''}
                >
                  {amt}
                </button>
              ))}
            </div>
          </div>

          <div className="trade-buttons">
            <button
              className="buy-btn"
              onClick={() => isPumpToken ? openPumpFun() : openJupiter('buy')}
            >
              BUY
            </button>
            <button
              className="sell-btn"
              onClick={() => isPumpToken ? openPumpFun() : openJupiter('sell')}
            >
              SELL
            </button>
          </div>
        </>
      )}
    </div>
  );
}

export default TradePanel;
