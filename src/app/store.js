import { combineReducers, configureStore } from '@reduxjs/toolkit';
import { productsApi } from '../features/products/api/productsApi';
import cartReducer from '../features/cart/store/cartSlice';
import { CART_STORAGE_KEY, cartStorageKey, loadCart, sanitizeCartItems, saveCart } from '../features/cart/store/cartPersistence';
import authReducer from '../features/auth/store/authSlice';
import themeReducer from '../features/theme/store/themeSlice';
import saleReducer from '../features/sale/saleSlice';

const reducers = combineReducers({
  [productsApi.reducerPath]: productsApi.reducer,
  cart: cartReducer,
  auth: authReducer,
  theme: themeReducer,
  sale: saleReducer,
});

const switchCart = ({ getState }) => next => action => {
  if (action.type !== 'auth/sessionChanged') return next(action);
  const { auth, cart } = getState();
  const before = cartStorageKey(auth);
  const after = cartStorageKey(action.payload);
  if (before === after) return next(action);
  const stored = loadCart(undefined, after);
  if (action.meta?.claimGuest && auth.status === 'anonymous' && before === CART_STORAGE_KEY && after !== CART_STORAGE_KEY && cart.items.length) {
    stored.items = sanitizeCartItems([...stored.items, ...cart.items]);
    if (saveCart(stored, undefined, after)) saveCart({ items: [] });
  }
  return next({ ...action, meta: { ...action.meta, cart: stored } });
};

export const store = configureStore({
  preloadedState: { cart: loadCart() },
  reducer: (state, action) => reducers(action.meta?.cart ? { ...state, cart: action.meta.cart } : state, action),
  middleware: getDefaultMiddleware => getDefaultMiddleware().prepend(switchCart).concat(productsApi.middleware),
});

let previousCart = store.getState().cart;
store.subscribe(() => {
  const cart = store.getState().cart;
  if (cart !== previousCart) {
    previousCart = cart;
    saveCart(cart, undefined, cartStorageKey(store.getState().auth));
  }
});
