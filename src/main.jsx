import React from 'react';
import ReactDOM from 'react-dom/client';
import { Provider } from 'react-redux';
import { createBrowserRouter, createHashRouter, RouterProvider } from 'react-router-dom';
import { store } from './app/store';
import App from './app/App';
import './shared/styles/global.css';
import './shared/styles/variables.css';
import './shared/lib/locales/i18n';

const routes = [{ path: '*', element: <App /> }];
const router = import.meta.env.VITE_PORTFOLIO === '1'
  ? createHashRouter(routes)
  : createBrowserRouter(routes, { basename: import.meta.env.BASE_URL });

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <Provider store={store}>
      <RouterProvider router={router} />
    </Provider>
  </React.StrictMode>
);
