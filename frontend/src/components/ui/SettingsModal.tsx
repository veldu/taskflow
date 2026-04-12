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
} from 'lucide-react';
import { colord } from 'colord';
import { LiquidContainer } from './LiquidContainer';
import { ThemePicker } from './ThemePicker';
import { DropdownSelect, type DropdownSelectItem } from './DropdownSelect';
import { useAISettingsStore } from '../../store/useAISettingsStore';
import { useSettingsStore } from '../../store/useSettingsStore';
import type { AIConnectionStatus, AIExecutionMode, AISettingsUpdate, AIStatusReason } from '../../types/aiSettings';
import {
  DEFAULT_APP_SETTINGS,
  type AppSettings,
  type SettingsSectionId,
  type WorkspaceKeyboardNavigationPreset,
} from '../../types/settings';
import {
  THEME_PRESETS,
  WORKSPACE_PATTERNS,
  getPresetIdForColor,
  getWorkspacePatternStyle,
} from '../../lib/appearance';
import { TIMEZONE_DROPDOWN_ITEMS } from '../../lib/timezones';
import { cn } from '../../lib/utils';
import {
  WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE,
  WORKSPACE_KEYBOARD_PRESETS,
} from '../../features/workspace/workspaceKeyboardNavigation';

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
    description: 'Connection mode and cloud provider',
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
  'w-full rounded-full border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 py-2.5 text-[13px] font-medium text-[var(--text-primary)] outline-none transition-[border-color,background-color,color] placeholder:text-[var(--text-secondary)] focus:border-[var(--accent-color)]';

const selectFieldClassName =
  'w-full appearance-none rounded-full border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 py-2.5 text-[13px] font-medium text-[var(--text-primary)] outline-none transition-[border-color,background-color,color] focus:border-[var(--accent-color)]';

const textareaFieldClassName =
  'min-h-[112px] w-full rounded-[28px] border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 py-3 text-[13px] font-medium text-[var(--text-primary)] outline-none transition-[border-color,background-color,color] placeholder:text-[var(--text-secondary)] focus:border-[var(--accent-color)]';

const sectionCardClassName =
  'rounded-[20px] border border-[var(--border-color)] bg-[var(--bg-surface)] p-5';

const liquidSectionCardClassName =
  'rounded-[20px] p-5 !border-[var(--border-color)] !bg-[var(--bg-surface)] !shadow-none';

const workspaceKeyboardPresetItems: DropdownSelectItem[] = (
  Object.entries(WORKSPACE_KEYBOARD_PRESETS) as Array<
    [WorkspaceKeyboardNavigationPreset, (typeof WORKSPACE_KEYBOARD_PRESETS)[WorkspaceKeyboardNavigationPreset]]
  >
).map(([id, preset]) => ({
  id,
  label: preset.label,
  description: preset.description,
}));

const cloneSettings = (settings: AppSettings): AppSettings => structuredClone(settings);

const SettingsSectionCard = ({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) => <LiquidContainer className={cn(liquidSectionCardClassName, className)}>{children}</LiquidContainer>;

const SettingsActionButton = ({
  children,
  onClick,
  disabled = false,
  variant = 'neutral',
}: {
  children: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  variant?: 'neutral' | 'primary';
}) => (
  <LiquidContainer
    as="button"
    isInteractive={!disabled}
    onClick={disabled ? undefined : onClick}
    aria-disabled={disabled}
    className={cn(
      'inline-flex items-center justify-center rounded-full px-4 py-2.5 text-[13px] font-bold transition-colors',
      disabled
        ? 'cursor-default text-[var(--text-secondary)] opacity-55 pointer-events-none'
        : variant === 'primary'
          ? 'text-[var(--text-primary)]'
          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
    )}
    style={
      variant === 'primary'
        ? {
          background: 'rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.7)',
          borderColor: 'rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.84)',
          boxShadow: 'inset 0 0 0 1px rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.62)',
        }
        : {
          background: 'var(--bg-surface)',
          borderColor: 'var(--border-color)',
        }
    }
  >
    {children}
  </LiquidContainer>
);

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
    <span className="text-[11px] font-bold tracking-[0.08em] uppercase text-[var(--text-secondary)]">
      {label}
    </span>
    {children}
    {hint ? <span className="text-[12px] text-[var(--text-secondary)]">{hint}</span> : null}
  </label>
);

