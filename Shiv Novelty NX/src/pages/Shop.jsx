import { useEffect, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { SlidersHorizontal, X, PackageOpen, ChevronDown, Search } from 'lucide-react';
import { CatalogService } from '../services';
import { useTenant } from '../context/TenantContext';
import { PRODUCT_TYPES } from '../configuration/tenantConfig';
import ProductCard from '../components/ProductCard';
import QuickViewModal from '../components/QuickViewModal';
import SeoHead from '../components/SeoHead';
import { Breadcrumbs, ProductSkeletonGrid, EmptyState } from '../components/UI';

export default function Shop() {
  const { categories, config } = useTenant();
  const [searchParams, setSearchParams] = useSearchParams();

  const category = searchParams.get('category') || '';
  const search = searchParams.get('search') || '';
  const sort = searchParams.get('sort') || 'newest';
  const trending = searchParams.get('trending') || '';
  const featured = searchParams.get('featured') || '';
  const productType = searchParams.get('product_type') || '';
  const minPrice = searchParams.get('min_price') || '';
  const maxPrice = searchParams.get('max_price') || '';
  const inStock = searchParams.get('in_stock') || '';
  const page = Number(searchParams.get('page') || 1);

  const [products, setProducts] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [filterDrawer, setFilterDrawer] = useState(false);
  const [quickViewId, setQuickViewId] = useState(null);

  const updateParam = (key, value) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== 'page') next.delete('page');
    setSearchParams(next);
  };

  useEffect(() => {
    let active = true;
    setLoading(true);
    CatalogService.getProducts({
      category: category || undefined,
      search: search || undefined,
      sort,
      trending: trending || undefined,
      featured: featured || undefined,
      product_type: productType || undefined,
      min_price: minPrice || undefined,
      max_price: maxPrice || undefined,
      in_stock: inStock || undefined,
      page,
      limit: 20,
    })
      .then((data) => {
        if (!active) return;
        setProducts(data.products || []);
        setTotal(data.total || 0);
      })
      .catch(() => {
        if (active) { setProducts([]); setTotal(0); }
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [category, search, sort, trending, featured, productType, minPrice, maxPrice, inStock, page]);

  const activeCategoryObj = (() => {
    if (!category) return null;
    for (const c of categories) {
      if (c.slug === category) return c;
      const sub = c.subcategories?.find((s) => s.slug === category);
      if (sub) return { ...sub, parent: c };
    }
    return null;
  })();

  const activeCategoryName = activeCategoryObj?.name || (category
    ? category.replace(/-/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase())
    : trending === 'true' ? 'Trending Products' : featured === 'true' ? 'Featured Collection' : 'All Products');

  const activeChips = [];
  if (search) activeChips.push({ key: 'search', label: `Search: "${search}"` });
  if (category) activeChips.push({ key: 'category', label: activeCategoryName });
  if (productType) activeChips.push({ key: 'product_type', label: productType });
  if (minPrice) activeChips.push({ key: 'min_price', label: `Min ₹${minPrice}` });
  if (maxPrice) activeChips.push({ key: 'max_price', label: `Max ₹${maxPrice}` });
  if (inStock === 'true') activeChips.push({ key: 'in_stock', label: 'In Stock Only' });

  const totalPages = Math.max(1, Math.ceil(total / 20));

  const filterSidebar = (
    <div className="space-y-6">
      <div>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-[#141218]">Categories</h3>
          {category && (
            <button onClick={() => updateParam('category', '')} className="text-[11px] font-bold text-[#7A1442] hover:underline cursor-pointer">
              Clear
            </button>
          )}
        </div>
        <div className="space-y-1">
          <button
            onClick={() => updateParam('category', '')}
            className={`w-full text-left px-3 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
              !category ? 'bg-[#2D0A4E] text-white' : 'text-[#3D3747] hover:bg-[#F7F6F9]'
            }`}
          >
            All Categories
          </button>
          {categories.map((cat) => (
            <div key={cat.slug}>
              <button
                onClick={() => { updateParam('category', cat.slug); setFilterDrawer(false); }}
                className={`w-full text-left px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-between cursor-pointer ${
                  category === cat.slug ? 'bg-[#EFE9F6] text-[#2D0A4E]' : 'text-[#141218] hover:bg-[#F7F6F9]'
                }`}
              >
                <span className="truncate">{cat.name}</span>
                {cat.subcategories?.length > 0 && <ChevronDown className="w-3 h-3 opacity-50 shrink-0" />}
              </button>
              {cat.subcategories?.length > 0 && (
                <div className="pl-3 mt-0.5 space-y-0.5 border-l border-[#E8E4EE] ml-3">
                  {cat.subcategories.map((sub) => (
                    <button
                      key={sub.slug}
                      onClick={() => { updateParam('category', sub.slug); setFilterDrawer(false); }}
                      className={`w-full text-left px-2 py-1 rounded text-[11px] cursor-pointer ${
                        category === sub.slug ? 'font-bold text-[#2D0A4E] bg-[#F8F5FC]' : 'text-[#665F73] hover:text-[#2D0A4E]'
                      }`}
                    >
                      {sub.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="border-t border-[#E8E4EE] pt-5">
        <h3 className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-[#141218] mb-3">Pack / Type</h3>
        <div className="flex flex-wrap gap-1.5">
          {PRODUCT_TYPES.map((pt) => (
            <button
              key={pt.value}
              onClick={() => updateParam('product_type', productType === pt.value ? '' : pt.value)}
              className={`text-[11px] font-semibold px-3 py-1.5 rounded-md border cursor-pointer transition-colors ${
                productType === pt.value
                  ? 'bg-[#2D0A4E] border-[#2D0A4E] text-white'
                  : 'border-[#D5CFE0] text-[#3D3747] hover:border-[#2D0A4E]'
              }`}
            >
              {pt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="border-t border-[#E8E4EE] pt-5">
        <h3 className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-[#141218] mb-3">Price Range (₹)</h3>
        <div className="flex items-center gap-2">
          <input type="number" placeholder="Min" value={minPrice} onChange={(e) => updateParam('min_price', e.target.value)} className="snnx-input !h-9 !text-xs" />
          <span className="text-xs text-[#8F879C]">–</span>
          <input type="number" placeholder="Max" value={maxPrice} onChange={(e) => updateParam('max_price', e.target.value)} className="snnx-input !h-9 !text-xs" />
        </div>
        <div className="flex flex-wrap gap-1.5 mt-2.5">
          {[['0', '299', 'Under ₹299'], ['299', '599', '₹299–₹599'], ['599', '999', '₹599–₹999']].map(([mn, mx, lbl]) => (
            <button
              key={lbl}
              onClick={() => {
                const next = new URLSearchParams(searchParams);
                next.set('min_price', mn);
                next.set('max_price', mx);
                next.delete('page');
                setSearchParams(next);
              }}
              className="text-[10px] font-semibold px-2 py-1 rounded bg-[#F7F6F9] hover:bg-[#EFE9F6] text-[#3D3747] cursor-pointer"
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      <div className="border-t border-[#E8E4EE] pt-5">
        <label className="flex items-center gap-2.5 text-xs font-semibold text-[#141218] cursor-pointer">
          <input type="checkbox" checked={inStock === 'true'} onChange={(e) => updateParam('in_stock', e.target.checked ? 'true' : '')} className="accent-[#2D0A4E] w-4 h-4 rounded" />
          In Stock Only
        </label>
      </div>
    </div>
  );

  return (
    <main className="snnx-container py-6 md:py-8">
      <SeoHead
        title={search ? `Search: ${search}` : activeCategoryName}
        description={`Browse ${activeCategoryName} at ${config.shortName}.`}
        canonicalPath={`/shop${category ? `?category=${category}` : ''}`}
      />

      <Breadcrumbs
        items={[
          { label: 'Shop', to: '/shop' },
          ...(activeCategoryObj?.parent ? [{ label: activeCategoryObj.parent.name, to: `/shop?category=${activeCategoryObj.parent.slug}` }] : []),
          { label: search ? `Search: "${search}"` : activeCategoryName },
        ]}
      />

      {/* Category / Search Banner Header */}
      <div className="rounded-xl bg-[#F8F5FC] border border-[#E8E4EE] px-5 sm:px-7 py-5 mb-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#141218] tracking-[-0.02em]">
            {search ? `Results for "${search}"` : activeCategoryName}
          </h1>
          <p className="text-xs sm:text-sm text-[#665F73] mt-1">
            {activeCategoryObj?.description || `${total} product${total === 1 ? '' : 's'} available`}
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            onClick={() => setFilterDrawer(true)}
            className="lg:hidden snnx-btn-outline !py-2 !px-3.5 !text-xs"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" /> Filters
          </button>
          <select
            value={sort}
            onChange={(e) => updateParam('sort', e.target.value)}
            className="h-9 px-3 rounded-lg border border-[#D5CFE0] bg-white text-xs font-bold text-[#141218] outline-none focus:border-[#2D0A4E] cursor-pointer"
          >
            <option value="newest">Sort: Newest First</option>
            <option value="popular">Sort: Most Popular</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
          </select>
        </div>
      </div>

      {/* Subcategory Quick Chips */}
      {activeCategoryObj?.subcategories?.length > 0 && (
        <div className="flex gap-2 overflow-x-auto no-scrollbar pb-4 mb-2">
          {activeCategoryObj.subcategories.map((sub) => (
            <Link
              key={sub.slug}
              to={`/shop?category=${sub.slug}`}
              className="px-3.5 py-1.5 rounded-full border border-[#D5CFE0] hover:border-[#2D0A4E] hover:bg-[#F8F5FC] text-xs font-semibold text-[#141218] shrink-0 transition-colors"
            >
              {sub.name}
            </Link>
          ))}
        </div>
      )}

      {/* Active Filter Chips */}
      {activeChips.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 mb-5">
          {activeChips.map((chip) => (
            <button
              key={chip.key}
              onClick={() => updateParam(chip.key, '')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#EFE9F6] text-[#2D0A4E] text-[11px] font-bold cursor-pointer hover:bg-[#E4D9F2]"
            >
              {chip.label} <X className="w-3 h-3" />
            </button>
          ))}
          <button onClick={() => setSearchParams({})} className="text-[11px] font-bold text-[#7A1442] hover:underline ml-1 cursor-pointer">
            Clear All
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[248px_1fr] gap-8">
        <aside className="hidden lg:block sticky top-[128px] self-start bg-white rounded-xl border border-[#E8E4EE] p-4 max-h-[calc(100vh-148px)] overflow-y-auto">
          {filterSidebar}
        </aside>

        <div className="min-w-0">
          {loading ? (
            <ProductSkeletonGrid count={10} className="grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5" />
          ) : products.length > 0 ? (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3.5 lg:gap-4">
                {products.map((product) => (
                  <ProductCard key={product.id} product={product} onQuickView={setQuickViewId} />
                ))}
              </div>
              {totalPages > 1 && (
                <div className="mt-10 flex items-center justify-center gap-2">
                  {Array.from({ length: totalPages }).map((_, idx) => {
                    const p = idx + 1;
                    return (
                      <button
                        key={p}
                        onClick={() => updateParam('page', String(p))}
                        className={`w-9 h-9 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                          p === page ? 'bg-[#2D0A4E] text-white' : 'border border-[#D5CFE0] text-[#3D3747] hover:bg-[#F7F6F9]'
                        }`}
                      >
                        {p}
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            <EmptyState
              Icon={search ? Search : PackageOpen}
              title={search ? `No matches for "${search}"` : 'No products found'}
              description="Try adjusting your filters or exploring one of our popular categories below."
              primaryLabel="Reset All Filters"
              onPrimary={() => setSearchParams({})}
              secondaryLabel="Explore Special Deals"
              secondaryTo="/deals"
            />
          )}
        </div>
      </div>

      {filterDrawer && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/45" onClick={() => setFilterDrawer(false)} />
          <div className="relative bg-white w-[300px] max-w-[86vw] h-full overflow-y-auto p-5 shadow-2xl">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-[#E8E4EE]">
              <span className="font-extrabold text-sm">Filter Products</span>
              <button onClick={() => setFilterDrawer(false)} className="p-1 cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            {filterSidebar}
          </div>
        </div>
      )}

      <QuickViewModal productId={quickViewId} onClose={() => setQuickViewId(null)} />
    </main>
  );
}
