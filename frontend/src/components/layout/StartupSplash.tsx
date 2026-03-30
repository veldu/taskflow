import { motion } from 'framer-motion';

export const STARTUP_SPLASH_TRANSITION = {
  duration: 1.15,
  ease: [0.22, 1, 0.36, 1] as const,
};

export const StartupSplash = () => {
  return (
    <motion.div
      key="startup-splash"
      className="absolute inset-0 z-[300] flex items-center justify-center overflow-hidden bg-transparent"
      initial={{ opacity: 1 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 1.02, filter: 'blur(10px)' }}
      transition={STARTUP_SPLASH_TRANSITION}
    >
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,_rgba(255,140,198,0.24)_0%,_rgba(255,182,218,0.12)_20%,_rgba(255,232,242,0.08)_38%,_rgba(255,255,255,0.96)_72%)]" />
      <motion.div
        className="absolute left-1/2 top-1/2 h-[22rem] w-[22rem] rounded-full bg-[radial-gradient(circle,_rgba(255,96,175,0.28)_0%,_rgba(255,96,175,0.12)_32%,_rgba(255,96,175,0.03)_56%,_transparent_72%)] blur-3xl"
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
            src="/taskflow-dock-dev.png"
            alt="TaskFlow logo"
            className="relative h-32 w-32 object-contain drop-shadow-[0_18px_30px_rgba(255,95,170,0.18)]"
          />
        </motion.div>

        <motion.h1
          className="mt-8 text-[2.35rem] font-black tracking-[-0.05em] text-[#f058a5] drop-shadow-[0_14px_28px_rgba(255,93,165,0.18)]"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1, duration: 0.5, ease: 'easeOut' }}
        >
          TaskFlow
        </motion.h1>
        <motion.p
          className="mt-4 text-[12px] font-black uppercase tracking-[0.34em] text-[#d25a97]"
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
              className="h-2.5 w-2.5 rounded-full bg-[#ff6eb4]"
              animate={{ opacity: [0.24, 1, 0.24], y: [0, -4, 0], scale: [0.92, 1.12, 0.92] }}
              transition={{ duration: 1.1, repeat: Infinity, ease: 'easeInOut', delay: dot * 0.14 }}
            />
          ))}
        </div>
      </div>
    </motion.div>
  );
};
