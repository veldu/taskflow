import React from 'react';
import { motion } from 'framer-motion';

export const DOCUMENT_PAGE_INSPECTOR_WIDTH_CLASS = 'w-64';

export const DocumentPageInspector: React.FC = () => (
  <motion.aside
    initial={{ x: 260, opacity: 0 }}
    animate={{ x: 0, opacity: 1 }}
    exit={{ x: 260, opacity: 0 }}
    transition={{
      x: { type: 'tween', duration: 0.22, ease: [0.22, 1, 0.36, 1] },
      opacity: { duration: 0.18, ease: 'easeOut' },
    }}
    style={{
      WebkitBackdropFilter: 'blur(var(--app-glass-blur, 20px))',
      backdropFilter: 'blur(var(--app-glass-blur, 20px))',
      background: 'linear-gradient(to bottom, rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.9), rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.6))',
      borderLeftColor: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.4)',
    }}
    className={`absolute right-0 top-0 z-[60] flex h-full ${DOCUMENT_PAGE_INSPECTOR_WIDTH_CLASS} select-none flex-col border-l pt-[60px] shadow-[-4px_0_24px_rgba(0,0,0,0.02)]`}
    aria-label="Document inspector"
  >
    <div className="flex-1 px-4 py-5" />
  </motion.aside>
);
