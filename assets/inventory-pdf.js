// Local fallback for the ERP "庫存調整單" PDF when the parser API is unavailable.
// Only accept rows whose item, dates, quantity and amount agree with the PDF.
(function (root) {
  'use strict';

  const numberPattern = /^-?[\d,]+(?:\.\d+)?$/;
  const datePattern = /^\d{2}\/\d{2}\/\d{4}$/;
  const skuPattern = /^\d{6}$/;
  const refPattern = /^F\d{6,}$/;
  const reasonPattern = /^[A-Z]-[A-Za-z][A-Za-z-]*$/;
  const trim = value => String(value ?? '').replace(/\u00a0/g, ' ').trim();
  const numeric = value => numberPattern.test(trim(value)) ? Number(trim(value).replace(/,/g, '')) : null;

  function isoDate(value) {
    if (!datePattern.test(value)) return null;
    const [day, month, year] = value.split('/').map(Number);
    const date = new Date(year, month - 1, day);
    if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
    return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }

  function parseInventoryAdjustmentPdf(rawPages, fileName, period) {
    const rows = [], reasons = new Set();
    let rawTransactionCount = 0;

    for (let pageNumber = 0; pageNumber < rawPages.length; pageNumber++) {
      const page = rawPages[pageNumber];
      // PDF.js atomic text keeps the two printed lines of each transaction separate.
      const items = (page.atomicItems?.length ? page.atomicItems : page.items || [])
        .map(item => ({ ...item, text: trim(item.text) })).filter(item => item.text);
      const header = label => items.find(item => item.text === label);
      const skuHeader = header('單品編號'), itemHeader = header('單品名稱');
      const detailHeader = header('細目編號'), costHeader = header('最後進價');
      const beforeHeader = header('期末庫存'), afterHeader = header('調整後期末庫存');
      const qtyHeader = header('調整量'), flagHeader = header('出清');
      const diffHeader = header('差異%'), userHeader = header('使用者帳號');
      if (![skuHeader, itemHeader, detailHeader, costHeader, beforeHeader, afterHeader, qtyHeader, flagHeader].every(Boolean)) {
        throw new Error(`庫存調整單第 ${pageNumber + 1} 頁缺少必要欄名，無法安全匯入。`);
      }

      const rowAxis = [90, 270].includes(page.rotation) ? 'x' : 'y';
      const columnAxis = rowAxis === 'x' ? 'y' : 'x';
      const rowAt = item => Number(item[rowAxis]);
      const colAt = item => Number(item[columnAxis]);
      const reason = items.find(item => reasonPattern.test(item.text))?.text || '';
      if (reason) reasons.add(reason);

      // A six-digit value in the SKU column is one transaction, even if the
      // same product occurs many times on this page.
      const anchors = items.filter(item => skuPattern.test(item.text) &&
        Math.abs(colAt(item) - colAt(skuHeader)) <= 28 &&
        Math.abs(rowAt(item) - rowAt(skuHeader)) > 8)
        .sort((a, b) => rowAt(a) - rowAt(b));
      rawTransactionCount += anchors.length;
      for (let index = 0; index < anchors.length; index++) {
        const anchor = anchors[index], position = rowAt(anchor);
        const next = anchors[index + 1] ? rowAt(anchors[index + 1]) : Infinity;
        const group = items.filter(item => rowAt(item) >= position - 2 && rowAt(item) < Math.min(position + 18, next - 2));
        const main = group.filter(item => Math.abs(rowAt(item) - position) <= 2.5);
        const lower = group.filter(item => rowAt(item) > position + 3);
        const inColumn = (item, left, right) => colAt(item) > colAt(left) && colAt(item) < colAt(right);
        const mainNumber = (left, right) => {
          const found = main.find(item => inColumn(item, left, right) && numeric(item.text) !== null);
          return found ? numeric(found.text) : null;
        };
        const sku = anchor.text;
        const name = main.find(item => inColumn(item, skuHeader, detailHeader) &&
          !numberPattern.test(item.text) && !datePattern.test(item.text) && item.text !== 'Y' && item.text !== 'N')?.text;
        const unitCost = mainNumber(costHeader, beforeHeader);
        const stockBefore = mainNumber(beforeHeader, afterHeader);
        const stockAfter = mainNumber(afterHeader, qtyHeader);
        const adjustmentQty = mainNumber(qtyHeader, flagHeader);
        const amountToken = lower.find(item => inColumn(item, qtyHeader, flagHeader) && numeric(item.text) !== null);
        const adjustmentAmount = amountToken ? numeric(amountToken.text) : null;
        const dates = main.filter(item => datePattern.test(item.text)).sort((a, b) => colAt(a) - colAt(b));
        const reference = main.find(item => refPattern.test(item.text))?.text;
        const date = isoDate(dates[0]?.text), postDate = isoDate(dates[1]?.text);

        // Reject a changed layout instead of attributing another transaction's
        // money to this product. The source provides all three terms of this check.
        if (!name || !reference || !date || !postDate || unitCost === null ||
            adjustmentQty === null || adjustmentAmount === null ||
            Math.abs(adjustmentAmount - adjustmentQty * unitCost) > 0.05) continue;
        const flag = main.find(item => Math.abs(colAt(item) - colAt(flagHeader)) <= 22 && /^[YN]$/.test(item.text))?.text || '';
        const detailCode = main.find(item => inColumn(item, itemHeader, costHeader) && /^\d{3}$/.test(item.text))?.text || null;
        const diffToken = diffHeader && userHeader ? main.find(item => inColumn(item, diffHeader, userHeader) && numeric(item.text) !== null) : null;
        const englishName = lower.find(item => inColumn(item, skuHeader, detailHeader) && /[A-Za-z]/.test(item.text))?.text || null;
        rows.push({
          date, sku, item: name, englishName, qty: null, sales: null,
          // A positive adjustment reverses a prior write-off. Preserve its
          // sign so the net waste reconciles to the printed report total.
          waste: /^(E-|B-)/.test(reason) ? Math.round(-adjustmentAmount * 100) / 100 : null,
          clearance: null, periodStart: period?.start || null, periodEnd: period?.end || null,
          adjustmentReason: reason || '未辨識', adjustmentQty,
          adjustmentAmount, unitCost, stockBefore, stockAfter,
          detailCode, clearanceFlag: flag, diffPct: diffToken ? numeric(diffToken.text) : null,
          ref: reference, postDate, sourceType: 'pdf-inventory-adjustment',
          sourceFile: fileName, sourcePage: pageNumber + 1
        });
      }
    }

    if (!rawTransactionCount || rows.length !== rawTransactionCount) {
      throw new Error(`庫存調整單辨識 ${rows.length}/${rawTransactionCount} 筆，完整度不足；本次資料未匯入。`);
    }
    const lastPage = rawPages[rawPages.length - 1];
    const summaryItems = (lastPage.atomicItems?.length ? lastPage.atomicItems : lastPage.items || [])
      .map(item => ({ ...item, text: trim(item.text) })).filter(item => item.text);
    const summaryAxis = [90, 270].includes(lastPage.rotation) ? 'x' : 'y';
    const summaryColumn = summaryAxis === 'x' ? 'y' : 'x';
    const summaryValue = label => {
      const heading = summaryItems.find(item => item.text === label);
      if (!heading) return null;
      const values = summaryItems.filter(item => numeric(item.text) !== null &&
        Math.abs(Number(item[summaryAxis]) - Number(heading[summaryAxis])) <= 1.5);
      if (!values.length) return null;
      return numeric(values.sort((a, b) => Math.abs(Number(a[summaryColumn]) - Number(heading[summaryColumn])) -
        Math.abs(Number(b[summaryColumn]) - Number(heading[summaryColumn])))[0].text);
    };
    const sourceAmount = summaryValue('總調整金額');
    const sourceCount = summaryValue('庫存差異筆數');
    const actualAmount = Math.round(rows.reduce((sum, row) => sum + row.adjustmentAmount, 0) * 100) / 100;
    if (sourceAmount === null || sourceCount === null) {
      throw new Error('庫存調整單缺少最後一頁總計，無法確認資料完整；本次資料未匯入。');
    }
    if (Math.abs(actualAmount - sourceAmount) > 0.05 || rows.length !== sourceCount) {
      throw new Error(`庫存調整單總計核對失敗（金額 ${actualAmount}/${sourceAmount}，筆數 ${rows.length}/${sourceCount}）；本次資料未匯入。`);
    }
    Object.defineProperty(rows, 'pdfMeta', {
      value: {
        documentType: 'inventory_adjustment', reportType: '庫存調整單',
        parser: 'browser-geometry-inventory-v2', sourceType: 'pdf',
        sourceFile: fileName, pages: rawPages.length,
        parsedTransactions: rows.length, rawTransactionCount,
        coverage: rows.length / rawTransactionCount,
        adjustmentReasons: [...reasons].sort(), sourceAdjustmentAmount: sourceAmount,
        sourceTransactionCount: sourceCount, periodStart: period?.start || null,
        periodEnd: period?.end || null
      }, enumerable: false, configurable: true
    });
    return rows;
  }

  root.parseInventoryAdjustmentPdf = parseInventoryAdjustmentPdf;
  if (typeof module !== 'undefined' && module.exports) module.exports = parseInventoryAdjustmentPdf;
})(typeof window !== 'undefined' ? window : globalThis);
