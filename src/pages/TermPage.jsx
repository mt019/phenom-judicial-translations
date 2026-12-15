// 詞條閱讀流：網址 /glossary/<德文詞>/（slug，百分比編碼）初始停在該詞，往下捲接後面的詞、往上捲接前面的詞，
// 每個詞呈現一個德文詞、各中譯，以及譯文中實際用到這個詞的原句。
// 目前詞的完整內容與前後各 3 項的清單由伺服器端輸出（SSR 時由 render 注入，水合時取自頁內 JSON 與共用清單），
// 其餘各項按字母分段載入。
import { computed, defineComponent, inject, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import { AccordionItem, ArticleLayout, ArticlePager, BookTree, ReadingStream, RunningHead, SiteHeader, useFontScale } from '@phenomcanvas/ui-vue';
import NotFound from '../NotFound.vue';
import { variantForms } from '../site-seo.js';
import { buildItems, createSegmentLoader, letterLabel, slugFromPath, termHref, windowTreeItems } from '../term-stream.js';

const MARK_STYLE = 'background:var(--tone-rose-bg);color:inherit;padding:0 .12em;border-radius:2px';

// 在 text 中標出 [a,b) 範圍；範圍無效時原樣輸出。
// 標色把命中詞切成另一個元素後，瀏覽器會在「門診部門（」與命中詞之間斷行，開括號落在行尾（站主 12-15「怪 wrap 醜」）；
// U+2060 擋不住元素交界的斷行。改把開括號與命中詞第一個字、命中詞最後一個字與其後的閉括號或標點，各包成不換行的一小段。
const OPENERS = /[（(「『《〈【]$/;
const CLOSERS = /^[）)」』》〉】，。、；：！？]+/;
const NOWRAP = 'white-space:nowrap';
function Marked({ text, range }) {
  const [a, b] = range && range.length === 2 ? range : [0, 0];
  if (b <= a || b > text.length) return <span>{text}</span>;
  let pre = text.slice(0, a);
  let post = text.slice(b);
  const hit = text.slice(a, b);
  const open = OPENERS.test(pre) ? pre.slice(-1) : '';
  if (open) pre = pre.slice(0, -1);
  const close = (post.match(CLOSERS) || [''])[0];
  if (close) post = post.slice(close.length);
  // 命中詞拆成首字、中段、末字（以空白分詞；單一個字時首末同一段）
  const words = hit.split(/(?<=\s)/);
  const first = open ? words.shift() : '';
  const last = close && words.length ? words.pop() : '';
  const mid = words.join('');
  const mark = (t) => (t ? <mark style={MARK_STYLE}>{t}</mark> : null);
  if (open && close && !mid && !last) {
    return <span>{pre}<span style={NOWRAP}>{open}{mark(first)}{close}</span>{post}</span>;
  }
  return (
    <span>
      {pre}
      {open ? <span style={NOWRAP}>{open}{mark(first)}</span> : null}
      {mark(mid)}
      {close ? <span style={NOWRAP}>{mark(last)}{close}</span> : null}
      {post}
    </span>
  );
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
        // 每條整單位換行（中譯不從中間斷開）；頓號跟在前一條尾端，不落行首。
        <span key={i} class="phenom-keep"><Marked text={k.text} range={k.hit} />{i < keywords.length - 1 ? '、' : ''}</span>
      ))}
    </>
  );
}

