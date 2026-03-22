import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { createPortal } from 'react-dom';
import {
  Bot,
  CircleUserRound,
  CreditCard,
  Layers3,
  MonitorCog,
  Paintbrush,
  Sparkles,
  X,
} from 'lucide-react';
import { colord } from 'colord';
import { LiquidContainer } from './LiquidContainer';
import { ThemePicker } from './ThemePicker';
import { useSettingsStore } from '../../store/useSettingsStore';
import { DEFAULT_APP_SETTINGS, type AppSettings, type SettingsSectionId } from '../../types/settings';
import {
  THEME_PRESETS,
  WORKSPACE_PATTERNS,
  getPresetIdForColor,
  getWorkspacePatternStyle,
} from '../../lib/appearance';
import { cn } from '../../lib/utils';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type SettingsSection = {
  id: SettingsSectionId;
  label: string;
  description: string;
  icon: React.ComponentType<{ size?: number; strokeWidth?: number }>;
};

const SETTINGS_SECTION_TO_KEY: Record<SettingsSectionId, keyof AppSettings> = {
  profile: 'profile',
  appearance: 'appearance',
  workspace: 'workspace',
  interface: 'interface',
  ai: 'ai',
  'plan-usage': 'planUsage',
  advanced: 'advanced',
};

const SETTINGS_SECTIONS: SettingsSection[] = [
  {
    id: 'profile',
    label: 'Profile',
    description: 'Account, identity, and personal context',
    icon: CircleUserRound,
  },
  {
    id: 'appearance',
    label: 'Appearance',
    description: 'Theme, background, and materials',
    icon: Paintbrush,
  },
  {
    id: 'workspace',
    label: 'Workspace',
    description: 'Canvas and workspace defaults',
    icon: Layers3,
  },
  {
    id: 'interface',
    label: 'Interface',
    description: 'Visible controls and behavior',
    icon: MonitorCog,
  },
  {
    id: 'ai',
    label: 'AI',
    description: 'Assistant preferences',
    icon: Bot,
  },
  {
    id: 'plan-usage',
    label: 'Plan & usage',
    description: 'Subscription and limits',
    icon: CreditCard,
  },
  {
    id: 'advanced',
    label: 'Advanced',
    description: 'Resets and experiments',
    icon: Sparkles,
  },
];

const profileFieldClassName =
  'w-full rounded-2xl border border-[var(--surface-border)] bg-[var(--surface-1)] px-4 py-3 text-[13px] font-medium text-[var(--text-primary)] outline-none transition-colors placeholder:text-[var(--text-secondary)] focus:border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.42)]';

const selectFieldClassName =
  'w-full appearance-none rounded-2xl border border-[var(--surface-border)] bg-[var(--surface-1)] px-4 py-3 text-[13px] font-medium text-[var(--text-primary)] outline-none transition-colors focus:border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.42)]';

const textareaFieldClassName =
  'min-h-[112px] w-full rounded-2xl border border-[var(--surface-border)] bg-[var(--surface-1)] px-4 py-3 text-[13px] font-medium text-[var(--text-primary)] outline-none transition-colors placeholder:text-[var(--text-secondary)] focus:border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.42)]';

const cloneSettings = (settings: AppSettings): AppSettings => structuredClone(settings);

