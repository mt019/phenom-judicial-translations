// 詞條單頁：一個德文詞、各中譯，以及譯文中實際用到這個詞的原句。
// 資料只來自該頁自己的初始狀態（SSR 時由 render 注入，水合時由頁內 JSON 取得），不進共用 bundle。
import { defineComponent, inject, onMounted, shallowRef } from 'vue';
import { AccordionItem, ArticleLayout, ArticlePager, SiteHeader, useFontScale } from '@phenomcanvas/ui-vue';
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

// 關鍵詞表的命中：條目以「、」相接成一行，命中的那一條標色。
function KeywordLine({ keywords }) {
  return (
    <>
      {keywords.map((k, i) => (
        <span key={i}>{i > 0 ? '、' : ''}<Marked text={k.text} range={k.hit} /></span>
      ))}
    </>
  );
}

function Occurrence({ o, paragraph, open, onToggle, id }) {
  const href = `${o.pdf}#page=${o.pdfPage}`;
  const full = o.para && o.sentence && paragraph ? paragraph.text : null;
  const listed = !o.narrative;
  return (
    <li class="border-b border-line-soft py-3 last:border-b-0">
      <p class="text-token-base leading-relaxed text-ink">
        {listed ? <span class="mr-2 text-token-xs text-ink-faint">關鍵詞表</span> : null}
        {listed && o.keywords?.length
          ? <KeywordLine keywords={o.keywords} />
          : o.para && o.sentence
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
        <a href={href} target="_blank" rel="noopener" class="text-accent underline decoration-line underline-offset-2">PDF 第 {o.pdfPage} 頁</a>
        <span class="tabular-nums">刊本第 {o.printedPage} 頁</span>
      </p>
    </li>
  );
}

const termHref = (id, page) => (page ? `/glossary/${id}/` : `/glossary/?term=${id}`);
const linkClass = 'text-accent underline decoration-line underline-offset-2';
const RELATED = [
  ['keyword', '同篇關鍵詞表'],
  ['sameZh', '同一中譯'],
  ['domain', '同一領域'],
];

// 依裁判分組（以 PDF 檔號為鍵），組內敘述句在前、關鍵詞表在後；組與組依首次出現的次序。
function groupByCase(occurrences) {
  const groups = new Map();
  for (const o of occurrences) {
    const key = o.pfid || o.title;
    if (!groups.has(key)) groups.set(key, { key, title: o.title, volume: o.volume, translator: o.translator || [], pdf: o.pdf, rows: [] });
    groups.get(key).rows.push(o);
  }
  for (const g of groups.values()) g.rows = [...g.rows.filter((o) => o.narrative), ...g.rows.filter((o) => !o.narrative)];
  return [...groups.values()];
}

function TermNav({ term }) {
  const list = term.letterTerms || [];
  return (
    <nav aria-label={`${term.letter} 開頭的詞條`} data-term-nav>
      <p class="mb-2 font-accent text-token-xs uppercase tracking-[0.12em] text-ink-faint">{term.letter} 開頭的詞條</p>
      <ul>
        {list.map((t) => {
          const current = t.id === term.id;
          return (
            <li key={t.id}>
              <a
                href={termHref(t.id, t.page)}
                aria-current={current ? 'page' : undefined}
                class={['block min-w-0 rounded-sm px-2 py-1 leading-snug transition-colors duration-fast', current ? 'text-accent' : 'text-ink hover:text-accent']}
                style={current ? 'background:var(--tone-rose-bg)' : undefined}
              >
                <span class="block truncate text-token-sm">{t.de}</span>
                {t.zh ? <span class={['block truncate text-token-xs', current ? 'text-accent' : 'text-ink-muted']}>{t.zh}</span> : null}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function SiteLinks() {
  return (
    <nav aria-label="站內導覽" class="mb-3 border-b border-line-soft pb-3 text-token-sm">
      <ul class="space-y-1">
        <li><a href="/" class="block truncate text-ink hover:text-accent">外國法裁判中譯索引</a></li>
        <li><a href="/glossary/" class="block truncate text-ink hover:text-accent">德中法學關鍵詞索引</a></li>
      </ul>
    </nav>
  );
}

// 把目前詞條捲到左欄可視範圍中央（只動左欄自己的捲動容器，不動頁面）。
function centerCurrent() {
  for (const el of document.querySelectorAll('[data-term-nav] [aria-current="page"]')) {
    if (!el.offsetParent) continue;
    let box = el.parentElement;
    while (box && !(box.scrollHeight > box.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
    if (!box) continue;
    box.scrollTop += el.getBoundingClientRect().top - box.getBoundingClientRect().top - box.clientHeight / 2;
  }
}

export default defineComponent({
  name: 'TermPage',
  setup() {
    const term = inject('termData', null);
    const { scale, setScale } = useFontScale();
    // 整段預設收合；以該筆原句的序號為鍵。
    const openIds = shallowRef(new Set());
    const toggle = (id) => {
      const next = new Set(openIds.value);
      if (next.has(id)) next.delete(id); else next.add(id);
      openIds.value = next;
    };
    onMounted(centerCurrent);
    // 單頁資料在載入時一次注入，站內換頁走整頁載入：pager 的點擊不交給 router。
    const leaveRouter = (e) => {
      if (e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.target.closest?.('a[href]')) e.stopPropagation();
    };
    return () => {
      if (!term) {
        return (
          <main class="min-h-screen bg-paper px-6 py-16 text-ink">
            <p class="text-token-base">找不到這個詞條。<a class="text-accent underline" href="/glossary/">回德中法學關鍵詞索引</a></p>
          </main>
        );
      }
      const groups = groupByCase(term.occurrences);
      const others = variantForms(term);
      const total = term.occurrencesTotal ?? term.occurrences.length;
      const related = RELATED.map(([key, label]) => [key, label, term.related?.[key] || []]).filter(([, , items]) => items.length);
      const tocItems = [];
      if (groups.length) {
        tocItems.push({ id: 'uses', text: '譯文中的用例', level: 2 });
        for (const g of groups) tocItems.push({ id: `case-${g.key}`, text: `${g.title}（第 ${g.volume} 輯）`, level: 3 });
      }
      if (related.length) {
        tocItems.push({ id: 'related', text: '相關詞條', level: 2 });
        for (const [key, label] of related) tocItems.push({ id: `related-${key}`, text: label, level: 3 });
      }
      if (groups.length) tocItems.push({ id: 'sources', text: '出處篇目', level: 2 });
      let seq = 0;
      const pagerItem = (t, label) => (t ? { href: termHref(t.id, true), title: t.zh ? `${t.de}（${t.zh}）` : t.de, label } : null);
      return (
        <main
          id="main-content"
          class="min-h-screen bg-paper pb-10 text-ink"
          style={{ '--reader-scale': scale.value }}
          data-term-page
        >
          <SiteHeader back={null} home={{ href: '/', label: '外國法裁判中譯索引' }} scale={scale.value} onScaleChange={setScale} />
          <ArticleLayout
            eyebrow="德中法學關鍵詞索引"
            eyebrowBack={{ href: '/glossary/', label: '德中法學關鍵詞索引' }}
            title={term.de}
            navBrand={<SiteLinks />}
            nav={<TermNav term={term} />}
            mobileNavLabel="詞條"
            tocLabel="本頁目次"
            tocItems={tocItems}
            tocKey={term.id}
          >
            <ul>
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

            {groups.length ? (
              <section>
                <h2 id="uses" class="mt-10 text-token-lg font-semibold text-ink">譯文中的用例</h2>
                <p class="mt-1 text-token-xs tabular-nums text-ink-muted">
                  {total > term.occurrences.length ? `共 ${total} 筆，列出 ${term.occurrences.length} 筆` : `${term.occurrences.length} 筆`}
                </p>
                {groups.map((g) => (
                  <section key={g.key}>
                    <h3 id={`case-${g.key}`} class="mt-6 text-token-base font-semibold text-ink">
                      {g.title}
                      <span class="ml-2 text-token-xs font-normal tabular-nums text-ink-muted">第 {g.volume} 輯</span>
                    </h3>
                    <ol class="mt-1">
                      {g.rows.map((o) => {
                        const id = `o${seq++}`;
                        return <Occurrence key={id} id={id} o={o} paragraph={term.paragraphs?.[o.para]} open={openIds.value.has(id)} onToggle={toggle} />;
                      })}
                    </ol>
                  </section>
                ))}
              </section>
            ) : null}

            {related.length ? (
              <section>
                <h2 id="related" class="mt-10 text-token-lg font-semibold text-ink">相關詞條</h2>
                {related.map(([key, label, items]) => (
                  <section key={key}>
                    <h3 id={`related-${key}`} class="mt-4 text-token-base font-semibold text-ink">{label}</h3>
                    <ul class="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-token-sm">
                      {items.map((r) => (
                        <li key={r.id} class="min-w-0">
                          <a href={termHref(r.id, r.page)} class={linkClass}>{r.de}</a>
                          {r.zh ? <span class="ml-1.5 text-token-xs text-ink-muted">{r.zh}</span> : null}
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </section>
            ) : null}

            {groups.length ? (
              <section>
                <h2 id="sources" class="mt-10 text-token-lg font-semibold text-ink">出處篇目</h2>
                <ul class="mt-2">
                  {groups.map((g) => (
                    <li key={g.key} class="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 border-b border-line-soft py-2 text-token-sm last:border-b-0">
                      <a href={g.pdf} target="_blank" rel="noopener" class={linkClass}>{g.title}</a>
                      <span class="text-token-xs tabular-nums text-ink-muted">第 {g.volume} 輯</span>
                      {g.translator.length ? <span class="text-token-xs text-ink-muted">譯者 {g.translator.join('、')}</span> : null}
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            <p class="mt-10 border-t border-line-soft pt-4 text-token-xs leading-relaxed text-ink-faint">
              原句出自司法院出版之外國法裁判中譯；本站非司法院網站。
            </p>
            <div onClickCapture={leaveRouter}>
              <ArticlePager prev={pagerItem(term.prev, '上一條')} next={pagerItem(term.next, '下一條')} ariaLabel="上下詞條" />
            </div>
          </ArticleLayout>
        </main>
      );
    };
  },
});
