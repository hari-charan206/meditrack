import { useEffect, useState } from 'react';

/** Delays a fast-changing value (search boxes) so the API is not hit per keystroke. */
export function useDebounce(value, delay = 320) {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);

  return debounced;
}
