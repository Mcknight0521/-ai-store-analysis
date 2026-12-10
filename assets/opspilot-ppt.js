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

  const metricSelector='.opx-kpi,.opx-metric,.v17-structure-grid article,.v17-money-grid article,.opcat-kpis > div,.opcat-impact-item,.opcat-inventory-totals > div,.yoy-kpis > div,.opx-report-metrics > div';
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
    slide.addText(clean(value),{x,y,w,h,fontFace:'Microsoft JhengHei',fontSize:13,color:palette.ink,margin:0,breakLine:false,vertAlign:'mid',...extra});
  }
  function shape(slide,pptx,x,y,w,h,fill,line=fill,radius=true){
    slide.addShape(radius?pptx.ShapeType.roundRect:pptx.ShapeType.rect,{x,y,w,h,rectRadius:.08,fill:{color:fill},line:{color:line,width:.7}});
  }
  const pageLabels={executive:['總覽','PERIOD RESULT'],overview:['洞察','INSIGHTS'],analysis:['分析','ANALYSIS'],anomaly:['異常','ANOMALY'],compare:['對比','YEAR OVER YEAR'],report:['報告','REPORT']};
  const frame={x:.55,y:1.6,w:12.23,h:5.3,gap:.18};
  function siteSlide(pptx,id,period,index,extra=''){
    const slide=pptx.addSlide();slide.background={color:'F3F6FA'};
    shape(slide,pptx,0,0,13.333,.58,palette.white,'E6EBF1',false);
    shape(slide,pptx,.23,.09,.39,.39,'426CEB','426CEB');
    addText(slide,'▥',.31,.13,.22,.26,{fontSize:14,bold:true,color:palette.white,align:'center'});
    addText(slide,'OpsPilot',.74,.12,2.2,.34,{fontSize:17,bold:true,color:palette.navy});
    const [name,eyebrow]=pageLabels[id]||[id.toUpperCase(),id.toUpperCase()];
    addText(slide,eyebrow,.57,.73,8,.19,{fontSize:9,bold:true,color:'5D7AC2',charSpacing:1});
    addText(slide,name+(extra?' '+extra:''),.55,.96,11,.47,{fontSize:25,bold:true,color:palette.navy});
    if(period)addText(slide,period,8.05,.8,4.73,.25,{fontSize:9,color:palette.muted,align:'right',fit:'shrink'});
    addText(slide,'OpsPilot  •  '+name,.55,7.17,10,.16,{fontSize:8,color:'8E9BB0'});
    addText(slide,String(index).padStart(2,'0'),12.22,7.16,.55,.18,{fontSize:8,color:'8E9BB0',align:'right'});
    return slide;
  }
  function panel(slide,pptx,x,y,w,h,title,options={}){
    const dark=!!options.dark;
    shape(slide,pptx,x,y,w,h,dark?palette.navy:palette.white,dark?palette.navy:'DFE7F3');
    if(options.kicker)addText(slide,options.kicker,x+.2,y+.14,w-.4,.15,{fontSize:8,bold:true,color:dark?'B5C9EC':'5F7DC2',charSpacing:1});
    if(title)addText(slide,title,x+.2,y+(options.kicker?.39:.19),w-.4,.35,{fontSize:options.titleSize||17,bold:true,color:dark?palette.white:palette.navy,fit:'shrink'});
    if(options.sub)addText(slide,options.sub,x+.2,y+(options.kicker?.75:.59),w-.4,.28,{fontSize:10,color:dark?'C2D4EB':palette.muted,fit:'shrink'});
  }
  function metricTiles(slide,pptx,items,x,y,w,cols=4,options={}){
    if(!items.length)return;
    const rows=Math.ceil(Math.min(items.length,8)/cols),gap=.11,cardW=(w-gap*(cols-1))/cols;
    const tileH=options.tileH||.78;
    items.slice(0,8).forEach((item,i)=>{
      const col=i%cols,row=Math.floor(i/cols),xx=x+col*(cardW+gap),yy=y+row*(tileH+gap),dark=!!options.dark;
      shape(slide,pptx,xx,yy,cardW,tileH,dark?'21395B':'F8FAFE',dark?'3B5272':'E5EBF4');
      addText(slide,item.label,xx+.13,yy+.11,cardW-.26,.18,{fontSize:9.5,bold:true,color:dark?'BBD0E8':'74849B',fit:'shrink'});
      addText(slide,item.value,xx+.13,yy+.36,cardW-.26,.29,{fontSize:item.value.length>17?13:17,bold:true,color:dark?palette.white:palette.navy,fit:'shrink'});
    });
    return rows*tileH+(rows-1)*gap;
  }
  function rankRows(slide,pptx,items,x,y,w,max=5,rowH=.45){
    const rows=items.slice(0,max);
    if(!rows.length){addText(slide,'目前沒有可顯示的排行資料',x,y,w,.4,{fontSize:11,color:palette.muted});return}
    rows.forEach((row,i)=>{
      const yy=y+i*rowH;
      if(i)shape(slide,pptx,x,yy-.04,w,.008,'E8EDF4','E8EDF4',false);
      shape(slide,pptx,x,yy+.015,.27,.27,i===0?'F4E2AA':'EFF3F8',i===0?'F4E2AA':'EFF3F8');
      addText(slide,String(i+1),x+.03,yy+.05,.21,.18,{fontSize:9,bold:true,align:'center',color:i===0?'7C5C16':'687A93'});
      addText(slide,row.name,x+.38,yy+.01,w*.63-.38,.32,{fontSize:10.5,bold:true,fit:'shrink'});
      addText(slide,row.value,x+w*.65,yy+.01,w*.35,.32,{fontSize:10.5,bold:true,color:row.value.startsWith('-')?palette.red:palette.navy,align:'right',fit:'shrink'});
    });
  }
  function rowsPanel(slide,pptx,info,x,y,w,h,options={}){
    panel(slide,pptx,x,y,w,h,(info?.title||'排行').replace(/Top\s*10/gi,'前 5 名'),{kicker:options.kicker||'TOP 5',sub:info?.intro||''});
    rankRows(slide,pptx,info?.ranks||[],x+.21,y+1.18,w-.42,options.max||5,options.rowH||.43);
  }
  function editableTable(slide,pptx,table,x,y,w,maxRows=5,options={}){
    if(!table?.headers?.length)return;
    const headers=table.headers,columns=headers.length,first=columns>4?w*.28:w*.36,other=(w-first)/(columns-1),rh=options.rowH||.4;
    const data=[headers,...table.rows.slice(0,maxRows)];
    data.forEach((cells,row)=>{
      let xx=x,yy=y+row*rh;
      headers.forEach((_,col)=>{
        const width=col?other:first;
        shape(slide,pptx,xx,yy,width,rh,row?'F8FAFE':'EDF3FC',row?'E5EBF4':'DCE6F4',false);
        addText(slide,cells[col]||'',xx+.07,yy+.055,width-.14,rh-.11,{fontSize:columns>=7?8.5:10,bold:row===0,color:row?'273B59':'536989',fit:'shrink'});
        xx+=width;
      });
    });
  }
  function noteLines(slide,notes,x,y,w,max=2){
    notes.filter(Boolean).slice(0,max).forEach((note,i)=>{
      addText(slide,note,x,y+i*.43,w,.35,{fontSize:10.5,color:palette.muted,fit:'shrink'});
    });
  }
  function pagesForExecutive(pptx,section,items,next,period){
    const result=items.find(x=>x.metrics.length)||items[0];
    const rest=items.filter(x=>x!==result);
    const slide=siteSlide(pptx,'executive',period,next());
    const y=frame.y,h=result?.metrics.length>4?2.15:1.62;
    panel(slide,pptx,frame.x,y,frame.w,h,result?.title||'本期營運結果',{kicker:'PERIOD RESULT'});
    metricTiles(slide,pptx,result?.metrics||[],frame.x+.22,y+.83,frame.w-.44,4,{tileH:.75});
    const half=(frame.w-frame.gap)/2,lowerY=y+h+frame.gap,lowerH=frame.h-h-frame.gap;
    rest.slice(0,2).forEach((info,i)=>rowsPanel(slide,pptx,info,frame.x+i*(half+frame.gap),lowerY,half,lowerH));
    for(let offset=2;offset<rest.length;offset+=2){
      const more=siteSlide(pptx,'executive',period,next(),'重點排行');
      rest.slice(offset,offset+2).forEach((info,i)=>rowsPanel(more,pptx,info,frame.x+i*(half+frame.gap),frame.y,half,frame.h));
    }
  }
  function pagesForCurrentOverview(pptx,root,next,period){
    const slide=siteSlide(pptx,'overview',period,next());
    const intro=root.querySelector('.oi-intro');
    panel(slide,pptx,frame.x,frame.y,frame.w,2.2,read(intro,'h2')||'本期營運摘要',{
      kicker:'OPERATING STRUCTURE',sub:read(intro,'p')
    });
    const summary=all(root,'.oi-summary > article').map(node=>({
      label:read(node,':scope > span'),value:read(node,':scope > b')||'—'
    }));
    metricTiles(slide,pptx,summary,frame.x+.2,frame.y+1.12,frame.w-.4,4,{tileH:.76});
    const notes=all(root,'.oi-headline li').map(node=>clean(node.textContent)).slice(0,3),ny=frame.y+2.38;
    panel(slide,pptx,frame.x,ny,frame.w,1.47,read(root,'.oi-headline h3')||'本期看到了什麼',{kicker:'INSIGHTS'});
    notes.forEach((note,i)=>addText(slide,'• '+note,frame.x+.22,ny+.69+i*.24,frame.w-.44,.22,{fontSize:9.5,color:palette.ink,fit:'shrink'}));
    const ry=ny+1.65,rates=all(root,'.oi-rate-grid > article').slice(0,2);
    panel(slide,pptx,frame.x,ry,frame.w,frame.h-(ry-frame.y),read(root,'.oi-rate-section h3')||'出清、報廢分開看',{kicker:'ACTUAL RATES'});
    const rw=(frame.w-.5)/2;
    rates.forEach((node,i)=>{
      const x=frame.x+.2+i*(rw+.1);
      addText(slide,read(node,':scope > span'),x,ry+.76,rw,.18,{fontSize:9.5,color:palette.muted,fit:'shrink'});
      addText(slide,read(node,':scope > b')||'—',x,ry+.95,rw,.26,{fontSize:16,bold:true,color:palette.navy});
    });
    const details=all(root,'.oi-detail-grid > .oi-detail');
    if(!details.length)return;
    const more=siteSlide(pptx,'overview',period,next(),'銷售與損耗結構');
    const gap=.15,w=(frame.w-gap*2)/3,cardH=4.25;
    details.slice(0,3).forEach((node,i)=>{
      const x=frame.x+i*(w+gap),title=read(node,'.oi-detail-title h3');
      panel(more,pptx,x,frame.y,w,cardH,title,{kicker:read(node,'.oi-detail-title span')||'TOP 3',sub:read(node,'.oi-detail-title p'),titleSize:14});
      rankRows(more,pptx,ranksFor(node),x+.2,frame.y+1.25,w-.4,3,.68);
      const foot=read(node,'.oi-detail-foot');
      if(foot)addText(more,foot,x+.2,frame.y+3.65,w-.4,.37,{fontSize:9,color:palette.muted,fit:'shrink'});
    });
    const bottom=frame.y+cardH+frame.gap;
    panel(more,pptx,frame.x,bottom,frame.w,frame.h-cardH-frame.gap,read(root,'.oi-data-note h3')||'資料範圍');
    addText(more,read(root,'.oi-data-note p'),frame.x+.2,bottom+.46,frame.w-.4,.26,{fontSize:9.5,color:palette.muted,fit:'shrink'});
  }
  function pagesForOverview(pptx,items,next,period){
    const current=items.find(x=>x.element.classList?.contains('oi-page'));
    if(current){pagesForCurrentOverview(pptx,current.element,next,period);return}
    const slide=siteSlide(pptx,'overview',period,next());
    const structure=items.find(x=>x.metrics.length),feature=items.find(x=>x.ranks.length);
    const other=items.filter(x=>x!==structure&&x!==feature),upper=2.45;
    panel(slide,pptx,frame.x,frame.y,frame.w,upper,structure?.title||'營運結構',{kicker:'OPERATING STRUCTURE',sub:structure?.intro});
    metricTiles(slide,pptx,structure?.metrics||[],frame.x+.2,frame.y+1.12,frame.w-.4,3,{tileH:.54});
    const y=frame.y+upper+frame.gap,h=frame.h-upper-frame.gap,w=(frame.w-frame.gap)/2;
    rowsPanel(slide,pptx,feature,frame.x,y,w,h,{kicker:'SMART SIGNAL',rowH:.37});
    panel(slide,pptx,frame.x+w+frame.gap,y,w,h,'本期重點洞察',{kicker:'INSIGHTS'});
    other.slice(0,4).forEach((info,i)=>{
      const yy=y+.71+i*.51;
      addText(slide,info.title,frame.x+w+frame.gap+.22,yy,w-.44,.22,{fontSize:11,bold:true,fit:'shrink'});
      addText(slide,info.intro||info.paragraphs[0]||'',frame.x+w+frame.gap+.22,yy+.22,w-.44,.19,{fontSize:9,color:palette.muted,fit:'shrink'});
    });
  }
  function pagesForAnalysis(pptx,items,next,period){
    const summary=items.find(x=>x.title==='全商品分類分析');
    const category=items.find(x=>x.title.startsWith('分類明細'));
    const impact=items.find(x=>x.title.includes('毛利影響'));
    const money=items.find(x=>x.title==='金額總覽');
    if(summary?.metrics.length||category?.tables.length){
      const first=siteSlide(pptx,'analysis',period,next());
      panel(first,pptx,frame.x,frame.y,frame.w,2.06,summary?.title||'全商品分類分析',{kicker:'CATEGORY ANALYSIS',sub:summary?.scope||'目前範圍'});
      metricTiles(first,pptx,summary?.metrics||[],frame.x+.22,frame.y+1.12,frame.w-.44,4,{tileH:.78});
      const ty=frame.y+2.22;
      panel(first,pptx,frame.x,ty,frame.w,frame.h-2.22,category?.title||'分類明細',{kicker:'CATEGORY DETAIL',sub:'目前排序前 5 名 ｜ '+(summary?.scope||'全部部門')});
      editableTable(first,pptx,category?.tables[0],frame.x+.2,ty+1.11,frame.w-.4,5,{rowH:.32});
    }
    if(impact||money){
      const slide=siteSlide(pptx,'analysis',period,next(),'毛利與金額');
      panel(slide,pptx,frame.x,frame.y,frame.w,1.78,money?.title||'金額總覽',{dark:true,kicker:'MONEY OVERVIEW'});
      metricTiles(slide,pptx,money?.metrics||[],frame.x+.21,frame.y+.85,frame.w-.42,4,{dark:true,tileH:.83});
      const iy=frame.y+1.96;
      panel(slide,pptx,frame.x,iy,frame.w,frame.h-1.96,impact?.title||'出清與報廢的毛利影響',{kicker:'MARGIN IMPACT',sub:impact?.intro});
      metricTiles(slide,pptx,impact?.metrics||[],frame.x+.22,iy+1.12,frame.w-.44,3,{tileH:.85});
      noteLines(slide,[...impact?.paragraphs||[]],frame.x+.25,iy+2.1,frame.w-.5,2);
    }
    const extras=items.filter(x=>![summary,category,impact,money].includes(x));
    const half=(frame.w-frame.gap)/2;
    for(let offset=0;offset<extras.length;offset+=2){
      const slide=siteSlide(pptx,'analysis',period,next(),'營業額、出清與報廢');
      extras.slice(offset,offset+2).forEach((info,i)=>rowsPanel(slide,pptx,info,frame.x+i*(half+frame.gap),frame.y,half,frame.h));
    }
  }
  function pagesForAnomaly(pptx,items,next,period){
    const summary=items.find(x=>!x.ranks.length&&/異常中心/.test(x.title));
    const panels=items.filter(x=>x!==summary),half=(frame.w-frame.gap)/2;
    if(!panels.length){
      const slide=siteSlide(pptx,'anomaly',period,next());
      panel(slide,pptx,frame.x,frame.y,frame.w,frame.h,summary?.title||'異常中心',{kicker:'ANOMALY'});
      addText(slide,'目前沒有可顯示的異常排行。',frame.x+.22,frame.y+1.15,frame.w-.44,.35,{fontSize:12,color:palette.muted});
      return;
    }
    for(let offset=0;offset<Math.max(panels.length,1);offset+=2){
      const slide=siteSlide(pptx,'anomaly',period,next());
      const banner=offset===0&&!!summary,top=frame.y+(banner?.98:0),height=frame.h-(banner?.98:0);
      if(banner){panel(slide,pptx,frame.x,frame.y,frame.w,.8,summary.title,{kicker:'ANOMALY'});}
      panels.slice(offset,offset+2).forEach((info,i)=>rowsPanel(slide,pptx,info,frame.x+i*(half+frame.gap),top,half,height,{kicker:'TOP 5'}));
    }
  }
  function pagesForCompare(pptx,items,next,period){
    const info=items[0],slide=siteSlide(pptx,'compare',period,next());
    panel(slide,pptx,frame.x,frame.y,frame.w,frame.h,info?.title||'同期銷售差異 Top 10',{kicker:'YEAR OVER YEAR',sub:info?.scope||info?.intro});
    metricTiles(slide,pptx,info?.metrics||[],frame.x+.2,frame.y+1.12,frame.w-.4,4,{tileH:.75});
    editableTable(slide,pptx,info?.tables[0],frame.x+.2,frame.y+1.95,frame.w-.4,10,{rowH:.29});
  }
  function drawReportComparison(slide,pptx,info,x,y,w,h){
    panel(slide,pptx,x,y,w,h,info.title,{kicker:'TOP50 · YEAR OVER YEAR',sub:info.scope});
    metricTiles(slide,pptx,info.metrics,x+.2,y+1.12,w-.4,4,{tileH:.75});
    const ranks=all(info.element,'.opx-report-rank');
    const half=(w-.6)/2;
    ranks.slice(0,2).forEach((node,i)=>{
      const xx=x+.2+i*(half+.2),yy=y+1.92;
      shape(slide,pptx,xx,yy,half,h-2.15,'FAFBFE','E5EBF4');
      addText(slide,read(node,'h4')||'差異排行',xx+.14,yy+.13,half-.28,.22,{fontSize:11,bold:true,color:palette.navy});
      rankRows(slide,pptx,ranksFor(node),xx+.14,yy+.52,half-.28,3,.4);
    });
  }
  function pagesForReport(pptx,items,next,period){
    const cover=items.find(x=>x.element.classList?.contains('opx-report-cover'));
    const blocks=items.filter(x=>x!==cover),operations=blocks.find(x=>x.title.includes('本期營運')),
      comparison=blocks.find(x=>x.title.includes('同期銷售對比'));
    const slide=siteSlide(pptx,'report',period,next());
    panel(slide,pptx,frame.x,frame.y,frame.w,1.05,'整合報告',{dark:true,kicker:'INTEGRATED REPORT',sub:cover?.intro||''});
    const y=frame.y+1.22,h=frame.h-1.22;
    if(operations?.metrics.length){
      panel(slide,pptx,frame.x,y,frame.w,h,operations.title,{kicker:'SALES · CLEARANCE · WASTE',sub:operations.scope});
      metricTiles(slide,pptx,operations.metrics,frame.x+.2,y+1.12,frame.w-.4,3,{tileH:.78});
      noteLines(slide,operations.paragraphs,frame.x+.25,y+2.88,frame.w-.5,2);
    }else if(comparison?.metrics.length){
      drawReportComparison(slide,pptx,comparison,frame.x,y,frame.w,h);
      return;
    }else{
      panel(slide,pptx,frame.x,y,frame.w,h,operations?.title||'本期營運尚未匯入',{sub:operations?.intro||''});
    }
    if(comparison?.metrics.length){
      const nextSlide=siteSlide(pptx,'report',period,next(),'同期比較');
      drawReportComparison(nextSlide,pptx,comparison,frame.x,frame.y,frame.w,frame.h);
    }
  }
  function pagesForGeneric(pptx,id,items,next,period){
    const half=(frame.w-frame.gap)/2;
    for(let offset=0;offset<items.length;offset+=2){
      const slide=siteSlide(pptx,id,period,next());
      items.slice(offset,offset+2).forEach((info,i)=>{
        const x=frame.x+i*(half+frame.gap);
        panel(slide,pptx,x,frame.y,half,frame.h,info.title,{sub:info.scope||info.intro});
        metricTiles(slide,pptx,info.metrics,x+.2,frame.y+.95,half-.4,2,{tileH:.72});
        rankRows(slide,pptx,info.ranks,x+.2,frame.y+2.9,half-.4,5,.42);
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
