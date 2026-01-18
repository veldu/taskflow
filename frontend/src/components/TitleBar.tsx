export const TitleBar = () => {
  return (
    <header 
      className="fixed top-0 left-0 right-0 h-10 flex items-center bg-transparent z-50"
      style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
    >
      {/* Importante: Los botones de cerrar/minimizar de macOS 
          están en los primeros ~80px. Dejamos ese espacio libre. 
      */}
      <div className="w-20 h-full" />
      
      <div className="flex-1 h-full flex items-center justify-center">
        <span className="text-[11px] font-medium text-white/30 tracking-wider uppercase">
          TaskFlow AI
        </span>
      </div>

      {/* Si añades botones aquí, deben tener no-drag */}
      <div className="w-20 h-full" style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties} />
    </header>
  );
};