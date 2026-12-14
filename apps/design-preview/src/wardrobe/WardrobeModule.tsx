import { hosted } from '../cloud';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Icon, Modal } from '../components';
import type { IconName } from '../components';
import { EmptyState, ErrorState, Skeleton, useToast } from '../system/feedback';
import { blobUrl, useWardrobe } from './useWardrobe';
import { categories, categoryName, clearSamples, compressImage, newId, put, remove, searchGarments, seasons, updateMeta } from './wardrobeDb';
import type { Avatar, Category, Garment, Outfit, Snapshot } from './wardrobeDb';
import './wardrobe.css';

export type WardrobeView = 'closet' | 'avatar' | 'outfit';
export const wardrobeViews: { id: WardrobeView; name: string; icon: IconName }[] = [
  { id: 'closet', name: '衣物', icon: 'hanger' },
  { id: 'avatar', name: '形象', icon: 'user' },
  { id: 'outfit', name: '穿搭', icon: 'layers' },
];
export const viewHash = (view: WardrobeView) => view === 'closet' ? 'wardrobe' : 'wardrobe/' + view;
type Filter = 'all' | 'favorite' | Category;
type Dialog = { type: 'detail'; id: string } | { type: 'edit'; garment?: Garment } | { type: 'save-outfit' } | { type: 'clear-samples' };

export default function WardrobeModule({ view, focusItem, create, nonce }: { view: WardrobeView; focusItem?: string; create?: boolean; nonce?: number }) {
  const { data, error } = useWardrobe();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const toast = useToast();
  const draft = useMemo(() => (data?.meta.draft ?? []).filter(id => data?.garments.some(g => g.id === id)), [data]);
  const favorites = data?.garments.filter(g => g.favorite).length ?? 0;

  // 外壳传入的一次性意图：新建衣物 / 打开某件衣物详情。
  useEffect(() => {
    if (!data || !nonce) return;
    if (create) setDialog({ type: 'edit' });
    else if (focusItem && data.garments.some(g => g.id === focusItem)) setDialog({ type: 'detail', id: focusItem });
  }, [nonce, data !== null]); // eslint-disable-line react-hooks/exhaustive-deps

  async function attempt(work: () => Promise<unknown>) {
    try { await work(); return true; } catch (e) { toast.show(e instanceof Error ? e.message : '保存失败，请重试。'); return false; }
  }
  const toggleFavorite = (g: Garment) => attempt(() => put('garments', { ...g, favorite: !g.favorite, updatedAt: Date.now() }, g));
  const setDraft = (ids: string[]) => attempt(() => updateMeta(m => { m.draft = ids; }));
  const toggleDraft = (id: string) => setDraft(draft.includes(id) ? draft.filter(x => x !== id) : [...draft, id]);
  async function deleteGarment(g: Garment) {
    setDialog(null);
    if (!await attempt(() => remove('garments', g.id))) return;
    toast.show(`已删除「${g.name}」`, { label: '撤销', run: () => void attempt(() => put('garments', g)) });
  }

  const bar = <div className="wardrobe-bar">
    <nav className="hud-seg wardrobe-tabs" aria-label="衣橱分区">{wardrobeViews.map(v =>
      <a key={v.id} href={'#' + viewHash(v.id)} aria-current={view === v.id ? 'page' : undefined}><Icon name={v.icon} size={17} />{v.name}</a>)}</nav>
    <div className="wardrobe-context" aria-label="衣橱状态">
      <span className="hud-chip">共 {data?.garments.length ?? 0} 件</span>
      <span className={'hud-chip' + (favorites ? ' hud-chip--signal' : '')}>收藏 {favorites}</span>
      <a href="#wardrobe/outfit" className={'hud-chip' + (draft.length ? ' hud-chip--signal' : '')}>{draft.length ? `搭配中 · ${draft.length} 件` : '搭配为空'}</a>
    </div>
  </div>;

  let body: ReactNode;
  if (error) body = <ErrorState message={error} onRetry={() => location.reload()} />;
  else if (!data) body = <Skeleton label="正在打开我的衣橱" />;
  else if (view === 'closet') body = <Closet data={data} draft={draft} onOpen={id => setDialog({ type: 'detail', id })} onAdd={() => setDialog({ type: 'edit' })}
    onFavorite={toggleFavorite} onClearSamples={() => setDialog({ type: 'clear-samples' })} />;
  else if (view === 'avatar') body = <AvatarStudio data={data} attempt={attempt} toast={toast.show} />;
  else body = <OutfitStudio data={data} draft={draft} setDraft={setDraft} toggleDraft={toggleDraft} onSave={() => setDialog({ type: 'save-outfit' })} attempt={attempt} toast={toast.show} />;

  const detail = dialog?.type === 'detail' ? data?.garments.find(g => g.id === dialog.id) : undefined;
  return <div className="wardrobe-module">
    {bar}
    <div className={'work-panel hud-panel panel-' + view} key={view}>{body}</div>
    {toast.view}
    {detail && <Modal title={detail.name} theme="dark" wide onClose={() => setDialog(null)}>
      <GarmentDetail garment={detail} inDraft={draft.includes(detail.id)} onFavorite={() => toggleFavorite(detail)}
        onEdit={() => setDialog({ type: 'edit', garment: detail })} onDelete={() => deleteGarment(detail)}
        onOutfit={() => { if (!draft.includes(detail.id)) void toggleDraft(detail.id); setDialog(null); location.hash = 'wardrobe/outfit'; }} />
    </Modal>}
    {dialog?.type === 'edit' && <Modal title={dialog.garment ? '编辑衣物' : '加衣物'} theme="dark" onClose={() => setDialog(null)}>
      <GarmentEditor garment={dialog.garment} onDone={saved => { setDialog(saved ? { type: 'detail', id: saved.id } : null); if (saved) toast.show(hosted ? '已保存到账号' : '已保存到本机'); }} />
    </Modal>}
    {dialog?.type === 'save-outfit' && data && <Modal title="保存搭配" theme="dark" onClose={() => setDialog(null)}>
      <SaveOutfit count={draft.length} onSave={async name => {
        const now = Date.now();
        const ok = await attempt(() => put('outfits', { id: newId(), name, avatarId: data.meta.currentAvatar, garmentIds: draft, createdAt: now, updatedAt: now }));
        if (ok) { setDialog(null); toast.show(`已保存搭配「${name}」`); }
      }} onCancel={() => setDialog(null)} />
    </Modal>}
    {dialog?.type === 'clear-samples' && <Modal title="清除示例" theme="dark" onClose={() => setDialog(null)}>
      <p>将删除示例衣物和示例形象，你自己添加的内容不受影响。</p>
      <div className="hud-actions"><button type="button" className="hud-btn hud-btn--ghost" onClick={() => setDialog(null)}>取消</button>
        <button type="button" className="hud-btn hud-btn--danger" onClick={async () => { if (await attempt(clearSamples)) { setDialog(null); toast.show('示例已清除'); } }}>清除示例</button></div>
    </Modal>}
  </div>;
}

