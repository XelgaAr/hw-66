import { runScenario } from './scenario.mjs';

const button = document.getElementById('execute');
const notice = document.getElementById('notice');

button.addEventListener('click', async () => {
  button.disabled = true;
  let count = 0;
  try {
    await runScenario(fetch, row => {
      const section = document.getElementById('op-' + row.name);
      section.querySelector('[data-path]').textContent = row.path;
      if (row.body) section.querySelector('[data-body]').textContent = JSON.stringify(row.body, null, 2);
      section.querySelector('[data-status]').textContent = 'HTTP ' + row.status;
      section.querySelector('[data-result]').textContent = JSON.stringify(row.result, null, 2);
      notice.textContent = 'Выполнено операций: ' + (++count) + ' из 8.';
    });
    document.getElementById('source').textContent = 'Ответы текущего запуска';
    notice.textContent = 'Все 8 операций выполнены. Три временных документа удалены.';
  } catch (error) {
    notice.textContent = error.message;
    document.getElementById('source').textContent = 'Завершено операций: ' + count + ' из 8';
  } finally {
    button.disabled = false;
  }
});
