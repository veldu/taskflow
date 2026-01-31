import React, { useRef, useEffect, useState} from "react";
import { motion, useMotionValue } from "framer-motion";

// Tamaño del lienzo
const CANVAS_SIZE = 4000;

interface WorkspaceCanvasProps {
  children: React.ReactNode;
}

const WorkspaceCanvas: React.FC<WorkspaceCanvasProps> = ({ children }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [constraints, setConstraints] = useState({ left: 0, right: 0, top: 0, bottom: 0 });

  // Valores de posición, coordenadas
  const x = useMotionValue(0);
  const y = useMotionValue(0);

  // Configurar las restricciones de arrastre basadas en el tamaño del contenedor
  useEffect(() => {
    const updateConstraints = () => {
      if (containerRef.current) {
        const { width, height } = containerRef.current.getBoundingClientRect();
        // El canvas debe poder moverse hasta que sus bordes toquen los bordes del viewport
        // TamañoCanvas - TamañoViewport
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
    /* Viewport: La ventana visible */
    <div 
      ref={containerRef} 
      className="w-full h-screen overflow-hidden relative transition-colors duration-300 bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),var(--bg-opacity))]"
    >
      {/* Canvas: La superficie gigante arrastrable */}
      <motion.div
        drag
        dragConstraints={constraints}
        dragElastic={0.2}     // Rebote elástico al llegar al borde
        dragMomentum={true}   // Inercia física al soltar

        // Controlar frenado de la inercia
        dragTransition={{ 
            power: 0.15,        // Cuanto menor sea, menos desliza tras soltar
            timeConstant: 200,  // Cuanto menor sea, más rápido llega al reposo
            modifyTarget: target => Math.round(target / 20) * 20 // Snap sutil a la rejilla
        }}
        
        // Framer Motion maneja x e y automáticamente.
        style={{ 
            width: CANVAS_SIZE, 
            height: CANVAS_SIZE,
            x, 
            y,
            cursor: "grab",
            backgroundImage: 'var(--background-image-dot-pattern)',
        }}
        // Al clicar, cambiamos el cursor
        whileTap={{ cursor: "grabbing" }}
        
        // Posición inicial centrada (aprox)
        initial={{ x: -CANVAS_SIZE / 4, y: -CANVAS_SIZE / 4 }}
        
        // Clase de Tailwind v4
        className="relative"
      >
        {/* Contenedor interno con padding para que los widgets no toquen los bordes absolutos */}
        <div className="relative w-full h-full p-20">
            
            {/* Marcador del origen (centro del canvas) solo visual */}
            <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 text-[var(--text-secondary)] text-sm font-medium pointer-events-none select-none">
                TaskFlow Workspace Origin
            </div>
            
            {children}
        </div>
      </motion.div>
    </div>
  );
};

export { WorkspaceCanvas };