import React, { useEffect, useRef } from 'react';
import './ScannerLog.css';

function ScannerLog({ logs }) {
  const logEndRef = useRef(null);

  // Auto-scroll to bottom when new logs arrive
  useEffect(() => {
    if (logEndRef.current) {
      logEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [logs]);

  const getLogClass = (type) => {
    switch (type) {
      case 'success': return 'log-success';
      case 'error': return 'log-error';
      case 'warning': return 'log-warning';
      case 'pump': return 'log-pump';
      case 'spike': return 'log-spike';
      default: return 'log-info';
    }
  };

  return (
    <div className="scanner-log">
      {logs.length === 0 ? (
        <div className="log-empty">Scanner log will appear here...</div>
      ) : (
        logs.map((log, index) => (
          <div key={index} className={`log-entry ${getLogClass(log.type)}`}>
            <span className="log-time">{log.timestamp}</span>
            <span className="log-message">{log.message}</span>
          </div>
        ))
      )}
      <div ref={logEndRef} />
    </div>
  );
}

export default ScannerLog;
