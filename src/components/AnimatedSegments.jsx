import { useLayoutEffect, useRef, useState } from 'react';

// Motion inspired by the supplied DesignBookmark Segmented Control example.
export default function AnimatedSegments({
  options,
  value,
  onChange,
  className = '',
  label,
  as: Tag = 'div',
}) {
  const ref = useRef(null);
  const [position, setPosition] = useState(null);
  const signature = options.map((item) => `${item.value}:${item.label}`).join('|');
  useLayoutEffect(() => {
    const root = ref.current;
    let activeEffect = true;
    const measure = () => {
      if (!activeEffect) return;
      const active = [...root.querySelectorAll('[data-segment]')].find(
        (item) => item.dataset.segment === String(value),
      );
      if (active)
        setPosition((old) =>
          old?.x === active.offsetLeft && old?.width === active.offsetWidth
            ? old
            : { x: active.offsetLeft, width: active.offsetWidth },
        );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    document.fonts?.ready.then(() => {
      if (root.isConnected) measure();
    });
    return () => {
      activeEffect = false;
      observer.disconnect();
    };
  }, [value, signature]);
  return (
    <Tag ref={ref} className={`animated-segments ${className}`} aria-label={label}>
      <span
        aria-hidden="true"
        className="segment-highlight"
        style={{
          opacity: position ? 1 : 0,
          width: position?.width || 0,
          transform: `translateX(${position?.x || 0}px)`,
        }}
      />
      {options.map((item) => {
        const props = {
          'data-segment': item.value,
          className: value === item.value ? 'segment-selected' : '',
          onClick: (event) => onChange(item.value, event),
        };
        return item.href ? (
          <a
            key={item.value}
            {...props}
            href={item.href}
            aria-current={value === item.value ? 'page' : undefined}
          >
            {item.label}
          </a>
        ) : (
          <button
            key={item.value}
            {...props}
            type="button"
            aria-pressed={value === item.value}
            onKeyDown={(event) => {
              const index = options.findIndex((option) => option.value === item.value);
              const next =
                event.key === 'ArrowRight'
                  ? (index + 1) % options.length
                  : event.key === 'ArrowLeft'
                    ? (index - 1 + options.length) % options.length
                    : event.key === 'Home'
                      ? 0
                      : event.key === 'End'
                        ? options.length - 1
                        : -1;
              if (next >= 0) {
                event.preventDefault();
                onChange(options[next].value, event);
                ref.current.querySelectorAll('button')[next].focus();
              }
            }}
          >
            {item.label}
          </button>
        );
      })}
    </Tag>
  );
}
