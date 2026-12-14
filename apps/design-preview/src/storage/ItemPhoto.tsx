import type { ReactNode } from 'react';
import { mediaUrl } from '../runtime';
import type { Item } from './inventory';

// Keep the sample atlas out of persisted records and portable backups.
const cells = ['book', 'journal', 'scissors', 'cloth', 'remote', 'candle', 'bandaid', 'blanket', 'gamepad'];

export function ItemPhoto({
  item,
  className,
  fallback,
}: {
  item: Item;
  className?: string;
  fallback?: ReactNode;
}) {
  if (item.photo) return <img className={className} loading="lazy" src={mediaUrl(item.photo)} alt="" />;
  const index = item.sample ? cells.indexOf(item.id) : -1;
  if (index === -1) return fallback ?? null;
  return (
    <span
      className={'storage-sample-photo ' + (className ?? '')}
      aria-hidden="true"
      style={{
        backgroundImage: 'url("' + mediaUrl('/assets/storage-studio/item-extras.webp') + '")',
        backgroundPosition: (index % 3) * 50 + '% ' + Math.floor(index / 3) * 50 + '%',
      }}
    />
  );
}
