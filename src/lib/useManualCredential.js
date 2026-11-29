import { useEffect, useRef, useState } from 'react';

// Start without saved credentials. Editing unlocks only the field the user focuses.
export default function useManualCredential(enabled, fixedReadOnly = false, onClear) {
  const ref = useRef(null),
    touched = useRef(false),
    clearCallback = useRef(onClear);
  const [unlocked, setUnlocked] = useState(!enabled);
  clearCallback.current = onClear;
  useEffect(() => {
    if (!enabled || fixedReadOnly) return;
    const clear = () => {
      if (ref.current) ref.current.value = '';
      clearCallback.current?.();
    };
    touched.current = false;
    setUnlocked(false);
    clear();
    const timers = [0, 180, 700].map((delay) =>
      setTimeout(() => {
        if (!touched.current) clear();
      }, delay),
    );
    const restore = (event) => {
      if (event.persisted) {
        touched.current = false;
        setUnlocked(false);
        clear();
      }
    };
    window.addEventListener('pageshow', restore);
    return () => {
      timers.forEach(clearTimeout);
      window.removeEventListener('pageshow', restore);
    };
  }, [enabled, fixedReadOnly]);
  return {
    ref,
    readOnly: fixedReadOnly || (enabled && !unlocked),
    onFocus: () => {
      if (fixedReadOnly) return;
      if (enabled && !touched.current) {
        if (ref.current) ref.current.value = '';
        clearCallback.current?.();
      }
      touched.current = true;
      setUnlocked(true);
    },
  };
}
