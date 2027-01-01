(() => {
 const q=matchMedia('(prefers-color-scheme: dark)');
 const apply=()=>{
  let p={};
  try { p=JSON.parse(localStorage.getItem('dedi27-13:prefs') || '{}') || {}; } catch {}
  Object.assign(document.documentElement.dataset,{
   tone:p.theme==='night'||(p.theme!=='day'&&q.matches)?'night':'day',
   contrast:p.contrast===true?'1':'0',reading:p.reading===true?'1':'0',
   text:['large','larger'].includes(p.text)?p.text:'normal'
  });
 };
 apply(); q.addEventListener?.('change',apply);
 window.addEventListener('storage',e=>{if(e.key==='dedi27-13:prefs'||e.key===null)apply()});
})();
