(()=>{
  const $=s=>document.querySelector(s);
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 14h12v7H6zM18 12h.01"/></svg>';

  function reportPeriod(rows){
    const dates=(key)=>rows.map(r=>String(r[key]||'').slice(0,10)).filter(x=>/^\d{4}-\d{2}-\d{2}$/.test(x)).sort();
    const starts=dates('periodStart'),ends=dates('periodEnd');
    if(starts.length&&ends.length)return `${starts[0]} 至 ${ends[ends.length-1]}`;
    return $('#executive .ex513-period')?.textContent?.trim()||'資料期間未提供';
  }

  function buildDocument(action='列印'){
    const rows=window.rows;
    const hasCurrent=!!(window.confirmed&&Array.isArray(rows)&&rows.length);
    const hasComparison=!!window.opsPilotComparisonReady?.();
    const comparing=!!$('#opxApp .opx-nav button[data-page="compare"].active');
    const reporting=!!$('#opxApp .opx-nav button[data-page="report"].active');
    if(comparing&&!hasComparison){
      window.alert('請先加入去年與今年同期的兩份 Top50 報表，再'+action+'銷售對比。');
      return null;
    }
    if(reporting&&!hasCurrent&&!hasComparison){
      window.alert(`請先在總覽或對比頁匯入資料，再${action}整合報告。`);
      return null;
    }
    if(!comparing&&!reporting&&!hasCurrent){
      window.alert(`請先匯入並確認資料，再${action}完整報告。`);
      return null;
    }
    const allSections=window.opsPilotPrintSections?.();
    const sections=allSections?.filter(section=>comparing?section.id==='compare':
      section.id==='report'?(reporting||hasCurrent):
      section.id==='compare'?(reporting&&hasComparison):hasCurrent)
      .map(section=>{
        if(section.id!=='executive')return section;
        const wrapper=document.createElement('div');wrapper.innerHTML=section.html;
        wrapper.querySelectorAll('.opx-import-card').forEach(card=>card.remove());
        return {...section,html:wrapper.innerHTML};
      });
    if(!sections?.length){
      window.alert('報告尚未準備完成，請稍後再試。');
      return null;
    }
    $('#opxPrintDocument')?.remove();
    const root=document.createElement('div');
    root.id='opxPrintDocument';
    root.setAttribute('aria-hidden','true');
    const period=[hasCurrent&&!comparing?reportPeriod(rows):'',(comparing||(reporting&&hasComparison))?window.opsPilotComparisonPeriod?.():''].filter(Boolean).join(' ｜ ');
    root.innerHTML=`<header class="opx-print-intro"><div class="opx-print-brand">OpsPilot｜營運決策系統</div><h1>${reporting?'整合報告':comparing?'銷售對比':'本期營運分析'}</h1><p>資料期間：${esc(period)}${hasCurrent&&!comparing?'　｜　共 '+rows.length.toLocaleString('zh-TW')+' 筆營運匯入紀錄':''}</p></header>`+
      sections.map((section,i)=>`<section class="opx-print-section" data-page="${section.id}"><header><span>章節 ${String(i+1).padStart(2,'0')} / ${sections.length}</span><h2>${esc(section.title)}</h2></header><div class="opx-print-body">${section.html}</div></section>`).join('');
    root.querySelectorAll('details').forEach(detail=>detail.open=true);
    document.body.appendChild(root);
    return {root,sections,period,count:hasCurrent&&!comparing?rows.length:0,comparing,integrated:reporting};
  }

  function preparePrintSummary(root){
    const limit=(containerSelector,rowSelector,count)=>{
      root.querySelectorAll(containerSelector).forEach(container=>{
        [...container.querySelectorAll(rowSelector)].slice(count).forEach(row=>row.remove());
      });
    };
    // The live page keeps its full detail. Only the copied print document is shortened.
    root.querySelectorAll('details,.opcat-filters,.opcat-level,.opcat-sort,.opcat-more,.opcat-impact-form,.yoy-filters,.yoy-controls,.yoy-product-files,.yoy-file,.opx-report-department').forEach(node=>node.remove());
    limit('.opcat-table tbody','tr',5);
    limit('.opcat-rank ol','li',5);
    limit('.opx-list','.opx-row',5);
    limit('.v17-ranklist','.v17-rankrow',5);
    limit('.yoy-table tbody','tr',10);
    root.querySelectorAll('.opx-print-section:not([data-page="compare"]) .opx-section h3').forEach(title=>{
      title.textContent=title.textContent.replace(/Top\s*10/gi,'Top 5');
    });
    root.querySelectorAll('.opx-print-section:not([data-page="compare"]) .opx-pill').forEach(pill=>{
      if(/TOP\s*(?:10|20)/i.test(pill.textContent))pill.textContent='TOP 5';
    });
    root.querySelector('.opx-print-intro p')?.insertAdjacentHTML('beforeend','<span class="opx-print-note">列印摘要：排行最多 5 筆，分類明細最多 5 筆，同期對比最多 10 筆。</span>');
  }

  function printAll(){
    const built=buildDocument();
    if(!built)return;
    preparePrintSummary(built.root);
    window.print();
  }

  function init(){
    const actions=$('#opxApp .opx-actions');
    if(!actions){setTimeout(init,100);return}
    if(actions.querySelector('.opx-print-btn'))return;
    const button=document.createElement('button');
    button.type='button';
    button.className='opx-btn opx-print-btn';
    button.setAttribute('aria-label','列印摘要報告');
    button.innerHTML=`${icon}<span>列印</span>`;
    button.addEventListener('click',printAll);
    actions.appendChild(button);
  }

  window.opsPilotPrint=printAll;
  window.opsPilotBuildDocument=buildDocument;
  window.addEventListener('afterprint',()=>$('#opxPrintDocument')?.remove());
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
