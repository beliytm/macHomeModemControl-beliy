import { BaseModule, Module } from '../../core/base';
import { ModuleResult, Device } from '../../shared/types';
import { CONFIG } from '../../shared/config';
import { log } from '../../utils/logger';
import { execSync } from 'child_process';

export class DevicesModule extends BaseModule implements Module {
  private blockedDevices: Set<string> = new Set();

  getName(): string {
    return 'DevicesModule';
  }

  getDependencies(): string[] {
    return ['ScannerModule'];
  }

  async init(): Promise<void> {
    this.config = {
      routerIp: CONFIG.ROUTER_IP,
      maxRetries: CONFIG.MAX_RETRY_ATTEMPTS
    };
  }

  async execute(): Promise<ModuleResult> {
    try {
      const status = {
        blockedCount: this.blockedDevices.size,
        blockedDevices: Array.from(this.blockedDevices)
      };
      return { success: true, data: status };
    } catch (error) {
      log(error as Error, 'this.getStatus()', {});
      return { success: false, error: (error as Error).message };
    }
  }

  async blockDevice(device: Device): Promise<boolean> {
    try {
      const command = `sudo iptables -A FORWARD -m mac --mac-source ${device.mac} -j DROP 2>/dev/null || echo "requires sudo"`;
      execSync(command);
      this.blockedDevices.add(device.id);
      return true;
    } catch (error) {
      log(error as Error, 'execSync(iptables block)', {
        deviceId: device.id,
        mac: device.mac
      });
      throw error;
    }
  }

  async unblockDevice(device: Device): Promise<boolean> {
    try {
      const command = `sudo iptables -D FORWARD -m mac --mac-source ${device.mac} -j DROP 2>/dev/null || echo "requires sudo"`;
      execSync(command);
      this.blockedDevices.delete(device.id);
      return true;
    } catch (error) {
      log(error as Error, 'execSync(iptables unblock)', {
        deviceId: device.id,
        mac: device.mac
      });
      throw error;
    }
  }

  isBlocked(deviceId: string): boolean {
    return this.blockedDevices.has(deviceId);
  }

  getBlockedDevices(): string[] {
    return Array.from(this.blockedDevices);
  }

  cleanup(): void {
    this.blockedDevices.clear();
    super.cleanup();
  }
}
