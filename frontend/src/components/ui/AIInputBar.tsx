// Ruta: /frontend/src/components/ui/AIInputBar.tsx
import React, { useState, useRef, useEffect } from 'react';
import { ArrowUp } from 'lucide-react';
import { LiquidContainer } from './LiquidContainer';

interface AIInputBarProps {
  isSidebarOpen: boolean;
  onSubmit?: (text: string) => void;
}

export const AIInputBar: React.FC<AIInputBarProps> = ({ isSidebarOpen, onSubmit }) => {
  const [inputValue, setInputValue] = useState('');
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const handleSubmit = () => {
    if (inputValue.trim() && onSubmit) {
      onSubmit(inputValue);
      setInputValue('');
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInputValue(e.target.value);
    if (inputRef.current) {
      inputRef.current.style.height = 'auto'; // Reset height bounds to recalculate scrollHeight
      // Capped at 4 lines (approx 72px max-height for text) + scroll
      inputRef.current.style.height = `${Math.min(inputRef.current.scrollHeight, 72)}px`;
    }
  };

  // Reset textarea height when it's totally clear (e.g. on submit)
  useEffect(() => {
    if (inputValue === '' && inputRef.current) {
      inputRef.current.style.height = 'auto';
    }
  }, [inputValue]);

  // Para que el input se foquee y no se superponga la UI
  useEffect(() => {
    // Podríamos enfocar al inicio si es necesario, o mantenerlo tranquilo
  }, []);

  return (
    <div
      className={`absolute transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] z-[100] flex items-end gap-3 ${isSidebarOpen ? 'left-[calc(50%+128px)]' : 'left-1/2'
        } -translate-x-1/2 transform pointer-events-auto`}
      style={{ bottom: '2rem' }}
    >
      <LiquidContainer
        className="flex min-h-[44px] h-auto rounded-[22px] w-[400px] sm:w-[500px] md:w-[600px] shadow-lg flex-shrink-0"
        contentClassName="w-full h-full px-5 py-[12px] flex items-center"
      >
        <textarea
          ref={inputRef}
          rows={1}
          value={inputValue}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          placeholder="Describe your needs..."
          className="w-full bg-transparent border-none outline-none text-[var(--text-primary)] placeholder-[var(--text-secondary)] text-[14px] font-medium focus:ring-0 resize-none overflow-y-auto custom-scrollbar"
          style={{ height: '20px', lineHeight: '20px' }}
        />
      </LiquidContainer>

      <LiquidContainer
        as="button"
        isInteractive
        onClick={handleSubmit}
        // Botón proporcional: bajamos a 44x44px y usamos rounded-full
        className="flex items-center justify-center w-[44px] h-[44px] rounded-[22px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] shadow-lg flex-shrink-0 group"
      >
        {/* Ícono ligeramente más pequeño (de 20 a 18) para mantener la proporción del nuevo botón */}
        <ArrowUp size={18} strokeWidth={2.5} className="group-hover:translate-y-[-2px] transition-transform duration-300" />
      </LiquidContainer>
    </div>
  );
};