import { motion } from 'framer-motion';
import { STARTUP_SPLASH_TRANSITION } from './startupSplashTransition';

export const StartupSplash = () => {
  return (
    <motion.div
      key="startup-splash"
      className="absolute inset-0 z-[300] flex items-center justify-center overflow-hidden bg-[var(--startup-splash-bg)]"
      initial={{ opacity: 1 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 1.02, filter: 'blur(10px)' }}
      transition={STARTUP_SPLASH_TRANSITION}
    >
      <div className="absolute inset-0 bg-[image:var(--startup-splash-halo)]" />
      <motion.div
        className="absolute left-1/2 top-1/2 h-[22rem] w-[22rem] rounded-full bg-[image:var(--startup-splash-orb)] blur-3xl"
        animate={{ scale: [0.94, 1.08, 0.96], opacity: [0.5, 0.88, 0.54] }}
        transition={{ duration: 3.6, repeat: Infinity, ease: 'easeInOut' }}
        style={{ x: '-50%', y: '-50%' }}
      />

      <div className="relative z-10 flex w-full max-w-[34rem] flex-col items-center px-8 text-center">
        <motion.div
          className="relative flex items-center justify-center"
          initial={{ opacity: 0, scale: 0.92, y: 10 }}
          animate={{ opacity: 1, scale: [0.96, 1.04, 0.96], y: 0 }}
          transition={{
            opacity: { duration: 0.45, ease: 'easeOut' },
            y: { duration: 0.45, ease: 'easeOut' },
            scale: { duration: 2.6, repeat: Infinity, ease: 'easeInOut' },
          }}
        >
          <img
            src="/taskflow-logo-light.png"
            alt="TaskFlow logo"
            className="relative h-32 w-32 object-contain"
          />
        </motion.div>

        <motion.h1
          className="mt-8 text-[2.35rem] font-black tracking-[-0.05em] text-[var(--text-primary)]"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1, duration: 0.5, ease: 'easeOut' }}
        >
          TaskFlow
        </motion.h1>
        <motion.p
          className="mt-4 text-[12px] font-black uppercase tracking-[0.34em] text-[var(--text-secondary)]"
          initial={{ opacity: 0 }}
          animate={{ opacity: [0.52, 1, 0.58] }}
          transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
        >
          Preparing your workspaces
        </motion.p>

        <div className="mt-7 flex items-center gap-2">
          {[0, 1, 2].map((dot) => (
            <motion.span
              key={dot}
              className="h-2.5 w-2.5 rounded-full bg-[var(--text-secondary)]"
              animate={{ opacity: [0.24, 1, 0.24], y: [0, -4, 0], scale: [0.92, 1.12, 0.92] }}
              transition={{ duration: 1.1, repeat: Infinity, ease: 'easeInOut', delay: dot * 0.14 }}
            />
          ))}
        </div>
      </div>
    </motion.div>
  );
};
