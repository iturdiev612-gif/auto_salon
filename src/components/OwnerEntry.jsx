import { useRef } from 'react';
import BrandMark from './BrandMark.jsx';

export default function OwnerEntry({ onOpen }) {
  const clicks = useRef({ count: 0, at: 0 });
  return (
    <button
      type="button"
      className="brand-logo owner-entry-mark"
      aria-label="The Family Auto"
      onClick={() => {
        const now = Date.now();
        clicks.current = {
          count: now - clicks.current.at < 1800 ? clicks.current.count + 1 : 1,
          at: now,
        };
        if (clicks.current.count === 5) {
          clicks.current.count = 0;
          onOpen();
        }
      }}
    >
      <BrandMark />
      <span>
        THE FAMILY <b>AUTO</b>
        <small>PREMIUM AUTOMOBILES</small>
      </span>
    </button>
  );
}
