import { BaseModule } from '../../core/base';
import { ModuleResult } from '../../shared/types';
import { log, info, warn } from '../../utils/logger';
import * as http from 'http';
import * as https from 'https';

export interface RouterConfig {
  ip: string;
  username: string;
  password: string;
  timeout?: number;
  useHttps?: boolean;
}

export interface RouterStats {
  connected: boolean;
  uptime?: number;
  wanIp?: string;
  connectedDevices?: number;
}

export class RouterModule extends BaseModule {
  protected config: RouterConfig;
  private sessionId?: string;
  private cookies: string[] = [];
  private isAuthenticated = false;
  private stats: RouterStats = { connected: false };
  private lastDeviceCount = 0;
  private debugMode = false; // Отключена детальная отладка

  constructor(config: RouterConfig = {
    ip: '192.168.1.1',
    username: 'admin',
    password: '',
    timeout: 5000,
    useHttps: false
  }) {
    super();
    this.config = config;
  }

  getName(): string {
    return 'RouterModule';
  }

  async init(): Promise<void> {
    try {
      await this.login();
      info(`Router connected: ${this.config.ip}`, 'RouterModule', {});
    } catch (error) {
      log(error as Error, 'RouterModule.init', {});
      throw error;
    }
  }

  async execute(): Promise<ModuleResult> {
    try {
      if (!this.isAuthenticated) {
        await this.login();
      }
      
      await this.updateStats();
      return { success: true };
    } catch (error) {
      log(error as Error, 'RouterModule.execute', {});
      this.stats.connected = false;
      return { success: false, error: (error as Error).message };
    }
  }

  cleanup(): void {
    this.logout();
  }

