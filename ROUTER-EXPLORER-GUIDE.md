# Router API Explorer - Примеры и советы

## 🎯 Зачем нужен Router Explorer?

Router Explorer помогает вам:
1. **Найти правильные API endpoints** вашего роутера
2. **Протестировать запросы** перед написанием кода
3. **Изучить формат данных** которые возвращает роутер
4. **Отладить проблемы** с подключением к роутеру

## 🔍 Два способа использования

### 1. В составе Unified TUI (рекомендуется)
```bash
npm run unified
# Затем нажмите R в интерфейсе
```

**Преимущества:**
- Все в одном окне
- Видите WiFi устройства и роутер одновременно
- Можно быстро тестировать команды
- Интегрировано с логами

### 2. Отдельный инструмент
```bash
npm run router:explore
```

**Когда использовать:**
- Первичное исследование роутера
- Когда не нужен WiFi мониторинг
- Для подробного изучения API

## 📋 Примеры команд

### Базовое исследование

```bash
# 1. Проверка подключения
GET /

# 2. Проверка различных стандартных путей
GET /status
GET /info
GET /api
GET /cgi-bin/luci

# 3. Просмотр списка путей
help
```

### Поиск информации о устройствах

```bash
# OpenWrt/LuCI роутеры
GET /cgi-bin/luci/admin/status/overview
GET /cgi-bin/luci/admin/network/wireless

# Общие пути
GET /api/devices
GET /api/network/devices
GET /wireless/devices
GET /status/devices

# Альтернативные варианты
GET /devicelist
GET /network/clients
GET /dhcp/leases
```

### Поиск firewall/блокировки

```bash
# Стандартные пути
GET /api/firewall
GET /firewall
GET /cgi-bin/luci/admin/network/firewall

# MAC фильтрация
GET /api/firewall/macfilter
GET /wireless/macfilter
GET /security/macfilter

# Политики доступа
GET /api/access-control
GET /parental-control
```

### Управление роутером

```bash
# Статистика
GET /api/system/status
GET /api/router/info
GET /system

# Перезагрузка (осторожно!)
POST /api/system/reboot
POST /reboot
POST /cgi-bin/luci/admin/system/reboot
```

## 🎓 Методика исследования

### Шаг 1: Найдите главную страницу
```bash
GET /
```

**Что искать в ответе:**
- Ссылки на JavaScript файлы (могут содержать API endpoints)
- HTML формы (покажут куда отправляются данные)
- Упоминания API путей
- Названия фреймворков (LuCI, DD-WRT, Tomato, и т.д.)

### Шаг 2: Проверьте стандартные пути

```bash
GET /status
GET /api
GET /cgi-bin
```

Сохраните успешные ответы для анализа.

### Шаг 3: Используйте информацию из HTML

Если GET / вернул HTML, ищите:

```html
<!-- В HTML ищите такие паттерны: -->

<script src="/js/api.js">
  → Скачайте и изучите api.js

<form action="/apply.cgi" method="post">
  → Попробуйте GET /apply.cgi

fetch('/api/devices')
  → Попробуйте GET /api/devices

$.ajax({url: '/status.xml'})
  → Попробуйте GET /status.xml
```

### Шаг 4: Тестируйте POST запросы

```bash
# Сначала GET для понимания формата
GET /api/firewall

# Затем POST с данными
POST /api/firewall {"action":"block","mac":"AA:BB:CC:DD:EE:FF"}

# Или попробуйте другой формат
POST /api/firewall/block {"mac":"AA:BB:CC:DD:EE:FF"}
```

## 🔧 Примеры для популярных роутеров

### OpenWrt / LuCI

```bash
# Статус системы
GET /cgi-bin/luci/admin/status/overview

# WiFi устройства
GET /cgi-bin/luci/admin/network/wireless

# DHCP leases
GET /cgi-bin/luci/admin/network/dhcp

# Firewall
GET /cgi-bin/luci/admin/network/firewall

# Блокировка MAC (может отличаться!)
POST /cgi-bin/luci/admin/network/firewall/forwards {"mac":"..."}
```

### TP-Link

```bash
# Общий статус
GET /userRpm/StatusRpm.htm

# Список устройств
GET /userRpm/AssignedIpAddrListRpm.htm

# Wireless статистика
GET /userRpm/WlanStationRpm.htm

# MAC фильтрация
GET /userRpm/WlanMacFilterRpm.htm
POST /userRpm/WlanMacFilterRpm.htm [требуется анализ формата]
```

### ASUS

