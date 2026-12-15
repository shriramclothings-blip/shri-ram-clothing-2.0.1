/**
 * Automated Verification Suite — Shri Ram Clothings Enterprise Fashion Upgrade
 * Uses Node built-in assert against ColourCompatibilityService, ProductRelationshipService,
 * OutfitCombinationService, ProductRecommendationService, CustomerPreferenceService,
 * and HomepageContentService.
 */

const assert = require('assert');
const path = require('path');
require(path.join(__dirname, '../node_modules/dotenv')).config({ path: path.join(__dirname, '../.env') });

const Colour = require('../services/ColourCompatibilityService');
const Rel = require('../services/ProductRelationshipService');
const Outfit = require('../services/OutfitCombinationService');
const Rec = require('../services/ProductRecommendationService');
const Pref = require('../services/CustomerPreferenceService');
const Cms = require('../services/HomepageContentService');

async function run() {
  console.log('1. Testing Colour Theory & Compatibility Math...');
  const navyShirt = { id: 101, title: 'Navy Blue Formal Shirt', category_slug: 'formal-shirts', style: 'Formal' };
  const beigeTrouser = { id: 102, title: 'Beige Formal Trousers', category_slug: 'formal-trousers', style: 'Formal' };
  const orangeTee = { id: 103, title: 'Orange Casual Tee', category_slug: 't-shirts', hex_colour: '#EA580C', primary_colour: 'Orange' };
  const blueJeans = { id: 104, title: 'Royal Blue Denim Jeans', category_slug: 'jeans', hex_colour: '#2563EB', primary_colour: 'Royal Blue' };
  const kurta = { id: 105, title: 'Cream Festive Kurta', category_slug: 'men-kurta-sets', style: 'Traditional' };
  const pajama = { id: 106, title: 'White Cotton Pajama', category_slug: 'trousers', style: 'Traditional' };

  const navyAttrs = Colour.inferProductAttributes(navyShirt);
  assert.strictEqual(navyAttrs.primary_colour, 'Navy Blue');
  assert.strictEqual(navyAttrs.colour_temperature, 'cool');

  const navyBeige = Colour.scorePair(navyShirt, beigeTrouser, { categoryScore: 98 });
  assert(navyBeige.score >= 88, `Expected Navy+Beige >= 88, got ${navyBeige.score}`);
  assert(navyBeige.score <= 100, 'Score must be <= 100');

  const compScore = Colour.scoreColourHarmony(
    Colour.inferProductAttributes(orangeTee),
    Colour.inferProductAttributes(blueJeans)
  );
  assert(compScore.score >= 80, `Expected complementary score >= 80, got ${compScore.score}`);

  console.log('2. Testing Cross-Category Garment Role Matrix (Formal / Casual / Traditional)...');
  assert.strictEqual(Rel.getCategoryCompatibilityScore(navyShirt, beigeTrouser).score >= 95, true);
  assert.strictEqual(Rel.getCategoryCompatibilityScore(kurta, pajama).score >= 90, true);
  assert.strictEqual(Rel.inferGarmentRole('t-shirts', 'Plain Tee'), 'tee_top');
  assert.strictEqual(Rel.inferGarmentRole('shirts', 'Double Pocket Shirt'), 'shirt_top');

  console.log('3. Testing Combo Pricing & Savings Calculation...');
  const sampleItems = [
    { id: 1, price: 1000, discount_percent: 40, effective_price: 600 },
    { id: 2, price: 1500, discount_percent: 50, effective_price: 750 },
    { id: 3, price: 1000, discount_percent: 50, effective_price: 500 },
  ];
  const tiers = [
    { id: 1, min_items: 2, discount_type: 'percent', discount_value: 5, is_active: true, priority: 10 },
    { id: 2, min_items: 3, discount_type: 'percent', discount_value: 10, is_active: true, priority: 20 },
  ];
  const price3 = Outfit.calculateComboPricing(sampleItems, tiers);
  assert.strictEqual(price3.original_price, 3500);
  assert.strictEqual(price3.subtotal_price, 1850);
  assert.strictEqual(price3.combo_discount_amount, 185);
  assert.strictEqual(price3.final_price, 1665);
  assert.strictEqual(price3.total_savings, 1835);

  console.log('4. Testing Live Catalog Product Recommendations & Deduplication on DB Product #17...');
  const pdpRecs = await Rec.getProductRecommendations(17, { sessionId: 'test_session_rec' });
  assert(pdpRecs.product && pdpRecs.product.id === 17, 'Source product #17 returned');
  assert(pdpRecs.complete_look?.outfits?.length >= 1, 'At least 1 auto Complete Your Look generated');
  const firstOutfit = pdpRecs.complete_look.outfits[0];
  assert(firstOutfit.items.length >= 2, 'Complete Look has >= 2 pieces');
  assert(pdpRecs.sections.length >= 4, `Expected >= 4 PDP sections, got ${pdpRecs.sections.length}`);

  // Ensure cross-category discovery (not only same category)
  const allRecCats = new Set(pdpRecs.sections.flatMap(s => s.items.map(i => i.category_slug)));
  assert(allRecCats.size >= 2, `Expected cross-category recs (>=2 categories), got ${[...allRecCats]}`);

  // Ensure no duplicate items inside any single section
  for (const sec of pdpRecs.sections) {
    const ids = sec.items.map(i => i.id);
    assert.strictEqual(new Set(ids).size, ids.length, `Duplicates in section ${sec.key}`);
    assert(!ids.includes(17), `Source product 17 must not appear inside ${sec.key}`);
  }

  console.log('5. Testing Shirt (#10) and Jeans (#14) Cross-Category Outfits...');
  const shirtRecs = await Rec.getProductRecommendations(10);
  const shirtLookRoles = shirtRecs.complete_look.outfits[0].items.map(i => i.category_slug);
  assert(shirtLookRoles.includes('jeans'), `Expected Shirt #10 outfit to include jeans, got ${shirtLookRoles}`);

  const jeansRecs = await Rec.getProductRecommendations(14);
  const jeansLookCats = jeansRecs.complete_look.outfits[0].items.map(i => i.category_slug);
  assert(jeansLookCats.some(c => c === 'shirts' || c === 't-shirts'), `Expected Jeans #14 outfit to include topwear, got ${jeansLookCats}`);

  console.log('6. Testing Guest Personalization & Privacy Clear...');
  const sid = 'unit_test_guest_' + Date.now();
  await Pref.trackActivity({ sessionId: sid, eventType: 'product_view', productId: 17 });
  await Pref.trackActivity({ sessionId: sid, eventType: 'search', searchQuery: 'oversize' });
  const prof = await Pref.getCustomerProfile({ sessionId: sid });
  assert(prof.recentlyViewedIds.includes(17), 'Recently viewed tracked #17');
  const feed = await Rec.getPersonalizedFeed({ sessionId: sid });
  assert(feed.recently_viewed.some(p => p.id === 17), 'Personalized feed returns recently viewed #17');
  const cleared = await Pref.clearCustomerHistory({ sessionId: sid });
  assert(cleared >= 1, 'Customer privacy history cleared');

  console.log('7. Testing Visual CMS Builder State (Read-only Safe Check)...');
  const builder = await Cms.getBuilderState(1);
  assert(Array.isArray(builder.draft_sections), 'Draft sections array exists');
  assert(Array.isArray(builder.published_sections), 'Published sections array exists');

  console.log('\nALL AUTOMATED RECOMMENDATION & CMS TESTS PASSED!');
  process.exit(0);
}

run().catch(err => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
