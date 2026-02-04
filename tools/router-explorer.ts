import * as http from 'http';
import * as readline from 'readline';

/**
 * Интерактивный инструмент для исследования API роутера Odido
 * Используйте этот скрипт чтобы найти правильные эндпоинты для вашего роутера
 */

interface RouterExplorerConfig {
  ip: string;
  username: string;
  password: string;
}

class RouterExplorer {
  private config: RouterExplorerConfig;
  private cookies: string[] = [];

  constructor(config: RouterExplorerConfig) {
    this.config = config;
  }

  /**
   * Выполнить HTTP запрос
   */
  async request(
    method: 'GET' | 'POST',
    path: string,
    data?: any
  ): Promise<{ status: number; headers: any; body: string }> {
    return new Promise((resolve, reject) => {
      const auth = `${this.config.username}:${this.config.password}`;
      const authHeader = `Basic ${Buffer.from(auth).toString('base64')}`;

      const options = {
        hostname: this.config.ip,
        port: 80,
        path: path,
        method: method,
        timeout: 10000,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          'Authorization': authHeader,
          'Accept': '*/*'
        } as Record<string, string>
      };

      if (this.cookies.length > 0) {
        options.headers['Cookie'] = this.cookies.join('; ');
      }

      if (data) {
        const postData = typeof data === 'string' ? data : JSON.stringify(data);
        options.headers['Content-Type'] = 'application/json';
        options.headers['Content-Length'] = Buffer.byteLength(postData).toString();
      }

      const req = http.request(options, (res) => {
        let body = '';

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
            body: body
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

      if (data) {
        const postData = typeof data === 'string' ? data : JSON.stringify(data);
        req.write(postData);
      }

      req.end();
    });
  }

  /**
   * Тестирование базовых путей
   */
  async exploreCommonPaths(): Promise<void> {
    const commonPaths = [
      '/',
      '/index.html',
      '/status',
      '/info',
      '/api',
      '/api/status',
      '/api/devices',
      '/cgi-bin',
      '/cgi-bin/luci',
      '/admin',
      '/dashboard',
      '/wireless',
      '/network',
      '/firewall',
      '/system'
    ];

    console.log('\n=== Тестирование общих путей ===\n');

    for (const path of commonPaths) {
      try {
        const response = await this.request('GET', path);
        
        if (response.status === 200) {
          console.log(`✓ ${path} - OK`);
          console.log(`  Content-Type: ${response.headers['content-type']}`);
          console.log(`  Length: ${response.body.length} bytes`);
          
          // Показываем первые 200 символов
          const preview = response.body.substring(0, 200).replace(/\n/g, ' ');
          console.log(`  Preview: ${preview}...\n`);
        } else {
          console.log(`✗ ${path} - ${response.status}`);
        }
      } catch (error) {
        console.log(`✗ ${path} - Error: ${(error as Error).message}`);
      }
    }
  }

  /**
   * Анализ HTML страницы
   */
  analyzeHtml(html: string): void {
    console.log('\n=== Анализ HTML ===\n');

    // Ищем формы
    const forms = html.match(/<form[^>]*>/gi);
    if (forms) {
      console.log(`Найдено форм: ${forms.length}`);
      forms.forEach((form, i) => {
        const action = form.match(/action="([^"]*)"/i);
        const method = form.match(/method="([^"]*)"/i);
        console.log(`  Форма ${i + 1}:`);
        console.log(`    Action: ${action ? action[1] : 'не указано'}`);
        console.log(`    Method: ${method ? method[1] : 'GET'}`);
      });
    }

    // Ищем скрипты и API endpoints
    const scripts = html.match(/src="([^"]*)"/gi);
    if (scripts) {
      console.log(`\nНайдено скриптов: ${scripts.length}`);
    }

    // Ищем упоминания API
    const apiMentions = html.match(/(\/api\/[^\s"'<>]+)/gi);
    if (apiMentions) {
      console.log(`\nНайдено упоминаний API: ${apiMentions.length}`);
      const unique = [...new Set(apiMentions)];
      unique.slice(0, 10).forEach(api => {
        console.log(`  ${api}`);
      });
    }
  }

  /**
   * Интерактивный режим
   */
  async interactiveMode(): Promise<void> {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout
    });

    const question = (prompt: string): Promise<string> => {
      return new Promise((resolve) => {
        rl.question(prompt, (answer) => {
          resolve(answer);
        });
      });
    };

    console.log('\n=== Интерактивный режим исследования роутера ===');
    console.log('Команды:');
    console.log('  GET /path - Выполнить GET запрос');
    console.log('  POST /path {"key":"value"} - Выполнить POST запрос');
    console.log('  ANALYZE /path - Анализировать HTML страницу');
    console.log('  SCAN - Сканировать общие пути');
    console.log('  EXIT - Выход\n');

    while (true) {
      const input = await question('> ');
      const [command, ...args] = input.trim().split(' ');

      if (command.toUpperCase() === 'EXIT') {
        rl.close();
        break;
      }

      if (command.toUpperCase() === 'SCAN') {
        await this.exploreCommonPaths();
        continue;
      }

      if (command.toUpperCase() === 'GET') {
        const path = args[0] || '/';
        try {
          const response = await this.request('GET', path);
          console.log(`Status: ${response.status}`);
          console.log(`Headers:`, response.headers);
          console.log(`Body (${response.body.length} bytes):\n${response.body.substring(0, 500)}\n`);
        } catch (error) {
          console.log(`Error: ${(error as Error).message}`);
        }
        continue;
      }

      if (command.toUpperCase() === 'POST') {
        const path = args[0] || '/';
        const data = args.slice(1).join(' ');
        try {
          const jsonData = data ? JSON.parse(data) : {};
          const response = await this.request('POST', path, jsonData);
          console.log(`Status: ${response.status}`);
          console.log(`Body:\n${response.body.substring(0, 500)}\n`);
        } catch (error) {
          console.log(`Error: ${(error as Error).message}`);
        }
        continue;
      }

      if (command.toUpperCase() === 'ANALYZE') {
        const path = args[0] || '/';
        try {
          const response = await this.request('GET', path);
          if (response.status === 200) {
            this.analyzeHtml(response.body);
          } else {
            console.log(`Ошибка: статус ${response.status}`);
          }
        } catch (error) {
          console.log(`Error: ${(error as Error).message}`);
        }
        continue;
      }

      console.log('Неизвестная команда. Используйте GET, POST, ANALYZE, SCAN или EXIT');
    }
  }
}

/**
 * Запуск исследования
 */
async function main() {
  console.log('=== Router API Explorer ===\n');
  
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
  });

  const question = (prompt: string): Promise<string> => {
    return new Promise((resolve) => {
      rl.question(prompt, (answer) => {
        resolve(answer);
      });
    });
  };

  const ip = await question('IP роутера (192.168.1.1): ') || '192.168.1.1';
  const username = await question('Логин (admin): ') || 'admin';
  const password = await question('Пароль: ');

  rl.close();

  const explorer = new RouterExplorer({ ip, username, password });

  console.log('\nПодключение к роутеру...');
  
  try {
    const response = await explorer.request('GET', '/');
    console.log(`✓ Подключено! Статус: ${response.status}\n`);
    
    // Автоматическое сканирование
    await explorer.exploreCommonPaths();
    
    // Интерактивный режим
    await explorer.interactiveMode();
    
  } catch (error) {
    console.error('✗ Ошибка подключения:', (error as Error).message);
    console.error('Проверьте IP адрес, логин и пароль');
  }
}

if (require.main === module) {
  main().catch(console.error);
}

export { RouterExplorer };
