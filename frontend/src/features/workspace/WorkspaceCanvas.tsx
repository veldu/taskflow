// Ruta: /frontend/src/features/workspace/WorkspaceCanvas.tsx

import React, { useRef, useEffect, useState } from "react";
import { motion, useDragControls, useMotionValue } from "framer-motion";
import { useWorkspaceUIStore } from "../../store/useWorkspaceUIStore";

const CANVAS_SIZE = 4000;

export const WorkspaceCanvas: React.FC<{
  children: React.ReactNode;
  onViewportCenterChange?: (center: { x: number; y: number }) => void;
}> = ({ children, onViewportCenterChange }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const containerSizeRef = useRef({ width: 0, height: 0 });
  const [constraints, setConstraints] = useState({ left: 0, right: 0, top: 0, bottom: 0 });
  const initialX = -(CANVAS_SIZE / 2) + 500;
  const initialY = -(CANVAS_SIZE / 2) + 400;
  const x = useMotionValue(initialX);
  const y = useMotionValue(initialY);
  const controls = useDragControls();
  const setFocusedWidgetId = useWorkspaceUIStore((state) => state.setFocusedWidgetId);

  const reportCenter = (xVal: number, yVal: number) => {
    if (!onViewportCenterChange) return;
    const { width, height } = containerSizeRef.current;
    if (!width || !height) return;
    onViewportCenterChange({ x: -xVal + width / 2, y: -yVal + height / 2 });
  };

  useEffect(() => {
    if (!containerRef.current) return;

    const updateConstraints = (width: number, height: number) => {
      // Guardamos el tamaño para poder calcular el centro de la vista
      containerSizeRef.current = { width, height };

      // Calculamos los límites para que el canvas no se escape de la pantalla
      setConstraints({
        left: -(CANVAS_SIZE - width),
        top: -(CANVAS_SIZE - height),
        right: 0,
        bottom: 0,
      });

      // Reportamos el centro a quien lo necesite
      reportCenter(x.get(), y.get());
    };

    // Usamos ResizeObserver para detectar cuando el container ya tiene tamaño.
    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const { width, height } = entry.contentRect;
      updateConstraints(width, height);
    });

    ro.observe(containerRef.current);

    // Fallback en caso de navegadores sin ResizeObserver o si no se dispara.
    const handleResize = () => {
      if (!containerRef.current) return;
      const { width, height } = containerRef.current.getBoundingClientRect();
      updateConstraints(width, height);
    };

    window.addEventListener("resize", handleResize);
    handleResize();

    return () => {
      ro.disconnect();
      window.removeEventListener("resize", handleResize);
    };
  }, []); // x e y son referencias estables de useMotionValue

  useEffect(() => {
    // Cuando la cámara se mueve (x/y), recalculamos el centro de la vista
    const unsubscribeX = x.onChange((val) => reportCenter(val, y.get()));
    const unsubscribeY = y.onChange((val) => reportCenter(x.get(), val));
    return () => {
      unsubscribeX();
      unsubscribeY();
    };
  }, []); // x e y son referencias estables de useMotionValue

  return (
    // Contenedor principal (la "ventana" de la pantalla)
    <div ref={containerRef} className="w-full h-screen overflow-hidden bg-transparent relative">

      {/* El Lienzo Infinito */}
      <motion.div
        drag
        dragControls={controls}
        dragListener={false}
        dragConstraints={constraints}
        dragMomentum={true}
        dragTransition={{ power: 0.2, timeConstant: 250 }}
        onPointerDown={(e) => {
          // Solo arrastrar el canvas si clicamos directamente en el fondo (no en un widget)
          if (e.target === e.currentTarget) {
            controls.start(e.nativeEvent);
            setFocusedWidgetId(null);
          }
        }}
        style={{
          width: CANVAS_SIZE,
          height: CANVAS_SIZE,
          x,
          y,
          backgroundImage: 'radial-gradient(rgba(0, 0, 0, 0.08) 1px, transparent 1px)',
          backgroundSize: '40px 40px'
        }}
        // Empezamos enfocando el centro del canvas, no la esquina superior izquierda
        initial={{ x: initialX, y: initialY }}
        // Quitamos el pt-40 y aseguramos que es relative para que los widgets usen absolute
        className="relative cursor-grab active:cursor-grabbing"
      >
        {children}
      </motion.div>
    </div>
  );
};