const SettingField = ({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) => (
  <label className="flex flex-col gap-2">
    <span className="text-[12px] font-bold tracking-[0.08em] uppercase text-[var(--text-secondary)]">
      {label}
    </span>
    {children}
    {hint ? <span className="text-[12px] text-[var(--text-secondary)]">{hint}</span> : null}
  </label>
);

const PlaceholderPanel = ({ label }: { label: string }) => (
  <LiquidContainer className="rounded-[28px] p-6">
    <div className="space-y-3">
      <div>
        <p className="text-[15px] font-bold text-[var(--text-primary)]">{label}</p>
        <p className="mt-1 max-w-xl text-[13px] leading-relaxed text-[var(--text-secondary)]">
          This section is already wired into the settings system, but in this first version only the
          profile tab is functional so the structure and persistence are in place.
        </p>
      </div>
      <div className="rounded-2xl border border-dashed border-[var(--surface-border)] bg-[var(--surface-1)] px-4 py-3 text-[12px] font-medium text-[var(--text-secondary)]">
        The real controls for this section will be added next.
      </div>
    </div>
  </LiquidContainer>
);

const ProfilePanel = ({
  draft,
  onChange,
}: {
  draft: AppSettings;
  onChange: (updater: (current: AppSettings) => AppSettings) => void;
}) => (
  <div className="space-y-5">
    <LiquidContainer className="rounded-[28px] p-6">
      <div className="mb-5">
        <p className="text-[16px] font-bold text-[var(--text-primary)]">Account</p>
        <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
          Base user identity. Account actions stay visible as placeholders for future integrations.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <SettingField label="Display name">
          <input
            className={profileFieldClassName}
            value={draft.profile.displayName}
            onChange={(event) =>
              onChange((current) => ({
                ...current,
                profile: { ...current.profile, displayName: event.target.value },
              }))
            }
            placeholder="Your name inside TaskFlow"
          />
        </SettingField>

        <SettingField label="Account email">
          <input
            className={profileFieldClassName}
            type="email"
            value={draft.profile.accountEmail}
            onChange={(event) =>
              onChange((current) => ({
                ...current,
                profile: { ...current.profile, accountEmail: event.target.value },
              }))
            }
            placeholder="name@email.com"
          />
        </SettingField>

        <SettingField label="Role or user type">
          <input
            className={profileFieldClassName}
            value={draft.profile.userRole}
            onChange={(event) =>
              onChange((current) => ({
                ...current,
                profile: { ...current.profile, userRole: event.target.value },
              }))
            }
            placeholder="Designer, developer, founder..."
          />
        </SettingField>

        <SettingField label="Timezone">
          <input
            className={profileFieldClassName}
            value={draft.profile.timezone}
            onChange={(event) =>
              onChange((current) => ({
                ...current,
                profile: { ...current.profile, timezone: event.target.value },
              }))
            }
            placeholder="Europe/Madrid"
          />
        </SettingField>

        <SettingField label="Default language">
          <select
            className={selectFieldClassName}
            value={draft.profile.defaultLanguage}
            onChange={(event) =>
              onChange((current) => ({
                ...current,
                profile: { ...current.profile, defaultLanguage: event.target.value },
              }))
            }
          >
            <option value="English">English</option>
            <option value="Spanish">Spanish</option>
            <option value="Catalan">Catalan</option>
          </select>
        </SettingField>

        <SettingField label="Preferred tone">
          <select
            className={selectFieldClassName}
            value={draft.profile.preferredTone}
            onChange={(event) =>
              onChange((current) => ({
                ...current,
                profile: { ...current.profile, preferredTone: event.target.value },
              }))
            }
          >
            <option value="Natural">Natural</option>
            <option value="Direct">Direct</option>
            <option value="Professional">Professional</option>
            <option value="Friendly">Friendly</option>
          </select>
        </SettingField>
      </div>
    </LiquidContainer>

    <LiquidContainer className="rounded-[28px] p-6">
      <div className="mb-5">
        <p className="text-[16px] font-bold text-[var(--text-primary)]">Personal context for AI</p>
        <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
          Explicit and useful information that can later be shared with the AI for more personalized
          responses.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <SettingField label="How AI should address you">
          <input
            className={profileFieldClassName}
            value={draft.profile.aiDisplayName}
            onChange={(event) =>
              onChange((current) => ({
                ...current,
                profile: { ...current.profile, aiDisplayName: event.target.value },
              }))
            }
            placeholder="Name, nickname, or preferred form of address"
          />
        </SettingField>

        <SettingField label="Professional context">
          <input
            className={profileFieldClassName}
            value={draft.profile.professionalContext}
            onChange={(event) =>
              onChange((current) => ({
                ...current,
                profile: { ...current.profile, professionalContext: event.target.value },
              }))
            }
            placeholder="What you do or what you work on"
          />
        </SettingField>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4">
        <SettingField label="Goals or preferred style">
          <textarea
            className={textareaFieldClassName}
            value={draft.profile.preferredStyle}
            onChange={(event) =>
              onChange((current) => ({
                ...current,
                profile: { ...current.profile, preferredStyle: event.target.value },
              }))
            }
            placeholder="How you like to work, what kind of answers you want, or what goals you have"
          />
        </SettingField>

        <SettingField label="Persistent instructions">
          <textarea
            className={textareaFieldClassName}
            value={draft.profile.persistentInstructions}
            onChange={(event) =>
              onChange((current) => ({
                ...current,
                profile: { ...current.profile, persistentInstructions: event.target.value },
              }))
            }
            placeholder="Example: be concise, prioritize visual solutions, always respond in English..."
          />
        </SettingField>
      </div>
    </LiquidContainer>

    <LiquidContainer className="rounded-[28px] p-6">
      <div className="mb-4">
        <p className="text-[16px] font-bold text-[var(--text-primary)]">Account actions</p>
        <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
          These actions remain in place as part of the future authentication and plans flow.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {['Sign out', 'Change password', 'Manage account'].map((label) => (
          <button
            key={label}
            type="button"
            disabled
            className="rounded-2xl border border-[var(--surface-border)] bg-[var(--surface-1)] px-4 py-3 text-left text-[13px] font-bold text-[var(--text-secondary)] opacity-70"
          >
            {label}
            <span className="mt-1 block text-[12px] font-medium">Available later</span>
          </button>
        ))}
      </div>
    </LiquidContainer>
  </div>
);

const ToggleField = ({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) => (
  <button
    type="button"
    onClick={() => onChange(!checked)}
    className="flex w-full items-center justify-between gap-4 rounded-2xl border border-[var(--surface-border)] bg-[var(--surface-1)] px-4 py-4 text-left transition-colors hover:bg-[var(--surface-2)]"
  >
    <div>
      <p className="text-[14px] font-bold text-[var(--text-primary)]">{label}</p>
      <p className="mt-1 text-[12px] leading-relaxed text-[var(--text-secondary)]">{description}</p>
    </div>
    <div
      className={cn(
        'relative h-7 w-12 rounded-full border transition-colors',
        checked
          ? 'border-[rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.45)] bg-[rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.9)]'
          : 'border-[var(--surface-border)] bg-[var(--surface-2)]',
      )}
    >
      <span
        className={cn(
          'absolute top-[3px] h-5 w-5 rounded-full bg-white shadow-sm transition-transform',
          checked ? 'translate-x-6' : 'translate-x-[3px]',
        )}
      />
    </div>
  </button>
);

const AppearancePanel = ({
  draft,
  onChange,
}: {
  draft: AppSettings;
  onChange: (updater: (current: AppSettings) => AppSettings) => void;
}) => {
  const previewColor = colord(draft.appearance.themeColor).toRgb();

  return (
    <div className="space-y-5">
      <LiquidContainer className="rounded-[28px] p-6">
        <div className="mb-5">
          <p className="text-[16px] font-bold text-[var(--text-primary)]">Theme</p>
          <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
            Choose the default visual identity of the app. Presets and the custom picker both write to
            the same stored theme color.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_280px]">
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
              {THEME_PRESETS.map((preset) => {
                const isActive = draft.appearance.themePresetId === preset.id;
                const presetColor = colord(preset.color).toRgb();

                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() =>
                      onChange((current) => ({
                        ...current,
                        appearance: {
                          ...current.appearance,
                          themePresetId: preset.id,
                          themeColor: preset.color,
                        },
                      }))
                    }
                    className={cn(
                      'rounded-[22px] border p-3 text-left transition-all',
                      isActive
                        ? 'border-[rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.38)] bg-[var(--surface-2)]'
                        : 'border-[var(--surface-border)] bg-[var(--surface-1)] hover:bg-[var(--surface-2)]',
                    )}
                  >
                    <div
                      className="h-14 rounded-2xl border"
                      style={{
                        background: `linear-gradient(135deg, rgba(${presetColor.r}, ${presetColor.g}, ${presetColor.b}, 0.95), rgba(${presetColor.r}, ${presetColor.g}, ${presetColor.b}, 0.42))`,
                        borderColor: `rgba(${presetColor.r}, ${presetColor.g}, ${presetColor.b}, 0.4)`,
                      }}
                    />
                    <span className="mt-3 block text-[13px] font-bold text-[var(--text-primary)]">
                      {preset.label}
                    </span>
                  </button>
                );
              })}
            </div>

            <ToggleField
              label="Use global theme for new workspaces"
              description="Future workspaces will inherit the current global theme by default."
              checked={draft.appearance.applyGlobalThemeToNewWorkspaces}
              onChange={(checked) =>
                onChange((current) => ({
                  ...current,
                  appearance: {
                    ...current.appearance,
                    applyGlobalThemeToNewWorkspaces: checked,
                  },
                }))
              }
            />
          </div>

          <LiquidContainer className="rounded-[24px] p-3">
            <div
              className="rounded-[22px] border p-4"
              style={{
                background: `linear-gradient(145deg, rgba(${previewColor.r}, ${previewColor.g}, ${previewColor.b}, 0.94), rgba(${previewColor.r}, ${previewColor.g}, ${previewColor.b}, 0.56))`,
                borderColor: `rgba(${previewColor.r}, ${previewColor.g}, ${previewColor.b}, 0.35)`,
              }}
            >
              <ThemePicker
                hsva={draft.appearance.themeColor}
                title="Custom theme"
                onChange={(themeColor) =>
                  onChange((current) => ({
                    ...current,
                    appearance: {
                      ...current.appearance,
                      themeColor,
                      themePresetId: getPresetIdForColor(themeColor),
                    },
                  }))
                }
              />
            </div>
          </LiquidContainer>
        </div>
      </LiquidContainer>

      <LiquidContainer className="rounded-[28px] p-6">
        <div className="mb-5">
          <p className="text-[16px] font-bold text-[var(--text-primary)]">Workspace surface</p>
          <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
            Define the default workspace background texture and the strength of the glass material.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {WORKSPACE_PATTERNS.map((pattern) => {
                const isActive = draft.appearance.workspacePattern === pattern.id;

                return (
                  <button
                    key={pattern.id}
                    type="button"
                    onClick={() =>
                      onChange((current) => ({
                        ...current,
                        appearance: {
                          ...current.appearance,
                          workspacePattern: pattern.id,
                        },
                      }))
                    }
                    className={cn(
                      'rounded-[22px] border px-4 py-4 text-left transition-all',
                      isActive
                        ? 'border-[rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.38)] bg-[var(--surface-2)]'
                        : 'border-[var(--surface-border)] bg-[var(--surface-1)] hover:bg-[var(--surface-2)]',
                    )}
                  >
                    <span className="block text-[13px] font-bold text-[var(--text-primary)]">{pattern.label}</span>
                    <span className="mt-1 block text-[12px] leading-relaxed text-[var(--text-secondary)]">
                      {pattern.description}
                    </span>
                  </button>
                );
              })}
            </div>

            <SettingField
              label={`Pattern intensity · ${draft.appearance.patternIntensity}%`}
              hint="Controls how visible the workspace texture is."
            >
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={draft.appearance.patternIntensity}
                onChange={(event) =>
                  onChange((current) => ({
                    ...current,
                    appearance: {
                      ...current.appearance,
                      patternIntensity: Number(event.target.value),
                    },
                  }))
                }
              />
            </SettingField>

            <SettingField
              label={`Glass blur · ${draft.appearance.glassBlur}px`}
              hint="Defines the strength of the frosted-glass effect used across the interface."
            >
              <input
                type="range"
                min={8}
                max={36}
                step={1}
                value={draft.appearance.glassBlur}
                onChange={(event) =>
                  onChange((current) => ({
                    ...current,
                    appearance: {
                      ...current.appearance,
                      glassBlur: Number(event.target.value),
                    },
                  }))
                }
              />
            </SettingField>
          </div>

          <div className="rounded-[28px] border border-[var(--surface-border)] bg-[var(--surface-1)] p-4">
            <p className="text-[12px] font-bold uppercase tracking-[0.08em] text-[var(--text-secondary)]">
              Preview
            </p>
            <div
              className="mt-3 h-[220px] rounded-[24px] border border-[var(--surface-border)] p-4"
              style={{
                backgroundColor: `rgba(${previewColor.r}, ${previewColor.g}, ${previewColor.b}, 0.18)`,
                backdropFilter: `blur(${draft.appearance.glassBlur}px)`,
                WebkitBackdropFilter: `blur(${draft.appearance.glassBlur}px)`,
                ...getWorkspacePatternStyle(
                  draft.appearance.workspacePattern,
                  draft.appearance.patternIntensity,
                ),
              }}
            >
              <div className="rounded-[20px] border border-white/20 bg-white/10 p-4 backdrop-blur-md">
                <div className="h-3 w-20 rounded-full bg-white/30" />
                <div className="mt-3 h-10 rounded-2xl bg-white/12" />
                <div className="mt-3 grid grid-cols-2 gap-3">
                  <div className="h-16 rounded-2xl bg-white/10" />
                  <div className="h-16 rounded-2xl bg-white/10" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </LiquidContainer>
    </div>
  );
};

