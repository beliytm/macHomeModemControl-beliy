export interface Device {
  id: string;
  mac: string;
  ip: string;
  hostname?: string;
  customName?: string;  // Пользовательское имя (приоритет над hostname)
  vendor?: string;
  isOnline: boolean;
  isBlocked: boolean;
  firstSeen: number;
  lastSeen: number;
}

export interface ScanResult {
  timestamp: number;
  devices: Device[];
  totalFound: number;
}

export interface ModuleResult {
  success: boolean;
  data?: any;
  error?: string;
}

export interface NotificationEvent {
  type: 'new_device' | 'device_offline' | 'device_blocked' | 'scan_complete';
  device?: Device;
  message: string;
  timestamp: number;
}

export interface TUIState {
  selectedDeviceIndex: number;
  showLogs: boolean;
  showHelp: boolean;
  filterOnline: boolean;
}
