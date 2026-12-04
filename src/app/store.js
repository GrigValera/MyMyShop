import { combineReducers, configureStore } from '@reduxjs/toolkit';
import { productsApi } from '../features/products/api/productsApi';
import cartReducer from '../features/cart/store/cartSlice';
import { CART_STORAGE_KEY, cartStorageKey, loadCart, sanitizeCartItems, saveCart } from '../features/cart/store/cartPersistence';
import authReducer, { restoreAuth } from '../features/auth/store/authSlice';
import themeReducer from '../features/theme/store/themeSlice';
import saleReducer from '../features/sale/saleSlice';

const reducers = combineReducers({
  [productsApi.reducerPath]: productsApi.reducer,
  cart: cartReducer,
  auth: authReducer,
  theme: themeReducer,
  sale: saleReducer,
});

const sessionChannel = typeof window.BroadcastChannel === 'function'
  ? new window.BroadcastChannel('mymyshop.session.v1') : null;

const switchCart = ({ getState }) => next => action => {
  if (action.type !== 'auth/sessionChanged') return next(action);
  const { auth, cart } = getState();
  const before = cartStorageKey(auth);
  const after = cartStorageKey(action.payload);
  if (before === after) {
    const result = next(action);
    if (action.meta?.notifyTabs) sessionChannel?.postMessage('session-changed');
    return result;
  }
  const stored = loadCart(undefined, after);
  if (action.meta?.claimGuest && auth.status === 'anonymous' && before === CART_STORAGE_KEY && after !== CART_STORAGE_KEY && cart.items.length) {
    stored.items = sanitizeCartItems([...stored.items, ...cart.items]);
    if (saveCart(stored, undefined, after)) saveCart({ items: [] });
  }
  const result = next({ ...action, meta: { ...action.meta, cart: stored } });
  if (action.meta?.notifyTabs) sessionChannel?.postMessage('session-changed');
  return result;
};

export const store = configureStore({
  preloadedState: { cart: loadCart() },
  reducer: (state, action) => reducers(action.meta?.cart ? { ...state, cart: action.meta.cart } : state, action),
  middleware: getDefaultMiddleware => getDefaultMiddleware().prepend(switchCart).concat(productsApi.middleware),
});

sessionChannel?.addEventListener('message', ({ data }) => {
  if (data === 'session-changed') store.dispatch(restoreAuth());
});

window.addEventListener('storage', event => {
  const key = cartStorageKey(store.getState().auth);
  if (event.key === key) store.dispatch({ type: 'cart/storageRestored', meta: { cart: loadCart(undefined, key) } });
});

let previousCart = store.getState().cart;
store.subscribe(() => {
  const cart = store.getState().cart;
  if (cart !== previousCart) {
    previousCart = cart;
    saveCart(cart, undefined, cartStorageKey(store.getState().auth));
  }
});