/* ---------------- 衣物 ---------------- */
function Closet({ data, draft, onOpen, onAdd, onFavorite, onClearSamples }: { data: Snapshot; draft: string[]; onOpen: (id: string) => void; onAdd: () => void;
  onFavorite: (g: Garment) => void; onClearSamples: () => void }) {
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const recover = useRef<HTMLButtonElement>(null);
  const filters: { id: Filter; name: string }[] = [{ id: 'all', name: '全部' }, ...categories.filter(c => data.garments.some(g => g.category === c.id)), { id: 'favorite', name: '收藏' }];
  const shown = searchGarments(data.garments, query).filter(g => filter === 'all' || (filter === 'favorite' ? g.favorite : g.category === filter));
  const hasSamples = data.garments.some(g => g.sample) || data.avatars.some(a => a.sample);
  const reset = () => { setFilter('all'); setQuery(''); };
  useEffect(() => { if (!shown.length && document.activeElement === document.body) recover.current?.focus({ preventScroll: true }); }, [shown.length]);

  return <>
    <div className="work-toolbar wd-toolbar">
      <div className="hud-seg wd-filters" role="group" aria-label="筛选衣物">{filters.map(f =>
        <button type="button" key={f.id} aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>{f.name}</button>)}</div>
      <label className="wd-search"><Icon name="search" size={16} /><input type="search" aria-label="搜索衣物" placeholder="名称、颜色、标签" value={query} onChange={e => setQuery(e.target.value)} /></label>
      <button type="button" className="hud-btn hud-btn--primary hud-btn--sm wd-add" onClick={onAdd}><Icon name="plus" size={16} />加衣物</button>
    </div>
    {!data.garments.length ? <EmptyState icon="hanger" title="衣橱还是空的" action={<button ref={recover} type="button" className="hud-btn hud-btn--primary" onClick={onAdd}><Icon name="plus" size={16} />添加第一件衣物</button>}>
      上传一张衣物照片，就能开始整理和搭配。</EmptyState>
      : !shown.length ? <EmptyState icon="hanger" title={filter === 'favorite' && !query ? '还没有收藏的衣物' : '没有符合条件的衣物'}
        action={<button ref={recover} type="button" className="hud-btn hud-btn--secondary" onClick={reset}>查看全部衣物 <Icon name="arrow" size={16} /></button>} />
      : <ul className="wd-grid" aria-label="衣物列表">{shown.map(g => <li key={g.id} className="wd-card">
        <button type="button" className="wd-card-main" aria-label={`查看${g.name}详情`} aria-haspopup="dialog" onClick={() => onOpen(g.id)}>
          <span className="wd-thumb"><img src={blobUrl(g.thumb)} alt="" loading="lazy" decoding="async" /></span>
          <span className="wd-card-meta"><b>{g.name}</b><small>{categoryName(g.category)}{g.color && ' · ' + g.color}{g.sample && ' · 示例'}</small></span>
        </button>
        <button type="button" className="hud-btn hud-btn--ghost hud-btn--icon favorite wd-fav" aria-pressed={g.favorite} aria-label={(g.favorite ? '取消收藏 ' : '收藏 ') + g.name} onClick={() => onFavorite(g)}><Star /></button>
        {draft.includes(g.id) && <span className="wd-badge" title="搭配中"><Icon name="layers" size={13} /></span>}
      </li>)}</ul>}
    {hasSamples && <div className="wd-footnote"><span>示例内容仅用于预览</span><button type="button" className="hud-btn hud-btn--ghost hud-btn--sm" onClick={onClearSamples}>清除示例</button></div>}
  </>;
}