const PlaceholderPanel = ({ label }: { label: string }) => (
  <SettingsSectionCard>
    <div className="space-y-3">
      <div>
        <p className="text-[15px] font-bold text-[var(--text-primary)]">{label}</p>
        <p className="mt-1 max-w-xl text-[13px] leading-relaxed text-[var(--text-secondary)]">
          This section is already wired into the settings system, but in this first version only the
          profile tab is functional so the structure and persistence are in place.
        </p>
      </div>
      <div className="rounded-[var(--radius-md)] border border-dashed border-[var(--border-color)] bg-[var(--bg-surface-hover)] px-4 py-3 text-[12px] font-medium text-[var(--text-secondary)]">
        The real controls for this section will be added next.
      </div>
    </div>
  </SettingsSectionCard>
);

const ProfilePanel = ({
  draft,
  onChange,
}: {
  draft: AppSettings;
  onChange: (updater: (current: AppSettings) => AppSettings) => void;
}) => {
  const timezoneItems = useMemo(() => {
    if (TIMEZONE_DROPDOWN_ITEMS.some((item) => item.id === draft.profile.timezone)) {
      return TIMEZONE_DROPDOWN_ITEMS;
    }

    return [
      {
        id: draft.profile.timezone,
        label: draft.profile.timezone,
        description: 'Saved custom timezone',
        keywords: [draft.profile.timezone.replace(/_/g, ' ')],
      },
      ...TIMEZONE_DROPDOWN_ITEMS,
    ];
  }, [draft.profile.timezone]);

  return (
    <div className="space-y-5">
    <SettingsSectionCard>
      <div className="mb-4">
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
          <DropdownSelect
            menuTitle="Select timezone"
            items={timezoneItems}
            selectedId={draft.profile.timezone}
            onSelect={(value) =>
              onChange((current) => ({
                ...current,
                profile: { ...current.profile, timezone: value },
              }))
            }
            emptyLabel="Select timezone"
            searchable
            searchPlaceholder="Search timezone..."
            triggerAriaLabel="Select timezone"
            overlayZIndex={1300}
            triggerClassName="rounded-full px-4 py-2.5 text-[13px]"
            triggerStyle={{
              borderColor: 'var(--border-color)',
              background: 'var(--bg-surface)',
              color: 'var(--text-primary)',
            }}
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
    </SettingsSectionCard>

    <SettingsSectionCard>
      <div className="mb-4">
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
    </SettingsSectionCard>

    <SettingsSectionCard>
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
            className="rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 py-3 text-left text-[13px] font-bold text-[var(--text-secondary)] opacity-70"
          >
            {label}
            <span className="mt-1 block text-[12px] font-medium">Available later</span>
          </button>
        ))}
      </div>
    </SettingsSectionCard>
    </div>
  );
};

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
    className="flex w-full items-center justify-between gap-4 rounded-[14px] border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 py-3.5 text-left transition-colors hover:bg-[var(--bg-surface-hover)]"
  >
    <div>
      <p className="text-[14px] font-bold text-[var(--text-primary)]">{label}</p>
      <p className="mt-1 text-[12px] leading-relaxed text-[var(--text-secondary)]">{description}</p>
    </div>
    <div
      className={cn(
        'relative h-7 w-12 rounded-full border transition-colors',
        checked
          ? 'border-[var(--accent-color)] bg-[var(--accent-color)]'
          : 'border-[var(--border-color)] bg-[var(--bg-surface-hover)]',
      )}
    >
      <span
        className={cn(
          'absolute top-[3px] h-5 w-5 rounded-full transition-transform',
          checked ? 'bg-[var(--accent-foreground)]' : 'bg-[var(--text-primary)]',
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
      <SettingsSectionCard>
        <div className="mb-4">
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
                      'rounded-[14px] border p-3 text-left transition-colors',
                      isActive
                        ? 'border-[var(--accent-color)] bg-[var(--accent-color-transparent)]'
                        : 'border-[var(--border-color)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)]',
                    )}
                  >
                    <div
                      className="h-14 rounded-[12px] border"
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

          <SettingsSectionCard className="p-3">
            <div
              className="rounded-[16px] border p-4"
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
          </SettingsSectionCard>
        </div>
      </SettingsSectionCard>

      <SettingsSectionCard>
        <div className="mb-4">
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
                      'rounded-[14px] border px-4 py-3.5 text-left transition-colors',
                      isActive
                        ? 'border-[var(--accent-color)] bg-[var(--accent-color-transparent)]'
                        : 'border-[var(--border-color)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)]',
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

          <div className={cn(sectionCardClassName, 'p-4')}>
            <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--text-secondary)]">
              Preview
            </p>
            <div
              className="mt-3 h-[220px] rounded-[16px] border border-[var(--border-color)] p-4"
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
              <div className="rounded-[14px] border border-white/20 bg-white/10 p-4 backdrop-blur-md">
                <div className="h-3 w-20 rounded-full bg-white/30" />
                <div className="mt-3 h-10 rounded-[12px] bg-white/12" />
                <div className="mt-3 grid grid-cols-2 gap-3">
                  <div className="h-16 rounded-[12px] bg-white/10" />
                  <div className="h-16 rounded-[12px] bg-white/10" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </SettingsSectionCard>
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
    <SettingsSectionCard>
      <div className="mb-4">
        <p className="text-[16px] font-bold text-[var(--text-primary)]">Title bar controls</p>
        <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
          Choose which controls stay visible in the top bar.
        </p>
      </div>

      <div className="space-y-3 rounded-[16px] border border-[var(--border-color)] bg-[var(--bg-surface-hover)] p-3">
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
    </SettingsSectionCard>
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
    <SettingsSectionCard>
      <div className="mb-4">
        <p className="text-[16px] font-bold text-[var(--text-primary)]">Canvas behavior</p>
        <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
          Workspace navigation uses the original interaction model: scroll wheel zooms, trackpad pinch zooms,
          and moving around the canvas happens by click-and-drag.
        </p>
      </div>

      <div className="space-y-4">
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

        <div className={cn(sectionCardClassName, 'space-y-4 p-4')}>
          <div>
            <p className="text-[14px] font-bold text-[var(--text-primary)]">Keyboard navigation</p>
            <p className="mt-1 text-[12px] leading-relaxed text-[var(--text-secondary)]">
              Move around the canvas with game-style controls without interfering with writing or modal workflows.
            </p>
          </div>

          <ToggleField
            label="Enable keyboard navigation"
            description="Only active inside a workspace canvas, and automatically blocked while typing or using overlays."
            checked={draft.workspace.keyboardNavigationEnabled}
            onChange={(checked) =>
              onChange((current) => ({
                ...current,
                workspace: {
                  ...current.workspace,
                  keyboardNavigationEnabled: checked,
                },
              }))
            }
          />

          <SettingField
            label="Control layout"
            hint="Choose the default navigation keys for the workspace canvas."
          >
            <DropdownSelect
              menuTitle="Keyboard navigation layout"
              items={workspaceKeyboardPresetItems}
              selectedId={draft.workspace.keyboardNavigationPreset}
              onSelect={(value) =>
                onChange((current) => ({
                  ...current,
                  workspace: {
                    ...current.workspace,
                    keyboardNavigationPreset: value as WorkspaceKeyboardNavigationPreset,
                  },
                }))
              }
              disabled={!draft.workspace.keyboardNavigationEnabled}
              triggerAriaLabel="Select keyboard navigation layout"
            />
          </SettingField>
        </div>
      </div>
    </SettingsSectionCard>

    <SettingsSectionCard>
      <div className="mb-4">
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
    </SettingsSectionCard>
  </div>
);

