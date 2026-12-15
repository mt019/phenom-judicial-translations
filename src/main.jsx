import {createApp,createSSRApp} from 'vue';import {bootSitePalette,STATIC_QUERY_HYDRATION} from '@phenomcanvas/ui-vue';
import './tailwind.css';import '@phenomcanvas/ui-vue/legacy/0.1.31/styles.css';import App from './App.jsx';import {makeRouter} from './router.js';
bootSitePalette();const router=makeRouter();const root=document.getElementById('root');const app=(root.hasChildNodes()?createSSRApp:createApp)(App);app.provide(STATIC_QUERY_HYDRATION,true);
// 詞條頁的資料由建置期嵌在該頁 HTML 裡（id=term-data），不經共用 bundle。
const termEl=document.getElementById('term-data');
let termData=termEl?JSON.parse(termEl.textContent):null;
if(!termData&&import.meta.env.DEV){const m=location.pathname.match(/^\/glossary\/(t\d+)\/?$/);if(m){const all=(await import('./data/generated/glossary-terms.json')).default;termData=all.terms.find(t=>t.id===m[1])??null;if(termData){const ps=(await import('./data/generated/glossary-paragraphs.json')).default;const {createTermNav}=await import('./term-nav.js');termData={...termData,...createTermNav(all.terms)(termData),paragraphs:Object.fromEntries(termData.occurrences.filter(o=>o.para&&ps[o.para]).map(o=>[o.para,{text:ps[o.para].text}]))};}}}
app.provide('termData',termData);app.use(router);await router.isReady();app.mount(root);
