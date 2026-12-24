export const ENV = {
  apiBase: '/ams_api/v1',
  aiBackendUrl: (import.meta.env.VITE_AI_BACKEND_URL as string | undefined) || '/ai_api',
  aiModel: 'qwen3.5-2b-ched',
  appTitle: 'APC School of Engineering — Centralized Curriculum Management System',
} as const;