export function Star() {
  return <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9Z" /></svg>;
}

function GarmentDetail({ garment: g, inDraft, onFavorite, onEdit, onDelete, onOutfit }: { garment: Garment; inDraft: boolean; onFavorite: () => void; onEdit: () => void; onDelete: () => void; onOutfit: () => void }) {
  const [confirm, setConfirm] = useState(false);
  return <div className="wd-detail">
    <div className="work-media wd-detail-media"><img src={blobUrl(g.image)} alt={`${g.name}照片`} /></div>
    <div className="wd-detail-info">
      <dl className="wd-facts">
        <div><dt>分类</dt><dd>{categoryName(g.category)}</dd></div>
        {g.color && <div><dt>颜色</dt><dd>{g.color}</dd></div>}
        {!!g.seasons.length && <div><dt>季节</dt><dd>{g.seasons.join(' · ')}</dd></div>}
        {!!g.tags.length && <div><dt>标签</dt><dd className="wd-tags">{g.tags.map(t => <span className="hud-chip" key={t}>{t}</span>)}</dd></div>}
      </dl>
      {g.note && <p className="wd-note">{g.note}</p>}
      <div className="wd-detail-actions">
        <button type="button" className="hud-btn hud-btn--secondary hud-btn--icon favorite" aria-pressed={g.favorite} aria-label={g.favorite ? '已收藏' : '收藏衣物'} title={g.favorite ? '已收藏' : '收藏衣物'} onClick={onFavorite}><Star /></button>
        <button type="button" className="hud-btn hud-btn--secondary" onClick={onOutfit}><Icon name="layers" size={17} />{inDraft ? '查看搭配' : '去搭配'}</button>
        <button type="button" className="hud-btn hud-btn--ghost" onClick={onEdit}>编辑</button>
        {confirm ? <button type="button" className="hud-btn hud-btn--danger" onClick={onDelete} autoFocus>确认删除</button>
          : <button type="button" className="hud-btn hud-btn--ghost wd-delete" onClick={() => setConfirm(true)}>删除</button>}
      </div>
    </div>
  </div>;
}

/** 图片选择：点击选择、拖拽、或在弹窗里直接粘贴。 */
function ImagePicker({ label, preview, onPick }: { label: string; preview?: string; onPick: (file: File) => void }) {
  const [over, setOver] = useState(false);
  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      const file = [...(e.clipboardData?.files ?? [])].find(f => f.type.startsWith('image/'));
      if (file) { e.preventDefault(); onPick(file); }
    };
    document.addEventListener('paste', paste);
    return () => document.removeEventListener('paste', paste);
  }, [onPick]);
  return <label className={'wd-drop' + (over ? ' is-over' : '') + (preview ? ' has-image' : '')}
    onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
    onDrop={e => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) onPick(f); }}>
    {preview ? <img src={preview} alt="照片预览" /> : <span className="wd-drop-hint"><Icon name="plus" size={22} />点击选择、拖入或粘贴图片</span>}
    <input type="file" accept="image/*" aria-label={label} onChange={e => { const f = e.target.files?.[0]; if (f) onPick(f); e.target.value = ''; }} />
  </label>;
}

