import React, { useRef, useEffect, useState } from "react";
import { motion, useMotionValue } from "framer-motion";

const CANVAS_SIZE = 4000;

export const WorkspaceCanvas: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [constraints, setConstraints] = useState({ left: 0, right: 0, top: 0, bottom: 0 });
  const x = useMotionValue(0);
  const y = useMotionValue(0);

  useEffect(() => {
    const updateConstraints = () => {
      if (containerRef.current) {
        const { width, height } = containerRef.current.getBoundingClientRect();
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
    <div ref={containerRef} className="w-full h-screen overflow-hidden relative">
      <motion.div
        drag
        dragConstraints={constraints}
        dragMomentum={true}
        dragTransition={{ power: 0.2, timeConstant: 250 }}
        style={{ 
          width: CANVAS_SIZE, 
          height: CANVAS_SIZE, 
          x, y,
          backgroundImage: 'radial-gradient(rgba(0, 0, 0, 0.1) 1px, transparent 1px)',
          backgroundSize: '40px 40px'
        }}
        initial={{ x: 0, y: 0 }}
        className="relative" // Empieza en el tope izquierdo del canvas
      >
        {children}
      </motion.div>
    </div>
  );
};