import { useState, useEffect, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Check, RefreshCw, ShoppingBag, Star, Sparkles, X, ArrowRight, Layers,
} from 'lucide-react';
import api from '../utils/api';
import toast from 'react-hot-toast';
import { getGuestSessionId, trackFashionEvent } from '../utils/sessionTracking';

function calcLocalPricing(selectedItems = [], comboDiscounts = []) {
  const count = selectedItems.length;
  let originalPrice = 0;
  let subtotalPrice = 0;

  for (const item of selectedItems) {
    const base = Math.round(Number(item.price || 0));
    const sale = Number(item.effective_price ?? (item.discount_percent > 0 ? Math.round(base * (1 - item.discount_percent / 100)) : base));
    originalPrice += base;
    subtotalPrice += sale;
  }

  let comboDiscountAmount = 0;
  let appliedRule = null;
  if (count >= 2 && Array.isArray(comboDiscounts) && comboDiscounts.length) {
    const matching = comboDiscounts
      .filter(r => r.is_active !== false && count >= Number(r.min_items || 2))
      .sort((a, b) => Number(b.min_items) - Number(a.min_items));
    if (matching.length) {
      const rule = matching[0];
      comboDiscountAmount = rule.discount_type === 'fixed'
        ? Math.min(subtotalPrice, Math.round(Number(rule.discount_value || 0)))
        : Math.round(subtotalPrice * (Number(rule.discount_value || 0) / 100));
      appliedRule = rule;
    }
  }

  const finalPrice = Math.max(0, subtotalPrice - comboDiscountAmount);
  const totalSavings = Math.max(0, originalPrice - finalPrice);

  return {
    item_count: count,
    original_price: originalPrice,
    subtotal_price: subtotalPrice,
    combo_discount_amount: comboDiscountAmount,
    final_price: finalPrice,
    total_savings: totalSavings,
    applied_rule: appliedRule,
  };
}

