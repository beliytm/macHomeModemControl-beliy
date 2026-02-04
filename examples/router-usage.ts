import { RouterModule } from './modules/router/module';

/**
 * Пример использования RouterModule для управления роутером Odido
 */
async function routerExample() {
  // Создаем экземпляр модуля с конфигурацией вашего роутера
  const router = new RouterModule({
    ip: '192.168.1.1',       // IP вашего роутера
    username: 'admin',        // Логин (обычно на задней панели)
    password: 'your_password', // Пароль роутера
    timeout: 5000,
    useHttps: false          // Обычно роутеры используют HTTP
  });

  try {
    // Инициализация и подключение
    console.log('Подключение к роутеру...');
    await router.initialize();
    
    if (router.isConnected()) {
      console.log('✓ Подключено к роутеру');
      
      // Получение статистики
      const stats = router.getStats();
      console.log('Статистика роутера:', stats);
      
      // Блокировка устройства по MAC адресу
      const deviceMac = '00:11:22:33:44:55';
      console.log(`\nБлокировка устройства ${deviceMac}...`);
      await router.blockDeviceOnRouter(deviceMac);
      console.log('✓ Устройство заблокировано');
      
      // Ожидание 5 секунд
      await new Promise(resolve => setTimeout(resolve, 5000));
      
      // Разблокировка устройства
      console.log(`\nРазблокировка устройства ${deviceMac}...`);
      await router.unblockDeviceOnRouter(deviceMac);
      console.log('✓ Устройство разблокировано');
      
      // Выполнение произвольного запроса
      console.log('\nВыполнение произвольного запроса...');
      const customData = await router.executeCustomRequest('GET', '/status');
      console.log('Данные от роутера:', customData.substring(0, 200) + '...');
      
      // ОСТОРОЖНО: Перезагрузка роутера!
      // await router.reboot();
      // console.log('Роутер перезагружается...');
      
    } else {
      console.log('✗ Не удалось подключиться к роутеру');
    }
    
  } catch (error) {
    console.error('Ошибка:', (error as Error).message);
  } finally {
    // Очистка и отключение
    router.cleanup();
    console.log('\n✓ Отключено от роутера');
  }
}

/**
 * Пример интеграции с существующим WiFi TUI приложением
 */
async function integrateWithWifiTUI() {
  const { app } = await import('./main');
  const { RouterModule } = await import('./modules/router/module');
  const { registry } = await import('./core/registry');
  
  // Создаем и регистрируем RouterModule
  const routerModule = new RouterModule({
    ip: '192.168.1.1',
    username: 'admin',
    password: 'your_password'
  });
  
  registry.register(routerModule);
  await routerModule.initialize();
  
  console.log('RouterModule интегрирован в WiFi TUI');
  console.log('Статус роутера:', routerModule.getStats());
}

// Запуск примера
if (require.main === module) {
  routerExample().catch(console.error);
}

export { routerExample, integrateWithWifiTUI };
