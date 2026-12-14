import { useState } from 'react';
import { hosted } from '../cloud';
import { signOutPath } from './account';
import type { Account } from './account';

export function AccountPanel({ account, exit }: { account: Account; exit(): void }) {
  const { profile, remote } = account;
  const [name, setName] = useState(profile?.name ?? '');
  const [revision, setRevision] = useState(remote?.revisions.profile);
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState(false);
  return <section className="account-panel">
    <h3>{hosted ? '我的账号' : '本机档案'}</h3>
    {hosted ? <p>{remote?.email || account.error || '正在确认登录状态…'}</p> :
      <p>收纳箱和衣橱只保存在此浏览器。更换称呼或退出后，本机资料仍可打开。</p>}
    {profile && <form onSubmit={async e => {
      e.preventDefault();
      if (busy) return;
      setBusy(true);
      try {
        await account.save(name, revision);
        setRevision(v => (v ?? 0) + 1);
        setName(name.trim()); setFeedback('称呼已保存。');
      } catch (err) { setFeedback(err instanceof Error ? err.message : '保存失败，请稍后重试。'); }
      finally { setBusy(false); }
    }}>
      <label className="entry-field">我的称呼<input value={name} maxLength={20} autoComplete="nickname" onChange={e => { setName(e.target.value); setFeedback(''); }} /></label>
      <button type="submit" className="hud-btn" disabled={busy || profile.name === name}>保存称呼</button>
    </form>}
    {feedback && <p role="status">{feedback}</p>}
    {hosted && remote && <p>{account.error || '更换设备时请使用同一个 ChatGPT 账号。衣橱和收纳箱按账号分开保存，站点管理员可管理底层数据。'}</p>}
    {hosted && remote ? <a href={signOutPath} target="_top" className="hud-btn hud-btn--ghost">退出或切换账号</a> :
      profile && <button type="button" className="hud-btn hud-btn--ghost" onClick={() => { account.clearLocal(); exit(); }}>退出本机档案</button>}
  </section>;
}
