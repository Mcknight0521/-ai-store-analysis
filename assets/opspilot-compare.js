/* Independent sales comparison. Family Sales is a bundled taxonomy, never an upload. */
(()=>{
  const map=window.opsPilotFreshCategoryMap;
  if(!map)return;
  const labels={department:'部門',large:'大分類',middle:'中分類',small:'小分類',product:'單品'};
  const state={previous:null,current:null,level:'product',sort:'negative',reportDepartment:'',
    filters:{department:'',large:'',middle:'',small:''},busy:false,error:''};
  const clean=value=>String(value??'').trim();
  const esc=value=>clean(value).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const number=value=>value==null||value===''?null:Number(String(value).replace(/,/g,''));
  const money=value=>new Intl.NumberFormat('zh-TW',{style:'currency',currency:'TWD',maximumFractionDigits:0}).format(value||0);
  const signed=value=>(value>0?'+':'')+money(value);
  const percent=(oldValue,newValue)=>oldValue>0?(((newValue-oldValue)/oldValue)*100).toFixed(2)+'%':newValue>0&&oldValue===0?'新增':'—';
  const pad=(value,width)=>clean(value).padStart(width,'0');
  const iso=(year,month,day)=>[year,pad(month,2),pad(day,2)].join('-');

  function periodFrom(value){
    const match=clean(value).replace(/\s/g,'').match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})[-~～至](?:(\d{1,2})[/-])?(\d{1,2})$/);
    if(!match)throw new Error('SalesDetail 的日期區間讀取失敗，請確認報表。');
    const year=Number(match[1]),startMonth=Number(match[2]),startDay=Number(match[3]);
    const endMonth=Number(match[4]||match[2]),endDay=Number(match[5]);
    const start=new Date(year,startMonth-1,startDay),end=new Date(year,endMonth-1,endDay);
    if(start.getFullYear()!==year||start.getMonth()+1!==startMonth||start.getDate()!==startDay||
       end.getFullYear()!==year||end.getMonth()+1!==endMonth||end.getDate()!==endDay||start>end)
      throw new Error('SalesDetail 的日期區間無效，請確認報表。');
    return {year,key:[startMonth,startDay,endMonth,endDay].join('-'),
      label:year+'/'+startMonth+'/'+startDay+'–'+endMonth+'/'+endDay,
      start:iso(year,startMonth,startDay),end:iso(year,endMonth,endDay)};
  }

  async function parseTop50(file,preloadedWorkbook=null){
    if(!window.XLSX)throw new Error('Excel 解析元件尚未載入，請重新整理網站。');
    const workbook=preloadedWorkbook||XLSX.read(await file.arrayBuffer(),{type:'array',cellFormula:false,cellHTML:false,cellStyles:false});
    const sheetName=workbook.SheetNames.find(name=>name.toLowerCase()==='salesdetail');
    const sheet=workbook.Sheets[sheetName];
    if(!sheet?.['!ref'])throw new Error('找不到 SalesDetail 工作表；請上傳完整的 Top50 銷售檔。');
    const cell=(row,col)=>sheet[col+row]?.v??null;
    if(clean(cell(1,'A'))!=='日期'||clean(cell(1,'B'))!=='Dp'||
       clean(cell(1,'C'))!=='Item Code'||clean(cell(1,'D'))!=='Sub Code'||
       clean(cell(1,'H'))!=='Sales Amount之總計')
      throw new Error('SalesDetail 欄位格式不符，無法安全計算銷售。');
    const lastRow=XLSX.utils.decode_range(sheet['!ref']).e.r+1;
    const rows=[];let period=null,invalid=0;
    for(let n=2;n<=lastRow;n++){
      const rawDept=cell(n,'B'),rawSku=cell(n,'C'),rawSales=cell(n,'H');
      if(rawDept==null&&rawSku==null&&rawSales==null)continue;
      const department=pad(rawDept,2),sku=pad(rawSku,6),sub=pad(cell(n,'D')??'001',3);
      const sales=number(rawSales);
      if(!/^\d{2}$/.test(department)||!/^\d{6}$/.test(sku)||
         !/^\d{3}$/.test(sub)||sales==null||!Number.isFinite(sales)){invalid++;continue}
      const rowPeriod=periodFrom(cell(n,'A'));
      if(period&&period.key!==rowPeriod.key)throw new Error('同一檔案含不同日期區間，請分開上傳。');
      if(period&&period.year!==rowPeriod.year)throw new Error('同一檔案含不同年度，請分開上傳。');
      period=rowPeriod;
      const row={department,sku,sub,item:clean(cell(n,'E'))||sku,
        qty:number(cell(n,'G'))||0,sales,cost:number(cell(n,'I'))||0,gm:number(cell(n,'J'))||0};
      row.place=window.opsPilotCategoryClassify?.({sku,departmentCode:department})||null;
      rows.push(row);
    }
    if(invalid)throw new Error('SalesDetail 有 '+invalid+' 筆明細缺少可辨識的部門、商品碼或金額；已停止計算。');
    if(!rows.length)throw new Error('SalesDetail 沒有可分析的商品明細。');
    return {name:file.name,fingerprint:[file.name,file.size,file.lastModified].join('|'),year:period.year,period,rows,
      unmapped:rows.filter(row=>!row.place).length,
      departments:new Set(rows.map(row=>row.department)).size};
  }

  function allRows(){return [...(state.previous?.rows||[]),...(state.current?.rows||[])]}
  function observed(){
    const seen={department:new Set(),large:new Set(),middle:new Set(),small:new Set()};
    for(const row of allRows()){
      seen.department.add(row.department);
      if(row.place)for(const kind of ['large','middle','small'])seen[kind].add(row.place[kind]);
    }
    return seen;
  }
  function options(kind,seen){
    const f=state.filters,dict=kind==='department'?map.departments:map[kind];
    const codes=[...seen[kind]].filter(code=>
      (kind==='department'||!f.department||code.startsWith(f.department))&&
      (!['middle','small'].includes(kind)||!f.large||code.startsWith(f.large))&&
      (kind!=='small'||!f.middle||code.startsWith(f.middle))).sort();
    return '<option value="">全部'+labels[kind]+'</option>'+
      codes.map(code=>'<option value="'+esc(code)+'"'+(f[kind]===code?' selected':'')+'>'+
        esc(code+(dict[code]?' '+dict[code]:''))+'</option>').join('');
  }
  function scoped(file){
    const f=state.filters,level=state.level;
    return (file?.rows||[]).filter(row=>{
      if(f.department&&row.department!==f.department)return false;
      if(level==='department')return true;
      if(f.large&&row.place?.large!==f.large)return false;
      if(level==='large')return true;
      if(f.middle&&row.place?.middle!==f.middle)return false;
      if(level==='middle')return true;
      if(f.small&&row.place?.small!==f.small)return false;
      return true;
    });
  }
  function keyFor(row){
    if(state.level==='product')return row.department+'|'+row.sku+'|'+row.sub;
    if(state.level==='department')return row.department;
    return row.place?.[state.level]||row.department+'|unknown';
  }
  function titleFor(row,key){
    if(state.level==='product')return {name:row.item,code:row.department+' / '+row.sku+' / '+row.sub};
    if(state.level==='department')return {name:map.departments[key]||'部門 '+key,code:key};
    if(!row.place)return {name:'未對照分類（'+row.department+'）',code:row.department};
    return {name:map[state.level][key]||key,code:key};
  }
  function group(rows){
    const groups=new Map();
    for(const row of rows){
      const key=keyFor(row);
      if(!groups.has(key))groups.set(key,{key,...titleFor(row,key),sales:0,qty:0,gm:0});
      const item=groups.get(key);
      item.sales+=row.sales;item.qty+=row.qty;item.gm+=row.gm;
      if(state.level==='product')item.name=row.item||item.name;
    }
    return groups;
  }
  function total(rows,field){return rows.reduce((sum,row)=>sum+row[field],0)}
  function scope(){
    const f=state.filters,parts=[];
    for(const kind of ['department','large','middle','small']){
      if(kind==='large'&&state.level==='department')break;
      if(kind==='middle'&&['department','large'].includes(state.level))break;
      if(kind==='small'&&!['small','product'].includes(state.level))break;
      if(f[kind])parts.push(f[kind]+' '+((kind==='department'?map.departments:map[kind])[f[kind]]||''));
    }
    return parts.join(' › ')||'全部部門';
  }
  function fileSlot(role){
    const file=state[role];
    return '<div><h3>'+(file?file.year+' 年':state.current?'另一年度待加入':'等待報表')+'</h3>'+
      (file?'<p class="yoy-fileinfo">'+esc(file.name)+'<br>'+esc(file.period.label)+' ｜ '+file.rows.length.toLocaleString()+
        ' 筆 ｜ '+file.departments+' 個部門'+
        (file.unmapped?' ｜ '+file.unmapped+' 筆分類未對照':'')+
        ' <button type="button" data-yoy-remove="'+role+'">移除</button></p>':
        '<p class="yoy-fileinfo">等待銷售報表</p>')+'</div>';
  }
  function differenceSection(previousRows,currentRows){
    let html='<section class="yoy-card"><div class="yoy-head"><div><small>YEAR OVER YEAR</small><h2>同期銷售差異 Top 10</h2>'+
      '<p>差額＝今年未稅銷售額－去年未稅銷售額。</p></div></div>'+
      '<div class="yoy-controls"><div class="yoy-level"><span>排序</span><div>'+
      '<button type="button" data-yoy-sort="positive" class="'+(state.sort==='positive'?'active':'')+'">成長最多</button>'+
      '<button type="button" data-yoy-sort="negative" class="'+(state.sort==='negative'?'active':'')+'">衰退最多</button></div></div></div>';
    if(!state.current||!state.previous)return html+'<p class="yoy-empty">請加入去年和今年同期的兩份 Top50 報表，才能計算差異。</p></section>';
    const previous=group(previousRows),current=group(currentRows),items=new Map();
    for(const [key,item] of previous)items.set(key,{...item,previous:item.sales,current:0});
    for(const [key,item] of current){
      if(!items.has(key))items.set(key,{...item,previous:0,current:item.sales});
      else Object.assign(items.get(key),{name:item.name,code:item.code,current:item.sales});
    }
    const delta=total(currentRows,'sales')-total(previousRows,'sales');
    const top=[...items.values()].filter(item=>(state.sort==='positive'?item.current-item.previous>0:item.current-item.previous<0))
      .sort((a,b)=>(state.sort==='positive'?
        (b.current-b.previous)-(a.current-a.previous):
        (a.current-a.previous)-(b.current-b.previous))||a.key.localeCompare(b.key)).slice(0,10);
    html+='<div class="yoy-kpis"><div><small>'+state.previous.year+' 未稅銷售額</small><b>'+money(total(previousRows,'sales'))+'</b></div>'+
      '<div><small>'+state.current.year+' 未稅銷售額</small><b>'+money(total(currentRows,'sales'))+'</b></div>'+
      '<div><small>金額差異</small><b class="'+(delta<0?'down':'up')+'">'+signed(delta)+'</b></div>'+
      '<div><small>增減率</small><b>'+percent(total(previousRows,'sales'),total(currentRows,'sales'))+'</b></div></div>'+
      '<div class="yoy-table difference-table"><table><thead><tr><th>'+labels[state.level]+'</th><th>'+state.previous.year+'</th><th>'+state.current.year+
      '</th><th>差額</th><th>增減率</th></tr></thead><tbody>'+
      (top.length?top.map((item,index)=>{const diff=item.current-item.previous;
        return '<tr><td><b>'+(index+1)+'. '+esc(item.name)+'</b><small>'+esc(item.code)+'</small></td>'+
          '<td>'+money(item.previous)+'</td><td>'+money(item.current)+'</td>'+
          '<td class="'+(diff<0?'down':'up')+'">'+signed(diff)+'</td><td>'+percent(item.previous,item.current)+'</td></tr>';
      }).join(''):'<tr><td colspan="5">此範圍沒有'+(state.sort==='positive'?'正':'負')+'向差異。</td></tr>')+
      '</tbody></table></div>';
    return html+'</section>';
  }
  function render(){
    const seen=observed(),f=state.filters;
    for(const kind of ['department','large','middle','small'])if(f[kind]&&!seen[kind].has(f[kind]))f[kind]='';
    const choose=kind=>'<label>'+labels[kind]+'<select data-yoy-filter="'+kind+'">'+options(kind,seen)+'</select></label>';
    const currentRows=scoped(state.current),previousRows=scoped(state.previous);
    const unmapped=allRows().filter(row=>!row.place).length;
    const upload='<section class="yoy-card yoy-upload-card"><div class="yoy-head"><div><small>TOP50 SALES</small><h2>銷售報表</h2>'+
      '<p>可一次選兩份，也可分次加入；依 SalesDetail 的年份自動分辨，不看檔名與上傳順序。Family Sales 分類對照已內建。</p></div></div>'+
      '<label class="yoy-file"><input type="file" data-yoy-files multiple accept=".xlsm,.xlsx,.xls">'+
      (state.busy?'正在讀取…':'加入 Top50 銷售報表')+'</label>'+
      (state.error?'<p class="yoy-error">'+esc(state.error)+'</p>':'')+
      '<div class="yoy-product-files">'+fileSlot('previous')+fileSlot('current')+'</div>'+
      '<p class="yoy-help">只讀 SalesDetail 全部部門，包含被篩選隱藏的列；本報表沒有店別欄位，請確認兩份檔案來自同一家店。</p></section>';
    const controls='<section class="yoy-card"><div class="yoy-head"><div><small>SALES SCOPE</small><h2>銷售範圍</h2>'+
      '<p>依內建分類表對照商品；沒有對照的部門仍保留金額。</p></div></div>'+
      '<div class="yoy-filters">'+['department','large','middle','small'].map(choose).join('')+'</div>'+
      '<div class="yoy-level"><span>查看層級</span><div>'+Object.entries(labels).map(([key,label])=>
        '<button type="button" data-yoy-level="'+key+'" class="'+(state.level===key?'active':'')+'">'+label+'</button>').join('')+'</div></div>'+
      '<p class="yoy-scope">目前範圍：'+esc(scope())+'</p>'+
      (unmapped?'<p class="yoy-help">'+unmapped+' 筆明細沒有分類對照：部門和單品照常計算，分類層級以各部門的「未對照分類」保留，不會併入其他分類。</p>':'')+
      '</section>';
    return upload+controls+differenceSection(previousRows,currentRows);
  }
  function reportHtml(){
    if(!state.previous||!state.current)return '';
    const codes=[...new Set(allRows().map(row=>row.department))].sort();
    if(state.reportDepartment&&!codes.includes(state.reportDepartment))state.reportDepartment='';
    const selected=state.reportDepartment;
    const inScope=file=>file.rows.filter(row=>!selected||row.department===selected);
    const previous=inScope(state.previous),current=inScope(state.current);
    const old=total(previous,'sales'),now=total(current,'sales'),delta=now-old;
    const items=new Map();
    for(const [rows,kind] of [[previous,'previous'],[current,'current']]){
      for(const row of rows){
        const key=selected?row.sku+'|'+row.sub:row.department;
        if(!items.has(key))items.set(key,{code:key,name:selected?row.item:map.departments[key]||'部門 '+key,previous:0,current:0});
        const entry=items.get(key);entry[kind]+=row.sales;
        if(selected&&kind==='current')entry.name=row.item||entry.name;
      }
    }
    const ranked=[...items.values()].map(x=>({...x,delta:x.current-x.previous}));
    const rank=(title,items)=>'<div class="opx-report-rank"><h4>'+title+'</h4>'+
      (items.length?items.map((x,i)=>'<div><span>'+(i+1)+'. '+esc(x.name)+(selected?'<small>'+esc(x.code.replace('|',' / '))+'</small>':'')+'</span><b class="'+(x.delta<0?'down':'up')+'">'+signed(x.delta)+'</b></div>').join(''):
        '<p>沒有符合的'+(selected?'單品':'部門')+'。</p>')+'</div>';
    const departmentLabel=selected?'部門 '+selected+(map.departments[selected]?' '+map.departments[selected]:''):'整家店（全部部門）';
    return '<section class="opx-report-block opx-report-comparison" data-yoy-report><div class="opx-report-block-head"><div><small>TOP50 · YEAR OVER YEAR</small><h3>同期銷售對比</h3><p>'+esc(state.previous.period.label)+' vs '+esc(state.current.period.label)+' ｜ '+esc(departmentLabel)+'、未稅銷售額</p></div>'+
      '<label class="opx-report-department">選擇部門<select data-yoy-report-dept aria-label="報告的同期比較部門">'+
      '<option value="">整家店（全部部門）</option>'+codes.map(code=>'<option value="'+esc(code)+'"'+(selected===code?' selected':'')+'>'+esc(code+(map.departments[code]?' '+map.departments[code]:''))+'</option>').join('')+
      '</select></label></div>'+
      '<div class="opx-report-metrics"><div><span>'+state.previous.year+' 銷售</span><b>'+money(old)+'</b></div>'+
      '<div><span>'+state.current.year+' 銷售</span><b>'+money(now)+'</b></div>'+
      '<div><span>金額差異</span><b class="'+(delta<0?'down':'up')+'">'+signed(delta)+'</b></div>'+
      '<div><span>增減率</span><b>'+percent(old,now)+'</b></div></div>'+
      '<div class="opx-report-ranks">'+rank('成長最多的'+(selected?'單品':'部門'),ranked.filter(x=>x.delta>0).sort((a,b)=>b.delta-a.delta).slice(0,3))+
      rank('衰退最多的'+(selected?'單品':'部門'),ranked.filter(x=>x.delta<0).sort((a,b)=>a.delta-b.delta).slice(0,3))+'</div></section>';
  }
  function refresh(){
    if(!document.querySelector('#opxApp .opx-nav button[data-page="compare"].active'))return;
    const html=render(),base=document.querySelector('#opxView'),stable=document.querySelector('#v17StableView[data-page="compare"]');
    if(base)base.innerHTML=html;
    if(stable)stable.innerHTML=html;
  }
  async function addFiles(files){
    if(!files?.length||state.busy)return;
    state.busy=true;state.error='';refresh();
    try{
      const parsed=[];
      for(const file of files)parsed.push(await parseTop50(file));
      const years=new Map();
      for(const item of [state.previous,state.current,...parsed].filter(Boolean)){
        if(years.has(item.year)){
          if(years.get(item.year).fingerprint===item.fingerprint)continue;
          throw new Error('收到兩份 '+item.year+' 年報表；請先移除舊檔，或確認檔案內的年份。');
        }
        years.set(item.year,item);
      }
      const sorted=[...years.values()].sort((a,b)=>a.year-b.year);
      if(sorted.length>2)throw new Error('此頁一次比較兩個年度；請先移除不需要的報表。');
      if(sorted.length===2){
        if(sorted[1].year!==sorted[0].year+1)throw new Error('請選擇連續兩年的銷售報表。');
        if(sorted[0].period.key!==sorted[1].period.key)
          throw new Error('兩份報表日期區間不同：'+sorted[0].period.label+'、'+sorted[1].period.label+'。請選相同月日。');
      }
      state.previous=sorted.length===2?sorted[0]:null;
      state.current=sorted[sorted.length-1]||null;
    }catch(error){state.error=String(error?.message||error)}
    finally{state.busy=false;refresh()}
  }
  document.addEventListener('change',event=>{
    const el=event.target;
    if(el.matches?.('[data-yoy-files]')){const files=[...(el.files||[])];el.value='';if(files.length)addFiles(files);return}
    if(el.matches?.('[data-yoy-report-dept]')){
      state.reportDepartment=el.value;
      document.querySelectorAll('#opxView [data-yoy-report],#v17StableView[data-page="report"] [data-yoy-report]')
        .forEach(section=>section.outerHTML=reportHtml());
      return;
    }
    if(el.matches?.('[data-yoy-filter]')){
      const kind=el.dataset.yoyFilter;state.filters[kind]=el.value;
      if(kind==='department')state.filters.large=state.filters.middle=state.filters.small='';
      if(kind==='large')state.filters.middle=state.filters.small='';
      if(kind==='middle')state.filters.small='';
      refresh();
    }
  });
  document.addEventListener('click',event=>{
    const button=event.target.closest?.('[data-yoy-level],[data-yoy-sort],[data-yoy-remove]');
    if(!button)return;
    if(button.dataset.yoyLevel)state.level=button.dataset.yoyLevel;
    if(button.dataset.yoySort)state.sort=button.dataset.yoySort;
    if(button.dataset.yoyRemove){
      state[button.dataset.yoyRemove]=null;
      if(state.previous&&!state.current){state.current=state.previous;state.previous=null}
    }
    refresh();
  });
  window.opsPilotComparisonHtml=render;
  window.opsPilotComparisonReady=()=>!!(state.previous&&state.current);
  window.opsPilotComparisonReportHtml=reportHtml;
  window.opsPilotComparisonPeriod=()=>[state.previous?.period.label,state.current?.period.label].filter(Boolean).join(' vs ')||'銷售期間未提供';
  window.opsPilotComparisonPrintHtml=()=>{
    const wrap=document.createElement('div');wrap.innerHTML=render();
    wrap.querySelector('.yoy-upload-card')?.remove();
    wrap.querySelectorAll('.yoy-file,.yoy-error').forEach(node=>node.remove());
    return wrap.innerHTML;
  };
  window.opsPilotComparisonAddFiles=addFiles;
  window.opsPilotParseTop50=parseTop50;
})();
