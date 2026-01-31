import React from 'react';
import { Saturation, Hue } from '@uiw/react-color';
import { useTheme } from '../../context/ThemeContext'; // Ajusta la ruta a tu contexto

export const ThemePicker = () => {
  const { hsva, setHsva } = useTheme();

  return (
    <div className="flex flex-col gap-3 p-3 w-56 select-none">
      
      {/* 1. Encabezado pequeño */}
      <div className="flex justify-between items-center mb-1">
        <span className="text-[10px] font-bold text-txt-muted uppercase tracking-wider">
          Color & Mood
        </span>
        {/* Círculo indicador del color actual */}
        <div 
          className="w-3 h-3 rounded-full border border-glass-border shadow-sm"
          style={{ backgroundColor: `hsl(${hsva.h}, ${hsva.s}%, ${hsva.v}%)` }}
        />
      </div>

      {/* 2. Área de Saturación/Brillo */}
      <div className="relative w-full h-28 rounded-lg overflow-hidden cursor-crosshair border border-glass-border shadow-inner">
        <Saturation 
          hsva={hsva} 
          onChange={(newColor) => setHsva({ ...hsva, ...newColor, a: hsva.a })} 
        />
      </div>

      {/* 3. Barra de Tono (Arcoiris) */}
      <div className="relative w-full h-3 rounded-full overflow-hidden cursor-pointer border border-glass-border">
        <Hue 
          hue={hsva.h} 
          onChange={(newHue) => setHsva({ ...hsva, ...newHue })} 
        />
      </div>
    </div>
  );
};