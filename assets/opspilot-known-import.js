/* Recognize the two known monthly ERP workbook layouts before generic column inference. */
(()=>{
  const clean=value=>String(value??'').trim();
  const cell=(sheet,row,column)=>sheet?.[column+row]?.v??null;
  const amount=value=>{
    if(value==null||clean(value)==='')return null;
    const n=Number(clean(value).replace(/,/g,''));
    return Number.isFinite(n)?n:null;
  };
  const attach=(rows,meta)=>{
    Object.defineProperty(rows,'importMeta',{value:{
      sourceType:'spreadsheet',parserSource:'browser-deterministic',sourceFile:meta.sourceFile,
      validation:{status:'unverified',checks:[]},requiresReview:true,...meta
    },configurable:true});
    return rows;
  };
  const monthPeriod=sheetName=>{
    const match=clean(sheetName).match(/^(\d{4})(0[1-9]|1[0-2])\s+(報廢|C\+I)$/);
    if(!match)return null;
    const year=Number(match[1]),month=Number(match[2]);
    return {kind:match[3],start:`${year}-${match[2]}-01`,
      end:`${year}-${match[2]}-${String(new Date(year,month,0).getDate()).padStart(2,'0')}`};
  };

  function adjustmentSheet(sheet,name){
    const last=window.XLSX.utils.decode_range(sheet['!ref']).e.r+1;
    let header=0;
    for(let n=1;n<=Math.min(last,15);n++){
      if(['DP','Fullcode','Cname','Amt'].every((value,index)=>clean(cell(sheet,n,'ABCD'[index]))===value)){
        header=n;break;
      }
    }
    if(!header)throw new Error(name+' 找不到 DP／Fullcode／Cname／Amt 表頭，已停止匯入。');
    const rows=[];
    for(let n=header+1;n<=last;n++){
      const values='ABCD'.split('').map(column=>cell(sheet,n,column));
      if(values.every(value=>value==null||clean(value)===''))continue;
      const department=clean(values[0]).padStart(2,'0'),fullcode=clean(values[1]),item=clean(values[2]);
      const value=amount(values[3]);
      if(!/^\d{2}$/.test(department)||!/^\d{8}$/.test(fullcode)||
         !fullcode.startsWith(department)||!item||value==null)
        throw new Error(name+' 第 '+n+' 列部門、商品碼、名稱或金額不完整，已停止匯入。');
      rows.push({departmentCode:department,sku:fullcode.slice(2),fullcode,item,amount:value});
    }
    if(!rows.length)throw new Error(name+' 沒有可分析的商品明細。');
    return rows;
  }

  function parseBcif(workbook,file){
    const entries=workbook.SheetNames.map(name=>({name,period:monthPeriod(name)}));
    const wasteEntry=entries.find(x=>x.period?.kind==='報廢');
    const inventoryEntry=entries.find(x=>x.period?.kind==='C+I');
    if(!wasteEntry||!inventoryEntry||wasteEntry.period.start!==inventoryEntry.period.start)
      throw new Error('BCIF 檔案需要同月份的「報廢」與「C+I」工作表。');
    for(const entry of [wasteEntry,inventoryEntry]){
      const sheet=workbook.Sheets[entry.name];
      if(!sheet?.['!ref']||!clean(cell(sheet,1,'A')).startsWith('RPB012 : Store Adjustments->PT(BCIF)'))
        throw new Error(entry.name+' 的 BCIF 報表識別不符。');
    }
    const period=wasteEntry.period;
    const waste=adjustmentSheet(workbook.Sheets[wasteEntry.name],wasteEntry.name);
    const inventory=adjustmentSheet(workbook.Sheets[inventoryEntry.name],inventoryEntry.name);
    const base={periodStart:period.start,periodEnd:period.end,sourceFile:file.name,sourceType:'bcif-monthly'};
    const rows=waste.map(row=>({...base,departmentCode:row.departmentCode,sku:row.sku,
      item:row.item,waste:-row.amount,adjustmentAmount:row.amount,reportFamily:'bcif-waste'}));
    const inventoryAdjustments=inventory.map(row=>({...base,departmentCode:row.departmentCode,
      sku:row.sku,item:row.item,inventoryAdjustment:row.amount,reportFamily:'bcif-inventory'}));
    const filter=clean(cell(workbook.Sheets[wasteEntry.name],4,'A'));
    const store=filter.match(/Store\s*=\s*(\d{3})\b/)?.[1]||'';
    const departmentFilter=filter.split('Department = ')[1]?.split(') 和 ')[0]||'';
    const coverageDepartments=[...new Set([...departmentFilter.matchAll(/\b(\d{2}):/g)].map(match=>match[1]))];
    return attach(rows,{sourceFile:file.name,reportType:'BCIF 月報：報廢與 C+I',parser:'bcif-monthly-v1',
      periodStart:period.start,periodEnd:period.end,storeCode:store,
      coverageDepartments,
      inventoryAdjustments,wasteRows:rows.length,inventoryRows:inventory.length,
      wasteCost:rows.reduce((sum,row)=>sum+row.waste,0),
      inventoryNet:inventory.reduce((sum,row)=>sum+row.amount,0)});
  }

  async function parse(file){
    const ext=clean(file?.name).split('.').pop().toLowerCase();
    if(!['xlsx','xlsm'].includes(ext)||!window.XLSX)return null;
    // Large, unrelated spreadsheets keep their existing backend path.
    if(file.size>6000000&&!/top\s*50|bcif/i.test(file.name))return null;
    let workbook;
    try{workbook=window.XLSX.read(await file.arrayBuffer(),{
      type:'array',cellFormula:false,cellHTML:false,cellStyles:false
    })}catch{return null}
    const salesName=workbook.SheetNames.find(name=>name.toLowerCase()==='salesdetail');
    const salesSheet=workbook.Sheets[salesName];
    if(salesSheet&&['日期','Dp','Item Code','Sub Code'].every((value,index)=>
      clean(cell(salesSheet,1,'ABCD'[index]))===value)&&
      clean(cell(salesSheet,1,'H'))==='Sales Amount之總計'){
      const parsed=await window.opsPilotParseTop50(file,workbook);
      return attach(parsed.rows.map(row=>({departmentCode:row.department,sku:row.sku,
        item:row.item,qty:row.qty,sales:row.sales,periodStart:parsed.period.start,
        periodEnd:parsed.period.end,sourceFile:file.name,sourceType:'top50-sales',reportFamily:'top50-sales'})),
      {sourceFile:file.name,reportType:'Top50 SalesDetail 全商品銷售',parser:'top50-salesdetail-v1',
        periodStart:parsed.period.start,periodEnd:parsed.period.end,
        products:parsed.rows.length,departments:parsed.departments,unmapped:parsed.unmapped});
    }
    if(workbook.SheetNames.some(name=>
      clean(cell(workbook.Sheets[name],1,'A')).startsWith('RPB012 : Store Adjustments->PT(BCIF)')))
      return parseBcif(workbook,file);
    return null;
  }
  window.opsPilotParseKnownWorkbook=parse;
})();
