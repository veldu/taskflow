import React, { useEffect, useState } from 'react';
import { Saturation, Hue } from '@uiw/react-color';
import { colord } from 'colord'; // O la librería que prefieras para HSV -> RGB
import { useThemeColor } from '../../hooks/useThemeColor';

export const ThemePicker = () => {
  // 1. Estado local para el picker (visual)
  const [hsva, setHsva] = useState({ h: 210, s: 0, v: 100, a: 1 }); // Empieza en blanco
  
  // 2. Tu hook "quirúrgico"
  const updateTheme = useThemeColor();

  // 3. Efecto: Cuando cambia el picker, actualiza el CSS global
  useEffect(() => {
    // Convertimos HSV a RGB
    const rgb = colord({ h: hsva.h, s: hsva.s, v: hsva.v }).toRgb();
    
    // Inyectamos los números en tus variables CSS
    updateTheme({ r: rgb.r, g: rgb.g, b: rgb.b });
    
  }, [hsva, updateTheme]);

  return (
    <div className="flex flex-col gap-3 p-3 w-56 select-none" onMouseDown={(e) => e.stopPropagation()}>
      {/* HEADER */}
      <div className="flex justify-between items-center mb-1">
        <span className="text-[10px] font-bold text-[var(--text-secondary)] uppercase tracking-wider">
          Tinte del Cristal
        </span>
        <div 
          className="w-3 h-3 rounded-full border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.3)] shadow-sm"
          style={{ backgroundColor: `rgba(${colord(hsva).toRgb().r}, ${colord(hsva).toRgb().g}, ${colord(hsva).toRgb().b}, 1)` }}
        />
      </div>

      {/* SATURATION AREA (Cuadrado) */}
      <div className="relative w-full h-28 rounded-lg overflow-hidden cursor-crosshair border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.2)] shadow-inner">
        <Saturation 
          hsva={hsva} 
          onChange={(newColor) => setHsva({ ...hsva, ...newColor, a: hsva.a })} 
        />
      </div>

      {/* HUE BAR (Barra arcoiris) */}
      <div className="relative w-full h-3 rounded-full overflow-hidden cursor-pointer border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.2)]">
        <Hue 
          hue={hsva.h} 
          onChange={(newHue) => setHsva({ ...hsva, ...newHue })} 
        />
      </div>
    </div>
  );
};