import React from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { WorkspaceOverlayLayerProvider } from '../workspace/WorkspaceOverlayScaleContext';
import { WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE } from '../workspace/workspaceKeyboardNavigation';
import { TaskTypeManagerPanel } from './TaskTypeManagerPanel';
import type { TaskTypeEntity } from '../../types/taskType';
import type { WorkflowEntity } from '../../types/workflow';

interface TaskTypeModalProps {
  isOpen: boolean;
  workspaceId: string;
  taskTypes: TaskTypeEntity[];
  workflows: WorkflowEntity[];
  onClose: () => void;
  onCreated: (taskTypeId: string) => void;
}

export const TaskTypeModal: React.FC<TaskTypeModalProps> = ({
  isOpen,
  workspaceId,
  taskTypes,
  workflows,
  onClose,
  onCreated,
}) => {
  if (typeof document === 'undefined') return null;

  return createPortal(
    <>
      <AnimatePresence>
        {isOpen ? (
          <WorkspaceOverlayLayerProvider zIndex={1300}>
            <div
              className="fixed inset-0 z-[1200] flex items-center justify-center p-6"
              {...{ [WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE]: 'true' }}
            >
              <motion.button
                type="button"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="absolute inset-0 bg-black/28"
                style={{
                  backdropFilter: 'blur(16px) saturate(1.02)',
                  WebkitBackdropFilter: 'blur(16px) saturate(1.02)',
                }}
                {...{ [WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE]: 'true' }}
                onClick={onClose}
              />

              <motion.section
                role="dialog"
                aria-modal="true"
                aria-label="Manage task types"
                {...{ [WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE]: 'true' }}
                initial={{ opacity: 0, y: 12, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 12, scale: 0.96 }}
                className="relative z-10 flex max-h-[calc(100vh-3rem)] w-full max-w-2xl flex-col overflow-hidden rounded-[28px] border shadow-[0_48px_140px_-32px_rgba(0,0,0,0.44)] min-h-0"
                style={{
                  borderColor: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.36)',
                  background: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.85)',
                }}
              >
                <button
                  type="button"
                  onClick={onClose}
                  className="absolute right-5 top-5 z-10 inline-flex h-10 w-10 items-center justify-center rounded-full text-[var(--text-secondary)] transition-[background-color,color] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] sm:right-6 sm:top-6"
                  style={{ background: 'transparent' }}
                  aria-label="Close"
                >
                  <X size={18} />
                </button>

                <div className="min-h-0 flex-1 overflow-y-auto px-5 py-6 sm:px-8 sm:py-8">
                  <div className="mx-auto flex w-full max-w-[680px] flex-col gap-6">
                    <div>
                      <h2 className="text-lg font-black text-[var(--text-primary)]">Task Types</h2>
                      <p className="mt-1 text-sm text-[var(--text-secondary)]">
                        Types classify tasks and can suggest a default reusable workflow.
                      </p>
                    </div>

                    <TaskTypeManagerPanel
                      workspaceId={workspaceId}
                      taskTypes={taskTypes}
                      workflows={workflows}
                      onCreated={onCreated}
                    />
                  </div>
                </div>
              </motion.section>
            </div>
          </WorkspaceOverlayLayerProvider>
        ) : null}
      </AnimatePresence>
    </>,
    document.body,
  );
};