  /**
   * Выполнить HTTP запрос
   */
  private async request(
    method: 'GET' | 'POST',
    path: string,
    data?: any,
    headers: Record<string, string> = {}
  ): Promise<{ status: number; headers: any; data: string }> {
    return new Promise((resolve, reject) => {
      const protocol = this.config.useHttps ? https : http;
      const auth = `${this.config.username}:${this.config.password}`;
      const authHeader = `Basic ${Buffer.from(auth).toString('base64')}`;

      const options: https.RequestOptions = {
        hostname: this.config.ip,
        port: this.config.useHttps ? 443 : 80,
        path: path,
        method: method,
        timeout: this.config.timeout || 5000,
        rejectUnauthorized: false,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          'Authorization': authHeader,
          ...headers
        }
      };

      if (this.cookies.length > 0) {
        (options.headers as Record<string, string>)['Cookie'] = this.cookies.join('; ');
      }

      if (data && method === 'POST') {
        const postData = typeof data === 'string' ? data : JSON.stringify(data);
        (options.headers as Record<string, string>)['Content-Type'] = 'application/json';
        (options.headers as Record<string, string>)['Content-Length'] = Buffer.byteLength(postData).toString();
      }

      const req = protocol.request(options, (res) => {
        let body = '';

        // Сохраняем cookies
        if (res.headers['set-cookie']) {
          this.cookies = res.headers['set-cookie'].map(c => c.split(';')[0]);
        }

        res.on('data', (chunk) => {
          body += chunk;
        });

        res.on('end', () => {
          resolve({
            status: res.statusCode || 0,
            headers: res.headers,
            data: body
          });
        });
      });

      req.on('error', (error) => {
        reject(error);
      });

      req.on('timeout', () => {
        req.destroy();
        reject(new Error('Request timeout'));
      });

      if (data && method === 'POST') {
        const postData = typeof data === 'string' ? data : JSON.stringify(data);
        req.write(postData);
      }

      req.end();
    });
  }

  /**
   * Авторизация на роутере
   * Поддерживает: Basic Auth, Form-based auth (Zyxel, TP-Link, etc)
   */
  private async login(): Promise<void> {
    try {
      // 1. Сначала пробуем form-based login (для Zyxel, TP-Link и т.д.)
      const formLoginSuccess = await this.tryFormBasedLogin();
      if (formLoginSuccess) {
        this.isAuthenticated = true;
        this.stats.connected = true;
        return;
      }

      // 2. Пробуем Basic Auth (для OpenWrt, старых роутеров)
      const basicAuthSuccess = await this.tryBasicAuth();
      if (basicAuthSuccess) {
        this.isAuthenticated = true;
        this.stats.connected = true;
        return;
      }

      throw new Error('Could not authenticate - check username/password');

    } catch (error: any) {
      this.isAuthenticated = false;
      this.stats.connected = false;
      warn(`Router login failed: ${error.message}`, 'RouterModule.login', {});
      throw error;
    }
  }

  /**
   * Form-based login для Zyxel и других роутеров
   */
  private async tryFormBasedLogin(): Promise<boolean> {
    try {
      // Получаем главную страницу для cookies
      await this.requestWithoutAuth('GET', '/', undefined, {});
      
      // Пробуем разные форматы логина для Zyxel NR5307
      const passwordBase64 = Buffer.from(this.config.password).toString('base64');
      
      const loginEndpoints = [
        { 
          path: '/UserLogin', 
          data: JSON.stringify({
            Input_Account: this.config.username,
            Input_Passwd: passwordBase64,
            currLang: 'en',
            RememberPassword: 0,
            SHA512_password: false
          }), 
          type: 'json' 
        },
        { 
          path: '/UserLogin', 
          data: JSON.stringify({
            Input_Account: this.config.username,
            Input_Passwd: this.config.password,
            currLang: 'en',
            RememberPassword: 0
          }), 
          type: 'json' 
        },
        { 
          path: '/cgi-bin/UserLogin', 
          data: JSON.stringify({
            Input_Account: this.config.username,
            Input_Passwd: passwordBase64
          }), 
          type: 'json' 
        },
      ];
      
      for (const endpoint of loginEndpoints) {
        const contentType = endpoint.type === 'json' ? 'application/json' : 'application/x-www-form-urlencoded';
        
        const apiResponse = await this.requestWithoutAuth('POST', endpoint.path, endpoint.data, {
          'Content-Type': contentType,
          'Accept': 'application/json, text/html, */*'
        });
        
        // Анализируем JSON ответ
        if (apiResponse.data.trim().startsWith('{')) {
          try {
            const json = JSON.parse(apiResponse.data);
            
            // Ошибка авторизации
            if (json.result === 'ZCFG_AUTH_FAIL' || 
                json.result === 'Invalid Username or Password' ||
                json.LoginResult === 'Fail') {
              throw new Error('Invalid username or password');
            }
            
            // Успех
            if (json.result === 'ZCFG_SUCCESS' || json.result === 0 || json.LoginResult === 'Success') {
              if (json.sessionkey) {
                this.sessionId = String(json.sessionkey);
              }
              return true;
            }
          } catch (e: any) {
            if (e.message.includes('Invalid')) throw e;
          }
        }
        
        // Проверяем редирект (302/303)
        if (apiResponse.status === 302 || apiResponse.status === 303) {
          const location = apiResponse.headers['location'] || '';
          if (!location.toLowerCase().includes('login')) {
            break;
          }
        }
        
        // 401 = неверные данные
        if (apiResponse.status === 401) {
          throw new Error('Invalid username or password');
        }
      }
      
      // 3. Проверяем авторизацию через ЗАЩИЩЕННЫЕ endpoints (требуют логин)
      info(`Checking protected endpoints with ${this.cookies.length} cookies...`, 'RouterModule.tryFormBasedLogin', {});
      
      // Эти endpoints требуют авторизации на Zyxel
      const protectedEndpoints = [
        '/cgi-bin/DAL?oid=cellwan_status',    // Статус сотовой связи
        '/cgi-bin/DAL?oid=wifi_info',          // WiFi информация
      ];
      
      for (const endpoint of protectedEndpoints) {
        try {
          const protectedPage = await this.requestWithoutAuth('GET', endpoint, undefined, {
            'Accept': 'application/json'
          });
          
          info(`Protected ${endpoint}: status=${protectedPage.status}, body=${protectedPage.data.substring(0, 300)}`, 'RouterModule.tryFormBasedLogin', {});
          
          // Анализируем ответ
          if (protectedPage.data.trim().startsWith('{')) {
            try {
              const json = JSON.parse(protectedPage.data);
              
              // "Invalid Username or Password" или ZCFG_AUTH_FAIL = не авторизованы
              if (json.result === 'ZCFG_AUTH_FAIL' || 
                  json.result === 'Invalid Username or Password' ||
                  (typeof json.result === 'string' && json.result.toLowerCase().includes('invalid'))) {
                info('Auth failed - invalid credentials', 'RouterModule.tryFormBasedLogin', {});
                throw new Error('Invalid username or password');
              }
              
              // ZCFG_SUCCESS = авторизованы!
              if (json.result === 'ZCFG_SUCCESS') {
                info('Got ZCFG_SUCCESS - authenticated!', 'RouterModule.tryFormBasedLogin', {});
                return true;
              }
            } catch (e: any) {
              if (e.message.includes('Invalid')) throw e;
            }
          }
          
          // 401 = не авторизованы
          if (protectedPage.status === 401) {
            const body = protectedPage.data;
            if (body.includes('Invalid') || body.includes('Password')) {
              throw new Error('Invalid username or password');
            }
          }
          
        } catch (e: any) {
          if (e.message.includes('Invalid')) throw e;
          continue;
        }
      }
      
      // Если ни один endpoint не вернул явную ошибку и есть cookies - проверяем еще раз
      if (this.cookies.length > 0) {
        info('Have cookies but no clear success - assuming auth failed', 'RouterModule.tryFormBasedLogin', {});
      }
      
      throw new Error('Invalid username or password');
      
    } catch (error: any) {
      if (error.message.includes('Invalid')) {
        throw error;
      }
      info(`Form login error: ${error.message}`, 'RouterModule.tryFormBasedLogin', {});
      return false;
    }
  }

  /**
   * Проверка что мы действительно авторизованы
   * Запрашиваем защищенную страницу и проверяем что не редиректит на login
   */
  private async verifyAuthenticated(): Promise<boolean> {
    const protectedPages = [
      '/index.html',
      '/',
      '/status',
      '/home',
      '/main',
      '/dashboard'
    ];

    for (const page of protectedPages) {
      try {
        const response = await this.requestWithoutAuth('GET', page, undefined, {});
        
        info(`Verify access: ${page}, status: ${response.status}`, 'RouterModule.verifyAuthenticated', {});
        
        if (response.status === 200) {
          const bodyLower = response.data.toLowerCase();
          
          // Если страница содержит формулогина - мы НЕ авторизованы
          if ((bodyLower.includes('<form') && bodyLower.includes('password')) ||
              bodyLower.includes('login') && bodyLower.includes('user name')) {
            info('Got login page, not authenticated', 'RouterModule.verifyAuthenticated', {});
            return false;
          }
          
          // Если страница содержит признаки админки - мы авторизованы
          if (bodyLower.includes('logout') || 
              bodyLower.includes('status') ||
              bodyLower.includes('settings') ||
              bodyLower.includes('configuration') ||
              bodyLower.includes('wireless') ||
              bodyLower.includes('network')) {
            return true;
          }
        }
        
        // 302 редирект на login - не авторизованы
        if (response.status === 302 || response.status === 301) {
          const location = (response.headers['location'] || '').toLowerCase();
          if (location.includes('login')) {
            return false;
          }
        }
        
        // 401/403 - не авторизованы
        if (response.status === 401 || response.status === 403) {
          return false;
        }
        
      } catch {
        continue;
      }
    }

    return false;
  }

  /**
   * Basic Auth login для OpenWrt и старых роутеров
   */
  private async tryBasicAuth(): Promise<boolean> {
    const protectedPaths = [
      '/cgi-bin/luci',
      '/status',
      '/admin',
      '/'
    ];

    for (const path of protectedPaths) {
      try {
        const response = await this.request('GET', path);

        info(`Basic auth test: ${path}, status: ${response.status}`, 'RouterModule.tryBasicAuth', {
          status: response.status
        });

        // 401 с Basic Auth header = неверные данные
        if (response.status === 401) {
          if (response.headers['www-authenticate']?.toLowerCase().includes('basic')) {
            throw new Error('Invalid username or password');
          }
          continue;
        }

        // 200 без редиректа на login = успех
        if (response.status === 200) {
          const body = response.data.toLowerCase();
          // Проверяем что это не страница логина
          if (!body.includes('<form') || !body.includes('password')) {
            return true;
          }
        }

      } catch (error: any) {
        if (error.message.includes('Invalid username') || error.message.includes('Invalid password')) {
          throw error;
        }
        continue;
      }
    }

    return false;
  }

  /**
   * HTTP запрос без Basic Auth header (для form login)
   */
  private async requestWithoutAuth(
    method: 'GET' | 'POST',
    path: string,
    data?: string,
    headers: Record<string, string> = {}
  ): Promise<{ status: number; headers: any; data: string }> {
    return new Promise((resolve, reject) => {
      const protocol = this.config.useHttps ? https : http;

      const options: https.RequestOptions = {
        hostname: this.config.ip,
        port: this.config.useHttps ? 443 : 80,
        path: path,
        method: method,
        timeout: this.config.timeout || 5000,
        rejectUnauthorized: false,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
          'Accept': 'application/json, text/html, */*',
          'Accept-Language': 'en-US,en;q=0.9',
          ...headers
        }
      };

      if (this.cookies.length > 0) {
        (options.headers as Record<string, string>)['Cookie'] = this.cookies.join('; ');
      }

      if (data && method === 'POST') {
        (options.headers as Record<string, string>)['Content-Length'] = Buffer.byteLength(data).toString();
      }

      const req = protocol.request(options, (res) => {
        let body = '';

        // Сохраняем cookies
        if (res.headers['set-cookie']) {
          this.cookies = res.headers['set-cookie'].map(c => c.split(';')[0]);
        }

        res.on('data', (chunk) => {
          body += chunk;
        });

        res.on('end', () => {
          resolve({
            status: res.statusCode || 0,
            headers: res.headers,
            data: body
          });
        });
      });

      req.on('error', (error) => {
        reject(error);
      });

      req.on('timeout', () => {
        req.destroy();
        reject(new Error('Request timeout'));
      });

      if (data && method === 'POST') {
        req.write(data);
      }

      req.end();
    });
  }

  /**
   * Выход из сессии (Zyxel)
   */
  private async logout(): Promise<void> {
    if (!this.isAuthenticated) return;

    try {
      await this.requestWithoutAuth('POST', '/cgi-bin/UserLogout', undefined, {});
    } catch (error) {
      // Игнорируем ошибки при logout
    } finally {
      this.isAuthenticated = false;
      this.cookies = [];
      this.sessionId = undefined;
    }
  }

  /**
   * Zyxel API запрос с sessionkey
   */
  private async zyxelRequest(
    method: 'GET' | 'POST',
    oid: string,
    data?: any,
    verbose: boolean = false
  ): Promise<any> {
    const path = `/cgi-bin/DAL?oid=${oid}`;
    
    let body: string | undefined;
    const headers: Record<string, string> = {
      'Accept': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    };
    
    if (method === 'POST' && data) {
      body = JSON.stringify(data);
      headers['Content-Type'] = 'application/json';
    }
    
    // Добавляем sessionkey в header
    if (this.sessionId) {
      headers['X-ZCFG-SessionKey'] = this.sessionId;
    }
    
    const response = await this.requestWithoutAuth(method, path, body, headers);
    
    if (response.data.trim().startsWith('{') || response.data.trim().startsWith('[')) {
      const json = JSON.parse(response.data);
      if (json.result === 'ZCFG_AUTH_FAIL') {
        throw new Error('Session expired - please re-authenticate');
      }
      
      // Не логируем - слишком частые запросы
      
      return json;
    }
    
    return response.data;
  }

  /**
   * Обновление статистики роутера (Zyxel)
   */
  private async updateStats(): Promise<void> {
    try {
      // Получаем общий статус (включая устройства)
      const status = await this.zyxelRequest('GET', 'status');
      
      // Получаем список подключенных устройств (lanhosts без подчеркивания!)
      const lanHosts = await this.zyxelRequest('GET', 'lanhosts');
      
      this.stats = {
        connected: true,
        uptime: status?.Object?.[0]?.UpTime || status?.Object?.[0]?.Uptime,
        wanIp: status?.Object?.[0]?.ExternalIPAddress || status?.Object?.[0]?.WanIP,
        connectedDevices: lanHosts?.Object?.length || 0
      };
      
      info(`Stats updated: devices=${this.stats.connectedDevices}`, 'RouterModule.updateStats', {});
    } catch (error) {
      log(error as Error, 'RouterModule.updateStats', {});
      this.stats.connected = this.isAuthenticated;
    }
  }

  /**
   * Перезагрузка роутера (Zyxel)
   */
  async reboot(): Promise<void> {
    if (!this.isAuthenticated) {
      throw new Error('Not authenticated to router');
    }

    try {
      // Zyxel reboot endpoint
      await this.zyxelRequest('POST', 'system_reboot', { Reboot: true });

      info('Router reboot initiated', 'RouterModule.reboot', {
        router: this.config.ip
      });

      // После перезагрузки теряем сессию
      this.isAuthenticated = false;
      this.stats.connected = false;
      this.sessionId = undefined;
    } catch (error) {
      log(error as Error, 'RouterModule.reboot', {});
      throw error;
    }
  }

  /**
   * Получить список подключенных устройств (Zyxel)
   */
  async getConnectedDevices(): Promise<any[]> {
    if (!this.isAuthenticated) {
      throw new Error('Not authenticated to router');
    }

    const allDevices: any[] = [];
    const seenMacs = new Set<string>();


    try {
      // Zyxel NR5307 - ПРОВЕРЕННЫЕ эндпоинты (из Network tab браузера)
      const endpoints = [
        // ГЛАВНЫЕ - найденные из браузера
        'lanhosts',           // DAL?oid=lanhosts - 40KB данных!
        'status',             // DAL?oid=status - статус с устройствами
        // Zyxel варианты
        'lanHosts',
        'LanHosts',
        'LANHOSTS',
        'lan_hosts',
        'LAN_Hosts',
        // Дополнительные Zyxel
        'Hosts',
        'hosts',
        'Host',
        'HostInfo',
        'hostinfo',
        'LAN_HostInfo',
        'lanHostInfo',
        // DHCP
        'dhcpinfo',
        'DHCPInfo',
        'dhcp_info',
        'DHCP_Info',
        // WiFi
        'wlaninfo',
        'WLANInfo',
        'wlan_info',
        'WLAN_Info',
      ];

      for (const endpoint of endpoints) {
        try {
          // Verbose только для ключевых эндпоинтов
          const isVerbose = endpoint === 'lanhosts' || endpoint === 'status';
          const response = await this.zyxelRequest('GET', endpoint, undefined, isVerbose);
          
          // Специальная отладка для lanhosts
          if (endpoint === 'lanhosts' && this.debugMode && response) {
            const responseStr = JSON.stringify(response);
            info(`[LANHOSTS DEBUG] Response size: ${responseStr.length} bytes`, 'Router', {});
            info(`[LANHOSTS DEBUG] Top keys: ${Object.keys(response || {}).join(', ')}`, 'Router', {});
            if (response.Object) {
              info(`[LANHOSTS DEBUG] Object is array: ${Array.isArray(response.Object)}, length: ${response.Object?.length || 0}`, 'Router', {});
              if (Array.isArray(response.Object) && response.Object.length > 0) {
                const first = response.Object[0];
                info(`[LANHOSTS DEBUG] First item keys: ${Object.keys(first || {}).join(', ')}`, 'Router', {});
              }
            }
          }
          
          // Zyxel может вернуть данные в разных форматах
          let devices: any[] = [];
          
          // Функция для рекурсивного поиска массива устройств
          const findDevicesInObject = (obj: any, depth: number = 0): any[] => {
            if (depth > 5) return []; // Защита от бесконечной рекурсии
            
            if (Array.isArray(obj)) {
              // Проверяем, это массив устройств или массив с одним вложенным объектом
              if (obj.length > 0) {
                const first = obj[0];
                // Если элемент похож на устройство - возвращаем весь массив
                if (first && (first.MACAddress || first.mac || first.MAC || first.PhysAddress || first.HostName)) {
                  return obj;
                }
                // Если это массив с одним сложным объектом - ищем внутри него
                if (obj.length === 1 && typeof first === 'object' && first !== null) {
                  return findDevicesInObject(first, depth + 1);
                }
              }
              return obj;
            }
            
            if (obj && typeof obj === 'object') {
              // Ищем массив в любом поле объекта
              for (const key of Object.keys(obj)) {
                const value = obj[key];
                if (Array.isArray(value) && value.length > 0) {
                  const first = value[0];
                  // Если похоже на список устройств
                  if (first && (first.MACAddress || first.mac || first.MAC || first.PhysAddress || first.HostName || first.IPAddress)) {
                    return value;
                  }
                }
              }
              // Рекурсивно ищем во вложенных объектах
              for (const key of Object.keys(obj)) {
                if (typeof obj[key] === 'object' && obj[key] !== null) {
                  const found = findDevicesInObject(obj[key], depth + 1);
                  if (found.length > 0) return found;
                }
              }
            }
            return [];
          };
          
          // Специальный парсинг для lanhosts - Zyxel вкладывает устройства глубоко
          if (endpoint === 'lanhosts' && response?.Object && Array.isArray(response.Object)) {
            // Zyxel lanhosts: Object: [{ Host: [{device1}, {device2}...] }]
            for (const item of response.Object) {
              if (item && typeof item === 'object') {
                // Ищем массив Host или любой массив с устройствами
                for (const key of Object.keys(item)) {
                  const value = item[key];
                  if (Array.isArray(value) && value.length > 0) {
                    const first = value[0];
                    if (first && (first.MACAddress || first.PhysAddress || first.HostName || first.IPAddress || first.Active !== undefined)) {
                      if (this.debugMode) {
                        info(`[LANHOSTS] Found ${value.length} devices in Object[].${key}`, 'Router', {});
                      }
                      devices.push(...value);
                    }
                  }
                }
              }
            }
          }
          
          // Если через специальный парсинг не нашли - используем общий
          if (devices.length === 0) {
            if (response?.Object && Array.isArray(response.Object)) {
              devices = findDevicesInObject(response.Object, 0);
            } else if (response?.result && Array.isArray(response.result)) {
              devices = findDevicesInObject(response.result, 0);
            } else if (Array.isArray(response)) {
              devices = findDevicesInObject(response, 0);
            } else if (response && typeof response === 'object') {
              devices = findDevicesInObject(response, 0);
            }
          }
          
          if (devices.length > 0) {
            // Отладка: показать структуру первого устройства
            if (this.debugMode && devices.length > 0) {
              const sample = devices[0];
              info(`[${endpoint.toUpperCase()}] Device keys: ${Object.keys(sample).slice(0, 10).join(', ')}`, 'Router', {});
            }
            
            let addedFromEndpoint = 0;
            for (const device of devices) {
              const mac = (
                device.MACAddress || 
                device.mac || 
                device.PhyAddress ||
                device.PhysAddress ||
                device.HWAddress ||
                device.macAddress ||
                device.MAC ||
                ''
              ).toLowerCase();
              
              if (mac && mac.length >= 12 && !seenMacs.has(mac)) {
                seenMacs.add(mac);
                allDevices.push(device);
                addedFromEndpoint++;
                
                if (this.debugMode) {
                  const hostname = device.HostName || device.hostname || '';
                  const ip = device.IPAddress || device.ip || '';
                  const active = device.Active === true;
                  info(`[ROUTER DEVICE] ${hostname || ip || mac.substring(0,11)} Active:${active}`, 'Router', {});
                }
              }
            }
          }
        } catch {
          // Игнорируем ошибки
        }
      }
      
      // Если через OID не нашли - пробуем POST запросы
      if (allDevices.length === 0) {
        const postEndpoints = ['Hosts', 'Hosts_Host', 'LAN_HostInfo'];
        
        for (const oid of postEndpoints) {
          try {
            const response = await this.zyxelRequest('POST', oid, {}, false);
            const devices = response?.Object || [];
            for (const device of devices) {
              const mac = (device.MACAddress || device.mac || '').toLowerCase();
              if (mac && mac.length >= 12 && !seenMacs.has(mac)) {
                seenMacs.add(mac);
                allDevices.push(device);
              }
            }
            if (allDevices.length > 0) break;
          } catch {}
        }
      }
      
      // Если все еще не нашли - пробуем через страницы
      if (allDevices.length === 0) {
        try {
          const pageDevices = await this.findDevicesViaPages();
          for (const device of pageDevices) {
            const mac = (device.MACAddress || device.mac || device.MAC || '').toLowerCase();
            if (mac && mac.length >= 12 && !seenMacs.has(mac)) {
              seenMacs.add(mac);
              allDevices.push(device);
            }
          }
        } catch {}
      }
      
      // Итоговый лог - только если количество изменилось
      if (allDevices.length !== this.lastDeviceCount) {
        const activeCount = allDevices.filter(d => d.Active === true).length;
        info(`[ROUTER] ${allDevices.length} devices (${activeCount} active)`, 'Router', {});
        this.lastDeviceCount = allDevices.length;
      }
      return allDevices;
      
    } catch (error) {
      log(error as Error, 'RouterModule.getConnectedDevices', {});
      return allDevices;
    }
  }

  /**
   * Получить RAW ответ от любого эндпоинта (для отладки)
   */
  async getRawEndpoint(endpoint: string): Promise<any> {
    if (!this.isAuthenticated) {
      throw new Error('Not authenticated to router');
    }
    return await this.zyxelRequest('GET', endpoint, undefined, true);
  }

  /**
   * Попробовать найти устройства через разные страницы роутера
   */
  async findDevicesViaPages(): Promise<any[]> {
    if (!this.isAuthenticated) {
      throw new Error('Not authenticated to router');
    }

    const allDevices: any[] = [];
    
    // Страницы которые могут содержать информацию об устройствах (Zyxel NR5307)
    const pagesToTry = [
      // ПРОВЕРЕННЫЕ из браузера Network tab
      '/GetRouterLanPortMacList',
      '/cgi-bin/GetRouterLanPortMacList',
      '/SteeringStatus_handle',
      '/cgi-bin/SteeringStatus_handle',
      // Zyxel специфичные API
      '/getConnDeviceInfo',
      '/cgi-bin/getConnDeviceInfo',
      '/getClientList',
      '/cgi-bin/getClientList',
      '/getLanInfo',
      '/cgi-bin/getLanInfo',
      '/getLanHostInfo',
      '/cgi-bin/getLanHostInfo',
      '/getWlanInfo',
      '/cgi-bin/getWlanInfo',
      '/getHomeInfo',
      '/cgi-bin/getHomeInfo',
      '/getNetworkInfo',
      '/cgi-bin/getNetworkInfo',
      '/getDeviceList',
      '/cgi-bin/getDeviceList',
      // Общие
      '/getBasicInformation',
      '/cgi-bin/getBasicInformation',
      '/getWlanStationList',
      '/cgi-bin/getWlanStationList',
      '/getDhcpInfo',
      '/cgi-bin/getDhcpInfo',
    ];

    for (const page of pagesToTry) {
      try {
        const response = await this.executeCustomRequest('GET', page);
        
        // Пробуем парсить как JSON
        if (response.trim().startsWith('{') || response.trim().startsWith('[')) {
          try {
            const json = JSON.parse(response);
            
            // Ищем массивы с устройствами
            const findDevicesInObject = (obj: any, path: string = ''): any[] => {
              const found: any[] = [];
              if (Array.isArray(obj)) {
                for (const item of obj) {
                  if (item && (item.MACAddress || item.mac || item.MAC || item.IPAddress || item.ip)) {
                    found.push(item);
                  }
                }
              } else if (obj && typeof obj === 'object') {
                for (const key of Object.keys(obj)) {
                  found.push(...findDevicesInObject(obj[key], `${path}.${key}`));
                }
              }
              return found;
            };
            
            const devices = findDevicesInObject(json);
            if (devices.length > 0) {
              allDevices.push(...devices);
            }
          } catch {}
        }
      } catch {}
    }

    return allDevices;
  }

  /**
   * Сканировать доступные OID эндпоинты
   */
  async discoverOids(): Promise<{ oid: string; hasData: boolean; sample: string }[]> {
    if (!this.isAuthenticated) {
      throw new Error('Not authenticated to router');
    }

    const oidsToTest = [
      // TR-069 формат
      'Device.Hosts.Host', 'Device.Hosts', 'Device.DHCPv4.Server.Pool.1.Client',
      'Device.WiFi.AccessPoint.1.AssociatedDevice',
      // Хосты и устройства
      'LAN_HostInfo', 'Hosts', 'Hosts_Host', 'host', 'hosts', 
      'hostInfo', 'lanHost', 'lan_host', 'dhcpClient', 'DHCP_Client',
      'DHCP_Lease', 'DHCPLease', 'dhcp_lease', 'ActiveHost', 'activeHost',
      'ClientList', 'client_list', 'LANDevice', 'lan_device',
      // WiFi
      'wifi', 'WIFI', 'wlan', 'WLAN', 'WiFi_Radio', 'WiFi_SSID',
      'WiFi_AccessPoint', 'WiFi_Neighbor', 'wlan_neighbor',
      'WLAN_AssociatedDevice', 'WiFi_AssociatedDevice', 'wifi_assoc',
      'WLAN_Client', 'WiFi_Client', 'WirelessClient',
      // Система
      'system', 'System', 'system_info', 'SystemInfo', 'DeviceInfo',
      'device_info', 'Device_Info',
      // Сеть
      'lan', 'LAN', 'wan', 'WAN', 'ethernet', 'Ethernet',
      'network', 'Network', 'interface', 'Interface',
      // Сотовая связь (для 5G роутеров)
      'cellwan', 'CellWan', 'cellwan_status', 'cellular', 'Cellular',
      'lte', 'LTE', '5g', '5G',
      // Статистика
      'stat', 'stats', 'statistics', 'Statistics', 'traffic', 'Traffic',
      // Безопасность
      'firewall', 'Firewall', 'security', 'Security', 'parental',
      'ParentalControl', 'macfilter', 'MACFilter', 'accessControl',
      // ARP
      'arp', 'ARP', 'arp_table', 'routing_arp', 'Neighbor', 'IP_Neighbor',
      // DHCP
      'dhcp', 'DHCP', 'dhcp_server', 'DHCP_Server', 'dhcp_lease',
    ];

    const results: { oid: string; hasData: boolean; sample: string }[] = [];

    for (const oid of oidsToTest) {
      try {
        const response = await this.zyxelRequest('GET', oid, undefined, false);
        const sample = JSON.stringify(response).substring(0, 150);
        const hasData = response && (
          (response.Object && response.Object.length > 0) ||
          (response.result && typeof response.result !== 'string') ||
          (Array.isArray(response) && response.length > 0)
        );
        
        results.push({ oid, hasData: !!hasData, sample: sample + '...' });
        info(`OID discovery: "${oid}" = ${hasData ? 'HAS DATA' : 'empty/error'}`, 'discoverOids', {});
      } catch {
        // OID не поддерживается
      }
    }

    return results;
  }

  /**
   * Блокировка устройства на роутере (Zyxel MAC filtering)
   * Сначала получает структуру через GET, потом POST с правильным форматом
   */
  async blockDeviceOnRouter(macAddress: string): Promise<void> {
    if (!this.isAuthenticated) {
      throw new Error('Not authenticated to router');
    }

    const normalizedMac = macAddress.toUpperCase();
    info(`[BLOCK] Starting block for ${normalizedMac}`, 'RouterModule', {});

    // Функция для проверки успеха
    const isSuccess = (result: any): boolean => {
      if (!result) return false;
      if (result.result === 'ZCFG_SUCCESS' || result.result === 0) return true;
      return false;
    };

    // Список OID для попытки блокировки
    const blockOids = [
      'parental_ctrl',
      'ParentalControl', 
      'X_ZYXEL_ParentalControl',
      'MACFilter',
      'macfilter',
      'X_ZYXEL_MACFilter',
      'AccessControl',
      'accesscontrol',
      'firewall_macfilter',
      'blacklist',
      'scheduleRule',
    ];

    for (const oid of blockOids) {
      try {
        // Шаг 1: GET текущую структуру
        info(`[BLOCK] GET ${oid} to analyze structure...`, 'RouterModule', {});
        const getResult = await this.zyxelRequest('GET', oid);
        
        if (!getResult || getResult.result === 'ZCFG_INVALID_OID') {
          continue;
        }

        info(`[BLOCK] ${oid} structure: ${JSON.stringify(getResult).substring(0, 200)}`, 'RouterModule', {});

        // Шаг 2: Определяем формат и добавляем запись
        let postData: any;
        
        // Формат 1: Object массив (Zyxel стандарт)
        if (getResult.Object !== undefined) {
          // Добавляем новую запись с блокировкой
          const newEntry: any = {
            Enable: true,
            MACAddress: normalizedMac,
            SourceMACAddress: normalizedMac,
            Type: 'BLOCK',
            Action: 'DROP',
            FilterMode: 'Deny',
            Permission: 'Deny',
            Description: 'Blocked by WiFi-TUI',
          };
          
          // Пробуем разные форматы POST
          const postFormats = [
            // Формат 1: Просто объект
            newEntry,
            // Формат 2: Object wrapper
            { Object: [newEntry] },
            // Формат 3: С Index
            { ...newEntry, Index: (getResult.Object?.length || 0) + 1 },
            // Формат 4: Zyxel action
            { ...newEntry, action: 'add' },
          ];

          for (const format of postFormats) {
            try {
              info(`[BLOCK] POST ${oid} with format: ${JSON.stringify(format).substring(0, 100)}`, 'RouterModule', {});
              const postResult = await this.zyxelRequest('POST', oid, format);
              
              info(`[BLOCK] POST ${oid} result: ${JSON.stringify(postResult)}`, 'RouterModule', {});
              
              if (isSuccess(postResult)) {
                info(`[BLOCK] ✓ SUCCESS via ${oid}!`, 'RouterModule', {});
                return;
              }
            } catch (e) {
              info(`[BLOCK] POST ${oid} error: ${(e as Error).message}`, 'RouterModule', {});
            }
          }
        }
      } catch (e) {
        info(`[BLOCK] ${oid} error: ${(e as Error).message}`, 'RouterModule', {});
      }
    }

    // Попробуем через специальный endpoint для добавления правил
    const addEndpoints = [
      '/cgi-bin/DAL?oid=parental_ctrl&action=add',
      '/cgi-bin/DAL?oid=MACFilter&action=add',
      '/cgi-bin/setParentalCtrl',
      '/cgi-bin/setMACFilter',
    ];

    for (const endpoint of addEndpoints) {
      try {
        info(`[BLOCK] Trying endpoint: ${endpoint}`, 'RouterModule', {});
        const response = await this.requestWithoutAuth('POST', endpoint, JSON.stringify({
          Enable: true,
          MACAddress: normalizedMac,
          Type: 'BLOCK',
        }), {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
          'X-ZCFG-SessionKey': this.sessionId || '',
        });
        
        info(`[BLOCK] ${endpoint} response: ${response.data.substring(0, 200)}`, 'RouterModule', {});
        
        if (response.data.includes('SUCCESS') || response.data.includes('success')) {
          info(`[BLOCK] ✓ SUCCESS via ${endpoint}!`, 'RouterModule', {});
          return;
        }
      } catch (e) {
        info(`[BLOCK] ${endpoint} error: ${(e as Error).message}`, 'RouterModule', {});
      }
    }

    warn(`[BLOCK] All methods failed for ${normalizedMac}`, 'RouterModule', {});
    throw new Error('Blocking not supported - router API format unknown. Try blocking via router web interface.');
  }

  /**
   * Разблокировка устройства на роутере (Zyxel)
   */
  async unblockDeviceOnRouter(macAddress: string): Promise<void> {
    if (!this.isAuthenticated) {
      throw new Error('Not authenticated to router');
    }

    const normalizedMac = macAddress.toUpperCase();
    info(`[UNBLOCK] Starting unblock for ${normalizedMac}`, 'RouterModule', {});

    // Удалить из локального списка
    info(`[UNBLOCK] Device marked as unblocked locally`, 'RouterModule', {});
    
    // Для Zyxel разблокировка сложнее - нужно найти и удалить правило
    // Пока что просто логируем
    warn(`[UNBLOCK] Router unblock not fully implemented - use router web interface`, 'RouterModule', {});
  }

  /**
   * Обнаружение доступных методов блокировки на роутере
   * Возвращает список поддерживаемых OID для MAC фильтрации
   */
  async discoverBlockingMethods(): Promise<{ oid: string; supported: boolean; details: string }[]> {
    if (!this.isAuthenticated) {
      throw new Error('Not authenticated to router');
    }

    // Расширенный список OID для Zyxel NR5307 и других Zyxel роутеров
    const methodsToTest = [
      // Parental Control варианты
      'parental_ctrl',
      'ParentalControl',
      'Parental_Control',
      'parental',
      'ParentalCtrl',
      // MAC Filter варианты  
      'MACFilter',
      'macfilter',
      'mac_filter',
      'MAC_Filter',
      'MacFilter',
      // WiFi MAC Filter
      'wlan_macfilter',
      'WLAN_MACFilter',
      'WiFi_MACFilter',
      'wifi_macfilter',
      'WLANMACFilter',
      // Access Control
      'accesscontrol',
      'AccessControl',
      'access_control',
      'Access_Control',
      // Firewall
      'firewall',
      'Firewall',
      'firewall_macfilter',
      'Firewall_MACFilter',
      'fw_macfilter',
      // Blacklist / Denylist
      'blacklist',
      'Blacklist',
      'BlackList',
      'denylist',
      'DenyList',
      'blocklist',
      'BlockList',
      // Block device
      'block_device',
      'BlockDevice',
      'deviceblock',
      'DeviceBlock',
      // Zyxel specific
      'scheduleRule',
      'ScheduleRule',
      'schedule_rule',
      'timeRestriction',
      'TimeRestriction',
      'internetBlock',
      'InternetBlock',
      // TR-069 style
      'Device.Firewall',
      'Device.MACFilter',
      'X_ZYXEL_ParentalControl',
      'X_ZYXEL_MACFilter',
      'X_ZYXEL_AccessControl',
    ];

    const results: { oid: string; supported: boolean; details: string }[] = [];

    info(`[DISCOVER] Testing ${methodsToTest.length} potential blocking OIDs...`, 'RouterModule', {});

    for (const oid of methodsToTest) {
      try {
        // Сначала пробуем GET чтобы увидеть структуру
        const getResult = await this.zyxelRequest('GET', oid, undefined, false);
        
        let supported = false;
        let details = '';

        // Проверяем разные признаки успешного ответа
        if (getResult?.result === 'ZCFG_SUCCESS' || getResult?.result === 0) {
          supported = true;
          const obj = getResult.Object || getResult;
          const keys = typeof obj === 'object' ? Object.keys(obj).slice(0, 5).join(', ') : 'N/A';
          details = `✓ ZCFG_SUCCESS. Keys: ${keys}`;
        } else if (getResult?.Object !== undefined) {
          supported = true;
          const sample = JSON.stringify(getResult.Object).substring(0, 60);
          details = `✓ Has Object: ${sample}`;
        } else if (getResult && typeof getResult === 'object' && Object.keys(getResult).length > 0) {
          // Есть какой-то объект - возможно поддерживается
          const keys = Object.keys(getResult).slice(0, 3).join(', ');
          if (!getResult.result?.includes?.('FAIL') && !getResult.result?.includes?.('Invalid')) {
            supported = true;
            details = `? Has data: ${keys}. Check manually`;
          } else {
            details = `✗ Error: ${getResult.result}`;
          }
        } else {
          details = `✗ Empty or invalid response`;
        }

        results.push({ oid, supported, details });
        
        if (supported) {
          info(`[DISCOVER] ✓ Found: ${oid} - ${details}`, 'RouterModule', {});
        }
      } catch (e) {
        results.push({ oid, supported: false, details: `✗ ${(e as Error).message}` });
      }
    }

    // Сортируем: поддерживаемые первыми
    results.sort((a, b) => (b.supported ? 1 : 0) - (a.supported ? 1 : 0));

    const supportedCount = results.filter(r => r.supported).length;
    info(`[DISCOVER] Found ${supportedCount} potential blocking methods`, 'RouterModule', {});

    return results;
  }

  /**
   * Выкинуть устройство из сети
   * Пробуем несколько методов
   */
  async kickDevice(macAddress: string): Promise<void> {
    if (!this.isAuthenticated) {
      throw new Error('Not authenticated to router');
    }

    try {
      info(`[KICK] Trying to kick ${macAddress}...`, 'RouterModule', {});
      
      // Метод 1: MAC фильтр (deny list)
      try {
        info(`[KICK] Method 1: MAC Filter...`, 'RouterModule', {});
        const macFilterResult = await this.zyxelRequest('POST', 'MACFilter', {
          Enable: true,
          MACAddress: macAddress,
          FilterMode: 'Deny'
        });
        info(`[KICK] MACFilter result: ${JSON.stringify(macFilterResult)}`, 'RouterModule', {});
        
        await new Promise(resolve => setTimeout(resolve, 3000));
        
        // Убираем из deny list
        await this.zyxelRequest('POST', 'MACFilter', {
          Enable: false,
          MACAddress: macAddress,
          FilterMode: 'Allow'
        });
        info(`[KICK] Device kicked via MACFilter`, 'RouterModule', {});
        return;
      } catch (e) {
        info(`[KICK] MACFilter failed: ${(e as Error).message}`, 'RouterModule', {});
      }

      // Метод 2: WiFi Access Control
      try {
        info(`[KICK] Method 2: WiFi Access Control...`, 'RouterModule', {});
        const wifiAclResult = await this.zyxelRequest('POST', 'wlan_macfilter', {
          Enable: true,
          MACAddress: macAddress,
          Permission: 'Deny'
        });
        info(`[KICK] wlan_macfilter result: ${JSON.stringify(wifiAclResult)}`, 'RouterModule', {});
        
        await new Promise(resolve => setTimeout(resolve, 3000));
        
        await this.zyxelRequest('POST', 'wlan_macfilter', {
          Enable: false,
          MACAddress: macAddress,
          Permission: 'Allow'
        });
        info(`[KICK] Device kicked via wlan_macfilter`, 'RouterModule', {});
        return;
      } catch (e) {
        info(`[KICK] wlan_macfilter failed: ${(e as Error).message}`, 'RouterModule', {});
      }

      // Метод 3: Parental Control (fallback)
      info(`[KICK] Method 3: Parental Control...`, 'RouterModule', {});
      await this.zyxelRequest('POST', 'parental_ctrl', {
        Enable: true,
        MACAddress: macAddress,
        Type: 'BLOCK'
      });
      
      await new Promise(resolve => setTimeout(resolve, 3000));
      
      await this.zyxelRequest('POST', 'parental_ctrl', {
        Enable: false,
        MACAddress: macAddress,
        Type: 'UNBLOCK'
      });

      info('Device kicked via parental_ctrl', 'RouterModule', {});
    } catch (error) {
      log(error as Error, 'RouterModule.kickDevice', {
        mac: macAddress
      });
      throw error;
    }
  }

  /**
   * Получить информацию о WiFi (Zyxel)
   */
  async getWifiInfo(): Promise<any> {
    if (!this.isAuthenticated) {
      throw new Error('Not authenticated to router');
    }

    try {
      return await this.zyxelRequest('GET', 'wifi_info');
    } catch (error) {
      log(error as Error, 'RouterModule.getWifiInfo', {});
      throw error;
    }
  }

  /**
   * Получить статус сотовой связи (Zyxel 5G)
   */
  async getCellularStatus(): Promise<any> {
    if (!this.isAuthenticated) {
      throw new Error('Not authenticated to router');
    }

    try {
      return await this.zyxelRequest('GET', 'cellwan_status');
    } catch (error) {
      log(error as Error, 'RouterModule.getCellularStatus', {});
      throw error;
    }
  }

  /**
   * Получение статистики роутера
   */
  getStats(): RouterStats {
    return this.stats;
  }

  /**
   * Проверка подключения к роутеру
   */
  isConnected(): boolean {
    return this.stats.connected;
  }

  // Вспомогательные методы для парсинга данных
  // Эти методы нужно адаптировать под формат данных вашего роутера

  private parseUptime(html: string): number | undefined {
    // Парсинг времени работы из HTML
    const match = html.match(/uptime[:\s]+(\d+)/i);
    return match ? parseInt(match[1]) : undefined;
  }

  private parseWanIp(html: string): string | undefined {
    // Парсинг WAN IP из HTML
    const match = html.match(/WAN IP[:\s]+([\d.]+)/i);
    return match ? match[1] : undefined;
  }

  private parseDeviceCount(html: string): number | undefined {
    // Парсинг количества подключенных устройств
    const match = html.match(/connected devices[:\s]+(\d+)/i);
    return match ? parseInt(match[1]) : undefined;
  }

  /**
   * Выполнить произвольный запрос к роутеру
   */
  async executeCustomRequest(
    method: 'GET' | 'POST',
    path: string,
    data?: any
  ): Promise<string> {
    if (!this.isAuthenticated) {
      throw new Error('Not authenticated to router');
    }

    try {
      const response = await this.request(method, path, data);
      return response.data;
    } catch (error) {
      log(error as Error, 'RouterModule.executeCustomRequest', {
        method,
        path
      });
      throw error;
    }
  }
}
