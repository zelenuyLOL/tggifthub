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
      RARITY_META,
      GIFTS,
      BACKDROPS,
      CASES,
      formatNumber,
      formatRarityPercent,
      computeGiftPrice,
      rollCaseDrop,
      buildRouletteStrip,
      computeUpgradeChance,
      rollUpgradeOutcome,
      findNearestUpgradeTarget,
      computeInventoryValue,
      sanitizeBalanceInput,
      filterAndSortCases,
      filterAndSortGifts,
      sortModelsByRarity,
      buildGiftOriginalUrl,
      buildModelPngUrl,
      buildModelsJsonUrl,
      buildPatternsJsonUrl,
      buildPatternPngUrl,
      toggleFavorite,
      validateStarsAmount,
      validateUsername
    };`,
    ctx
  );
  return ctx.__exported;
}

const app = loadAppData();

test('UA and EN translation dictionaries have identical keys and non-empty values', () => {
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
  assert.ok(usedKeys.size > 40, `Expected substantial i18n coverage, got ${usedKeys.size}`);
  for (const key of usedKeys) {
    assert.ok(key in app.I18N.ua, `Missing UA key for attribute: ${key}`);
    assert.ok(key in app.I18N.en, `Missing EN key for attribute: ${key}`);
  }
});

test('embeds all 125 official Telegram gifts with prices/rarity and 80 backdrops', () => {
  assert.equal(app.GIFTS.length, 125);
  assert.equal(app.BACKDROPS.length, 80);
  const validRarities = new Set(['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic']);
  const ids = new Set<string>();
  for (const g of app.GIFTS) {
    assert.ok(!ids.has(g.id), `Duplicate gift id: ${g.id}`);
    ids.add(g.id);
    assert.ok(g.price >= 100, `Expected valid price for ${g.name}, got ${g.price}`);
    assert.ok(validRarities.has(g.rarity), `Invalid rarity for ${g.name}: ${g.rarity}`);
  }
  const pepe = app.GIFTS.find((g: { name: string }) => g.name === 'Plush Pepe');
  assert.equal(pepe.price, 42000);
  assert.equal(pepe.rarity, 'mythic');
});

test('contains exactly 50 unique cases across 5 balanced tiers with valid drop pools', () => {
  assert.equal(app.CASES.length, 50);
  const ids = new Set<string>();
  const namesUa = new Set<string>();
  const tierCounts: Record<string, number> = {};
  for (const c of app.CASES) {
    assert.ok(!ids.has(c.id), `Duplicate case id: ${c.id}`);
    assert.ok(!namesUa.has(c.name.ua), `Duplicate case UA name: ${c.name.ua}`);
    ids.add(c.id);
    namesUa.add(c.name.ua);
    tierCounts[c.tier] = (tierCounts[c.tier] || 0) + 1;
    assert.ok(c.price >= 100, `Invalid price on ${c.id}`);
    assert.ok(c.pool.length >= 6, `Case ${c.id} pool too small: ${c.pool.length}`);
    const chanceSum = c.pool.reduce((s: number, it: { chance: number }) => s + it.chance, 0);
    assert.ok(chanceSum > 95 && chanceSum < 105, `Case ${c.id} chance sum off: ${chanceSum}`);
  }
  assert.deepEqual(tierCounts, {
    starter: 10,
    classic: 10,
    themed: 10,
    rare: 10,
    legendary: 10,
  });

  // Verify Pepe All-In case contains Plush Pepe
  const pepeCase = app.CASES.find((c: { id: string }) => c.id === 'c49');
  assert.ok(pepeCase.pool.some((it: { name: string }) => it.name === 'Plush Pepe'));
});

test('roulette RNG, upgrade chance/angle math, balance sanitizer, and filters work', () => {
  const sampleCase = app.CASES[0];
  const lowDrop = app.rollCaseDrop(sampleCase, () => 0.001);
  assert.equal(lowDrop.giftId, sampleCase.pool[0].giftId);
  const highDrop = app.rollCaseDrop(sampleCase, () => 0.9999);
  assert.equal(highDrop.giftId, sampleCase.pool[sampleCase.pool.length - 1].giftId);

  const strip = app.buildRouletteStrip(sampleCase, highDrop, 46, 36, () => 0.25);
  assert.equal(strip.length, 46);
  assert.equal(strip[36].giftId, highDrop.giftId);

  // Upgrade chance math (2x -> 48%, clamps [5, 85], 0 when invalid)
  assert.equal(app.computeUpgradeChance(1000, 2000), 48);
  assert.equal(app.computeUpgradeChance(1000, 1000), 0);
  assert.equal(app.computeUpgradeChance(1000, 500), 0);
  assert.equal(app.computeUpgradeChance(100, 50000), 5);
  assert.equal(app.computeUpgradeChance(1000, 1050), 85);

  // Upgrade wheel outcome lands strictly inside WIN or LOSE sector
  const winOut = app.rollUpgradeOutcome(48, () => 0.2);
  assert.equal(winOut.won, true);
  assert.ok(winOut.sectorAngle >= 0 && winOut.sectorAngle < (48 / 100) * 360);
  const loseOut = app.rollUpgradeOutcome(48, () => 0.85);
  assert.equal(loseOut.won, false);
  assert.ok(loseOut.sectorAngle >= (48 / 100) * 360 && loseOut.sectorAngle < 360);

  // Target suggestion
  const target = app.findNearestUpgradeTarget(app.GIFTS, 1000, 2);
  assert.ok(target && target.price > 1050);

  // Inventory value & balance input validation
  assert.equal(app.computeInventoryValue([{ price: 300 }, { price: 1200 }]), 1500);
  assert.equal(app.sanitizeBalanceInput('50000'), 50000);
  assert.equal(app.sanitizeBalanceInput('0'), 0);
  assert.equal(app.sanitizeBalanceInput('-10'), null);
  assert.equal(app.sanitizeBalanceInput('999999999'), null);

  // Case filtering & sorting
  assert.equal(app.filterAndSortCases(app.CASES, { tier: 'legendary' }).length, 10);
  const pepeMatches = app.filterAndSortCases(app.CASES, { query: 'пепе' });
  assert.ok(pepeMatches.length >= 1);
  const sortedDesc = app.filterAndSortCases(app.CASES, { sort: 'price_desc' });
  assert.ok(sortedDesc[0].price >= sortedDesc[sortedDesc.length - 1].price);

  // Gift filter & CDN URLs
  const durov = app.filterAndSortGifts(app.GIFTS, { query: 'durov' });
  assert.equal(durov.length, 2);
  assert.equal(
    app.buildModelsJsonUrl("Durov's Cap"),
    "https://cdn.changes.tg/gifts/models/Durov's%20Cap/models.json"
  );
  assert.equal(app.formatRarityPercent(5), '0.5%');
});
