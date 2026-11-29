import { useState } from 'react';
export default function CarImage({ src, alt = '', ...props }) {
  const [failedSrc, setFailedSrc] = useState(null);
  return (
    <img
      {...props}
      src={failedSrc === src || !src ? '/cars/unavailable.svg' : src}
      alt={alt}
      onError={() => setFailedSrc(src)}
    />
  );
}
