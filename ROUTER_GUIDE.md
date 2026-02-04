# Управление роутером Odido через код

Этот проект теперь включает `RouterModule` - модуль для программного управления вашим роутером Odido (ZyXEL VMG8825-T50) через HTTP API.

## 🚀 Быстрый старт

### 1. Основное использование

```typescript
import { RouterModule } from './modules/router/module';

const router = new RouterModule({
  ip: '192.168.1.1',
  username: 'admin',
  password: 'your_password'
});

await router.initialize();

// Блокировка устройства
await router.blockDeviceOnRouter('AA:BB:CC:DD:EE:FF');

// Получение статистики
const stats = router.getStats();
console.log(stats);
```

### 2. Запуск исследователя API

Чтобы найти правильные эндпоинты для вашего роутера:

```bash
cd wifi-tui
npm run explore-router
```

Или:

```bash
npx ts-node tools/router-explorer.ts
```

Введите IP, логин и пароль вашего роутера. Инструмент автоматически:
- Просканирует общие пути API
- Покажет доступные эндпоинты
- Позволит выполнять запросы интерактивно

## 📋 Что нужно сделать

### Шаг 1: Найдите правильные API эндпоинты

1. Откройте веб-интерфейс роутера (http://192.168.1.1)
2. Откройте Developer Tools (F12)
3. Перейдите на вкладку **Network**
4. Выполните действие (например, заблокируйте устройство)
5. Посмотрите какой HTTP запрос был отправлен

**Пример того, что вы можете увидеть:**
```
Request URL: http://192.168.1.1/cgi-bin/luci/rpc/sys
Request Method: POST
Content-Type: application/json

Payload:
{
  "method": "exec",
  "params": ["iptables -A FORWARD -m mac --mac-source AA:BB:CC:DD:EE:FF -j DROP"]
}
```

### Шаг 2: Адаптируйте код

Откройте `src/modules/router/module.ts` и измените:

#### Блокировка устройства
```typescript
async blockDeviceOnRouter(macAddress: string): Promise<void> {
  // Замените путь и данные на те, что вы нашли в Developer Tools
  await this.request('POST', '/реальный/путь/к/api', {
    // Ваши реальные параметры
    mac: macAddress,
    action: 'block'
  });
}
```

#### Парсинг статистики
```typescript
private parseUptime(html: string): number | undefined {
  // Найдите в HTML где находится uptime
  const match = html.match(/нужный-паттерн/i);
  return match ? parseInt(match[1]) : undefined;
}
```

## 🛠️ Доступные инструменты

### Router Explorer (Интерактивный)
```bash
npx ts-node tools/router-explorer.ts
```

Команды:
- `SCAN` - Сканирует общие пути
- `GET /path` - GET запрос
- `POST /path {"data":"value"}` - POST запрос
- `ANALYZE /path` - Анализ HTML
- `EXIT` - Выход

### Примеры использования
```bash
npx ts-node examples/router-usage.ts
```

## 📚 Документация

Полная документация: `docs/ROUTER_MODULE.md`

### Основные методы

- `initialize()` - Подключение к роутеру
- `blockDeviceOnRouter(mac)` - Блокировка устройства
- `unblockDeviceOnRouter(mac)` - Разблокировка устройства
- `reboot()` - Перезагрузка роутера
- `getStats()` - Получение статистики
- `executeCustomRequest(method, path, data)` - Произвольный запрос

## 🔐 Безопасность

**НЕ храните пароль в коде!** Используйте переменные окружения:

```bash
# Создайте .env файл
echo "ROUTER_PASSWORD=ваш_пароль" > .env
```

```typescript
const router = new RouterModule({
  ip: '192.168.1.1',
  username: 'admin',
  password: process.env.ROUTER_PASSWORD || ''
});
```

## 🎯 Частые вопросы

### Где найти пароль роутера?
На задней панели роутера, обычно указан как "Admin Password" или "Web Password"

### Роутер не отвечает?
- Проверьте что можете зайти через браузер на http://192.168.1.1
- Убедитесь что логин и пароль правильные
- Попробуйте увеличить timeout в конфигурации

### API отличается от примеров?
Это нормально! Роутеры Odido имеют кастомную прошивку. Используйте Router Explorer чтобы найти правильные эндпоинты.

### Можно ли сломать роутер?
Маловероятно при использовании через HTTP API. Но будьте осторожны с командой `reboot()`.

## 📝 Структура проекта

```
wifi-tui/
├── src/
│   └── modules/
│       └── router/
│           └── module.ts       # Основной модуль управления роутером
├── examples/
│   └── router-usage.ts         # Примеры использования
├── tools/
│   └── router-explorer.ts      # Инструмент исследования API
└── docs/
    └── ROUTER_MODULE.md        # Подробная документация
```

## 🤝 Помощь

Если у вас возникли проблемы:

1. Запустите Router Explorer для исследования вашего роутера
2. Проверьте логи в `/logs`
3. Убедитесь что веб-интерфейс роутера доступен
4. Сравните ваши HTTP запросы с примерами в документации

## ⚠️ Ограничения

- SSH обычно отключен на роутерах Odido
- Некоторые функции могут быть заблокированы провайдером
- API не документирован официально
- Может потребоваться адаптация под вашу версию прошивки

## 📄 Лицензия

MIT

---

**Удачи в автоматизации управления вашим роутером! 🎉**