// 展開整段的狀態收在元件內：流內各項由 ReadingStream 快取渲染，頁層的狀態不會觸發重畫。
const Occurrence = defineComponent({
  name: 'TermOccurrence',
  props: { o: { type: Object, required: true }, paragraph: { type: Object, default: null }, uid: { type: String, required: true } },
  setup(props) {
    const open = ref(false);
    return () => {
      const o = props.o;
      const href = `${o.pdf}#page=${o.pdfPage}`;
      // 段落比整句多出可讀的前後文才給「展開整段」；與整句相同或只多幾個字時不給。
      const para = o.para && o.sentence && props.paragraph ? props.paragraph.text : null;
      const full = para && para.trim().length > o.sentence.trim().length + 10 ? para : null;
      const listed = !o.narrative;
      return (
        <li class="border-b border-line-soft py-3 last:border-b-0">
          <p class="text-token-base leading-relaxed text-ink">
            {o.keywords?.length ? <span class="mr-2 text-token-xs text-ink-faint">關鍵詞表</span> : o.outline ? <span class="mr-2 text-token-xs text-ink-faint">目次</span> : null}
            {listed && o.keywords?.length
              ? <KeywordLine keywords={o.keywords} />
              : o.para && o.sentence
                ? <Marked text={o.sentence} range={o.sentenceHit} />
                : <Marked text={o.snippet} range={o.hit} />}
          </p>
          {full ? (
            <AccordionItem id={props.uid} isOpen={open.value} onToggle={() => { open.value = !open.value; }} title={open.value ? '收起' : '展開整段'}>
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
    };
  },
});

const linkClass = 'text-accent underline decoration-line underline-offset-2';
// 德文複合詞可長到 39 個字元：窄螢幕縮一級字，並標 lang="de" 讓瀏覽器依德文規則斷字。
const TITLE_CLASS = 'font-display leading-tight';
// 標題字級依德文詞長度：打字機字面字寬約 0.7em，欄寬 44rem 在最大字級只放得下約 24 字。
// 20 字以內用最大一級，21–32 字小一級（28 字的 Amt für nationale Sicherheit 一行放得下），更長的再小一級並在空格換行。
const titleSize = (de) => {
  const n = String(de ?? '').length;
  if (n <= 20) return 'text-token-xl sm:text-token-2xl lg:text-token-3xl';
  if (n <= 32) return 'text-token-xl sm:text-token-2xl';
  return 'text-token-lg sm:text-token-xl';
};
// 德文標題的斷行：多字詞組只在空格換行，不斷字（hyphens-auto 配上 text-wrap: balance 會為了兩行等長把
// 「nationale」斷成 natio-／nale，站主 12-15「為何 wrap」）；單一個長複合詞放不下時才允許斷字。
const hyphenClass = (de) => {
  const words = String(de ?? '').trim().split(/\s+/);
  // 單字超過 18 字母（Gleichbehandlungsgebot）在手機欄寬放不下，不斷字就會被任意切開，這時才允許斷字。
  return words.length > 1 && words.every((w) => w.length <= 18) ? 'hyphens-manual' : 'hyphens-auto';
};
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

// 流內各項的錨點：slug 加段名（#Duldung--uses），同一頁內各詞不重複。
const sectionId = (termId, name) => `${termId}--${name}`;

// 單一詞條的目次（右欄）：用例、相關詞條、出處篇目。
function tocOf(term) {
  if (!term) return [];
  const groups = groupByCase(term.occurrences);
  const related = RELATED.map(([key, label]) => [key, label, term.related?.[key] || []]).filter(([, , items]) => items.length);
  const out = [];
  if (groups.length) {
    out.push({ id: sectionId(term.id, 'uses'), text: '譯文中的用例', level: 2 });
    for (const g of groups) out.push({ id: sectionId(term.id, `case-${g.key}`), text: `${g.title}（第 ${g.volume} 輯）`, level: 3 });
  }
  if (related.length) {
    out.push({ id: sectionId(term.id, 'related'), text: '相關詞條', level: 2 });
    for (const [key, label] of related) out.push({ id: sectionId(term.id, `related-${key}`), text: label, level: 3 });
  }
  if (groups.length) out.push({ id: sectionId(term.id, 'sources'), text: '出處篇目', level: 2 });
  return out;
}

// 流中一個詞的完整版。單頁網址的初始詞用 h1，其餘用 h3；節標題 h4、裁判與相關詞條分組 h5。
function TermEntry({ term, initial }) {
  const groups = groupByCase(term.occurrences);
  const others = variantForms(term);
  const total = term.occurrencesTotal ?? term.occurrences.length;
  const related = RELATED.map(([key, label]) => [key, label, term.related?.[key] || []]).filter(([, , items]) => items.length);
  const Title = initial ? 'h1' : 'h3';
  let seq = 0;
  return (
    <div class="border-b border-line-soft pb-10 pt-8" data-term-entry>
      <Title lang="de" class={`${TITLE_CLASS} ${titleSize(term.de)} ${hyphenClass(term.de)}`} data-stream-heading>{term.de}</Title>
      <ul class="mt-4">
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
          <h4 id={sectionId(term.id, 'uses')} class="mt-10 text-token-lg font-semibold text-ink">譯文中的用例</h4>
          <p class="mt-1 text-token-xs tabular-nums text-ink-muted">
            {total > term.occurrences.length ? `共 ${total} 筆，列出 ${term.occurrences.length} 筆` : `${term.occurrences.length} 筆`}
          </p>
          {groups.map((g) => (
            <section key={g.key}>
              <h5 id={sectionId(term.id, `case-${g.key}`)} class="mt-6 text-token-base font-semibold text-ink">
                {g.title}
                <span class="ml-2 text-token-xs font-normal tabular-nums text-ink-muted">第 {g.volume} 輯</span>
              </h5>
              <ol class="mt-1">
                {g.rows.map((o) => {
                  const uid = `${term.id}-o${seq++}`;
                  return <Occurrence key={uid} uid={uid} o={o} paragraph={term.paragraphs?.[o.para]} />;
                })}
              </ol>
            </section>
          ))}
        </section>
      ) : null}

      {related.length ? (
        <section>
          <h4 id={sectionId(term.id, 'related')} class="mt-10 text-token-lg font-semibold text-ink">相關詞條</h4>
          {related.map(([key, label, items]) => (
            <section key={key}>
              <h5 id={sectionId(term.id, `related-${key}`)} class="mt-4 text-token-base font-semibold text-ink">{label}</h5>
              <ul class="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-token-sm">
                {items.map((r) => (
                  <li key={r.id} class="phenom-keep min-w-0">
                    <a href={termHref(r.id)} class={linkClass}>{r.de}</a>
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
          <h4 id={sectionId(term.id, 'sources')} class="mt-10 text-token-lg font-semibold text-ink">出處篇目</h4>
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
    </div>
  );
}

// 流中一個詞的精簡版：德文詞、首個中譯、用例筆數，並連到單頁。內容尚未到達或載入失敗時也用這一版。
function TermBrief({ item, state, retry }) {
  return (
    <div class="border-b border-line-soft pb-6 pt-8" data-term-brief>
      <h3 lang="de" class={`font-display text-token-xl leading-tight ${hyphenClass(item.label)}`} data-stream-heading>
        <a href={item.href} class="hover:text-accent">{item.label}</a>
      </h3>
      <p class="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-token-sm text-ink-muted">
        {item.zh ? <span class="text-token-base text-ink">{item.zh}</span> : null}
        <span class="tabular-nums">{item.n} 筆用例</span>
      </p>
      {state === 'error' ? (
        <p class="mt-2 text-token-sm text-ink-muted">載入失敗。<button type="button" class="text-accent underline" onClick={retry}>重試</button></p>
      ) : null}
    </div>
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

// 載入時的定位：目前詞前後的項目換入內容後，ReadingStream 以視窗頂端那一項為準維持位置，
// 目前詞會被推離頂端。載入後的前幾秒內，讀者還沒有操作時，每一影格把目前詞校回書眉下方，
// 讀者一有捲動、點按或按鍵就停止。
function holdPosition(id) {
  const t0 = performance.now();
  const events = ['wheel', 'touchstart', 'keydown', 'pointerdown'];
  let done = false;
  const stop = () => {
    done = true;
    for (const name of events) window.removeEventListener(name, stop);
  };
  for (const name of events) window.addEventListener(name, stop, { passive: true });
  const tick = () => {
    if (done) return;
    if (performance.now() - t0 > 3500) { stop(); return; }
    const el = document.getElementById(id);
    if (el) {
      const want = parseFloat(getComputedStyle(el).scrollMarginTop) || 0;
      const diff = el.getBoundingClientRect().top - want;
      if (Math.abs(diff) > 2) window.scrollBy(0, diff);
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

// 網址列的 hash 取出 slug；編碼損壞時回傳空字串。
const decodeHash = (hash) => {
  try { return decodeURIComponent(hash.replace(/^#/, '')).normalize('NFC'); } catch { return ''; }
};

export default defineComponent({
  name: 'TermPage',
  setup() {
    const stream = inject('streamData', null);
    const { scale, setScale } = useFontScale();
    const mounted = ref(false);
    onMounted(() => { mounted.value = true; });
    const holdFrom = (id) => onMounted(() => holdPosition(id));
    // 單頁資料在載入時一次注入，站內換頁走整頁載入：pager 的點擊不交給 router。
    const leaveRouter = (e) => {
      if (e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.target.closest?.('a[href]')) e.stopPropagation();
    };
    if (!stream) {
      // 沒有對應詞條的 /glossary/<任意字串>/ 由主機回 404.html；這裡輸出與 404.html 預先渲染相同的畫面，水合才不會不符。
      return () => <NotFound />;
    }

    const rows = stream.index;
    const items = buildItems(rows, stream.id);
    const itemById = new Map(items.map((it) => [it.id, it]));
    const fullTree = items.map((it) => ({
      id: it.id,
      title: it.label,
      href: it.href,
      group: letterLabel(it.group),
      hint: it.zh || undefined,
    }));
    // 伺服器端與水合的第一次渲染只輸出目前詞前後的項目，掛載後才換成完整清單（兩端第一次渲染同一份）。
    const windowTree = windowTreeItems(fullTree, stream.id, (it) => it.group);
    const treeItems = computed(() => (mounted.value ? fullTree : windowTree));
    // 完整清單換入後，左欄的目前項位置改變，重新置中。
    const recenterNav = () => {
      const target = document.querySelector('nav[aria-label="德文詞條"] [data-leaf-active]');
      if (!target) return;
      let box = target.parentElement;
      while (box && box.scrollHeight <= box.clientHeight) box = box.parentElement;
      if (!box || box === document.body || box === document.documentElement) return;
      const wanted = Math.max(0, target.offsetTop - box.clientHeight / 2);
      if (Math.abs(box.scrollTop - wanted) > 8) box.scrollTop = wanted;
    };
    watch(mounted, (on) => { if (on) nextTick(recenterNav); });
    const loadSegment = createSegmentLoader(rows, stream.fetchLetter);
    const peekSegment = (key) => (key === `item:${stream.id}` ? { [stream.id]: stream.term } : null);

    // 連結 /glossary/<詞甲>/#<詞乙> 在載入時直接定位到詞乙；伺服器端與水合的第一次渲染都以單頁詞為中心，
    // 所以只改 initialId（起點捲動），不改 ssr.around。
    const hashId = typeof window !== 'undefined' ? decodeHash(location.hash) : '';
    const initialId = itemById.has(hashId) ? hashId : stream.id;

    holdFrom(initialId);
    // 以他詞的錨點進入時，網址換成該詞的單頁路徑。
    if (initialId !== stream.id) onMounted(() => history.replaceState(history.state, '', itemById.get(initialId).href));
    const streamRef = shallowRef(null);
    const activeId = ref(stream.id);
    const loaded = shallowRef(new Map([[stream.id, stream.term]]));
    const onLoaded = (_key, data) => {
      const next = new Map(loaded.value);
      for (const [id, term] of Object.entries(data)) next.set(id, term);
      loaded.value = next;
    };

    // 捲動時回寫網址：一律換成該詞的單頁路徑。
    const syncUrl = (item) => item.href;
    // 左欄點選：在流內捲到該項，到位後回寫網址（捲動期間 ReadingStream 不寫網址）。
    const selectTerm = async (id) => {
      await streamRef.value?.scrollTo(id);
      const item = itemById.get(id);
      if (item) history.replaceState(history.state, '', syncUrl(item));
    };
    // 網址列直接改 #<德文詞>（同一文件內的導覽）時，流內捲到該項。
    const onHashChange = () => {
      const id = decodeHash(location.hash);
      if (itemById.has(id) && id !== activeId.value) selectTerm(id);
    };
    onMounted(() => window.addEventListener('hashchange', onHashChange));
    onBeforeUnmount(() => window.removeEventListener('hashchange', onHashChange));
    const resolveAnchor = (raw) => (itemById.has(raw) ? raw : null);
    const interceptLink = (href) => {
      const slug = slugFromPath(href);
      return slug && itemById.has(slug) ? slug : null;
    };

    const head = computed(() => {
      const item = itemById.get(activeId.value);
      return item ? [{ label: letterLabel(item.group) }, { label: item.label }] : [{ label: '詞條' }];
    });
    const toc = computed(() => tocOf(loaded.value.get(activeId.value)));
    const pagerItem = (t, label) => (t ? { href: termHref(t.id), title: t.zh ? `${t.de}（${t.zh}）` : t.de, label } : null);

    return () => (
      <main
        id="main-content"
        class="min-h-screen bg-paper pb-10 text-ink"
        style={{ '--reader-scale': scale.value }}
        data-term-page
      >
        <SiteHeader back={null} currentTitle="德中法學關鍵詞索引" home={{ href: '/', label: '外國法裁判中譯索引' }} scale={scale.value} onScaleChange={setScale} />
        <ArticleLayout
          eyebrow="德中法學關鍵詞索引"
          eyebrowBack={{ href: '/glossary/', label: '德中法學關鍵詞索引' }}
          readingNav
          brandLabel="外國法裁判中譯索引"
          navBrand={<SiteLinks />}
          nav={(
            <BookTree
              items={treeItems.value}
              activeId={activeId.value}
              label="德文詞條"
              searchPlaceholder="搜尋德文詞…"
              linkWithSelect
              defaultExpanded="active"
              onSelect={selectTerm}
            />
          )}
          mobileNavLabel="詞條"
          tocLabel="本詞目次"
          tocItems={toc.value}
          tocKey={activeId.value}
          scanHeadings={false}
        >
          <RunningHead items={head.value} label="目前位置" />
          <ReadingStream
            ref={streamRef}
            items={items}
            loadSegment={loadSegment}
            peekSegment={peekSegment}
            ssr={{ around: stream.id, before: 3, after: 3, window: true }}
            initialId={initialId}
            activeId={activeId.value}
            syncUrl={syncUrl}
            resolveAnchor={resolveAnchor}
            interceptLink={interceptLink}
            {...{ 'onUpdate:activeId': (id) => { if (id) activeId.value = id; }, onLoaded }}
            v-slots={{
              item: ({ item, data }) => <TermEntry term={data} initial={item.id === stream.id} />,
              skeleton: ({ item, state, retry }) => <TermBrief item={item} state={state} retry={retry} />,
              'group-head': ({ group }) => (group ? <h2 id={`group-${group}`} data-stream-group class="stream-group">{group}</h2> : null),
            }}
          />
          {mounted.value ? null : (
            <div onClickCapture={leaveRouter}>
              <ArticlePager prev={pagerItem(stream.prev, '上一條')} next={pagerItem(stream.next, '下一條')} ariaLabel="上下詞條" />
            </div>
          )}
          <p class="mt-10 border-t border-line-soft pt-4 text-token-xs leading-relaxed text-ink-faint">
            原句出自司法院出版之外國法裁判中譯；本站非司法院網站。
          </p>
        </ArticleLayout>
      </main>
    );
  },
});