const InterfacePanel = ({
  draft,
  onChange,
}: {
  draft: AppSettings;
  onChange: (updater: (current: AppSettings) => AppSettings) => void;
}) => (
  <div className="space-y-5">
    <LiquidContainer className="rounded-[28px] p-6">
      <div className="mb-5">
        <p className="text-[16px] font-bold text-[var(--text-primary)]">Title bar controls</p>
        <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
          Choose which controls stay visible in the top bar.
        </p>
      </div>

      <div className="space-y-3">
        <ToggleField
          label="Show zoom controls"
          description="Display the workspace zoom widget in the title bar."
          checked={draft.interface.showZoomControls}
          onChange={(checked) =>
            onChange((current) => ({
              ...current,
              interface: {
                ...current.interface,
                showZoomControls: checked,
              },
            }))
          }
        />
        <ToggleField
          label="Show theme picker"
          description="Display the quick theme picker popover in the title bar."
          checked={draft.interface.showThemePicker}
          onChange={(checked) =>
            onChange((current) => ({
              ...current,
              interface: {
                ...current.interface,
                showThemePicker: checked,
              },
            }))
          }
        />
        <ToggleField
          label="Keep sidebar open on launch"
          description="Start the app with the workspace sidebar already expanded."
          checked={draft.interface.sidebarOpenOnLaunch}
          onChange={(checked) =>
            onChange((current) => ({
              ...current,
              interface: {
                ...current.interface,
                sidebarOpenOnLaunch: checked,
              },
            }))
          }
        />
      </div>
    </LiquidContainer>
  </div>
);

