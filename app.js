/* ============================================================
   VyaparBook — Main Tally-Style Billing & Accounting App
   ============================================================ */
(function () {
  'use strict';

  const {
    TODAY, DAYS_AGO, UID, GOOGLE_APPS_SCRIPT,
    createDemoState, createEmptyState, round2, calcLine, calcVoucherTotals,
    loadState, saveState, normalizeState, nextVoucherNo,
    computeStockMap, computePartyBalances, computeCashBank,
    payModeLabel, pushToCloud, pullFromCloud,
    fmtMoney, fmtDate, esc, numberToWordsEn,
    openWhatsApp, buildInvoiceWhatsAppText, buildDailyReportText,
    downloadFile, toCsv
  } = window.VB;

  let state = loadState();
  let currentView = 'home';
  let editingVoucherId = null;
  let draftVoucher = null;
  let autoPullTimer = null;

  // View-local filter states
  const filters = {
    daybookRange: 'all',
    daybookFrom: '',
    daybookTo: '',
    daybookType: 'all',
    daybookMode: 'all',
    daybookSearch: '',
    stockSearch: '',
    stockFilter: 'all',
    partyTab: 'customer',
    partySearch: '',
    reportTab: 'pnl'
  };

  const I18N = {
    hi: {
      sec_gateway: 'गेटवे / मुख्य',
      sec_vouchers: 'वाउचर एंट्री',
      sec_books: 'बही-खाते व स्टॉक',
      sec_tools: 'टूल्स',
      nav_home: 'डैशबोर्ड (Home)',
      nav_sale: 'सेल बिल (Sale)',
      nav_purchase: 'परचेज (Purchase)',
      nav_receipt: 'रसीद (Receipt)',
      nav_payment: 'भुगतान (Payment)',
      nav_daybook: 'डे-बुक (Day Book)',
      nav_stock: 'स्टॉक / आइटम',
      nav_parties: 'पार्टी खाता / लेजर',
      nav_cashbank: 'कैश / बैंक बुक',
      nav_reports: 'रिपोर्ट्स व GST',
      nav_billmaker: 'बिल मेकर (Print)',
      nav_settings: 'सेटिंग्स व सिंक'
    },
    en: {
      sec_gateway: 'Gateway',
      sec_vouchers: 'Vouchers',
      sec_books: 'Books & Stock',
      sec_tools: 'Tools',
      nav_home: 'Dashboard (Home)',
      nav_sale: 'Sales Voucher',
      nav_purchase: 'Purchase Voucher',
      nav_receipt: 'Receipt (In)',
      nav_payment: 'Payment (Out)',
      nav_daybook: 'Day Book',
      nav_stock: 'Stock / Items',
      nav_parties: 'Party Ledgers',
      nav_cashbank: 'Cash / Bank Book',
      nav_reports: 'Reports & GST',
      nav_billmaker: 'Bill Maker (Print)',
      nav_settings: 'Settings & Sync'
    }
  };

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  function t(hi, en) {
    return state.shop.lang === 'en' ? en : hi;
  }

  function toast(msg, type = 'ok') {
    const c = $('#toastContainer');
    const el = document.createElement('div');
    el.className = `toast ${type === 'error' ? 'error' : type === 'warn' ? 'warn' : ''}`;
    el.textContent = msg;
    c.appendChild(el);
    setTimeout(() => { el.remove(); }, 3200);
  }

  function isReadOnly() {
    return Boolean(state.sync && state.sync.viewOnly);
  }

  function applyChrome() {
    $('#topShopName').textContent = state.shop.name || 'VyaparBook';
    $('#topShopSub').textContent = `FY ${state.shop.fy || '2026-27'} • ${isReadOnly() ? t('घर से देखें (Read-Only)', 'Home View-Only') : t('टेली बिलिंग', 'Tally Billing')}`;
    const lang = state.shop.lang || 'hi';
    $$('[data-i18n]').forEach((el) => {
      const k = el.getAttribute('data-i18n');
      if (I18N[lang][k]) el.textContent = I18N[lang][k];
    });
    $('#btnLangToggle').textContent = lang === 'hi' ? 'EN' : 'हिंदी';

    const dot = $('#syncDot');
    const lbl = $('#syncLabel');
    const side = $('#sideSyncStatus');
    const sideSub = $('#sideLastSync');
    const prov = state.sync.provider;
    dot.className = 'sync-dot';
    if (prov === 'none' || !state.sync.url) {
      dot.classList.add('local');
      lbl.textContent = t('लोकल', 'Local');
      side.textContent = t('लोकल मोड (फ़ोन/PC में सेव)', 'Local Mode');
      sideSub.textContent = t('ऑनलाइन के लिए Settings में Sync जोड़ें', 'Add Sync in Settings for online view');
    } else if (state.sync.lastStatus === 'error') {
      dot.classList.add('error');
      lbl.textContent = t('सिंक त्रुटि', 'Sync Error');
      side.textContent = t('सिंक में समस्या आई', 'Sync Error');
      sideSub.textContent = t('URL या इंटरनेट जांचें', 'Check URL or internet');
    } else {
      dot.classList.add('online');
      lbl.textContent = prov === 'firebase' ? 'Firebase' : 'Sheets';
      side.textContent = isReadOnly() ? t('ऑनलाइन व्यू (घर मोड)', 'Online Home View') : t('क्लाउड सिंक चालू', 'Cloud Sync Active');
      sideSub.textContent = state.sync.lastSync
        ? `${t('आखिरी सिंक:', 'Last:')} ${new Date(state.sync.lastSync).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`
        : t('सिंक के लिए ऊपर क्लिक करें', 'Click top badge to sync');
    }

    // Active nav highlight
    $$('[data-nav]').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-nav') === currentView);
    });
  }

  function closeDrawer() {
    $('#sidebar').classList.remove('open');
    $('#drawerOverlay').classList.remove('open');
  }

  function navigate(view, opts = {}) {
    currentView = view;
    closeDrawer();
    if (location.hash !== `#${view}`) {
      history.replaceState(null, '', `#${view}`);
    }
    if ((view === 'sale' || view === 'purchase') && !opts.keepDraft) {
      editingVoucherId = opts.editId || null;
      draftVoucher = opts.editId ? loadVoucherDraft(opts.editId) : newVoucherDraft(view);
    } else if ((view === 'receipt' || view === 'payment') && !opts.keepDraft) {
      editingVoucherId = opts.editId || null;
      draftVoucher = opts.editId ? loadVoucherDraft(opts.editId) : newCashVoucherDraft(view, opts.partyId);
    }
    applyChrome();
    render();
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  // ---------- Modal Helpers ----------
  function openModal({ title, bodyHtml, footerHtml = '', wide = false, onOpen }) {
    $('#modalTitle').textContent = title;
    $('#modalBody').innerHTML = bodyHtml;
    $('#modalFooter').innerHTML = footerHtml;
    $('#modalDialog').classList.toggle('wide', wide);
    $('#modalBackdrop').classList.add('open');
    if (typeof onOpen === 'function') onOpen($('#modalBody'), $('#modalFooter'));
  }

  function closeModal() {
    $('#modalBackdrop').classList.remove('open');
  }

  // ---------- Voucher Drafts ----------
  function newVoucherDraft(type) {
    const defaultParty = type === 'sale'
      ? (state.parties.find((p) => p.id === 'pty_cash')?.id || state.parties.find((p) => p.type === 'customer')?.id || '')
      : (state.parties.find((p) => p.type === 'supplier')?.id || '');
    return {
      type,
      no: nextVoucherNo(state, type),
      date: TODAY(),
      partyId: defaultParty,
      payMode: type === 'sale' ? 'cash' : 'credit',
      gstMode: state.shop.defaultGstMode || 'exclusive',
      isIgst: false,
      lines: [{ itemId: '', name: '', hsn: '', unit: 'Pcs', qty: 1, rate: 0, discPct: 0, gstRate: 0 }],
      paidAmount: 0,
      paidTouched: false,
      note: ''
    };
  }

  function newCashVoucherDraft(type, partyId) {
    const defaultParty = partyId || (type === 'receipt'
      ? (state.parties.find((p) => p.type === 'customer' && p.id !== 'pty_cash')?.id || state.parties[0]?.id || '')
      : (state.parties.find((p) => p.type === 'supplier')?.id || state.parties[0]?.id || ''));
    return {
      type,
      no: nextVoucherNo(state, type),
      date: TODAY(),
      partyId: defaultParty,
      payMode: 'cash',
      amount: '',
      note: ''
    };
  }

  function loadVoucherDraft(id) {
    const v = state.vouchers.find((x) => x.id === id);
    if (!v) return newVoucherDraft('sale');
    const copy = JSON.parse(JSON.stringify(v));
    if (copy.type === 'sale' || copy.type === 'purchase') {
      copy.paidTouched = true;
      if (!copy.lines || !copy.lines.length) {
        copy.lines = [{ itemId: '', name: '', hsn: '', unit: 'Pcs', qty: 1, rate: 0, discPct: 0, gstRate: 0 }];
      }
    }
    return copy;
  }

  // ---------- Main Render Dispatcher ----------
  function render() {
    const main = $('#mainView');
    if (currentView === 'home') renderHome(main);
    else if (currentView === 'sale' || currentView === 'purchase') renderInvoiceEntry(main);
    else if (currentView === 'receipt' || currentView === 'payment') renderCashVoucherEntry(main);
    else if (currentView === 'daybook') renderDayBook(main);
    else if (currentView === 'stock') renderStock(main);
    else if (currentView === 'parties') renderParties(main);
    else if (currentView === 'cashbank') renderCashBank(main);
    else if (currentView === 'reports') renderReports(main);
    else if (currentView === 'settings') renderSettings(main);
    else renderHome(main);
  }

  function demoBannerHtml() {
    const parts = [];
    if (isReadOnly()) {
      parts.push(`<div class="banner readonly">
        <span>👁️ <strong>${t('घर से ऑनलाइन व्यू मोड (Read-Only)', 'Home View-Only Mode')}</strong> — ${t('आप सिर्फ़ रिपोर्ट व बिल देख सकते हैं। बदलाव के लिए Settings से बंद करें।', 'Editing is locked. Turn off Read-Only in Settings to edit.')}</span>
        <button class="btn btn-sm" type="button" id="btnBannerRefresh">🔄 ${t('ताज़ा डेटा लाएं', 'Refresh')}</button>
      </div>`);
    }
    if (state.isDemo) {
      parts.push(`<div class="banner demo">
        <span>💡 <strong>${t('डेमो डेटा लोड है:', 'Demo data loaded:')}</strong> ${t('यह ऐप को देखने के लिए उदाहरण डेटा है। अपनी दुकान शुरू करने के लिए इसे साफ़ करें।', 'Sample data is shown so you can explore. Clear it to start your own shop.')}</span>
        <button class="btn btn-sm" type="button" id="btnStartFresh">🧹 ${t('डेमो हटाकर नई दुकान शुरू करें', 'Clear Demo & Start Fresh')}</button>
      </div>`);
    }
    return parts.join('');
  }

  function bindBannerActions() {
    const fresh = $('#btnStartFresh');
    if (fresh) {
      fresh.addEventListener('click', () => {
        if (confirm(t('क्या आप सारा डेमो डेटा हटाकर अपनी नई दुकान शुरू करना चाहते हैं?', 'Clear all demo data and start fresh?'))) {
          state = createEmptyState({ ...state.shop });
          saveState(state);
          toast(t('डेमो डेटा हटा दिया गया। अब अपनी दुकान की एंट्री करें!', 'Demo data cleared! Ready for your shop.'));
          navigate('settings');
        }
      });
    }
    const ref = $('#btnBannerRefresh');
    if (ref) ref.addEventListener('click', handleSyncAction);
  }

  // ============================================================
  // 1. HOME / GATEWAY DASHBOARD
  // ============================================================
  function renderHome(main) {
    const today = TODAY();
    const todayV = state.vouchers.filter((v) => v.date === today);
    const todaySale = todayV.filter((v) => v.type === 'sale').reduce((s, v) => s + (v.grandTotal || 0), 0);
    const todayPur = todayV.filter((v) => v.type === 'purchase').reduce((s, v) => s + (v.grandTotal || 0), 0);
    const todayCash = todayV.reduce((s, v) => {
      if (v.type === 'sale' || v.type === 'receipt') return s + (v.paidAmount || 0);
      return s;
    }, 0);

    const pBal = computePartyBalances(state);
    const totalRec = state.parties.filter((p) => p.type === 'customer' && (pBal[p.id]?.balance || 0) > 0)
      .reduce((s, p) => s + pBal[p.id].balance, 0);
    const totalPay = state.parties.filter((p) => p.type === 'supplier' && (pBal[p.id]?.balance || 0) > 0)
      .reduce((s, p) => s + pBal[p.id].balance, 0);

    const stockMap = computeStockMap(state);
    const lowItems = state.items.filter((it) => (stockMap[it.id] || 0) <= (it.minStock || 0));
    const stockValue = state.items.reduce((s, it) => s + Math.max(0, stockMap[it.id] || 0) * (Number(it.purchaseRate) || 0), 0);

    // 7-day chart series
    const days = [];
    for (let i = 6; i >= 0; i--) {
      const d = DAYS_AGO(i);
      const dayV = state.vouchers.filter((v) => v.date === d);
      days.push({
        date: d,
        label: d.slice(8) + '/' + d.slice(5, 7),
        sale: dayV.filter((v) => v.type === 'sale').reduce((s, v) => s + (v.grandTotal || 0), 0),
        purchase: dayV.filter((v) => v.type === 'purchase').reduce((s, v) => s + (v.grandTotal || 0), 0)
      });
    }
    const maxVal = Math.max(1000, ...days.map((d) => Math.max(d.sale, d.purchase)));

    const recent = [...state.vouchers]
      .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || 0) - (a.createdAt || 0))
      .slice(0, 7);

    main.innerHTML = `
      ${demoBannerHtml()}
      <div class="page-header">
        <div>
          <h1 class="page-title">${esc(state.shop.name)}</h1>
          <div class="page-sub">${esc(state.shop.tagline || '')} • ${fmtDate(today)}</div>
        </div>
        <div class="header-actions">
          <button class="btn btn-whatsapp btn-sm" type="button" id="btnSendDailyWA">📲 ${t('दैनिक रिपोर्ट (WA)', 'Daily Report')}</button>
          <a class="btn btn-sm" href="./bill.html">🧾 ${t('बिल मेकर', 'Bill Maker')}</a>
          <button class="btn btn-sale btn-sm" type="button" data-nav="sale">+ ${t('नई सेल (F8)', 'New Sale')}</button>
        </div>
      </div>

      <!-- KPI Strip -->
      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label"><span>${t('आज की बिक्री (Sale)', "Today's Sale")}</span><span>🟢</span></div>
          <div class="kpi-val sale">${fmtMoney(todaySale)}</div>
          <div class="kpi-sub">${todayV.filter((v) => v.type === 'sale').length} ${t('बिल आज', 'bills today')}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label"><span>${t('आज की खरीद (Purchase)', "Today's Purchase")}</span><span>🔵</span></div>
          <div class="kpi-val purchase">${fmtMoney(todayPur)}</div>
          <div class="kpi-sub">${todayV.filter((v) => v.type === 'purchase').length} ${t('बिल आज', 'bills today')}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label"><span>${t('आज पैसा आया (In)', 'Cash/UPI In Today')}</span><span>💰</span></div>
          <div class="kpi-val primary">${fmtMoney(todayCash)}</div>
          <div class="kpi-sub">${t('नकद + UPI + रसीद', 'Cash + UPI + Receipt')}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label"><span>${t('लेना बाकी (Receivable)', 'To Receive')}</span><span>📥</span></div>
          <div class="kpi-val warn">${fmtMoney(totalRec)}</div>
          <div class="kpi-sub">${t('ग्राहकों से उधार', 'From customers')}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label"><span>${t('देना बाकी (Payable)', 'To Pay')}</span><span>📤</span></div>
          <div class="kpi-val danger">${fmtMoney(totalPay)}</div>
          <div class="kpi-sub">${t('सप्लायर को बाकी', 'To suppliers')}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label"><span>${t('स्टॉक कीमत', 'Stock Value')}</span><span>📦</span></div>
          <div class="kpi-val">${fmtMoney(stockValue)}</div>
          <div class="kpi-sub">${lowItems.length > 0 ? `<span class="text-danger bold">⚠️ ${lowItems.length} ${t('कम स्टॉक', 'low stock')}</span>` : `${state.items.length} ${t('आइटम ठीक हैं', 'items healthy')}`}</div>
        </div>
      </div>

      <!-- Tally Gateway Quick Actions -->
      <div class="gateway-grid">
        <button class="gw-btn sale-accent" type="button" data-nav="sale">
          <div class="gw-top"><span class="gw-ico">🟢</span><span class="gw-key">F8</span></div>
          <div class="gw-label">${t('सेल बिल चढ़ाएं', 'New Sale')}</div>
          <div class="gw-desc">${t('बिक्री व GST बिल', 'Billing & stock out')}</div>
        </button>
        <button class="gw-btn purchase-accent" type="button" data-nav="purchase">
          <div class="gw-top"><span class="gw-ico">🔵</span><span class="gw-key">F9</span></div>
          <div class="gw-label">${t('परचेज चढ़ाएं', 'New Purchase')}</div>
          <div class="gw-desc">${t('माल खरीद व स्टॉक इन', 'Stock in & supplier')}</div>
        </button>
        <button class="gw-btn receipt-accent" type="button" data-nav="receipt">
          <div class="gw-top"><span class="gw-ico">💰</span><span class="gw-key">F6</span></div>
          <div class="gw-label">${t('रसीद (जमा)', 'Receipt')}</div>
          <div class="gw-desc">${t('ग्राहक से पैसा मिला', 'Money received')}</div>
        </button>
        <button class="gw-btn payment-accent" type="button" data-nav="payment">
          <div class="gw-top"><span class="gw-ico">💸</span><span class="gw-key">F5</span></div>
          <div class="gw-label">${t('भुगतान (दिया)', 'Payment')}</div>
          <div class="gw-desc">${t('सप्लायर को दिया', 'Money paid')}</div>
        </button>
        <a class="gw-btn bill-accent" href="./bill.html">
          <div class="gw-top"><span class="gw-ico">🧾</span><span class="gw-key">PDF</span></div>
          <div class="gw-label">${t('बिल मेकर', 'Bill Maker')}</div>
          <div class="gw-desc">${t('A4 / थर्मल प्रिंट', 'Print & WhatsApp')}</div>
        </a>
        <button class="gw-btn daybook-accent" type="button" data-nav="daybook">
          <div class="gw-top"><span class="gw-ico">📒</span><span class="gw-key">Alt+D</span></div>
          <div class="gw-label">${t('डे-बुक', 'Day Book')}</div>
          <div class="gw-desc">${t('सभी वाउचर रजिस्टर', 'All transactions')}</div>
        </button>
      </div>

      <div class="split-grid">
        <!-- 7-Day Sales vs Purchase SVG Bar Chart -->
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">📊 ${t('पिछले 7 दिन: सेल बनाम परचेज', 'Last 7 Days: Sales vs Purchase')}</h2>
            <button class="btn btn-xs" type="button" data-nav="reports">${t('पूरी रिपोर्ट →', 'Reports →')}</button>
          </div>
          <div class="chart-wrap">
            ${renderBarChartSvg(days, maxVal)}
          </div>
          <div class="chart-legend">
            <span><span class="legend-dot" style="background:var(--sale)"></span>${t('बिक्री (Sale)', 'Sale')}</span>
            <span><span class="legend-dot" style="background:var(--purchase)"></span>${t('खरीद (Purchase)', 'Purchase')}</span>
          </div>
        </div>

        <!-- Low Stock Alerts + Online Sync Card -->
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">⚠️ ${t('कम स्टॉक अलर्ट', 'Low Stock Alerts')}</h2>
            <button class="btn btn-xs" type="button" data-nav="stock">${t('स्टॉक खोलें →', 'Manage →')}</button>
          </div>
          <div class="card-body" style="padding: 8px 12px;">
            ${lowItems.length === 0
              ? `<div class="empty-state" style="padding:18px 8px;">✅ ${t('सभी आइटम का स्टॉक पर्याप्त है।', 'All items are sufficiently stocked.')}</div>`
              : `<table class="tbl"><tbody>${lowItems.slice(0, 5).map((it) => `
                  <tr>
                    <td><strong>${esc(it.name)}</strong><div class="subtle small">${t('न्यूनतम:', 'Min:')} ${it.minStock} ${esc(it.unit)}</div></td>
                    <td class="r"><span class="badge badge-danger num">${stockMap[it.id]} ${esc(it.unit)}</span></td>
                  </tr>`).join('')}</tbody></table>`
            }
            <div class="mt-12" style="padding-top:10px;border-top:1px solid var(--border);display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
              <div class="small">
                <strong>🏠 ${t('घर से ऑनलाइन देखें:', 'View from home:')}</strong>
                <span class="muted">${state.sync.provider === 'none' ? t('अभी लोकल मोड है', 'Currently Local') : `${state.sync.provider} ${t('जुड़ा है', 'connected')}`}</span>
              </div>
              <button class="btn btn-xs btn-primary" type="button" data-nav="settings">${t('ऑनलाइन सेटअप', 'Cloud Setup')}</button>
            </div>
          </div>
        </div>
      </div>

      <!-- Recent Vouchers -->
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">🕒 ${t('हाल की एंट्री (Recent Vouchers)', 'Recent Vouchers')}</h2>
          <button class="btn btn-xs" type="button" data-nav="daybook">${t('सभी देखें →', 'View All →')}</button>
        </div>
        <div class="table-wrap">
          ${recent.length === 0
            ? `<div class="empty-state"><div class="big-ico">📒</div>${t('अभी कोई बिल नहीं है। "+ नई सेल" दबाकर पहला बिल बनाएं!', 'No entries yet. Click "+ New Sale" to start!')}</div>`
            : `<table class="tbl">
                <thead><tr>
                  <th>${t('तारीख', 'Date')}</th>
                  <th>${t('प्रकार', 'Type')}</th>
                  <th>${t('नंबर', 'No')}</th>
                  <th>${t('पार्टी', 'Party')}</th>
                  <th class="r">${t('राशि', 'Amount')}</th>
                  <th class="r">${t('कार्रवाई', 'Actions')}</th>
                </tr></thead>
                <tbody>${recent.map(renderVoucherRowHtml).join('')}</tbody>
              </table>`
          }
        </div>
      </div>
    `;

    bindBannerActions();
    bindVoucherRowActions(main);
    $('#btnSendDailyWA')?.addEventListener('click', () => {
      openWhatsApp('', buildDailyReportText(state));
    });
  }

  function renderBarChartSvg(days, maxVal) {
    const w = 520, h = 185, padL = 44, padR = 12, padT = 14, padB = 28;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;
    const grpW = plotW / days.length;
    const barW = Math.min(20, grpW * 0.34);

    let grid = '';
    for (let i = 0; i <= 3; i++) {
      const y = padT + (plotH * i) / 3;
      const val = Math.round(maxVal * (1 - i / 3));
      const lbl = val >= 1000 ? `${(val / 1000).toFixed(val >= 10000 ? 0 : 1)}k` : val;
      grid += `<line x1="${padL}" y1="${y}" x2="${w - padR}" y2="${y}" stroke="#e2e8e4" stroke-dasharray="3 3"/>`;
      grid += `<text x="${padL - 6}" y="${y + 4}" text-anchor="end" font-size="10.5" fill="#6d8078">${lbl}</text>`;
    }

    let bars = '';
    days.forEach((d, idx) => {
      const cx = padL + idx * grpW + grpW / 2;
      const sH = Math.max(d.sale > 0 ? 3 : 0, (d.sale / maxVal) * plotH);
      const pH = Math.max(d.purchase > 0 ? 3 : 0, (d.purchase / maxVal) * plotH);
      bars += `<rect x="${cx - barW - 2}" y="${padT + plotH - sH}" width="${barW}" height="${sH}" rx="3" fill="#047857"><title>${d.label} Sale: ${fmtMoney(d.sale)}</title></rect>`;
      bars += `<rect x="${cx + 2}" y="${padT + plotH - pH}" width="${barW}" height="${pH}" rx="3" fill="#1d4ed8"><title>${d.label} Purchase: ${fmtMoney(d.purchase)}</title></rect>`;
      bars += `<text x="${cx}" y="${h - 8}" text-anchor="middle" font-size="10.5" fill="#50635b">${d.label}</text>`;
    });

    return `<svg viewBox="0 0 ${w} ${h}" style="width:100%;max-width:640px;height:auto;display:block;">${grid}${bars}</svg>`;
  }

  function vTypeBadge(type) {
    if (type === 'sale') return `<span class="badge badge-sale">🟢 ${t('सेल', 'Sale')}</span>`;
    if (type === 'purchase') return `<span class="badge badge-purchase">🔵 ${t('परचेज', 'Purchase')}</span>`;
    if (type === 'receipt') return `<span class="badge badge-receipt">💰 ${t('रसीद', 'Receipt')}</span>`;
    return `<span class="badge badge-payment">💸 ${t('भुगतान', 'Payment')}</span>`;
  }

  function renderVoucherRowHtml(v) {
    const party = state.parties.find((p) => p.id === v.partyId);
    const pName = party ? party.name : '-';
    const isInv = v.type === 'sale' || v.type === 'purchase';
    return `
      <tr>
        <td class="num">${fmtDate(v.date)}</td>
        <td>${vTypeBadge(v.type)}</td>
        <td class="mono">${esc(v.no)}</td>
        <td><strong>${esc(pName)}</strong>${v.dueAmount > 0 ? `<div class="small text-danger">${t('बाकी:', 'Due:')} ${fmtMoney(v.dueAmount)}</div>` : ''}</td>
        <td class="r num bold">${fmtMoney(v.grandTotal || v.amount || 0)}</td>
        <td class="r" style="white-space:nowrap;">
          ${isInv ? `<button class="btn btn-xs" type="button" data-print-v="${v.id}" title="Print">🖨️</button>` : ''}
          ${isInv ? `<button class="btn btn-xs" type="button" data-wa-v="${v.id}" title="WhatsApp">📲</button>` : ''}
          ${!isReadOnly() ? `<button class="btn btn-xs" type="button" data-edit-v="${v.id}" title="Edit">✏️</button>` : ''}
          ${!isReadOnly() ? `<button class="btn btn-xs btn-danger" type="button" data-del-v="${v.id}" title="Delete">🗑️</button>` : ''}
        </td>
      </tr>
    `;
  }

  function bindVoucherRowActions(root) {
    $$('[data-print-v]', root).forEach((b) => b.addEventListener('click', () => openInvoicePreview(b.dataset.printV)));
    $$('[data-wa-v]', root).forEach((b) => b.addEventListener('click', () => {
      const v = state.vouchers.find((x) => x.id === b.dataset.waV);
      if (!v) return;
      const party = state.parties.find((p) => p.id === v.partyId);
      openWhatsApp(party?.phone || '', buildInvoiceWhatsAppText(state, v));
    }));
    $$('[data-edit-v]', root).forEach((b) => b.addEventListener('click', () => {
      const v = state.vouchers.find((x) => x.id === b.dataset.editV);
      if (v) navigate(v.type, { editId: v.id });
    }));
    $$('[data-del-v]', root).forEach((b) => b.addEventListener('click', () => deleteVoucher(b.dataset.delV)));
  }

  function deleteVoucher(id) {
    if (isReadOnly()) return toast(t('Read-Only मोड में डिलीट बंद है', 'Locked in Read-Only mode'), 'warn');
    const v = state.vouchers.find((x) => x.id === id);
    if (!v) return;
    if (!confirm(t(`वाउचर ${v.no} हटाएं? इससे स्टॉक और पार्टी खाता अपने आप अपडेट हो जाएगा।`, `Delete voucher ${v.no}? Stock and ledger will auto-update.`))) return;
    state.vouchers = state.vouchers.filter((x) => x.id !== id);
    saveState(state);
    toast(t(`वाउचर ${v.no} हटाया गया`, `Voucher ${v.no} deleted`));
    render();
  }

  // ============================================================
  // 2. SALE / PURCHASE VOUCHER ENTRY (F8 / F9)
  // ============================================================
  function renderInvoiceEntry(main) {
    if (!draftVoucher) draftVoucher = newVoucherDraft(currentView);
    const v = draftVoucher;
    const isSale = v.type === 'sale';
    const totals = calcVoucherTotals(v.lines, v.gstMode, v.isIgst);
    const paidVal = v.paidTouched ? (Number(v.paidAmount) || 0) : (v.payMode === 'credit' ? 0 : totals.grandTotal);
    const dueVal = round2(Math.max(0, totals.grandTotal - paidVal));
    const stockMap = computeStockMap(state);

    const partyOptions = state.parties
      .slice()
      .sort((a, b) => (a.type === (isSale ? 'customer' : 'supplier') ? -1 : 1))
      .map((p) => `<option value="${esc(p.id)}" ${p.id === v.partyId ? 'selected' : ''}>${esc(p.name)} (${p.type === 'customer' ? t('ग्राहक', 'Cust') : t('सप्लायर', 'Supp')})</option>`)
      .join('');

    const itemDatalist = state.items.map((it) => `<option value="${esc(it.name)}"></option>`).join('');

    main.innerHTML = `
      ${demoBannerHtml()}
      <div class="page-header">
        <div>
          <h1 class="page-title">${isSale ? '🟢 ' + t('सेल बिल / बिक्री वाउचर (F8)', 'Sales Voucher (F8)') : '🔵 ' + t('परचेज बिल / खरीद वाउचर (F9)', 'Purchase Voucher (F9)')}</h1>
          <div class="page-sub">${editingVoucherId ? t(`बिल संपादन: ${v.no}`, `Editing: ${v.no}`) : t('सेव करते ही स्टॉक व पार्टी खाता अपने आप अपडेट होगा', 'Stock & party ledger update automatically on save')}</div>
        </div>
        <div class="header-actions">
          <button class="btn btn-sm" type="button" data-nav="daybook">📒 ${t('डे-बुक', 'Day Book')}</button>
          <a class="btn btn-sm" href="./bill.html">🧾 ${t('प्रिंट बिल मेकर', 'Bill Maker')}</a>
        </div>
      </div>

      <datalist id="stockItemList">${itemDatalist}</datalist>

      <div class="card">
        <div class="voucher-banner ${v.type}">
          <strong>${isSale ? t('SALES INVOICE (बिक्री बिल)', 'SALES INVOICE') : t('PURCHASE BILL (खरीद बिल)', 'PURCHASE BILL')}</strong>
          <span class="mono">${esc(v.no)} • ${fmtDate(v.date)}</span>
        </div>

        <div class="card-body">
          <div class="grid-4">
            <div class="field">
              <label>${t('बिल नंबर (Voucher No)', 'Invoice No')}</label>
              <input class="input mono" id="vNo" value="${esc(v.no)}" ${isReadOnly() ? 'disabled' : ''} />
            </div>
            <div class="field">
              <label>${t('तारीख (Date)', 'Date')}</label>
              <input class="input" type="date" id="vDate" value="${esc(v.date)}" ${isReadOnly() ? 'disabled' : ''} />
            </div>
            <div class="field">
              <label>${isSale ? t('ग्राहक / पार्टी', 'Customer / Party') : t('सप्लायर / पार्टी', 'Supplier / Party')}</label>
              <div style="display:flex;gap:5px;">
                <select class="select" id="vParty" ${isReadOnly() ? 'disabled' : ''}>${partyOptions}</select>
                ${!isReadOnly() ? `<button class="btn btn-icon" type="button" id="btnQuickAddParty" title="${t('नई पार्टी जोड़ें', 'Add Party')}" style="height:36px;width:36px;flex-shrink:0;">+</button>` : ''}
              </div>
            </div>
            <div class="field">
              <label>${t('GST प्रकार', 'GST Mode')}</label>
              <select class="select" id="vGstMode" ${isReadOnly() ? 'disabled' : ''}>
                <option value="exclusive" ${v.gstMode === 'exclusive' ? 'selected' : ''}>${t('GST अलग (Exclusive)', 'Exclusive GST')}</option>
                <option value="inclusive" ${v.gstMode === 'inclusive' ? 'selected' : ''}>${t('GST सहित (Inclusive)', 'Inclusive GST')}</option>
                <option value="none" ${v.gstMode === 'none' ? 'selected' : ''}>${t('बिना GST (Non-GST)', 'No GST / Kacha')}</option>
              </select>
            </div>
          </div>
          <div class="row mt-8 small">
            <label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;">
              <input type="checkbox" id="vIsIgst" ${v.isIgst ? 'checked' : ''} ${v.gstMode === 'none' ? 'disabled' : ''} />
              ${t('बाहरी राज्य बिक्री/खरीद (IGST लागू करें — वरना CGST + SGST)', 'Inter-state IGST (otherwise CGST + SGST)')}
            </label>
          </div>
        </div>

        <!-- Line Items -->
        <div class="items-entry-wrap">
          <table class="items-entry">
            <thead>
              <tr>
                <th style="width:28%;">${t('आइटम चुनें / लिखें', 'Item Name')}</th>
                <th style="width:9%;">${t('HSN', 'HSN')}</th>
                <th style="width:10%;" class="r">${t('मात्रा (Qty)', 'Qty')}</th>
                <th style="width:9%;">${t('इकाई', 'Unit')}</th>
                <th style="width:13%;" class="r">${t('रेट (₹)', 'Rate')}</th>
                <th style="width:8%;" class="r">${t('छूट %', 'Disc%')}</th>
                <th style="width:9%;" class="r">${t('GST %', 'GST%')}</th>
                <th style="width:11%;" class="r">${t('रकम (₹)', 'Amount')}</th>
                <th style="width:3%;"></th>
              </tr>
            </thead>
            <tbody id="vLinesBody">
              ${v.lines.map((l, idx) => {
                const c = calcLine(l, v.gstMode, v.isIgst);
                const curStock = l.itemId && stockMap[l.itemId] !== undefined ? stockMap[l.itemId] : null;
                return `
                  <tr data-idx="${idx}">
                    <td>
                      <select class="select input-sm ln-item-sel mb-4" data-idx="${idx}" ${isReadOnly() ? 'disabled' : ''}>
                        <option value="">-- ${t('स्टॉक से चुनें या नीचे लिखें', 'Select or type below')} --</option>
                        ${state.items.map((it) => `<option value="${it.id}" ${it.id === l.itemId ? 'selected' : ''}>${esc(it.name)} (${t('स्टॉक:', 'Stk:')} ${stockMap[it.id] ?? 0})</option>`).join('')}
                      </select>
                      <input class="input input-sm ln-name" list="stockItemList" data-idx="${idx}" placeholder="${t('आइटम नाम', 'Item name')}" value="${esc(l.name)}" style="margin-top:4px;" ${isReadOnly() ? 'disabled' : ''} />
                      ${curStock !== null ? `<div class="subtle small" style="margin-top:2px;">${t('उपलब्ध स्टॉक:', 'In stock:')} <strong>${curStock} ${esc(l.unit || '')}</strong></div>` : ''}
                    </td>
                    <td><input class="input input-sm ln-hsn" data-idx="${idx}" value="${esc(l.hsn || '')}" placeholder="HSN" ${isReadOnly() ? 'disabled' : ''} /></td>
                    <td><input class="input input-sm input-num ln-qty" type="number" step="any" min="0" data-idx="${idx}" value="${l.qty}" ${isReadOnly() ? 'disabled' : ''} /></td>
                    <td><input class="input input-sm ln-unit" data-idx="${idx}" value="${esc(l.unit || 'Pcs')}" ${isReadOnly() ? 'disabled' : ''} /></td>
                    <td><input class="input input-sm input-num ln-rate" type="number" step="any" min="0" data-idx="${idx}" value="${l.rate}" ${isReadOnly() ? 'disabled' : ''} /></td>
                    <td><input class="input input-sm input-num ln-disc" type="number" step="any" min="0" max="100" data-idx="${idx}" value="${l.discPct || 0}" ${isReadOnly() ? 'disabled' : ''} /></td>
                    <td>
                      <select class="select input-sm ln-gst" data-idx="${idx}" ${v.gstMode === 'none' || isReadOnly() ? 'disabled' : ''}>
                        ${[0, 5, 12, 18, 28].map((r) => `<option value="${r}" ${Number(l.gstRate) === r ? 'selected' : ''}>${r}%</option>`).join('')}
                      </select>
                    </td>
                    <td class="r num bold ln-total" data-idx="${idx}">${fmtMoney(c.lineTotal, true)}</td>
                    <td class="c">
                      ${!isReadOnly() ? `<button class="btn btn-xs btn-danger ln-del" type="button" data-idx="${idx}" title="Remove">×</button>` : ''}
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>

        <div class="p-12" style="background:var(--surface);">
          ${!isReadOnly() ? `<button class="btn btn-sm" type="button" id="btnAddLine">+ ${t('और आइटम जोड़ें', 'Add Row')}</button>` : ''}
        </div>

        <!-- Summary & Payment -->
        <div class="voucher-summary-grid">
          <div style="display:flex;flex-direction:column;gap:10px;">
            <div class="grid-2">
              <div class="field">
                <label>${t('भुगतान का तरीका (Payment Mode)', 'Payment Mode')}</label>
                <select class="select" id="vPayMode" ${isReadOnly() ? 'disabled' : ''}>
                  <option value="cash" ${v.payMode === 'cash' ? 'selected' : ''}>${t('नकद (Cash)', 'Cash')}</option>
                  <option value="upi" ${v.payMode === 'upi' ? 'selected' : ''}>UPI / PhonePe / GPay</option>
                  <option value="bank" ${v.payMode === 'bank' ? 'selected' : ''}>${t('बैंक ट्रांसफर / NEFT', 'Bank / NEFT')}</option>
                  <option value="credit" ${v.payMode === 'credit' ? 'selected' : ''}>${t('उधार (Credit)', 'Credit / Udhaar')}</option>
                  <option value="partial" ${v.payMode === 'partial' ? 'selected' : ''}>${t('आंशिक भुगतान (Partial)', 'Partial')}</option>
                </select>
              </div>
              <div class="field">
                <label>${isSale ? t('जमा / प्राप्त राशि (₹)', 'Amount Received (₹)') : t('भुगतान की गई राशि (₹)', 'Amount Paid (₹)')}</label>
                <input class="input input-num" type="number" step="any" min="0" id="vPaidAmount" value="${paidVal}" ${isReadOnly() ? 'disabled' : ''} />
              </div>
            </div>
            <div class="field">
              <label>${t('नोट / विवरण (Optional)', 'Note / Narration')}</label>
              <input class="input" id="vNote" value="${esc(v.note || '')}" placeholder="${t('जैसे: वाहन नं, बिल संदर्भ...', 'e.g. ref no, vehicle, remarks')}" ${isReadOnly() ? 'disabled' : ''} />
            </div>
            <div class="small muted" id="vAmountWords">${esc(numberToWordsEn(totals.grandTotal))}</div>
          </div>

          <div class="totals-box">
            <div class="tot-row"><span>${t('उप-योग (Sub Total)', 'Sub Total')}</span><span class="num" id="totSub">${fmtMoney(totals.subTotal, true)}</span></div>
            <div class="tot-row"><span>${t('छूट (Discount)', 'Discount')}</span><span class="num" id="totDisc">-${fmtMoney(totals.totalDiscount, true)}</span></div>
            <div class="tot-row"><span>${t('टैक्सेबल राशि', 'Taxable')}</span><span class="num" id="totTaxable">${fmtMoney(totals.taxableTotal, true)}</span></div>
            <div class="tot-row" id="rowCgst" style="${v.isIgst || v.gstMode === 'none' ? 'display:none;' : ''}"><span>CGST</span><span class="num" id="totCgst">${fmtMoney(totals.cgstTotal, true)}</span></div>
            <div class="tot-row" id="rowSgst" style="${v.isIgst || v.gstMode === 'none' ? 'display:none;' : ''}"><span>SGST</span><span class="num" id="totSgst">${fmtMoney(totals.sgstTotal, true)}</span></div>
            <div class="tot-row" id="rowIgst" style="${!v.isIgst || v.gstMode === 'none' ? 'display:none;' : ''}"><span>IGST</span><span class="num" id="totIgst">${fmtMoney(totals.igstTotal, true)}</span></div>
            <div class="tot-row"><span>${t('राउंड ऑफ', 'Round Off')}</span><span class="num" id="totRound">${fmtMoney(totals.roundOff, true)}</span></div>
            <div class="tot-row grand"><span>${t('कुल बिल (Grand Total)', 'Grand Total')}</span><span class="num" id="totGrand">${fmtMoney(totals.grandTotal, true)}</span></div>
            <div class="tot-row due"><span>${t('बाकी रकम (Balance Due)', 'Balance Due')}</span><span class="num" id="totDue">${fmtMoney(dueVal, true)}</span></div>

            <div class="row mt-12" style="justify-content:flex-end;">
              ${!isReadOnly() ? `<button class="btn" type="button" id="btnResetDraft">🔄 ${t('रीसेट', 'Clear')}</button>` : ''}
              ${!isReadOnly() ? `<button class="btn ${isSale ? 'btn-sale' : 'btn-purchase'}" type="button" id="btnSaveVoucher">💾 ${editingVoucherId ? t('अपडेट करें', 'Update') : t('बिल सेव करें', 'Save Voucher')}</button>` : ''}
            </div>
          </div>
        </div>
      </div>
    `;

    bindBannerActions();

    const syncTotalsUI = () => {
      const tot = calcVoucherTotals(v.lines, v.gstMode, v.isIgst);
      if (!v.paidTouched) {
        v.paidAmount = v.payMode === 'credit' ? 0 : tot.grandTotal;
        const pa = $('#vPaidAmount');
        if (pa) pa.value = v.paidAmount;
      }
      const due = round2(Math.max(0, tot.grandTotal - (Number(v.paidAmount) || 0)));
      v.lines.forEach((l, idx) => {
        const el = $(`.ln-total[data-idx="${idx}"]`);
        if (el) el.textContent = fmtMoney(calcLine(l, v.gstMode, v.isIgst).lineTotal, true);
      });
      $('#totSub').textContent = fmtMoney(tot.subTotal, true);
      $('#totDisc').textContent = '-' + fmtMoney(tot.totalDiscount, true);
      $('#totTaxable').textContent = fmtMoney(tot.taxableTotal, true);
      $('#totCgst').textContent = fmtMoney(tot.cgstTotal, true);
      $('#totSgst').textContent = fmtMoney(tot.sgstTotal, true);
      $('#totIgst').textContent = fmtMoney(tot.igstTotal, true);
      $('#totRound').textContent = fmtMoney(tot.roundOff, true);
      $('#totGrand').textContent = fmtMoney(tot.grandTotal, true);
      $('#totDue').textContent = fmtMoney(due, true);
      $('#rowCgst').style.display = v.isIgst || v.gstMode === 'none' ? 'none' : '';
      $('#rowSgst').style.display = v.isIgst || v.gstMode === 'none' ? 'none' : '';
      $('#rowIgst').style.display = !v.isIgst || v.gstMode === 'none' ? 'none' : '';
      $('#vAmountWords').textContent = numberToWordsEn(tot.grandTotal);
    };

    $('#vNo')?.addEventListener('input', (e) => { v.no = e.target.value; });
    $('#vDate')?.addEventListener('change', (e) => { v.date = e.target.value; });
    $('#vParty')?.addEventListener('change', (e) => { v.partyId = e.target.value; });
    $('#vGstMode')?.addEventListener('change', (e) => { v.gstMode = e.target.value; renderInvoiceEntry(main); });
    $('#vIsIgst')?.addEventListener('change', (e) => { v.isIgst = e.target.checked; syncTotalsUI(); });
    $('#vPayMode')?.addEventListener('change', (e) => {
      v.payMode = e.target.value;
      v.paidTouched = v.payMode === 'partial';
      syncTotalsUI();
    });
    $('#vPaidAmount')?.addEventListener('input', (e) => {
      v.paidTouched = true;
      v.paidAmount = Number(e.target.value) || 0;
      syncTotalsUI();
    });
    $('#vNote')?.addEventListener('input', (e) => { v.note = e.target.value; });

    $('#btnQuickAddParty')?.addEventListener('click', () => {
      openPartyModal(null, isSale ? 'customer' : 'supplier', (newParty) => {
        v.partyId = newParty.id;
        renderInvoiceEntry(main);
      });
    });

    // Line events
    $$('.ln-item-sel', main).forEach((sel) => sel.addEventListener('change', (e) => {
      const idx = Number(e.target.dataset.idx);
      const it = state.items.find((x) => x.id === e.target.value);
      if (it) {
        v.lines[idx] = {
          ...v.lines[idx],
          itemId: it.id,
          name: it.name,
          hsn: it.hsn || '',
          unit: it.unit || 'Pcs',
          rate: isSale ? (Number(it.saleRate) || 0) : (Number(it.purchaseRate) || 0),
          gstRate: Number(it.gstRate) || 0
        };
        renderInvoiceEntry(main);
      }
    }));

    $$('.ln-name', main).forEach((inp) => inp.addEventListener('input', (e) => {
      const idx = Number(e.target.dataset.idx);
      v.lines[idx].name = e.target.value;
      const match = state.items.find((x) => x.name === e.target.value);
      if (match) {
        v.lines[idx].itemId = match.id;
        v.lines[idx].hsn = match.hsn || '';
        v.lines[idx].unit = match.unit || 'Pcs';
        v.lines[idx].rate = isSale ? match.saleRate : match.purchaseRate;
        v.lines[idx].gstRate = match.gstRate;
        syncTotalsUI();
      } else {
        v.lines[idx].itemId = '';
      }
    }));
    $$('.ln-hsn', main).forEach((inp) => inp.addEventListener('input', (e) => { v.lines[Number(e.target.dataset.idx)].hsn = e.target.value; }));
    $$('.ln-unit', main).forEach((inp) => inp.addEventListener('input', (e) => { v.lines[Number(e.target.dataset.idx)].unit = e.target.value; }));
    $$('.ln-qty', main).forEach((inp) => inp.addEventListener('input', (e) => { v.lines[Number(e.target.dataset.idx)].qty = Number(e.target.value) || 0; syncTotalsUI(); }));
    $$('.ln-rate', main).forEach((inp) => inp.addEventListener('input', (e) => { v.lines[Number(e.target.dataset.idx)].rate = Number(e.target.value) || 0; syncTotalsUI(); }));
    $$('.ln-disc', main).forEach((inp) => inp.addEventListener('input', (e) => { v.lines[Number(e.target.dataset.idx)].discPct = Number(e.target.value) || 0; syncTotalsUI(); }));
    $$('.ln-gst', main).forEach((sel) => sel.addEventListener('change', (e) => { v.lines[Number(e.target.dataset.idx)].gstRate = Number(e.target.value) || 0; syncTotalsUI(); }));

    $$('.ln-del', main).forEach((btn) => btn.addEventListener('click', (e) => {
      const idx = Number(e.currentTarget.dataset.idx);
      if (v.lines.length === 1) {
        v.lines[0] = { itemId: '', name: '', hsn: '', unit: 'Pcs', qty: 1, rate: 0, discPct: 0, gstRate: 0 };
      } else {
        v.lines.splice(idx, 1);
      }
      renderInvoiceEntry(main);
    }));

    $('#btnAddLine')?.addEventListener('click', () => {
      v.lines.push({ itemId: '', name: '', hsn: '', unit: 'Pcs', qty: 1, rate: 0, discPct: 0, gstRate: 0 });
      renderInvoiceEntry(main);
    });

    $('#btnResetDraft')?.addEventListener('click', () => {
      editingVoucherId = null;
      draftVoucher = newVoucherDraft(currentView);
      renderInvoiceEntry(main);
    });

    $('#btnSaveVoucher')?.addEventListener('click', saveInvoiceVoucher);
  }

  function saveInvoiceVoucher() {
    const v = draftVoucher;
    const validLines = v.lines.filter((l) => (l.name || '').trim() && Number(l.qty) > 0);
    if (!validLines.length) {
      return toast(t('कम से कम 1 आइटम और उसकी मात्रा (Qty) भरें', 'Please add at least 1 item with quantity > 0'), 'warn');
    }
    const tot = calcVoucherTotals(validLines, v.gstMode, v.isIgst);
    const paid = v.paidTouched ? (Number(v.paidAmount) || 0) : (v.payMode === 'credit' ? 0 : tot.grandTotal);
    const due = round2(Math.max(0, tot.grandTotal - paid));

    const record = {
      id: editingVoucherId || UID('v'),
      type: v.type,
      no: (v.no || '').trim() || nextVoucherNo(state, v.type),
      date: v.date || TODAY(),
      partyId: v.partyId,
      payMode: v.payMode,
      gstMode: v.gstMode,
      isIgst: Boolean(v.isIgst),
      lines: validLines.map((l) => ({
        itemId: l.itemId || '',
        name: l.name.trim(),
        hsn: (l.hsn || '').trim(),
        unit: (l.unit || 'Pcs').trim(),
        qty: Number(l.qty) || 0,
        rate: Number(l.rate) || 0,
        discPct: Number(l.discPct) || 0,
        gstRate: Number(l.gstRate) || 0
      })),
      ...tot,
      paidAmount: round2(paid),
      dueAmount: due,
      note: (v.note || '').trim(),
      createdAt: editingVoucherId ? (state.vouchers.find((x) => x.id === editingVoucherId)?.createdAt || Date.now()) : Date.now()
    };

    if (editingVoucherId) {
      const idx = state.vouchers.findIndex((x) => x.id === editingVoucherId);
      if (idx >= 0) state.vouchers[idx] = record;
    } else {
      state.vouchers.push(record);
      state.counters[v.type] = (Number(state.counters[v.type]) || 0) + 1;
    }

    saveState(state);
    toast(t(`✅ बिल ${record.no} सफलतापूर्वक सेव हो गया!`, `Saved voucher ${record.no}!`));

    const savedId = record.id;
    const savedParty = state.parties.find((p) => p.id === record.partyId);
    editingVoucherId = null;
    draftVoucher = newVoucherDraft(record.type);

    openModal({
      title: `✅ ${t('बिल सेव हुआ:', 'Voucher Saved:')} ${record.no}`,
      bodyHtml: `
        <div style="text-align:center;padding:8px 0;">
          <div class="bold" style="font-size:24px;color:var(--primary);">${fmtMoney(record.grandTotal, true)}</div>
          <div class="muted mt-8">${esc(savedParty?.name || '')} • ${fmtDate(record.date)}</div>
          <div class="small mt-8">${t('जमा:', 'Paid:')} <strong>${fmtMoney(record.paidAmount, true)}</strong> • ${t('बाकी:', 'Due:')} <strong class="text-danger">${fmtMoney(record.dueAmount, true)}</strong></div>
        </div>
      `,
      footerHtml: `
        <button class="btn" type="button" id="mPrintNow">🖨️ ${t('प्रिंट / PDF', 'Print / PDF')}</button>
        <button class="btn btn-whatsapp" type="button" id="mWaNow">📲 WhatsApp</button>
        <button class="btn btn-primary" type="button" id="mNextNew">+ ${t('अगला बिल', 'New Bill')}</button>
      `,
      onOpen: () => {
        $('#mPrintNow').onclick = () => { closeModal(); openInvoicePreview(savedId); };
        $('#mWaNow').onclick = () => openWhatsApp(savedParty?.phone || '', buildInvoiceWhatsAppText(state, record));
        $('#mNextNew').onclick = () => { closeModal(); render(); };
      }
    });
    render();
  }

  // ============================================================
  // 3. RECEIPT (F6) / PAYMENT (F5)
  // ============================================================
  function renderCashVoucherEntry(main) {
    if (!draftVoucher || draftVoucher.type !== currentView) draftVoucher = newCashVoucherDraft(currentView);
    const v = draftVoucher;
    const isRec = v.type === 'receipt';
    const pBal = computePartyBalances(state);

    const recentCash = state.vouchers
      .filter((x) => x.type === v.type)
      .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || 0) - (a.createdAt || 0))
      .slice(0, 8);

    main.innerHTML = `
      ${demoBannerHtml()}
      <div class="page-header">
        <div>
          <h1 class="page-title">${isRec ? '💰 ' + t('रसीद वाउचर (Receipt — F6)', 'Receipt Voucher (F6)') : '💸 ' + t('भुगतान वाउचर (Payment — F5)', 'Payment Voucher (F5)')}</h1>
          <div class="page-sub">${isRec ? t('ग्राहक से प्राप्त नकद / UPI / बैंक राशि चढ़ाएं', 'Record money received from customer') : t('सप्लायर को किया गया भुगतान दर्ज करें', 'Record money paid to supplier')}</div>
        </div>
      </div>

      <div class="split-grid">
        <div class="card">
          <div class="voucher-banner ${v.type}">
            <strong>${isRec ? t('RECEIPT (पैसा मिला)', 'RECEIPT') : t('PAYMENT (पैसा दिया)', 'PAYMENT')}</strong>
            <span class="mono">${esc(v.no)}</span>
          </div>
          <div class="card-body">
            <div class="grid-2">
              <div class="field"><label>${t('वाउचर नंबर', 'Voucher No')}</label><input class="input mono" id="cvNo" value="${esc(v.no)}" ${isReadOnly() ? 'disabled' : ''} /></div>
              <div class="field"><label>${t('तारीख', 'Date')}</label><input class="input" type="date" id="cvDate" value="${esc(v.date)}" ${isReadOnly() ? 'disabled' : ''} /></div>
            </div>
            <div class="field mt-12">
              <label>${isRec ? t('किस पार्टी से मिला?', 'Received From') : t('किस पार्टी को दिया?', 'Paid To')}</label>
              <select class="select" id="cvParty" ${isReadOnly() ? 'disabled' : ''}>
                ${state.parties.map((p) => {
                  const bal = pBal[p.id]?.balance || 0;
                  return `<option value="${esc(p.id)}" ${p.id === v.partyId ? 'selected' : ''}>${esc(p.name)} — ${t('बाकी:', 'Bal:')} ${fmtMoney(bal)}</option>`;
                }).join('')}
              </select>
            </div>
            <div class="grid-2 mt-12">
              <div class="field">
                <label>${t('राशि (₹)', 'Amount (₹)')}</label>
                <input class="input input-num" type="number" step="any" min="0" id="cvAmt" value="${esc(v.amount ?? '')}" placeholder="0" ${isReadOnly() ? 'disabled' : ''} />
              </div>
              <div class="field">
                <label>${t('माध्यम (Mode)', 'Mode')}</label>
                <select class="select" id="cvMode" ${isReadOnly() ? 'disabled' : ''}>
                  <option value="cash" ${v.payMode === 'cash' ? 'selected' : ''}>${t('नकद (Cash)', 'Cash')}</option>
                  <option value="upi" ${v.payMode === 'upi' ? 'selected' : ''}>UPI / PhonePe / GPay</option>
                  <option value="bank" ${v.payMode === 'bank' ? 'selected' : ''}>${t('बैंक / NEFT / चेक', 'Bank / Cheque')}</option>
                </select>
              </div>
            </div>
            <div class="field mt-12">
              <label>${t('विवरण (Note)', 'Note')}</label>
              <input class="input" id="cvNote" value="${esc(v.note || '')}" placeholder="${t('जैसे: पिछला बकाया, UPI रेफ नं...', 'e.g. old dues, UPI ref')}" ${isReadOnly() ? 'disabled' : ''} />
            </div>
            <div class="row mt-12" style="justify-content:flex-end;">
              ${!isReadOnly() ? `<button class="btn btn-primary" type="button" id="btnSaveCashV">💾 ${editingVoucherId ? t('अपडेट करें', 'Update') : t('एंट्री सेव करें', 'Save Entry')}</button>` : ''}
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-header"><h2 class="card-title">${isRec ? t('हाल की रसीदें', 'Recent Receipts') : t('हाल के भुगतान', 'Recent Payments')}</h2></div>
          <div class="table-wrap">
            ${recentCash.length === 0
              ? `<div class="empty-state">${t('कोई एंट्री नहीं मिली', 'No entries yet')}</div>`
              : `<table class="tbl"><thead><tr><th>${t('तारीख', 'Date')}</th><th>${t('पार्टी', 'Party')}</th><th class="r">${t('राशि', 'Amount')}</th><th></th></tr></thead><tbody>
                ${recentCash.map((r) => {
                  const pt = state.parties.find((p) => p.id === r.partyId);
                  return `<tr>
                    <td class="num">${fmtDate(r.date)}<div class="mono small muted">${esc(r.no)}</div></td>
                    <td><strong>${esc(pt?.name || '-')}</strong><div class="small muted">${payModeLabel(r.payMode, state.shop.lang)}</div></td>
                    <td class="r num bold">${fmtMoney(r.grandTotal || r.amount)}</td>
                    <td class="r">${!isReadOnly() ? `<button class="btn btn-xs btn-danger" data-del-v="${r.id}">🗑️</button>` : ''}</td>
                  </tr>`;
                }).join('')}
              </tbody></table>`
            }
          </div>
        </div>
      </div>
    `;

    bindBannerActions();
    bindVoucherRowActions(main);
    $('#btnSaveCashV')?.addEventListener('click', () => {
      const amt = Number($('#cvAmt').value) || 0;
      if (amt <= 0) return toast(t('सही राशि (Amount) भरें', 'Enter a valid amount'), 'warn');
      const rec = {
        id: editingVoucherId || UID('v'),
        type: v.type,
        no: $('#cvNo').value.trim() || nextVoucherNo(state, v.type),
        date: $('#cvDate').value || TODAY(),
        partyId: $('#cvParty').value,
        payMode: $('#cvMode').value,
        amount: round2(amt),
        grandTotal: round2(amt),
        paidAmount: round2(amt),
        dueAmount: 0,
        note: $('#cvNote').value.trim(),
        createdAt: Date.now()
      };
      if (editingVoucherId) {
        const idx = state.vouchers.findIndex((x) => x.id === editingVoucherId);
        if (idx >= 0) state.vouchers[idx] = rec;
      } else {
        state.vouchers.push(rec);
        state.counters[v.type] = (Number(state.counters[v.type]) || 0) + 1;
      }
      saveState(state);
      toast(t(`✅ ${rec.no} (${fmtMoney(amt)}) सेव हुआ!`, `Saved ${rec.no}!`));
      editingVoucherId = null;
      draftVoucher = newCashVoucherDraft(v.type);
      renderCashVoucherEntry(main);
    });
  }

  // ============================================================
  // 4. DAY BOOK (डे-बुक)
  // ============================================================
  function renderDayBook(main) {
    const today = TODAY();
    const monthStart = today.slice(0, 8) + '01';
    const q = (filters.daybookSearch || '').toLowerCase();

    const list = state.vouchers
      .filter((v) => {
        if (filters.daybookType !== 'all' && v.type !== filters.daybookType) return false;
        if (filters.daybookMode !== 'all' && v.payMode !== filters.daybookMode) return false;
        if (filters.daybookRange === 'today' && v.date !== today) return false;
        if (filters.daybookRange === 'yesterday' && v.date !== DAYS_AGO(1)) return false;
        if (filters.daybookRange === 'month' && v.date < monthStart) return false;
        if (filters.daybookRange === 'custom') {
          if (filters.daybookFrom && v.date < filters.daybookFrom) return false;
          if (filters.daybookTo && v.date > filters.daybookTo) return false;
        }
        if (q) {
          const pName = (state.parties.find((p) => p.id === v.partyId)?.name || '').toLowerCase();
          const itemsStr = (v.lines || []).map((l) => l.name).join(' ').toLowerCase();
          if (!`${v.no} ${pName} ${v.note || ''} ${itemsStr}`.toLowerCase().includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || 0) - (a.createdAt || 0));

    const sumSale = list.filter((v) => v.type === 'sale').reduce((s, v) => s + (v.grandTotal || 0), 0);
    const sumPur = list.filter((v) => v.type === 'purchase').reduce((s, v) => s + (v.grandTotal || 0), 0);
    const sumRec = list.filter((v) => v.type === 'receipt').reduce((s, v) => s + (v.grandTotal || v.amount || 0), 0);
    const sumPay = list.filter((v) => v.type === 'payment').reduce((s, v) => s + (v.grandTotal || v.amount || 0), 0);

    main.innerHTML = `
      ${demoBannerHtml()}
      <div class="page-header">
        <div>
          <h1 class="page-title">📒 ${t('डे-बुक (Day Book)', 'Day Book')}</h1>
          <div class="page-sub">${list.length} ${t('वाउचर दिख रहे हैं', 'vouchers shown')}</div>
        </div>
        <div class="header-actions">
          <button class="btn btn-sm" type="button" id="btnExportDayCsv">📥 ${t('Excel CSV डाउनलोड', 'Export CSV')}</button>
          <button class="btn btn-sale btn-sm" type="button" data-nav="sale">+ ${t('नई सेल', 'Sale')}</button>
          <button class="btn btn-purchase btn-sm" type="button" data-nav="purchase">+ ${t('परचेज', 'Purchase')}</button>
        </div>
      </div>

      <div class="kpi-grid">
        <div class="kpi-card"><div class="kpi-label">${t('कुल बिक्री (Sale)', 'Total Sales')}</div><div class="kpi-val sale">${fmtMoney(sumSale)}</div></div>
        <div class="kpi-card"><div class="kpi-label">${t('कुल खरीद (Purchase)', 'Total Purchase')}</div><div class="kpi-val purchase">${fmtMoney(sumPur)}</div></div>
        <div class="kpi-card"><div class="kpi-label">${t('कुल रसीद (Receipt)', 'Total Receipts')}</div><div class="kpi-val primary">${fmtMoney(sumRec)}</div></div>
        <div class="kpi-card"><div class="kpi-label">${t('कुल भुगतान (Payment)', 'Total Payments')}</div><div class="kpi-val warn">${fmtMoney(sumPay)}</div></div>
      </div>

      <div class="card">
        <div class="filter-bar">
          <select class="select" id="dbRange">
            <option value="all" ${filters.daybookRange === 'all' ? 'selected' : ''}>${t('सभी तारीखें', 'All Dates')}</option>
            <option value="today" ${filters.daybookRange === 'today' ? 'selected' : ''}>${t('आज (Today)', 'Today')}</option>
            <option value="yesterday" ${filters.daybookRange === 'yesterday' ? 'selected' : ''}>${t('कल (Yesterday)', 'Yesterday')}</option>
            <option value="month" ${filters.daybookRange === 'month' ? 'selected' : ''}>${t('इस महीने', 'This Month')}</option>
            <option value="custom" ${filters.daybookRange === 'custom' ? 'selected' : ''}>${t('तारीख चुनें', 'Custom Range')}</option>
          </select>
          ${filters.daybookRange === 'custom' ? `
            <input class="input" type="date" id="dbFrom" value="${esc(filters.daybookFrom)}" />
            <input class="input" type="date" id="dbTo" value="${esc(filters.daybookTo)}" />
          ` : ''}
          <select class="select" id="dbType">
            <option value="all" ${filters.daybookType === 'all' ? 'selected' : ''}>${t('सभी प्रकार', 'All Types')}</option>
            <option value="sale" ${filters.daybookType === 'sale' ? 'selected' : ''}>${t('सेल (Sale)', 'Sale')}</option>
            <option value="purchase" ${filters.daybookType === 'purchase' ? 'selected' : ''}>${t('परचेज (Purchase)', 'Purchase')}</option>
            <option value="receipt" ${filters.daybookType === 'receipt' ? 'selected' : ''}>${t('रसीद (Receipt)', 'Receipt')}</option>
            <option value="payment" ${filters.daybookType === 'payment' ? 'selected' : ''}>${t('भुगतान (Payment)', 'Payment')}</option>
          </select>
          <select class="select" id="dbMode">
            <option value="all" ${filters.daybookMode === 'all' ? 'selected' : ''}>${t('सभी माध्यम', 'All Modes')}</option>
            <option value="cash" ${filters.daybookMode === 'cash' ? 'selected' : ''}>Cash</option>
            <option value="upi" ${filters.daybookMode === 'upi' ? 'selected' : ''}>UPI</option>
            <option value="bank" ${filters.daybookMode === 'bank' ? 'selected' : ''}>Bank</option>
            <option value="credit" ${filters.daybookMode === 'credit' ? 'selected' : ''}>Credit</option>
          </select>
          <input class="input filter-search" id="dbSearch" placeholder="${t('बिल नं, पार्टी या आइटम खोजें...', 'Search bill no, party, item...')}" value="${esc(filters.daybookSearch)}" />
        </div>
        <div class="table-wrap">
          ${list.length === 0
            ? `<div class="empty-state"><div class="big-ico">🔍</div>${t('इस फ़िल्टर में कोई वाउचर नहीं मिला', 'No matching vouchers found')}</div>`
            : `<table class="tbl">
                <thead><tr>
                  <th>${t('तारीख', 'Date')}</th>
                  <th>${t('प्रकार', 'Type')}</th>
                  <th>${t('नंबर', 'No')}</th>
                  <th>${t('पार्टी', 'Party')}</th>
                  <th class="r">${t('राशि', 'Amount')}</th>
                  <th class="r">${t('कार्रवाई', 'Actions')}</th>
                </tr></thead>
                <tbody>${list.map(renderVoucherRowHtml).join('')}</tbody>
              </table>`
          }
        </div>
      </div>
    `;

    bindBannerActions();
    bindVoucherRowActions(main);
    $('#dbRange').addEventListener('change', (e) => { filters.daybookRange = e.target.value; renderDayBook(main); });
    $('#dbFrom')?.addEventListener('change', (e) => { filters.daybookFrom = e.target.value; renderDayBook(main); });
    $('#dbTo')?.addEventListener('change', (e) => { filters.daybookTo = e.target.value; renderDayBook(main); });
    $('#dbType').addEventListener('change', (e) => { filters.daybookType = e.target.value; renderDayBook(main); });
    $('#dbMode').addEventListener('change', (e) => { filters.daybookMode = e.target.value; renderDayBook(main); });
    $('#dbSearch').addEventListener('input', (e) => { filters.daybookSearch = e.target.value; renderDayBook(main); $('#dbSearch')?.focus(); });
    $('#btnExportDayCsv').addEventListener('click', () => {
      const csv = toCsv(
        ['Date', 'Type', 'VoucherNo', 'Party', 'Mode', 'Taxable', 'GST', 'GrandTotal', 'Paid', 'Due', 'Note'],
        list.map((v) => [
          v.date, v.type, v.no,
          state.parties.find((p) => p.id === v.partyId)?.name || '',
          v.payMode, v.taxableTotal || v.amount || 0, v.taxTotal || 0,
          v.grandTotal || v.amount || 0, v.paidAmount || 0, v.dueAmount || 0, v.note || ''
        ])
      );
      downloadFile(`vyaparbook-daybook-${TODAY()}.csv`, '\uFEFF' + csv, 'text/csv;charset=utf-8');
      toast(t('CSV डाउनलोड हो गया!', 'CSV exported!'));
    });
  }

  // ============================================================
  // 5. STOCK / INVENTORY (स्टॉक / आइटम)
  // ============================================================
  function renderStock(main) {
    const stockMap = computeStockMap(state);
    const q = (filters.stockSearch || '').toLowerCase();
    const list = state.items.filter((it) => {
      const qty = stockMap[it.id] || 0;
      if (filters.stockFilter === 'low' && qty > (it.minStock || 0)) return false;
      if (filters.stockFilter === 'out' && qty > 0) return false;
      if (q && !`${it.name} ${it.code || ''} ${it.category || ''} ${it.hsn || ''}`.toLowerCase().includes(q)) return false;
      return true;
    });

    const totalCostVal = state.items.reduce((s, it) => s + Math.max(0, stockMap[it.id] || 0) * (Number(it.purchaseRate) || 0), 0);
    const totalSaleVal = state.items.reduce((s, it) => s + Math.max(0, stockMap[it.id] || 0) * (Number(it.saleRate) || 0), 0);
    const lowCount = state.items.filter((it) => (stockMap[it.id] || 0) <= (it.minStock || 0)).length;

    main.innerHTML = `
      ${demoBannerHtml()}
      <div class="page-header">
        <div>
          <h1 class="page-title">📦 ${t('स्टॉक व आइटम लिस्ट', 'Stock / Items')}</h1>
          <div class="page-sub">${state.items.length} ${t('कुल आइटम', 'total items')} • ${lowCount} ${t('कम स्टॉक', 'low stock')}</div>
        </div>
        <div class="header-actions">
          <button class="btn btn-sm" type="button" id="btnExportStockCsv">📥 CSV</button>
          ${!isReadOnly() ? `<button class="btn btn-primary btn-sm" type="button" id="btnAddItem">+ ${t('नया आइटम जोड़ें', 'Add Item')}</button>` : ''}
        </div>
      </div>

      <div class="kpi-grid">
        <div class="kpi-card"><div class="kpi-label">${t('कुल आइटम (SKUs)', 'Total Items')}</div><div class="kpi-val">${state.items.length}</div></div>
        <div class="kpi-card"><div class="kpi-label">${t('स्टॉक कीमत (खरीद दर पर)', 'Stock Value (Cost)')}</div><div class="kpi-val purchase">${fmtMoney(totalCostVal)}</div></div>
        <div class="kpi-card"><div class="kpi-label">${t('स्टॉक कीमत (बिक्री दर पर)', 'Stock Value (Sale)')}</div><div class="kpi-val sale">${fmtMoney(totalSaleVal)}</div></div>
        <div class="kpi-card"><div class="kpi-label">${t('कम स्टॉक अलर्ट', 'Low Stock Items')}</div><div class="kpi-val danger">${lowCount}</div></div>
      </div>

      <div class="card">
        <div class="filter-bar">
          <select class="select" id="stkFilter">
            <option value="all" ${filters.stockFilter === 'all' ? 'selected' : ''}>${t('सभी आइटम', 'All Items')}</option>
            <option value="low" ${filters.stockFilter === 'low' ? 'selected' : ''}>${t('कम स्टॉक वाले', 'Low Stock')}</option>
            <option value="out" ${filters.stockFilter === 'out' ? 'selected' : ''}>${t('खत्म (0 स्टॉक)', 'Out of Stock')}</option>
          </select>
          <input class="input filter-search" id="stkSearch" placeholder="${t('आइटम नाम, कोड या HSN खोजें...', 'Search item, code, HSN...')}" value="${esc(filters.stockSearch)}" />
        </div>
        <div class="table-wrap">
          ${list.length === 0
            ? `<div class="empty-state"><div class="big-ico">📦</div>${t('कोई आइटम नहीं मिला। "+ नया आइटम जोड़ें" दबाएं।', 'No items found.')}</div>`
            : `<table class="tbl">
                <thead><tr>
                  <th>${t('आइटम नाम', 'Item')}</th>
                  <th>${t('श्रेणी / HSN', 'Cat / HSN')}</th>
                  <th class="r">${t('खरीद रेट', 'Buy')}</th>
                  <th class="r">${t('सेल रेट', 'Sell')}</th>
                  <th class="r">GST</th>
                  <th class="r">${t('स्टॉक', 'Stock')}</th>
                  <th class="r">${t('मूल्य', 'Value')}</th>
                  <th class="r">${t('कार्रवाई', 'Actions')}</th>
                </tr></thead>
                <tbody>
                  ${list.map((it) => {
                    const qty = stockMap[it.id] || 0;
                    const isLow = qty <= (it.minStock || 0);
                    return `<tr>
                      <td><strong>${esc(it.name)}</strong>${it.code ? `<div class="mono small muted">${esc(it.code)}</div>` : ''}</td>
                      <td class="small muted">${esc(it.category || '-')}${it.hsn ? `<div>HSN: ${esc(it.hsn)}</div>` : ''}</td>
                      <td class="r num">${fmtMoney(it.purchaseRate)}</td>
                      <td class="r num bold text-sale">${fmtMoney(it.saleRate)}</td>
                      <td class="r num">${it.gstRate || 0}%</td>
                      <td class="r"><span class="badge ${qty <= 0 ? 'badge-danger' : isLow ? 'badge-warn' : 'badge-sale'} num">${qty} ${esc(it.unit)}</span></td>
                      <td class="r num">${fmtMoney(Math.max(0, qty) * (it.purchaseRate || 0))}</td>
                      <td class="r" style="white-space:nowrap;">
                        ${!isReadOnly() ? `<button class="btn btn-xs" data-adj-it="${it.id}" title="Adjust Stock">±</button>` : ''}
                        ${!isReadOnly() ? `<button class="btn btn-xs" data-edit-it="${it.id}" title="Edit">✏️</button>` : ''}
                        ${!isReadOnly() ? `<button class="btn btn-xs btn-danger" data-del-it="${it.id}" title="Delete">🗑️</button>` : ''}
                      </td>
                    </tr>`;
                  }).join('')}
                </tbody>
              </table>`
          }
        </div>
      </div>
    `;

    bindBannerActions();
    $('#btnAddItem')?.addEventListener('click', () => openItemModal(null));
    $('#stkFilter').addEventListener('change', (e) => { filters.stockFilter = e.target.value; renderStock(main); });
    $('#stkSearch').addEventListener('input', (e) => { filters.stockSearch = e.target.value; renderStock(main); $('#stkSearch')?.focus(); });
    $$('[data-edit-it]', main).forEach((b) => b.addEventListener('click', () => openItemModal(b.dataset.editIt)));
    $$('[data-adj-it]', main).forEach((b) => b.addEventListener('click', () => openStockAdjustModal(b.dataset.adjIt)));
    $$('[data-del-it]', main).forEach((b) => b.addEventListener('click', () => {
      const it = state.items.find((x) => x.id === b.dataset.delIt);
      if (it && confirm(t(`आइटम "${it.name}" हटाएं?`, `Delete item "${it.name}"?`))) {
        state.items = state.items.filter((x) => x.id !== it.id);
        saveState(state);
        toast(t('आइटम हटाया गया', 'Item deleted'));
        renderStock(main);
      }
    }));
    $('#btnExportStockCsv').addEventListener('click', () => {
      const csv = toCsv(
        ['Name', 'Code', 'Category', 'HSN', 'Unit', 'PurchaseRate', 'SaleRate', 'GSTRate', 'CurrentStock', 'MinStock'],
        state.items.map((it) => [it.name, it.code, it.category, it.hsn, it.unit, it.purchaseRate, it.saleRate, it.gstRate, stockMap[it.id] || 0, it.minStock])
      );
      downloadFile(`vyaparbook-stock-${TODAY()}.csv`, '\uFEFF' + csv, 'text/csv;charset=utf-8');
      toast(t('स्टॉक CSV डाउनलोड हो गया!', 'Stock CSV exported!'));
    });
  }

  function openItemModal(editId) {
    const it = editId ? state.items.find((x) => x.id === editId) : {
      name: '', code: '', category: '', hsn: '', unit: 'Pcs', purchaseRate: '', saleRate: '', gstRate: 0, openingStock: 0, minStock: 5
    };
    openModal({
      title: editId ? t('आइटम संपादित करें', 'Edit Item') : t('नया आइटम जोड़ें', 'Add New Item'),
      bodyHtml: `
        <div class="grid-2">
          <div class="field" style="grid-column:1/-1;"><label>${t('आइटम का नाम *', 'Item Name *')}</label><input class="input" id="itName" value="${esc(it.name)}" /></div>
          <div class="field"><label>${t('कोड / SKU', 'Code / SKU')}</label><input class="input" id="itCode" value="${esc(it.code || '')}" /></div>
          <div class="field"><label>${t('श्रेणी (Category)', 'Category')}</label><input class="input" id="itCat" value="${esc(it.category || '')}" placeholder="किराना / हार्डवेयर" /></div>
          <div class="field"><label>${t('HSN कोड', 'HSN Code')}</label><input class="input" id="itHsn" value="${esc(it.hsn || '')}" /></div>
          <div class="field"><label>${t('इकाई (Unit)', 'Unit')}</label>
            <select class="select" id="itUnit">
              ${['Pcs', 'Kg', 'Gm', 'Ltr', 'Ml', 'Bag', 'Box', 'Pkt', 'Tin', 'Mtr', 'Dozen', 'Set', 'Pair'].map((u) => `<option value="${u}" ${it.unit === u ? 'selected' : ''}>${u}</option>`).join('')}
            </select>
          </div>
          <div class="field"><label>${t('खरीद रेट (₹)', 'Purchase Rate (₹)')}</label><input class="input input-num" type="number" step="any" id="itBuy" value="${esc(it.purchaseRate)}" /></div>
          <div class="field"><label>${t('बिक्री रेट (₹)', 'Sale Rate (₹)')}</label><input class="input input-num" type="number" step="any" id="itSell" value="${esc(it.saleRate)}" /></div>
          <div class="field"><label>${t('GST दर (%)', 'GST Rate (%)')}</label>
            <select class="select" id="itGst">${[0, 5, 12, 18, 28].map((r) => `<option value="${r}" ${Number(it.gstRate) === r ? 'selected' : ''}>${r}%</option>`).join('')}</select>
          </div>
          <div class="field"><label>${t('शुरुआती स्टॉक (Opening)', 'Opening Stock')}</label><input class="input input-num" type="number" step="any" id="itOpen" value="${esc(it.openingStock)}" /></div>
          <div class="field"><label>${t('कम स्टॉक अलर्ट (Min Qty)', 'Low Stock Alert')}</label><input class="input input-num" type="number" step="any" id="itMin" value="${esc(it.minStock)}" /></div>
        </div>
      `,
      footerHtml: `
        <button class="btn" type="button" onclick="document.getElementById('modalBackdrop').classList.remove('open')">${t('रद्द करें', 'Cancel')}</button>
        <button class="btn btn-primary" type="button" id="mSaveItem">💾 ${t('सेव करें', 'Save')}</button>
      `,
      onOpen: () => {
        $('#mSaveItem').onclick = () => {
          const name = $('#itName').value.trim();
          if (!name) return toast(t('आइटम का नाम लिखें', 'Enter item name'), 'warn');
          const rec = {
            id: editId || UID('itm'),
            name,
            code: $('#itCode').value.trim(),
            category: $('#itCat').value.trim(),
            hsn: $('#itHsn').value.trim(),
            unit: $('#itUnit').value,
            purchaseRate: Number($('#itBuy').value) || 0,
            saleRate: Number($('#itSell').value) || 0,
            gstRate: Number($('#itGst').value) || 0,
            openingStock: Number($('#itOpen').value) || 0,
            minStock: Number($('#itMin').value) || 0
          };
          if (editId) {
            const idx = state.items.findIndex((x) => x.id === editId);
            if (idx >= 0) state.items[idx] = rec;
          } else {
            state.items.push(rec);
          }
          saveState(state);
          closeModal();
          toast(t('✅ आइटम सेव हुआ!', 'Item saved!'));
          render();
        };
      }
    });
  }

  function openStockAdjustModal(itemId) {
    const it = state.items.find((x) => x.id === itemId);
    if (!it) return;
    const cur = computeStockMap(state)[itemId] || 0;
    openModal({
      title: `± ${t('स्टॉक सुधार:', 'Adjust Stock:')} ${it.name}`,
      bodyHtml: `
        <div class="mb-12">${t('वर्तमान स्टॉक:', 'Current Stock:')} <strong>${cur} ${esc(it.unit)}</strong></div>
        <div class="grid-2">
          <div class="field"><label>${t('प्रकार', 'Action')}</label>
            <select class="select" id="adjType">
              <option value="add">+ ${t('स्टॉक जोड़ें (Add)', 'Add Stock')}</option>
              <option value="sub">− ${t('स्टॉक घटाएं / खराब (Reduce)', 'Reduce / Damage')}</option>
            </select>
          </div>
          <div class="field"><label>${t('मात्रा (Qty)', 'Qty')}</label><input class="input input-num" type="number" step="any" min="0" id="adjQty" value="1" /></div>
        </div>
        <div class="field mt-12"><label>${t('कारण', 'Reason')}</label><input class="input" id="adjNote" placeholder="${t('जैसे: टूट-फूट, फिजिकल मिलान...', 'e.g. physical count, damaged')}" /></div>
      `,
      footerHtml: `<button class="btn btn-primary" type="button" id="mSaveAdj">${t('अपडेट करें', 'Update Stock')}</button>`,
      onOpen: () => {
        $('#mSaveAdj').onclick = () => {
          const qty = Number($('#adjQty').value) || 0;
          if (qty <= 0) return;
          const signed = $('#adjType').value === 'sub' ? -qty : qty;
          state.adjustments.push({ id: UID('adj'), itemId, qty: signed, date: TODAY(), note: $('#adjNote').value.trim() });
          saveState(state);
          closeModal();
          toast(t('स्टॉक अपडेट हो गया!', 'Stock updated!'));
          renderStock($('#mainView'));
        };
      }
    });
  }

  // ============================================================
  // 6. PARTY LEDGERS (पार्टी खाता / लेजर)
  // ============================================================
  function renderParties(main) {
    const pBal = computePartyBalances(state);
    const q = (filters.partySearch || '').toLowerCase();
    const list = state.parties.filter((p) => {
      if (filters.partyTab !== 'all' && p.type !== filters.partyTab) return false;
      if (q && !`${p.name} ${p.phone || ''} ${p.address || ''}`.toLowerCase().includes(q)) return false;
      return true;
    });

    const totalRec = state.parties.filter((p) => p.type === 'customer' && (pBal[p.id]?.balance || 0) > 0).reduce((s, p) => s + pBal[p.id].balance, 0);
    const totalPay = state.parties.filter((p) => p.type === 'supplier' && (pBal[p.id]?.balance || 0) > 0).reduce((s, p) => s + pBal[p.id].balance, 0);

    main.innerHTML = `
      ${demoBannerHtml()}
      <div class="page-header">
        <div>
          <h1 class="page-title">👥 ${t('पार्टी खाता / लेजर', 'Party Ledgers')}</h1>
          <div class="page-sub">${t('लेना बाकी:', 'Receivable:')} <strong class="text-warn">${fmtMoney(totalRec)}</strong> • ${t('देना बाकी:', 'Payable:')} <strong class="text-danger">${fmtMoney(totalPay)}</strong></div>
        </div>
        <div class="header-actions">
          ${!isReadOnly() ? `<button class="btn btn-primary btn-sm" type="button" id="btnAddParty">+ ${t('नई पार्टी जोड़ें', 'Add Party')}</button>` : ''}
        </div>
      </div>

      <div class="card">
        <div class="tabs">
          <button class="tab-btn ${filters.partyTab === 'customer' ? 'active' : ''}" data-ptab="customer">📥 ${t('ग्राहक (लेना है)', 'Customers (Debtors)')}</button>
          <button class="tab-btn ${filters.partyTab === 'supplier' ? 'active' : ''}" data-ptab="supplier">📤 ${t('सप्लायर (देना है)', 'Suppliers (Creditors)')}</button>
          <button class="tab-btn ${filters.partyTab === 'all' ? 'active' : ''}" data-ptab="all">${t('सभी पार्टियाँ', 'All')}</button>
        </div>
        <div class="filter-bar">
          <input class="input filter-search" id="ptySearch" placeholder="${t('पार्टी का नाम या मोबाइल खोजें...', 'Search name or phone...')}" value="${esc(filters.partySearch)}" />
        </div>
        <div class="table-wrap">
          ${list.length === 0
            ? `<div class="empty-state">${t('कोई पार्टी नहीं मिली', 'No parties found')}</div>`
            : `<table class="tbl">
                <thead><tr>
                  <th>${t('पार्टी नाम', 'Party')}</th>
                  <th>${t('मोबाइल / पता', 'Phone / Address')}</th>
                  <th class="r">${t('कुल बिल', 'Billed')}</th>
                  <th class="r">${t('भुगतान', 'Paid')}</th>
                  <th class="r">${t('बाकी (Balance)', 'Balance')}</th>
                  <th class="r">${t('कार्रवाई', 'Actions')}</th>
                </tr></thead>
                <tbody>
                  ${list.map((p) => {
                    const b = pBal[p.id] || { billed: 0, paid: 0, balance: 0 };
                    const isCust = p.type === 'customer';
                    return `<tr>
                      <td><strong>${esc(p.name)}</strong><div class="small muted">${isCust ? t('ग्राहक', 'Customer') : t('सप्लायर', 'Supplier')}${p.gstin ? ` • ${esc(p.gstin)}` : ''}</div></td>
                      <td class="small muted">${esc(p.phone || '-')}<div>${esc(p.address || '')}</div></td>
                      <td class="r num">${fmtMoney(b.billed)}</td>
                      <td class="r num">${fmtMoney(b.paid)}</td>
                      <td class="r num bold ${b.balance > 0 ? (isCust ? 'text-warn' : 'text-danger') : 'text-sale'}">${fmtMoney(Math.abs(b.balance))} <span class="small">${b.balance > 0 ? (isCust ? 'Dr' : 'Cr') : (b.balance < 0 ? (isCust ? 'Cr' : 'Dr') : '')}</span></td>
                      <td class="r" style="white-space:nowrap;">
                        <button class="btn btn-xs" data-ledger="${p.id}">📋 ${t('खाता', 'Ledger')}</button>
                        ${b.balance > 0 && p.phone ? `<button class="btn btn-xs btn-whatsapp" data-remind="${p.id}" title="Payment Reminder">📲</button>` : ''}
                        ${!isReadOnly() && p.id !== 'pty_cash' ? `<button class="btn btn-xs" data-edit-p="${p.id}">✏️</button>` : ''}
                      </td>
                    </tr>`;
                  }).join('')}
                </tbody>
              </table>`
          }
        </div>
      </div>
    `;

    bindBannerActions();
    $$('[data-ptab]', main).forEach((b) => b.addEventListener('click', () => { filters.partyTab = b.dataset.ptab; renderParties(main); }));
    $('#ptySearch').addEventListener('input', (e) => { filters.partySearch = e.target.value; renderParties(main); $('#ptySearch')?.focus(); });
    $('#btnAddParty')?.addEventListener('click', () => openPartyModal(null, filters.partyTab === 'supplier' ? 'supplier' : 'customer'));
    $$('[data-edit-p]', main).forEach((b) => b.addEventListener('click', () => openPartyModal(b.dataset.editP)));
    $$('[data-ledger]', main).forEach((b) => b.addEventListener('click', () => openLedgerModal(b.dataset.ledger)));
    $$('[data-remind]', main).forEach((b) => b.addEventListener('click', () => {
      const p = state.parties.find((x) => x.id === b.dataset.remind);
      const bal = pBal[p.id]?.balance || 0;
      const msg = `नमस्ते *${p.name}* जी,\n\n*${state.shop.name}* के खाते अनुसार आपका बकाया *${fmtMoney(bal)}* है। कृपया सुविधा अनुसार भुगतान करने का कष्ट करें।\n${state.shop.upiId ? `\nUPI ID: ${state.shop.upiId}` : ''}\nधन्यवाद! 🙏`;
      openWhatsApp(p.phone, msg);
    }));
  }

  function openPartyModal(editId, defaultType = 'customer', onSaved) {
    const p = editId ? state.parties.find((x) => x.id === editId) : {
      name: '', type: defaultType, phone: '', address: '', gstin: '', openingBalance: 0
    };
    openModal({
      title: editId ? t('पार्टी संपादित करें', 'Edit Party') : t('नई पार्टी जोड़ें', 'Add New Party'),
      bodyHtml: `
        <div class="grid-2">
          <div class="field" style="grid-column:1/-1;"><label>${t('पार्टी / ग्राहक का नाम *', 'Party Name *')}</label><input class="input" id="ptName" value="${esc(p.name)}" /></div>
          <div class="field"><label>${t('प्रकार', 'Type')}</label>
            <select class="select" id="ptType">
              <option value="customer" ${p.type === 'customer' ? 'selected' : ''}>${t('ग्राहक (Customer)', 'Customer')}</option>
              <option value="supplier" ${p.type === 'supplier' ? 'selected' : ''}>${t('सप्लायर (Supplier)', 'Supplier')}</option>
            </select>
          </div>
          <div class="field"><label>${t('मोबाइल नंबर', 'Mobile')}</label><input class="input" id="ptPhone" value="${esc(p.phone || '')}" placeholder="10 digit" /></div>
          <div class="field"><label>${t('GSTIN (वैकल्पिक)', 'GSTIN (Optional)')}</label><input class="input mono" id="ptGstin" value="${esc(p.gstin || '')}" /></div>
          <div class="field"><label>${t('पिछला बाकी (Opening ₹)', 'Opening Balance (₹)')}</label><input class="input input-num" type="number" step="any" id="ptOpen" value="${esc(p.openingBalance || 0)}" /></div>
          <div class="field" style="grid-column:1/-1;"><label>${t('पता (Address)', 'Address')}</label><input class="input" id="ptAddr" value="${esc(p.address || '')}" /></div>
        </div>
      `,
      footerHtml: `
        <button class="btn" type="button" onclick="document.getElementById('modalBackdrop').classList.remove('open')">${t('रद्द करें', 'Cancel')}</button>
        <button class="btn btn-primary" type="button" id="mSaveParty">💾 ${t('सेव करें', 'Save')}</button>
      `,
      onOpen: () => {
        $('#mSaveParty').onclick = () => {
          const name = $('#ptName').value.trim();
          if (!name) return toast(t('पार्टी का नाम लिखें', 'Enter party name'), 'warn');
          const rec = {
            id: editId || UID('pty'),
            name,
            type: $('#ptType').value,
            phone: $('#ptPhone').value.trim(),
            gstin: $('#ptGstin').value.trim().toUpperCase(),
            openingBalance: Number($('#ptOpen').value) || 0,
            address: $('#ptAddr').value.trim(),
            state: state.shop.state
          };
          if (editId) {
            const idx = state.parties.findIndex((x) => x.id === editId);
            if (idx >= 0) state.parties[idx] = rec;
          } else {
            state.parties.push(rec);
          }
          saveState(state);
          closeModal();
          toast(t('✅ पार्टी सेव हुई!', 'Party saved!'));
          if (typeof onSaved === 'function') onSaved(rec);
          else render();
        };
      }
    });
  }

  function openLedgerModal(partyId) {
    const p = state.parties.find((x) => x.id === partyId);
    if (!p) return;
    const data = computePartyBalances(state)[partyId] || { balance: 0, entries: [] };
    let running = 0;
    const rowsHtml = data.entries.map((e) => {
      running += p.type === 'customer' ? (e.debit - e.credit) : (e.credit - e.debit);
      return `<tr>
        <td class="num">${fmtDate(e.date)}</td>
        <td>${esc(e.particulars)}</td>
        <td class="mono">${esc(e.no)}</td>
        <td class="r num">${e.debit ? fmtMoney(e.debit) : '-'}</td>
        <td class="r num">${e.credit ? fmtMoney(e.credit) : '-'}</td>
        <td class="r num bold">${fmtMoney(Math.abs(running))} ${running >= 0 ? (p.type === 'customer' ? 'Dr' : 'Cr') : (p.type === 'customer' ? 'Cr' : 'Dr')}</td>
      </tr>`;
    }).join('');

    openModal({
      wide: true,
      title: `📋 ${t('लेजर स्टेटमेंट:', 'Ledger:')} ${p.name}`,
      bodyHtml: `
        <div class="row-between mb-12">
          <div class="small muted">${esc(p.phone || '')} ${p.address ? '• ' + esc(p.address) : ''}</div>
          <div><strong>${t('अंतिम बाकी:', 'Closing Balance:')}</strong> <span class="bold ${data.balance > 0 ? 'text-danger' : 'text-sale'}">${fmtMoney(Math.abs(data.balance))} ${data.balance > 0 ? (p.type === 'customer' ? 'Dr' : 'Cr') : ''}</span></div>
        </div>
        <div class="table-wrap">
          <table class="tbl">
            <thead><tr><th>${t('तारीख', 'Date')}</th><th>${t('विवरण', 'Particulars')}</th><th>${t('नं.', 'Vch')}</th><th class="r">Dr (₹)</th><th class="r">Cr (₹)</th><th class="r">${t('शेष', 'Balance')}</th></tr></thead>
            <tbody>${rowsHtml || `<tr><td colspan="6" class="c muted">${t('कोई लेन-देन नहीं', 'No entries')}</td></tr>`}</tbody>
          </table>
        </div>
      `,
      footerHtml: `
        ${!isReadOnly() ? `<button class="btn btn-primary btn-sm" id="mRecNow">${p.type === 'customer' ? '💰 ' + t('रसीद जोड़ें', 'Add Receipt') : '💸 ' + t('भुगतान जोड़ें', 'Add Payment')}</button>` : ''}
        <button class="btn btn-sm" onclick="document.getElementById('modalBackdrop').classList.remove('open')">${t('बंद करें', 'Close')}</button>
      `,
      onOpen: () => {
        $('#mRecNow')?.addEventListener('click', () => {
          closeModal();
          navigate(p.type === 'customer' ? 'receipt' : 'payment', { partyId: p.id });
        });
      }
    });
  }

  // ============================================================
  // 7. CASH / BANK BOOK
  // ============================================================
  function renderCashBank(main) {
    const cb = computeCashBank(state);
    main.innerHTML = `
      ${demoBannerHtml()}
      <div class="page-header">
        <div><h1 class="page-title">🏦 ${t('कैश व बैंक बुक', 'Cash / Bank Book')}</h1><div class="page-sub">${t('नकद, UPI और बैंक में आए-गए पैसों का हिसाब', 'Track cash, UPI & bank inflows/outflows')}</div></div>
        <div class="header-actions">
          <button class="btn btn-sm" data-nav="receipt">+ ${t('रसीद (F6)', 'Receipt')}</button>
          <button class="btn btn-sm" data-nav="payment">+ ${t('भुगतान (F5)', 'Payment')}</button>
        </div>
      </div>

      <div class="kpi-grid">
        <div class="kpi-card"><div class="kpi-label">💵 ${t('गल्ले में नकद (Cash)', 'Cash in Hand')}</div><div class="kpi-val primary">${fmtMoney(cb.cashBal)}</div><div class="kpi-sub">${t('आया:', 'In:')} ${fmtMoney(cb.cashIn)} • ${t('गया:', 'Out:')} ${fmtMoney(cb.cashOut)}</div></div>
        <div class="kpi-card"><div class="kpi-label">🏦 ${t('बैंक / UPI बैलेंस', 'Bank / UPI Balance')}</div><div class="kpi-val purchase">${fmtMoney(cb.bankBal)}</div><div class="kpi-sub">${t('आया:', 'In:')} ${fmtMoney(cb.bankIn)} • ${t('गया:', 'Out:')} ${fmtMoney(cb.bankOut)}</div></div>
        <div class="kpi-card"><div class="kpi-label">💰 ${t('कुल तरल बैलेंस', 'Total Balance')}</div><div class="kpi-val sale">${fmtMoney(cb.totalBal)}</div></div>
      </div>

      <div class="card">
        <div class="card-header"><h2 class="card-title">${t('कैश / बैंक लेन-देन रजिस्टर', 'Cash & Bank Register')}</h2></div>
        <div class="table-wrap">
          <table class="tbl">
            <thead><tr><th>${t('तारीख', 'Date')}</th><th>${t('नं.', 'No')}</th><th>${t('पार्टी', 'Party')}</th><th>${t('माध्यम', 'Mode')}</th><th class="r">${t('आया (In)', 'In (₹)')}</th><th class="r">${t('गया (Out)', 'Out (₹)')}</th></tr></thead>
            <tbody>
              ${cb.rows.length === 0 ? `<tr><td colspan="6" class="c muted">${t('कोई एंट्री नहीं', 'No transactions')}</td></tr>` : cb.rows.map((r) => `
                <tr>
                  <td class="num">${fmtDate(r.date)}</td>
                  <td class="mono">${esc(r.no)}</td>
                  <td><strong>${esc(r.party)}</strong>${r.note ? `<div class="small muted">${esc(r.note)}</div>` : ''}</td>
                  <td>${payModeLabel(r.mode, state.shop.lang)}</td>
                  <td class="r num text-sale bold">${r.inAmt ? fmtMoney(r.inAmt) : '-'}</td>
                  <td class="r num text-danger bold">${r.outAmt ? fmtMoney(r.outAmt) : '-'}</td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
    bindBannerActions();
  }

  // ============================================================
  // 8. REPORTS & GST
  // ============================================================
  function renderReports(main) {
    const sales = state.vouchers.filter((v) => v.type === 'sale');
    const purchases = state.vouchers.filter((v) => v.type === 'purchase');

    const totalSale = sales.reduce((s, v) => s + (v.grandTotal || 0), 0);
    const totalPur = purchases.reduce((s, v) => s + (v.grandTotal || 0), 0);
    const outTax = sales.reduce((s, v) => s + (v.taxTotal || 0), 0);
    const outCgst = sales.reduce((s, v) => s + (v.cgstTotal || 0), 0);
    const outSgst = sales.reduce((s, v) => s + (v.sgstTotal || 0), 0);
    const outIgst = sales.reduce((s, v) => s + (v.igstTotal || 0), 0);
    const outTaxable = sales.reduce((s, v) => s + (v.taxableTotal || 0), 0);

    const inTax = purchases.reduce((s, v) => s + (v.taxTotal || 0), 0);
    const inCgst = purchases.reduce((s, v) => s + (v.cgstTotal || 0), 0);
    const inSgst = purchases.reduce((s, v) => s + (v.sgstTotal || 0), 0);
    const inIgst = purchases.reduce((s, v) => s + (v.igstTotal || 0), 0);
    const inTaxable = purchases.reduce((s, v) => s + (v.taxableTotal || 0), 0);

    // Est. COGS from purchase rate of sold items
    let estCogs = 0;
    sales.forEach((v) => {
      (v.lines || []).forEach((l) => {
        const it = state.items.find((x) => x.id === l.itemId);
        const cost = it ? (Number(it.purchaseRate) || 0) : (Number(l.rate) || 0) * 0.85;
        estCogs += cost * (Number(l.qty) || 0);
      });
    });
    const grossProfit = round2(totalSale - outTax - estCogs);
    const margin = totalSale > 0 ? round2((grossProfit / totalSale) * 100) : 0;

    // Monthly grouping
    const months = {};
    state.vouchers.forEach((v) => {
      if (v.type !== 'sale' && v.type !== 'purchase') return;
      const m = (v.date || '').slice(0, 7) || 'Other';
      if (!months[m]) months[m] = { sale: 0, purchase: 0, sCount: 0, pCount: 0 };
      if (v.type === 'sale') { months[m].sale += v.grandTotal || 0; months[m].sCount++; }
      else { months[m].purchase += v.grandTotal || 0; months[m].pCount++; }
    });

    main.innerHTML = `
      ${demoBannerHtml()}
      <div class="page-header">
        <div>
          <h1 class="page-title">📊 ${t('रिपोर्ट्स व GST सारांश', 'Reports & GST Summary')}</h1>
          <div class="page-sub">${t('लाभ-हानि, GSTR सारांश और मासिक रजिस्टर', 'Profit & Loss, GST Summary & Monthly Register')}</div>
        </div>
        <div class="header-actions">
          <button class="btn btn-whatsapp btn-sm" id="btnRptWa">📲 ${t('WhatsApp रिपोर्ट भेजें', 'Send WA Report')}</button>
          <button class="btn btn-sm" id="btnRptCsv">📥 ${t('GST CSV डाउनलोड', 'Export GST CSV')}</button>
        </div>
      </div>

      <div class="kpi-grid">
        <div class="kpi-card"><div class="kpi-label">${t('कुल बिक्री (Total Sales)', 'Total Sales')}</div><div class="kpi-val sale">${fmtMoney(totalSale)}</div><div class="kpi-sub">${sales.length} ${t('बिल', 'invoices')}</div></div>
        <div class="kpi-card"><div class="kpi-label">${t('कुल खरीद (Total Purchase)', 'Total Purchase')}</div><div class="kpi-val purchase">${fmtMoney(totalPur)}</div><div class="kpi-sub">${purchases.length} ${t('बिल', 'bills')}</div></div>
        <div class="kpi-card"><div class="kpi-label">${t('अनुमानित मुनाफा (Gross Profit)', 'Est. Gross Profit')}</div><div class="kpi-val ${grossProfit >= 0 ? 'primary' : 'danger'}">${fmtMoney(grossProfit)}</div><div class="kpi-sub">${t('मार्जिन:', 'Margin:')} ${margin}%</div></div>
        <div class="kpi-card"><div class="kpi-label">${t('शुद्ध GST देय (Net GST)', 'Net GST Payable')}</div><div class="kpi-val warn">${fmtMoney(round2(outTax - inTax))}</div><div class="kpi-sub">Out ${fmtMoney(outTax)} − In ${fmtMoney(inTax)}</div></div>
      </div>

      <div class="split-grid">
        <div class="card">
          <div class="card-header"><h2 class="card-title">🧾 ${t('GST सारांश (GSTR-3B Ready)', 'GST Summary')}</h2></div>
          <div class="table-wrap">
            <table class="tbl">
              <thead><tr><th>${t('विवरण', 'Particulars')}</th><th class="r">Taxable</th><th class="r">CGST</th><th class="r">SGST</th><th class="r">IGST</th><th class="r">${t('कुल GST', 'Total')}</th></tr></thead>
              <tbody>
                <tr><td><strong>Output GST (${t('बिक्री', 'Sales')})</strong></td><td class="r num">${fmtMoney(outTaxable)}</td><td class="r num">${fmtMoney(outCgst)}</td><td class="r num">${fmtMoney(outSgst)}</td><td class="r num">${fmtMoney(outIgst)}</td><td class="r num bold text-sale">${fmtMoney(outTax)}</td></tr>
                <tr><td><strong>Input ITC (${t('खरीद', 'Purchase')})</strong></td><td class="r num">${fmtMoney(inTaxable)}</td><td class="r num">${fmtMoney(inCgst)}</td><td class="r num">${fmtMoney(inSgst)}</td><td class="r num">${fmtMoney(inIgst)}</td><td class="r num bold text-purchase">${fmtMoney(inTax)}</td></tr>
              </tbody>
              <tfoot>
                <tr><td>${t('शुद्ध देय (Net Payable)', 'Net GST Payable')}</td><td class="r num">-</td><td class="r num">${fmtMoney(outCgst - inCgst)}</td><td class="r num">${fmtMoney(outSgst - inSgst)}</td><td class="r num">${fmtMoney(outIgst - inIgst)}</td><td class="r num text-warn">${fmtMoney(outTax - inTax)}</td></tr>
              </tfoot>
            </table>
          </div>
        </div>

        <div class="card">
          <div class="card-header"><h2 class="card-title">📅 ${t('मासिक सारांश (Monthly)', 'Monthly Summary')}</h2></div>
          <div class="table-wrap">
            <table class="tbl">
              <thead><tr><th>${t('महीना', 'Month')}</th><th class="r">${t('सेल', 'Sales')}</th><th class="r">${t('परचेज', 'Purchase')}</th><th class="r">${t('अंतर', 'Diff')}</th></tr></thead>
              <tbody>
                ${Object.keys(months).sort().reverse().map((m) => `
                  <tr>
                    <td class="mono bold">${m}</td>
                    <td class="r num text-sale">${fmtMoney(months[m].sale)} <span class="subtle small">(${months[m].sCount})</span></td>
                    <td class="r num text-purchase">${fmtMoney(months[m].purchase)} <span class="subtle small">(${months[m].pCount})</span></td>
                    <td class="r num bold">${fmtMoney(months[m].sale - months[m].purchase)}</td>
                  </tr>`).join('') || `<tr><td colspan="4" class="c muted">${t('डेटा नहीं है', 'No data')}</td></tr>`}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    bindBannerActions();
    $('#btnRptWa').addEventListener('click', () => openWhatsApp('', buildDailyReportText(state)));
    $('#btnRptCsv').addEventListener('click', () => {
      const csv = toCsv(
        ['Type', 'Date', 'InvoiceNo', 'Party', 'GSTIN', 'Taxable', 'CGST', 'SGST', 'IGST', 'GrandTotal'],
        [...sales, ...purchases].map((v) => {
          const pt = state.parties.find((p) => p.id === v.partyId);
          return [v.type, v.date, v.no, pt?.name || '', pt?.gstin || '', v.taxableTotal || 0, v.cgstTotal || 0, v.sgstTotal || 0, v.igstTotal || 0, v.grandTotal || 0];
        })
      );
      downloadFile(`vyaparbook-gst-${TODAY()}.csv`, '\uFEFF' + csv, 'text/csv;charset=utf-8');
      toast(t('GST CSV डाउनलोड हो गया!', 'GST CSV exported!'));
    });
  }

  // ============================================================
  // 9. SETTINGS & ONLINE HOME-VIEW CLOUD SYNC
  // ============================================================
  function renderSettings(main) {
    const sh = state.shop;
    const sy = state.sync;

    main.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">⚙️ ${t('सेटिंग्स और ऑनलाइन घर-व्यू सिंक', 'Settings & Online Cloud Sync')}</h1>
          <div class="page-sub">${t('दुकान विवरण, बिल सेटिंग्स, घर से ऑनलाइन देखने का सेटअप और बैकअप', 'Shop profile, cloud sync for home viewing & JSON backup')}</div>
        </div>
      </div>

      <div class="split-grid">
        <!-- Shop Profile -->
        <div class="card">
          <div class="card-header"><h2 class="card-title">🏪 ${t('दुकान की जानकारी (बिल पर दिखेगी)', 'Shop Details (Shown on Bills)')}</h2></div>
          <div class="card-body">
            <div class="grid-2">
              <div class="field" style="grid-column:1/-1;"><label>${t('दुकान का नाम *', 'Shop Name *')}</label><input class="input" id="shName" value="${esc(sh.name)}" /></div>
              <div class="field" style="grid-column:1/-1;"><label>${t('टैगलाइन / काम का प्रकार', 'Tagline')}</label><input class="input" id="shTag" value="${esc(sh.tagline || '')}" /></div>
              <div class="field"><label>${t('मोबाइल नंबर', 'Phone')}</label><input class="input" id="shPhone" value="${esc(sh.phone || '')}" /></div>
              <div class="field"><label>${t('GSTIN नंबर', 'GSTIN')}</label><input class="input mono" id="shGst" value="${esc(sh.gstin || '')}" /></div>
              <div class="field" style="grid-column:1/-1;"><label>${t('पूरा पता', 'Address')}</label><input class="input" id="shAddr" value="${esc(sh.address || '')}" /></div>
              <div class="field"><label>${t('राज्य (State)', 'State')}</label><input class="input" id="shState" value="${esc(sh.state || '')}" /></div>
              <div class="field"><label>${t('वित्तीय वर्ष (FY)', 'Financial Year')}</label><input class="input" id="shFy" value="${esc(sh.fy || '2026-27')}" /></div>
              <div class="field"><label>${t('UPI ID (पेमेंट QR के लिए)', 'UPI ID')}</label><input class="input" id="shUpi" value="${esc(sh.upiId || '')}" placeholder="shop@upi" /></div>
              <div class="field"><label>${t('बैंक नाम', 'Bank Name')}</label><input class="input" id="shBank" value="${esc(sh.bankName || '')}" /></div>
              <div class="field"><label>${t('खाता संख्या (A/C No)', 'Account No')}</label><input class="input mono" id="shAcc" value="${esc(sh.bankAcc || '')}" /></div>
              <div class="field"><label>IFSC कोड</label><input class="input mono" id="shIfsc" value="${esc(sh.bankIfsc || '')}" /></div>
              <div class="field"><label>${t('सेल प्रीफ़िक्स', 'Sale Prefix')}</label><input class="input mono" id="shSPref" value="${esc(sh.salePrefix || 'INV')}" /></div>
              <div class="field"><label>${t('डिफ़ॉल्ट GST मोड', 'Default GST Mode')}</label>
                <select class="select" id="shGstMode">
                  <option value="exclusive" ${sh.defaultGstMode === 'exclusive' ? 'selected' : ''}>Exclusive</option>
                  <option value="inclusive" ${sh.defaultGstMode === 'inclusive' ? 'selected' : ''}>Inclusive</option>
                  <option value="none" ${sh.defaultGstMode === 'none' ? 'selected' : ''}>Non-GST</option>
                </select>
              </div>
              <div class="field" style="grid-column:1/-1;"><label>${t('बिल नियम व शर्तें (Terms)', 'Bill Terms')}</label><textarea class="textarea" id="shTerms">${esc(sh.terms || '')}</textarea></div>
            </div>
            <div class="row mt-12" style="justify-content:flex-end;">
              <button class="btn btn-primary" type="button" id="btnSaveShop">💾 ${t('दुकान जानकारी सेव करें', 'Save Shop Details')}</button>
            </div>
          </div>
        </div>

        <!-- Online Cloud Sync for Home Viewing -->
        <div style="display:flex;flex-direction:column;gap:14px;">
          <div class="card">
            <div class="card-header"><h2 class="card-title">☁️ ${t('ऑनलाइन घर से देखें (Free Cloud Sync)', 'Online Home View (Cloud Sync)')}</h2></div>
            <div class="card-body">
              <div class="small muted mb-8">
                ${t('दुकान के कंप्यूटर पर चढ़ाए गए बिल घर पर अपने मोबाइल में देखने के लिए मुफ्त <strong>Google Sheets</strong> या <strong>Firebase</strong> जोड़ें:', 'Connect free Google Sheets or Firebase so bills entered at the shop appear live on your phone at home:')}
              </div>
              <div class="field mb-8">
                <label>${t('सिंक माध्यम चुनें', 'Sync Provider')}</label>
                <select class="select" id="syProv">
                  <option value="none" ${sy.provider === 'none' ? 'selected' : ''}>${t('बंद (सिर्फ़ लोकल इसी फ़ोन/PC में)', 'Off (Local only)')}</option>
                  <option value="sheets" ${sy.provider === 'sheets' ? 'selected' : ''}>Google Sheets Web App (सबसे आसान — मुफ्त)</option>
                  <option value="firebase" ${sy.provider === 'firebase' ? 'selected' : ''}>Firebase Realtime DB (रियल-टाइम — मुफ्त)</option>
                </select>
              </div>
              <div class="field mb-8">
                <label>${t('Web App / Database URL', 'Cloud URL')}</label>
                <input class="input mono" id="syUrl" value="${esc(sy.url || '')}" placeholder="https://script.google.com/... या https://xxx.firebaseio.com" />
              </div>
              <div class="field mb-8">
                <label>${t('Secret / Auth Token (वैकल्पिक)', 'Secret / Token (Optional)')}</label>
                <input class="input mono" id="sySecret" value="${esc(sy.secret || '')}" placeholder="Optional" />
              </div>
              <div class="row mb-8 small">
                <label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;">
                  <input type="checkbox" id="syAuto" ${sy.autoSync ? 'checked' : ''} /> ${t('हर बदलाव पर ऑटो-सेव (दुकान PC के लिए)', 'Auto-push on edit (Shop PC)')}
                </label>
                <label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;">
                  <input type="checkbox" id="syView" ${sy.viewOnly ? 'checked' : ''} /> ${t('Read-Only मोड (घर पर सिर्फ़ देखने के लिए)', 'Read-Only Mode (Home phone)')}
                </label>
              </div>
              <div class="row" style="gap:6px;">
                <button class="btn btn-primary btn-sm" type="button" id="btnSaveSync">💾 ${t('सिंक सेव करें', 'Save')}</button>
                <button class="btn btn-sm" type="button" id="btnPushCloud">⬆️ ${t('क्लाउड पर भेजें (Push)', 'Push')}</button>
                <button class="btn btn-sm" type="button" id="btnPullCloud">⬇️ ${t('घर पर लाएं (Pull)', 'Pull')}</button>
              </div>

              <details class="mt-12">
                <summary class="small bold text-primary" style="cursor:pointer;">📖 ${t('Google Sheets मुफ्त सेटअप कोड देखें (4 आसान कदम)', 'Show Free Google Sheets Setup Code')}</summary>
                <div class="mt-8">
                  <div class="code-box" id="appsScriptCode">${esc(GOOGLE_APPS_SCRIPT)}</div>
                  <button class="btn btn-xs mt-8" type="button" id="btnCopyScript">📋 ${t('कोड कॉपी करें', 'Copy Code')}</button>
                </div>
              </details>
            </div>
          </div>

          <!-- Backup & Reset -->
          <div class="card">
            <div class="card-header"><h2 class="card-title">💾 ${t('बैकअप और डेटा प्रबंधन', 'Backup & Data')}</h2></div>
            <div class="card-body">
              <div class="row">
                <button class="btn btn-sm" type="button" id="btnBackupJson">⬇️ ${t('JSON बैकअप डाउनलोड', 'Download Backup')}</button>
                <label class="btn btn-sm" style="cursor:pointer;">⬆️ ${t('बैकअप रीस्टोर', 'Restore JSON')}<input type="file" accept=".json" id="inpRestoreJson" style="display:none;" /></label>
              </div>
              <div class="row mt-12">
                <button class="btn btn-sm btn-danger" type="button" id="btnClearAll">🧹 ${t('सारा डेटा साफ़ करें (Fresh)', 'Start Fresh')}</button>
                <button class="btn btn-sm" type="button" id="btnLoadDemo">✨ ${t('डेमो डेटा वापस लोड करें', 'Load Demo Data')}</button>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    $('#btnSaveShop').addEventListener('click', () => {
      state.shop = {
        ...state.shop,
        name: $('#shName').value.trim() || state.shop.name,
        tagline: $('#shTag').value.trim(),
        phone: $('#shPhone').value.trim(),
        gstin: $('#shGst').value.trim().toUpperCase(),
        address: $('#shAddr').value.trim(),
        state: $('#shState').value.trim(),
        fy: $('#shFy').value.trim() || '2026-27',
        upiId: $('#shUpi').value.trim(),
        bankName: $('#shBank').value.trim(),
        bankAcc: $('#shAcc').value.trim(),
        bankIfsc: $('#shIfsc').value.trim().toUpperCase(),
        salePrefix: $('#shSPref').value.trim() || 'INV',
        defaultGstMode: $('#shGstMode').value,
        terms: $('#shTerms').value
      };
      saveState(state);
      applyChrome();
      toast(t('✅ दुकान की जानकारी सेव हो गई!', 'Shop profile saved!'));
    });

    const saveSyncFields = () => {
      state.sync = {
        ...state.sync,
        provider: $('#syProv').value,
        url: $('#syUrl').value.trim(),
        secret: $('#sySecret').value.trim(),
        autoSync: $('#syAuto').checked,
        viewOnly: $('#syView').checked
      };
      saveState(state, { skipSync: true });
      setupAutoPull();
      applyChrome();
    };

    $('#btnSaveSync').addEventListener('click', () => { saveSyncFields(); toast(t('✅ सिंक सेटिंग्स सेव हुईं!', 'Sync settings saved!')); });
    $('#btnPushCloud').addEventListener('click', async () => {
      saveSyncFields();
      try {
        toast(t('क्लाउड पर भेज रहे हैं...', 'Pushing to cloud...'));
        await pushToCloud(state);
        applyChrome();
        toast(t('✅ सारा डेटा क्लाउड पर सुरक्षित हो गया! अब घर से देख सकते हैं।', 'Cloud push successful!'));
      } catch (e) {
        applyChrome();
        toast(`❌ ${e.message}`, 'error');
      }
    });
    $('#btnPullCloud').addEventListener('click', async () => {
      saveSyncFields();
      try {
        toast(t('ताज़ा डेटा ला रहे हैं...', 'Fetching latest data...'));
        state = await pullFromCloud(state);
        applyChrome();
        toast(t('✅ क्लाउड से ताज़ा डेटा आ गया!', 'Pulled latest data!'));
      } catch (e) {
        applyChrome();
        toast(`❌ ${e.message}`, 'error');
      }
    });

    $('#btnCopyScript').addEventListener('click', () => {
      navigator.clipboard?.writeText(GOOGLE_APPS_SCRIPT).then(
        () => toast(t('📋 कोड कॉपी हो गया!', 'Code copied!')),
        () => toast(t('मैन्युअल कॉपी करें', 'Select and copy manually'), 'warn')
      );
    });

    $('#btnBackupJson').addEventListener('click', () => {
      downloadFile(`vyaparbook-backup-${TODAY()}.json`, JSON.stringify(state, null, 2), 'application/json');
      toast(t('बैकअप डाउनलोड हो गया!', 'Backup downloaded!'));
    });

    $('#inpRestoreJson').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(reader.result);
          state = normalizeState(parsed);
          saveState(state);
          applyChrome();
          toast(t('✅ बैकअप रीस्टोर हो गया!', 'Backup restored!'));
          renderSettings(main);
        } catch {
          toast(t('अमान्य JSON फ़ाइल', 'Invalid backup file'), 'error');
        }
      };
      reader.readAsText(file);
    });

    $('#btnClearAll').addEventListener('click', () => {
      if (confirm(t('क्या आप सारा डेटा हटाकर बिल्कुल नई शुरुआत करना चाहते हैं?', 'Clear all data and start fresh?'))) {
        state = createEmptyState({ ...state.shop });
        saveState(state);
        toast(t('सारा डेटा साफ़ हो गया!', 'Fresh shop ready!'));
        navigate('home');
      }
    });
    $('#btnLoadDemo').addEventListener('click', () => {
      if (confirm(t('उदाहरण (डेमो) डेटा लोड करें? मौजूदा डेटा बदल जाएगा।', 'Replace current data with sample demo data?'))) {
        state = createDemoState();
        saveState(state);
        toast(t('डेमो डेटा लोड हो गया!', 'Demo data loaded!'));
        navigate('home');
      }
    });
  }

  // ============================================================
  // PRINTABLE INVOICE PREVIEW
  // ============================================================
  function openInvoicePreview(voucherId) {
    const v = state.vouchers.find((x) => x.id === voucherId);
    if (!v) return;
    const party = state.parties.find((p) => p.id === v.partyId);
    const sh = state.shop;
    const isSale = v.type === 'sale';

    const invoiceHtml = `
      <div style="border:1.5px solid #1e293b;padding:16px;background:#fff;color:#0f172a;font-size:12.5px;">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #0f5132;padding-bottom:10px;gap:12px;">
          <div>
            <div style="font-size:20px;font-weight:800;color:#0f5132;">${esc(sh.name)}</div>
            <div style="color:#475569;font-size:11.5px;">${esc(sh.tagline || '')}</div>
            <div>${esc(sh.address || '')}</div>
            <div><strong>Phone:</strong> ${esc(sh.phone || '-')} ${sh.gstin ? `| <strong>GSTIN:</strong> ${esc(sh.gstin)}` : ''}</div>
          </div>
          <div style="text-align:right;white-space:nowrap;">
            <div style="font-size:14px;font-weight:800;background:#0f5132;color:#fff;padding:4px 10px;border-radius:4px;display:inline-block;">${isSale ? (v.gstMode === 'none' ? 'BILL OF SUPPLY' : 'TAX INVOICE') : 'PURCHASE BILL'}</div>
            <div style="margin-top:6px;"><strong>No:</strong> ${esc(v.no)}</div>
            <div><strong>Date:</strong> ${fmtDate(v.date)}</div>
            <div><strong>Mode:</strong> ${payModeLabel(v.payMode, 'en')}</div>
          </div>
        </div>

        <div style="padding:8px 0;border-bottom:1px solid #cbd5e1;display:flex;justify-content:space-between;gap:10px;">
          <div><strong>${isSale ? 'Bill To:' : 'Supplier:'}</strong> ${esc(party?.name || '-')}<br/>${party?.address ? esc(party.address) + ' ' : ''}${party?.phone ? '• Ph: ' + esc(party.phone) : ''}</div>
          ${party?.gstin ? `<div style="text-align:right;"><strong>GSTIN:</strong> ${esc(party.gstin)}</div>` : ''}
        </div>

        <table style="width:100%;border-collapse:collapse;margin-top:8px;font-size:12px;">
          <thead>
            <tr style="background:#eef5f1;border-bottom:1px solid #94a3b8;">
              <th style="padding:6px;text-align:left;">#</th>
              <th style="padding:6px;text-align:left;">Item Description</th>
              <th style="padding:6px;text-align:center;">HSN</th>
              <th style="padding:6px;text-align:right;">Qty</th>
              <th style="padding:6px;text-align:right;">Rate</th>
              <th style="padding:6px;text-align:right;">GST%</th>
              <th style="padding:6px;text-align:right;">Amount</th>
            </tr>
          </thead>
          <tbody>
            ${(v.lines || []).map((l, i) => {
              const c = calcLine(l, v.gstMode, v.isIgst);
              return `<tr style="border-bottom:1px solid #e2e8f0;">
                <td style="padding:5px 6px;">${i + 1}</td>
                <td style="padding:5px 6px;"><strong>${esc(l.name)}</strong></td>
                <td style="padding:5px 6px;text-align:center;">${esc(l.hsn || '-')}</td>
                <td style="padding:5px 6px;text-align:right;">${l.qty} ${esc(l.unit || '')}</td>
                <td style="padding:5px 6px;text-align:right;">${fmtMoney(l.rate, true)}</td>
                <td style="padding:5px 6px;text-align:right;">${v.gstMode === 'none' ? '0' : l.gstRate}%</td>
                <td style="padding:5px 6px;text-align:right;font-weight:700;">${fmtMoney(c.lineTotal, true)}</td>
              </tr>`;
            }).join('')}
          </tbody>
        </table>

        <div style="display:flex;justify-content:space-between;gap:14px;margin-top:12px;border-top:1.5px solid #cbd5e1;padding-top:10px;flex-wrap:wrap;">
          <div style="flex:1;min-width:200px;">
            <div style="font-size:11px;color:#475569;"><strong>Amount in Words:</strong><br/>${esc(numberToWordsEn(v.grandTotal))}</div>
            ${sh.bankName ? `<div style="margin-top:8px;font-size:11px;"><strong>Bank:</strong> ${esc(sh.bankName)} | A/C: ${esc(sh.bankAcc)} | IFSC: ${esc(sh.bankIfsc)}</div>` : ''}
            ${sh.upiId ? `<div style="font-size:11px;"><strong>UPI ID:</strong> ${esc(sh.upiId)}</div>` : ''}
            ${sh.terms ? `<div style="margin-top:8px;font-size:10.5px;color:#475569;white-space:pre-line;"><strong>Terms:</strong>\n${esc(sh.terms)}</div>` : ''}
          </div>
          <div style="width:230px;">
            <div style="display:flex;justify-content:space-between;padding:2px 0;"><span>Taxable:</span><span>${fmtMoney(v.taxableTotal, true)}</span></div>
            ${v.gstMode !== 'none' && !v.isIgst ? `<div style="display:flex;justify-content:space-between;padding:2px 0;"><span>CGST:</span><span>${fmtMoney(v.cgstTotal, true)}</span></div><div style="display:flex;justify-content:space-between;padding:2px 0;"><span>SGST:</span><span>${fmtMoney(v.sgstTotal, true)}</span></div>` : ''}
            ${v.gstMode !== 'none' && v.isIgst ? `<div style="display:flex;justify-content:space-between;padding:2px 0;"><span>IGST:</span><span>${fmtMoney(v.igstTotal, true)}</span></div>` : ''}
            <div style="display:flex;justify-content:space-between;padding:5px 0;margin-top:4px;border-top:2px solid #0f5132;font-size:16px;font-weight:800;color:#0f5132;"><span>TOTAL:</span><span>${fmtMoney(v.grandTotal, true)}</span></div>
            <div style="display:flex;justify-content:space-between;padding:2px 0;font-size:11.5px;"><span>Paid:</span><span>${fmtMoney(v.paidAmount, true)}</span></div>
            <div style="display:flex;justify-content:space-between;padding:2px 0;font-size:11.5px;color:#b91c1c;font-weight:700;"><span>Balance Due:</span><span>${fmtMoney(v.dueAmount, true)}</span></div>
            <div style="margin-top:26px;text-align:right;font-size:11px;border-top:1px dashed #94a3b8;padding-top:4px;">For ${esc(sh.name)}<br/>Authorized Signatory</div>
          </div>
        </div>
      </div>
    `;

    openModal({
      wide: true,
      title: `🖨️ ${v.no} — ${esc(party?.name || '')}`,
      bodyHtml: invoiceHtml,
      footerHtml: `
        <button class="btn btn-whatsapp btn-sm" id="mPrevWa">📲 WhatsApp</button>
        <button class="btn btn-primary btn-sm" id="mPrevPrint">🖨️ ${t('प्रिंट / Save PDF', 'Print / PDF')}</button>
        <button class="btn btn-sm" onclick="document.getElementById('modalBackdrop').classList.remove('open')">${t('बंद करें', 'Close')}</button>
      `,
      onOpen: () => {
        $('#mPrevWa').onclick = () => openWhatsApp(party?.phone || '', buildInvoiceWhatsAppText(state, v));
        $('#mPrevPrint').onclick = () => {
          $('#printArea').innerHTML = invoiceHtml;
          window.print();
        };
      }
    });
  }

  // ---------- Sync Helpers ----------
  async function handleSyncAction() {
    if (state.sync.provider === 'none' || !state.sync.url) {
      navigate('settings');
      toast(t('घर से ऑनलाइन देखने के लिए पहले यहाँ Cloud Sync जोड़ें', 'Configure Cloud Sync here first'), 'warn');
      return;
    }
    try {
      if (isReadOnly()) {
        state = await pullFromCloud(state);
        toast(t('✅ ताज़ा डेटा आ गया!', 'Refreshed from cloud!'));
      } else {
        await pushToCloud(state);
        toast(t('✅ क्लाउड सिंक पूरा हुआ!', 'Synced to cloud!'));
      }
      applyChrome();
      render();
    } catch (e) {
      applyChrome();
      toast(`❌ ${e.message}`, 'error');
    }
  }

  function setupAutoPull() {
    clearInterval(autoPullTimer);
    if (state.sync.provider !== 'none' && state.sync.url && state.sync.viewOnly) {
      autoPullTimer = setInterval(async () => {
        try {
          state = await pullFromCloud(state);
          applyChrome();
          if (currentView === 'home' || currentView === 'daybook' || currentView === 'stock' || currentView === 'parties') {
            render();
          }
        } catch {}
      }, 30000);
    }
  }

  // ---------- Global Events & Tally Keyboard Shortcuts ----------
  function bindGlobal() {
    document.addEventListener('click', (e) => {
      const navBtn = e.target.closest('[data-nav]');
      if (navBtn) {
        e.preventDefault();
        navigate(navBtn.getAttribute('data-nav'));
      }
    });

    $('#btnMobileMenu').addEventListener('click', () => {
      $('#sidebar').classList.toggle('open');
      $('#drawerOverlay').classList.toggle('open');
    });
    $('#drawerOverlay').addEventListener('click', closeDrawer);
    $('#modalClose').addEventListener('click', closeModal);
    $('#modalBackdrop').addEventListener('click', (e) => {
      if (e.target === $('#modalBackdrop')) closeModal();
    });

    $('#btnSyncNow').addEventListener('click', handleSyncAction);
    $('#btnLangToggle').addEventListener('click', () => {
      state.shop.lang = state.shop.lang === 'hi' ? 'en' : 'hi';
      saveState(state, { skipSync: true });
      applyChrome();
      render();
    });

    // Classic Tally Keyboard Shortcuts
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { closeModal(); closeDrawer(); return; }
      const tag = document.activeElement?.tagName;
      const inField = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if (e.key === 'F8') { e.preventDefault(); navigate('sale'); }
      else if (e.key === 'F9') { e.preventDefault(); navigate('purchase'); }
      else if (e.key === 'F6') { e.preventDefault(); navigate('receipt'); }
      else if (e.key === 'F5' && !e.ctrlKey && !e.metaKey) { e.preventDefault(); navigate('payment'); }
      else if (e.altKey && e.key.toLowerCase() === 'd') { e.preventDefault(); navigate('daybook'); }
      else if (e.altKey && e.key.toLowerCase() === 'i') { e.preventDefault(); navigate('stock'); }
      else if (e.altKey && e.key.toLowerCase() === 'l') { e.preventDefault(); navigate('parties'); }
      else if (e.altKey && e.key.toLowerCase() === 'c') { e.preventDefault(); navigate('cashbank'); }
      else if (e.altKey && e.key.toLowerCase() === 'r') { e.preventDefault(); navigate('reports'); }
      else if (!inField && e.key.toLowerCase() === 'h') { navigate('home'); }
    });
  }

  // ---------- Boot ----------
  bindGlobal();
  const initialHash = location.hash.replace('#', '');
  const validViews = ['home', 'sale', 'purchase', 'receipt', 'payment', 'daybook', 'stock', 'parties', 'cashbank', 'reports', 'settings'];
  currentView = validViews.includes(initialHash) ? initialHash : 'home';
  if (currentView === 'sale' || currentView === 'purchase') draftVoucher = newVoucherDraft(currentView);
  if (currentView === 'receipt' || currentView === 'payment') draftVoucher = newCashVoucherDraft(currentView);

  setupAutoPull();
  applyChrome();
  render();
})();
