import React from 'react';
import { cn } from '@/lib/utils';

interface FaIconProps {
  /** Font Awesome classes, e.g. "fa-solid fa-wallet" or shorthand "fa-wallet" (defaults to fa-solid) */
  icon: string;
  className?: string;
}

export const FaIcon: React.FC<FaIconProps> = ({ icon, className }) => {
  const hasStylePrefix =
    icon.includes('fa-solid') ||
    icon.includes('fa-regular') ||
    icon.includes('fa-brands');
  const fullClass = hasStylePrefix ? icon : `fa-solid ${icon}`;

  return (
    <i
      className={cn(fullClass, 'inline-flex items-center justify-center leading-none', className)}
      aria-hidden="true"
    />
  );
};
