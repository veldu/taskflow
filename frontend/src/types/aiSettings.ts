export type AIExecutionMode = 'local' | 'cloud';
export type AICloudProvider = 'openai_compatible';
export type AIConnectionStatus = 'ready' | 'incomplete' | 'invalid';
export type AIStatusReason =
  | 'missing_api_key'
  | 'missing_cloud_config'
  | 'provider_validation_failed';

export interface AISettingsState {
  execution_mode: AIExecutionMode;
  cloud_provider: AICloudProvider | null;
  cloud_base_url: string | null;
  cloud_spotlight_model: string | null;
  cloud_create_model: string | null;
  has_api_key: boolean;
  connection_status: AIConnectionStatus;
  status_reason: AIStatusReason | null;
}

export interface AISettingsUpdate {
  execution_mode: AIExecutionMode;
  cloud_provider: AICloudProvider | null;
  cloud_base_url: string | null;
  cloud_spotlight_model: string | null;
  cloud_create_model: string | null;
}

export interface AITestConnectionResponse {
  status: 'success' | 'error';
  message: string;
  settings: AISettingsState;
}