```bash
# API базовый путь
GET /api

# Системная информация
GET /api/system

# Клиенты
GET /api/clients

# Блокировка
POST /api/block_client {"mac":"AA:BB:CC:DD:EE:FF"}
```

### Netgear

```bash
# Attached devices
GET /DEV_device_info.htm

# Интернет статус
GET /RST_status.htm

# Блокировка доступа
POST /BAS_block.cgi
```

## 💡 Советы по поиску API

### 1. Анализируйте веб-интерфейс роутера

Откройте роутер в браузере и используйте DevTools:

```javascript
// В консоли браузера:
// 1. Откройте Network tab в DevTools
// 2. Выполните действие в веб-интерфейсе
// 3. Смотрите какие запросы отправляются

// Пример: нажмите "Block device" в веб-интерфейсе
// В Network tab увидите:
// POST http://192.168.1.1/api/firewall/block
// Request payload: {"mac":"AA:BB:CC:DD:EE:FF"}
```

### 2. Читайте документацию

Многие роутеры имеют API документацию:
- OpenWrt: https://openwrt.org/docs/guide-user/luci/luci.essentials
- DD-WRT: https://wiki.dd-wrt.com/
- Tomato: https://www.linksysinfo.org/

### 3. Используйте grep для поиска

```bash
# После GET / сохраните HTML
# Ищите API упоминания:
grep -i "api" response.html
grep -i "ajax" response.html
grep -i "fetch" response.html
```

### 4. Проверяйте стандартные порты

```bash
# HTTP
curl http://192.168.1.1/

# HTTPS
curl -k https://192.168.1.1/

# Альтернативные порты
curl http://192.168.1.1:8080/
curl http://192.168.1.1:81/
```

## 🐛 Отладка проблем

### Ошибка: Connection refused
```bash
# Проверьте доступность роутера
ping 192.168.1.1

# Проверьте правильный IP
ip route | grep default

# Попробуйте через браузер
curl -v http://192.168.1.1/
```

### Ошибка: 401 Unauthorized
```bash
# Проверьте учетные данные
# В браузере откройте роутер и проверьте логин/пароль

# Некоторые роутеры требуют особый формат
# Попробуйте в Router Explorer:
GET / 
# И смотрите заголовки ответа
```

### Ошибка: 404 Not Found
```bash
# Путь не существует
# Попробуйте другие варианты:
GET /api/devices
GET /devices
GET /cgi-bin/devices
GET /devicelist
```

### Пустой ответ
```bash
# Возможно нужна сессия/cookie
# Сначала:
GET /login

# Затем используйте полученные cookies:
GET /api/devices
```

## 📊 Интерпретация результатов

### HTML ответ
```html
<!DOCTYPE html>
<html>
<!-- Это веб-страница -->
```
→ Ищите JavaScript и формы для API endpoints

### JSON ответ
```json
{
  "status": "success",
  "devices": [...]
}
```
→ Отлично! Это REST API. Используйте эти endpoints.

### XML ответ
```xml
<?xml version="1.0"?>
<response>
  <devices>...</devices>
</response>
```
→ Некоторые роутеры используют XML. Парсите соответственно.

### Пустой/error ответ
```
Error 404
```
→ Попробуйте другие пути

## 📝 Документирование находок

Когда нашли рабочие endpoints, документируйте их:

```markdown
# Мой роутер: TP-Link Archer C7

## Рабочие endpoints:

### Получить список устройств
GET /userRpm/AssignedIpAddrListRpm.htm
Возвращает: HTML с таблицей устройств

### Заблокировать MAC
POST /userRpm/WlanMacFilterRpm.htm
Body: mac=AA:BB:CC:DD:EE:FF&action=add
Возвращает: HTML с подтверждением

### Статус роутера
GET /userRpm/StatusRpm.htm
Возвращает: HTML со статистикой
```

Затем обновите `src/modules/router/module.ts` соответственно!

## 🎯 Цель

Ваша цель - найти эти endpoints для вашего роутера:

1. ✅ Список подключенных устройств
2. ✅ Блокировка MAC-адреса
3. ✅ Разблокировка MAC-адреса
4. ✅ Статус роутера
5. ✅ Перезагрузка роутера

После этого адаптируйте `RouterModule` под ваш роутер!

## 🔗 Полезные ссылки

- [OpenWrt Docs](https://openwrt.org/docs/start)
- [DD-WRT Wiki](https://wiki.dd-wrt.com/)
- [Tomato Firmware](https://www.linksysinfo.org/)
- [ASUS API (community)](https://github.com/asuswrt-merlin/asuswrt-merlin.ng)

---

**Удачного исследования! 🔍**
