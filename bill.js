/* ============================================================
   VyaparBook — Dedicated Live Bill Maker Controller (bill.js)
   Shares store.js with index.html (saves directly into Sales!)
   ============================================================ */
(function () {
  'use strict';

  const {
    TODAY, UID, loadState, saveState, nextVoucherNo,
    calcLine, calcVoucherTotals, round2, computeStockMap,
    payModeLabel, fmtMoney, fmtDate, esc, numberToWordsEn,
    openWhatsApp, buildInvoiceWhatsAppText
  } = window.VB;

  let state = loadState();
  const $ = (sel, root = document) => root.querySelector(sel);

  function toast(msg, type = 'ok') {
    const el = document.createElement('div');
    el.className = `toast ${type === 'error' ? 'error' : type === 'warn' ? 'warn' : ''}`;
    el.textContent = msg;
    $('#toastContainer').appendChild(el);
    setTimeout(() => el.remove(), 3000);
  }

  let paidTouched = false;
  let bill = createBlankBill();

  function createBlankBill() {
    paidTouched = false;
    return {
      format: 'a4',
      no: nextVoucherNo(state, 'sale'),
      date: TODAY(),
      gstMode: state.shop.defaultGstMode || 'exclusive',
      isIgst: false,
      partyId: 'pty_cash',
      custName: 'नकद ग्राहक',
      custPhone: '',
      custGst: '',
      custAddr: '',
      payMode: 'cash',
      paidAmount: 0,
      note: '',
      lines: [
        { itemId: '', name: '', hsn: '', unit: 'Pcs', qty: 1, rate: 0, discPct: 0, gstRate: 0 }
      ]
    };
  }

  function populateParties() {
    const opts = `<option value="">-- नई / कस्टम पार्टी --</option>` +
      state.parties.filter((p) => p.type === 'customer').map((p) =>
        `<option value="${esc(p.id)}" ${p.id === bill.partyId ? 'selected' : ''}>${esc(p.name)}</option>`
      ).join('');
    $('#bmPartySel').innerHTML = opts;
  }

  function renderItemsEditor() {
    const stockMap = computeStockMap(state);
    const wrap = $('#bmItemsWrap');
    wrap.innerHTML = bill.lines.map((l, i) => `
      <div class="b-item-card" data-idx="${i}">
        <div style="display:flex;gap:6px;margin-bottom:6px;align-items:center;">
          <select class="select input-sm bm-sel" data-idx="${i}" style="flex:1;">
            <option value="">-- स्टॉक से चुनें --</option>
            ${state.items.map((it) => `<option value="${it.id}" ${it.id === l.itemId ? 'selected' : ''}>${esc(it.name)} (₹${it.saleRate} | Stk: ${stockMap[it.id] ?? 0})</option>`).join('')}
          </select>
          <button class="btn btn-xs btn-danger bm-del" type="button" data-idx="${i}">×</button>
        </div>
        <div class="grid-2" style="gap:6px;margin-bottom:6px;">
          <input class="input input-sm bm-name" data-idx="${i}" placeholder="सामान का नाम" value="${esc(l.name)}" />
          <input class="input input-sm bm-hsn" data-idx="${i}" placeholder="HSN कोड" value="${esc(l.hsn || '')}" />
        </div>
        <div class="grid-4" style="gap:6px;">
          <div class="field"><label class="small">मात्रा</label><input class="input input-sm input-num bm-qty" type="number" step="any" min="0" data-idx="${i}" value="${l.qty}" /></div>
          <div class="field"><label class="small">इकाई</label><input class="input input-sm bm-unit" data-idx="${i}" value="${esc(l.unit || 'Pcs')}" /></div>
          <div class="field"><label class="small">रेट (₹)</label><input class="input input-sm input-num bm-rate" type="number" step="any" min="0" data-idx="${i}" value="${l.rate}" /></div>
          <div class="field"><label class="small">GST %</label>
            <select class="select input-sm bm-gst" data-idx="${i}" ${bill.gstMode === 'none' ? 'disabled' : ''}>
              ${[0, 5, 12, 18, 28].map((r) => `<option value="${r}" ${Number(l.gstRate) === r ? 'selected' : ''}>${r}%</option>`).join('')}
            </select>
          </div>
        </div>
      </div>
    `).join('');

    wrap.querySelectorAll('.bm-sel').forEach((sel) => sel.addEventListener('change', (e) => {
      const i = Number(e.target.dataset.idx);
      const it = state.items.find((x) => x.id === e.target.value);
      if (it) {
        bill.lines[i] = { ...bill.lines[i], itemId: it.id, name: it.name, hsn: it.hsn || '', unit: it.unit || 'Pcs', rate: Number(it.saleRate) || 0, gstRate: Number(it.gstRate) || 0 };
        renderItemsEditor();
        renderPreview();
      }
    }));
    wrap.querySelectorAll('.bm-name').forEach((el) => el.addEventListener('input', (e) => { bill.lines[Number(e.target.dataset.idx)].name = e.target.value; renderPreview(); }));
    wrap.querySelectorAll('.bm-hsn').forEach((el) => el.addEventListener('input', (e) => { bill.lines[Number(e.target.dataset.idx)].hsn = e.target.value; renderPreview(); }));
    wrap.querySelectorAll('.bm-qty').forEach((el) => el.addEventListener('input', (e) => { bill.lines[Number(e.target.dataset.idx)].qty = Number(e.target.value) || 0; renderPreview(); }));
    wrap.querySelectorAll('.bm-unit').forEach((el) => el.addEventListener('input', (e) => { bill.lines[Number(e.target.dataset.idx)].unit = e.target.value; renderPreview(); }));
    wrap.querySelectorAll('.bm-rate').forEach((el) => el.addEventListener('input', (e) => { bill.lines[Number(e.target.dataset.idx)].rate = Number(e.target.value) || 0; renderPreview(); }));
    wrap.querySelectorAll('.bm-gst').forEach((el) => el.addEventListener('change', (e) => { bill.lines[Number(e.target.dataset.idx)].gstRate = Number(e.target.value) || 0; renderPreview(); }));
    wrap.querySelectorAll('.bm-del').forEach((el) => el.addEventListener('click', (e) => {
      const i = Number(e.currentTarget.dataset.idx);
      if (bill.lines.length === 1) bill.lines[0] = { itemId: '', name: '', hsn: '', unit: 'Pcs', qty: 1, rate: 0, discPct: 0, gstRate: 0 };
      else bill.lines.splice(i, 1);
      renderItemsEditor();
      renderPreview();
    }));
  }

  function renderPreview() {
    const sh = state.shop;
    const tot = calcVoucherTotals(bill.lines, bill.gstMode, bill.isIgst);
    const paid = paidTouched ? (Number(bill.paidAmount) || 0) : (bill.payMode === 'credit' ? 0 : tot.grandTotal);
    const due = round2(Math.max(0, tot.grandTotal - paid));
    if (!paidTouched) $('#bmPaid').value = paid;

    const preview = $('#bmPreview');
    preview.className = `paper ${bill.format}`;

    const rows = bill.lines.filter((l) => (l.name || '').trim() || Number(l.rate) > 0);
    if (bill.format === 'thermal') {
      preview.innerHTML = `
        <div style="text-align:center;border-bottom:1px dashed #334155;padding-bottom:6px;margin-bottom:6px;">
          <div style="font-size:15px;font-weight:800;">${esc(sh.name)}</div>
          <div style="font-size:10px;">${esc(sh.address || '')}</div>
          <div style="font-size:10px;">Ph: ${esc(sh.phone || '-')}</div>
          ${sh.gstin ? `<div style="font-size:10px;">GSTIN: ${esc(sh.gstin)}</div>` : ''}
        </div>
        <div style="display:flex;justify-content:space-between;font-size:10.5px;">
          <span>No: <strong>${esc(bill.no)}</strong></span>
          <span>${fmtDate(bill.date)}</span>
        </div>
        <div style="font-size:10.5px;border-bottom:1px dashed #334155;padding-bottom:5px;margin-bottom:5px;">
          Cust: <strong>${esc(bill.custName || 'Cash')}</strong>
        </div>
        <table style="font-size:10.5px;">
          <thead><tr><th>Item</th><th class="r">Qty</th><th class="r">Amt</th></tr></thead>
          <tbody>
            ${rows.map((l) => {
              const c = calcLine(l, bill.gstMode, bill.isIgst);
              return `<tr><td>${esc(l.name)}<div style="font-size:9.5px;color:#475569;">@₹${l.rate}</div></td><td class="r">${l.qty}</td><td class="r">${fmtMoney(c.lineTotal, true)}</td></tr>`;
            }).join('') || `<tr><td colspan="3" class="c" style="color:#94a3b8;">आइटम जोड़ें</td></tr>`}
          </tbody>
        </table>
        <div style="border-top:1px dashed #334155;margin-top:6px;padding-top:5px;font-size:11px;">
          ${bill.gstMode !== 'none' ? `<div style="display:flex;justify-content:space-between;"><span>GST:</span><span>${fmtMoney(tot.taxTotal, true)}</span></div>` : ''}
          <div style="display:flex;justify-content:space-between;font-size:14px;font-weight:800;border-top:1px solid #000;padding-top:4px;margin-top:4px;"><span>TOTAL:</span><span>${fmtMoney(tot.grandTotal, true)}</span></div>
          <div style="display:flex;justify-content:space-between;"><span>Paid (${payModeLabel(bill.payMode, 'en')}):</span><span>${fmtMoney(paid, true)}</span></div>
          ${due > 0 ? `<div style="display:flex;justify-content:space-between;font-weight:700;"><span>Due:</span><span>${fmtMoney(due, true)}</span></div>` : ''}
        </div>
        <div style="text-align:center;margin-top:10px;font-size:10.5px;border-top:1px dashed #334155;padding-top:6px;">
          ${sh.upiId ? `<div>UPI: ${esc(sh.upiId)}</div>` : ''}
          <div>${esc(bill.note || 'धन्यवाद! फिर पधारें 🙏')}</div>
        </div>
      `;
      return;
    }

    preview.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2.5px solid #0f5132;padding-bottom:10px;gap:10px;">
        <div>
          <div style="font-size:${bill.format === 'a5' ? '17px' : '21px'};font-weight:800;color:#0f5132;">${esc(sh.name)}</div>
          <div style="font-size:11px;color:#475569;">${esc(sh.tagline || '')}</div>
          <div>${esc(sh.address || '')}</div>
          <div><strong>Phone:</strong> ${esc(sh.phone || '-')} ${sh.gstin ? `• <strong>GSTIN:</strong> ${esc(sh.gstin)}` : ''}</div>
        </div>
        <div style="text-align:right;white-space:nowrap;">
          <div style="background:#0f5132;color:#fff;font-weight:800;padding:4px 10px;border-radius:4px;display:inline-block;font-size:12.5px;">${bill.gstMode === 'none' ? 'BILL OF SUPPLY' : 'TAX INVOICE'}</div>
          <div style="margin-top:6px;"><strong>Bill No:</strong> ${esc(bill.no)}</div>
          <div><strong>Date:</strong> ${fmtDate(bill.date)}</div>
          <div><strong>Payment:</strong> ${payModeLabel(bill.payMode, 'en')}</div>
        </div>
      </div>

      <div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid #cbd5e1;gap:8px;">
        <div>
          <div style="font-size:10.5px;color:#64748b;text-transform:uppercase;font-weight:700;">Bill To (ग्राहक)</div>
          <div style="font-weight:700;font-size:13.5px;">${esc(bill.custName || 'Cash Customer')}</div>
          <div>${esc(bill.custAddr || '')} ${bill.custPhone ? `• 📞 ${esc(bill.custPhone)}` : ''}</div>
        </div>
        ${bill.custGst ? `<div style="text-align:right;"><strong>GSTIN:</strong><div class="mono">${esc(bill.custGst)}</div></div>` : ''}
      </div>

      <table style="margin-top:8px;">
        <thead>
          <tr>
            <th>#</th>
            <th>Item (विवरण)</th>
            <th class="c">HSN</th>
            <th class="r">Qty</th>
            <th class="r">Rate</th>
            ${bill.gstMode !== 'none' ? `<th class="r">GST%</th>` : ''}
            <th class="r">Amount</th>
          </tr>
        </thead>
        <tbody>
          ${rows.map((l, i) => {
            const c = calcLine(l, bill.gstMode, bill.isIgst);
            return `<tr>
              <td>${i + 1}</td>
              <td><strong>${esc(l.name)}</strong></td>
              <td class="c">${esc(l.hsn || '-')}</td>
              <td class="r">${l.qty} ${esc(l.unit || '')}</td>
              <td class="r">${fmtMoney(l.rate, true)}</td>
              ${bill.gstMode !== 'none' ? `<td class="r">${l.gstRate}%</td>` : ''}
              <td class="r" style="font-weight:700;">${fmtMoney(c.lineTotal, true)}</td>
            </tr>`;
          }).join('') || `<tr><td colspan="7" class="c" style="padding:18px;color:#94a3b8;">बाईं ओर से सामान जोड़ें</td></tr>`}
        </tbody>
      </table>

      <div style="display:flex;justify-content:space-between;gap:14px;margin-top:12px;border-top:1.5px solid #cbd5e1;padding-top:10px;flex-wrap:wrap;">
        <div style="flex:1;min-width:190px;">
          <div style="font-size:11px;color:#475569;"><strong>Amount in Words:</strong><br/>${esc(numberToWordsEn(tot.grandTotal))}</div>
          ${sh.bankName ? `<div style="margin-top:8px;font-size:11px;"><strong>Bank:</strong> ${esc(sh.bankName)}<br/>A/C: ${esc(sh.bankAcc)} | IFSC: ${esc(sh.bankIfsc)}</div>` : ''}
          ${sh.upiId ? `<div style="margin-top:4px;font-size:11px;"><strong>UPI ID:</strong> ${esc(sh.upiId)}</div>` : ''}
          ${sh.terms ? `<div style="margin-top:8px;font-size:10px;color:#475569;white-space:pre-line;"><strong>Terms & Conditions:</strong>\n${esc(sh.terms)}</div>` : ''}
        </div>
        <div style="width:220px;">
          <div style="display:flex;justify-content:space-between;padding:2px 0;"><span>Taxable:</span><span>${fmtMoney(tot.taxableTotal, true)}</span></div>
          ${bill.gstMode !== 'none' && !bill.isIgst ? `<div style="display:flex;justify-content:space-between;padding:2px 0;"><span>CGST:</span><span>${fmtMoney(tot.cgstTotal, true)}</span></div><div style="display:flex;justify-content:space-between;padding:2px 0;"><span>SGST:</span><span>${fmtMoney(tot.sgstTotal, true)}</span></div>` : ''}
          ${bill.gstMode !== 'none' && bill.isIgst ? `<div style="display:flex;justify-content:space-between;padding:2px 0;"><span>IGST:</span><span>${fmtMoney(tot.igstTotal, true)}</span></div>` : ''}
          <div style="display:flex;justify-content:space-between;padding:2px 0;"><span>Round Off:</span><span>${fmtMoney(tot.roundOff, true)}</span></div>
          <div style="display:flex;justify-content:space-between;padding:5px 0;margin-top:4px;border-top:2px solid #0f5132;font-size:16px;font-weight:800;color:#0f5132;"><span>TOTAL:</span><span>${fmtMoney(tot.grandTotal, true)}</span></div>
          <div style="display:flex;justify-content:space-between;padding:2px 0;font-size:11.5px;"><span>Paid:</span><span>${fmtMoney(paid, true)}</span></div>
          <div style="display:flex;justify-content:space-between;padding:2px 0;font-size:11.5px;color:#b91c1c;font-weight:700;"><span>Balance Due:</span><span>${fmtMoney(due, true)}</span></div>
          <div style="margin-top:28px;text-align:right;font-size:11px;border-top:1px dashed #94a3b8;padding-top:4px;">For ${esc(sh.name)}<br/>Authorized Signatory</div>
        </div>
      </div>
    `;
  }

  function syncFormFromBill() {
    $('#bmTopShop').textContent = `${state.shop.name} — बिल मेकर`;
    $('#bmFormat').value = bill.format;
    $('#bmNo').value = bill.no;
    $('#bmDate').value = bill.date;
    $('#bmGstMode').value = bill.gstMode;
    $('#bmIgst').checked = bill.isIgst;
    $('#bmCustName').value = bill.custName;
    $('#bmCustPhone').value = bill.custPhone;
    $('#bmCustGst').value = bill.custGst;
    $('#bmCustAddr').value = bill.custAddr;
    $('#bmPayMode').value = bill.payMode;
    $('#bmNote').value = bill.note;
    populateParties();
    renderItemsEditor();
    renderPreview();
  }

  function buildVoucherRecord() {
    const valid = bill.lines.filter((l) => (l.name || '').trim() && Number(l.qty) > 0);
    const tot = calcVoucherTotals(valid, bill.gstMode, bill.isIgst);
    const paid = paidTouched ? (Number(bill.paidAmount) || 0) : (bill.payMode === 'credit' ? 0 : tot.grandTotal);
    return {
      valid,
      record: {
        id: UID('v'),
        type: 'sale',
        no: bill.no.trim() || nextVoucherNo(state, 'sale'),
        date: bill.date || TODAY(),
        partyId: bill.partyId || 'pty_cash',
        payMode: bill.payMode,
        gstMode: bill.gstMode,
        isIgst: bill.isIgst,
        lines: valid,
        ...tot,
        paidAmount: round2(paid),
        dueAmount: round2(Math.max(0, tot.grandTotal - paid)),
        note: bill.note || bill.custName,
        createdAt: Date.now()
      }
    };
  }

  // Bind controls
  $('#bmFormat').addEventListener('change', (e) => { bill.format = e.target.value; renderPreview(); });
  $('#bmNo').addEventListener('input', (e) => { bill.no = e.target.value; renderPreview(); });
  $('#bmDate').addEventListener('change', (e) => { bill.date = e.target.value; renderPreview(); });
  $('#bmGstMode').addEventListener('change', (e) => { bill.gstMode = e.target.value; renderItemsEditor(); renderPreview(); });
  $('#bmIgst').addEventListener('change', (e) => { bill.isIgst = e.target.checked; renderPreview(); });
  $('#bmPartySel').addEventListener('change', (e) => {
    bill.partyId = e.target.value;
    const p = state.parties.find((x) => x.id === e.target.value);
    if (p) {
      bill.custName = p.name;
      bill.custPhone = p.phone || '';
      bill.custGst = p.gstin || '';
      bill.custAddr = p.address || '';
      $('#bmCustName').value = bill.custName;
      $('#bmCustPhone').value = bill.custPhone;
      $('#bmCustGst').value = bill.custGst;
      $('#bmCustAddr').value = bill.custAddr;
      renderPreview();
    }
  });
  $('#bmCustName').addEventListener('input', (e) => { bill.custName = e.target.value; renderPreview(); });
  $('#bmCustPhone').addEventListener('input', (e) => { bill.custPhone = e.target.value; renderPreview(); });
  $('#bmCustGst').addEventListener('input', (e) => { bill.custGst = e.target.value; renderPreview(); });
  $('#bmCustAddr').addEventListener('input', (e) => { bill.custAddr = e.target.value; renderPreview(); });
  $('#bmPayMode').addEventListener('change', (e) => { bill.payMode = e.target.value; paidTouched = bill.payMode === 'partial'; renderPreview(); });
  $('#bmPaid').addEventListener('input', (e) => { paidTouched = true; bill.paidAmount = Number(e.target.value) || 0; renderPreview(); });
  $('#bmNote').addEventListener('input', (e) => { bill.note = e.target.value; renderPreview(); });

  $('#bmAddRow').addEventListener('click', () => {
    bill.lines.push({ itemId: '', name: '', hsn: '', unit: 'Pcs', qty: 1, rate: 0, discPct: 0, gstRate: 0 });
    renderItemsEditor();
  });
  $('#bmNewBill').addEventListener('click', () => { bill = createBlankBill(); syncFormFromBill(); });
  $('#bmPrint').addEventListener('click', () => window.print());
  $('#bmTopPrint').addEventListener('click', () => window.print());
  $('#bmShareWA').addEventListener('click', () => {
    const { record } = buildVoucherRecord();
    openWhatsApp(bill.custPhone, buildInvoiceWhatsAppText(state, record));
  });
  $('#bmSaveApp').addEventListener('click', () => {
    const { valid, record } = buildVoucherRecord();
    if (!valid.length) return toast('कम से कम 1 आइटम भरें!', 'warn');
    // Auto-create party if custom typed
    if (!bill.partyId && bill.custName.trim()) {
      const np = { id: UID('pty'), name: bill.custName.trim(), type: 'customer', phone: bill.custPhone.trim(), gstin: bill.custGst.trim(), address: bill.custAddr.trim(), openingBalance: 0, state: state.shop.state };
      state.parties.push(np);
      record.partyId = np.id;
    }
    state.vouchers.push(record);
    state.counters.sale = (Number(state.counters.sale) || 0) + 1;
    saveState(state);
    toast(`✅ बिल ${record.no} सेल रजिस्टर में सेव हो गया और स्टॉक अपडेट हो गया!`);
    bill = createBlankBill();
    syncFormFromBill();
  });

  syncFormFromBill();
})();