const AI_STATUS_META: Record<AIConnectionStatus, { label: string; className: string }> = {
  ready: {
    label: 'Ready',
    className: 'border-emerald-500/30 bg-emerald-500/12 text-emerald-100',
  },
  incomplete: {
    label: 'Incomplete',
    className: 'border-amber-500/30 bg-amber-500/12 text-amber-100',
  },
  invalid: {
    label: 'Invalid',
    className: 'border-rose-500/30 bg-rose-500/12 text-rose-100',
  },
};

const AI_REASON_COPY: Record<AIStatusReason, string> = {
  missing_api_key: 'Cloud mode needs an API key before AI actions can run.',
  missing_cloud_config: 'Cloud mode still needs a base URL and both role models.',
  provider_validation_failed: 'The last validation failed. Check the API key, endpoint and model names.',
};

const AIConnectionPanel = () => {
  const settings = useAISettingsStore((state) => state.settings);
  const isLoading = useAISettingsStore((state) => state.isLoading);
  const isSavingSettings = useAISettingsStore((state) => state.isSavingSettings);
  const isSavingKey = useAISettingsStore((state) => state.isSavingKey);
  const isTestingConnection = useAISettingsStore((state) => state.isTestingConnection);
  const error = useAISettingsStore((state) => state.error);
  const loadSettings = useAISettingsStore((state) => state.loadSettings);
  const saveSettings = useAISettingsStore((state) => state.saveSettings);
  const saveApiKey = useAISettingsStore((state) => state.saveApiKey);
  const deleteApiKey = useAISettingsStore((state) => state.deleteApiKey);
  const testConnection = useAISettingsStore((state) => state.testConnection);
  const clearError = useAISettingsStore((state) => state.clearError);

  const [executionMode, setExecutionMode] = useState<AIExecutionMode>('local');
  const [baseUrl, setBaseUrl] = useState('https://api.openai.com/v1');
  const [spotlightModel, setSpotlightModel] = useState('');
  const [createModel, setCreateModel] = useState('');
  const [apiKeyDraft, setApiKeyDraft] = useState('');
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);

  useEffect(() => {
    let isCancelled = false;

    void loadSettings().then((loadedSettings) => {
      if (!loadedSettings || isCancelled) {
        return;
      }

      setExecutionMode(loadedSettings.execution_mode);
      setBaseUrl(loadedSettings.cloud_base_url ?? 'https://api.openai.com/v1');
      setSpotlightModel(loadedSettings.cloud_spotlight_model ?? '');
      setCreateModel(loadedSettings.cloud_create_model ?? '');
    });

    return () => {
      isCancelled = true;
    };
  }, [loadSettings]);

  const statusMeta = settings ? AI_STATUS_META[settings.connection_status] : AI_STATUS_META.incomplete;
  const statusReasonText = settings?.status_reason ? AI_REASON_COPY[settings.status_reason] : null;
  const visibleFeedbackMessage = feedbackMessage ?? error;

  const hasConfigChanges = useMemo(() => {
    if (!settings) {
      return false;
    }

    return JSON.stringify({
      execution_mode: executionMode,
      cloud_provider: 'openai_compatible',
      cloud_base_url: baseUrl.trim() || null,
      cloud_spotlight_model: spotlightModel.trim() || null,
      cloud_create_model: createModel.trim() || null,
    }) !== JSON.stringify({
      execution_mode: settings.execution_mode,
      cloud_provider: settings.cloud_provider,
      cloud_base_url: settings.cloud_base_url,
      cloud_spotlight_model: settings.cloud_spotlight_model,
      cloud_create_model: settings.cloud_create_model,
    });
  }, [baseUrl, createModel, executionMode, settings, spotlightModel]);

  const handleSaveSettings = async () => {
    clearError();
    setFeedbackMessage(null);

    const payload: AISettingsUpdate = {
      execution_mode: executionMode,
      cloud_provider: 'openai_compatible',
      cloud_base_url: baseUrl.trim() || null,
      cloud_spotlight_model: spotlightModel.trim() || null,
      cloud_create_model: createModel.trim() || null,
    };

    const result = await saveSettings(payload);
    if (result) {
      setFeedbackMessage(
        result.execution_mode === 'cloud' && result.connection_status !== 'ready'
          ? 'Cloud mode was saved, but it still needs a valid key or complete model configuration.'
          : 'AI execution settings saved.',
      );
    }
  };

  const handleSaveKey = async () => {
    clearError();
    setFeedbackMessage(null);

    const result = await saveApiKey(apiKeyDraft);
    if (result) {
      setApiKeyDraft('');
      setFeedbackMessage('Cloud API key saved securely on this device.');
    }
  };

  const handleDeleteKey = async () => {
    clearError();
    setFeedbackMessage(null);

    const result = await deleteApiKey();
    if (result) {
      setApiKeyDraft('');
      setFeedbackMessage('Cloud API key removed. Cloud mode stays selected until you switch it back or reconfigure it.');
    }
  };

  const handleTestConnection = async () => {
    clearError();
    setFeedbackMessage(null);

    const result = await testConnection();
    if (result) {
      setFeedbackMessage(result.message);
    }
  };

  return (
    <div className="space-y-5">
      <SettingsSectionCard>
        <div className="mb-4">
          <p className="text-[16px] font-bold text-[var(--text-primary)]">Execution mode</p>
          <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
            TaskFlow can run AI locally with MLX or against a cloud provider. There is no automatic fallback between both modes.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {([
            {
              id: 'local',
              title: 'Local',
              description: 'Run AI on-device with the local backend and MLX.',
            },
            {
              id: 'cloud',
              title: 'Cloud',
              description: 'Use a remote provider through an API key and explicit model routing.',
            },
          ] as const).map((option) => {
            const isActive = executionMode === option.id;
            return (
              <button
                key={option.id}
                type="button"
                onClick={() => setExecutionMode(option.id)}
                className={cn(
                  'rounded-[16px] border px-4 py-4 text-left transition-colors',
                  isActive
                    ? 'border-[var(--accent-color)] bg-[var(--accent-color-transparent)]'
                    : 'border-[var(--border-color)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)]',
                )}
              >
                <span className="block text-[14px] font-bold text-[var(--text-primary)]">{option.title}</span>
                <span className="mt-1 block text-[12px] leading-relaxed text-[var(--text-secondary)]">
                  {option.description}
                </span>
              </button>
            );
          })}
        </div>
      </SettingsSectionCard>

      <SettingsSectionCard>
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            <p className="text-[16px] font-bold text-[var(--text-primary)]">Cloud connection</p>
            <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
              The first cloud target is OpenAI-compatible, with one model for `spotlight` and another for `create`.
            </p>
          </div>
          <div className={cn('rounded-full border px-3 py-1 text-[12px] font-bold', statusMeta.className)}>
            {settings ? statusMeta.label : 'Loading'}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <SettingField label="Provider" hint="Fixed for this phase of the architecture.">
            <input
              className={profileFieldClassName}
              value="OpenAI-compatible"
              disabled
            />
          </SettingField>

          <SettingField label="Cloud status" hint={statusReasonText ?? 'Local mode is always considered ready.'}>
            <input
              className={profileFieldClassName}
              value={settings ? statusMeta.label : (isLoading ? 'Loading…' : 'Unknown')}
              disabled
            />
          </SettingField>

          <SettingField label="Base URL" hint="Default OpenAI endpoint. Compatible servers can change this later.">
            <input
              className={profileFieldClassName}
              value={baseUrl}
              onChange={(event) => setBaseUrl(event.target.value)}
              placeholder="https://api.openai.com/v1"
            />
          </SettingField>

          <SettingField label="API key" hint={settings?.has_api_key ? 'A secure key is already stored on this device.' : 'The key is stored securely and never written to localStorage.'}>
            <input
              className={profileFieldClassName}
              type="password"
              value={apiKeyDraft}
              onChange={(event) => setApiKeyDraft(event.target.value)}
              placeholder={settings?.has_api_key ? 'Stored securely' : 'Paste your cloud API key'}
            />
          </SettingField>

          <SettingField label="Spotlight model" hint="Used for the existing workspace assistant/tool-calling flow.">
            <input
              className={profileFieldClassName}
              value={spotlightModel}
              onChange={(event) => setSpotlightModel(event.target.value)}
              placeholder="gpt-4.1-mini"
            />
          </SettingField>

          <SettingField label="Create model" hint="Used for Create With AI and its internal strategy/enrichment flow.">
            <input
              className={profileFieldClassName}
              value={createModel}
              onChange={(event) => setCreateModel(event.target.value)}
              placeholder="gpt-4.1"
            />
          </SettingField>
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          <SettingsActionButton
            onClick={handleSaveSettings}
            disabled={isSavingSettings || !hasConfigChanges}
            variant="primary"
          >
            {isSavingSettings ? 'Saving…' : 'Save settings'}
          </SettingsActionButton>
          <SettingsActionButton
            onClick={handleSaveKey}
            disabled={isSavingKey || apiKeyDraft.trim().length === 0}
          >
            {isSavingKey ? 'Saving key…' : 'Save key'}
          </SettingsActionButton>
          <SettingsActionButton
            onClick={handleDeleteKey}
            disabled={isSavingKey || !settings?.has_api_key}
          >
            Remove key
          </SettingsActionButton>
          <SettingsActionButton
            onClick={handleTestConnection}
            disabled={isTestingConnection}
          >
            {isTestingConnection ? 'Testing…' : 'Test connection'}
          </SettingsActionButton>
        </div>

        {visibleFeedbackMessage ? (
          <div className="mt-4 rounded-[16px] border border-[var(--border-color)] bg-[var(--bg-surface-hover)] px-4 py-3 text-[13px] text-[var(--text-secondary)]">
            {visibleFeedbackMessage}
          </div>
        ) : null}
      </SettingsSectionCard>
    </div>
  );
};

