import { motionKey, archivePath } from './runtime';
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Icon, Modal } from './components';
import type { IconName } from './components';
import { VesperEntry } from './entry/VesperEntry';
import { useAccount } from './entry/account';
import { AccountPanel } from './entry/AccountPanel';
import { hosted } from './cloud';
import { Overview, modules } from './overview/Overview';
import type { ModuleId } from './overview/Overview';
import type { StorageTarget } from './storage/StorageWorkspace';
import { CoreMark } from './system/CoreMark';
import { WorldBackdrop } from './system/WorldBackdrop';
import type { World } from './system/WorldBackdrop';
import type { WardrobeView } from './wardrobe/WardrobeModule';
import './system/hud.css';
import './system/worlds.css';
import './core-preview.css';
import './entry/entry.css';

// 模块按需加载：three.js 只随收纳箱 chunk 下载。
const loadWardrobe = () => import('./wardrobe/WardrobeModule');
const loadStorage = () => import('./storage/StorageWorkspace');
const WardrobeModule = lazy(loadWardrobe);
const StorageWorkspace = lazy(loadStorage);

type Screen = 'arrival' | 'space' | ModuleId;
/** 一次性意图（新建、定位）：读入状态后把地址栏换回模块基础路由，n 保证重复点击也会触发。 */
type Intent = { n: number; create?: boolean; item?: string; target?: StorageTarget };
type Route = { page?: 'manage' | 'plan'; screen: Screen; view: WardrobeView; intent?: Intent };

const worldOf: Record<Screen, World> = { arrival: 'deep-space', space: 'deep-space', wardrobe: 'deep-space', storage: 'cozy' };
const tabs: { screen: Screen; href: string; name: string; icon: IconName }[] = [
  { screen: 'space', href: '#space', name: '总览', icon: 'grid' },
  { screen: 'wardrobe', href: '#wardrobe', name: '衣橱', icon: 'hanger' },
  { screen: 'storage', href: '#storage', name: '我的家', icon: 'home' },
];
const baseHash = ({ screen, view, page }: Route) => page ? 'storage/' + page : screen === 'wardrobe' && view !== 'closet' ? 'wardrobe/' + view : screen;
let intents = 0;

function readRoute(): Route {
  const [id, sub, ...rest] = location.hash.slice(1).split('/').map(part => { try { return decodeURIComponent(part); } catch { return ''; } });
  // 旧版「虚拟形象」「穿搭工作台」独立入口归入我的衣橱。
  if (id === 'avatar' || id === 'outfit') return { screen: 'wardrobe', view: id };
  if (id === 'wardrobe') {
    if (sub === 'avatar' || sub === 'outfit') return { screen: 'wardrobe', view: sub };
    if (sub === 'new') return { screen: 'wardrobe', view: 'closet', intent: { n: ++intents, create: true } };
    if (sub === 'item' && rest[0]) return { screen: 'wardrobe', view: 'closet', intent: { n: ++intents, item: rest[0] } };
    return { screen: 'wardrobe', view: 'closet' };
  }
  if (id === 'storage' || id === 'home') {
    if (sub === 'manage' || sub === 'plan') return { screen: 'storage', view: 'closet', page: sub };
    if (sub === 'new') return { screen: 'storage', view: 'closet', intent: { n: ++intents, create: true } };
    if (sub === 'locate' && rest[0] && rest[1]) return { screen: 'storage', view: 'closet', intent: { n: ++intents, target: { roomId: rest[0], drawerId: rest[1], itemId: rest[2] } } };
    return { screen: 'storage', view: 'closet' };
  }
  if (id === 'space') return { screen: 'space', view: 'closet' };
  return { screen: 'arrival', view: 'closet' };
}

