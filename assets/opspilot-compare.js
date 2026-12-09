/* Year comparison uses category totals supplied in the Family Sales Comparison workbook.
   Product results require two independent SKU sales reports; category totals cannot reveal SKUs. */
(()=>{
  const map=window.opsPilotAllCategoryMap;
  if(!map)return;
  const labels={department:'部門',large:'大分類',middle:'中分類',small:'小分類',product:'單品'};
  const levels={'部門':'department','大分類':'large','中分類':'middle','小分類':'small'};
  const state={family:null,store:'',level:'large',sort:'negative',filters:{department:'',large:'',middle:'',small:''},product:{previous:[],current:[]},busy:{family:false,previous:false,current:false},error:{family:'',previous:'',current:''}};
  const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money=x=>x==null?'—':new Intl.NumberFormat('zh-TW',{style:'currency',currency:'TWD',maximumFractionDigits:0}).format(x);
  const signed=x=>(x>0?'+':'')+money(x);
  const rate=(old,now)=>old>0?((now-old)/old*100).toFixed(2)+'%':now>0?'新增':'—';
  const clean=x=>String(x??'').trim();
  const num=x=>x==null||x===''||!Number.isFinite(Number(x))?null:Number(x);
  const monthNames={Jan:1,Feb:2,Mar:3,Apr:4,May:5,Jun:6,Jul:7,Aug:8,Sep:9,Oct:10,Nov:11,Dec:12};
  function parseFamilyWorkbook(file){
    if(!window.XLSX)throw new Error('Excel 解析元件尚未載入，請重新整理網站。');
    return file.arrayBuffer().then(buffer=>{
      const workbook=XLSX.read(buffer,{type:'array',cellFormula:false,cellHTML:false,cellStyles:false});
      const sheet=workbook.Sheets[workbook.SheetNames[0]];
      if(!sheet)throw new Error('找不到報表工作表。');
      const cell=(r,c)=>sheet[XLSX.utils.encode_cell({r:r-1,c:c-1})]?.v??null;
      const title=clean(cell(1,1));
      if(!/Family Sales Comparison/i.test(title)||clean(cell(2,1))!=='Dept'||clean(cell(2,6))!=='Type')throw new Error('這不是「Family Sales Comparison」年度分類報表。');
      const max=XLSX.utils.decode_range(sheet['!ref']).e;
      const stores=[];
      for(let c=7;c+2<=max.c+1;c+=3){
        const name=clean(cell(2,c));
        if(name&&clean(cell(3,c))&&clean(cell(3,c+1)))stores.push({name,col:c});
      }
      if(!stores.length)throw new Error('沒有讀到店別和兩個年度欄位。');
      const previousYear=Number(cell(3,stores[0].col)),currentYear=Number(cell(3,stores[0].col+1));
      if(!Number.isInteger(previousYear)||currentYear!==previousYear+1)throw new Error('年度欄位不是連續兩年，請確認報表。');
      const monthToken=title.match(/Month\s*:\s*([A-Za-z]+)/i)?.[1];
      const month=monthNames[monthToken?.slice(0,3)]||null;
      const records=[],seen=new Set();
      for(let r=4;r<=max.r+1;r++){
        if(clean(cell(r,6))!=='1-Sales')continue;
        const dept=clean(cell(r,1)),name=clean(cell(r,4)),kind=levels[clean(cell(r,2))];
        if(!/^\d{2}$/.test(dept)||!kind||!name)continue;
        const suffix=kind==='department'?'':clean(cell(r,3)).padStart({large:1,middle:2,small:3}[kind],'0');
        const code=dept+suffix,key=kind+'|'+code;
        if(seen.has(key))throw new Error('分類編號重複：'+code+'，請檢查報表。');
        seen.add(key);
        const amounts={};
        for(const store of stores)amounts[store.name]=[num(cell(r,store.col)),num(cell(r,store.col+1))];
        records.push({kind,code,department:dept,name,amounts});
      }
      if(!records.some(x=>x.kind==='small'))throw new Error('沒有讀到大、中、小分類的銷售列。');
      return {name:file.name,previousYear,currentYear,month,stores:stores.map(x=>x.name),records};
    });
  }
  function productYear(rows){
    const years=new Set();
    for(const r of rows){
      for(const v of [r.periodStart,r.periodEnd,r.date]){
        const y=v instanceof Date?v.getFullYear():Number(clean(v).slice(0,4));
        if(y>=2000&&y<=2100)years.add(y);
      }
    }
    if(years.size>1)throw new Error('這份單品報表跨越不同年度，請分開上傳。');
    return [...years][0]||null;
  }
  function productMonths(rows){
    return [...new Set(rows.flatMap(row=>[row.periodStart,row.periodEnd]).map(value=>Number(clean(value).slice(5,7))).filter(value=>value>=1&&value<=12))];
  }
  function productRows(role){return state.product[role].flatMap(f=>f.rows)}
  function observed(){
    const rows=state.family?.records||[];
    return {department:new Set(rows.map(x=>x.department)),large:new Set(rows.filter(x=>x.kind==='large').map(x=>x.code)),middle:new Set(rows.filter(x=>x.kind==='middle').map(x=>x.code)),small:new Set(rows.filter(x=>x.kind==='small').map(x=>x.code))};
  }
  function options(kind,seen){
    const parent=state.filters,dict=kind==='department'?map.departments:map[kind];
    const codes=[...seen[kind]].filter(code=>{
      if(kind==='department')return true;
      if(parent.department&&!code.startsWith(parent.department))return false;
      if(['middle','small'].includes(kind)&&parent.large&&!code.startsWith(parent.large))return false;
      if(kind==='small'&&parent.middle&&!code.startsWith(parent.middle))return false;
      return true;
    }).sort();
    return '<option value="">全部'+labels[kind]+'</option>'+codes.map(code=>'<option value="'+esc(code)+'"'+(parent[kind]===code?' selected':'')+'>'+esc(code+' '+(dict[code]||''))+'</option>').join('');
  }
  function filterCode(code,kind){
    const f=state.filters;
    if(f.department&&!code.startsWith(f.department))return false;
    if(kind==='department')return true;
    if(f.large&&!code.startsWith(f.large))return false;
    if(kind==='large')return true;
    if(f.middle&&!code.startsWith(f.middle))return false;
    if(kind==='middle')return true;
    if(f.small&&!code.startsWith(f.small))return false;
    return true;
  }
  function scope(){
    const f=state.filters,path=[];
    for(const key of ['department','large','middle','small']){
      if(key==='middle'&&['department','large'].includes(state.level))break;
      if(key==='small'&&!['small','product'].includes(state.level))break;
      if(key==='large'&&state.level==='department')break;
      if(f[key])path.push(f[key]+' '+(key==='department'?map.departments:map[key])[f[key]]);
    }
    return path.join(' › ')||'全部部門';
  }
  function familyList(){
    const f=state.family;
    if(!f||!state.store)return [];
    return f.records.filter(x=>x.kind===state.level&&filterCode(x.code,x.kind)).map(x=>{
      const [a,b]=x.amounts[state.store]||[null,null];
      return {code:x.code,name:x.name,previous:a??0,current:b??0,missingPrevious:a==null,missingCurrent:b==null};
    });
  }
  function productList(){
    const previous=productRows('previous'),current=productRows('current'),items=new Map();
    for(const [side,rows] of [['previous',previous],['current',current]]){
      for(const row of rows){
        const place=window.opsPilotCategoryClassify?.(row),dept=place?.department||clean(row.departmentCode)||(map.departments[clean(row.sku).slice(0,2)]?clean(row.sku).slice(0,2):'?');
        const sku=clean(row.sku),key=dept+'|'+(sku||clean(row.item));
        if((!sku&&!row.item)||(dept==='?'&&/^\d{6}$/.test(sku)))continue;
        if(!items.has(key))items.set(key,{code:sku||key,name:clean(row.item)||sku,department:dept,place,previous:0,current:0});
        const item=items.get(key);if(side==='current')item.name=clean(row.item)||item.name;
        if(place)item.place=place;
        item[side]+=Number(row.sales||0);
      }
    }
    return [...items.values()].filter(item=>{
      const p=item.place,f=state.filters;
      if(f.department&&item.department!==f.department)return false;
      for(const key of ['large','middle','small'])if(f[key]&&p?.[key]!==f[key])return false;
      return true;
    });
  }
  function compareRows(){
    const all=state.level==='product'?productList():familyList();
    const sum=key=>all.reduce((total,x)=>total+x[key],0);
    const previous=sum('previous'),current=sum('current');
    const sorted=all.filter(x=>state.sort==='positive'?x.current-x.previous>0:x.current-x.previous<0).sort((a,b)=>{
      const da=a.current-a.previous,db=b.current-b.previous;
      return (state.sort==='positive'?db-da:da-db)||a.code.localeCompare(b.code);
    });
    return {all,previous,current,top:sorted.slice(0,10)};
  }
  function render(){
    const family=state.family,ready=state.level==='product'?state.product.previous.length&&state.product.current.length:!!family;
    const seen=observed(),f=state.filters;
    if(f.department&&!seen.department.has(f.department))f.department='';
    for(const kind of ['large','middle','small'])if(f[kind]&&!seen[kind].has(f[kind]))f[kind]='';
    const select=kind=>'<label>'+labels[kind]+'<select data-yoy-filter="'+kind+'">'+options(kind,seen)+'</select></label>';
    const upload='<section class="yoy-card"><div class="yoy-head"><div><small>YEAR COMPARISON</small><h2>年度銷售對照表</h2><p>選擇整合了兩年分類銷售的 Excel；依店別與部門查看差異。</p></div></div><label class="yoy-file"><input type="file" data-yoy-family accept=".xlsx,.xls,.xlsm">'+(state.busy.family?'正在讀取…':'選擇年度分類對照 Excel')+'</label>'+(family?'<p class="yoy-fileinfo">'+esc(family.name)+'　｜　'+family.previousYear+' vs '+family.currentYear+(family.month?'　'+family.month+' 月':'')+'　｜　'+family.records.length.toLocaleString()+' 個分類</p>':'<p class="yoy-fileinfo">上傳同時含去年與今年金額的 Family Sales Comparison 報表。</p>')+(state.error.family?'<p class="yoy-error">'+esc(state.error.family)+'</p>':'')+'</section>';
    const years=family?[family.previousYear,family.currentYear]:[state.product.previous[0]?.year||'去年',state.product.current[0]?.year||'今年'];
    const productUploads=state.level!=='product'?'':'<section class="yoy-card"><h3>單品銷售報表</h3><p class="yoy-help">分類對照表不含單品。請分別加入兩年的單品銷售報表，才能比較單品差異；可分次加入不同部門。</p><div class="yoy-product-files">'+['previous','current'].map((role,i)=>'<div><label class="yoy-file"><input type="file" data-yoy-products="'+role+'" multiple accept=".pdf,.xlsx,.xls,.csv,.tsv">加入'+esc(years[i])+'單品銷售</label>'+state.product[role].map((entry,j)=>'<p class="yoy-fileinfo">'+esc(entry.name)+' ・ '+entry.rows.length+' 筆 <button type="button" data-yoy-remove="'+role+'|'+j+'" aria-label="移除'+esc(entry.name)+'">移除</button></p>').join('')+(state.busy[role]?'<p class="yoy-fileinfo">正在讀取…</p>':'')+(state.error[role]?'<p class="yoy-error">'+esc(state.error[role])+'</p>':'')+'</div>').join('')+'</div></section>';
    const controls='<section class="yoy-card"><div class="yoy-head"><div><small>DIFFERENCE RANKING</small><h2>銷售差異 Top 10</h2><p>金額差異＝今年營業額－去年營業額；增減率以去年金額為基準。</p></div></div><div class="yoy-filters"><label>店別<select data-yoy-store>'+((family?.stores||[]).map(name=>'<option value="'+esc(name)+'"'+(state.store===name?' selected':'')+'>'+esc(name)+'</option>').join('')||'<option>等待報表</option>')+'</select></label>'+['department','large','middle','small'].map(select).join('')+'</div><div class="yoy-controls"><div class="yoy-level"><span>查看層級</span><div>'+Object.entries(labels).map(([key,label])=>'<button type="button" data-yoy-level="'+key+'" class="'+(state.level===key?'active':'')+'">'+label+'</button>').join('')+'</div></div><div class="yoy-level"><span>排序</span><div><button type="button" data-yoy-sort="positive" class="'+(state.sort==='positive'?'active':'')+'">成長最多</button><button type="button" data-yoy-sort="negative" class="'+(state.sort==='negative'?'active':'')+'">衰退最多</button></div></div></div><p class="yoy-scope">目前加總範圍：'+esc(scope())+'</p>';
    const data=ready?compareRows():null;
    const note=state.level==='product'?'單品數字依上傳的兩年單品銷售報表計算；請確認兩年為同一家店、同一期間。分類數字依所選店別的年度對照表。':family&&state.level!=='department'?'各分類層級在原報表已各自加總，不會把大、中、小分類相加。':'';
    let body='';
    if(!ready)body='<p class="yoy-empty">'+(state.level==='product'?'請加入去年與今年的單品銷售報表，再查看單品 Top 10。':'請先上傳年度分類對照 Excel。')+'</p>';
    else{
      const previous=data.previous,current=data.current,delta=current-previous;
      const periodMismatch=state.level==='product'&&state.product.previous.some(x=>x.year&&family&&x.year!==family.previousYear)||state.level==='product'&&state.product.current.some(x=>x.year&&family&&x.year!==family.currentYear);
      let coverage='';
      if(family&&state.level!=='product'&&state.level!=='department'&&!f.large&&!f.middle&&!f.small){
        const parents=family.records.filter(row=>row.kind==='department'&&(!f.department||row.code===f.department));
        const total=side=>parents.reduce((sum,row)=>sum+(row.amounts[state.store]?.[side]??0),0);
        const gaps=[[family.previousYear,total(0)-previous],[family.currentYear,total(1)-current]].filter(([,amount])=>Math.abs(amount)>=1);
        if(gaps.length)coverage='<p class="yoy-help">來源報表此層分類加總與部門總額有差異：'+gaps.map(([year,amount])=>year+' 差 '+signed(amount)).join('；')+'。畫面依原報表各層金額顯示，未自行補差。</p>';
      }
      body=(periodMismatch?'<p class="yoy-error">單品報表的年度與分類對照表不同，請確認是否選錯檔案。</p>':'')+'<div class="yoy-kpis"><div><small>'+esc(years[0])+'營業額</small><b>'+money(previous)+'</b></div><div><small>'+esc(years[1])+'營業額</small><b>'+money(current)+'</b></div><div><small>金額差異</small><b class="'+(delta<0?'down':'up')+'">'+signed(delta)+'</b></div><div><small>增減率</small><b>'+rate(previous,current)+'</b></div></div>'+(note?'<p class="yoy-help">'+esc(note)+'</p>':'')+coverage+'<div class="yoy-table"><table><thead><tr><th>'+labels[state.level]+'</th><th>'+esc(years[0])+'</th><th>'+esc(years[1])+'</th><th>差額</th><th>增減率</th></tr></thead><tbody>'+(data.top.length?data.top.map(row=>{const d=row.current-row.previous;return '<tr><td><b>'+esc(row.name)+'</b><small>'+esc(row.code)+'</small></td><td>'+money(row.previous)+'</td><td>'+money(row.current)+'</td><td class="'+(d<0?'down':'up')+'">'+signed(d)+'</td><td>'+rate(row.previous,row.current)+'</td></tr>'}).join(''):'<tr><td colspan="5">此範圍沒有'+(state.sort==='positive'?'正':'負')+'向差異。</td></tr>')+'</tbody></table></div>';
    }
    return upload+productUploads+controls+body+'</section>';
  }
  function refresh(){
    if(!document.querySelector('#opxApp .opx-nav button[data-page="compare"].active'))return;
    const html=render(),base=document.querySelector('#opxView'),stable=document.querySelector('#v17StableView[data-page="compare"]');
    if(base)base.innerHTML=html;
    if(stable)stable.innerHTML=html;
  }
  async function addProductFiles(role,files){
    if(!['previous','current'].includes(role)||state.busy[role])return;
    state.busy[role]=true;state.error[role]='';refresh();
    try{
      for(const file of files){
        const key=[file.name,file.size,file.lastModified].join('|');
        if(state.product[role].some(x=>x.key===key))continue;
        if(state.product[role==='previous'?'current':'previous'].some(x=>x.key===key))throw new Error('同一份單品報表不能同時用於去年與今年。');
        const result=await window.opsPilotParseComparisonSales(file);
        const year=productYear(result.rows),expected=state.family?.[role==='previous'?'previousYear':'currentYear'];
        if(year&&expected&&year!==expected)throw new Error(file.name+' 的年度是 '+year+'，不是 '+expected+'。');
        const months=productMonths(result.rows);
        if(state.family?.month&&months.length&&months.some(month=>month!==state.family.month))throw new Error(file.name+' 的月份與年度對照表不一致。');
        const opposite=state.product[role==='previous'?'current':'previous'];
        if(year&&opposite.some(entry=>entry.year===year))throw new Error('兩邊的單品報表年份相同，請確認去年與今年檔案。');
        if(months.length&&opposite.some(entry=>entry.months.length&&entry.months.some(month=>!months.includes(month))))throw new Error('兩邊的單品報表月份不同，請選擇相同期間。');
        state.product[role].push({key,name:file.name,year,months,rows:result.rows});
      }
    }catch(error){state.error[role]=String(error?.message||error)}
    finally{state.busy[role]=false;refresh()}
  }
  async function addFamilyFile(file){
    if(!file||state.busy.family)return;
    state.busy.family=true;state.error.family='';refresh();
    try{
      const next=await parseFamilyWorkbook(file);
      state.family=next;
      state.store=next.stores.find(x=>x.toLowerCase()===file.name.split(/[ _]/)[0].toLowerCase())||next.stores.find(x=>x==='4SR')||next.stores[0];
      state.filters={department:'',large:'',middle:'',small:''};
      state.level='large';
    }catch(error){state.error.family=String(error?.message||error)}
    finally{state.busy.family=false;refresh()}
  }
  document.addEventListener('change',event=>{
    const el=event.target;
    if(el.matches?.('[data-yoy-family]')){const file=el.files?.[0];el.value='';if(file)addFamilyFile(file);return}
    if(el.matches?.('[data-yoy-products]')){const files=[...(el.files||[])];el.value='';if(files.length)addProductFiles(el.dataset.yoyProducts,files);return}
    if(el.matches?.('[data-yoy-store]')){state.store=el.value;refresh();return}
    if(el.matches?.('[data-yoy-filter]')){
      const key=el.dataset.yoyFilter;state.filters[key]=el.value;
      if(key==='department')state.filters.large=state.filters.middle=state.filters.small='';
      if(key==='large')state.filters.middle=state.filters.small='';
      if(key==='middle')state.filters.small='';
      state.level=key;refresh();
    }
  });
  document.addEventListener('click',event=>{
    const btn=event.target.closest?.('[data-yoy-level],[data-yoy-sort],[data-yoy-remove]');if(!btn)return;
    if(btn.dataset.yoyLevel){state.level=btn.dataset.yoyLevel;refresh()}
    if(btn.dataset.yoySort){state.sort=btn.dataset.yoySort;refresh()}
    if(btn.dataset.yoyRemove){const [role,index]=btn.dataset.yoyRemove.split('|');state.product[role]?.splice(Number(index),1);refresh()}
  });
  window.opsPilotComparisonHtml=render;
  window.opsPilotComparisonReady=()=>!!state.family||!!(state.product.previous.length&&state.product.current.length);
  window.opsPilotComparisonPeriod=()=>state.family?state.family.previousYear+' vs '+state.family.currentYear+(state.family.month?'・'+state.family.month+' 月':''):'去年 vs 今年';
  window.opsPilotComparisonPrintHtml=()=>{
    const wrap=document.createElement('div');wrap.innerHTML=render();
    wrap.querySelector('.yoy-card')?.remove();
    wrap.querySelectorAll('.yoy-product-files,.yoy-file,.yoy-fileinfo,.yoy-error').forEach(node=>node.remove());
    return wrap.innerHTML;
  };
  window.opsPilotComparisonAddFamily=addFamilyFile;
  window.opsPilotComparisonAddProducts=addProductFiles;
})();
