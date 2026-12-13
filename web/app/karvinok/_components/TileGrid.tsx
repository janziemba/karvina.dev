import { Children, type ReactNode } from 'react';

/**
 * Event tiles in one column on narrow containers and two on wide ones. The column count follows the container's
 * width (a CSS container query, not the window), so it holds inside the centred `max-w-5xl` column. It replaces the
 * Expo version's measured `onLayout` width and needs no client JavaScript.
 */
export default function TileGrid({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="@container">
      <ul aria-label={label} className="grid grid-cols-1 gap-3 @min-[40rem]:grid-cols-2">
        {Children.map(children, (child) => (
          <li className="flex flex-col">{child}</li>
        ))}
      </ul>
    </div>
  );
}
