import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const indexHtml = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');

function extractInlineAppScript(html: string): string {
  const match = html.match(/<!-- Pure Logic & Interactive UI Script -->\s*<script>([\s\S]*?)<\/script>/);
  assert.ok(match, 'Could not locate inline app script inside index.html');
  return match[1];
}

function loadAppData() {
  const scriptBody = extractInlineAppScript(indexHtml);
  // Extract declarations up to "// App State" so we execute pure data & helpers in VM without DOM
  const splitIdx = scriptBody.indexOf('// App State');
  assert.ok(splitIdx > 0, 'Expected // App State marker in inline script');
  const pureCode = scriptBody
    .slice(scriptBody.indexOf('const USD_PER_STAR'), splitIdx)
    .trim();

  const ctx = vm.createContext({
    Number,
    Math,
    Set,
    Array,
    String,
    Object,
    encodeURIComponent,
  });
  vm.runInContext(
    `${pureCode}
    globalThis.__exported = {
      TG_CDN,
      I18N,
      GIFTS,
      BACKDROPS,
      FAQ_ITEMS,
      formatNumber,
      formatRarityPercent,
      estimateUsd,
      estimateTon,
      buildGiftOriginalUrl,
      buildModelPngUrl,
      buildModelsJsonUrl,
      buildPatternsJsonUrl,
      buildPatternPngUrl,
      filterAndSortGifts,
      sortModelsByRarity,
      toggleFavorite,
      validateStarsAmount,
      validateUsername
    };`,
    ctx
  );
  return ctx.__exported;
}

const app = loadAppData();

test('UA and EN translation dictionaries contain identical keys and non-empty values', () => {
  const uaKeys = Object.keys(app.I18N.ua).sort();
  const enKeys = Object.keys(app.I18N.en).sort();
  assert.deepEqual(uaKeys, enKeys);
  for (const key of uaKeys) {
    assert.ok(app.I18N.ua[key].trim().length > 0, `Empty UA value for ${key}`);
    assert.ok(app.I18N.en[key].trim().length > 0, `Empty EN value for ${key}`);
  }
});

test('all data-i18n attributes in index.html exist in both dictionaries', () => {
  const attrRegex = /data-i18n(?:-(?:html|aria|placeholder))?="([^"]+)"/g;
  let m: RegExpExecArray | null;
  const usedKeys = new Set<string>();
  while ((m = attrRegex.exec(indexHtml)) !== null) {
    usedKeys.add(m[1]);
  }
  assert.ok(usedKeys.size > 30, 'Expected substantial i18n coverage');
  for (const key of usedKeys) {
    assert.ok(key in app.I18N.ua, `Missing UA key for attribute: ${key}`);
    assert.ok(key in app.I18N.en, `Missing EN key for attribute: ${key}`);
  }
});

test('catalog embeds all 125 official Telegram gifts, 80 backdrops, and 4 FAQs', () => {
  assert.equal(app.GIFTS.length, 125);
  const validCategories = new Set(['iconic', 'seasonal', 'classic']);
  const ids = new Set<string>();
  const names = new Set<string>();
  for (const g of app.GIFTS) {
    assert.ok(typeof g.id === 'string' && g.id.length > 0);
    assert.ok(typeof g.name === 'string' && g.name.length > 0);
    assert.ok(validCategories.has(g.category), `Invalid category: ${g.category}`);
    assert.ok(!ids.has(g.id), `Duplicate id: ${g.id}`);
    assert.ok(!names.has(g.name), `Duplicate name: ${g.name}`);
    ids.add(g.id);
    names.add(g.name);
  }
  assert.ok(names.has('Plush Pepe'));
  assert.ok(names.has("Durov's Cap"));

  assert.equal(app.BACKDROPS.length, 80);
  const hexRegex = /^#[0-9a-fA-F]{6}$/;
  for (const bd of app.BACKDROPS) {
    assert.ok(typeof bd.name === 'string' && bd.name.length > 0);
    assert.ok(hexRegex.test(bd.center), `Invalid center hex: ${bd.center}`);
    assert.ok(hexRegex.test(bd.edge), `Invalid edge hex: ${bd.edge}`);
    assert.ok(hexRegex.test(bd.pattern), `Invalid pattern hex: ${bd.pattern}`);
  }

  assert.equal(app.FAQ_ITEMS.length, 4);
  for (const f of app.FAQ_ITEMS) {
    assert.ok(f.q.ua && f.q.en && f.a.ua && f.a.en);
  }
});