const WorkspacePanel = ({
  draft,
  onChange,
}: {
  draft: AppSettings;
  onChange: (updater: (current: AppSettings) => AppSettings) => void;
}) => (
  <div className="space-y-5">
    <LiquidContainer className="rounded-[28px] p-6">
      <div className="mb-5">
        <p className="text-[16px] font-bold text-[var(--text-primary)]">Canvas behavior</p>
        <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
          Control how the workspace responds to mouse wheel input and whether the background grid is visible.
        </p>
      </div>

      <div className="space-y-4">
        <SettingField
          label="Mouse wheel behavior"
          hint="Zoom canvas: scrolling changes zoom level. Pan canvas: scrolling moves around the workspace instead."
        >
          <select
            className={selectFieldClassName}
            value={draft.workspace.wheelZoomBehavior}
            onChange={(event) =>
              onChange((current) => ({
                ...current,
                workspace: {
                  ...current.workspace,
                  wheelZoomBehavior: event.target.value as 'zoom' | 'scroll',
                },
              }))
            }
          >
            <option value="zoom">Scroll zooms the canvas</option>
            <option value="scroll">Scroll pans the canvas</option>
          </select>
        </SettingField>

        <ToggleField
          label="Show workspace grid"
          description="Display the selected workspace pattern in the canvas background."
          checked={draft.workspace.showGrid}
          onChange={(checked) =>
            onChange((current) => ({
              ...current,
              workspace: {
                ...current.workspace,
                showGrid: checked,
              },
            }))
          }
        />
      </div>
    </LiquidContainer>

    <LiquidContainer className="rounded-[28px] p-6">
      <div className="mb-5">
        <p className="text-[16px] font-bold text-[var(--text-primary)]">Defaults for new spaces</p>
        <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
          These values are used when you create a new workspace from the sidebar.
        </p>
      </div>

      <div className="space-y-4">
        <SettingField
          label="Default workspace name"
          hint="If left empty, TaskFlow falls back to Untitled Space."
        >
          <input
            className={profileFieldClassName}
            value={draft.workspace.defaultWorkspaceName}
            onChange={(event) =>
              onChange((current) => ({
                ...current,
                workspace: {
                  ...current.workspace,
                  defaultWorkspaceName: event.target.value,
                },
              }))
            }
            placeholder="Untitled Space"
          />
        </SettingField>
      </div>
    </LiquidContainer>
  </div>
);

