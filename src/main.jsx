import React from 'react';
import ReactDOM from 'react-dom/client';
import { Provider } from 'react-redux';
import { createBrowserRouter, createHashRouter, RouterProvider } from 'react-router-dom';
import { store } from './app/store';
import App from './app/App';
import './shared/styles/global.css';
import './shared/styles/variables.css';
import './shared/lib/locales/i18n';

const makeRouter = import.meta.env.VITE_PORTFOLIO === '1' ? createHashRouter : createBrowserRouter;
const router = makeRouter([{ path: '*', element: <App /> }]);

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <Provider store={store}>
      <RouterProvider router={router} />
    </Provider>
  </React.StrictMode>
);
