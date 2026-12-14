// Spaces and invisible formatting controls alone should never become a record's label.
export const hasVisibleText = (value: string) => /[^\s\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}]/u.test(value);

export function readableName(raw: string) {
  const name = raw.normalize('NFC').trim();
  if (!hasVisibleText(name)) throw new Error('请输入你的称呼，或选择上方的快捷入口。');
  if (name.length > 20 || /[\u0000-\u001f\u007f]/.test(name)) throw new Error('请使用 1 至 20 个字的称呼。');
  return name;
}