export const SettingsModal: React.FC<SettingsModalProps> = ({ isOpen, onClose }) => {
  const settings = useSettingsStore((state) => state.settings);
  const updateSettings = useSettingsStore((state) => state.updateSettings);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const [activeSection, setActiveSection] = useState<SettingsSectionId>('profile');
  const [draftSettings, setDraftSettings] = useState<AppSettings>(() => cloneSettings(settings));

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    setDraftSettings(cloneSettings(settings));
    setActiveSection('profile');

    const timer = window.setTimeout(() => closeButtonRef.current?.focus(), 60);
    return () => window.clearTimeout(timer);
  }, [isOpen, settings]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const hasUnsavedChanges = useMemo(
    () => JSON.stringify(settings) !== JSON.stringify(draftSettings),
    [draftSettings, settings],
  );

  const handleDraftChange = (updater: (current: AppSettings) => AppSettings) => {
    setDraftSettings((current) => updater(current));
  };

  const handleSave = () => {
    updateSettings(draftSettings);
    onClose();
  };

  const handleReset = () => {
    const sectionKey = SETTINGS_SECTION_TO_KEY[activeSection];
    const defaultSettings = cloneSettings(DEFAULT_APP_SETTINGS);

    setDraftSettings((current) => ({
      ...current,
      [sectionKey]: defaultSettings[sectionKey],
    }));
  };

  if (typeof document === 'undefined') {
    return null;
  }

  const activeSectionMeta = SETTINGS_SECTIONS.find((section) => section.id === activeSection) ?? SETTINGS_SECTIONS[0];

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[1200] flex items-center justify-center p-5">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-black/20 backdrop-blur-[2px]"
            onClick={onClose}
          />

          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.98 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            className="relative z-10 h-[min(760px,calc(100vh-40px))] w-[min(1180px,calc(100vw-32px))] min-h-0"
          >
            <LiquidContainer
              className="h-full min-h-0 rounded-[34px] border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.32)] bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.24)] shadow-[0_40px_120px_-28px_rgba(0,0,0,0.34)] backdrop-blur-3xl"
              contentClassName="flex h-full min-h-0"
            >
              <aside className="flex w-[290px] min-h-0 flex-col border-r border-[var(--surface-border)] px-4 py-4">
                <div className="mb-4 flex items-start justify-between gap-3 px-2 pt-2">
                  <div>
                    <p className="text-[11px] font-black uppercase tracking-[0.22em] text-[var(--text-secondary)]">
                      TaskFlow
                    </p>
                    <h2 className="mt-2 text-[24px] font-black tracking-tight text-[var(--text-primary)]">
                      Settings
                    </h2>
                    <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
                      Global app and user preferences.
                    </p>
                  </div>

                  <button
                    ref={closeButtonRef}
                    type="button"
                    onClick={onClose}
                    className="flex h-10 w-10 items-center justify-center rounded-2xl border border-[var(--surface-border)] bg-[var(--surface-1)] text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
                    aria-label="Close settings"
                  >
                    <X size={16} strokeWidth={2.4} />
                  </button>
                </div>

                <nav className="settings-scrollbar min-h-0 flex-1 space-y-2 overflow-y-auto px-1 py-3 pr-2">
                  {SETTINGS_SECTIONS.map((section) => {
                    const Icon = section.icon;
                    const isActive = section.id === activeSection;

                    return (
                      <button
                        key={section.id}
                        type="button"
                        onClick={() => setActiveSection(section.id)}
                        className={cn(
                          'w-full rounded-[24px] border px-4 py-3 text-left transition-all',
                          isActive
                            ? 'border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.42)] bg-[var(--surface-3)] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)]'
                            : 'border-transparent bg-transparent hover:border-[var(--surface-border)] hover:bg-[var(--surface-1)]',
                        )}
                      >
                        <div className="flex items-start gap-3">
                          <div
                            className={cn(
                              'mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border',
                              isActive
                                ? 'border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.4)] bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.24)] text-[var(--text-primary)]'
                                : 'border-[var(--surface-border)] bg-[var(--surface-1)] text-[var(--text-secondary)]',
                            )}
                          >
                            <Icon size={17} strokeWidth={2.2} />
                          </div>
                          <div className="min-w-0">
                            <p className="text-[14px] font-bold text-[var(--text-primary)]">{section.label}</p>
                            <p className="mt-1 text-[12px] leading-relaxed text-[var(--text-secondary)]">
                              {section.description}
                            </p>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </nav>
              </aside>

              <section className="flex min-h-0 min-w-0 flex-1 flex-col">
                <header className="shrink-0 border-b border-[var(--surface-border)] px-8 py-6">
                  <p className="text-[11px] font-black uppercase tracking-[0.18em] text-[var(--text-secondary)]">
                    {activeSectionMeta.label}
                  </p>
                  <div className="mt-2 flex items-end justify-between gap-6">
                    <div>
                      <h3 className="text-[28px] font-black tracking-tight text-[var(--text-primary)]">
                        {activeSectionMeta.label}
                      </h3>
                      <p className="mt-1 max-w-2xl text-[14px] text-[var(--text-secondary)]">
                        {activeSectionMeta.description}
                      </p>
                    </div>
                    {hasUnsavedChanges ? (
                      <div className="rounded-full border border-[rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.24)] bg-[var(--accent-soft-bg)] px-3 py-1 text-[12px] font-bold text-[var(--text-primary)]">
                        Unsaved changes
                      </div>
                    ) : null}
                  </div>
                </header>

                <div className="settings-scrollbar min-h-0 flex-1 overflow-y-auto px-8 py-6">
                  {activeSection === 'profile' ? (
                    <ProfilePanel draft={draftSettings} onChange={handleDraftChange} />
                  ) : activeSection === 'appearance' ? (
                    <AppearancePanel draft={draftSettings} onChange={handleDraftChange} />
                  ) : activeSection === 'workspace' ? (
                    <WorkspacePanel draft={draftSettings} onChange={handleDraftChange} />
                  ) : activeSection === 'interface' ? (
                    <InterfacePanel draft={draftSettings} onChange={handleDraftChange} />
                  ) : (
                    <PlaceholderPanel label={activeSectionMeta.label} />
                  )}
                </div>

                <footer className="shrink-0 flex items-center justify-between gap-3 border-t border-[var(--surface-border)] px-8 py-5">
                  <button
                    type="button"
                    onClick={handleReset}
                    className="rounded-2xl px-4 py-3 text-[13px] font-bold text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-1)] hover:text-[var(--text-primary)]"
                  >
                    Reset
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={onClose}
                      className="rounded-2xl border border-[var(--surface-border)] bg-[var(--surface-1)] px-4 py-3 text-[13px] font-bold text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleSave}
                      disabled={!hasUnsavedChanges}
                      className="rounded-2xl bg-[rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.92)] px-5 py-3 text-[13px] font-black text-[var(--accent-foreground)] shadow-lg transition-transform hover:scale-[1.01] disabled:cursor-default disabled:opacity-55 disabled:hover:scale-100"
                    >
                      Save changes
                    </button>
                  </div>
                </footer>
              </section>
            </LiquidContainer>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
};
