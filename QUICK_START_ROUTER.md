# 🎯 Быстрая инструкция: Управление роутером Odido

## Что было добавлено

В ваш проект WiFi TUI был добавлен **RouterModule** - модуль для программного управления роутером через HTTP API.

## 📁 Новые файлы

```
wifi-tui/
├── src/modules/router/module.ts     ← Основной модуль
├── examples/router-usage.ts         ← Примеры использования
├── tools/router-explorer.ts         ← Инструмент для поиска API
├── docs/ROUTER_MODULE.md            ← Полная документация
└── ROUTER_GUIDE.md                  ← Подробное руководство
```

## 🚀 Как использовать

### Вариант 1: Исследуйте API вашего роутера

```bash
npm run router:explore
```

Введите данные роутера и исследуйте доступные эндпоинты.

### Вариант 2: Используйте готовый код

```typescript
import { RouterModule } from './modules/router/module';

const router = new RouterModule({
  ip: '192.168.1.1',
  username: 'admin',
  password: 'ваш_пароль'
});

await router.initialize();

// Заблокировать устройство
await router.blockDeviceOnRouter('AA:BB:CC:DD:EE:FF');

// Разблокировать
await router.unblockDeviceOnRouter('AA:BB:CC:DD:EE:FF');

// Перезагрузить роутер
await router.reboot();
```

### Вариант 3: Запустите пример

```bash
npm run router:example
```

## ⚙️ Адаптация под ваш роутер

**ВАЖНО:** Роутеры Odido имеют разные версии прошивки. Вам нужно найти правильные API эндпоинты:

1. Откройте http://192.168.1.1 в браузере
2. Нажмите F12 (Developer Tools)
3. Вкладка Network
4. Выполните действие (блокировка устройства)
5. Посмотрите какой запрос отправился
6. Измените код в `src/modules/router/module.ts`

### Пример изменения:

Найдите в коде:
```typescript
async blockDeviceOnRouter(macAddress: string): Promise<void> {
  await this.request('POST', '/api/firewall/block', {
    mac: macAddress,
    action: 'block'
  });
}
```

Замените на то, что нашли в Developer Tools:
```typescript
async blockDeviceOnRouter(macAddress: string): Promise<void> {
  await this.request('POST', '/ваш/путь', {
    // ваши параметры
  });
}
```

## 🔐 Безопасность

Создайте `.env` файл:
```env
ROUTER_IP=192.168.1.1
ROUTER_USERNAME=admin
ROUTER_PASSWORD=ваш_пароль
```

И используйте:
```typescript
const router = new RouterModule({
  ip: process.env.ROUTER_IP || '192.168.1.1',
  username: process.env.ROUTER_USERNAME || 'admin',
  password: process.env.ROUTER_PASSWORD || ''
});
```

## 📖 Дополнительная информация

- **Полная документация**: `docs/ROUTER_MODULE.md`
- **Подробное руководство**: `ROUTER_GUIDE.md`
- **Примеры**: `examples/router-usage.ts`

## ✅ Что работает

- ✅ Авторизация на роутере
- ✅ HTTP/HTTPS запросы
- ✅ Управление сессией и cookies
- ✅ Базовая структура для блокировки устройств
- ✅ Перезагрузка роутера
- ✅ Получение статистики
- ✅ Произвольные запросы к API

## ⚠️ Что нужно настроить

- ⚠️ Эндпоинты для блокировки (зависят от вашей версии прошивки)
- ⚠️ Парсинг статистики (зависит от формата данных)
- ⚠️ Пароль (укажите свой)

## 🎓 Следующие шаги

1. Запустите router-explorer для изучения API
2. Найдите правильные эндпоинты в Developer Tools
3. Обновите методы в `src/modules/router/module.ts`
4. Протестируйте на безопасных операциях (НЕ reboot!)
5. Интегрируйте в ваше приложение

## ❓ Вопросы?

- Читайте `ROUTER_GUIDE.md` для подробностей
- Используйте router-explorer для исследования
- Проверяйте логи в `/logs`

**Удачи! 🚀**
