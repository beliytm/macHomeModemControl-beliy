export const CONFIG = {
  SCAN_INTERVAL_MS: 5000,
  DEVICE_TIMEOUT_MS: 300000,
  MAX_RETRY_ATTEMPTS: 3,
  LOG_LEVEL: process.env.LOG_LEVEL || 'info',
  ENABLE_NOTIFICATIONS: true,
  ROUTER_IP: process.env.ROUTER_IP || '192.168.1.1',
  SUBNET: process.env.SUBNET || '192.168.1.0/24',
  TUI_REFRESH_MS: 1000
} as const;