function GarmentEditor({ garment, onDone }: { garment?: Garment; onDone: (saved?: Garment) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState(garment ? blobUrl(garment.image) : undefined);
  const [name, setName] = useState(garment?.name ?? '');
  const [category, setCategory] = useState<Category>(garment?.category ?? 'top');
  const [color, setColor] = useState(garment?.color ?? '');
  const [picked, setPicked] = useState<string[]>(garment?.seasons ?? []);
  const [tags, setTags] = useState(garment?.tags.join('，') ?? '');
  const [note, setNote] = useState(garment?.note ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => () => { if (file && preview) URL.revokeObjectURL(preview); }, [file, preview]);
  const pick = useMemo(() => (f: File) => {
    if (!f.type.startsWith('image/')) { setError('请选择图片文件。'); return; }
    setError(''); setFile(f); setPreview(URL.createObjectURL(f));
    setName(current => current || f.name.replace(/\.[^.]+$/, '').slice(0, 24));
  }, []);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!garment && !file) { setError('请先选择一张衣物照片。'); return; }
    if (!name.trim()) { setError('请填写衣物名称。'); return; }
    setBusy(true); setError('');
    try {
      const [image, thumb] = file ? await Promise.all([compressImage(file, 1400), compressImage(file, 480, .8)]) : [garment!.image, garment!.thumb];
      const now = Date.now();
      const saved: Garment = { id: garment?.id ?? newId(), favorite: garment?.favorite ?? false, createdAt: garment?.createdAt ?? now, updatedAt: now,
        name: name.trim(), category, color: color.trim(), seasons: picked, note: note.trim(), image, thumb,
        tags: tags.split(/[,，、\s]+/).map(t => t.trim()).filter(Boolean).slice(0, 8), sample: file ? undefined : garment?.sample };
      await put('garments', saved, garment);
      onDone(saved);
    } catch (err) { setError(err instanceof Error ? err.message : '保存失败，请重试。'); setBusy(false); }
  }
  return <form className="hud-form wd-editor" onSubmit={submit} noValidate>
    <ImagePicker label="衣物照片" preview={preview} onPick={pick} />
    {hosted && <small className="wd-muted">保存时会将压缩后的衣物照片上传到当前账号，供其他设备查看。</small>}
    <div className="wd-editor-fields">
      <label>名称<input value={name} onChange={e => setName(e.target.value)} maxLength={40} required aria-label="衣物名称" /></label>
      <div className="wd-row2">
        <label>分类<select value={category} onChange={e => setCategory(e.target.value as Category)} aria-label="衣物分类">{categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <label>颜色<input value={color} onChange={e => setColor(e.target.value)} maxLength={16} placeholder="如：藏青" aria-label="衣物颜色" /></label>
      </div>
      <fieldset className="wd-seasons"><legend>季节</legend>{seasons.map(s => <label key={s} className="wd-check">
        <input type="checkbox" checked={picked.includes(s)} onChange={() => setPicked(p => p.includes(s) ? p.filter(x => x !== s) : [...p, s])} />{s}</label>)}</fieldset>
      <label>标签<input value={tags} onChange={e => setTags(e.target.value)} placeholder="用逗号分隔，如：通勤，正式" aria-label="衣物标签" /></label>
      <label>备注<textarea value={note} onChange={e => setNote(e.target.value)} rows={2} maxLength={200} aria-label="衣物备注" /></label>
    </div>
    {error && <p role="alert">{error}</p>}
    <div className="hud-actions"><button type="button" className="hud-btn hud-btn--ghost" onClick={() => onDone()}>取消</button>
      <button type="submit" className="hud-btn hud-btn--primary" aria-busy={busy || undefined} disabled={busy}>{busy ? '正在处理图片…' : '保存衣物'}</button></div>
  </form>;
}

