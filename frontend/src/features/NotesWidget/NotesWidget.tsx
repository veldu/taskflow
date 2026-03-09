// Ruta: /frontend/src/features/widgets/NotesWidget.tsx

import React, { useState, useEffect, useCallback } from 'react';
import { debounce } from 'lodash'; // Necesitarás instalar lodash: npm install lodash @types/lodash

interface NotesWidgetProps {
  widgetId: string;
  initialContent?: string;
}

export const NotesWidget: React.FC<NotesWidgetProps> = ({ widgetId, initialContent = "" }) => {
  const [content, setContent] = useState(initialContent);

  // 1. FUNCIÓN DE GUARDADO (Debounced)
  const saveContent = useCallback(
    debounce(async (newText: string) => {
      try {
        await fetch(`http://localhost:8000/api/widgets/${widgetId}/config`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ config: { content: newText } })
        });
        console.log("Nota guardada en SQLite");
      } catch (error) {
        console.error("Error guardando nota:", error);
      }
    }, 1000), // Espera 1 segundo tras dejar de escribir
    [widgetId]
  );

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const value = e.target.value;
    setContent(value);
    saveContent(value);
  };

  return (
    <div className="h-full w-full flex flex-col">
      <textarea
        value={content}
        onChange={handleChange}
        placeholder="Escribe algo aquí..."
        className="flex-1 w-full bg-transparent outline-none resize-none 
                   text-[13px] leading-relaxed text-[var(--text-primary)] 
                   placeholder:text-[var(--text-secondary)] placeholder:opacity-40
                   custom-scrollbar"
      />
      <style>{`
        .custom-scrollbar::-webkit-scrollbar { width: 4px; }
        .custom-scrollbar::-webkit-scrollbar-thumb { 
          background: rgba(var(--theme-r),var(--theme-g),var(--theme-b), 0.2); 
          border-radius: 10px; 
        }
      `}</style>
    </div>
  );
};