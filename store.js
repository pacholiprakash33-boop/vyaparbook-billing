/* ============================================================
   VyaparBook — Shared Data Store, Accounting Engine & Cloud Sync
   Used by both index.html (Main Tally App) and bill.html (Bill Maker)
   ============================================================ */

(function (global) {
  'use strict';

  const STORAGE_KEY = 'vyaparbook_state_v1';

  const TODAY = () => {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  const DAYS_AGO = (n) => {
    const d = new Date();
    d.setDate(d.getDate() - n);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  const UID = (prefix = 'id') =>
    `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

  const DEFAULT_SHOP = {
    name: 'मेरी दुकान ट्रेडर्स',
    nameEn: 'Meri Dukan Traders',
    tagline: 'थोक व फुटकर विक्रेता (Wholesale & Retail)',
    phone: '9876543210',
    email: '',
    address: 'मेन बाजार, सदर रोड, जिला मुख्यालय',
    state: 'Madhya Pradesh (23)',
    gstin: '23ABCDE1234F1Z5',
    bankName: 'State Bank of India',
    bankAcc: '30123456789',
    bankIfsc: 'SBIN0001234',
    upiId: 'meridukan@upi',
    terms: '1. बिका हुआ माल वापस नहीं होगा।\n2. सभी विवाद स्थानीय न्यायालय के अधीन होंगे।\n3. समय पर भुगतान करने का कष्ट करें।',
    salePrefix: 'INV',
    purchasePrefix: 'PUR',
    receiptPrefix: 'RCP',
    paymentPrefix: 'PAY',
    defaultGstMode: 'exclusive', // 'exclusive' | 'inclusive' | 'none'
    fy: '2026-27',
    lang: 'hi' // 'hi' | 'en'
  };

  const DEFAULT_SYNC = {
    provider: 'none', // 'none' | 'sheets' | 'firebase'
    url: '',
    secret: '',
    autoSync: false,
    viewOnly: false,
    ownerPin: '',
    lastSync: null,
    lastStatus: 'local' // 'local' | 'online' | 'error'
  };

  function createDemoState() {
    const items = [
      { id: 'itm_1', name: 'आशीर्वाद आटा 10kg', code: 'AT10', category: 'किराना (Grocery)', hsn: '1101', unit: 'Bag', purchaseRate: 390, saleRate: 445, gstRate: 0, openingStock: 25, minStock: 8 },
      { id: 'itm_2', name: 'फॉर्च्यून सरसों तेल 1L', code: 'OIL1', category: 'तेल (Oil)', hsn: '1514', unit: 'Ltr', purchaseRate: 138, saleRate: 162, gstRate: 5, openingStock: 40, minStock: 12 },
      { id: 'itm_3', name: 'टाटा नमक 1kg', code: 'SLT1', category: 'किराना (Grocery)', hsn: '2501', unit: 'Pkt', purchaseRate: 22, saleRate: 28, gstRate: 0, openingStock: 60, minStock: 15 },
      { id: 'itm_4', name: 'बासमती चावल 5kg', code: 'RC5', category: 'चावल (Rice)', hsn: '1006', unit: 'Bag', purchaseRate: 420, saleRate: 495, gstRate: 5, openingStock: 14, minStock: 10 },
      { id: 'itm_5', name: 'चीनी (Sugar) खुली', code: 'SUG', category: 'किराना (Grocery)', hsn: '1701', unit: 'Kg', purchaseRate: 39, saleRate: 45, gstRate: 5, openingStock: 120, minStock: 30 },
      { id: 'itm_6', name: 'सर्फ एक्सेल 1kg', code: 'DET1', category: 'FMCG', hsn: '3402', unit: 'Pkt', purchaseRate: 118, saleRate: 140, gstRate: 18, openingStock: 6, minStock: 10 },
      { id: 'itm_7', name: 'अमूल घी 1L टिन', code: 'GHE1', category: 'डेयरी (Dairy)', hsn: '0405', unit: 'Tin', purchaseRate: 590, saleRate: 655, gstRate: 12, openingStock: 9, minStock: 6 },
      { id: 'itm_8', name: 'पारले-जी बिस्किट कार्टन', code: 'PRLG', category: 'FMCG', hsn: '1905', unit: 'Box', purchaseRate: 340, saleRate: 390, gstRate: 18, openingStock: 3, minStock: 5 }
    ];

    const parties = [
      { id: 'pty_cash', name: 'नकद ग्राहक (Cash Sale)', type: 'customer', phone: '', address: 'काउंटर', gstin: '', openingBalance: 0, state: 'Madhya Pradesh (23)' },
      { id: 'pty_c1', name: 'शर्मा जनरल स्टोर', type: 'customer', phone: '9826011122', address: 'गांधी चौक', gstin: '23AAAPS1234A1Z2', openingBalance: 4500, state: 'Madhya Pradesh (23)' },
      { id: 'pty_c2', name: 'वर्मा किराना', type: 'customer', phone: '9425022233', address: 'स्टेशन रोड', gstin: '', openingBalance: 2200, state: 'Madhya Pradesh (23)' },
      { id: 'pty_c3', name: 'राहुल ट्रेडर्स', type: 'customer', phone: '9754033344', address: 'नई मंडी', gstin: '23BBBRR5678B1Z9', openingBalance: 0, state: 'Madhya Pradesh (23)' },
      { id: 'pty_s1', name: 'श्री गणेश होलसेल एजेंसी', type: 'supplier', phone: '9893044455', address: 'मंडी प्रांगण', gstin: '23CCCSG9988C1Z1', openingBalance: 12500, state: 'Madhya Pradesh (23)' },
      { id: 'pty_s2', name: 'महावीर ऑयल एंड फ्लोर मिल', type: 'supplier', phone: '9300055566', address: 'इंडस्ट्रियल एरिया', gstin: '23DDDMH7766D1Z4', openingBalance: 0, state: 'Madhya Pradesh (23)' }
    ];

    const mkLine = (itemId, qty, rate, discPct = 0) => {
      const it = items.find((x) => x.id === itemId);
      return {
        itemId: it.id,
        name: it.name,
        hsn: it.hsn,
        unit: it.unit,
        qty,
        rate,
        discPct,
        gstRate: it.gstRate
      };
    };

    const rawVouchers = [
      { id: 'v_1', type: 'purchase', no: 'PUR-001', date: DAYS_AGO(6), partyId: 'pty_s1', payMode: 'credit', gstMode: 'exclusive', isIgst: false, lines: [mkLine('itm_1', 20, 390), mkLine('itm_5', 100, 39)], paidAmount: 5000, note: 'थोक माल आवक' },
      { id: 'v_2', type: 'sale', no: 'INV-001', date: DAYS_AGO(5), partyId: 'pty_c1', payMode: 'partial', gstMode: 'exclusive', isIgst: false, lines: [mkLine('itm_1', 5, 445), mkLine('itm_2', 10, 162)], paidAmount: 2500, note: '' },
      { id: 'v_3', type: 'sale', no: 'INV-002', date: DAYS_AGO(4), partyId: 'pty_cash', payMode: 'cash', gstMode: 'inclusive', isIgst: false, lines: [mkLine('itm_3', 15, 28), mkLine('itm_5', 12, 45), mkLine('itm_6', 3, 140)], paidAmount: null, note: 'काउंटर बिक्री' },
      { id: 'v_4', type: 'purchase', no: 'PUR-002', date: DAYS_AGO(3), partyId: 'pty_s2', payMode: 'credit', gstMode: 'exclusive', isIgst: false, lines: [mkLine('itm_2', 30, 138), mkLine('itm_7', 6, 590)], paidAmount: 2000, note: 'आंशिक भुगतान' },
      { id: 'v_5', type: 'sale', no: 'INV-003', date: DAYS_AGO(2), partyId: 'pty_c2', payMode: 'credit', gstMode: 'exclusive', isIgst: false, lines: [mkLine('itm_4', 4, 495), mkLine('itm_7', 2, 655), mkLine('itm_8', 2, 390)], paidAmount: 0, note: 'उधार बिल' },
      { id: 'v_6', type: 'receipt', no: 'RCP-001', date: DAYS_AGO(1), partyId: 'pty_c1', payMode: 'upi', amount: 3000, note: 'PhonePe से प्राप्त' },
      { id: 'v_7', type: 'sale', no: 'INV-004', date: DAYS_AGO(1), partyId: 'pty_c3', payMode: 'upi', gstMode: 'exclusive', isIgst: false, lines: [mkLine('itm_1', 6, 445), mkLine('itm_4', 3, 495), mkLine('itm_2', 8, 162)], paidAmount: null, note: 'UPI पेमेंट' },
      { id: 'v_8', type: 'payment', no: 'PAY-001', date: TODAY(), partyId: 'pty_s1', payMode: 'bank', amount: 3500, note: 'पुराना बकाया भुगतान' },
      { id: 'v_9', type: 'sale', no: 'INV-005', date: TODAY(), partyId: 'pty_cash', payMode: 'cash', gstMode: 'exclusive', isIgst: false, lines: [mkLine('itm_1', 2, 445), mkLine('itm_5', 10, 45), mkLine('itm_3', 8, 28)], paidAmount: null, note: 'सुबह की बिक्री' },
      { id: 'v_10', type: 'sale', no: 'INV-006', date: TODAY(), partyId: 'pty_c1', payMode: 'partial', gstMode: 'exclusive', isIgst: false, lines: [mkLine('itm_6', 2, 140), mkLine('itm_7', 1, 655), mkLine('itm_2', 5, 162)], paidAmount: 1000, note: 'बाकी अगले हफ्ते' }
    ];

    const vouchers = rawVouchers.map((v) => {
      if (v.type === 'sale' || v.type === 'purchase') {
        const calc = calcVoucherTotals(v.lines, v.gstMode, v.isIgst);
        const paid = v.paidAmount === null || v.paidAmount === undefined
          ? (v.payMode === 'credit' ? 0 : calc.grandTotal)
          : Number(v.paidAmount) || 0;
        return { ...v, ...calc, paidAmount: paid, dueAmount: round2(Math.max(0, calc.grandTotal - paid)), createdAt: Date.now() };
      }
      return { ...v, grandTotal: round2(Number(v.amount) || 0), paidAmount: round2(Number(v.amount) || 0), dueAmount: 0, createdAt: Date.now() };
    });

    return {
      version: 1,
      isDemo: true,
      updatedAt: new Date().toISOString(),
      shop: { ...DEFAULT_SHOP },
      sync: { ...DEFAULT_SYNC },
      items,
      parties,
      vouchers,
      adjustments: [],
      counters: { sale: 6, purchase: 2, receipt: 1, payment: 1 }
    };
  }

  function createEmptyState(shopOverride) {
    return {
      version: 1,
      isDemo: false,
      updatedAt: new Date().toISOString(),
      shop: { ...DEFAULT_SHOP, ...(shopOverride || {}) },
      sync: { ...DEFAULT_SYNC },
      items: [],
      parties: [
        { id: 'pty_cash', name: 'नकद ग्राहक (Cash Sale)', type: 'customer', phone: '', address: 'काउंटर', gstin: '', openingBalance: 0, state: (shopOverride && shopOverride.state) || DEFAULT_SHOP.state }
      ],
      vouchers: [],
      adjustments: [],
      counters: { sale: 0, purchase: 0, receipt: 0, payment: 0 }
    };
  }

  function round2(n) {
    return Math.round((Number(n) || 0) * 100) / 100;
  }

  function calcLine(line, gstMode, isIgst) {
    const qty = Number(line.qty) || 0;
    const rate = Number(line.rate) || 0;
    const discPct = Math.max(0, Math.min(100, Number(line.discPct) || 0));
    const gstRate = gstMode === 'none' ? 0 : (Number(line.gstRate) || 0);

    const gross = qty * rate;
    const discount = gross * (discPct / 100);
    const afterDisc = gross - discount;

    let taxable = afterDisc;
    let taxAmt = 0;
    let lineTotal = afterDisc;

    if (gstMode === 'exclusive' && gstRate > 0) {
      taxable = afterDisc;
      taxAmt = taxable * (gstRate / 100);
      lineTotal = taxable + taxAmt;
    } else if (gstMode === 'inclusive' && gstRate > 0) {
      taxable = afterDisc / (1 + gstRate / 100);
      taxAmt = afterDisc - taxable;
      lineTotal = afterDisc;
    }

    const cgst = isIgst ? 0 : taxAmt / 2;
    const sgst = isIgst ? 0 : taxAmt / 2;
    const igst = isIgst ? taxAmt : 0;

    return {
      gross: round2(gross),
      discount: round2(discount),
      taxable: round2(taxable),
      taxAmt: round2(taxAmt),
      cgst: round2(cgst),
      sgst: round2(sgst),
      igst: round2(igst),
      lineTotal: round2(lineTotal)
    };
  }

  function calcVoucherTotals(lines, gstMode = 'exclusive', isIgst = false) {
    let subTotal = 0;
    let totalDiscount = 0;
    let taxableTotal = 0;
    let cgstTotal = 0;
    let sgstTotal = 0;
    let igstTotal = 0;
    let rawTotal = 0;

    (lines || []).forEach((l) => {
      const c = calcLine(l, gstMode, isIgst);
      subTotal += c.gross;
      totalDiscount += c.discount;
      taxableTotal += c.taxable;
      cgstTotal += c.cgst;
      sgstTotal += c.sgst;
      igstTotal += c.igst;
      rawTotal += c.lineTotal;
    });

    const grandTotal = Math.round(rawTotal);
    const roundOff = round2(grandTotal - rawTotal);

    return {
      subTotal: round2(subTotal),
      totalDiscount: round2(totalDiscount),
      taxableTotal: round2(taxableTotal),
      cgstTotal: round2(cgstTotal),
      sgstTotal: round2(sgstTotal),
      igstTotal: round2(igstTotal),
      taxTotal: round2(cgstTotal + sgstTotal + igstTotal),
      roundOff,
      grandTotal
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        const demo = createDemoState();
        saveState(demo, { skipSync: true });
        return demo;
      }
      const parsed = JSON.parse(raw);
      return normalizeState(parsed);
    } catch (e) {
      console.error('Failed to load state:', e);
      return createDemoState();
    }
  }

  function normalizeState(s) {
    if (!s || typeof s !== 'object') return createDemoState();
    return {
      version: 1,
      isDemo: Boolean(s.isDemo),
      updatedAt: s.updatedAt || new Date().toISOString(),
      shop: { ...DEFAULT_SHOP, ...(s.shop || {}) },
      sync: { ...DEFAULT_SYNC, ...(s.sync || {}) },
      items: Array.isArray(s.items) ? s.items : [],
      parties: Array.isArray(s.parties) ? s.parties : [],
      vouchers: Array.isArray(s.vouchers) ? s.vouchers : [],
      adjustments: Array.isArray(s.adjustments) ? s.adjustments : [],
      counters: { sale: 0, purchase: 0, receipt: 0, payment: 0, ...(s.counters || {}) }
    };
  }

  let syncTimer = null;
  function saveState(state, opts = {}) {
    state.updatedAt = new Date().toISOString();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    if (!opts.skipSync && state.sync && state.sync.provider !== 'none' && state.sync.url && state.sync.autoSync && !state.sync.viewOnly) {
      clearTimeout(syncTimer);
      syncTimer = setTimeout(() => {
        pushToCloud(state).catch(() => {});
      }, 1800);
    }
    return state;
  }

  function nextVoucherNo(state, type) {
    const prefixMap = {
      sale: state.shop.salePrefix || 'INV',
      purchase: state.shop.purchasePrefix || 'PUR',
      receipt: state.shop.receiptPrefix || 'RCP',
      payment: state.shop.paymentPrefix || 'PAY'
    };
    const nextNum = (Number(state.counters[type]) || 0) + 1;
    return `${prefixMap[type] || 'VCH'}-${String(nextNum).padStart(3, '0')}`;
  }

  // ---------- Computed Accounting Views ----------
  function computeStockMap(state) {
    const map = {};
    state.items.forEach((it) => {
      map[it.id] = Number(it.openingStock) || 0;
    });
    state.vouchers.forEach((v) => {
      if (v.type !== 'sale' && v.type !== 'purchase') return;
      const sign = v.type === 'purchase' ? 1 : -1;
      (v.lines || []).forEach((l) => {
        if (l.itemId && map[l.itemId] !== undefined) {
          map[l.itemId] += sign * (Number(l.qty) || 0);
        }
      });
    });
    (state.adjustments || []).forEach((a) => {
      if (a.itemId && map[a.itemId] !== undefined) {
        map[a.itemId] += Number(a.qty) || 0;
      }
    });
    Object.keys(map).forEach((k) => { map[k] = round2(map[k]); });
    return map;
  }

  function computePartyBalances(state) {
    // Positive for customer = Receivable (लेना है / Dr)
    // Positive for supplier = Payable (देना है / Cr)
    const map = {};
    state.parties.forEach((p) => {
      map[p.id] = {
        opening: Number(p.openingBalance) || 0,
        billed: 0,
        paid: 0,
        balance: Number(p.openingBalance) || 0,
        entries: []
      };
      if (Number(p.openingBalance) > 0) {
        map[p.id].entries.push({
          date: '',
          particulars: 'Opening Balance (पिछला बाकी)',
          vchType: 'opening',
          no: '-',
          debit: p.type === 'customer' ? Number(p.openingBalance) : 0,
          credit: p.type === 'supplier' ? Number(p.openingBalance) : 0
        });
      }
    });

    const sorted = [...state.vouchers].sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.createdAt || 0) - (b.createdAt || 0));
    sorted.forEach((v) => {
      const rec = map[v.partyId];
      if (!rec) return;
      const party = state.parties.find((p) => p.id === v.partyId);
      const isCust = !party || party.type === 'customer';

      if (v.type === 'sale') {
        rec.billed += Number(v.grandTotal) || 0;
        rec.paid += Number(v.paidAmount) || 0;
        rec.balance += (Number(v.grandTotal) || 0) - (Number(v.paidAmount) || 0);
        rec.entries.push({
          id: v.id, date: v.date, particulars: `Sale Bill (${payModeLabel(v.payMode, 'en')})`,
          vchType: 'sale', no: v.no,
          debit: Number(v.grandTotal) || 0, credit: 0
        });
        if (Number(v.paidAmount) > 0) {
          rec.entries.push({
            id: v.id, date: v.date, particulars: `Received against ${v.no} (${payModeLabel(v.payMode, 'en')})`,
            vchType: 'receipt', no: v.no,
            debit: 0, credit: Number(v.paidAmount) || 0
          });
        }
      } else if (v.type === 'purchase') {
        rec.billed += Number(v.grandTotal) || 0;
        rec.paid += Number(v.paidAmount) || 0;
        rec.balance += (Number(v.grandTotal) || 0) - (Number(v.paidAmount) || 0);
        rec.entries.push({
          id: v.id, date: v.date, particulars: `Purchase Bill (${payModeLabel(v.payMode, 'en')})`,
          vchType: 'purchase', no: v.no,
          debit: 0, credit: Number(v.grandTotal) || 0
        });
        if (Number(v.paidAmount) > 0) {
          rec.entries.push({
            id: v.id, date: v.date, particulars: `Paid against ${v.no} (${payModeLabel(v.payMode, 'en')})`,
            vchType: 'payment', no: v.no,
            debit: Number(v.paidAmount) || 0, credit: 0
          });
        }
      } else if (v.type === 'receipt') {
        const amt = Number(v.grandTotal) || Number(v.amount) || 0;
        rec.paid += amt;
        rec.balance += isCust ? -amt : amt;
        rec.entries.push({
          id: v.id, date: v.date, particulars: v.note || `Receipt (${payModeLabel(v.payMode, 'en')})`,
          vchType: 'receipt', no: v.no,
          debit: 0, credit: amt
        });
      } else if (v.type === 'payment') {
        const amt = Number(v.grandTotal) || Number(v.amount) || 0;
        rec.paid += amt;
        rec.balance += isCust ? amt : -amt;
        rec.entries.push({
          id: v.id, date: v.date, particulars: v.note || `Payment (${payModeLabel(v.payMode, 'en')})`,
          vchType: 'payment', no: v.no,
          debit: amt, credit: 0
        });
      }
    });

    Object.keys(map).forEach((k) => {
      map[k].billed = round2(map[k].billed);
      map[k].paid = round2(map[k].paid);
      map[k].balance = round2(map[k].balance);
    });
    return map;
  }

  function computeCashBank(state) {
    let cashIn = 0, cashOut = 0, bankIn = 0, bankOut = 0;
    const rows = [];
    const sorted = [...state.vouchers].sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.createdAt || 0) - (b.createdAt || 0));
    sorted.forEach((v) => {
      const party = state.parties.find((p) => p.id === v.partyId);
      const pName = party ? party.name : '-';
      const mode = v.payMode === 'cash' ? 'cash' : (v.payMode === 'upi' || v.payMode === 'bank' || v.payMode === 'partial' ? (v.payMode === 'partial' ? 'cash' : 'bank') : null);
      if (!mode) return;
      const amt = v.type === 'receipt' || v.type === 'payment'
        ? (Number(v.grandTotal) || Number(v.amount) || 0)
        : (Number(v.paidAmount) || 0);
      if (amt <= 0) return;

      const isIn = v.type === 'sale' || v.type === 'receipt';
      if (mode === 'cash') {
        if (isIn) cashIn += amt; else cashOut += amt;
      } else {
        if (isIn) bankIn += amt; else bankOut += amt;
      }
      rows.push({
        id: v.id, date: v.date, no: v.no, type: v.type, party: pName,
        mode: v.payMode, inAmt: isIn ? amt : 0, outAmt: isIn ? 0 : amt, note: v.note || ''
      });
    });

    return {
      cashIn: round2(cashIn),
      cashOut: round2(cashOut),
      cashBal: round2(cashIn - cashOut),
      bankIn: round2(bankIn),
      bankOut: round2(bankOut),
      bankBal: round2(bankIn - bankOut),
      totalBal: round2((cashIn - cashOut) + (bankIn - bankOut)),
      rows: rows.reverse()
    };
  }

  function payModeLabel(mode, lang = 'hi') {
    const map = {
      cash: lang === 'hi' ? 'नकद (Cash)' : 'Cash',
      upi: 'UPI',
      bank: lang === 'hi' ? 'बैंक / NEFT' : 'Bank',
      credit: lang === 'hi' ? 'उधार (Credit)' : 'Credit',
      partial: lang === 'hi' ? 'आंशिक (Partial)' : 'Partial'
    };
    return map[mode] || mode || '-';
  }

  // ---------- Cloud Sync (Google Sheets Apps Script & Firebase REST) ----------
  function buildPayload(state) {
    // Never sync local-only sync credentials inside the cloud payload
    const copy = JSON.parse(JSON.stringify(state));
    delete copy.sync;
    return copy;
  }

  function getFirebaseUrl(rawUrl, secret) {
    let base = (rawUrl || '').trim().replace(/\/+$/, '');
    if (!base) return '';
    if (!base.endsWith('.json')) base += '/vyaparbook.json';
    if (secret && secret.trim()) {
      base += (base.includes('?') ? '&' : '?') + `auth=${encodeURIComponent(secret.trim())}`;
    }
    return base;
  }

  async function pushToCloud(state) {
    const sync = state.sync || {};
    if (!sync.url || sync.provider === 'none') {
      throw new Error('Cloud Sync URL सेट नहीं है');
    }
    const payload = buildPayload(state);
    let res;
    if (sync.provider === 'firebase') {
      const url = getFirebaseUrl(sync.url, sync.secret);
      res = await fetch(url, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
    } else if (sync.provider === 'sheets') {
      res = await fetch(sync.url.trim(), {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: 'save', secret: sync.secret || '', data: payload })
      });
    }
    if (!res || !res.ok) {
      state.sync.lastStatus = 'error';
      saveState(state, { skipSync: true });
      throw new Error(`Sync HTTP error: ${res ? res.status : 'unknown'}`);
    }
    state.sync.lastSync = new Date().toISOString();
    state.sync.lastStatus = 'online';
    saveState(state, { skipSync: true });
    return true;
  }

  async function pullFromCloud(state) {
    const sync = state.sync || {};
    if (!sync.url || sync.provider === 'none') {
      throw new Error('Cloud Sync URL सेट नहीं है');
    }
    let url = '';
    if (sync.provider === 'firebase') {
      url = getFirebaseUrl(sync.url, sync.secret);
    } else if (sync.provider === 'sheets') {
      const sep = sync.url.includes('?') ? '&' : '?';
      url = `${sync.url.trim()}${sep}action=load&t=${Date.now()}${sync.secret ? '&secret=' + encodeURIComponent(sync.secret) : ''}`;
    }
    const res = await fetch(url, { method: 'GET' });
    if (!res.ok) {
      state.sync.lastStatus = 'error';
      saveState(state, { skipSync: true });
      throw new Error(`Fetch HTTP error: ${res.status}`);
    }
    const json = await res.json();
    const remote = json && json.data ? json.data : json;
    if (!remote || !Array.isArray(remote.items)) {
      throw new Error('Cloud पर अभी कोई सही डेटा नहीं मिला। पहले दुकान के कंप्यूटर से Push करें।');
    }
    const merged = normalizeState({
      ...remote,
      sync: {
        ...sync,
        lastSync: new Date().toISOString(),
        lastStatus: 'online'
      }
    });
    saveState(merged, { skipSync: true });
    return merged;
  }

  // ---------- Formatting ----------
  function fmtMoney(val, showDecimals = false) {
    const n = Number(val) || 0;
    const neg = n < 0 ? '-' : '';
    const abs = Math.abs(n);
    const formatted = abs.toLocaleString('en-IN', {
      minimumFractionDigits: showDecimals ? 2 : 0,
      maximumFractionDigits: showDecimals ? 2 : (Number.isInteger(abs) ? 0 : 2)
    });
    return `${neg}₹${formatted}`;
  }

  function fmtDate(iso) {
    if (!iso) return '-';
    const parts = iso.split('-');
    if (parts.length !== 3) return iso;
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // Indian numbering system amount in words (English)
  function numberToWordsEn(num) {
    num = Math.round(Number(num) || 0);
    if (num === 0) return 'Zero Rupees Only';
    const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
      'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
    const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
    const twoDigits = (n) => (n < 20 ? ones[n] : tens[Math.floor(n / 10)] + (n % 10 ? ' ' + ones[n % 10] : ''));
    const threeDigits = (n) => (n >= 100 ? ones[Math.floor(n / 100)] + ' Hundred' + (n % 100 ? ' ' + twoDigits(n % 100) : '') : twoDigits(n));

    let str = '';
    const crore = Math.floor(num / 10000000); num %= 10000000;
    const lakh = Math.floor(num / 100000); num %= 100000;
    const thousand = Math.floor(num / 1000); num %= 1000;
    if (crore) str += twoDigits(crore) + ' Crore ';
    if (lakh) str += twoDigits(lakh) + ' Lakh ';
    if (thousand) str += twoDigits(thousand) + ' Thousand ';
    if (num) str += threeDigits(num);
    return `Rupees ${str.trim()} Only`;
  }

  // ---------- WhatsApp & CSV Export Helpers ----------
  function openWhatsApp(phone, message) {
    const cleanPhone = String(phone || '').replace(/\D/g, '');
    const target = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;
    const url = target
      ? `https://wa.me/${target}?text=${encodeURIComponent(message)}`
      : `https://wa.me/?text=${encodeURIComponent(message)}`;
    window.open(url, '_blank', 'noopener');
  }

  function buildInvoiceWhatsAppText(state, v) {
    const party = state.parties.find((p) => p.id === v.partyId);
    const linesText = (v.lines || [])
      .map((l, i) => `${i + 1}. ${l.name} — ${l.qty} ${l.unit || ''} × ₹${l.rate}`)
      .join('\n');
    const label = v.type === 'purchase' ? 'खरीद बिल (Purchase)' : 'बिक्री बिल (Invoice)';
    return [
      `*${state.shop.name}*`,
      state.shop.phone ? `📞 ${state.shop.phone}` : '',
      `------------------`,
      `*${label}:* ${v.no}`,
      `*तारीख:* ${fmtDate(v.date)}`,
      party ? `*पार्टी:* ${party.name}` : '',
      linesText ? `\n*सामान:*\n${linesText}` : '',
      `------------------`,
      `*कुल राशि:* ${fmtMoney(v.grandTotal, true)}`,
      `*जमा:* ${fmtMoney(v.paidAmount, true)}`,
      v.dueAmount > 0 ? `*बाकी:* ${fmtMoney(v.dueAmount, true)}` : `*स्थिति:* पूर्ण भुगतान ✅`,
      state.shop.upiId && v.dueAmount > 0 ? `\n*UPI ID:* ${state.shop.upiId}` : '',
      `\nधन्यवाद! 🙏`
    ].filter(Boolean).join('\n');
  }

  function buildDailyReportText(state) {
    const today = TODAY();
    const todayV = state.vouchers.filter((v) => v.date === today);
    const sales = todayV.filter((v) => v.type === 'sale').reduce((s, v) => s + (v.grandTotal || 0), 0);
    const purchases = todayV.filter((v) => v.type === 'purchase').reduce((s, v) => s + (v.grandTotal || 0), 0);
    const receipts = todayV.filter((v) => v.type === 'receipt').reduce((s, v) => s + (v.grandTotal || v.amount || 0), 0);
    const payments = todayV.filter((v) => v.type === 'payment').reduce((s, v) => s + (v.grandTotal || v.amount || 0), 0);
    const pBal = computePartyBalances(state);
    const rec = state.parties.filter((p) => p.type === 'customer' && (pBal[p.id]?.balance || 0) > 0).reduce((s, p) => s + pBal[p.id].balance, 0);
    const pay = state.parties.filter((p) => p.type === 'supplier' && (pBal[p.id]?.balance || 0) > 0).reduce((s, p) => s + pBal[p.id].balance, 0);
    const stock = computeStockMap(state);
    const lowCount = state.items.filter((it) => (stock[it.id] || 0) <= (it.minStock || 0)).length;

    return [
      `📊 *${state.shop.name} — दैनिक रिपोर्ट*`,
      `📅 तारीख: ${fmtDate(today)}`,
      `------------------`,
      `🟢 आज की बिक्री (Sale): *${fmtMoney(sales)}*`,
      `🔵 आज की खरीद (Purchase): *${fmtMoney(purchases)}*`,
      `💰 आज प्राप्त (Receipt): *${fmtMoney(receipts)}*`,
      `💸 आज भुगतान (Payment): *${fmtMoney(payments)}*`,
      `------------------`,
      `📥 कुल लेना बाकी: ${fmtMoney(rec)}`,
      `📤 कुल देना बाकी: ${fmtMoney(pay)}`,
      `⚠️ कम स्टॉक आइटम: ${lowCount}`,
      `\n— VyaparBook से तैयार`
    ].join('\n');
  }

  function downloadFile(filename, content, mime = 'text/plain;charset=utf-8') {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function toCsv(headers, rows) {
    const cell = (v) => {
      const s = String(v ?? '');
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    return [headers.map(cell).join(','), ...rows.map((r) => r.map(cell).join(','))].join('\n');
  }

  // Ready-to-copy Google Apps Script for free online viewing from home!
  const GOOGLE_APPS_SCRIPT = `// 1. script.google.com पर जाएं → New Project बनाएं
// 2. यह पूरा कोड पेस्ट करें और Save करें
// 3. Deploy → New deployment → Web app
//    - Execute as: Me
//    - Who has access: Anyone
// 4. मिला हुआ Web App URL ऐप की Settings में पेस्ट करें!

const SHEET_NAME = 'VyaparBook_Data';

function getSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) sh = ss.insertSheet(SHEET_NAME);
  return sh;
}

function doPost(e) {
  const body = JSON.parse(e.postData.contents || '{}');
  const sh = getSheet();
  const payload = JSON.stringify(body.data || {});
  // Save chunks safely (Sheets cell limit is 50k chars)
  sh.clear();
  const chunkSize = 40000;
  for (let i = 0; i < payload.length; i += chunkSize) {
    sh.getRange(Math.floor(i / chunkSize) + 1, 1).setValue(payload.slice(i, i + chunkSize));
  }
  sh.getRange(1, 2).setValue(new Date().toISOString());
  return ContentService
    .createTextOutput(JSON.stringify({ ok: true, savedAt: new Date().toISOString() }))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  const sh = getSheet();
  const vals = sh.getRange(1, 1, Math.max(1, sh.getLastRow()), 1).getValues();
  const raw = vals.map(r => r[0]).join('');
  return ContentService
    .createTextOutput(raw ? JSON.stringify({ ok: true, data: JSON.parse(raw) }) : JSON.stringify({ ok: false }))
    .setMimeType(ContentService.MimeType.JSON);
}`;

  global.VB = {
    STORAGE_KEY,
    TODAY,
    DAYS_AGO,
    UID,
    DEFAULT_SHOP,
    DEFAULT_SYNC,
    GOOGLE_APPS_SCRIPT,
    createDemoState,
    createEmptyState,
    round2,
    calcLine,
    calcVoucherTotals,
    loadState,
    saveState,
    normalizeState,
    nextVoucherNo,
    computeStockMap,
    computePartyBalances,
    computeCashBank,
    payModeLabel,
    pushToCloud,
    pullFromCloud,
    fmtMoney,
    fmtDate,
    esc,
    numberToWordsEn,
    openWhatsApp,
    buildInvoiceWhatsAppText,
    buildDailyReportText,
    downloadFile,
    toCsv
  };
})(window);
