import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import './styles/index.css';
import App from './App';
import { TenantProvider } from './context/TenantContext';
import { AuthProvider } from './context/AuthContext';
import { StoreProvider } from './context/StoreContext';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <TenantProvider>
        <AuthProvider>
          <StoreProvider>
            <App />
            <Toaster
              position="top-center"
              toastOptions={{
                duration: 2800,
                style: {
                  background: '#1B0630',
                  color: '#FFFFFF',
                  fontSize: '13px',
                  fontWeight: 600,
                  borderRadius: '9999px',
                  padding: '10px 18px',
                },
              }}
            />
          </StoreProvider>
        </AuthProvider>
      </TenantProvider>
    </BrowserRouter>
  </StrictMode>
);
