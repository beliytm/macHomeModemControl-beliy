import { BaseModule, Module } from '../../core/base';
import { ModuleResult, Device, ScanResult } from '../../shared/types';
import { CONFIG } from '../../shared/config';
import { log, info } from '../../utils/logger';
import { execSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';

const DEVICES_HISTORY_FILE = path.join(process.cwd(), '.wifi-tui-devices.json');
const OFFLINE_TIMEOUT_MS = 10000; // 10 секунд без ответа = офлайн
const DEBUG_DEVICES = true; // Детальная отладка
const TRACK_MAC = 'ae:29:53:92:f6:c7'; // Отслеживаемый телефон
const USE_PING = false; // Отключено - много устройств не отвечают на ping

export class ScannerModule extends BaseModule implements Module {
  private devices: Map<string, Device> = new Map();
  private knownDevices: Set<string> = new Set();
  private routerActiveDevices: Set<string> = new Set(); // Устройства которые роутер видит активными
  private deletedDevices: Set<string> = new Set(); // Удалённые устройства (не добавлять снова)
  private pendingAutoBlock: Set<string> = new Set(); // Устройства ожидающие автоблокировки
  private lastLoggedCount = 0;
  private lastScanCount = -1;
  private lastRouterCount = -1;
  private lastOnlineCount = -1;
  private debugMode = false; // Отключена детальная отладка

  getName(): string {
    return 'ScannerModule';
  }

  getDependencies(): string[] {
    return [];
  }

  async init(): Promise<void> {
    this.config = {
      subnet: CONFIG.SUBNET,
      interval: CONFIG.SCAN_INTERVAL_MS
    };
    
    // Загружаем историю устройств из файла
    this.loadDevicesHistory();
  }

  /**
   * Загрузить историю устройств из файла
   */
  private loadDevicesHistory(): void {
    try {
      if (fs.existsSync(DEVICES_HISTORY_FILE)) {
        const fileData = fs.readFileSync(DEVICES_HISTORY_FILE, 'utf-8');
        const parsed = JSON.parse(fileData);
        
        // Поддержка старого формата (массив) и нового (объект с devices и deleted)
        const savedDevices: Device[] = Array.isArray(parsed) ? parsed : (parsed.devices || []);
        const deletedMacs: string[] = Array.isArray(parsed) ? [] : (parsed.deleted || []);
        
        // Загружаем удалённые устройства
        for (const mac of deletedMacs) {
          this.deletedDevices.add(mac);
        }
        
        for (const device of savedDevices) {
          // Нормализуем MAC при загрузке
          const macClean = (device.mac || device.id).toLowerCase().replace(/[^0-9a-f]/g, '');
          if (macClean.length < 12) continue;
          const normalizedMac = macClean.match(/.{2}/g)?.join(':') || macClean;
          
          // Пропускаем удалённые
          if (this.deletedDevices.has(normalizedMac)) continue;
          
          device.id = normalizedMac;
          device.mac = normalizedMac;
          device.isOnline = false;
          this.devices.set(normalizedMac, device);
          this.knownDevices.add(normalizedMac);
        }
        
        info(`[HISTORY] Loaded ${savedDevices.length} devices, ${deletedMacs.length} deleted`, 'Scanner', {});
        if (this.debugMode && savedDevices.length > 0) {
          for (const d of savedDevices) {
            info(`  - ${d.hostname || d.ip} (${d.mac.substring(0,8)}...)`, 'Scanner', {});
          }
        }
      } else {
        info(`[HISTORY] No history file found, starting fresh`, 'Scanner', {});
      }
    } catch (error) {
      log(error as Error, 'ScannerModule.loadDevicesHistory', {});
    }
  }

  /**
   * Сохранить историю устройств в файл
   */
  private saveDevicesHistory(): void {
    try {
      const data = {
        devices: Array.from(this.devices.values()),
        deleted: Array.from(this.deletedDevices)
      };
      fs.writeFileSync(DEVICES_HISTORY_FILE, JSON.stringify(data, null, 2), 'utf-8');
    } catch (error) {
      log(error as Error, 'ScannerModule.saveDevicesHistory', {});
    }
  }

  /**
   * Добавить устройства из роутера
   */
  addRouterDevices(routerDevices: any[]): void {
    const timestamp = Date.now();
    let addedCount = 0;
    let newCount = 0;
    let updatedCount = 0;
    
    // Очищаем список активных устройств роутера и заполняем заново
    this.routerActiveDevices.clear();
    
    for (const rd of routerDevices) {
      // Zyxel использует PhysAddress вместо MACAddress
      const rawMac = rd.PhysAddress || rd.MACAddress || rd.mac || rd.MAC || '';
      // Нормализуем MAC: убираем все кроме hex, приводим к формату xx:xx:xx:xx:xx:xx
      const macClean = rawMac.toLowerCase().replace(/[^0-9a-f]/g, '');
      if (macClean.length < 12) {
        continue;
      }
      // Форматируем MAC с двоеточиями
      const mac = macClean.match(/.{2}/g)?.join(':') || macClean;
      
      const ip = rd.IPAddress || rd.ip || 'Unknown';
      // Zyxel использует Alias вместо HostName
      const hostname = rd.Alias || rd.HostName || rd.hostname || '';
      const isActive = rd.Active === true || rd.active === true;
      
      // Удалённые устройства - пропускаем (уже заблокированы или не нужны)
      if (this.deletedDevices.has(mac)) {
        continue;
      }
      
      // Запоминаем активные устройства от роутера
      if (isActive) {
        this.routerActiveDevices.add(mac);
      }
      
      // Отслеживаем конкретный телефон
      if (mac === TRACK_MAC || mac.startsWith('ae:29:53')) {
        info(`[PHONE] Router: Active=${isActive} (${hostname || ip})`, 'Scanner', {});
      }
      
      const existingDevice = this.devices.get(mac);
      const isNew = !existingDevice;
      
      // ВАЖНО: Сохраняем isBlocked из существующего устройства!
      const wasBlocked = existingDevice?.isBlocked === true;
      
      // Если роутер говорит Active - устройство точно онлайн
      // Если роутер говорит не Active - оставляем текущий статус (может ARP видит)
      const device: Device = {
        id: mac,
        mac: mac,
        ip: ip,
        hostname: hostname || existingDevice?.hostname || '',
        customName: existingDevice?.customName,  // Сохраняем пользовательское имя!
        // Роутер - главный источник истины для online статуса
        isOnline: isActive,
        isBlocked: wasBlocked,  // Сохраняем статус блокировки!
        firstSeen: existingDevice?.firstSeen || timestamp,
        lastSeen: isActive ? timestamp : (existingDevice?.lastSeen ?? timestamp)
      };
      
      // Детальная отладка - только реальные изменения статуса
      if (DEBUG_DEVICES) {
        const name = device.customName || hostname || ip;
        const wasOnline = existingDevice?.isOnline ?? false;
        const isNowOnline = device.isOnline;
        if (isNowOnline && !wasOnline) {
          info(`[+] ONLINE: ${name} (${mac.substring(0,8)}) via ${isActive ? 'router' : 'ARP'}`, 'Scanner', {});
        } else if (!isNowOnline && wasOnline) {
          info(`[-] OFFLINE: ${name} (${mac.substring(0,8)})`, 'Scanner', {});
        }
      }
      
      this.devices.set(mac, device);
      this.knownDevices.add(mac);
      addedCount++;
      
      if (isNew) {
        newCount++;
        if (this.debugMode) {
          info(`[ROUTER NEW] ${hostname || ip} MAC:${mac.substring(0,8)}... Active:${isActive}`, 'Scanner', {});
        }
      } else {
        updatedCount++;
      }
    }
    
    if (addedCount > 0) {
      this.saveDevicesHistory();
      // Логируем только если количество изменилось
      if (newCount > 0 || this.lastRouterCount !== this.devices.size) {
        const onlineCount = Array.from(this.devices.values()).filter(d => d.isOnline).length;
        info(`[SYNC] +${newCount} new | Total: ${this.devices.size} (${onlineCount} online)`, 'Scanner', {});
        this.lastRouterCount = this.devices.size;
      }
    }
  }

  async execute(): Promise<ModuleResult> {
    try {
      const scanResult = await this.scanNetwork();
      return { success: true, data: scanResult };
    } catch (error) {
      log(error as Error, 'await this.scanNetwork()', {
        subnet: this.config.subnet
      });
      return { success: false, error: (error as Error).message };
    }
  }

  async scanNetwork(): Promise<ScanResult> {
    const timestamp = Date.now();
    const foundDevices: Device[] = [];

    try {
      // Сканируем ARP таблицу
      const arpOutput = execSync('arp -a 2>/dev/null || ip neigh show 2>/dev/null || echo ""', { encoding: 'utf-8' });
      const lines = arpOutput.split('\n').filter(l => l.trim());

      // Помечаем все устройства как "не найдены в этом скане"
      const foundInThisScan = new Set<string>();

      for (const line of lines) {
        // Парсим формат macOS: hostname (192.168.1.1) at aa:bb:cc:dd:ee:ff
        let match = line.match(/([^\s(]+)?\s*\((\d+\.\d+\.\d+\.\d+)\)\s+at\s+([0-9a-f:]+)/i);
        if (!match) {
          // Парсим формат Linux: 192.168.1.1 dev eth0 lladdr aa:bb:cc:dd:ee:ff
          match = line.match(/(\d+\.\d+\.\d+\.\d+).*?([0-9a-f:]{17})/i);
          if (match) {
            match = [match[0], '', match[1], match[2]]; // Добавляем пустой hostname
          }
        }
        
        if (match) {
          const hostname = match[1]?.replace('?', '') || '';
          const ip = match[2];
          const rawMac = match[3];
          // Нормализуем MAC: убираем все кроме hex, приводим к формату xx:xx:xx:xx:xx:xx
          const macClean = rawMac.toLowerCase().replace(/[^0-9a-f]/g, '');
          if (macClean.length < 12) continue;
          const deviceId = macClean.match(/.{2}/g)?.join(':') || macClean;

          const existingDevice = this.devices.get(deviceId);
          const isNew = !existingDevice;
          
          const wasOnline = existingDevice?.isOnline ?? false;
          
          // Для существующих устройств - не меняем isOnline (роутер главный)
          // Для новых устройств (только в ARP) - ставим онлайн
          const device: Device = {
            id: deviceId,
            mac: deviceId,
            ip,
            hostname: hostname || existingDevice?.hostname || '',
            customName: existingDevice?.customName,  // Сохраняем пользовательское имя!
            isOnline: existingDevice ? existingDevice.isOnline : true,
            isBlocked: existingDevice?.isBlocked || false,
            firstSeen: existingDevice?.firstSeen || timestamp,
            lastSeen: timestamp
          };

          this.knownDevices.add(deviceId);
          this.devices.set(deviceId, device);
          foundDevices.push(device);
          foundInThisScan.add(deviceId);

          // Детальная отладка - только новые устройства
          if (DEBUG_DEVICES && isNew) {
            const name = device.customName || device.hostname || device.ip;
            info(`[+] NEW: ${name} (${deviceId.substring(0,8)}) via ARP`, 'Scanner', {});
          }
        }
      }

      // Помечаем устройства которые не найдены как офлайн (но не удаляем!)
      const wentOffline = this.updateOfflineDevices(timestamp, foundInThisScan);
      
      // Сохраняем историю
      this.saveDevicesHistory();

      // Итоговый лог - только если что-то изменилось
      const onlineCount = Array.from(this.devices.values()).filter(d => d.isOnline).length;
      if (this.lastScanCount !== this.devices.size || this.lastOnlineCount !== onlineCount) {
        info(`[SCAN] ${this.devices.size} devices (${onlineCount} online)`, 'Scanner', {});
        this.lastScanCount = this.devices.size;
        this.lastOnlineCount = onlineCount;
      }

      return {
        timestamp,
        devices: Array.from(this.devices.values()),
        totalFound: foundDevices.length
      };
    } catch (error) {
      log(error as Error, 'execSync("arp -a")', {
        subnet: this.config.subnet
      });
      throw error;
    }
  }

  private updateOfflineDevices(currentTime: number, foundInThisScan: Set<string>): number {
    let wentOffline = 0;
    for (const [id, device] of this.devices) {
      // Если устройство не найдено в этом ARP скане
      if (!foundInThisScan.has(id)) {
        // Если роутер говорит активно - проверяем ping'ом
        if (this.routerActiveDevices.has(id) && device.isOnline) {
          // Ping проверка для устройств которые роутер считает активными
          if (USE_PING && device.ip) {
            const isReachable = this.pingDevice(device.ip);
            if (!isReachable) {
              wentOffline++;
              device.isOnline = false;
              device.lastSeen = currentTime - OFFLINE_TIMEOUT_MS; // Сбрасываем время
              this.devices.set(id, device);
              if (DEBUG_DEVICES) {
                const name = device.customName || device.hostname || device.ip;
                info(`[-] OFFLINE (ping): ${name} (${id.substring(0,8)})`, 'Scanner', {});
              }
            }
          }
          continue;
        }
        // Помечаем офлайн только если прошло больше OFFLINE_TIMEOUT с последнего обнаружения
        const timeSinceLastSeen = currentTime - device.lastSeen;
        if (device.isOnline && timeSinceLastSeen > OFFLINE_TIMEOUT_MS) {
          wentOffline++;
          device.isOnline = false;
          this.devices.set(id, device);
          // Логируем только реальный переход в офлайн
          if (DEBUG_DEVICES) {
            const name = device.customName || device.hostname || device.ip;
            info(`[-] OFFLINE: ${name} (${id.substring(0,8)}) - ${Math.round(timeSinceLastSeen/1000)}s`, 'Scanner', {});
          }
        }
      }
    }
    return wentOffline;
  }

  getDevices(): Device[] {
    return Array.from(this.devices.values());
  }

  getDevice(id: string): Device | undefined {
    return this.devices.get(id);
  }

  /**
   * Быстрая проверка доступности устройства через ping
   */
  private pingDevice(ip: string): boolean {
    if (!ip || ip === '0.0.0.0' || !USE_PING) return true; // Не проверяем если нет IP
    try {
      // Один ping с таймаутом 1 секунда
      execSync(`ping -c 1 -W 1 ${ip} 2>/dev/null`, { encoding: 'utf-8', timeout: 2000 });
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Переименовать устройство (пользовательское имя сохраняется по MAC)
   */
  renameDevice(mac: string, customName: string): boolean {
    const device = this.devices.get(mac);
    if (device) {
      device.customName = customName.trim() || undefined;
      this.devices.set(mac, device);
      this.saveDevicesHistory();
      return true;
    }
    return false;
  }

  /**
   * Установить статус блокировки устройства
   */
  setBlocked(mac: string, blocked: boolean): boolean {
    const device = this.devices.get(mac);
    if (device) {
      device.isBlocked = blocked;
      this.devices.set(mac, device);
      this.saveDevicesHistory();
      return true;
    }
    return false;
  }

  /**
   * Удалить устройство из списка (забыть)
   */
  deleteDevice(mac: string): boolean {
    if (this.devices.has(mac)) {
      this.devices.delete(mac);
      this.knownDevices.delete(mac);
      this.routerActiveDevices.delete(mac);
      this.deletedDevices.add(mac); // Запоминаем как удалённое
      this.saveDevicesHistory();
      if (DEBUG_DEVICES) {
        info(`[DELETE] Removed device: ${mac}`, 'Scanner', {});
      }
      return true;
    }
    return false;
  }

  /**
   * Восстановить удалённое устройство (разрешить добавление)
   */
  restoreDevice(mac: string): void {
    this.deletedDevices.delete(mac);
  }

  /**
   * Проверить удалено ли устройство
   */
  isDeleted(mac: string): boolean {
    return this.deletedDevices.has(mac);
  }

  /**
   * Получить устройства ожидающие автоблокировки
   */
  getPendingAutoBlock(): string[] {
    const macs = Array.from(this.pendingAutoBlock);
    this.pendingAutoBlock.clear();
    return macs;
  }

  /**
   * Получить отображаемое имя устройства (customName > hostname > IP)
   */
  getDisplayName(device: Device): string {
    return device.customName || device.hostname || device.ip || 'Unknown';
  }

  cleanup(): void {
    this.devices.clear();
    this.knownDevices.clear();
    super.cleanup();
  }
}
