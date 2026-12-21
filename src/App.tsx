import { useEffect, useState } from 'react';

const ADMIN_TELEGRAM_ID = 7949825228;

interface SavedState {
  stars: number;
  gifts: string[];
}

const GIFTS = ['🧸 Ведмедик', '🌹 Троянда', '💎 Кристал', '🚀 Ракета'];

export default function App() {
  const tg = (window as any)?.Telegram?.WebApp;
  const tgUser = tg?.initDataUnsafe?.user;
  const userId = tgUser?.id ? String(tgUser.id) : 'guest';
  const isAdmin = tgUser?.id === ADMIN_TELEGRAM_ID;
  const storageKey = `starvault_v1_${userId}`;

  const [state, setState] = useState<SavedState>(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          stars: typeof parsed.stars === 'number' ? parsed.stars : isAdmin ? 1000 : 0,
          gifts: Array.isArray(parsed.gifts) ? parsed.gifts : [],
        };
      }
    } catch {}
    return { stars: isAdmin ? 1000 : 0, gifts: [] };
  });

  useEffect(() => {
    tg?.ready?.();
    tg?.expand?.();
  }, [tg]);

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(state));
    } catch {}
  }, [state, storageKey]);

  const buyGift = (gift: string, price: number) => {
    if (state.stars < price) return;
    setState((prev) => ({
      stars: prev.stars - price,
      gifts: [...prev.gifts, gift],
    }));
  };

  return (
    <div style={{ padding: 16, fontFamily: 'sans-serif' }}>
      <h2>StarVault Gifts</h2>
      <p>ID: {userId} {isAdmin ? '(Admin)' : ''}</p>
      <p>Баланс: <strong>{state.stars} ⭐</strong></p>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
        {GIFTS.map((gift, idx) => {
          const price = (idx + 1) * 100;
          return (
            <button
              key={gift}
              onClick={() => buyGift(gift, price)}
              disabled={state.stars < price}
              style={{ padding: 10, textAlign: 'left' }}
            >
              {gift} — {price} ⭐
            </button>
          );
        })}
      </div>

      <h3>Інвентар</h3>
      {state.gifts.length === 0 ? (
        <p>Поки порожньо</p>
      ) : (
        <ul>
          {state.gifts.map((g, i) => (
            <li key={`${g}-${i}`}>{g}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