export default function CorePreview() {
  const [route, setRoute] = useState(readRoute);
  const account = useAccount();
  const { profile } = account;
  const { view, intent } = route;
  const screen = hosted && !profile ? 'arrival' : route.screen;
  const residence = screen === 'storage' && route.page !== 'manage';
  const [warping, setWarping] = useState(false);
  const [settings, setSettings] = useState(false);
  useLayoutEffect(() => {
    if (account.signedOut) setSettings(false);
  }, [account.signedOut]);
  const [manualReduce, setManualReduce] = useState(() => {
    try { return localStorage.getItem(motionKey) === '1'; } catch { return false; }
  });
  useEffect(() => {
    try { localStorage.setItem(motionKey, manualReduce ? '1' : '0'); } catch { /* per-tab preference */ }
  }, [manualReduce]);
  const [systemReduce, setSystemReduce] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const reduced = systemReduce || manualReduce;
  const title = useRef<HTMLHeadingElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const previous = useRef(screen);
  const module = modules.find(item => item.id === screen);

  useEffect(() => {
    const html = document.documentElement;
    const oldTitle = document.title;
    html.dataset.preview = 'core';
    document.title = 'MyLife · VESPER';
    const preference = matchMedia('(prefers-reduced-motion: reduce)');
    const syncMotion = () => setSystemReduce(preference.matches);
    function readLocation(event: HashChangeEvent) {
      if (!window.dispatchEvent(new Event('mylife:before-route', { cancelable: true }))) {
        history.replaceState(history.state, '', event.oldURL);
        return;
      }
      const next = readRoute();
      const canonical = '#' + baseHash(next);
      if (next.screen !== 'arrival' && location.hash !== canonical) history.replaceState(history.state, '', canonical);
      setRoute(next);
      setSettings(false);
    }
    // readRoute already captured the initial intent. Strict Mode may mount this effect twice.
    if (route.intent && location.hash !== '#' + baseHash(route)) history.replaceState(history.state, '', '#' + baseHash(route));
    // 悬停模块入口时预取对应 chunk，进入时几乎无等待。
    const prefetch = (e: Event) => {
      const href = (e.target as Element | null)?.closest?.('a')?.getAttribute('href') ?? '';
      if (href.startsWith('#wardrobe')) void loadWardrobe();
      else if (href.startsWith('#storage')) void loadStorage();
    };
    window.addEventListener('hashchange', readLocation);
    document.addEventListener('pointerover', prefetch, { passive: true });
    document.addEventListener('focusin', prefetch);
    preference.addEventListener('change', syncMotion);
    return () => {
      delete html.dataset.preview;
      document.title = oldTitle;
      window.removeEventListener('hashchange', readLocation);
      document.removeEventListener('pointerover', prefetch);
      document.removeEventListener('focusin', prefetch);
      preference.removeEventListener('change', syncMotion);
    };
  }, []);

  useLayoutEffect(() => {
    if (previous.current !== screen) {
      if (screen === 'arrival') root.current?.querySelector<HTMLElement>('.entry-core')?.focus({ preventScroll: true });
      else title.current?.focus({ preventScroll: true });
    }
    previous.current = screen;
  }, [screen]);

  const enter = useCallback(() => { location.hash = 'space'; }, []);
  const loading = (text: string) => <p className="module-loading" role="status">{text}</p>;

  return <div ref={root} className="core-preview ml-hud" data-screen={screen} data-module={module?.id} data-world={worldOf[screen]} data-reduced-motion={reduced}>
    {!residence && <WorldBackdrop world={worldOf[screen]} warp={warping} reduced={reduced} density={screen === 'arrival' ? 1 : .6}
      activity={screen === 'arrival' && warping ? 'live' : screen === 'space' ? 'calm' : 'still'} />}

    {screen === 'arrival' ? <>
      <span className="entry-brand"><CoreMark /><span>MyLife</span></span>
      <div className="entry-tools"><button type="button" className="hud-btn hud-btn--ghost hud-btn--icon" aria-label="浏览设置" title="浏览设置" aria-haspopup="dialog" onClick={() => setSettings(true)}><Icon name="menu" size={18} /></button></div>
    </> : !residence && <header className="hud-header">
      <a href="#arrival" className="hud-brand" aria-label="MyLife，返回入口"><CoreMark /><span>MyLife</span></a>
      {module && <h1 ref={title} className="hud-module-title" id="work-title" tabIndex={-1}><Icon name={module.icon} size={18} />{route.page === 'manage' ? '房间管理' : module.name}</h1>}
      <div className="hud-header-tools">
        {route.page === 'manage' && <a className="hud-btn hud-btn--ghost hud-btn--sm" href="#storage" aria-label="返回住宅"><Icon name="home" size={16} />返回住宅</a>}
        {module && <a className="hud-btn hud-btn--ghost hud-btn--sm hud-exit" href="#space" aria-label="返回模块总览" title="返回模块总览"><Icon name="grid" size={16} /><span>模块总览</span></a>}
        {profile && !module && <span className="hud-profile" title={hosted ? '我的账号' : '本机档案'}><span aria-hidden="true">{Array.from(profile.name)[0]}</span><span className="hud-sr">{hosted ? '账号' : '本机档案'}</span>{profile.name}</span>}
        <button type="button" className="hud-btn hud-btn--ghost hud-btn--icon hud-settings" aria-label="浏览设置" title="浏览设置" aria-haspopup="dialog" onClick={() => setSettings(true)}><Icon name="menu" size={18} /></button>
      </div>
    </header>}

    {screen !== 'arrival' && account.error && <p className="sync-warning" role="status">{account.error}</p>}
    <main className="hud-main">
      {screen === 'arrival' && <VesperEntry account={account} key="arrival" reduced={reduced} onEnter={enter} onWarp={setWarping} />}
      {screen === 'space' && <Overview key="space" name={profile?.name} titleRef={title} />}
      {screen === 'wardrobe' && <section className="hud-page module-page wardrobe-page" key="wardrobe" aria-labelledby="work-title">
        <Suspense fallback={loading('正在打开我的衣橱…')}>
          <WardrobeModule view={view} focusItem={intent?.item} create={intent?.create} nonce={intent?.n} />
        </Suspense>
      </section>}
      {screen === 'storage' && <section className="hud-page storage-page" key="storage" aria-labelledby={residence ? 'home-title' : 'work-title'}>
        <Suspense fallback={loading('正在打开我的家…')}>
          <StorageWorkspace key={route.page ?? 'home'} tour={residence} plan={route.page === 'plan'} reducedMotion={reduced} target={intent?.target} create={intent?.create} nonce={intent?.n} />
        </Suspense>
      </section>}
    </main>

    {screen !== 'arrival' && !residence && <nav className="hud-tabbar" aria-label="模块导航">{tabs.map(t =>
      <a key={t.screen} href={t.href} aria-current={screen === t.screen ? 'page' : undefined}><Icon name={t.icon} size={20} /><span>{t.name}</span></a>)}</nav>}

    {settings && <Modal title="浏览设置" theme="dark" onClose={() => setSettings(false)}><div className="core-review">
      <label className="check-label"><input type="checkbox" checked={manualReduce} onChange={event => setManualReduce(event.target.checked)} />减少动态效果</label>
      {systemReduce && <p>系统已要求减少动态效果。</p>}
      <AccountPanel account={account} exit={() => { setSettings(false); location.hash = 'arrival'; }} />
      {!hosted && <div className="archive-links"><a href={archivePath + '?direction=a'}>A · 空间门廊</a><a href={archivePath + '?direction=b'}>B · 生活藏品</a></div>}
    </div></Modal>}
  </div>;
}
