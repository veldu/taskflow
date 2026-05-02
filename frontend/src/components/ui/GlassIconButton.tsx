import React from 'react';
import { LiquidContainer } from './LiquidContainer';
import { cn } from '../../lib/utils';

type GlassIconButtonSize = 'sm' | 'md';

interface GlassIconButtonProps {
  size?: GlassIconButtonSize;
  isActive?: boolean;
  children: React.ReactNode;
  className?: string;
  disabled?: boolean;
  style?: React.CSSProperties;
  onClick?: React.MouseEventHandler<HTMLDivElement>;
  title?: string;
  'aria-label'?: string;
  'aria-disabled'?: boolean;
}

const sizeClasses: Record<GlassIconButtonSize, string> = {
  sm: 'w-8 h-8 rounded-full',
  md: 'w-[44px] h-[44px] rounded-[22px]',
};

export const GlassIconButton = React.forwardRef<HTMLDivElement, GlassIconButtonProps>(
  ({ size = 'sm', isActive = false, className, children, disabled, style, ...props }, ref) => (
    <LiquidContainer
      ref={ref}
      as="button"
      isInteractive={!disabled}
      aria-disabled={disabled}
      className={cn(
        'group flex items-center justify-center shadow-lg flex-shrink-0 transition-colors duration-300',
        sizeClasses[size],
        disabled
          ? 'text-[var(--text-secondary)]/50 cursor-default pointer-events-none'
          : isActive
            ? 'text-[var(--text-primary)]'
            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
        className,
      )}
      style={{
        ...(isActive
          ? {
            background: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.22)',
            borderColor: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.5)',
            boxShadow: 'inset 0 0 0 1px rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.14)',
          }
          : {}),
        ...(style ?? {}),
      }}
      {...props}
    >
      {children}
    </LiquidContainer>
  ),
);

GlassIconButton.displayName = 'GlassIconButton';