test('filtering, sorting, skin rarity sorting, and CDN URL builders work correctly', () => {
  assert.equal(app.filterAndSortGifts(app.GIFTS, { category: 'all' }).length, 125);
  const durov = app.filterAndSortGifts(app.GIFTS, { query: 'durov' });
  assert.equal(durov.length, 2);
  assert.deepEqual(
    [...durov.map((g: { name: string }) => g.name)].sort(),
    ["Durov's Cap", "Durov's Glasses"]
  );

  const iconic = app.filterAndSortGifts(app.GIFTS, { category: 'iconic' });
  const seasonal = app.filterAndSortGifts(app.GIFTS, { category: 'seasonal' });
  const classic = app.filterAndSortGifts(app.GIFTS, { category: 'classic' });
  assert.ok(iconic.length > 0 && seasonal.length > 0 && classic.length > 0);
  assert.equal(iconic.length + seasonal.length + classic.length, 125);

  const savedOnly = app.filterAndSortGifts(app.GIFTS, {
    category: 'saved',
    favorites: [durov[0].id],
  });
  assert.equal(savedOnly.length, 1);
  assert.equal(savedOnly[0].id, durov[0].id);

  const az = app.filterAndSortGifts(app.GIFTS, { sort: 'az' });
  const za = app.filterAndSortGifts(app.GIFTS, { sort: 'za' });
  assert.equal(az[0].name, za[za.length - 1].name);
  assert.ok(az[0].name.localeCompare(az[1].name) <= 0);

  const sortedModels = app.sortModelsByRarity([
    { name: 'Original', rarityPermille: 0 },
    { name: 'Common Skin', rarityPermille: 30 },
    { name: 'Ultra Rare', rarityPermille: 5 },
    { name: 'Alpha Rare', rarityPermille: 5 },
  ]);
  assert.deepEqual(
    sortedModels.map((m: { name: string }) => m.name),
    ['Alpha Rare', 'Ultra Rare', 'Common Skin']
  );

  assert.equal(app.formatRarityPercent(30), '3%');
  assert.equal(app.formatRarityPercent(5), '0.5%');
  assert.equal(app.formatRarityPercent(0), '');

  assert.equal(
    app.buildGiftOriginalUrl('5936013938331222567'),
    'https://cdn.changes.tg/gifts/originals/5936013938331222567/Original.png'
  );
  assert.equal(
    app.buildModelsJsonUrl("Durov's Cap"),
    "https://cdn.changes.tg/gifts/models/Durov's%20Cap/models.json"
  );
  assert.equal(
    app.buildModelPngUrl('Plush Pepe', 'Cozy Galaxy'),
    'https://cdn.changes.tg/gifts/models/Plush%20Pepe/png/Cozy%20Galaxy.png'
  );
  assert.equal(
    app.buildPatternsJsonUrl('Plush Pepe'),
    'https://cdn.changes.tg/gifts/patterns/Plush%20Pepe/patterns.json'
  );
  assert.equal(
    app.buildPatternPngUrl('Plush Pepe', 'Star'),
    'https://cdn.changes.tg/gifts/patterns/Plush%20Pepe/png/Star.png'
  );
});

test('currency conversion, favorites toggle, and validators work', () => {
  assert.equal(app.estimateUsd(1000), '15.00');
  assert.equal(app.estimateTon(1000), '2.78');

  const added = app.toggleFavorite([], '5936013938331222567');
  assert.equal(added.added, true);
  assert.deepEqual(added.list, ['5936013938331222567']);
  const removed = app.toggleFavorite(added.list, '5936013938331222567');
  assert.equal(removed.added, false);
  assert.deepEqual(removed.list, []);

  assert.equal(app.validateStarsAmount(1500), true);
  assert.equal(app.validateStarsAmount(10), false);
  assert.equal(app.validateStarsAmount(999999), false);

  assert.equal(app.validateUsername(''), true);
  assert.equal(app.validateUsername('@durov'), true);
  assert.equal(app.validateUsername('ton_collector_1'), true);
  assert.equal(app.validateUsername('@ab'), false);
  assert.equal(app.validateUsername('invalid name!'), false);
});
