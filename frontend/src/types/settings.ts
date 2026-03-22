export type SettingsSectionId =
  | 'profile'
  | 'appearance'
  | 'workspace'
  | 'interface'
  | 'ai'
  | 'plan-usage'
  | 'advanced';

export interface HSVAColor {
  h: number;
  s: number;
  v: number;
  a: number;
}

export interface ProfileSettings {
  displayName: string;
  accountEmail: string;
  userRole: string;
  aiDisplayName: string;
  professionalContext: string;
  preferredStyle: string;
  persistentInstructions: string;
  defaultLanguage: string;
  preferredTone: string;
  timezone: string;
}

export interface AppearanceSettings {
  themePresetId: string;
  themeColor: HSVAColor;
  workspacePattern: string;
  patternIntensity: number;
  glassBlur: number;
  applyGlobalThemeToNewWorkspaces: boolean;
}

export interface WorkspaceSettings {
  defaultPattern: string;
  wheelZoomBehavior: 'zoom' | 'scroll';
  showGrid: boolean;
  defaultWorkspaceName: string;
}

export interface InterfaceSettings {
  showZoomControls: boolean;
  showThemePicker: boolean;
  sidebarOpenOnLaunch: boolean;
}

export interface AISettings {
  persistentInstructions: string;
  responseLanguage: string;
  responsePriority: 'speed' | 'balanced' | 'quality';
  allowProfileContext: boolean;
}

export interface PlanUsageSettings {
  currentPlan: string;
  billingStatus: string;
  aiUsageLimit: string;
  unlockedFeatures: string[];
}

export interface AdvancedSettings {
  experimentalFlagsEnabled: boolean;
}

export interface AppSettings {
  profile: ProfileSettings;
  appearance: AppearanceSettings;
  workspace: WorkspaceSettings;
  interface: InterfaceSettings;
  ai: AISettings;
  planUsage: PlanUsageSettings;
  advanced: AdvancedSettings;
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  profile: {
    displayName: '',
    accountEmail: '',
    userRole: '',
    aiDisplayName: '',
    professionalContext: '',
    preferredStyle: '',
    persistentInstructions: '',
    defaultLanguage: 'English',
    preferredTone: 'Natural',
    timezone: 'Europe/Madrid',
  },
  appearance: {
    themePresetId: 'default-sky',
    themeColor: {
      h: 200,
      s: 50,
      v: 80,
      a: 1,
    },
    workspacePattern: 'dots',
    patternIntensity: 40,
    glassBlur: 20,
    applyGlobalThemeToNewWorkspaces: true,
  },
  workspace: {
    defaultPattern: 'dots',
    wheelZoomBehavior: 'zoom',
    showGrid: true,
    defaultWorkspaceName: 'Untitled Space',
  },
  interface: {
    showZoomControls: true,
    showThemePicker: true,
    sidebarOpenOnLaunch: true,
  },
  ai: {
    persistentInstructions: '',
    responseLanguage: 'English',
    responsePriority: 'balanced',
    allowProfileContext: true,
  },
  planUsage: {
    currentPlan: 'Free',
    billingStatus: 'Coming soon',
    aiUsageLimit: 'Not configured',
    unlockedFeatures: [],
  },
  advanced: {
    experimentalFlagsEnabled: false,
  },
};
