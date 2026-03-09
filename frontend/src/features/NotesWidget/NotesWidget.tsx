// Ruta: /frontend/src/features/widgets/NotesWidget.tsx

import React from 'react';

interface NotesWidgetProps {
  widgetId: string;
  content: string;
  onContentChange: (newContent: string) => void;
}

export const NotesWidget: React.FC<NotesWidgetProps> = ({ widgetId, content, onContentChange }) => {
  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    onContentChange(e.target.value);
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