/* ---------------- 形象 ---------------- */
function AvatarStudio({ data, attempt, toast }: { data: Snapshot; attempt: (w: () => Promise<unknown>) => Promise<boolean>; toast: (t: string, a?: { label: string; run: () => void }) => void }) {
  const [crop, setCrop] = useState(false);
  const [busy, setBusy] = useState(false);
  const current = data.avatars.find(a => a.id === data.meta.currentAvatar) ?? data.avatars[0];
  async function add(file: File) {
    setBusy(true);
    const ok = await attempt(async () => {
      const [image, thumb] = await Promise.all([compressImage(file, 1400), compressImage(file, 360, .8)]);
      const avatar: Avatar = { id: newId(), name: '形象 ' + (data.avatars.filter(a => !a.sample).length + 1), image, thumb, createdAt: Date.now() };
      await put('avatars', avatar);
      await updateMeta(m => { m.currentAvatar = avatar.id; });
    });
    setBusy(false);
    if (ok) toast(hosted ? '已添加形象并同步' : '已添加形象，仅保存在本机');
  }
  async function drop(a: Avatar) {
    if (!await attempt(async () => { await remove('avatars', a.id); if (data.meta.currentAvatar === a.id) await updateMeta(m => { m.currentAvatar = data.avatars.find(x => x.id !== a.id)?.id; }); })) return;
    toast(`已删除「${a.name}」`, { label: '撤销', run: () => void attempt(() => put('avatars', a)) });
  }
  return <>
    <div className="work-toolbar wd-avatar-toolbar">
      <div className="hud-seg" role="group" aria-label="参考图视图">{['全身', '局部'].map((n, i) => <button type="button" key={n} aria-pressed={crop === Boolean(i)} onClick={() => setCrop(Boolean(i))}>{n}</button>)}</div>
      <span className="toolbar-note">{hosted ? '选择后自动压缩并同步到当前账号' : '参考照只保存在这台设备'}</span>
      <label className={'hud-btn hud-btn--primary hud-btn--sm wd-upload' + (busy ? ' is-busy' : '')}><Icon name="plus" size={16} />{busy ? '处理中…' : '上传参考照'}
        <input type="file" accept="image/*" aria-label="上传形象参考照" disabled={busy} onChange={e => { const f = e.target.files?.[0]; if (f) void add(f); e.target.value = ''; }} /></label>
    </div>
    {!current ? <EmptyState icon="user" title="还没有形象">上传一张清晰的全身参考照，用于穿搭预览。{hosted ? '照片会同步到当前账号。' : '照片不会离开这台设备。'}</EmptyState>
      : <div className="wd-avatar">
        <div className={'work-media portrait-media' + (crop ? ' crop-active' : '')}><img src={blobUrl(current.image)} alt={crop ? '人物参考照局部裁切' : `${current.name}全身参考照`} /></div>
        <aside className="wd-avatar-side">
          <h2>{current.name}{current.sample && <span className="hud-chip">示例</span>}</h2>
          <ul className="wd-avatar-list" aria-label="我的形象">{data.avatars.map(a => <li key={a.id}>
            <button type="button" aria-pressed={a.id === current.id} aria-label={'使用' + a.name} onClick={() => void attempt(() => updateMeta(m => { m.currentAvatar = a.id; }))}>
              <img src={blobUrl(a.thumb)} alt="" loading="lazy" /></button></li>)}</ul>
          <div className="dock-actions"><a className="hud-btn hud-btn--secondary" href="#wardrobe/outfit"><Icon name="layers" size={17} />用于穿搭</a>
            <button type="button" className="hud-btn hud-btn--ghost wd-delete" onClick={() => void drop(current)}>删除形象</button></div>
        </aside>
      </div>}
  </>;
}

