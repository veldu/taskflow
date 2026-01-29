import React, { useState, cloneElement, isValidElement } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { LiquidContainer } from "./LiquidContainer";
import {
  useFloating,
  autoUpdate,
  offset,
  flip,
  shift,
  useHover,
  useInteractions,
  FloatingPortal,
  useMergeRefs, // Necesitamos esto para no sobrescribir refs existentes
} from "@floating-ui/react";
import type { Placement } from "@floating-ui/react";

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

  const { refs, floatingStyles, context } = useFloating({
    open: isOpen,
    onOpenChange: setIsOpen,
    placement: position,
    strategy: "fixed", 
    middleware: [offset(10), flip(), shift({ padding: 12 })],
    whileElementsMounted: autoUpdate, 
  });

  const hover = useHover(context, { delay: { open: delay, close: 0 }, restMs: 40 });
  const { getReferenceProps, getFloatingProps } = useInteractions([hover]);

  // Validamos que el hijo sea un elemento válido de React
  if (!isValidElement(children)) {
    console.error("Tooltip child must be a valid React element");
    return <>{children}</>;
  }

  // Cast the child to ReactElement so TypeScript knows .props is an object
  const child = children as React.ReactElement;
  const childProps = child.props ?? {};

  // Fusionamos las refs (la de FloatingUI + cualquier ref que ya tuviera el hijo)
  // @ts-ignore - Typescript a veces se queja con refs genéricas, ignoramos seguro aquí
  const ref = useMergeRefs([refs.setReference, (child as any).ref]);

  return (
    <>
      {/* MAGIA: En lugar de envolver en un <div>, clonamos el hijo (LiquidContainer)
        y le inyectamos las propiedades necesarias (ref, eventos de mouse).
        Así el layout de la TitleBar ve directamente el botón, sin intermediarios.
      */}
      {cloneElement(child, {
        ref,
        ...getReferenceProps(),
        ...childProps, // Mantenemos las props originales (onClick, className...)
      } as any)}

      <FloatingPortal>
        <AnimatePresence>
          {isOpen && (
            <motion.div
              ref={refs.setFloating}
              style={floatingStyles}
              {...getFloatingProps()}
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