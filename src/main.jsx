import {createApp,createSSRApp} from 'vue';import {bootSitePalette,STATIC_QUERY_HYDRATION} from '@phenomcanvas/ui-vue';
import './tailwind.css';import '@phenomcanvas/ui-vue/styles.css';import App from './App.jsx';import {makeRouter} from './router.js';
import {INDEX_FILE,slugFromPath,streamFile} from './term-stream.js';
bootSitePalette();const router=makeRouter();const root=document.getElementById('root');const app=(root.hasChildNodes()?createSSRApp:createApp)(App);app.provide(STATIC_QUERY_HYDRATION,true);
// 詞條頁：目前詞的內容由建置期嵌在該頁 HTML 裡（id=stream-data），全站詞條清單與各字母分段是同源的靜態 JSON。
const getJson=async(url)=>{const r=await fetch(url);if(!r.ok)throw new Error(`${url} ${r.status}`);return r.json()};
const streamEl=document.getElementById('stream-data');
const version=document.querySelector('meta[name="stream-version"]')?.content||'';
const withVersion=(url)=>version?`${url}?v=${version}`:url;
let streamData=null;
if(streamEl){
  const page=JSON.parse(streamEl.textContent);
  try{const index=(await getJson(withVersion(INDEX_FILE))).rows;streamData={...page,index,fetchLetter:(letter)=>getJson(withVersion(streamFile(letter)))};}catch(e){console.error(e);}
}else if(import.meta.env.DEV){
  const slug=slugFromPath(location.pathname);
  if(slug){
    const all=(await import('./data/generated/glossary-terms.json')).default;
    const term=all.terms.find(t=>t.slug===slug);
    if(term){
      const ps=(await import('./data/generated/glossary-paragraphs.json')).default;
      const {buildIndex,buildSegments,termWithParagraphs}=await import('./term-stream.js');const {createTermNav}=await import('./term-nav.js');
      const segments=buildSegments(all.terms,ps);const nav=createTermNav(all.terms)(term);
      streamData={id:term.slug,term:termWithParagraphs(term,ps),prev:nav.prev,next:nav.next,index:buildIndex(all.terms),fetchLetter:async(letter)=>segments.get(letter)};
    }
  }
}
// 清單取不到時不水合：伺服器端輸出的頁面維持原樣可讀。
if(streamEl&&!streamData){console.error('stream index unavailable');}else{
app.provide('streamData',streamData);app.use(router);await router.isReady();app.mount(root);}