export default function CompleteYourLook({
  product,
  completeLookData,
  primaryVariantId = null,
  onCartUpdated,
  user = null,
}) {
  const navigate = useNavigate();
  const outfits = completeLookData?.outfits || [];
  const comboDiscounts = completeLookData?.combo_discounts || [];
  const candidates = completeLookData?.replacement_candidates || [];

  const [activeOutfitIdx, setActiveOutfitIdx] = useState(0);
  const [pieces, setPieces] = useState([]);
  const [selectedMap, setSelectedMap] = useState({});
  const [variantMap, setVariantMap] = useState({});
  const [colourMap, setColourMap] = useState({});
  const [swapIdx, setSwapIdx] = useState(null);
  const [adding, setAdding] = useState(false);

  const activeOutfit = outfits[activeOutfitIdx] || outfits[0] || null;

  useEffect(() => {
    if (!activeOutfit?.items?.length) { setPieces([]); return; }
    setPieces(activeOutfit.items);
    const sel = {};
    const vMap = {};
    const cMap = {};
    activeOutfit.items.forEach((item, idx) => {
      sel[idx] = true;
      const isPrimary = Number(item.id) === Number(product?.id) && primaryVariantId;
      const inStock = item.variants?.find(v => Number(v.stock) > 0) || item.variants?.[0];
      vMap[idx] = isPrimary ? primaryVariantId : (inStock?.id || item.default_variant_id || null);
      cMap[idx] = item.colour_attributes?.primary_colour || item.available_colours?.[0]?.name || 'Default';
    });
    setSelectedMap(sel);
    setVariantMap(vMap);
    setColourMap(cMap);
  }, [activeOutfit?.key, product?.id, primaryVariantId]);

  useEffect(() => {
    if (activeOutfit && product?.id) {
      trackFashionEvent({
        event_type: 'outfit_view',
        source_product_id: product.id,
        combo_id: activeOutfit.combo_id || null,
        section_key: 'complete_look',
      });
    }
  }, [activeOutfit?.key, product?.id]);

  const selectedItems = useMemo(
    () => pieces.filter((_, idx) => selectedMap[idx]),
    [pieces, selectedMap]
  );

  const pricing = useMemo(
    () => calcLocalPricing(selectedItems, comboDiscounts),
    [selectedItems, comboDiscounts]
  );

  if (!outfits.length || !pieces.length) return null;

  const toggleItem = (idx) => {
    setSelectedMap(prev => ({ ...prev, [idx]: !prev[idx] }));
  };

  const replacePiece = (idx, replacement) => {
    setPieces(prev => prev.map((it, i) => (i === idx ? replacement : it)));
    const inStock = replacement.variants?.find(v => Number(v.stock) > 0) || replacement.variants?.[0];
    setVariantMap(prev => ({ ...prev, [idx]: inStock?.id || null }));
    setColourMap(prev => ({
      ...prev,
      [idx]: replacement.colour_attributes?.primary_colour || replacement.available_colours?.[0]?.name || 'Default',
    }));
    setSelectedMap(prev => ({ ...prev, [idx]: true }));
    setSwapIdx(null);
    trackFashionEvent({
      event_type: 'click',
      source_product_id: product.id,
      target_product_id: replacement.id,
      section_key: 'complete_look_swap',
      colour_pair: `${product.colour_attributes?.primary_colour || ''} + ${replacement.colour_attributes?.primary_colour || ''}`.trim(),
    });
  };

  const handleAddCompleteOutfit = async () => {
    if (!selectedItems.length) return toast.error('Select at least one piece to add');
    if (!user) {
      toast.error('Please sign in to add your complete outfit to cart');
      navigate('/login');
      return;
    }

    const payloadItems = [];
    for (let idx = 0; idx < pieces.length; idx++) {
      if (!selectedMap[idx]) continue;
      const item = pieces[idx];
      const chosenVarId = variantMap[idx];
      const chosenVar = item.variants?.find(v => Number(v.id) === Number(chosenVarId));
      if (!chosenVar || chosenVar.is_available === false || Number(chosenVar.stock) < 1) {
        return toast.error(`Please select an available in-stock size for "${item.title}"`);
      }
      payloadItems.push({
        product_id: item.id,
        variant_id: chosenVar.id,
        quantity: 1,
        selected_colour: colourMap[idx] || item.colour_attributes?.primary_colour || null,
      });
    }

    setAdding(true);
    try {
      const res = await api.post('/recommendations/outfits/add-to-cart', {
        items: payloadItems,
        combo_id: activeOutfit.combo_id || null,
        source_product_id: product.id,
        session_id: getGuestSessionId(),
      });
      await onCartUpdated?.();
      const pct = res.data?.combo_discount_percent;
      toast.success(
        pct > 0
          ? `Added ${res.data.added_count}-piece outfit to cart with ${pct}% Combo Savings!`
          : `Added ${res.data.added_count} outfit item${res.data.added_count > 1 ? 's' : ''} to cart!`
      );
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not add outfit to cart');
    } finally {
      setAdding(false);
    }
  };

  return (
    <section
      id="complete-your-look"
      style={{
        marginTop: 56,
        padding: 'clamp(22px, 3vw, 34px)',
        background: '#faf9f6',
        border: '1px solid #e6e0d8',
        borderRadius: 14,
      }}
    >
      {/* Header + Outfit Switcher */}
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', flexWrap: 'wrap', gap: 16, marginBottom: 24 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
            <Layers size={15} color="#8c6d46" />
            <span style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: '0.2em', textTransform: 'uppercase', color: '#8c6d46' }}>
              Styled For {product?.colour_attributes?.primary_colour || 'You'} &middot; {activeOutfit.occasion || 'Versatile'}
            </span>
          </div>
          <h2 style={{ fontFamily: "'Cormorant Garamond', Georgia, serif", fontSize: 'clamp(24px, 3.2vw, 34px)', fontWeight: 700, color: '#1a1a18', lineHeight: 1.1 }}>
            Complete Your Look
          </h2>
        </div>

        {outfits.length > 1 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {outfits.map((o, idx) => (
              <button
                key={o.key || idx}
                type="button"
                onClick={() => setActiveOutfitIdx(idx)}
                style={{
                  padding: '8px 16px',
                  borderRadius: 8,
                  border: idx === activeOutfitIdx ? '1.5px solid #1a1a18' : '1px solid #dfd8cd',
                  background: idx === activeOutfitIdx ? '#1a1a18' : '#ffffff',
                  color: idx === activeOutfitIdx ? '#faf9f6' : '#5a5750',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                  transition: 'all 0.15s',
                }}
              >
                {o.name}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Main Content: Pieces Grid + Live Price Summary */}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(260px, 320px)', gap: 22, alignItems: 'start' }} className="outfit-builder-grid">
        {/* Outfit Cards Row */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16 }}>
          {pieces.map((item, idx) => {
            const isChecked = !!selectedMap[idx];
            const isPrimary = Number(item.id) === Number(product?.id);
            const chosenVarId = variantMap[idx];
            const chosenVar = item.variants?.find(v => Number(v.id) === Number(chosenVarId));
            const chosenColour = colourMap[idx];
            const availColours = item.available_colours?.length
              ? item.available_colours
              : [{ name: item.colour_attributes?.primary_colour || 'Standard', hex: item.colour_attributes?.hex_colour || '#374151' }];

            return (
              <div
                key={`${item.id}-${idx}`}
                style={{
                  background: '#ffffff',
                  border: isChecked ? '1.5px solid #1a1a18' : '1px solid #e6e0d8',
                  borderRadius: 12,
                  overflow: 'hidden',
                  opacity: isChecked ? 1 : 0.62,
                  transition: 'all 0.2s',
                  display: 'flex',
                  flexDirection: 'column',
                }}
              >
                {/* Card Top: Image + Checkbox + Swap */}
                <div style={{ position: 'relative', aspectRatio: '4 / 5', background: '#f5f2ec', overflow: 'hidden' }}>
                  <Link to={`/product/${item.id}`} style={{ display: 'block', width: '100%', height: '100%' }}>
                    <img
                      src={item.primary_image || '/og-image.jpg'}
                      alt={item.title}
                      loading="lazy"
                      style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                    />
                  </Link>

                  {/* Selection Checkbox */}
                  <button
                    type="button"
                    onClick={() => toggleItem(idx)}
                    aria-label={isChecked ? `Unselect ${item.title}` : `Select ${item.title}`}
                    style={{
                      position: 'absolute',
                      top: 10,
                      left: 10,
                      width: 26,
                      height: 26,
                      borderRadius: 6,
                      border: '1.5px solid #1a1a18',
                      background: isChecked ? '#1a1a18' : '#ffffff',
                      color: '#faf9f6',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                    }}
                  >
                    {isChecked && <Check size={14} strokeWidth={2.5} />}
                  </button>

                  {/* Match / Primary Badge */}
                  <span style={{
                    position: 'absolute',
                    bottom: 10,
                    left: 10,
                    background: isPrimary ? '#1a1a18' : 'rgba(26,26,24,0.88)',
                    color: '#c9a96e',
                    fontSize: 10,
                    fontWeight: 700,
                    letterSpacing: '0.06em',
                    padding: '4px 9px',
                    borderRadius: 6,
                    textTransform: 'uppercase',
                  }}>
                    {isPrimary ? 'Current Item' : `${item.compatibility_score || 90}% Colour Match`}
                  </span>

                  {/* Replace Button (for companion items) */}
                  {!isPrimary && candidates.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSwapIdx(idx)}
                      title="Replace with another compatible item"
                      style={{
                        position: 'absolute',
                        top: 10,
                        right: 10,
                        padding: '5px 10px',
                        borderRadius: 6,
                        background: 'rgba(255,255,255,0.95)',
                        border: '1px solid #dfd8cd',
                        color: '#1a1a18',
                        fontSize: 11,
                        fontWeight: 600,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 4,
                        cursor: 'pointer',
                      }}
                    >
                      <RefreshCw size={11} /> Swap
                    </button>
                  )}
                </div>

                {/* Card Details */}
                <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10, flex: 1 }}>
                  <div>
                    <p style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', color: '#8c6d46', marginBottom: 3 }}>
                      {item.category_name || item.role_label}
                    </p>
                    <Link
                      to={`/product/${item.id}`}
                      style={{
                        fontSize: 13.5,
                        fontWeight: 600,
                        color: '#1a1a18',
                        textDecoration: 'none',
                        lineHeight: 1.35,
                        display: '-webkit-box',
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                      }}
                    >
                      {item.title}
                    </Link>

                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 6, gap: 6 }}>
                      <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                        <span style={{ fontSize: 15, fontWeight: 800, color: '#1a1a18' }}>
                          ₹{Number(item.effective_price).toLocaleString('en-IN')}
                        </span>
                        {item.discount_percent > 0 && (
                          <span style={{ fontSize: 11.5, color: '#9e9a94', textDecoration: 'line-through' }}>
                            ₹{Number(item.price).toLocaleString('en-IN')}
                          </span>
                        )}
                      </div>
                      {item.avg_rating > 0 && (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 11.5, fontWeight: 600, color: '#5a5750' }}>
                          <Star size={11} fill="#c9a96e" color="#c9a96e" /> {item.avg_rating}
                        </span>
                      )}
                    </div>

                    {!isPrimary && item.harmony_reason && (
                      <p style={{ fontSize: 11, color: '#6b665e', marginTop: 4, lineHeight: 1.35 }}>
                        {item.harmony_reason}
                      </p>
                    )}
                  </div>

                  {/* Size Selector */}
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                      <span style={{ fontSize: 11, fontWeight: 600, color: '#5a5750' }}>Size</span>
                      <span style={{ fontSize: 10.5, color: (chosenVar?.is_available !== false && chosenVar?.stock > 0) ? '#166534' : '#b91c1c', fontWeight: 600 }}>
                        {chosenVar ? (chosenVar.is_available === false ? 'Unavailable' : chosenVar.stock > 0 ? `${chosenVar.stock} left` : 'Out of stock') : 'Unavailable'}
                      </span>
                    </div>
                    <select
                      value={chosenVarId || ''}
                      onChange={e => setVariantMap(prev => ({ ...prev, [idx]: Number(e.target.value) }))}
                      style={{
                        width: '100%',
                        padding: '7px 10px',
                        borderRadius: 7,
                        border: '1px solid #d6d0c8',
                        fontSize: 12,
                        fontWeight: 600,
                        color: '#1a1a18',
                        background: '#fff',
                      }}
                    >
                      {(item.variants || []).map(v => {
                        const disabled = v.is_available === false || Number(v.stock) < 1;
                        return (
                          <option key={v.id} value={v.id} disabled={disabled}>
                            {v.size} {v.is_available === false ? '(Unavailable)' : Number(v.stock) < 1 ? '(Out of Stock)' : ''}
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  {/* Colour Swatch Selector */}
                  <div>
                    <span style={{ fontSize: 11, fontWeight: 600, color: '#5a5750', display: 'block', marginBottom: 5 }}>
                      Colour: <strong style={{ color: '#1a1a18' }}>{chosenColour}</strong>
                    </span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      {availColours.map((col, ci) => {
                        const activeCol = chosenColour === col.name;
                        return (
                          <button
                            key={ci}
                            type="button"
                            onClick={() => setColourMap(prev => ({ ...prev, [idx]: col.name }))}
                            title={col.name}
                            style={{
                              width: 22,
                              height: 22,
                              borderRadius: '50%',
                              background: col.hex || '#374151',
                              border: activeCol ? '2px solid #1a1a18' : '1px solid #d6d0c8',
                              outline: activeCol ? '2px solid #c9a96e' : 'none',
                              cursor: 'pointer',
                              padding: 0,
                            }}
                          />
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Dynamic Outfit Price & Action Card */}
        <div
          style={{
            background: '#ffffff',
            border: '1px solid #dfd8cd',
            borderRadius: 12,
            padding: 20,
            position: 'sticky',
            top: 90,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
            <Sparkles size={16} color="#8c6d46" />
            <h3 style={{ fontSize: 15, fontWeight: 700, color: '#1a1a18' }}>
              Outfit Breakdown ({pricing.item_count} {pricing.item_count === 1 ? 'Piece' : 'Pieces'})
            </h3>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14, paddingBottom: 14, borderBottom: '1px solid #efeae0' }}>
            {selectedItems.map((it, i) => (
              <div key={`${it.id}-${i}`} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, color: '#5a5750', gap: 8 }}>
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{it.title}</span>
                <span style={{ fontWeight: 600, color: '#1a1a18', flexShrink: 0 }}>₹{Number(it.effective_price).toLocaleString('en-IN')}</span>
              </div>
            ))}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 7, fontSize: 13, marginBottom: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', color: '#6b665e' }}>
              <span>Original Price</span>
              <span style={{ textDecoration: pricing.original_price > pricing.final_price ? 'line-through' : 'none' }}>
                ₹{pricing.original_price.toLocaleString('en-IN')}
              </span>
            </div>
            {pricing.combo_discount_amount > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', color: '#166534', fontWeight: 600 }}>
                <span>{pricing.applied_rule?.name || 'Combo Outfit Discount'}</span>
                <span>-₹{pricing.combo_discount_amount.toLocaleString('en-IN')}</span>
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: 10, borderTop: '1px solid #efeae0', fontSize: 17, fontWeight: 800, color: '#1a1a18' }}>
              <span>Total Outfit Price</span>
              <span>₹{pricing.final_price.toLocaleString('en-IN')}</span>
            </div>
            {pricing.total_savings > 0 && (
              <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 8, padding: '8px 12px', fontSize: 12, fontWeight: 700, color: '#15803d', textAlign: 'center' }}>
                You Save ₹{pricing.total_savings.toLocaleString('en-IN')} on this Complete Look
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleAddCompleteOutfit}
            disabled={adding || !selectedItems.length}
            style={{
              width: '100%',
              padding: '14px 16px',
              borderRadius: 8,
              border: 'none',
              background: '#1a1a18',
              color: '#faf9f6',
              fontSize: 12.5,
              fontWeight: 700,
              letterSpacing: '0.1em',
              textTransform: 'uppercase',
              cursor: adding || !selectedItems.length ? 'not-allowed' : 'pointer',
              opacity: adding || !selectedItems.length ? 0.55 : 1,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
            }}
          >
            <ShoppingBag size={15} />
            {adding ? 'Adding Outfit...' : 'Add Complete Outfit to Cart'}
          </button>

          <p style={{ fontSize: 11, color: '#8c877e', marginTop: 10, lineHeight: 1.5, textAlign: 'center' }}>
            Real-time inventory validated per size. Remove or swap any piece above.
          </p>
        </div>
      </div>

      {/* Replacement Modal */}
      {swapIdx !== null && (
        <div
          onClick={() => setSwapIdx(null)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(17,17,15,0.58)',
            zIndex: 1100,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              background: '#ffffff',
              width: '100%',
              maxWidth: 680,
              maxHeight: '85vh',
              borderRadius: 12,
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 20px', borderBottom: '1px solid #e6e0d8' }}>
              <div>
                <h3 style={{ fontSize: 16, fontWeight: 700, color: '#1a1a18' }}>Replace Outfit Item</h3>
                <p style={{ fontSize: 12, color: '#6b665e' }}>Ranked by colour compatibility with {product.title}</p>
              </div>
              <button
                type="button"
                onClick={() => setSwapIdx(null)}
                style={{ width: 32, height: 32, borderRadius: '50%', border: '1px solid #e6e0d8', background: '#faf9f6', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                <X size={15} />
              </button>
            </div>
            <div style={{ padding: 16, overflowY: 'auto', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 12 }}>
              {candidates
                .filter(c => !pieces.some((p, i) => i !== swapIdx && Number(p.id) === Number(c.id)))
                .map(cand => (
                  <button
                    key={cand.id}
                    type="button"
                    onClick={() => replacePiece(swapIdx, cand)}
                    style={{
                      textAlign: 'left',
                      background: '#faf9f6',
                      border: '1px solid #e6e0d8',
                      borderRadius: 10,
                      overflow: 'hidden',
                      cursor: 'pointer',
                      padding: 0,
                      display: 'flex',
                      flexDirection: 'column',
                    }}
                  >
                    <div style={{ position: 'relative', aspectRatio: '4/5', width: '100%' }}>
                      <img src={cand.primary_image || '/og-image.jpg'} alt={cand.title} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      <span style={{ position: 'absolute', bottom: 8, left: 8, background: '#1a1a18', color: '#c9a96e', fontSize: 10, fontWeight: 700, padding: '3px 7px', borderRadius: 5 }}>
                        {cand.compatibility_score}% Match
                      </span>
                    </div>
                    <div style={{ padding: 10 }}>
                      <p style={{ fontSize: 10, fontWeight: 700, color: '#8c6d46', textTransform: 'uppercase' }}>{cand.category_name}</p>
                      <p style={{ fontSize: 12.5, fontWeight: 600, color: '#1a1a18', margin: '3px 0', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{cand.title}</p>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12.5, fontWeight: 700, color: '#1a1a18' }}>
                        <span>₹{Number(cand.effective_price).toLocaleString('en-IN')}</span>
                        <span style={{ fontSize: 11, color: '#8c6d46', display: 'inline-flex', alignItems: 'center', gap: 2 }}>Select <ArrowRight size={11} /></span>
                      </div>
                    </div>
                  </button>
                ))}
            </div>
          </div>
        </div>
      )}

      <style>{`
        @media (max-width: 900px) {
          .outfit-builder-grid { grid-template-columns: 1fr !important; }
        }
      `}</style>
    </section>
  );
}