/* ---------------- 穿搭 ---------------- */
function OutfitStudio({ data, draft, setDraft, toggleDraft, onSave, attempt, toast }: { data: Snapshot; draft: string[]; setDraft: (ids: string[]) => void; toggleDraft: (id: string) => void;
  onSave: () => void; attempt: (w: () => Promise<unknown>) => Promise<boolean>; toast: (t: string, a?: { label: string; run: () => void }) => void }) {
  const avatar = data.avatars.find(a => a.id === data.meta.currentAvatar) ?? data.avatars[0];
  const chosen = draft.map(id => data.garments.find(g => g.id === id)!).filter(Boolean);
  async function dropOutfit(o: Outfit) {
    if (!await attempt(() => remove('outfits', o.id))) return;
    toast(`已删除搭配「${o.name}」`, { label: '撤销', run: () => void attempt(() => put('outfits', o)) });
  }
  return <>
    <div className="work-toolbar"><span className="toolbar-note toolbar-lead">形象与衣物来自本衣橱</span>
      <a className="hud-btn hud-btn--ghost hud-btn--sm" href="#wardrobe/avatar"><Icon name="user" size={16} />更换形象</a>
      <a className="hud-btn hud-btn--ghost hud-btn--sm" href="#wardrobe"><Icon name="hanger" size={16} />选择衣物</a></div>
    <div className="wd-outfit">
      <div className={'outfit-board' + (chosen.length ? ' is-paired' : '')} aria-label="搭配预览">
        <div className="work-media">{avatar ? <img src={blobUrl(avatar.image)} alt="搭配参考人物" /> : <span className="wd-muted">先在「形象」上传参考照</span>}</div>
        {!!chosen.length && <ul className="wd-board-items">{chosen.map(g => <li key={g.id} className="work-media paired-garment">
          <img src={blobUrl(g.thumb)} alt={`搭配中的${g.name}`} />
          <button type="button" className="hud-btn hud-btn--ghost hud-btn--icon hud-btn--sm" aria-label={'移除' + g.name} onClick={() => toggleDraft(g.id)}><Icon name="close" size={16} /></button></li>)}</ul>}
      </div>
      <div className="wd-picker">
        <div className="work-dock"><h2>{chosen.length ? `搭配预览 · ${chosen.length} 件` : '搭配预览'}</h2><div className="dock-actions">
          {!!chosen.length && <button type="button" className="hud-btn hud-btn--ghost hud-btn--sm" onClick={() => setDraft([])}>清空</button>}
          <button type="button" className="hud-btn hud-btn--primary hud-btn--sm" disabled={!chosen.length} onClick={onSave}>保存搭配</button></div></div>
        {data.garments.length ? <ul className="wd-strip" aria-label="挑选衣物">{data.garments.map(g => <li key={g.id}>
          <button type="button" aria-pressed={draft.includes(g.id)} aria-label={(draft.includes(g.id) ? '移出搭配：' : '加入搭配：') + g.name} onClick={() => toggleDraft(g.id)}>
            <img src={blobUrl(g.thumb)} alt="" loading="lazy" /><span>{g.name}</span></button></li>)}</ul>
          : <p className="wd-muted">衣橱里还没有衣物。<a href="#wardrobe">去添加</a></p>}
        {!!data.outfits.length && <section className="wd-saved" aria-label="已保存的搭配"><h3 className="hud-eyebrow">已保存 · {data.outfits.length}</h3>
          <ul>{data.outfits.map(o => <li key={o.id} className="hud-row">
            <button type="button" className="wd-saved-open" onClick={() => setDraft(o.garmentIds.filter(id => data.garments.some(g => g.id === id)))} aria-label={'载入搭配 ' + o.name}>
              <span className="wd-saved-thumbs">{o.garmentIds.slice(0, 3).map(id => { const g = data.garments.find(x => x.id === id); return g && <img key={id} src={blobUrl(g.thumb)} alt="" />; })}</span>
              <b>{o.name}</b><small>{o.garmentIds.length} 件 · {new Date(o.updatedAt).toLocaleDateString('zh-CN')}</small></button>
            <button type="button" className="hud-btn hud-btn--ghost hud-btn--icon hud-btn--sm" aria-label={'删除搭配 ' + o.name} onClick={() => void dropOutfit(o)}><Icon name="close" size={16} /></button>
          </li>)}</ul></section>}
      </div>
    </div>
  </>;
}

function SaveOutfit({ count, onSave, onCancel }: { count: number; onSave: (name: string) => void; onCancel: () => void }) {
  const [name, setName] = useState('');
  return <form className="hud-form" onSubmit={e => { e.preventDefault(); onSave(name.trim() || `搭配 ${new Date().toLocaleDateString('zh-CN')}`); }}>
    <p className="hud-muted">当前搭配包含 {count} 件衣物，会和当前形象一起保存。</p>
    <label>搭配名称<input value={name} onChange={e => setName(e.target.value)} maxLength={30} placeholder="如：周一通勤" aria-label="搭配名称" autoFocus /></label>
    <div className="hud-actions"><button type="button" className="hud-btn hud-btn--ghost" onClick={onCancel}>取消</button><button type="submit" className="hud-btn hud-btn--primary">保存</button></div>
  </form>;
}
