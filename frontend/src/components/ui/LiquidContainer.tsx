import React from "react";
import { motion, type HTMLMotionProps } from "framer-motion";

interface LiquidContainerProps extends HTMLMotionProps<"div"> {
  children: React.ReactNode;
  className?: string;
  contentClassName?: string;
  isInteractive?: boolean;
  as?: "div" | "button" | "section" | "article";
}

// 1. Envolvemos el componente en forwardRef
export const LiquidContainer = React.forwardRef<HTMLDivElement, LiquidContainerProps>(({
  children,
  className = "",
  contentClassName = "",
  isInteractive = false,
  as = "div",
  style,
  ...props
}, ref) => { // 2. Recibimos el 'ref' aquí
  
  const baseStyles = `
    relative overflow-hidden
    bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.1)] backdrop-blur-xl
    border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.2)]
    shadow-[0_4px_12px_rgba(0,0,0,0.03)]
    transition-all duration-300 ease-out
  `;

  const interactiveStyles = isInteractive
    ? "hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.2)] hover:border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.4)] hover:shadow-[0_8px_24px_rgba(0,0,0,0.06)] active:scale-[0.98] active:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.3)] cursor-pointer"
    : "";

  const Component = motion[as] as typeof motion.div;

  return (
    <Component
      ref={ref} // 3. Conectamos el ref al elemento DOM real
      className={`${baseStyles} ${interactiveStyles} ${className}`}
      style={{
        backdropFilter: 'blur(var(--app-glass-blur, 20px))',
        WebkitBackdropFilter: 'blur(var(--app-glass-blur, 20px))',
        ...(style as React.CSSProperties | undefined),
      }}
      {...props}
    >
      <div className="absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-white/50 to-transparent opacity-60 pointer-events-none" />
      <div className="absolute inset-0 bg-gradient-to-b from-white/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none" />
      <div className={`relative z-10 ${contentClassName}`}>
        {children}
      </div>
    </Component>
  );
});

// Necesario para debugging en React DevTools
LiquidContainer.displayName = "LiquidContainer";
