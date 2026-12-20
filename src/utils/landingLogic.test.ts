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
      GIFT_SKINS,
      SIM_USERNAMES,
      formatNumber,
      formatRarityPercent,
      computeGiftPrice,
      computeSkinMultiplier,
      computeSkinnedPrice,
      buildItemImageUrl,
      hexLuminance,
      liftHexColor,
      buildBackdropStyle,
      getCaseCrestSvg,
      pickRandomSkinForGift,
      buildFeaturedSkinEditions,
      updateOnlineCount,
      rollCaseDrop,
      rollCaseDropWithSkin,
      generateSimulatedLiveDrop,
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

test('random Telegram skins, bonus multipliers, editions, online drift, and live drops work', () => {
  // Real skins map covers all 125 gifts
  const skinGiftIds = Object.keys(app.GIFT_SKINS);
  assert.equal(skinGiftIds.length, 125);
  const totalSkins = skinGiftIds.reduce((sum, id) => sum + app.GIFT_SKINS[id].length, 0);
  assert.ok(totalSkins >= 1200, `Expected 1200+ real skins, got ${totalSkins}`);

  // Bonus multiplier tiers
  assert.equal(app.computeSkinMultiplier(0), 1);
  assert.equal(app.computeSkinMultiplier(3), 1.5);
  assert.equal(app.computeSkinMultiplier(8), 1.3);
  assert.equal(app.computeSkinMultiplier(15), 1.15);
  assert.equal(app.computeSkinMultiplier(30), 1);
  assert.equal(app.computeSkinnedPrice(1000, 3), 1500);
  assert.equal(app.computeSkinnedPrice(1000, 10), 1300);

  // Random skin pick & enriched case drop
  const pepe = app.GIFTS.find((g: { name: string }) => g.name === 'Plush Pepe');
  const skin = app.pickRandomSkinForGift(pepe.id, () => 0.1);
  assert.ok(skin.model && skin.model !== 'Original');
  assert.ok(skin.backdropIdx >= 0 && skin.backdropIdx < 80);

  const skinnedDrop = app.rollCaseDropWithSkin(app.CASES[48], () => 0.25);
  assert.ok(skinnedDrop.model && skinnedDrop.model !== 'Original');
  assert.ok(skinnedDrop.price >= skinnedDrop.basePrice);
  assert.ok(
    app.buildItemImageUrl(skinnedDrop).includes('/models/' + encodeURIComponent(skinnedDrop.name) + '/png/')
  );
  assert.ok(
    app.buildItemImageUrl({ giftId: pepe.id, name: pepe.name, model: 'Original' }).includes('/originals/')
  );

  // Roulette strip preserves winner skin & gives random skins to neighbors
  const strip = app.buildRouletteStrip(app.CASES[0], skinnedDrop, 46, 36, () => 0.35);
  assert.equal(strip[36].model, skinnedDrop.model);
  assert.ok(strip[0].model && strip[0].model.length > 0);

  // Featured collectible skin editions for Market
  const editions = app.buildFeaturedSkinEditions(app.GIFTS, app.GIFT_SKINS);
  assert.ok(editions.length >= 240, `Expected 240+ collectible editions, got ${editions.length}`);

  // Online counter stays clamped inside realistic bounds
  assert.equal(app.updateOnlineCount(960, () => 0), 960);
  assert.equal(app.updateOnlineCount(1980, () => 0.999), 1980);
  const nextOnline = app.updateOnlineCount(1340, () => 0.75);
  assert.ok(nextOnline >= 960 && nextOnline <= 1980);

  // Simulated live drop generator
  const simDrop = app.generateSimulatedLiveDrop(app.CASES, () => 0.5);
  assert.equal(simDrop.isSelf, false);
  assert.ok(simDrop.user && simDrop.user.startsWith('@'));
  assert.ok(app.CASES.some((c: { id: string }) => c.id === simDrop.caseId));
  assert.ok(simDrop.model && simDrop.model !== 'Original');
});

test('all 50 cases have unique hero artwork, unique backdrops, lifted dark gradients, and StarVault branding', () => {
  const heroIds = new Set<string>();
  const heroUrls = new Set<string>();
  const bdIdxs = new Set<number>();
  for (const c of app.CASES) {
    assert.ok(c.artwork, `Missing artwork on case ${c.id}`);
    assert.ok(!heroIds.has(c.artwork.heroGiftId), `Duplicate hero gift ${c.artwork.heroGiftId} on ${c.id}`);
    assert.ok(!heroUrls.has(c.artwork.heroUrl), `Duplicate hero URL ${c.artwork.heroUrl} on ${c.id}`);
    assert.ok(!bdIdxs.has(c.artwork.backdropIdx), `Duplicate backdrop ${c.artwork.backdropIdx} on ${c.id}`);
    heroIds.add(c.artwork.heroGiftId);
    heroUrls.add(c.artwork.heroUrl);
    bdIdxs.add(c.artwork.backdropIdx);
    assert.ok(c.artwork.heroUrl.includes('/models/') || c.artwork.heroUrl.includes('/originals/'));
    assert.ok(c.artwork.leftUrl && c.artwork.rightUrl);
  }
  assert.equal(heroIds.size, 50);
  assert.equal(heroUrls.size, 50);
  assert.equal(bdIdxs.size, 50);

  // Dark backdrop (Black, idx 0) is lifted to remain clearly luminous
  const darkHex = app.BACKDROPS[0].center;
  const liftedHex = app.liftHexColor(darkHex, 0.34, '#38bdf8');
  assert.ok(app.hexLuminance(liftedHex) > app.hexLuminance(darkHex));
  for (const v of ['case', 'card', 'chip', 'studio', 'roulette', 'swatch']) {
    const css = app.buildBackdropStyle(0, v);
    assert.ok(css.startsWith('radial-gradient('), `Unexpected gradient for ${v}: ${css}`);
  }
  for (let i = 0; i < 6; i++) {
    assert.ok(app.getCaseCrestSvg(i, '#fff').includes('<svg'));
  }

  // StarVault naming replaces "50 кейсів" / "50 Cases" labels
  for (const lang of ['ua', 'en'] as const) {
    assert.ok(app.I18N[lang]['meta.title'].includes('StarVault'));
    assert.ok(app.I18N[lang]['hero.title'].includes('StarVault'));
    assert.ok(!/50\s+(кейсів|cases)/i.test(app.I18N[lang]['meta.title']));
    assert.ok(!/50\s+(кейсів|cases)/i.test(app.I18N[lang]['hero.title']));
    assert.ok(!/50\s+(кейсів|cases)/i.test(app.I18N[lang]['cases.heading']));
    assert.ok(!/\(50\)/.test(app.I18N[lang]['tier.all']));
  }
});

