/* Editable PowerPoint export. All content is native text and shapes, never page screenshots. */
(()=>{
  const $=selector=>document.querySelector(selector);
  const clean=value=>String(value??'').replace(/\s+/g,' ').trim();
  const read=(root,selector)=>clean(root.querySelector(selector)?.textContent);
  const all=(root,selector)=>[...root.querySelectorAll(selector)];
  const palette={navy:'13243D',blue:'315FE1',light:'F4F7FC',line:'DCE5F2',muted:'60738F',ink:'172741',white:'FFFFFF',green:'16805B',red:'C83D3D'};
  let exporting=false,blobUrl=null,loading=null;

  function loadGenerator(){
    if(window.PptxGenJS)return Promise.resolve(window.PptxGenJS);
    if(loading)return loading;
    loading=new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      script.src='assets/pptxgen.bundle.js?v=3.12.0';
      script.onload=()=>window.PptxGenJS?resolve(window.PptxGenJS):reject(new Error('PPT 元件未正確載入。'));
      script.onerror=()=>reject(new Error('PPT 元件載入失敗，請檢查網路後重新整理。'));
      document.head.appendChild(script);
    }).catch(error=>{loading=null;throw error});
    return loading;
  }

  function clone(element){return element.cloneNode(true)}
  function block(title,element,context=''){return {title,element:clone(element),context}}
  function blocksFor(section){
    const wrapper=document.createElement('div');wrapper.innerHTML=section.html;
    const id=section.id,items=[];
    if(id==='executive'){
      all(wrapper,'.opx-result,.opx-columns > .opx-card,.opx-grid > .opx-card:not(.opx-import-card):not(.opx-result)').forEach(el=>items.push(block('',el)));
    }else if(id==='overview'){
      all(wrapper,'.v17-structure,.v17-feature,.v17-insight-cards > article').forEach(el=>items.push(block('',el)));
    }else if(id==='analysis'){
      const category=wrapper.querySelector('.opcat-card');
      if(category){
        const scope=read(category,'.opcat-scope');
        const summary=clone(category);
        all(summary,'.opcat-impact,.opcat-rank,.opcat-inventory,.opcat-table,.opcat-more').forEach(el=>el.remove());
        items.push({title:'全商品分類分析',element:summary,context:scope});
        all(category,'.opcat-impact,.opcat-rank,.opcat-table').forEach(el=>{
          const title=el.classList.contains('opcat-table')?'分類明細：'+(read(category,'.opcat-level button.active')||'目前層級'):'';
          items.push(block(title,el,scope));
        });
      }
      all(wrapper,'.v17-money,.v17-analysis-card').forEach(el=>items.push(block('',el)));
    }else if(id==='anomaly'){
      all(wrapper,'.ar519-panel,.opx-anomaly-head').forEach(el=>items.push(block('',el)));
    }else if(id==='compare'){
      const scope=read(wrapper,'.yoy-scope');
      all(wrapper,'.yoy-card:not(.yoy-upload-card)').filter(el=>!!el.querySelector('.yoy-table,.yoy-kpis')).forEach(el=>items.push(block('',el,scope)));
    }else if(id==='report'){
      all(wrapper,'.opx-report-cover,.opx-report-block').forEach(el=>items.push(block('',el)));
    }
    if(!items.length)items.push({title:section.title,element:wrapper,context:''});
    return items.map(item=>({...item,section:section.title,title:item.title||read(item.element,'h2,h3,h4')||section.title}));
  }

  const metricSelector='.opx-kpi,.opx-metric,.v17-structure-grid article,.v17-money-grid article,.opcat-kpis > div,.opcat-impact-item,.opcat-inventory-totals > div,.yoy-kpis > div,.opx-report-metrics > div';
  const rankSelector='.opx-row,.v17-rankrow,.ar519-row,.opcat-rank ol > li,.opx-report-rank > div,.v17-insight-cards > article';
  function metricsFor(el){
    return all(el,metricSelector).map(node=>({
      label:read(node,'.label span,small,span')||'指標',
      value:read(node,'b,strong')||'—',
      note:read(node,'em')
    })).filter(x=>x.label||x.value);
  }
  function ranksFor(el){
    return all(el,rankSelector).map(node=>({
      name:read(node,'.opx-name b,.copy b,.ar519-name b,span > b,:scope > span,h4')||read(node,'b')||clean(node.textContent).slice(0,80),
      value:read(node,'.opx-value,.v17-rankrow strong,.ar519-value b,li > strong,:scope > b,.opx-value b')||read(node,':scope > strong')||'—',
      note:read(node,'.opx-name small,.copy small,.ar519-meta,span > small')
    })).filter(x=>x.name);
  }
  function tablesFor(el){
    return all(el,'table').map(table=>({
      headers:all(table,'thead th').map(x=>clean(x.textContent)),
      rows:all(table,'tbody tr').map(tr=>all(tr,'td').map(td=>clean(td.textContent)))
    })).filter(x=>x.headers.length&&x.rows.length);
  }
  function paragraphsFor(el){
    const excluded=`${metricSelector},${rankSelector},table,form,.opcat-filters,.yoy-filters,.yoy-controls`;
    const notes=[];
    all(el,'p').forEach(p=>{
      if(p.closest(excluded))return;
      const parent=p.parentElement;
      const heading=parent&&read(parent,'h4');
      const value=(heading?heading+'：':'')+clean(p.textContent);
      if(value&&!notes.includes(value))notes.push(value);
    });
    return notes;
  }
  function infoFor(item){
    const el=item.element;
    const scope=item.context||read(el,'.opcat-scope,.yoy-scope,.opx-report-block-head p');
    const paragraphs=paragraphsFor(el);
    const intro=paragraphs.shift()||'';
    return {...item,scope,intro,paragraphs,metrics:metricsFor(el),ranks:ranksFor(el),tables:tablesFor(el)};
  }

  function createDeck(Generator){
    const pptx=new Generator();
    pptx.layout='LAYOUT_WIDE';
    pptx.author='OpsPilot';pptx.subject='可編輯營運分析';pptx.title='OpsPilot 營運分析';
    pptx.lang='zh-TW';
    pptx.theme={headFontFace:'Microsoft JhengHei',bodyFontFace:'Microsoft JhengHei',lang:'zh-TW'};
    return pptx;
  }
  function addText(slide,value,x,y,w,h,extra={}){
    slide.addText(clean(value),{x,y,w,h,fontFace:'Microsoft JhengHei',fontSize:13,color:palette.ink,margin:0,breakLine:false,vertAlign:'mid',...extra});
  }
  function shape(slide,pptx,x,y,w,h,fill,line=fill,radius=true){
    slide.addShape(radius?pptx.ShapeType.roundRect:pptx.ShapeType.rect,{x,y,w,h,rectRadius:.08,fill:{color:fill},line:{color:line,width:.7}});
  }
  function slideBase(pptx,section,title,context,sequence){
    const slide=pptx.addSlide();slide.background={color:palette.light};
    shape(slide,pptx,0,0,13.333,.16,palette.blue,palette.blue,false);
    addText(slide,'OpsPilot  /  '+section,.68,.33,11,.25,{fontSize:10,bold:true,color:palette.blue});
    addText(slide,title,.68,.76,12,.55,{fontSize:24,bold:true,color:palette.navy,breakLine:false});
    if(context)addText(slide,context,.7,1.36,11.85,.36,{fontSize:11,color:palette.muted,breakLine:false});
    shape(slide,pptx,.68,7.11,12,.015,palette.line,palette.line,false);
    addText(slide,'可在 PowerPoint 修改文字、數值與圖形',.7,7.18,9,.16,{fontSize:8,color:palette.muted});
    addText(slide,String(sequence).padStart(2,'0'),12.0,7.17,.62,.2,{fontSize:8,color:palette.muted,align:'right'});
    return slide;
  }
  function cover(pptx,built){
    const slide=pptx.addSlide();slide.background={color:palette.navy};
    shape(slide,pptx,.8,.85,1.1,.13,palette.blue,palette.blue,false);
    addText(slide,'OpsPilot',.8,1.2,11,.5,{fontSize:25,bold:true,color:palette.white});
    const title=built.integrated?'整合報告':built.comparing?'同期銷售對比':'本期營運分析';
    addText(slide,title,.8,2.4,11.8,1.1,{fontSize:42,bold:true,color:palette.white});
    addText(slide,'資料期間：'+built.period,.83,4.1,11.7,.6,{fontSize:18,color:'D8E6FF'});
    addText(slide,'銷售、出清、報廢與同期差異',.83,5.1,11.7,.5,{fontSize:14,color:'A9BFDF'});
  }
  function metricSlides(pptx,info,next){
    for(let offset=0;offset<info.metrics.length;offset+=8){
      const batch=info.metrics.slice(offset,offset+8);
      const slide=slideBase(pptx,info.section,info.title+(offset?'（續）':''),info.scope||info.intro,next());
      batch.forEach((m,index)=>{
        const col=index%4,row=Math.floor(index/4),x=.7+col*3.08,y=2.02+row*1.58;
        shape(slide,pptx,x,y,2.87,1.35,palette.white,palette.line);
        addText(slide,m.label,x+.18,y+.16,2.55,.26,{fontSize:11,bold:true,color:palette.muted});
        addText(slide,m.value,x+.18,y+.49,2.56,.47,{fontSize:m.value.length>18?15:20,bold:true,color:palette.navy,breakLine:false});
        if(m.note)addText(slide,m.note,x+.18,y+1.07,2.54,.18,{fontSize:9,color:palette.muted});
      });
      if(offset===0&&info.intro&&!info.scope)addText(slide,info.intro,.75,5.45,11.8,.7,{fontSize:12,color:palette.muted,breakLine:false});
    }
  }
  function noteSlides(pptx,info,next){
    const body=[...info.paragraphs];
    if(info.intro&&info.scope&&info.intro!==info.scope)body.unshift(info.intro);
    if(!body.length&&!info.metrics.length&&!info.ranks.length&&!info.tables.length)body.push(info.intro);
    const chunks=[];
    for(const paragraph of body){
      if(!paragraph)continue;
      for(let i=0;i<paragraph.length;i+=180)chunks.push(paragraph.slice(i,i+180));
    }
    for(let offset=0;offset<chunks.length;offset+=4){
      const slide=slideBase(pptx,info.section,info.title+(offset?'（續）':''),info.scope||(!info.metrics.length?info.intro:''),next());
      chunks.slice(offset,offset+4).forEach((item,i)=>{
        const y=1.9+i*1.25;
        shape(slide,pptx,.7,y,11.9,1.06,palette.white,palette.line);
        addText(slide,item,.95,y+.13,11.4,.8,{fontSize:14,breakLine:false,vertAlign:'mid'});
      });
    }
  }
  function rankSlides(pptx,info,next){
    for(let offset=0;offset<info.ranks.length;offset+=9){
      const batch=info.ranks.slice(offset,offset+9);
      const slide=slideBase(pptx,info.section,info.title+(offset?'（續）':''),info.scope||info.intro,next());
      batch.forEach((row,i)=>{
        const y=1.86+i*.55;
        shape(slide,pptx,.7,y,11.9,.47,i%2?palette.white:'ECF2FC',i%2?palette.line:'ECF2FC');
        addText(slide,String(offset+i+1).padStart(2,'0'),.88,y+.08,.52,.26,{fontSize:11,bold:true,color:palette.blue});
        addText(slide,row.name,1.54,y+.06,7.1,.28,{fontSize:12,bold:true,breakLine:false});
        addText(slide,row.value,9.1,y+.06,3.18,.3,{fontSize:13,bold:true,color:row.value.startsWith('-')?palette.red:palette.navy,align:'right',breakLine:false});
      });
    }
  }
  function tableSlides(pptx,info,next){
    for(const table of info.tables){
      const headers=table.headers,columns=headers.length,perPage=9;
      const usable=11.9,first=columns>=5?2.9:usable/columns;
      const widths=headers.map((_,i)=>i?((usable-first)/(columns-1)):first);
      for(let offset=0;offset<table.rows.length;offset+=perPage){
        const slide=slideBase(pptx,info.section,info.title+(offset?'（續）':''),info.scope||info.intro,next());
        const rows=[headers,...table.rows.slice(offset,offset+perPage)];
        rows.forEach((cells,rowIndex)=>{
          let x=.7;const y=1.87+rowIndex*.48;
          headers.forEach((_,col)=>{
            const w=widths[col];
            shape(slide,pptx,x,y,w,.48,rowIndex?rowIndex%2?palette.white:'F0F4FA':palette.navy,rowIndex?palette.line:palette.navy,false);
            addText(slide,cells[col]||'',x+.08,y+.04,w-.16,.4,{fontSize:columns>=7?9.5:11,bold:rowIndex===0,color:rowIndex?palette.ink:palette.white,breakLine:false});
            x+=w;
          });
        });
      }
    }
  }
  async function generate(built,Generator){
    const pptx=createDeck(Generator);cover(pptx,built);
    let page=0;const next=()=>++page;
    for(const section of built.sections){
      for(const item of blocksFor(section).map(infoFor)){
        metricSlides(pptx,item,next);
        noteSlides(pptx,item,next);
        rankSlides(pptx,item,next);
        tableSlides(pptx,item,next);
      }
    }
    if(!page)throw new Error('報告內容尚未產生，請確認資料後再試。');
    const blob=await pptx.write('blob');
    return {blob,pages:page+1};
  }
  function fileName(built){
    const type=built.integrated?'整合報告':built.comparing?'銷售對比':'營運分析';
    const period=clean(built.period).replace(/[^0-9]+/g,'_').replace(/^_|_$/g,'').slice(0,42)||new Date().toISOString().slice(0,10);
    return `OpsPilot_${type}_${period}.pptx`;
  }
  function dialog(){
    $('#opxPptDialog')?.remove();
    const layer=document.createElement('div');layer.id='opxPptDialog';layer.className='opx-pdf-dialog';
    layer.innerHTML='<div class="opx-pdf-panel" role="dialog" aria-modal="true" aria-labelledby="opxPptTitle"><h2 id="opxPptTitle">製作可編輯 PPT</h2><p id="opxPptStatus" role="status">正在整理報告…</p><div class="opx-pdf-actions" hidden><a class="opx-pdf-primary" id="opxPptDownload">下載 PPTX</a><button type="button" id="opxPptShare" hidden>分享／存到檔案</button></div><p class="opx-pdf-hint" hidden>下載後可在 PowerPoint 編輯文字、數值、表格和圖形。</p><button type="button" class="opx-pdf-close" id="opxPptClose" disabled>關閉</button></div>';
    document.body.appendChild(layer);return layer;
  }
  async function exportPpt(){
    if(exporting)return;
    const built=window.opsPilotBuildDocument?.('匯出 PPT');
    if(!built)return;
    exporting=true;built.root.remove();
    const layer=dialog(),status=layer.querySelector('#opxPptStatus'),close=layer.querySelector('#opxPptClose');
    const button=$('#opxApp .opx-ppt-btn');if(button)button.disabled=true;
    try{
      const Generator=await loadGenerator();
      const result=await generate(built,Generator);
      if(blobUrl)URL.revokeObjectURL(blobUrl);
      blobUrl=URL.createObjectURL(result.blob);
      const name=fileName(built),download=layer.querySelector('#opxPptDownload');
      download.href=blobUrl;download.download=name;
      const share=layer.querySelector('#opxPptShare');
      if(typeof File==='function'&&navigator.share&&navigator.canShare){
        const file=new File([result.blob],name,{type:'application/vnd.openxmlformats-officedocument.presentationml.presentation'});
        if(navigator.canShare({files:[file]})){
          share.hidden=false;
          share.onclick=async()=>{try{await navigator.share({files:[file],title:'OpsPilot 可編輯簡報'})}catch(error){if(error?.name!=='AbortError')status.textContent='無法開啟分享；請改按「下載 PPTX」。'}};
        }
      }
      layer.querySelector('.opx-pdf-actions').hidden=false;
      layer.querySelector('.opx-pdf-hint').hidden=false;
      status.textContent=`可編輯 PPT 已產生，共 ${result.pages} 張投影片。`;
    }catch(error){
      console.error('OpsPilot PPT export failed:',error);
      status.textContent=`PPT 產生失敗：${error?.message||'請重新整理後再試。'}`;
    }finally{
      exporting=false;if(button)button.disabled=false;
      close.disabled=false;close.onclick=()=>layer.remove();
    }
  }
  function init(){
    const actions=$('#opxApp .opx-actions');if(!actions){setTimeout(init,100);return}
    if(actions.querySelector('.opx-ppt-btn'))return;
    const button=document.createElement('button');button.type='button';button.className='opx-btn opx-ppt-btn';
    button.setAttribute('aria-label','匯出可編輯 PPT');
    button.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h5a2 2 0 0 1 0 4H8V8Zm0 4v4"/></svg><span>PPT</span>';
    button.addEventListener('click',exportPpt);actions.appendChild(button);
  }
  window.opsPilotExportPpt=exportPpt;
  window.addEventListener('beforeunload',()=>{if(blobUrl)URL.revokeObjectURL(blobUrl)});
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
