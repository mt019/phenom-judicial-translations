// 詞條單頁：一個德文詞、各中譯，以及譯文中實際用到這個詞的原句。
// 資料只來自該頁自己的初始狀態（SSR 時由 render 注入，水合時由頁內 JSON 取得），不進共用 bundle。
import { defineComponent, inject, shallowRef } from 'vue';
import { AccordionItem } from '@phenomcanvas/ui-vue';
import { variantForms } from '../site-seo.js';

const MARK_STYLE = 'background:var(--tone-rose-bg);color:inherit;padding:0 .12em;border-radius:2px';

// 在 text 中標出 [a,b) 範圍；範圍無效時原樣輸出。
function Marked({ text, range }) {
  const [a, b] = range && range.length === 2 ? range : [0, 0];
  if (b <= a || b > text.length) return <span>{text}</span>;
  return <span>{text.slice(0, a)}<mark style={MARK_STYLE}>{text.slice(a, b)}</mark>{text.slice(b)}</span>;
}

// 整段內的命中位置：在段落文字中找到該句，再加上句內的命中偏移；找不到就不標色。
function paragraphRange(o, text) {
  if (!o.sentence || !o.sentenceHit) return null;
  const at = text.indexOf(o.sentence);
  return at < 0 ? null : [at + o.sentenceHit[0], at + o.sentenceHit[1]];
}

function Occurrence({ o, listed, paragraph, open, onToggle, id }) {
  const href = `${o.pdf}#page=${o.pdfPage}`;
  const translators = (o.translator || []).join('、');
  const full = o.para && o.sentence && paragraph ? paragraph.text : null;
  return (
    <li class="border-b border-line-soft py-3 last:border-b-0">
      <p class="text-token-base leading-relaxed text-ink">
        {o.para && o.sentence
          ? <Marked text={o.sentence} range={o.sentenceHit} />
          : <Marked text={o.snippet} range={o.hit} />}
      </p>
      {full ? (
        <AccordionItem id={id} isOpen={open} onToggle={onToggle} title={open ? '收起' : '展開整段'}>
          <p class="text-token-sm leading-relaxed text-ink-muted" data-paragraph>
            <Marked text={full} range={paragraphRange(o, full)} />
          </p>
        </AccordionItem>
      ) : null}
      <p class="mt-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-token-xs text-ink-muted">
        <a href={href} target="_blank" rel="noopener" class="text-accent underline decoration-line underline-offset-2">{o.title}</a>
        {translators ? <span>譯者 {translators}</span> : null}
        <span class="tabular-nums">第 {o.volume} 輯</span>
        <span class="tabular-nums">刊本第 {o.printedPage} 頁</span>
        {listed ? <span class="text-ink-faint">關鍵詞表</span> : null}
      </p>
    </li>
  );
}

export default defineComponent({
  name: 'TermPage',
  setup() {
    const term = inject('termData', null);
    // 整段預設收合；以該筆原句的序號為鍵。
    const openIds = shallowRef(new Set());
    const toggle = (id) => {
      const next = new Set(openIds.value);
      if (next.has(id)) next.delete(id); else next.add(id);
      openIds.value = next;
    };
    return () => {
      if (!term) {
        return (
          <main class="min-h-screen bg-paper px-6 py-16 text-ink">
            <p class="text-token-base">找不到這個詞條。<a class="text-accent underline" href="/glossary/">回德中法學關鍵詞索引</a></p>
          </main>
        );
      }
      const body = term.occurrences.filter((o) => o.narrative);
      const keywordList = term.occurrences.filter((o) => !o.narrative);
      const others = variantForms(term);
      const total = term.occurrencesTotal ?? term.occurrences.length;
      return (
        <main class="min-h-screen bg-paper text-ink" data-term-page>
          <div class="mx-auto max-w-3xl px-4 py-8 sm:px-6">
            <nav aria-label="路徑" class="text-token-xs text-ink-muted">
              <a href="/" class="hover:text-accent">外國法裁判中譯索引</a>
              <span class="mx-2 text-ink-faint">/</span>
              <a href="/glossary/" class="hover:text-accent">德中法學關鍵詞索引</a>
            </nav>
            <h1 class="mt-5 text-token-2xl font-semibold text-ink" style="font-family:inherit">{term.de}</h1>
            <ul class="mt-3">
              {term.translations.map((t) => (
                <li key={t.zh} class="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 border-b border-line-soft py-2 last:border-b-0">
                  <span class="text-token-lg text-ink">{t.zh}</span>
                  {t.standard ? <span class="text-token-xs font-semibold text-accent">標準譯</span> : null}
                  {t.volumes?.length ? <span class="text-token-xs tabular-nums text-ink-faint">第 {t.volumes.join('、')} 輯</span> : null}
                </li>
              ))}
            </ul>
            {others.length ? (
              <p class="mt-3 text-token-sm text-ink-muted">異寫：{others.join('、')}</p>
            ) : null}
            {term.type || term.domains?.length ? (
              <p class="mt-1 text-token-xs text-ink-faint">{[term.type, ...(term.domains || [])].filter(Boolean).join(' · ')}</p>
            ) : null}

            {term.occurrences.length ? (
              <>
            <h2 class="mt-10 text-token-lg font-semibold text-ink">譯文中的用例</h2>
            <p class="mt-1 text-token-xs tabular-nums text-ink-muted">
              {total > term.occurrences.length ? `共 ${total} 筆，列出 ${term.occurrences.length} 筆` : `${term.occurrences.length} 筆`}
            </p>
            <ol class="mt-2">
              {body.map((o, i) => <Occurrence key={`b${i}`} id={`b${i}`} o={o} listed={false} paragraph={term.paragraphs?.[o.para]} open={openIds.value.has(`b${i}`)} onToggle={toggle} />)}
              {keywordList.map((o, i) => <Occurrence key={`k${i}`} id={`k${i}`} o={o} listed={true} paragraph={term.paragraphs?.[o.para]} open={openIds.value.has(`k${i}`)} onToggle={toggle} />)}
            </ol>

              </>
            ) : null}

            <p class="mt-10 border-t border-line-soft pt-4 text-token-xs leading-relaxed text-ink-faint">
              原句出自司法院出版之外國法裁判中譯；本站非司法院網站。
            </p>
            <p class="mt-3 text-token-sm">
              <a href="/glossary/" class="text-accent underline decoration-line underline-offset-2">回德中法學關鍵詞索引</a>
            </p>
          </div>
        </main>
      );
    };
  },
});