export const SettingsModal: React.FC<SettingsModalProps> = ({ isOpen, onClose }) => {
  const settings = useSettingsStore((state) => state.settings);
  const updateSettings = useSettingsStore((state) => state.updateSettings);
  const modalRef = useRef<HTMLDivElement>(null);
  const [activeSection, setActiveSection] = useState<SettingsSectionId>('profile');
  const [draftSettings, setDraftSettings] = useState<AppSettings>(() => cloneSettings(settings));

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const frame = window.requestAnimationFrame(() => {
      setDraftSettings(cloneSettings(settings));
      setActiveSection('profile');
      modalRef.current?.focus();
    });

    return () => window.cancelAnimationFrame(frame);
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
    if (activeSection === 'ai') {
      return;
    }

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
            className="absolute inset-0 bg-black/28 backdrop-blur-[16px]"
            {...{ [WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE]: 'true' }}
            style={{
              backdropFilter: 'blur(16px) saturate(1.02)',
              WebkitBackdropFilter: 'blur(16px) saturate(1.02)',
            }}
            onClick={onClose}
          />

          <motion.div
            ref={modalRef}
            initial={{ opacity: 0, y: 24, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.98 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            role="dialog"
            aria-modal="true"
            {...{ [WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE]: 'true' }}
            tabIndex={-1}
            className="relative z-10 h-[min(760px,calc(100vh-40px))] w-[min(1180px,calc(100vw-32px))] min-h-0 outline-none"
          >
            <LiquidContainer
              className="h-full min-h-0 rounded-[28px] shadow-[0_48px_140px_-32px_rgba(0,0,0,0.44)] !bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.85)]"
              contentClassName="flex h-full min-h-0"
              style={{
                borderColor: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.36)',
                backdropFilter: 'none',
                WebkitBackdropFilter: 'none',
              }}
            >
              <aside className="flex w-[290px] min-h-0 flex-col border-r border-[var(--border-color)] px-4 py-4">
                <div className="mb-4 px-2 pt-2">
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
                          'w-full rounded-[16px] border px-4 py-3 text-left transition-colors',
                          isActive
                            ? 'border-transparent bg-[var(--accent-color-transparent)] text-[var(--accent-color)]'
                            : 'border-transparent bg-transparent hover:border-[var(--border-color)] hover:bg-[var(--bg-surface)]',
                        )}
                      >
                        <div className="flex items-start gap-3">
                          <div
                            className={cn(
                              'mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] border transition-colors',
                              isActive
                                ? 'border-[var(--accent-color)] bg-[var(--accent-color-transparent)] text-[var(--accent-color)]'
                                : 'border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)]',
                            )}
                          >
                            <Icon size={17} strokeWidth={2.2} />
                          </div>
                          <div className="min-w-0">
                            <p
                              className={cn(
                                'text-[14px] font-bold',
                                isActive ? 'text-[var(--accent-color)]' : 'text-[var(--text-primary)]',
                              )}
                            >
                              {section.label}
                            </p>
                            <p
                              className={cn(
                                'mt-1 text-[12px] leading-relaxed',
                                isActive ? 'text-[var(--accent-color)] opacity-80' : 'text-[var(--text-secondary)]',
                              )}
                            >
                              {section.description}
                            </p>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </nav>
              </aside>

              <section className="relative flex min-h-0 min-w-0 flex-1 flex-col">
                <header className="shrink-0 px-7 py-5">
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
                      <div className="rounded-full border border-[var(--accent-color)] bg-[var(--accent-color-transparent)] px-3 py-1 text-[12px] font-bold text-[var(--accent-color)]">
                        Unsaved changes
                      </div>
                    ) : null}
                  </div>
                </header>

                <div className="settings-scrollbar min-h-0 flex-1 overflow-y-auto px-7 pt-1 pb-5">
                  {activeSection === 'profile' ? (
                    <ProfilePanel draft={draftSettings} onChange={handleDraftChange} />
                  ) : activeSection === 'appearance' ? (
                    <AppearancePanel draft={draftSettings} onChange={handleDraftChange} />
                  ) : activeSection === 'workspace' ? (
                    <WorkspacePanel draft={draftSettings} onChange={handleDraftChange} />
                  ) : activeSection === 'interface' ? (
                    <InterfacePanel draft={draftSettings} onChange={handleDraftChange} />
                  ) : activeSection === 'ai' ? (
                    <AIConnectionPanel />
                  ) : (
                    <PlaceholderPanel label={activeSectionMeta.label} />
                  )}
                </div>

                <footer className="shrink-0 border-t border-[var(--border-color)] px-7 py-5">
                  <div className="flex items-center justify-between gap-3">
                    <SettingsActionButton onClick={handleReset} disabled={activeSection === 'ai'}>Reset</SettingsActionButton>

                    <div className="flex items-center gap-2">
                      <SettingsActionButton onClick={onClose}>Cancel</SettingsActionButton>
                      <SettingsActionButton
                        onClick={handleSave}
                        disabled={!hasUnsavedChanges}
                        variant="primary"
                      >
                        Save changes
                      </SettingsActionButton>
                    </div>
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
