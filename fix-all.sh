#!/bin/bash

# WiFi-TUI TypeScript Fix Script
# Исправляет все ошибки компиляции в src/modules/router/module.ts

FILE="src/modules/router/module.ts"

echo "🔧 Fixing TypeScript errors in $FILE..."

# Проверка существования файла
if [ ! -f "$FILE" ]; then
    echo "❌ Error: File $FILE not found!"
    echo "Run this script from wifi-tui project root directory"
    exit 1
fi

# Backup
cp "$FILE" "${FILE}.backup"
echo "✅ Backup created: ${FILE}.backup"

# Fix 1: private -> protected (line 23)
sed -i.tmp 's/  private config: RouterConfig;/  protected config: RouterConfig;/' "$FILE"
echo "✅ Fix 1: Changed 'private config' to 'protected config'"

# Fix 2: http.RequestOptions -> https.RequestOptions (line 90)
sed -i.tmp 's/const options: http.RequestOptions = {/const options: https.RequestOptions = {/' "$FILE"
echo "✅ Fix 2: Changed type to https.RequestOptions"

# Fix 3: Add type assertions for dynamic headers (lines 105, 110, 111)
sed -i.tmp "s/options.headers\['Cookie'\]/(options.headers as Record<string, string>)['Cookie']/" "$FILE"
sed -i.tmp "s/options.headers\['Content-Type'\]/(options.headers as Record<string, string>)['Content-Type']/" "$FILE"
sed -i.tmp "s/options.headers\['Content-Length'\]/(options.headers as Record<string, string>)['Content-Length']/" "$FILE"
echo "✅ Fix 3: Added type assertions for dynamic headers"

# Cleanup temp files
rm -f "${FILE}.tmp"

echo ""
echo "🎉 All fixes applied successfully!"
echo ""
echo "Now run: npm run unified"
echo ""
echo "If something goes wrong, restore backup:"
echo "  cp ${FILE}.backup $FILE"
