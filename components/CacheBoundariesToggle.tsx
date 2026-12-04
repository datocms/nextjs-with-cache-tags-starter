'use client';

import { useEffect, useState } from 'react';

/**
 * For educational purposes only. Shows or hides the boxes that explain how
 * each part of the page is cached (see `CacheBoundary.tsx`).
 */
export default function CacheBoundariesToggle() {
  const [isShowingBoundaries, setIsShowingBoundaries] = useState(false);

  useEffect(() => {
    document.documentElement.toggleAttribute(
      'data-show-cache-boundaries',
      isShowingBoundaries,
    );
  }, [isShowingBoundaries]);

  return (
    <button
      type="button"
      className="cache-boundaries-toggle"
      aria-pressed={isShowingBoundaries}
      onClick={() => setIsShowingBoundaries((isShowing) => !isShowing)}
    >
      {isShowingBoundaries ? 'Hide cache boundaries' : 'Show cache boundaries'}
    </button>
  );
}
