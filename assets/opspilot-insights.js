/* Current-period insights. Source rows are read on each render so a new import never reuses old copy. */
(()=>{
  const esc=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const number=value=>value==null||value===''||!Number.isFinite(Number(value))?null:Number(value);
  const money=value=>value==null?'—':new Intl.NumberFormat('zh-TW',{style:'currency',currency:'TWD',maximumFractionDigits:0}).format(value);
  const pct=value=>value==null||!Number.isFinite(value)?'—':(value*100).toFixed(2)+'%';
  const pp=value=>(Math.abs(value)*100).toFixed(2)+' 個百分點';
  const sum=(list,key)=>{
    let value=null;
    for(const row of list){const n=number(row[key]);if(n!=null)value=(value??0)+n}
    return value;
  };
  const rate=(part,total)=>part!=null&&total!=null&&total>0?part/total:null;
  const shortDate=value=>String(value).replaceAll('-','/');

  function period(list){
    const starts=list.map(row=>row.periodStart).filter(x=>/^\d{4}-\d{2}-\d{2}$/.test(String(x))).sort();
    const ends=list.map(row=>row.periodEnd).filter(x=>/^\d{4}-\d{2}-\d{2}$/.test(String(x))).sort();
    if(starts.length&&ends.length)return shortDate(starts[0])+'～'+shortDate(ends.at(-1));
    const dated=list.filter(row=>row.sales!=null&&row.date instanceof Date&&!isNaN(row.date))
      .map(row=>[row.date.getFullYear(),String(row.date.getMonth()+1).padStart(2,'0'),String(row.date.getDate()).padStart(2,'0')].join('-')).sort();
    return dated.length?shortDate(dated[0])+'～'+shortDate(dated.at(-1)):'資料期間未提供';
  }
  function threshold(){
    try{
      const t=JSON.parse(sessionStorage.getItem('opsAnomalyThresholdsV58')||'null');
      if(t&&Number.isFinite(Number(t.clearance))&&Number.isFinite(Number(t.waste)))
        return {clearance:Number(t.clearance),waste:Number(t.waste)};
    }catch{}
    return null;
  }
  function products(list){
    const grouped=new Map();
    for(const row of list){
      const sku=String(row.sku||'').trim(),name=String(row.item||sku||'').trim();
      if(!sku&&!name)continue;
      const department=String(row.departmentCode||'').trim();
      const key=department+'|'+(sku||name);
      if(!grouped.has(key))grouped.set(key,{key,name:name||sku,sku,sales:null,clearance:null,waste:null});
      const item=grouped.get(key);
      if(name&&(!item.name||item.name===item.sku))item.name=name;
      for(const field of ['sales','clearance','waste']){
        const n=number(row[field]);if(n!=null)item[field]=(item[field]??0)+n;
      }
    }
    return [...grouped.values()];
  }
  function salesGroups(list,totalSales){
    const map=window.opsPilotFreshCategoryMap||{};
    const departments=new Set(list.filter(row=>number(row.sales)!=null)
      .map(row=>window.opsPilotCategoryClassify?.(row)?.department||String(row.departmentCode||'').trim()).filter(Boolean));
    const byDepartment=departments.size>1,grouped=new Map();
    for(const row of list){
      const sales=number(row.sales);if(sales==null)continue;
      const place=window.opsPilotCategoryClassify?.(row);
      const department=place?.department||String(row.departmentCode||'').trim();
      const code=byDepartment?(department||'unknown'):(place?.large||'unknown');
      const label=byDepartment?(map.departments?.[department]||'未辨識部門'):
        (map.large?.[code]||'未對照分類');
      if(!grouped.has(code))grouped.set(code,{key:code,name:label,amount:0});
      grouped.get(code).amount+=sales;
    }
    return {label:byDepartment?'部門':'大分類',items:[...grouped.values()].sort((a,b)=>b.amount-a.amount||a.key.localeCompare(b.key)).slice(0,3),total:totalSales};
  }
  function rankedProducts(items,field){
    return items.filter(item=>item[field]!=null&&item[field]>0).sort((a,b)=>b[field]-a[field]||a.key.localeCompare(b.key)).slice(0,3)
      .map(item=>({name:item.name,amount:item[field],key:item.key}));
  }
  function rankList(items,total,empty,shareLabel='此項總額'){
    if(!items.length)return '<div class="oi-empty">'+esc(empty)+'</div>';
    return '<ol class="oi-rank">'+items.map(item=>{
      const share=rate(item.amount,total);
      return '<li><div><b>'+esc(item.name)+'</b><small>'+money(item.amount)+' · 占'+esc(shareLabel)+' '+pct(share)+'</small></div>'+
        '<span>'+pct(share)+'</span><i style="width:'+Math.min(100,Math.max(0,(share??0)*100))+'%"></i></li>';
    }).join('')+'</ol>';
  }
  function rateCard(label,amount,sales,limit,scopeNote=''){
    const actual=rate(amount,sales),hasLimit=limit!=null&&Number.isFinite(limit)&&limit>=0;
    const difference=actual!=null&&hasLimit?actual-limit:null;
    const comparison=scopeNote|| (difference==null?(actual==null?'需要同時有營業額與此項金額':'尚未設定警戒值'):
      Math.abs(difference)<1e-9?'等於警戒值':(difference>0?'高於警戒值 ':'低於警戒值 ')+pp(difference));
    return '<article class="oi-rate '+(difference!=null&&difference>0?'above':'')+'"><span>'+label+'</span><b>'+pct(actual)+'</b><small>'+money(amount)+' ÷ '+money(sales)+'</small>'+
      '<p>'+esc(comparison)+(hasLimit?'（警戒 '+pct(limit)+'）':'')+'</p></article>';
  }
  function insightHtml(){
    const list=Array.isArray(window.rows)?window.rows:[];
    if(!window.confirmed||!list.length)return '<section class="oi-empty-state"><h2>先匯入本期資料</h2><p>在總覽加入銷售報表；有出清與報廢資料時，這裡會分開呈現金額、占比與集中品項。</p></section>';
    const sales=sum(list,'sales'),clearance=sum(list,'clearance'),waste=sum(list,'waste');
    const items=products(list),salesItems=rankedProducts(items,'sales');
    const itemCount=items.filter(item=>item.sales!=null).length;
    const topClearance=rankedProducts(items,'clearance'),topWaste=rankedProducts(items,'waste');
    const positiveWaste=items.reduce((total,item)=>total+Math.max(0,item.waste??0),0);
    const groups=salesGroups(list,sales),t=threshold();
    const wasteComparable=window.opsPilotWasteScopeComparable?.()??true;
    const notes=[];
    if(groups.items[0]&&sales!=null&&sales>0)notes.push('營業額最高的'+groups.label+'是「'+groups.items[0].name+'」，占本期營業額 '+pct(groups.items[0].amount/sales)+'。');
    if(topClearance[0]&&clearance>0)notes.push('出清成交額最高的商品是「'+topClearance[0].name+'」，占全部出清 '+pct(topClearance[0].amount/clearance)+'。');
    if(topWaste[0]&&positiveWaste>0)notes.push('報廢成本淨額最高的商品是「'+topWaste[0].name+'」，占正數報廢品項合計 '+pct(topWaste[0].amount/positiveWaste)+'。');
    if(!notes.length)notes.push('目前可用資料不足以判斷集中品項；匯入對應報表後會補上。');
    const salesDates=new Set(list.filter(row=>number(row.sales)!=null&&row.date instanceof Date&&!isNaN(row.date)).map(row=>row.date.toDateString()));
    const coverage=salesDates.size?`銷售報表提供 ${salesDates.size} 個實際日期；本頁只彙總已匯入的日期。`:
      '銷售資料為期間彙總或缺少逐日日期，本頁不推算單日變化。';
    const missing=[sales==null?'銷售':null,clearance==null?'出清':null,waste==null?'報廢':null].filter(Boolean);
    return '<div class="oi-page"><section class="oi-intro"><small>本期洞察 · '+esc(period(list))+'</small><h2>從實際數字找重點</h2>'+
      '<p>先看營業額落在哪些部門或分類，再分別看出清成交額與報廢成本。出清成交額本身不是毛利損失。</p></section>'+
      '<div class="oi-summary">'+
        '<article><span>本期營業額</span><b>'+money(sales)+'</b><small>銷售報表加總</small></article>'+
        '<article><span>出清成交額</span><b>'+money(clearance)+'</b><small>占營業額 '+pct(rate(clearance,sales))+'</small></article>'+
        '<article><span>報廢成本淨額</span><b>'+money(waste)+'</b><small>占營業額 '+pct(rate(waste,wasteComparable?sales:null))+'</small></article>'+
        '<article><span>有銷售資料的商品</span><b>'+(sales==null?'—':itemCount.toLocaleString('zh-TW'))+'</b><small>相同商品編號合併計算</small></article></div>'+
      '<section class="oi-headline"><h3>本期看到了什麼</h3><ul>'+notes.map(note=>'<li>'+esc(note)+'</li>').join('')+'</ul></section>'+
      '<section class="oi-rate-section"><div class="oi-section-head"><div><small>實際占比與警戒值</small><h3>出清、報廢分開看</h3></div><p>警戒值使用匯入時設定的標準；沒有資料就不判定超標。</p></div>'+
        '<div class="oi-rate-grid">'+rateCard('出清成交額占營業額',clearance,sales,t?.clearance)+rateCard('報廢成本淨額占營業額',waste,wasteComparable?sales:null,t?.waste,wasteComparable?'':'涵蓋部門不同，暫不判定')+'</div>'+
        (!wasteComparable&&sales!=null?'<p>銷售與 BCIF 報廢涵蓋部門不同；請到「分析」選擇兩份資料都有的部門，才計算報廢率。</p>':'')+'</section>'+
      '<div class="oi-detail-grid"><section class="oi-detail"><div class="oi-detail-title"><span>銷售結構</span><h3>營業額集中在哪裡</h3><p>依'+groups.label+'加總；下方同時標出最高銷售商品。</p></div>'+rankList(groups.items,sales,'目前沒有可分析的銷售分類。','營業額')+
        (salesItems[0]?'<p class="oi-detail-foot">最高銷售商品：<b>'+esc(salesItems[0].name)+'</b>　'+money(salesItems[0].amount)+'（占營業額 '+pct(rate(salesItems[0].amount,sales))+'）</p>':'')+'</section>'+
      '<section class="oi-detail"><div class="oi-detail-title"><span>出清結構</span><h3>哪些商品有出清</h3><p>按出清成交額排序，這不是折扣損失額。</p></div>'+rankList(topClearance,clearance,clearance==null?'尚未匯入出清金額。':'目前沒有正數出清紀錄。','出清成交額')+
        '<p class="oi-detail-foot">要算出清少收多少毛利，請到「分析」輸入實際折數。</p></section>'+
      '<section class="oi-detail"><div class="oi-detail-title"><span>報廢結構</span><h3>哪些商品有報廢</h3><p>按報廢成本淨額排序，已計入沖回調整。</p></div>'+rankList(topWaste,positiveWaste,waste==null?'尚未匯入報廢調整單。':'目前沒有正數報廢淨額。','正數報廢品項合計')+
        '<p class="oi-detail-foot">總報廢採調整單成本淨額；品項占比以正數報廢品項合計為分母，避免沖回造成占比超過 100%。</p></section></div>'+
      '<section class="oi-data-note"><h3>這份洞察的資料範圍</h3><p>'+esc(coverage)+(missing.length?' 尚缺 '+esc(missing.join('、'))+' 金額；缺少資料不視為 0。':'')+'</p></section></div>';
  }
  window.opsPilotInsightHtml=insightHtml;
})();
