// DATA — 由 jirs-foreign-law 資料倉 sync（scripts/sync_canvas.py）。
// 德國聯邦憲法法院裁判選輯第 6–18 輯的德中法學關鍵詞索引，候選工作表（非定稿辭典）。
import { computed, defineComponent, nextTick, onMounted, ref, shallowRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { Library, Shuffle } from 'lucide-vue-next';
import {
  AppearanceMenu,
  DashboardLayout,
  FontSizeControl,
  SearchField,
  useFontScale,
  useTabParam,
} from '@phenomcanvas/ui-vue';
import data from '../data/generated/glossary.json';
import termIndex from '../data/generated/glossary-index.json';
import thinUses from '../data/generated/glossary-thin.json';
import TermRow from './_jirs-glossary/TermRow';
import { FacetFilterBar as FacetBar } from '@phenomcanvas/ui-vue';
import ClusterView from './_jirs-glossary/ClusterView';
import RulingsView from './_jirs-glossary/RulingsView';
import QuizView from './_jirs-glossary/QuizView';
import { buildFacets, passFacets, mulberry32 } from './_jirs-glossary/glossary-util';

const TABS = [
  { id: 'search', label: '檢索' },
  { id: 'cluster', label: '聚落' },
  { id: 'rulings', label: '多譯裁決' },
  { id: 'quiz', label: '測驗' },
  { id: 'about', label: '關於' },
];

const LIST_CAP = 400;
const termIdOf = (t) => termIndex.formToId[t.de] || null;
// 內容單薄的詞條（thinUses 有鍵）不開單頁，用例列在該列。
const isThin = (id) => id !== null && Object.prototype.hasOwnProperty.call(thinUses, id);
const termHref = (t) => {
  const id = termIdOf(t);
  return id && !isThin(id) ? `/glossary/${id}/` : null;
};

export default defineComponent({
  name: 'LegalGlossary',
  setup() {
  const {scale, setScale: setScale} = useFontScale();
  const [tab, setTab] = useTabParam('tab', 'search');
  const q = ref('');
  const setQ = next => { if (termId.value) showAll(); q.value = typeof next === 'function' ? next(q.value) : next; };
  const drawn = ref(null);
  const setDrawn = next => { drawn.value = typeof next === 'function' ? next(drawn.value) : next; };

  const { 術語: terms, 裁決: rulings, 來源卷次對照: legend, 摘要, 來源, 狀態說明 } = data;
  const stats = computed(() => 摘要.裁決統計);

  const facets = computed(() => buildFacets(摘要));
  const sel = ref((() => Object.fromEntries(facets.value.map((f) => [f.key, new Set()])))());
  const setSel = next => { sel.value = typeof next === 'function' ? next(sel.value) : next; };

  const toggleFacet = (key, val) => { if (termId.value) showAll(); setSel((prev) => {
    const next = new Set(prev[key]);
    next.has(val) ? next.delete(val) : next.add(val);
    return { ...prev, [key]: next };
  }); };
  const clearFacet = (key) => { if (termId.value) showAll(); setSel((prev) => ({ ...prev, [key]: new Set() })); };
  const clearAll = () => { if (termId.value) showAll(); setSel(Object.fromEntries(facets.value.map((f) => [f.key, new Set()]))); };

  // 聚落頁的「篩此類」跳回檢索：只留該軸該值，其餘清空，切到檢索頁。
  const jumpToSearch = (key, val) => {
    setSel(Object.fromEntries(facets.value.map((f) => [f.key, f.key === key ? new Set([val]) : new Set()])));
    setQ('');
    setDrawn(null);
    setTab('search');
  };

  // ?term=<編號>：只顯示該詞條的列。水合後才讀網址，伺服器端與首次渲染一律是完整列表。
  const route = useRoute();
  const router = useRouter();
  const termId = ref('');
  const openUses = shallowRef(new Set());
  const toggleUses = (id) => {
    const next = new Set(openUses.value);
    if (next.has(id)) next.delete(id); else next.add(id);
    openUses.value = next;
  };
  const applyTermParam = () => {
    const raw = route.query.term;
    const id = (Array.isArray(raw) ? raw[0] : raw) || '';
    if (!id || !terms.some((t) => termIdOf(t) === id)) { termId.value = ''; return; }
    termId.value = id;
    q.value = '';
    setSel(Object.fromEntries(facets.value.map((f) => [f.key, new Set()])));
    openUses.value = new Set([...openUses.value, `term-${id}`]);
    nextTick(() => document.getElementById(`term-${id}`)?.scrollIntoView({ block: 'start' }));
  };
  onMounted(applyTermParam);
  watch(() => route.query.term, () => { if (typeof window !== 'undefined') applyTermParam(); });
  const showAll = () => {
    termId.value = '';
    const query = { ...route.query };
    delete query.term;
    router.replace({ query });
  };

  const filtered = computed(() => {
    if (termId.value) return terms.filter((t) => termIdOf(t) === termId.value);
    const needle = q.value.trim().toLowerCase();
    return terms.filter((t) => {
      if (!passFacets(t, facets.value, sel.value)) return false;
      if (!needle) return true;
      return t.de.toLowerCase().includes(needle) || t.zh.includes(q.value.trim());
    });
  });

  // 隨機翻閱：從當前篩選結果抽一組，種子取結果長度＋當前抽數，避免用 Math.random 也能連抽不同。
  const draw = () => {
    if (!filtered.value.length) return;
    const seed = (filtered.value.length * 2654435761 + (drawn.value ? drawn.value._n + 1 : 1)) >>> 0;
    const i = Math.floor(mulberry32(seed)() * filtered.value.length);
    setDrawn({ ...filtered.value[i], _n: drawn.value ? drawn.value._n + 1 : 1 });
  };

  return () => {
    return (
    <div data-glossary-root>
    <DashboardLayout
      scale={scale.value}
      back={{ href: 'https://phenomcanvas.com/', label: '' }}
      backIndexHref="https://phenomcanvas.com/all"
      headerRight={<><AppearanceMenu /><FontSizeControl scale={scale.value} onChange={setScale} /></>}
      eyebrow="德語法學譯語表"
      eyebrowBack={{ href: '/', label: '外國法裁判中譯索引' }}
      title="德中法學關鍵詞索引"
      titleClassName="font-display"
      summary="德國聯邦憲法法院裁判選輯第 6–18 輯附錄的德中／中德關鍵詞索引，彙整成一份可檢索的雙語對照。這是候選工作表，非權威定稿：含真正異譯、跨輯用語差異與待裁決項。"
      tabs={{ label: '視圖', value: tab.value, onChange: setTab, items: TABS }}
      refreshKey={tab.value}
      /* 這頁整欄都是密集文字列（術語表、裁決），是閱讀型而非寬表格型；在較寬視窗給抬頭／
         分頁／內文一條更往內的共同左基準線，貼著頁緣讀起來累。 */
      leftRailTop={
        <div class="mb-4 border-b border-line-soft pb-4">
          <a href="/"
            class="inline-flex items-center gap-2 text-token-sm text-ink-muted transition-colors duration-fast hover:text-accent">
            <Library size={15} class="text-ink-faint" /> 外國法裁判中譯索引 →
          </a>
          <p class="mt-1 text-token-xs leading-relaxed text-ink-faint">本表出自德國選輯，回到全套裁判譯文與案件索引。</p>
        </div>
      }
    >
      {tab.value === 'search' ? (
        <section class="max-w-3xl space-y-4">
          <h2 class="sr-only">檢索</h2>
          <div class="flex flex-wrap items-center gap-2">
            <SearchField
              value={q.value} onChange={setQ}
              placeholder="搜尋德文或中文術語…"
              class="min-w-0 flex-1 sm:max-w-md"
            />
            <button
              type="button" onClick={draw}
              class="inline-flex shrink-0 items-center gap-1.5 rounded-token-md border border-line px-2.5 py-2 text-token-xs text-ink-muted transition-colors duration-fast hover:border-accent hover:text-accent"
            >
              <Shuffle size={14} /> 隨機一詞
            </button>
          </div>

          {drawn.value ? (
            <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-l-2 border-accent pl-3">
              <span class="text-token-base font-semibold text-ink">{drawn.value.de}</span>
              <span class="text-token-base text-ink-muted">{drawn.value.zh}</span>
              <span class="text-token-xs text-ink-faint">{drawn.value.類型} · 卷 {drawn.value.卷次.join('、')}</span>
            </div>
          ) : null}

          <FacetBar facets={facets.value} sel={sel.value} onToggle={toggleFacet} onClear={clearFacet} onClearAll={clearAll} />

          <p class="text-token-xs tabular-nums text-ink-muted">
            {filtered.value.length} / {terms.length} 組
            {termId.value ? <> · <a href="/glossary/" onClick={(e) => { e.preventDefault(); showAll(); }} class="text-accent underline decoration-line underline-offset-2">顯示全部詞條</a></> : null}
          </p>

          <ul>
            {(() => {
              const shown = new Set();
              return filtered.value.slice(0, LIST_CAP).map((t, i) => {
                const id = termIdOf(t);
                const thin = isThin(id);
                // 同一詞條有多列時，用例只掛在第一列。
                const first = thin && !shown.has(id);
                if (thin) shown.add(id);
                const rowId = first ? `term-${id}` : null;
                return (
                  <TermRow
                    key={`${t.de}-${t.zh}-${i}`} t={t} href={termHref(t)}
                    rowId={rowId} uses={first ? thinUses[id] : null}
                    open={first && openUses.value.has(rowId)} onToggle={toggleUses}
                  />
                );
              });
            })()}
          </ul>
          {filtered.value.length > LIST_CAP ? (
            <p class="pt-2 text-token-xs text-ink-faint">只顯示前 {LIST_CAP} 組；縮小篩選或輸入關鍵字以進一步篩選。</p>
          ) : null}
          {filtered.value.length === 0 ? (
            <p class="pt-2 text-token-sm text-ink-muted">目前篩選沒有符合的術語；放寬條件或清除篩選。</p>
          ) : null}
        </section>
      ) : null}

      {tab.value === 'cluster' ? <ClusterView terms={terms} 摘要={摘要} onJump={jumpToSearch} /> : null}

      {tab.value === 'rulings' ? <RulingsView rulings={rulings} stats={stats.value} /> : null}

      {tab.value === 'quiz' ? <QuizView terms={terms} /> : null}

      {tab.value === 'about' ? (
        <section class="max-w-3xl space-y-5">
          <h2 class="text-token-lg font-semibold text-ink">關於這份譯語表</h2>
          <p class="text-token-base leading-relaxed text-ink-muted">
            {來源.名稱}，涵蓋{來源.涵蓋卷次}，母體為{來源.母體}。共
            <strong class="mx-1 font-semibold tabular-nums text-ink">{摘要.術語對數}</strong>組去重後的德中對照，其中
            <strong class="mx-1 font-semibold tabular-nums text-ink">{摘要.多譯德詞數}</strong>個德文術語有多個中譯，
            已於「多譯裁決」逐一處理。
          </p>
          <p class="border-l-2 border-line pl-3 text-token-sm leading-relaxed text-ink-muted">{狀態說明}</p>
          <div>
            <h2 class="mb-2 text-token-lg font-semibold text-ink">來源卷次</h2>
            <ul>
              {Object.entries(legend).map(([sid, info]) => (
                <li key={sid} class="flex gap-3 border-b border-line-soft py-1.5 text-token-sm text-ink-muted last:border-b-0">
                  <span class="w-14 shrink-0 tabular-nums text-ink">第 {info.卷} 輯</span>
                  <span>{info.索引}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : null}
    </DashboardLayout>
    </div>
  );
  };
  },
});
