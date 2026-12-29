'use client';
import { useState } from 'react';
export default function Share() {
  const [message, set] = useState('');
  return (
    <div className="sharing my-6 flex flex-wrap justify-center gap-3">
      <button
        className="action"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(location.href);
            set('Link copied');
          } catch {
            set(location.href);
          }
        }}
      >
        Copy public link
      </button>
      <button className="action secondary" onClick={() => window.print()}>
        Print or save PDF
      </button>
      <p role="status" className="w-full break-all text-center">
        {message}
      </p>
    </div>
  );
}
