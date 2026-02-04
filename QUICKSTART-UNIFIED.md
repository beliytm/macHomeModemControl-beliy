# 🚀 Быстрый запуск - Unified WiFi TUI

## Что исправлено

✅ **TypeScript ошибка исправлена!**
```typescript
// Было:
options.headers['Content-Length'] = Buffer.byteLength(postData);

// Стало:
options.headers['Content-Length'] = Buffer.byteLength(postData).toString();
```

## Запуск за 3 шага

### 1. Установите зависимости
```bash
cd wifi-tui
npm install
```

### 2. Запустите приложение
```bash
npm run unified
```

### 3. Ответьте на вопросы
```
Enable router integration? (y/n): y
Router IP (default: 192.168.1.1): [Enter]
Router username (default: admin): [Enter]
Router password: ваш_пароль
```

## Готово! 🎉

Вы увидите единый интерфейс с:
- Списком WiFi устройств
- Информацией о выбранном устройстве  
- Панелью управления роутером
- Router API Explorer (клавиша R)

## Основные команды

### Управление устройствами
- `B` - Блокировать (локально)
- `U` - Разблокировать (локально)
- `Ctrl+B` - Блокировать на роутере
- `Ctrl+U` - Разблокировать на роутере

### Router Explorer
- `R` - Открыть Explorer
- Вводите команды:
  - `GET /` - Главная страница
  - `GET /status` - Статус роутера
  - `help` - Список путей

### Прочее
- `L` - Логи
- `H` - Помощь
- `Q` - Выход

## Без роутера

Если не нужна интеграция с роутером:

```
Enable router integration? (y/n): n
```

Получите только WiFi мониторинг без функций роутера.

## Отладка

### Роутер не подключается
1. Проверьте IP: `ping 192.168.1.1`
2. Проверьте логин/пароль через браузер
3. Нажмите `L` для просмотра логов
4. Нажмите `R` для Router Explorer

### Router Explorer не работает
1. Убедитесь что роутер включен
2. Попробуйте `GET /` для проверки связи
3. Смотрите логи (`L`)

### Устройства не видны
Запустите с sudo:
```bash
sudo npm run unified
```

## Альтернативные инструменты

### Только Router Explorer (без TUI)
```bash
npm run router:explore
```

Интерактивный терминальный инструмент для исследования API роутера.

### Старый интерфейс (без роутера)
```bash
npm run dev
```

Оригинальный TUI только для WiFi мониторинга.

## Что дальше?

📖 Читайте `README-UNIFIED.md` для подробной документации

🔧 Адаптируйте `src/modules/router/module.ts` под свой роутер

🔍 Используйте Router Explorer для поиска API endpoints

---

**Успешного использования! 🚀**
