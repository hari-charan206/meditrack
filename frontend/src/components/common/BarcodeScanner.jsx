import { useEffect, useRef } from 'react';

/**
 * Barcode / QR entry. Hardware scanners behave as a keyboard that types fast and
 * then sends Enter, so a focused field with a debounce-free submit is the whole
 * integration. A camera-based scanner can call `onScan` with its decoded value.
 */
export default function BarcodeScanner({ onScan, placeholder = 'Scan or type a barcode…', disabled }) {
  const inputRef = useRef(null);

  useEffect(() => {
    if (!disabled) inputRef.current?.focus();
  }, [disabled]);

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const value = inputRef.current?.value?.trim();
        if (value) {
          onScan(value);
          inputRef.current.value = '';
        }
      }}
    >
      <div className="row" style={{ gap: 8 }}>
        <input ref={inputRef} className="input" placeholder={placeholder} disabled={disabled} aria-label="Barcode" />
        <button type="submit" className="btn btn-gold" disabled={disabled}>
          Scan
        </button>
      </div>
    </form>
  );
}
