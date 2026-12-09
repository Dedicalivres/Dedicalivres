'use strict';
for(const detail of document.querySelectorAll('#packGrid details')){
 const load=()=>{if(!detail.open)return;for(const img of detail.querySelectorAll('img[data-detail-src]')){img.src=img.dataset.detailSrc;delete img.dataset.detailSrc;}};
 detail.addEventListener('toggle',load);load();
}
