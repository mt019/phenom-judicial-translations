// 一列術語：德詞左、中譯與 meta 右。密集列非卡片。
// 德文術語不用 font-accent（其子集缺空格，多字詞會破字）；用 body 字即可。
// 窄屏：主標 basis-full 先佔滿一行，meta 落到次行靠左，不與德中詞擠成一團。
import { AccordionItem } from '@phenomcanvas/ui-vue';

const MARK_STYLE = 'background:var(--tone-rose-bg);color:inherit;padding:0 .12em;border-radius:2px';

function Marked({ text, range }) {
  const [a, b] = range && range.length === 2 ? range : [0, 0];
  if (b <= a || b > text.length) return <span>{text}</span>;
  return <span>{text.slice(0, a)}<mark style={MARK_STYLE}>{text.slice(a, b)}</mark>{text.slice(b)}</span>;
}

// 內容單薄的詞條不開單頁：用例放進同一列的開關，展開後列出原句與出處。
function Uses({ uses }) {
  return (
    <ol class="mt-1 border-l border-line-soft pl-3">
      {uses.map((o, i) => (
        <li key={i} class="py-2">
          <p class="text-token-sm leading-relaxed text-ink"><Marked text={o.s} range={o.h} /></p>
          <p class="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-token-xs text-ink-muted">
            <a href={`${o.f}#page=${o.g}`} target="_blank" rel="noopener" class="text-accent underline decoration-line underline-offset-2">{o.t}</a>
            {o.r ? <span>譯者 {o.r}</span> : null}
            <span class="tabular-nums">第 {o.v} 輯</span>
            <span class="tabular-nums">刊本第 {o.p} 頁</span>
            {o.k ? <span class="text-ink-faint">關鍵詞表</span> : null}
          </p>
        </li>
      ))}
    </ol>
  );
}

export default function TermRow({ t, showType = false, href = null, rowId = null, uses = null, open = false, onToggle = null }) {
  return (
    <li id={rowId || undefined} class="border-b border-line-soft py-2.5 last:border-b-0">
      <div class="flex flex-wrap items-baseline gap-x-4 gap-y-1 sm:justify-between">
        <div class="min-w-0 basis-full sm:basis-auto">
          {href
            ? <a href={href} class="text-token-base font-semibold text-ink underline decoration-line underline-offset-2 hover:text-accent">{t.de}</a>
            : <span class="text-token-base font-semibold text-ink">{t.de}</span>}
          <span class="mx-2 text-ink-faint">·</span>
          <span class={`text-token-base ${t.雜訊 ? 'text-ink-faint line-through' : 'text-ink-muted'}`}>{t.zh}</span>
          {t.是標準譯 ? <span class="ml-2 text-token-xs font-semibold text-accent">標準</span> : null}
        </div>
        <div class="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-token-xs text-ink-faint">
          {showType && t.類型 ? <span class="text-ink-muted">{t.類型}</span> : null}
          {t.方向?.length ? <span>{t.方向.join('/')}</span> : null}
          <span class="tabular-nums">卷 {t.卷次.join('、')}</span>
          <span class="tabular-nums">×{t.出現次數}</span>
        </div>
      </div>
      {t.標準中譯 && !t.是標準譯 && !t.雜訊 ? (
        <div class="mt-1 text-token-xs text-ink-muted">標準作「{t.標準中譯}」</div>
      ) : null}
      {uses && uses.length ? (
        <AccordionItem id={rowId} isOpen={open} onToggle={onToggle} title={`用例 ${uses.length} 筆`}>
          <Uses uses={uses} />
        </AccordionItem>
      ) : null}
    </li>
  );
}
