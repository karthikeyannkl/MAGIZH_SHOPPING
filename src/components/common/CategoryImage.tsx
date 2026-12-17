import React, { useState, useEffect } from 'react';
import { Image as ImageIcon } from 'lucide-react';

export const isCategoryImageUrl = (val?: string | null): boolean => {
  if (!val || typeof val !== 'string') return false;
  const s = val.trim();
  if (!s) return false;
  return (
    s.startsWith('/api/') ||
    s.startsWith('/uploads/') ||
    s.startsWith('/') ||
    s.startsWith('http://') ||
    s.startsWith('https://') ||
    s.startsWith('data:image/')
  );
};

interface CategoryImageProps {
  icon?: string | null;
  name: string;
  size?: 'sm' | 'md' | 'lg';
  selected?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<'sm' | 'md' | 'lg', string> = {
  sm: 'w-7 h-7 rounded-lg text-base',
  md: 'w-11 h-11 rounded-xl text-xl',
  lg: 'w-14 h-14 rounded-2xl text-2xl',
};

export const CategoryImage: React.FC<CategoryImageProps> = ({
  icon,
  name,
  size = 'md',
  selected = false,
  className = '',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [icon]);

  const raw = (icon || '').trim();
  const isImage = isCategoryImageUrl(raw);
  const sizeCls = SIZE_CLASSES[size];

  if (isImage && !imgFailed) {
    return (
      <div
        className={`${sizeCls} overflow-hidden shrink-0 border flex items-center justify-center ${
          selected
            ? 'border-white/40 bg-white/15'
            : 'border-cream-300 bg-cream-50'
        } ${className}`}
      >
        <img
          src={raw}
          alt={name || 'Category'}
          loading="lazy"
          className="w-full h-full object-cover"
          onError={() => setImgFailed(true)}
        />
      </div>
    );
  }

  // Graceful placeholder when an uploaded image fails to load (never displays raw path text!)
  if (isImage && imgFailed) {
    return (
      <div
        title={`${name || 'Category'} image unavailable`}
        data-testid="category-image-placeholder"
        className={`${sizeCls} shrink-0 border flex items-center justify-center ${
          selected
            ? 'border-white/30 bg-white/15 text-cream-100'
            : 'border-cream-300 bg-gradient-to-br from-emerald-50 to-amber-50 text-magizh-700'
        } ${className}`}
      >
        <ImageIcon className={size === 'sm' ? 'w-3.5 h-3.5' : 'w-5 h-5'} />
      </div>
    );
  }

  // Short emoji/symbol fallback (never render long raw path strings or text)
  const displaySymbol = raw && raw.length <= 6 && !raw.includes('/') ? raw : '🌾';

  return (
    <div
      className={`${sizeCls} shrink-0 border flex items-center justify-center ${
        selected
          ? 'border-white/30 bg-white/15'
          : 'border-cream-300 bg-white shadow-2xs'
      } ${className}`}
    >
      <span className="leading-none select-none">{displaySymbol}</span>
    </div>
  );
};
