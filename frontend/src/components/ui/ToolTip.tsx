import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { FloatingPortal } from "@floating-ui/react";
import type { Placement } from "@floating-ui/react";
import { LiquidContainer } from "./LiquidContainer";

interface TooltipProps {
  children: React.ReactNode;
  content: string;
  delay?: number;
  position?: Placement;
}

export const Tooltip: React.FC<TooltipProps> = ({
  children,
  content,
  delay = 500,
  position = "bottom",
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [floatingStyle, setFloatingStyle] = useState<React.CSSProperties>({});
  const triggerRef = useRef<HTMLElement | null>(null);
  const openTimerRef = useRef<number | null>(null);

  useEffect(() => () => {
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const updatePosition = () => {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) {
        return;
      }

      const gap = 10;
      const nextStyle: React.CSSProperties = {
        position: "fixed",
        left: rect.left + rect.width / 2,
      };

      if (position === "top") {
        nextStyle.top = rect.top - gap;
        nextStyle.transform = "translate(-50%, -100%)";
      } else if (position === "left") {
        nextStyle.left = rect.left - gap;
        nextStyle.top = rect.top + rect.height / 2;
        nextStyle.transform = "translate(-100%, -50%)";
      } else if (position === "right") {
        nextStyle.left = rect.right + gap;
        nextStyle.top = rect.top + rect.height / 2;
        nextStyle.transform = "translate(0, -50%)";
      } else {
        nextStyle.top = rect.bottom + gap;
        nextStyle.transform = "translate(-50%, 0)";
      }

      setFloatingStyle(nextStyle);
    };

    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);

    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [isOpen, position]);

  const openTooltip = () => {
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current);
    }

    openTimerRef.current = window.setTimeout(() => {
      setIsOpen(true);
      openTimerRef.current = null;
    }, delay);
  };
  const closeTooltip = () => {
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    setIsOpen(false);
  };

  return (
    <>
      <span
        ref={triggerRef as React.RefObject<HTMLSpanElement>}
        className="contents"
        onMouseEnter={openTooltip}
        onMouseLeave={closeTooltip}
        onFocus={openTooltip}
        onBlur={closeTooltip}
      >
        {children}
      </span>

      <FloatingPortal>
        <AnimatePresence>
          {isOpen && (
            <motion.div
              style={floatingStyle}
              initial={{ opacity: 0, scale: 0.9, y: 4 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              className="z-[9999] font-sans pointer-events-none"
            >
              <LiquidContainer className="px-3 py-1.5 rounded-lg !bg-black/80 !border-white/10 shadow-xl backdrop-blur-md">
                <span className="text-[11px] font-medium text-white/90 whitespace-nowrap tracking-wide">
                  {content}
                </span>
              </LiquidContainer>
            </motion.div>
          )}
        </AnimatePresence>
      </FloatingPortal>
    </>
  );
};
