import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import CustomerDisplayPage from './pages/CustomerDisplayPage.jsx';
import './index.css';

const params = new URLSearchParams(window.location.search);
const isCustomerDisplay = params.get('view') === 'customer-display';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    {isCustomerDisplay ? <CustomerDisplayPage /> : <App />}
  </React.StrictMode>
);
