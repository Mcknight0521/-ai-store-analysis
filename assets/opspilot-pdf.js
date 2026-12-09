(()=>{
  const $=s=>document.querySelector(s);
  const text=el=>String(el?.textContent||'').replace(/\s+/g,' ').trim();
  let exporting=false,blobUrl=null;

  function filename(period,comparing=false,integrated=false){
    if(integrated)return 'OpsPilot_整合報告_'+period.replace(/[^0-9]+/g,'_').replace(/^_|_$/g,'')+'.pdf';
    if(comparing)return 'OpsPilot_銷售對比_'+period.replace(/[^0-9]+/g,'_').replace(/^_|_$/g,'')+'.pdf';
    const dates=period.match(/\d{4}-\d{2}-\d{2}/g);
    return `OpsPilot_營運分析_${dates?.length>=2?dates[0]+'_'+dates[1]:new Date().toISOString().slice(0,10)}.pdf`;
  }

  function stageFor(section,period){
    const stage=document.createElement('div');
    stage.className='opx-pdf-stage opx-app';
    stage.style.width=`${Math.min(1040,Math.max(340,document.documentElement.clientWidth||390))}px`;
    const hero=$('#opxApp .opx-hero');
    stage.innerHTML=`<main class="opx-main">${hero?.outerHTML||`<div class="opx-hero"><h1>${section.title}</h1></div>`}<div class="opx-pdf-content">${section.html}</div></main>`;
    const title=stage.querySelector('.opx-hero h1');
    if(title)title.textContent=section.title;
    const heroBox=stage.querySelector('.opx-hero');
    if(heroBox){
      let status=heroBox.querySelector('.opx-status');
      if(!status){status=document.createElement('div');status.className='opx-status';heroBox.appendChild(status)}
      status.textContent=period;
    }
    stage.querySelectorAll('[id]').forEach(el=>el.removeAttribute('id'));
    stage.querySelectorAll('details').forEach(detail=>detail.open=true);
    // Preserve the current sort. Shorten only the copied category detail tables.
    stage.querySelectorAll('.v172-detail-content table').forEach(table=>{
      [...table.querySelectorAll('tbody tr')].slice(5).forEach(row=>row.remove());
    });
    if(stage.querySelector('.opcat-level [data-opcat-level="product"].active')){
      [...stage.querySelectorAll('.opcat-table tbody tr')].slice(5).forEach(row=>row.remove());
    }
    stage.setAttribute('aria-hidden','true');
    document.body.appendChild(stage);
    return stage;
  }

  async function renderPdf(sections,period,progress){
    const PDF=window.jspdf?.jsPDF;
    if(!PDF||!window.html2canvas)throw new Error('PDF 元件尚未載入，請重新開啟網頁。');
    const pdf=new PDF({orientation:'portrait',unit:'mm',format:'a4',compress:true});
    let pages=0;
    for(let i=0;i<sections.length;i++){
      progress(`正在擷取${sections[i].title}畫面（${i+1}/${sections.length}）…`);
      const stage=stageFor(sections[i],period);
      try{
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        const canvas=await window.html2canvas(stage,{backgroundColor:'#f4f7fb',scale:Math.min(2,1400/stage.offsetWidth),useCORS:true,logging:false,scrollX:0,scrollY:0});
        const slice=Math.floor(canvas.width*297/210);
        for(let top=0;top<canvas.height;top+=slice){
          const part=document.createElement('canvas');
          part.width=canvas.width;part.height=Math.min(slice,canvas.height-top);
          const ctx=part.getContext('2d');
          ctx.fillStyle='#f4f7fb';ctx.fillRect(0,0,part.width,part.height);
          ctx.drawImage(canvas,0,top,canvas.width,part.height,0,0,part.width,part.height);
          if(pages)pdf.addPage();
          pdf.addImage(part.toDataURL('image/jpeg',.87),'JPEG',0,0,210,part.height*210/part.width,undefined,'FAST');
          pages++;
        }
        canvas.width=canvas.height=0;
      }finally{stage.remove()}
      await new Promise(resolve=>setTimeout(resolve,0));
    }
    return {blob:pdf.output('blob'),pages};
  }

  function dialog(){
    $('#opxPdfDialog')?.remove();
    const layer=document.createElement('div');
    layer.id='opxPdfDialog';
    layer.className='opx-pdf-dialog';
    layer.innerHTML='<div class="opx-pdf-panel" role="dialog" aria-modal="true" aria-labelledby="opxPdfTitle"><h2 id="opxPdfTitle">製作完整 PDF</h2><p id="opxPdfStatus" role="status">正在整理頁面…</p><div class="opx-pdf-actions" hidden><a class="opx-pdf-primary" id="opxPdfDownload">下載 PDF</a><button type="button" id="opxPdfShare" hidden>分享／存到檔案</button><a id="opxPdfOpen" target="_blank" rel="noopener">開啟 PDF</a></div><p class="opx-pdf-hint" hidden>若手機沒有直接下載，請按「分享／存到檔案」；也可以先開啟 PDF 再使用分享功能。</p><button type="button" class="opx-pdf-close" id="opxPdfClose" disabled>關閉</button></div>';
    document.body.appendChild(layer);
    return layer;
  }

  async function exportPdf(){
    if(exporting)return;
    const built=window.opsPilotBuildDocument?.('匯出 PDF');
    if(!built)return;
    exporting=true;
    const sections=built.sections;
    built.root.remove();
    const layer=dialog(),status=layer.querySelector('#opxPdfStatus'),close=layer.querySelector('#opxPdfClose');
    const button=$('#opxApp .opx-export-btn');
    if(button)button.disabled=true;
    try{
      await new Promise(resolve=>setTimeout(resolve,0));
      const result=await renderPdf(sections,built.period,message=>{status.textContent=message});
      if(blobUrl)URL.revokeObjectURL(blobUrl);
      blobUrl=URL.createObjectURL(result.blob);
      const name=filename(built.period,built.comparing,built.integrated);
      const download=layer.querySelector('#opxPdfDownload');
      download.href=blobUrl;download.download=name;
      layer.querySelector('#opxPdfOpen').href=blobUrl;
      const share=layer.querySelector('#opxPdfShare');
      if(typeof File==='function'&&navigator.share&&navigator.canShare){
        const file=new File([result.blob],name,{type:'application/pdf'});
        if(navigator.canShare({files:[file]})){
          share.hidden=false;
          share.onclick=async()=>{try{await navigator.share({files:[file],title:'OpsPilot 營運分析'})}catch(error){if(error?.name!=='AbortError')status.textContent='無法開啟分享；請改按「下載 PDF」或「開啟 PDF」。'}};
        }
      }
      layer.querySelector('.opx-pdf-actions').hidden=false;
      layer.querySelector('.opx-pdf-hint').hidden=false;
      status.textContent=`PDF 已產生，共 ${result.pages} 頁。請按「下載 PDF」。`;
    }catch(error){
      console.error('OpsPilot PDF export failed:',error);
      status.textContent=`PDF 產生失敗：${error?.message||'請重新整理後再試。'}`;
    }finally{
      exporting=false;
      if(button)button.disabled=false;
      close.disabled=false;
      close.onclick=()=>layer.remove();
    }
  }

  function init(){
    const actions=$('#opxApp .opx-actions');
    if(!actions){setTimeout(init,100);return}
    if(actions.querySelector('.opx-export-btn'))return;
    const button=document.createElement('button');
    button.type='button';button.className='opx-btn opx-export-btn';
    button.setAttribute('aria-label','匯出完整 PDF');
    button.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h9l4 4v14H6zM15 3v5h5M9 14h7m-7 3h5"/></svg><span>PDF</span>';
    button.addEventListener('click',exportPdf);
    actions.appendChild(button);
  }

  window.opsPilotExportPdf=exportPdf;
  window.addEventListener('beforeunload',()=>{if(blobUrl)URL.revokeObjectURL(blobUrl)});
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
