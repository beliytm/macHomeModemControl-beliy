# Инструкция по установке и запуску

## Проблема: "Could not read package.json"

Эта ошибка означает, что вы находитесь не в той директории или архив распаковался некорректно.

## Решение

### Шаг 1: Проверьте содержимое папки

```bash
cd ~/Downloads/wifi-tui
ls -la
```

Вы должны увидеть файл `package.json`. Если его нет:

### Шаг 2: Правильная распаковка архива

```bash
cd ~/Downloads
unzip wifi-tui-fixed-v2.zip
cd wifi-tui-fixed
ls -la
```

Теперь должен появиться `package.json`.

### Шаг 3: Установка зависимостей

```bash
npm install
```

### Шаг 4: Запуск диагностического скрипта

Из корня проекта (там где package.json):

```bash
npx ts-node router-diagnostic.ts
```

Или если нужен основной проект:

```bash
npm run unified
```

## Быстрая установка (одной командой)

```bash
cd ~/Downloads && \
unzip -o wifi-tui-fixed-v2.zip && \
cd wifi-tui-fixed && \
npm install && \
echo "✓ Готово! Теперь можете запустить: npm run unified"
```

## Доступные команды после установки

```bash
npm run unified          # Запуск основного приложения
npm run dev              # Запуск в режиме разработки
npm run simple           # Упрощенная версия
npx ts-node router-diagnostic.ts  # Диагностика роутера
```

## Если всё ещё не работает

Проверьте структуру папок:

```bash
cd ~/Downloads
find . -name "package.json" -type f
```

Это покажет, где именно находится package.json. Затем перейдите в ту директорию:

```bash
cd /путь/к/директории/с/package.json
npm install
```

## Требования

- Node.js 18+ (проверить: `node --version`)
- npm 9+ (проверить: `npm --version`)

Если Node.js не установлен:
```bash
# macOS
brew install node

# или скачайте с https://nodejs.org/
```
