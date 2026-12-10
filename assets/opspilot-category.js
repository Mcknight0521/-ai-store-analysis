/* SKU category drilldown. The fresh map is extended by all-category-map.js. */
(()=>{
  const map=window.opsPilotFreshCategoryMap;
  if(!map)return;
  const levels={large:'大分類',middle:'中分類',small:'小分類',product:'單品'};
  const state={department:'',large:'',middle:'',small:'',level:'large',sortMode:'sales',visibleCount:200,discountDraft:'',discountTenths:null,sourceRows:null};
  const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const money=value=>value==null?'—':new Intl.NumberFormat('zh-TW',{style:'currency',currency:'TWD',maximumFractionDigits:0}).format(value);
  const percent=(part,total)=>part!=null&&total>0?(part/total*100).toFixed(2)+'%':'—';
  const code=s=>String(s??'').trim();
  const num=v=>v!=null&&v!==''&&Number.isFinite(Number(v))?Number(v):null;

  function classify(row){
    const sku=code(row.sku);
    let dept=code(row.departmentCode),small='';
    if(/^\d{11}$/.test(sku)&&map.departments[sku.slice(0,2)]){dept=sku.slice(0,2);small=sku.slice(0,5)}
    else if(/^\d{6}$/.test(sku)&&map.departments[dept])small=dept+sku.slice(0,3);
    if(!small||!map.departments[dept]||!map.small[small]||!map.middle[small.slice(0,4)]||!map.large[small.slice(0,3)])return null;
    return {department:dept,large:small.slice(0,3),middle:small.slice(0,4),small};
  }
  function matchingRecords(){
    return (Array.isArray(window.rows)?window.rows:[]).map(row=>({row,place:classify(row)}));
  }
  function inferDepartment(items){
    const anchors=items.filter(x=>/^部門\s*[:：]?$/.test(code(x.str)));
    const candidates=[];
    for(const anchor of anchors){
      const ax=Number(anchor.transform?.[4]),ay=Number(anchor.transform?.[5]);
      for(const item of items){
        const value=code(item.str);
        if(!map.departments[value])continue;
        const dx=Math.abs(Number(item.transform?.[4])-ax),dy=Number(item.transform?.[5])-ay;
        if(dx<7&&dy>8&&dy<115)candidates.push({value,distance:dy,anchor:ax});
      }
    }
    if(!candidates.length)return '';
    const distinct=[...new Set(candidates.map(x=>x.value))];
    return distinct.length===1?distinct[0]:'';
  }
  async function tagImportedPdf(file,raw){
    if(!/\.pdf$/i.test(file?.name||'')||!raw.some(row=>/^\d{6}$/.test(code(row.sku))))return;
    if(!window.pdfjsLib)return;
    let pdf;
    try{
      pdf=await window.pdfjsLib.getDocument({data:await file.arrayBuffer()}).promise;
      const page=await pdf.getPage(1),content=await page.getTextContent({disableCombineTextItems:true});
      const dept=inferDepartment(content.items||[]);
      if(dept)raw.forEach(row=>{if(/^\d{6}$/.test(code(row.sku)))row.departmentCode=dept});
      else console.warn('OpsPilot: department not safely identified; category rows will remain unclassified.');
    }catch(error){console.warn('OpsPilot: category department read failed:',error)}
    finally{if(pdf)try{await pdf.destroy()}catch{}}
  }
  function sum(rows){
    const result={sales:null,clearance:null,waste:null,items:new Set()};
    rows.forEach(({row,place})=>{
      for(const field of ['sales','clearance','waste']){const value=num(row[field]);if(value!=null)result[field]=(result[field]??0)+value}
      if(row.sku||row.item)result.items.add((place?.department||'?')+'|'+(row.sku||row.item));
    });
    return result;
  }
  function option(value,label,selected){return '<option value="'+esc(value)+'"'+(selected===value?' selected':'')+'>'+esc(label)+'</option>'}
  function choices(level,records){
    const key=level==='department'?'departments':level;
    const seen=new Set(records.map(x=>level==='department'?
      (x.place?.department||code(x.row.departmentCode)):x.place?.[level]).filter(Boolean));
    const all=[...seen].sort((a,b)=>a.localeCompare(b,'zh-TW'));
    const label=level==='department'?'全部部門':'全部'+levels[level];
    return option('',label,state[level])+all.map(x=>option(x,x+' '+(map[key][x]||'未對照分類'),state[level])).join('');
  }
  function filtered(records,through){
    return records.filter(x=>{
      if(!x.place)return (!state.department||code(x.row.departmentCode)===state.department)&&
        !(through!=='department'&&state.large)&&!(['middle','small'].includes(through)&&state.middle)&&
        !(through==='small'&&state.small);
      if(state.department&&x.place.department!==state.department)return false;
      if(['large','middle','small'].includes(through)&&state.large&&x.place.large!==state.large)return false;
      if(['middle','small'].includes(through)&&state.middle&&x.place.middle!==state.middle)return false;
      if(through==='small'&&state.small&&x.place.small!==state.small)return false;
      return true;
    });
  }
  function available(records,level){
    if(level==='department')return records;
    if(level==='large')return filtered(records,'department');
    if(level==='middle')return filtered(records,'large');
    return filtered(records,'middle');
  }
  function selectedRows(records){return filtered(records,state.level==='product'?'small':state.level)}
  function grouping(records){
    const grouped=new Map(),level=state.level;
    for(const record of records){
      const place=record.place;
      const department=place?.department||code(record.row.departmentCode)||'?';
      const key=level==='product'?department+'|'+code(record.row.sku||record.row.item):
        place?place[level]:department+'|unknown';
      if(!grouped.has(key)){
        const label=!place?(level==='product'?(record.row.item||record.row.sku||'未命名商品'):
          '未對照分類（'+department+'）'):level==='product'?(record.row.item||record.row.sku||'未命名商品'):map[level][key];
        const path=!place?'部門 '+department+' · 未對照分類':
          map.departments[place.department]+' › '+map.large[place.large]+' › '+map.middle[place.middle]+' › '+map.small[place.small];
        grouped.set(key,{key,label,path,records:[]});
      }
      grouped.get(key).records.push(record);
    }
    const field=state.sortMode==='waste'?'waste':'sales';
    return [...grouped.values()].map(x=>({...x,...sum(x.records)}))
      .sort((a,b)=>(b[field]??-Infinity)-(a[field]??-Infinity)||a.key.localeCompare(b.key));
  }
  function wasteRanking(records){
    const grouped=new Map();
    for(const {row} of records){
      const value=num(row.waste);
      if(value==null)continue;
      const department=code(row.departmentCode)||'?',sku=code(row.sku||row.item);
      const key=department+'|'+sku;
      if(!grouped.has(key))grouped.set(key,{name:row.item||row.sku||'未命名商品',department,amount:0});
      grouped.get(key).amount+=value;
    }
    const ranked=[...grouped.values()].filter(x=>x.amount>0)
      .sort((a,b)=>b.amount-a.amount||a.department.localeCompare(b.department)).slice(0,10);
    if(!ranked.length)return '';
    return '<section class="opcat-rank"><h3>報廢金額 Top 10</h3><p>依目前選定範圍的商品報廢成本淨額，由高到低排序；已計入沖回。</p><ol>'+
      ranked.map(x=>'<li><span><b>'+esc(x.name)+'</b><small>部門 '+esc(x.department)+'</small></span><strong>'+money(x.amount)+'</strong></li>').join('')+
      '</ol></section>';
  }
  function inventoryPanel(){
    const source=Array.isArray(window.opsPilotInventoryAdjustments)?window.opsPilotInventoryAdjustments:[];
    if(!source.length)return '';
    const records=selectedRows(source.map(row=>({row,place:classify(row)})));
    let deductions=0,additions=0;
    const grouped=new Map();
    for(const {row} of records){
      const value=num(row.inventoryAdjustment);
      if(value==null)continue;
      if(value<0)deductions-=value;else additions+=value;
      const department=code(row.departmentCode)||'?',key=department+'|'+code(row.sku||row.item);
      if(!grouped.has(key))grouped.set(key,{name:row.item||row.sku||'未命名商品',department,amount:0});
      grouped.get(key).amount+=value;
    }
    const ranked=[...grouped.values()].filter(x=>x.amount<0)
      .sort((a,b)=>a.amount-b.amount).slice(0,10);
    return '<section class="opcat-rank opcat-inventory"><h3>盤點／庫存調整（C+I）</h3>'+
      '<p>與報廢分開計算；下列金額與品項同樣依上方選定的部門及分類範圍顯示。</p>'+
      '<div class="opcat-inventory-totals"><div><small>扣減</small><b>'+money(deductions)+'</b></div>'+
      '<div><small>增加</small><b>'+money(additions)+'</b></div>'+
      '<div><small>淨調整</small><b>'+money(additions-deductions)+'</b></div></div>'+
      (ranked.length?'<h4>扣減金額 Top 10</h4><ol>'+ranked.map(x=>
        '<li><span><b>'+esc(x.name)+'</b><small>部門 '+esc(x.department)+'</small></span><strong>'+money(-x.amount)+'</strong></li>').join('')+'</ol>':
        '<p>目前選定範圍沒有扣減商品。</p>')+'</section>';
  }
  function marginImpact(totals,wasteComparable=true){
    const sales=totals.sales;
    const discount=state.discountTenths==null?null:state.discountTenths/10;
    const clearanceLoss=discount!=null&&totals.clearance!=null?
      totals.clearance*(1/discount-1):null;
    // The inventory adjustment report contains cost amounts, including reversals.
    const wasteLoss=totals.waste;
    const share=value=>value!=null&&sales!=null&&sales>0?percent(value,sales):'—';
    const amount=value=>value==null?'—':money(value);
    const combined=clearanceLoss!=null&&wasteLoss!=null?clearanceLoss+wasteLoss:null;
    const discountLabel=discount==null?'填寫折數並送出後計算':
      '已套用 '+state.discountTenths+' 折（原價的 '+Number((discount*100).toFixed(2))+'%）';
    return '<section class="opcat-impact" aria-label="出清與報廢毛利影響">'+
      '<div class="opcat-impact-head"><div><h3>出清與報廢的毛利影響</h3><p>依目前選定的範圍計算，以下百分比皆以該範圍實際營業額為分母。</p></div></div>'+
      '<form class="opcat-impact-form" data-opcat-discount-form novalidate><label for="opcat-discount">出清折數 <small>7 代表 7 折（原價的 70%）</small></label>'+
      '<div class="opcat-impact-entry"><input id="opcat-discount" name="discount" type="number" inputmode="decimal" min="0.01" max="10" step="any" placeholder="例如 7" value="'+esc(state.discountDraft)+'" aria-describedby="opcat-discount-error"><span>折</span><button type="submit">送出計算</button></div>'+
      '<small class="opcat-impact-error" id="opcat-discount-error" role="alert" hidden></small></form>'+
      '<div class="opcat-impact-grid" aria-live="polite">'+
      '<article class="opcat-impact-item clearance"><span>出清少收毛利額（估算）</span><strong>'+amount(clearanceLoss)+'</strong><b>占營業額 '+share(clearanceLoss)+'</b><small>'+discountLabel+'</small></article>'+
      '<article class="opcat-impact-item waste"><span>報廢毛利損失淨額</span><strong>'+amount(wasteLoss)+'</strong><b>占營業額 '+(wasteComparable?share(wasteLoss):'—')+'</b><small>直接採用報廢調整金額（含沖回）</small></article>'+
      '<article class="opcat-impact-item combined"><span>兩項合計毛利損失（估算）</span><strong>'+amount(combined)+'</strong><b>占營業額 '+(wasteComparable?share(combined):'—')+'</b><small>出清少收毛利額＋報廢損失淨額</small></article></div>'+
      '<p class="opcat-impact-note">出清少收毛利額＝出清成交額 ÷（折數 ÷ 10）－出清成交額；報廢依庫存調整單成本淨額。出清以同一折數、相同商品可原價售出為估算前提；占營業額比例不等同實際部門毛利率下降。</p></section>';
  }
  function analysisHtml(){
    const currentRows=window.rows;
    if(state.sourceRows!==currentRows){
      state.sourceRows=currentRows;state.discountDraft='';state.discountTenths=null;
      state.sortMode=currentRows?.some(row=>row.reportFamily==='bcif-waste')?'waste':'sales';
      state.department=state.large=state.middle=state.small='';state.level='large';state.visibleCount=200;
    }
    const all=matchingRecords();
    const inventory=Array.isArray(window.opsPilotInventoryAdjustments)?window.opsPilotInventoryAdjustments:[];
    const choiceRecords=all.concat(inventory.map(row=>({row,place:classify(row)})));
    const known=[...new Set(choiceRecords.map(x=>x.place?.department||code(x.row.departmentCode)).filter(Boolean))];
    if(state.department&&!known.includes(state.department))state.department='';
    if(!state.department&&known.length===1)state.department=known[0];
    const largeSet=new Set(available(choiceRecords,'large').filter(x=>x.place).map(x=>x.place.large));
    if(state.large&&!largeSet.has(state.large))state.large='';
    const middleSet=new Set(available(choiceRecords,'middle').filter(x=>x.place).map(x=>x.place.middle));
    if(state.middle&&!middleSet.has(state.middle))state.middle='';
    const smallSet=new Set(available(choiceRecords,'small').filter(x=>x.place).map(x=>x.place.small));
    if(state.small&&!smallSet.has(state.small))state.small='';
    const filteredRows=selectedRows(all),totals=sum(filteredRows),groups=grouping(filteredRows);
    const wasteComparable=window.opsPilotWasteScopeComparable?.(state.department)??true;
    const unknown=all.filter(x=>!x.place).length;
    const scope=[state.department&&state.department+' '+(map.departments[state.department]||'未對照部門'),state.large&&state.large+' '+map.large[state.large],state.level!=='large'&&state.middle&&state.middle+' '+map.middle[state.middle],['small','product'].includes(state.level)&&state.small&&state.small+' '+map.small[state.small]].filter(Boolean).join(' › ')||'全部部門';
    const deferred=state.level==='large'&&(state.middle||state.small)||state.level==='middle'&&state.small;
    const middleSmallCodes=state.middle?Object.keys(map.small).filter(key=>key.slice(0,4)===state.middle):[];
    const sameCategoryNote=state.level!=='large'&&middleSmallCodes.length===1?'分類表中「'+esc(state.middle+' '+map.middle[state.middle])+'」只有「'+esc(middleSmallCodes[0]+' '+map.small[middleSmallCodes[0]])+'」一個小分類，因此中、小分類的金額會相同。':'';
    const select=(key,title)=>'<label>'+title+'<select data-opcat-select="'+key+'">'+choices(key,available(choiceRecords,key))+'</select></label>';
    const pills=Object.entries(levels).map(([key,label])=>'<button type="button" data-opcat-level="'+key+'" class="'+(state.level===key?'active':'')+'">'+label+'</button>').join('');
    const rows=groups.slice(0,state.visibleCount).map(x=>'<tr><td><b>'+esc(x.label)+'</b><small>'+esc(x.key.endsWith('|unknown')?'無法安全對照分類':(state.level==='product'?x.path:x.key))+'</small></td><td>'+money(x.sales)+'</td><td>'+money(x.clearance)+'</td><td>'+money(x.waste)+'</td><td>'+percent(x.clearance,x.sales)+'</td><td>'+percent(x.waste,x.sales)+'</td><td>'+x.items.size+'</td></tr>').join('');
    return '<section class="opcat-card"><div class="opcat-header"><div><small>CATEGORY ANALYSIS</small><h2>全商品分類分析</h2><p>依報表的部門與單品編號自動歸類；金額與比例都按所選範圍重新加總。</p></div><span>分類對照 '+esc(map.version)+'</span></div>'+
      '<div class="opcat-filters">'+select('department','部門')+select('large','大分類')+select('middle','中分類')+select('small','小分類')+'</div>'+
      '<div class="opcat-level"><span>查看層級</span><div>'+pills+'</div></div>'+
      '<label class="opcat-sort">排序依據 <select data-opcat-sort aria-label="分析排序依據">'+
        '<option value="sales"'+(state.sortMode==='sales'?' selected':'')+'>營業額高到低</option>'+
        '<option value="waste"'+(state.sortMode==='waste'?' selected':'')+'>報廢金額高到低</option></select></label>'+
      '<p class="opcat-scope">目前加總範圍：'+esc(scope)+'</p>'+
      '<div class="opcat-kpis"><div><small>營業額</small><b>'+money(totals.sales)+'</b></div><div><small>出清金額／率</small><b>'+money(totals.clearance)+'</b><em>'+percent(totals.clearance,totals.sales)+'</em></div><div><small>報廢金額／率</small><b>'+money(totals.waste)+'</b><em>'+(wasteComparable?percent(totals.waste,totals.sales):'—')+'</em></div><div><small>商品數</small><b>'+totals.items.size+'</b></div></div>'+
      (!wasteComparable&&totals.sales!=null?'<p class="opcat-warning">銷售與 BCIF 報廢涵蓋的部門不同；全範圍報廢率暫不計算。可選擇兩份報表都有涵蓋的部門查看。</p>':'')+
      marginImpact(totals,wasteComparable)+
      wasteRanking(filteredRows)+inventoryPanel()+
      (deferred?'<p class="opcat-note">較細分類的選項已保留，目前不影響這一層的金額；切回較細層級就會繼續套用。</p>':'')+
      (sameCategoryNote?'<p class="opcat-note">'+sameCategoryNote+'</p>':'')+
      (unknown?'<p class="opcat-warning">'+unknown+' 筆資料無法安全對照分類，請檢查報表部門或更新分類表；未分類資料不會硬塞進其他分類。</p>':'')+
      '<div class="opcat-table"><table><thead><tr><th>'+levels[state.level]+'</th><th>營業額</th><th>出清</th><th>報廢</th><th>出清率</th><th>報廢率</th><th>商品數</th></tr></thead><tbody>'+ (rows||'<tr><td colspan="7">此範圍目前沒有可分析資料。</td></tr>')+'</tbody></table></div>'+
      (groups.length>state.visibleCount?'<div class="opcat-more"><span>目前顯示 '+state.visibleCount.toLocaleString()+'／'+groups.length.toLocaleString()+' 筆；可選部門縮小範圍。</span><button type="button" data-opcat-more>顯示更多</button></div>':'')+'</section>';
  }
  function update(){const host=document.querySelector('#v17StableView[data-page="analysis"] .opcat-card');if(host)host.outerHTML=analysisHtml()}
  document.addEventListener('change',event=>{
    if(event.target.matches?.('[data-opcat-sort]')){state.sortMode=event.target.value;state.visibleCount=200;update();return}
    const el=event.target.closest?.('[data-opcat-select]');if(!el)return;
    const key=el.dataset.opcatSelect;state[key]=el.value;state.visibleCount=200;
    if(key==='department'){state.large=state.middle=state.small='';state.level='large'}
    if(key==='large'){state.middle=state.small='';state.level=el.value?'middle':'large'}
    if(key==='middle'){state.small='';state.level=el.value?'small':'middle'}
    if(key==='small')state.level=el.value?'product':'small';
    update();
  });
  document.addEventListener('click',event=>{
    if(event.target.closest?.('[data-opcat-more]')){state.visibleCount+=200;update();return}
    const el=event.target.closest?.('[data-opcat-level]');if(!el)return;
    state.level=el.dataset.opcatLevel;state.visibleCount=200;
    update();
  });
  document.addEventListener('input',event=>{
    if(event.target.matches?.('#v17StableView[data-page="analysis"] #opcat-discount')){
      state.discountDraft=event.target.value;
      const error=event.target.closest('form')?.querySelector('.opcat-impact-error');
      if(error){error.hidden=true;error.textContent=''}
    }
  });
  document.addEventListener('submit',event=>{
    const form=event.target.closest?.('#v17StableView[data-page="analysis"] [data-opcat-discount-form]');
    if(!form)return;
    event.preventDefault();
    const field=form.elements.discount,error=form.querySelector('.opcat-impact-error');
    const raw=field.value.trim(),tenths=Number(raw);
    state.discountDraft=raw;
    if(!raw||!Number.isFinite(tenths)||tenths<=0||tenths>10){
      error.textContent='請輸入大於 0、最多 10 的折數，例如 7 代表七折。';
      error.hidden=false;
      field.focus();
      return;
    }
    state.discountTenths=tenths;
    update();
  });
  window.opsPilotTagImportedPdf=tagImportedPdf;
  window.opsPilotCategoryAnalysisHtml=analysisHtml;
  window.opsPilotCategoryClassify=classify;
})();
