// Ruta: /frontend/src/features/workspace/WorkspaceCanvas.tsx

import React, { useRef, useEffect, useState } from "react";
import { motion, useDragControls, useMotionValue } from "framer-motion";

const CANVAS_SIZE = 4000;

export const WorkspaceCanvas: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [constraints, setConstraints] = useState({ left: 0, right: 0, top: 0, bottom: 0 });
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const controls = useDragControls();

  useEffect(() => {
    const updateConstraints = () => {
      if (containerRef.current) {
        const { width, height } = containerRef.current.getBoundingClientRect();
        // Calculamos los límites para que el canvas no se escape de la pantalla
        setConstraints({
          left: -(CANVAS_SIZE - width),
          top: -(CANVAS_SIZE - height),
          right: 0,
          bottom: 0,
        });
      }
    };
    updateConstraints();
    window.addEventListener("resize", updateConstraints);
    return () => window.removeEventListener("resize", updateConstraints);
  }, []);

  return (
    // Contenedor principal (la "ventana" de la pantalla)
    <div ref={containerRef} className="w-full h-screen overflow-hidden bg-slate-50 relative">
      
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
        initial={{ x: -(CANVAS_SIZE / 2) + 500, y: -(CANVAS_SIZE / 2) + 400 }}
        // Quitamos el pt-40 y aseguramos que es relative para que los widgets usen absolute
        className="relative cursor-grab active:cursor-grabbing" 
      >
        {children}
      </motion.div>
    </div>
  );
};