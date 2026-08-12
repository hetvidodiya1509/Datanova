import { useEffect, useState } from 'react';

export default function AnimatedBar({ pct, trackClass, fillClass, style }) {
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const id = requestAnimationFrame(() => setWidth(pct));
    return () => cancelAnimationFrame(id);
  }, [pct]);
  return (
    <div className={trackClass}>
      <div className={fillClass} style={{ width: width + '%', ...style }} />
    </div>
  );
}
