/**
 * StarVault — Ready-to-run Telegram Mini App Bot launcher (zero external dependencies).
 *
 * Setup:
 *   1. Open @BotFather in Telegram -> /newbot -> copy your BOT TOKEN.
 *   2. Run:
 *        TELEGRAM_BOT_TOKEN="123456:ABC..." \
 *        WEBAPP_URL="https://ais-pre-4j4vnzife235tb5aldg62b-346123211858.europe-west1.run.app" \
 *        node bot.mjs
 *   3. Send /start to your new bot in Telegram and tap "Відкрити StarVault".
 */

const BOT_TOKEN = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
const WEBAPP_URL = (
  process.env.WEBAPP_URL ||
  'https://ais-pre-4j4vnzife235tb5aldg62b-346123211858.europe-west1.run.app'
).trim();

if (!BOT_TOKEN) {
  console.error('Error: Set TELEGRAM_BOT_TOKEN env var from @BotFather before starting bot.mjs');
  process.exit(1);
}

if (!/^https:\/\//i.test(WEBAPP_URL)) {
  console.error('Error: WEBAPP_URL must start with https:// for Telegram Mini Apps.');
  process.exit(1);
}

const API_BASE = `https://api.telegram.org/bot${BOT_TOKEN}`;

async function tgCall(method, payload = {}) {
  const res = await fetch(`${API_BASE}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!data.ok) {
    throw new Error(`Telegram API ${method} failed: ${data.description || res.statusText}`);
  }
  return data.result;
}

async function setupBot() {
  const me = await tgCall('getMe');
  await tgCall('setMyCommands', {
    commands: [
      { command: 'start', description: 'Відкрити StarVault Mini App' },
      { command: 'help', description: 'Як грати у StarVault' },
    ],
  });
  await tgCall('setChatMenuButton', {
    menu_button: {
      type: 'web_app',
      text: 'StarVault',
      web_app: { url: WEBAPP_URL },
    },
  });
  console.log(`StarVault bot ready: https://t.me/${me.username} (@${me.username})`);
  console.log(`Mini App URL: ${WEBAPP_URL}`);
}

async function handleUpdate(update) {
  const msg = update.message;
  if (!msg || !msg.chat || typeof msg.text !== 'string') return;
  const chatId = msg.chat.id;
  const cmd = msg.text.trim().split(/\s+/)[0].toLowerCase();

  if (cmd === '/start') {
    await tgCall('sendMessage', {
      chat_id: chatId,
      text:
        '🎁 Ласкаво просимо до StarVault!\n\n' +
        '• 50 унікальних кейсів і 125 Telegram Gifts\n' +
        '• 1,236 реальних скінів, фонів та символів\n' +
        '• Рулетка, апгрейд 2×, інвентар та профіль\n' +
        '• Заробіток Stars у грі «Точки на час»\n\n' +
        'Натисни кнопку нижче, щоб запустити Mini App:',
      reply_markup: {
        inline_keyboard: [
          [{ text: '🚀 Відкрити StarVault', web_app: { url: WEBAPP_URL } }],
        ],
      },
    });
  } else if (cmd === '/help') {
    await tgCall('sendMessage', {
      chat_id: chatId,
      text:
        'Натисни кнопку «StarVault» у меню чату або команду /start.\n' +
        'Захищено. Працює просто всередині Telegram.',
      reply_markup: {
        inline_keyboard: [
          [{ text: '🎁 Грати зараз', web_app: { url: WEBAPP_URL } }],
        ],
      },
    });
  }
}

async function runPolling() {
  await setupBot();
  let offset = 0;
  for (;;) {
    try {
      const updates = await tgCall('getUpdates', {
        offset,
        timeout: 25,
        allowed_updates: ['message'],
      });
      for (const update of updates) {
        offset = update.update_id + 1;
        await handleUpdate(update);
      }
    } catch (err) {
      console.error('Polling error:', err.message);
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
}

runPolling().catch((err) => {
  console.error(err);
  process.exit(1);
});
