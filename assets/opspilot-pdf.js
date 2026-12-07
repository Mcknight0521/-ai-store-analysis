(()=>{
  const $=s=>document.querySelector(s);
  const text=el=>String(el?.textContent||'').replace(/\s+/g,' ').trim();
  let exporting=false,blobUrl=null;

  function collect(node,out){
    if(node.nodeType!==1)return;
    if(node.matches('svg,script,style,button,summary,.track,.opx-progress,.opx-icon,.v17-icon,.mini,.step,.no,.opx-rank,.opx-num,.v17-rankrow .no'))return;
    const add=(kind,value)=>{const valueText=String(value||'').replace(/\s+/g,' ').trim();if(valueText)out.push({kind,text:valueText})};
    if(node.matches('table')){
      const headers=[...node.querySelectorAll('thead th')].map(text);
      const rows=[...node.querySelectorAll('tbody tr')];
      add('heading',`商品明細（${rows.length} 筆）`);
      rows.forEach((row,index)=>{
        const cells=[...row.querySelectorAll('td,th')].map(text);
        add('detail',`${index+1}. ${cells.map((value,i)=>`${headers[i]||`欄位${i+1}`}：${value||'—'}`).join('　｜　')}`);
      });
      return;
    }
    if(node.matches('.opx-row,.v17-rankrow')){
      const rank=text(node.querySelector('.opx-rank,.no'));
      const name=text(node.querySelector('.opx-name b,.copy b'));
      const note=text(node.querySelector('.opx-name small,.copy small'));
      const value=text(node.querySelector('.opx-value,.v17-rankrow strong'));
      add('item',`${rank?rank+'. ':''}${name}${note?'｜'+note:''}${value?'｜'+value:''}`);
      return;
    }
    if(node.matches('.opx-kpi,.v17-money-grid article,.v17-structure-grid article,.opx-metric')){
      const label=text(node.querySelector('.label span,small,span'));
      const value=text(node.querySelector('b,strong'));
      const note=text(node.querySelector('b~small,b~span'));
      add('item',`${label}${label&&value?'：':''}${value}${note?'｜'+note:''}`);
      return;
    }
    if(node.matches('h1,h2,h3,h4')){add('heading',text(node));return}
    if(node.matches('p')){add('body',text(node));return}
    if(!node.children.length){add('note',text(node));return}
    [...node.children].forEach(child=>collect(child,out));
  }

  function sectionTokens(root){
    return [...root.querySelectorAll('.opx-print-section')].map(section=>{
      const out=[];
      collect(section.querySelector('.opx-print-body'),out);
      return {title:text(section.querySelector(':scope > header h2')),tokens:out};
    });
  }

  function filename(period){
    const dates=period.match(/\d{4}-\d{2}-\d{2}/g);
    return `OpsPilot_營運分析_${dates?.length>=2?dates[0]+'_'+dates[1]:new Date().toISOString().slice(0,10)}.pdf`;
  }

  async function renderPdf(sections,period,count,progress){
    const PDF=window.jspdf?.jsPDF;
    if(!PDF)throw new Error('PDF 元件尚未載入，請重新開啟網頁。');
    const pdf=new PDF({orientation:'portrait',unit:'mm',format:'a4',compress:true});
    const canvas=document.createElement('canvas');
    const W=1050,H=1485,M=58,BOTTOM=H-88;
    canvas.width=W;canvas.height=H;
    const ctx=canvas.getContext('2d');
    if(!ctx)throw new Error('此瀏覽器無法建立 PDF 畫布。');
    let page=0,y=0,currentTitle='';
    const font='"PingFang TC","Noto Sans TC","Microsoft JhengHei",sans-serif';
    const styles={heading:{size:24,line:36,color:'#183d79',weight:'700',gap:10},body:{size:19,line:30,color:'#314159',weight:'400',gap:8},item:{size:18,line:28,color:'#233752',weight:'500',gap:5},note:{size:17,line:26,color:'#65748a',weight:'400',gap:3},detail:{size:16,line:25,color:'#34435a',weight:'400',gap:3}};
    function setFont(style){ctx.font=`${style.weight} ${style.size}px ${font}`;ctx.fillStyle=style.color;ctx.textBaseline='top'}
    function writePage(){
      if(!page)return;
      ctx.fillStyle='#e2e9f4';ctx.fillRect(M,H-64,W-M*2,1);
      setFont({weight:'400',size:15,color:'#8796ae'});
      ctx.fillText(`OpsPilot　｜　第 ${page} 頁`,M,H-52);
      pdf.addImage(canvas.toDataURL('image/jpeg',.86),'JPEG',0,0,210,297,undefined,'FAST');
    }
    function startPage(title,continued=false){
      if(page){writePage();pdf.addPage()}
      page++;
      ctx.fillStyle='#fff';ctx.fillRect(0,0,W,H);
      setFont({weight:'700',size:17,color:'#607eaf'});
      ctx.fillText('OpsPilot　營運決策系統',M,44);
      setFont({weight:'700',size:30,color:'#14294a'});
      ctx.fillText(`${title}${continued?'（續）':''}`,M,79);
      setFont({weight:'400',size:16,color:'#7888a1'});
      ctx.fillText(`資料期間：${period}　｜　${count.toLocaleString('zh-TW')} 筆匯入紀錄`,M,122);
      ctx.fillStyle='#dce6f3';ctx.fillRect(M,155,W-M*2,2);
      y=179;
    }
    function wrapped(value,maxWidth){
      const result=[];
      for(const paragraph of String(value).split('\n')){
        let line='';
        for(const char of Array.from(paragraph)){
          if(line&&ctx.measureText(line+char).width>maxWidth){result.push(line);line=char}else line+=char;
        }
        result.push(line);
      }
      return result;
    }
    function draw(token){
      const style=styles[token.kind]||styles.body;
      setFont(style);
      const lines=wrapped(token.text,W-M*2-(token.kind==='detail'?14:0));
      for(const line of lines){
        if(y+style.line>BOTTOM){startPage(currentTitle,true);setFont(style)}
        ctx.fillText(line,M+(token.kind==='detail'?14:0),y);
        y+=style.line;
      }
      y+=style.gap;
    }
    for(let i=0;i<sections.length;i++){
      currentTitle=`${String(i+1).padStart(2,'0')}　${sections[i].title}`;
      startPage(currentTitle);
      progress(`正在製作 ${sections[i].title}（${i+1}/${sections.length}）…`);
      for(let j=0;j<sections[i].tokens.length;j++){
        draw(sections[i].tokens[j]);
        if(j&&j%70===0)await new Promise(resolve=>setTimeout(resolve,0));
      }
    }
    writePage();
    return {blob:pdf.output('blob'),pages:page};
  }

  function dialog(){
    $('#opxPdfDialog')?.remove();
    const layer=document.createElement('div');
    layer.id='opxPdfDialog';
    layer.className='opx-pdf-dialog';
    layer.innerHTML='<div class="opx-pdf-panel" role="dialog" aria-modal="true" aria-labelledby="opxPdfTitle"><h2 id="opxPdfTitle">製作完整 PDF</h2><p id="opxPdfStatus" role="status">正在整理六個章節…</p><div class="opx-pdf-actions" hidden><a class="opx-pdf-primary" id="opxPdfDownload">下載 PDF</a><button type="button" id="opxPdfShare" hidden>分享／存到檔案</button><a id="opxPdfOpen" target="_blank" rel="noopener">開啟 PDF</a></div><p class="opx-pdf-hint" hidden>若手機沒有直接下載，請按「分享／存到檔案」；也可以先開啟 PDF 再使用分享功能。</p><button type="button" class="opx-pdf-close" id="opxPdfClose" disabled>關閉</button></div>';
    document.body.appendChild(layer);
    return layer;
  }

  async function exportPdf(){
    if(exporting)return;
    const built=window.opsPilotBuildDocument?.('匯出 PDF');
    if(!built)return;
    exporting=true;
    const sections=sectionTokens(built.root);
    built.root.remove();
    const layer=dialog(),status=layer.querySelector('#opxPdfStatus'),close=layer.querySelector('#opxPdfClose');
    const button=$('#opxApp .opx-export-btn');
    if(button)button.disabled=true;
    try{
      await new Promise(resolve=>setTimeout(resolve,0));
      const result=await renderPdf(sections,built.period,built.count,message=>{status.textContent=message});
      if(blobUrl)URL.revokeObjectURL(blobUrl);
      blobUrl=URL.createObjectURL(result.blob);
      const name=filename(built.period);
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
