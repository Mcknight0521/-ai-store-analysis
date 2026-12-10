/* Editable PowerPoint export. All content is native text and shapes, never page screenshots. */
(()=>{
  const $=selector=>document.querySelector(selector);
  const clean=value=>String(value??'').replace(/\s+/g,' ').trim();
  const read=(root,selector)=>clean(root.querySelector(selector)?.textContent);
  const all=(root,selector)=>[...root.querySelectorAll(selector)];
  const palette={navy:'203557',blue:'4772EE',light:'F1F5FD',line:'DCE5F0',muted:'6E809B',ink:'203557',white:'FFFFFF',green:'49B496',amber:'E0AA46',red:'D96A80',violet:'A183C7'};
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
      const current=wrapper.querySelector('.oi-page');
      if(current)items.push(block('本期洞察',current));
      else all(wrapper,'.v17-structure,.v17-feature,.v17-insight-cards > article').forEach(el=>items.push(block('',el)));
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
      all(wrapper,'.opx-anomaly-head,.opx-grid > .opx-section,.ar519-panel').forEach(el=>items.push(block('',el)));
    }else if(id==='compare'){
      const scope=read(wrapper,'.yoy-scope');
      all(wrapper,'.yoy-card:not(.yoy-upload-card)').filter(el=>!!el.querySelector('.yoy-table,.yoy-kpis')).forEach(el=>items.push(block('',el,scope)));
    }else if(id==='report'){
      all(wrapper,'.opx-report-cover,.opx-report-block').forEach(el=>items.push(block('',el)));
    }
    if(!items.length)items.push({title:section.title,element:wrapper,context:''});
    return items.map(item=>({...item,section:section.title,title:item.title||read(item.element,'h2,h3,h4')||section.title}));
  }

  const metricSelector='.opx-kpi,.opx-metric,.v17-structure-grid article,.v17-money-grid article,.v17-analysis-head .big,.opcat-kpis > div,.opcat-impact-item,.opcat-inventory-totals > div,.yoy-kpis > div,.opx-report-metrics > div';
  const rankSelector='.opx-row,.v17-rankrow,.ar519-row,.opcat-rank ol > li,.opx-report-rank > div,.v17-insight-cards > article,.oi-rank > li';
  function firstText(node,selectors){
    for(const selector of selectors){const value=read(node,selector);if(value)return value}
    return '';
  }
  function metricsFor(el){
    return all(el,metricSelector).map(node=>({
      label:read(node,'.label span,small,span')||'指標',
      value:read(node,'b,strong')||'—',
      note:read(node,'em')
    })).filter(x=>x.label||x.value);
  }
  function ranksFor(el){
    return all(el,rankSelector).map(node=>({
      name:node.parentElement?.classList.contains('opx-report-rank')?
        clean(node.querySelector(':scope > span')?.childNodes[0]?.textContent).replace(/^\d+\.\s*/,''):
        firstText(node,['.opx-name b','.copy b','.ar519-name b',':scope > div > b',':scope > span > b','h4',':scope > span','b'])||clean(node.textContent).slice(0,80),
      value:node.matches('.oi-rank > li')?read(node,':scope > div > small').split(' · ')[0]:
        firstText(node,['.opx-value','.v17-rankrow strong','.ar519-value b','li > strong',':scope > strong',':scope > b'])||'—',
      note:firstText(node,['.opx-name small','.copy small','.ar519-meta',':scope > span > small'])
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
    slide.addText(clean(value),{x,y,w,h,fontFace:'Microsoft JhengHei',fontSize:12,color:palette.ink,margin:0,vertAlign:'mid',fit:'shrink',...extra});
  }
  function shape(slide,pptx,x,y,w,h,fill,line=fill,radius=true,shadow=false){
    slide.addShape(radius?pptx.ShapeType.roundRect:pptx.ShapeType.rect,{
      x,y,w,h,rectRadius:.15,fill:{color:fill},line:{color:line,width:.6},
      ...(shadow?{shadow:{type:'outer',color:'8091AD',blur:1.6,angle:45,distance:1,opacity:.2}}:{})
    });
  }
  const pageLabels={executive:'總覽',overview:'洞察',analysis:'分析',anomaly:'異常',compare:'對比',report:'報告'};
  const frame={x:.54,y:1.53,w:12.25,h:5.33,gap:.18};
  const description='營業額、出清與報廢的結構拆解';
  function siteSlide(pptx,id,period,index,extra='',subtitle=description){
    const slide=pptx.addSlide();slide.background={color:palette.light};
    addText(slide,'ANALYSIS',.52,.22,4,.2,{fontSize:9,bold:true,color:palette.blue,charSpacing:1});
    const title=(pageLabels[id]||id)+(extra?'｜'+extra:'');
    addText(slide,title,.52,.49,11.5,.48,{fontSize:title.length>24?22:26,bold:true,color:palette.navy});
    addText(slide,subtitle,.54,.99,10.5,.22,{fontSize:9.5,color:palette.muted});
    shape(slide,pptx,.5,1.29,.68,.035,palette.blue,palette.blue,false);
    if(period)addText(slide,period,9.25,.42,3.54,.25,{fontSize:9.5,color:palette.muted,align:'right'});
    addText(slide,String(index).padStart(2,'0'),12.32,7.23,.42,.13,{fontSize:7.5,color:'9BA9BD',align:'right'});
    return slide;
  }
  function panel(slide,pptx,x,y,w,h,title,options={}){
    const dark=!!options.dark;
    shape(slide,pptx,x,y,w,h,dark?palette.navy:palette.white,dark?palette.navy:palette.line,true,true);
    if(title)addText(slide,title,x+.23,y+.17,w-.46,.31,{fontSize:options.titleSize||16,bold:true,color:dark?palette.white:palette.navy});
    if(options.sub)addText(slide,options.sub,x+.23,y+.52,w-.46,.24,{fontSize:9,color:dark?'C9D6EB':palette.muted});
  }
  function heading(slide,title,x,y){addText(slide,title,x,y,11,.29,{fontSize:15,bold:true,color:palette.navy})}
  function metricTiles(slide,pptx,items,x,y,w,cols=4,options={}){
    if(!items.length)return 0;
    const count=Math.min(items.length,options.max||8),rows=Math.ceil(count/cols),gap=.17,cardW=(w-gap*(cols-1))/cols,tileH=options.tileH||.83;
    const accents=[palette.blue,palette.green,palette.amber,palette.violet,palette.red,palette.blue];
    items.slice(0,count).forEach((item,i)=>{
      const xx=x+(i%cols)*(cardW+gap),yy=y+Math.floor(i/cols)*(tileH+gap);
      shape(slide,pptx,xx,yy,cardW,tileH,palette.white,palette.line,true,true);
      addText(slide,item.label,xx+.16,yy+.12,cardW-.32,.18,{fontSize:9,bold:true,color:palette.muted});
      addText(slide,item.value,xx+.16,yy+.36,cardW-.32,.32,{fontSize:item.value.length>17?15:20,bold:true,color:palette.navy});
      shape(slide,pptx,xx+.14,yy+tileH-.075,cardW-.28,.035,accents[i%accents.length],accents[i%accents.length],false);
    });
    return rows*tileH+(rows-1)*gap;
  }
  function numericValue(value){const matched=clean(value).replaceAll(',','').match(/-?\d+(?:\.\d+)?/);return matched?Math.abs(Number(matched[0])):0}
  function rankRows(slide,pptx,items,x,y,w,max=5,rowH=.47,tone=palette.blue,options={}){
    const rows=items.slice(0,max);
    if(!rows.length){addText(slide,'目前沒有可顯示的排行資料',x,y+.1,w,.35,{fontSize:10,color:palette.muted});return}
    const largest=Math.max(...rows.map(row=>numericValue(row.value)),1);
    rows.forEach((row,i)=>{
      const yy=y+i*rowH,barY=yy+rowH-.09;
      addText(slide,`${i+1}.  ${row.name}`,x,yy,w*.75,.24,{fontSize:options.large?12:10,bold:i===0,color:palette.navy});
      addText(slide,row.value,x+w*.75,yy,w*.25,.24,{fontSize:options.large?11:10,bold:true,color:row.value.startsWith('-')?palette.red:palette.navy,align:'right'});
      if(options.large&&row.note)addText(slide,row.note,x+.13,yy+.31,w-.13,.21,{fontSize:9.5,color:palette.muted});
      shape(slide,pptx,x,barY,w,.055,'E3EAF4','E3EAF4',false);
      const fraction=numericValue(row.value)/largest;
      if(fraction>0)shape(slide,pptx,x,barY,Math.max(.05,w*fraction),.055,row.value.startsWith('-')?palette.red:tone,row.value.startsWith('-')?palette.red:tone,false);
    });
  }
  function rowsPanel(slide,pptx,info,x,y,w,h,options={}){
    panel(slide,pptx,x,y,w,h,info?.title||'排行',{sub:info?.intro||''});
    const offset=info?.intro?.length ? .8 : .65;
    rankRows(slide,pptx,info?.ranks||[],x+.23,y+offset,w-.46,options.max||5,options.rowH||.43,options.tone||palette.blue);
  }
  function editableTable(slide,pptx,table,x,y,w,maxRows=5,options={}){
    if(!table?.headers?.length)return;
    const headers=table.headers,columns=headers.length,first=columns>4?w*.27:w*.38,other=(w-first)/Math.max(1,columns-1),rh=options.rowH||.4;
    const data=[headers,...table.rows.slice(0,maxRows)];
    data.forEach((cells,row)=>{
      let xx=x,yy=y+row*rh;
      headers.forEach((_,col)=>{
        const width=col?other:first;
        shape(slide,pptx,xx,yy,width,rh,row%2?'F6F9FD':palette.white,row?'E7EDF5':palette.line,false);
        addText(slide,cells[col]||'',xx+.07,yy+.05,width-.14,rh-.1,{fontSize:columns>=7?8:9.5,bold:row===0,color:row?palette.ink:palette.muted});
        xx+=width;
      });
    });
  }
  function noteLines(slide,notes,x,y,w,max=3,step=.55,color=palette.ink){
    notes.filter(Boolean).slice(0,max).forEach((note,i)=>addText(slide,note,x,y+i*step,w,step-.08,{fontSize:10.5,color}));
  }
  function pagesForExecutive(pptx,section,items,next,period){
    const result=items.find(x=>x.metrics.length)||items[0],ranks=items.filter(x=>x!==result&&x.ranks.length);
    const slide=siteSlide(pptx,'executive',period,next());
    heading(slide,result?.title||'本期營運結果',frame.x,frame.y);
    const tileHeight=metricTiles(slide,pptx,result?.metrics||[],frame.x,frame.y+.39,frame.w,4,{max:6});
    const lowerY=frame.y+.39+Math.max(tileHeight,.8)+.2,lowerH=Math.min(3.08,frame.y+frame.h-lowerY),half=(frame.w-frame.gap)/2;
    ranks.slice(0,2).forEach((info,i)=>rowsPanel(slide,pptx,info,frame.x+i*(half+frame.gap),lowerY,half,lowerH,{rowH:.39,tone:i?palette.amber:palette.blue}));
    if(!ranks.length)panel(slide,pptx,frame.x,lowerY,frame.w,lowerH,'匯入資料後顯示重點商品');
  }
  function pagesForCurrentOverview(pptx,root,next,period){
    const slide=siteSlide(pptx,'overview',period,next(),'營運結構');
    heading(slide,'營運結構指標',frame.x,frame.y);
    const summary=all(root,'.oi-summary > article').map(node=>({label:read(node,':scope > span'),value:read(node,':scope > b')||'—'}));
    all(root,'.oi-rate-grid > article').slice(0,2).forEach(node=>summary.push({label:read(node,':scope > span'),value:read(node,':scope > b')||'—'}));
    metricTiles(slide,pptx,summary,frame.x,frame.y+.38,frame.w,3,{max:6});
    const lowerY=frame.y+2.44,half=(frame.w-.28)/2;
    panel(slide,pptx,frame.x,lowerY,half,2.8,'本期重點洞察',{dark:true});
    const notes=all(root,'.oi-headline li').map(node=>clean(node.textContent));
    noteLines(slide,notes.map((note,i)=>`${i+1}. ${note}`),frame.x+.3,lowerY+.77,half-.6,3,.59,palette.white);
    panel(slide,pptx,frame.x+half+.28,lowerY,half,2.8,'三項分析方向');
    const details=all(root,'.oi-detail-grid > .oi-detail');
    const directions=details.map(node=>{
      const title=read(node,'.oi-detail-title h3'),rank=ranksFor(node)[0];
      return `${title}｜${rank?`${rank.name}  ${rank.value}`:read(node,'.oi-detail-title p')}`;
    });
    noteLines(slide,directions,frame.x+half+.56,lowerY+.77,half-.56,3,.59);
  }
  function pagesForOverview(pptx,items,next,period){
    const current=items.find(x=>x.element.classList?.contains('oi-page'));
    if(current){pagesForCurrentOverview(pptx,current.element,next,period);return}
    const slide=siteSlide(pptx,'overview',period,next(),'營運結構');
    const structure=items.find(x=>x.metrics.length),feature=items.find(x=>x.ranks.length);
    const other=items.filter(x=>x!==structure&&x!==feature);
    heading(slide,'營運結構指標',frame.x,frame.y);
    metricTiles(slide,pptx,structure?.metrics||[],frame.x,frame.y+.38,frame.w,3,{max:6});
    const y=frame.y+2.44,w=(frame.w-.28)/2;
    panel(slide,pptx,frame.x,y,w,2.8,'本期重點洞察',{dark:true});
    noteLines(slide,[feature?.intro,...other.map(x=>x.title+'：'+x.intro)],frame.x+.3,y+.76,w-.6,3,.58,palette.white);
    panel(slide,pptx,frame.x+w+.28,y,w,2.8,'三項分析方向');
    noteLines(slide,feature?.ranks?.slice(0,3).map(x=>`${x.name}  ${x.value}`)||[],frame.x+w+.56,y+.76,w-.56,3,.58);
  }
  function pagesForAnalysis(pptx,items,next,period){
    const summary=items.find(x=>x.title==='全商品分類分析');
    const category=items.find(x=>x.title.startsWith('分類明細'));
    const impact=items.find(x=>x.title.includes('毛利影響'));
    const money=items.find(x=>x.title==='金額總覽');
    if(summary?.metrics.length||category?.tables.length){
      const first=siteSlide(pptx,'analysis',period,next(),'分類結構',summary?.scope||description);
      heading(first,summary?.title||'全商品分類分析',frame.x,frame.y);
      const tileHeight=metricTiles(first,pptx,summary?.metrics||[],frame.x,frame.y+.4,frame.w,4,{max:4});
      const ty=frame.y+.4+Math.max(tileHeight,.82)+.2;
      panel(first,pptx,frame.x,ty,frame.w,frame.y+frame.h-ty,category?.title||'分類明細',{sub:'目前範圍前 5 名 ｜ '+(summary?.scope||'全部部門')});
      editableTable(first,pptx,category?.tables[0],frame.x+.22,ty+.91,frame.w-.44,5,{rowH:.42});
    }
    if(impact||money){
      const slide=siteSlide(pptx,'analysis',period,next(),'金額與毛利損失');
      heading(slide,money?.title||'金額總覽',frame.x,frame.y);
      metricTiles(slide,pptx,money?.metrics||[],frame.x,frame.y+.4,frame.w,4,{max:4});
      const iy=frame.y+1.52;
      panel(slide,pptx,frame.x,iy,frame.w,3.79,impact?.title||'出清與報廢的毛利影響',{sub:impact?.intro});
      metricTiles(slide,pptx,impact?.metrics||[],frame.x+.24,iy+.89,frame.w-.48,3,{max:6});
      noteLines(slide,impact?.paragraphs||[],frame.x+.29,iy+2.68,frame.w-.58,2,.42);
    }
    const extras=items.filter(x=>![summary,category,impact,money].includes(x)&&x.ranks.length)
      .sort((a,b)=>Number(!a.element.classList?.contains('v17-analysis-card'))-Number(!b.element.classList?.contains('v17-analysis-card')));
    extras.forEach((info,index)=>{
      const isSales=/營業額|銷售/.test(info.title),isClearance=/出清/.test(info.title),tone=isSales?palette.blue:isClearance?palette.amber:palette.red;
      const slide=siteSlide(pptx,'analysis',period,next(),info.title,info.scope||description);
      const primary=info.metrics[0];
      if(primary)metricTiles(slide,pptx,[primary],frame.x,frame.y,3.03,1);
      const ry=primary?frame.y+1.04:frame.y;
      panel(slide,pptx,frame.x,ry,frame.w,frame.y+frame.h-ry,info.ranks.length>5?'商品排行 Top 10':'商品排行 Top 5');
      rankRows(slide,pptx,info.ranks,frame.x+.3,ry+.64,frame.w-.6,10,info.ranks.length>5?.35:.7,tone);
    });
    if(!summary&&!impact&&!money&&!extras.length){
      const slide=siteSlide(pptx,'analysis',period,next());panel(slide,pptx,frame.x,frame.y,frame.w,frame.h,'目前沒有可分析的資料');
    }
  }
  function pagesForAnomaly(pptx,items,next,period){
    const panels=items.filter(x=>x.ranks.length),priority=panels.find(x=>/改善優先|優先商品/.test(x.title));
    const rates=panels.filter(x=>x!==priority),half=(frame.w-frame.gap)/2;
    if(!panels.length){
      const slide=siteSlide(pptx,'anomaly',period,next());
      panel(slide,pptx,frame.x,frame.y,frame.w,frame.h,'目前沒有可顯示的異常排行');
      return;
    }
    if(priority){
      const slide=siteSlide(pptx,'anomaly',period,next(),'改善優先商品 Top 5');
      panel(slide,pptx,frame.x,frame.y,frame.w,frame.h,'優先追查的商品');
      rankRows(slide,pptx,priority.ranks,frame.x+.3,frame.y+.78,frame.w-.6,5,.85,palette.red,{large:true});
    }
    for(let offset=0;offset<rates.length;offset+=2){
      const slide=siteSlide(pptx,'anomaly',period,next(),'出清率與報廢率觀察');
      const pair=rates.slice(offset,offset+2),width=pair.length===1?frame.w:half;
      pair.forEach((info,i)=>rowsPanel(slide,pptx,info,frame.x+i*(half+frame.gap),frame.y,width,frame.h,{rowH:.82,tone:i?palette.red:palette.blue}));
    }
  }
  function pagesForCompare(pptx,items,next,period){
    const info=items[0],slide=siteSlide(pptx,'compare',period,next(),'同期銷售差異 Top 10',info?.scope||description);
    panel(slide,pptx,frame.x,frame.y,frame.w,frame.h,info?.title||'同期銷售差異 Top 10');
    const mh=metricTiles(slide,pptx,info?.metrics||[],frame.x+.23,frame.y+.61,frame.w-.46,4,{max:4});
    editableTable(slide,pptx,info?.tables[0],frame.x+.23,frame.y+.72+mh,frame.w-.46,10,{rowH:.34});
  }
  function drawReportComparison(slide,pptx,info,x,y,w,h){
    panel(slide,pptx,x,y,w,h,info.title,{sub:info.scope});
    metricTiles(slide,pptx,info.metrics,x+.23,y+.88,w-.46,4,{max:4});
    const ranks=all(info.element,'.opx-report-rank'),half=(w-.7)/2;
    ranks.slice(0,2).forEach((node,i)=>{
      const xx=x+.23+i*(half+.24),yy=y+1.95;
      shape(slide,pptx,xx,yy,half,h-2.2,'F8FAFE',palette.line);
      addText(slide,read(node,'h4')||'差異排行',xx+.17,yy+.17,half-.34,.25,{fontSize:13,bold:true});
      rankRows(slide,pptx,ranksFor(node),xx+.17,yy+.61,half-.34,5,.51,i?palette.red:palette.blue);
    });
  }
  function pagesForReport(pptx,items,next,period){
    const cover=items.find(x=>x.element.classList?.contains('opx-report-cover'));
    const blocks=items.filter(x=>x!==cover),operations=blocks.find(x=>x.title.includes('本期營運')),
      comparison=blocks.find(x=>x.title.includes('同期銷售對比'));
    const slide=siteSlide(pptx,'report',period,next(),'本期營運報告');
    if(operations?.metrics.length){
      panel(slide,pptx,frame.x,frame.y,frame.w,frame.h,'本期結論');
      const mh=metricTiles(slide,pptx,operations.metrics,frame.x+.3,frame.y+.69,frame.w-.6,3,{max:6,tileH:.75});
      const notes=[operations.intro,...operations.paragraphs].filter(Boolean),ny=frame.y+mh+1.05;
      if(notes.length){
        addText(slide,'重點觀察與建議',frame.x+.3,ny,frame.w-.6,.3,{fontSize:15,bold:true});
        noteLines(slide,notes,frame.x+.3,ny+.39,frame.w-.6,Math.min(3,notes.length),.58);
      }
    }else if(comparison?.metrics.length){
      drawReportComparison(slide,pptx,comparison,frame.x,frame.y,frame.w,frame.h);
      return;
    }else{
      panel(slide,pptx,frame.x,frame.y,frame.w,frame.h,operations?.title||'本期營運尚未匯入',{sub:operations?.intro||''});
    }
    if(comparison?.metrics.length){
      const nextSlide=siteSlide(pptx,'report',period,next(),'同期比較',comparison.scope||description);
      drawReportComparison(nextSlide,pptx,comparison,frame.x,frame.y,frame.w,frame.h);
    }
  }
  function pagesForGeneric(pptx,id,items,next,period){
    const half=(frame.w-frame.gap)/2;
    for(let offset=0;offset<items.length;offset+=2){
      const slide=siteSlide(pptx,id,period,next());
      items.slice(offset,offset+2).forEach((info,i)=>{
        const x=frame.x+i*(half+frame.gap);
        rowsPanel(slide,pptx,info,x,frame.y,half,frame.h,{tone:i?palette.amber:palette.blue});
      });
    }
  }
  async function generate(built,Generator){
    const pptx=createDeck(Generator);let page=0;const next=()=>++page;
    for(const section of built.sections){
      const items=blocksFor(section).map(infoFor);
      if(section.id==='executive')pagesForExecutive(pptx,section,items,next,built.period);
      else if(section.id==='overview')pagesForOverview(pptx,items,next,built.period);
      else if(section.id==='analysis')pagesForAnalysis(pptx,items,next,built.period);
      else if(section.id==='anomaly')pagesForAnomaly(pptx,items,next,built.period);
      else if(section.id==='compare')pagesForCompare(pptx,items,next,built.period);
      else if(section.id==='report')pagesForReport(pptx,items,next,built.period);
      else pagesForGeneric(pptx,section.id,items,next,built.period);
    }
    if(!page)throw new Error('報告內容尚未產生，請確認資料後再試。');
    return {blob:await pptx.write('blob'),pages:page};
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
