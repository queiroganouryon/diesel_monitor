import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { App } from './App';
import { ExecutiveDashboard } from './components/executive/ExecutiveDashboard';
import { I18nProvider } from './context/I18nContext';

function RootRouter() {
  const [pathname, setPathname] = useState(() => window.location.pathname);

  useEffect(() => {
    const onPop = () => setPathname(window.location.pathname);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  if (pathname.includes('/executive')) {
    return (
      <I18nProvider>
        <ExecutiveDashboard />
      </I18nProvider>
    );
  }

  return (
    <I18nProvider>
      <App />
    </I18nProvider>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RootRouter />
  </StrictMode>
);
