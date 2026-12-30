import { useEffect, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { SlidersHorizontal, X, PackageOpen, ChevronDown } from 'lucide-react';
import { CatalogService } from '../services';
import { useTenant } from '../context/TenantContext';
import { PRODUCT_TYPES } from '../configuration/tenantConfig';
import ProductCard from '../components/ProductCard';
import SeoHead from '../components/SeoHead';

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

  const activeCategoryName = (() => {
    if (!category) return 'All Products';
    for (const c of categories) {
      if (c.slug === category) return c.name;
      const sub = c.subcategories?.find((s) => s.slug === category);
      if (sub) return sub.name;
    }
    return category.replace(/-/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase());
  })();

  const totalPages = Math.max(1, Math.ceil(total / 20));

  const filterSidebar = (
    <div className="space-y-6">
      {/* Categories */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#16131A]">Categories</h3>
          {category && (
            <button onClick={() => updateParam('category', '')} className="text-[11px] font-semibold text-[#6B21A8] hover:underline cursor-pointer">
              Clear
            </button>
          )}
        </div>
        <div className="space-y-1">
          <button
            onClick={() => updateParam('category', '')}
            className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
              !category ? 'bg-[#2D0A4E] text-white' : 'text-[#3E384A] hover:bg-[#F5F2F8]'
            }`}
          >
            All Categories
          </button>
          {categories.map((cat) => (
            <div key={cat.slug}>
              <button
                onClick={() => { updateParam('category', cat.slug); setFilterDrawer(false); }}
                className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-between cursor-pointer ${
                  category === cat.slug ? 'bg-[#F3EBF9] text-[#2D0A4E]' : 'text-[#231E2B] hover:bg-[#F5F2F8]'
                }`}
              >
                <span>{cat.name}</span>
                {cat.subcategories?.length > 0 && <ChevronDown className="w-3 h-3 opacity-50" />}
              </button>
              {cat.subcategories?.length > 0 && (
                <div className="pl-3 mt-0.5 space-y-0.5 border-l border-[#ECE9F0] ml-2.5">
                  {cat.subcategories.map((sub) => (
                    <button
                      key={sub.slug}
                      onClick={() => { updateParam('category', sub.slug); setFilterDrawer(false); }}
                      className={`w-full text-left px-2 py-1 rounded text-[11px] cursor-pointer ${
                        category === sub.slug ? 'font-bold text-[#2D0A4E] bg-[#FAF5FF]' : 'text-[#6B6478] hover:text-[#2D0A4E]'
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

      {/* Product Type */}
      <div className="border-t border-[#ECE9F0] pt-5">
        <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#16131A] mb-3">Pack / Type</h3>
        <div className="flex flex-wrap gap-1.5">
          {PRODUCT_TYPES.map((pt) => (
            <button
              key={pt.value}
              onClick={() => updateParam('product_type', productType === pt.value ? '' : pt.value)}
              className={`text-[11px] font-semibold px-3 py-1 rounded-full border cursor-pointer transition-colors ${
                productType === pt.value
                  ? 'bg-[#2D0A4E] border-[#2D0A4E] text-white'
                  : 'border-[#DCD7E5] text-[#433D4F] hover:border-[#2D0A4E]'
              }`}
            >
              {pt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Price Range */}
      <div className="border-t border-[#ECE9F0] pt-5">
        <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#16131A] mb-3">Price Range (₹)</h3>
        <div className="flex items-center gap-2">
          <input
            type="number"
            placeholder="Min"
            value={minPrice}
            onChange={(e) => updateParam('min_price', e.target.value)}
            className="w-full h-9 px-2.5 text-xs rounded-lg border border-[#DCD7E5] outline-none focus:border-[#2D0A4E]"
          />
          <span className="text-xs text-[#8E8799]">–</span>
          <input
            type="number"
            placeholder="Max"
            value={maxPrice}
            onChange={(e) => updateParam('max_price', e.target.value)}
            className="w-full h-9 px-2.5 text-xs rounded-lg border border-[#DCD7E5] outline-none focus:border-[#2D0A4E]"
          />
        </div>
      </div>

      {/* Availability */}
      <div className="border-t border-[#ECE9F0] pt-5">
        <label className="flex items-center gap-2 text-xs font-semibold text-[#231E2B] cursor-pointer">
          <input
            type="checkbox"
            checked={inStock === 'true'}
            onChange={(e) => updateParam('in_stock', e.target.checked ? 'true' : '')}
            className="accent-[#2D0A4E]"
          />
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

      {/* Breadcrumb & Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6 pb-4 border-b border-[#ECE9F0]">
        <div>
          <div className="text-xs text-[#787185] mb-1">
            <Link to="/" className="hover:text-[#2D0A4E]">Home</Link> / <span className="text-[#16131A] font-semibold">{activeCategoryName}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#16131A] tracking-tight">
            {search ? `Results for "${search}"` : activeCategoryName}
          </h1>
          <p className="text-xs text-[#6B6478] mt-1">{total} product{total === 1 ? '' : 's'} available</p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={() => setFilterDrawer(true)}
            className="lg:hidden inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[#DCD7E5] text-xs font-semibold text-[#16131A] cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" /> Filters
          </button>

          <select
            value={sort}
            onChange={(e) => updateParam('sort', e.target.value)}
            className="h-9 px-3 rounded-full border border-[#DCD7E5] bg-white text-xs font-semibold text-[#16131A] outline-none focus:border-[#2D0A4E] cursor-pointer"
          >
            <option value="newest">Newest First</option>
            <option value="popular">Most Popular</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[250px_1fr] gap-8">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:block">{filterSidebar}</aside>

        {/* Product Grid */}
        <div>
          {loading ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-4">
              {Array.from({ length: 10 }).map((_, i) => (
                <div key={i} className="rounded-2xl bg-[#FAF8FC] border border-[#ECE9F0] aspect-[3/4] animate-pulse" />
              ))}
            </div>
          ) : products.length > 0 ? (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-4">
                {products.map((product) => (
                  <ProductCard key={product.id} product={product} />
                ))}
              </div>
              {totalPages > 1 && (
                <div className="mt-8 flex items-center justify-center gap-2">
                  {Array.from({ length: totalPages }).map((_, idx) => {
                    const p = idx + 1;
                    return (
                      <button
                        key={p}
                        onClick={() => updateParam('page', String(p))}
                        className={`w-9 h-9 rounded-full text-xs font-bold cursor-pointer ${
                          p === page ? 'bg-[#2D0A4E] text-white' : 'border border-[#DCD7E5] text-[#3E384A] hover:bg-[#F5F2F8]'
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
            <div className="rounded-2xl border border-dashed border-[#D8D1E3] bg-[#FAF8FC] p-12 text-center">
              <PackageOpen className="w-10 h-10 text-[#6B21A8] mx-auto mb-3 opacity-75" />
              <h3 className="text-base font-bold text-[#16131A]">No products found</h3>
              <p className="text-xs sm:text-sm text-[#6B6478] mt-1 max-w-md mx-auto">
                Try clearing filters or search terms. Products added under Shiv Novelty NX will appear here immediately.
              </p>
              <button
                onClick={() => setSearchParams({})}
                className="mt-4 bg-[#2D0A4E] text-white text-xs font-bold px-5 py-2.5 rounded-full cursor-pointer"
              >
                Reset All Filters
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Mobile Filter Drawer */}
      {filterDrawer && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/40" onClick={() => setFilterDrawer(false)} />
          <div className="relative bg-white w-[300px] max-w-[85vw] h-full overflow-y-auto p-5 shadow-2xl">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-[#ECE9F0]">
              <span className="font-bold text-sm">Filters</span>
              <button onClick={() => setFilterDrawer(false)} className="p-1 cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            {filterSidebar}
          </div>
        </div>
      )}
    </main>
  );
}
