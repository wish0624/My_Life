import { standalone } from './runtime';
import React from 'react';
import ReactDOM from 'react-dom/client';
import './tokens.css';
import './styles.css';
import { lazy, Suspense } from 'react';
// 两个入口都按需加载：主线（CorePreview）不再下载归档 A/B 样张和 motion。
const App = lazy(() => import('./App').then(m => ({ default: m.App })));
const CorePreview = lazy(() => import('./CorePreview'));
const path = standalone ? '/design-preview' : location.pathname.replace(/\/$/, '');
const direction = new URLSearchParams(location.search).get('direction');
const archiveRoute = path === '/design-preview' && (direction === 'a' || direction === 'b');
const coreRoute = path === '' || path === '/design-preview/core' || (path === '/design-preview' && !archiveRoute);
ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode>
  <Suspense fallback={<div data-theme={coreRoute ? 'dark' : 'light'} style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', background: 'var(--ml-color-surface-subtle)', color: 'var(--ml-color-text-primary)' }} role="status">正在打开 MyLife…</div>}>
    {coreRoute ? <CorePreview /> : <App />}
  </Suspense>
</React.StrictMode>);
