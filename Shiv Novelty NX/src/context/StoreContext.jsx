import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { CartService, UserService } from '../services';
import { useAuth } from './AuthContext';

const StoreContext = createContext(null);

export function StoreProvider({ children }) {
  const { user } = useAuth();
  const [cart, setCart] = useState([]);
  const [wishlistIds, setWishlistIds] = useState(new Set());
  const [cartLoading, setCartLoading] = useState(false);

  const loadCartAndWishlist = useCallback(async () => {
    if (!user) {
      setCart([]);
      setWishlistIds(new Set());
      return;
    }
    setCartLoading(true);
    try {
      const [cartData, wishData] = await Promise.allSettled([
        CartService.getCart(),
        UserService.getWishlist(),
      ]);
      if (cartData.status === 'fulfilled' && Array.isArray(cartData.value)) {
        setCart(cartData.value);
      }
      if (wishData.status === 'fulfilled' && Array.isArray(wishData.value)) {
        setWishlistIds(new Set(wishData.value.map((p) => Number(p.id))));
      }
    } finally {
      setCartLoading(false);
    }
  }, [user]);

  useEffect(() => {
    loadCartAndWishlist();
  }, [loadCartAndWishlist]);

  const addToCart = async ({ product_id, variant_id, quantity = 1, selected_colour = null }) => {
    if (!user) {
      toast.error('Please sign in to add items to your cart');
      return false;
    }
    try {
      await CartService.addItem({ product_id, variant_id, quantity, selected_colour });
      await loadCartAndWishlist();
      toast.success('Added to cart');
      return true;
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not add item to cart');
      return false;
    }
  };

  const updateCartQty = async (id, quantity) => {
    try {
      await CartService.updateItem(id, quantity);
      setCart((prev) => prev.map((it) => (it.id === id ? { ...it, quantity } : it)));
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not update quantity');
    }
  };

  const removeFromCart = async (id) => {
    try {
      await CartService.removeItem(id);
      setCart((prev) => prev.filter((it) => it.id !== id));
      toast.success('Item removed');
    } catch {
      toast.error('Failed to remove item');
    }
  };

  const clearCart = async () => {
    try {
      await CartService.clear();
      setCart([]);
    } catch {}
  };

  const toggleWishlist = async (productId) => {
    if (!user) {
      toast.error('Please sign in to save items to your wishlist');
      return;
    }
    try {
      const res = await UserService.toggleWishlist(productId);
      setWishlistIds((prev) => {
        const next = new Set(prev);
        if (res.wishlisted) next.add(Number(productId));
        else next.delete(Number(productId));
        return next;
      });
      toast.success(res.wishlisted ? 'Saved to wishlist' : 'Removed from wishlist');
    } catch {
      toast.error('Could not update wishlist');
    }
  };

  const cartCount = cart.reduce((sum, item) => sum + Number(item.quantity || 1), 0);
  const wishlistCount = wishlistIds.size;

  const cartSubtotal = cart.reduce((sum, item) => {
    const unit = Number(item.variant_selling_price || 0) > 0
      ? Number(item.variant_selling_price)
      : Number(item.discount_percent || 0) > 0
        ? Math.round(Number(item.price || 0) * (1 - Number(item.discount_percent) / 100))
        : Number(item.price || 0);
    return sum + unit * Number(item.quantity || 1);
  }, 0);

  return (
    <StoreContext.Provider
      value={{
        cart,
        cartCount,
        cartSubtotal,
        cartLoading,
        wishlistIds,
        wishlistCount,
        loadCartAndWishlist,
        addToCart,
        updateCartQty,
        removeFromCart,
        clearCart,
        toggleWishlist,
      }}
    >
      {children}
    </StoreContext.Provider>
  );
}

export const useStore = () => useContext(StoreContext);
