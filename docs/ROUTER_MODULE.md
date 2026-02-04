# RouterModule - Управление роутером Odido через код

## Описание

RouterModule предоставляет программный интерфейс для управления вашим роутером Odido (ZyXEL VMG8825) через HTTP/HTTPS запросы. Модуль позволяет автоматизировать управление роутером без использования веб-интерфейса.

## Возможности

- ✅ Авторизация на роутере
- ✅ Получение статистики (uptime, WAN IP, количество устройств)
- ✅ Блокировка/разблокировка устройств по MAC адресу
- ✅ Перезагрузка роутера
- ✅ Выполнение произвольных HTTP запросов к роутеру
- ✅ Автоматическое управление сессией и cookies

## Установка

Модуль уже включен в проект и не требует дополнительных зависимостей, так как использует встроенные модули Node.js (`http`, `https`).

## Быстрый старт

```typescript
import { RouterModule } from './modules/router/module';

const router = new RouterModule({
  ip: '192.168.1.1',
  username: 'admin',
  password: 'your_password',
  timeout: 5000
});

await router.initialize();

// Проверка подключения
if (router.isConnected()) {
  console.log('Подключено!');
  
  // Получение статистики
  const stats = router.getStats();
  console.log(stats);
  
  // Блокировка устройства
  await router.blockDeviceOnRouter('00:11:22:33:44:55');
}

router.cleanup();
```

## Конфигурация

```typescript
interface RouterConfig {
  ip: string;        // IP адрес роутера (по умолчанию 192.168.1.1)
  username: string;  // Логин (обычно 'admin')
  password: string;  // Пароль (указан на задней панели роутера)
  timeout?: number;  // Таймаут запросов в мс (по умолчанию 5000)
  useHttps?: boolean; // Использовать HTTPS (по умолчанию false)
}
```

## API

### Методы

#### `initialize(): Promise<void>`
Инициализирует модуль и выполняет авторизацию на роутере.

```typescript
await router.initialize();
```

#### `execute(): Promise<void>`
Обновляет статистику роутера. Вызывается автоматически при интеграции в WiFi TUI.

#### `cleanup(): void`
Завершает сессию и освобождает ресурсы.

```typescript
router.cleanup();
```

#### `getStats(): RouterStats`
Возвращает текущую статистику роутера.

```typescript
const stats = router.getStats();
console.log(stats);
// { connected: true, uptime: 86400, wanIp: "1.2.3.4", connectedDevices: 5 }
```

#### `isConnected(): boolean`
Проверяет статус подключения к роутеру.

```typescript
if (router.isConnected()) {
  // Роутер доступен
}
```

#### `blockDeviceOnRouter(macAddress: string): Promise<void>`
Блокирует устройство на роутере по MAC адресу.

```typescript
await router.blockDeviceOnRouter('AA:BB:CC:DD:EE:FF');
```

#### `unblockDeviceOnRouter(macAddress: string): Promise<void>`
Разблокирует устройство на роутере.

```typescript
await router.unblockDeviceOnRouter('AA:BB:CC:DD:EE:FF');
```

#### `reboot(): Promise<void>`
Перезагружает роутер (используйте с осторожностью!).

```typescript
await router.reboot();
```

#### `executeCustomRequest(method, path, data?): Promise<string>`
Выполняет произвольный HTTP запрос к роутеру.

```typescript
const response = await router.executeCustomRequest('GET', '/api/status');
const data = await router.executeCustomRequest('POST', '/api/config', {
  setting: 'value'
});
```

## Интеграция с WiFi TUI

Чтобы добавить RouterModule в существующее приложение WiFi TUI:

```typescript
// В src/main.ts

import { RouterModule } from './modules/router/module';

class WifiTUI {
  async start(): Promise<void> {
    // Регистрируем RouterModule
    const routerModule = new RouterModule({
      ip: '192.168.1.1',
      username: 'admin',
      password: process.env.ROUTER_PASSWORD || ''
    });
    
    registry.register(routerModule);
    registry.register(new ScannerModule());
    registry.register(new DevicesModule());
    registry.register(new TUIModule());

    await registry.initAll();
    
    // Теперь можно использовать роутер
    const router = registry.get('RouterModule') as RouterModule;
    console.log('Router stats:', router.getStats());
  }
}
```

## Адаптация под ваш роутер

**ВАЖНО:** API роутеров Odido/ZyXEL может отличаться. Вам нужно будет адаптировать следующие методы:

### 1. Парсинг статистики

Откройте файл `src/modules/router/module.ts` и измените методы парсинга:

```typescript
private parseUptime(html: string): number | undefined {
  // Найдите в HTML вашего роутера, где находится uptime
  const match = html.match(/uptime[:\s]+(\d+)/i);
  return match ? parseInt(match[1]) : undefined;
}
```

### 2. Эндпоинты блокировки

Измените пути к API для блокировки устройств:

```typescript
async blockDeviceOnRouter(macAddress: string): Promise<void> {
  // Замените '/api/firewall/block' на реальный путь вашего роутера
  await this.request('POST', '/путь/к/вашему/api', {
    mac: macAddress,
    action: 'block'
  });
}
```

## Поиск правильных эндпоинтов

Чтобы найти правильные пути API вашего роутера:

1. Откройте веб-интерфейс роутера (http://192.168.1.1)
2. Откройте Developer Tools (F12) в браузере
3. Перейдите на вкладку Network
4. Выполните действие в интерфейсе (например, заблокируйте устройство)
5. Посмотрите, какой HTTP запрос был отправлен
6. Используйте этот же путь и данные в коде

## Пример анализа запросов

```bash
# В Developer Tools вы увидите что-то вроде:

POST http://192.168.1.1/cgi-bin/luci/rpc/sys
Content-Type: application/json

{
  "method": "exec",
  "params": ["iptables -A FORWARD -m mac --mac-source AA:BB:CC:DD:EE:FF -j DROP"]
}
```

Тогда в коде:

```typescript
await this.request('POST', '/cgi-bin/luci/rpc/sys', {
  method: 'exec',
  params: [`iptables -A FORWARD -m mac --mac-source ${macAddress} -j DROP`]
});
```

## Безопасность

⚠️ **Важные моменты безопасности:**

1. **Не храните пароль в коде** - используйте переменные окружения:
   ```typescript
   password: process.env.ROUTER_PASSWORD || ''
   ```

2. **Используйте .env файл:**
   ```env
   ROUTER_IP=192.168.1.1
   ROUTER_USERNAME=admin
   ROUTER_PASSWORD=your_secure_password
   ```

3. **Добавьте .env в .gitignore**

## Отладка

Включите логирование для просмотра всех запросов:

```typescript
// В request() методе добавьте:
console.log(`[Router] ${method} ${path}`);
console.log('[Router] Response:', response.data);
```

## Примеры использования

См. файл `examples/router-usage.ts` для полных примеров.

## Ограничения

- Роутеры Odido имеют кастомную прошивку, которая может отличаться от стандартных ZyXEL
- Некоторые функции могут быть заблокированы провайдером
- SSH доступ обычно отключен или ограничен
- API не документирован официально

## Поддержка

Если у вас возникли проблемы:

1. Проверьте, что вы можете зайти в веб-интерфейс роутера
2. Убедитесь, что логин и пароль правильные
3. Используйте Developer Tools для анализа запросов
4. Проверьте логи приложения в `/logs`

## Лицензия

MIT
