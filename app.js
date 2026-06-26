const PRODUCTS = [
  { id:'corona', name:'Corona (210)', emoji:'🍺' },
  { id:'victoria', name:'Victoria (210)', emoji:'🍺' },
  { id:'refresco', name:'Refresco', emoji:'🥤' },
  { id:'agua-pura', name:'Agua pura', emoji:'💧' },
  { id:'agua-sabor', name:'Agua de sabor', emoji:'🧃' }
];

const firebaseConfig = {
  apiKey: 'AIzaSyCDTktohkvrAzie0RCpdLMkg4Uzi8T2dP0',
  authDomain: 'caja-evento-2026.firebaseapp.com',
  projectId: 'caja-evento-2026',
  storageBucket: 'caja-evento-2026.firebasestorage.app',
  messagingSenderId: '793371224383',
  appId: '1:793371224383:web:a315bce4becd07a027cb8a'
};

firebase.initializeApp(firebaseConfig);
const db = firebase.firestore();

let state = {
  currentUser: '',
  prices: {},
  carrito: {},
  tickets: [],
  inventario: {}
};

let unsubscribeTickets = null;
let unsubscribePrices = null;
let unsubscribeInventario = null;

function ensureProductDefaults() {
  PRODUCTS.forEach(p => {
    state.prices[p.id] = state.prices[p.id] || 0;
    state.carrito[p.id] = state.carrito[p.id] || 0;
    state.inventario[p.id] = state.inventario[p.id] || { inicial: 0, actual: 0 };
  });
}

function toast(msg, dur = 2800) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.style.display = 'block';
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.style.display = 'none', dur);
}

function loadGlobalData() {
  unsubscribePrices = db.collection('global').doc('prices').onSnapshot(doc => {
    state.prices = doc.exists ? (doc.data() || {}) : {};
    ensureProductDefaults();
    renderPrices();
    renderProductCards();
  });

  unsubscribeInventario = db.collection('global').doc('inventario').onSnapshot(doc => {
    state.inventario = doc.exists ? (doc.data() || {}) : {};
    ensureProductDefaults();
    renderInvGrid();
    renderProductCards();
  });

  unsubscribeTickets = db.collection('tickets').orderBy('timestamp', 'desc').onSnapshot(snapshot => {
    state.tickets = snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id }));
    renderTicketsList();
    if (document.getElementById('tab-resumen').classList.contains('active')) {
      renderResumen();
    }
  });
}

function enterApp() {
  const name = document.getElementById('username-input').value.trim();
  if (!name) return alert('Escribe tu nombre o puesto primero.');

  state.currentUser = name;
  document.getElementById('setup-screen').style.display = 'none';
  document.getElementById('topbar').style.display = 'flex';
  document.getElementById('app-tabs').style.display = 'flex';
  document.getElementById('main-app').style.display = 'block';
  document.getElementById('topbar-user').textContent = name;

  loadGlobalData();
  renderPrices();
  renderProductCards();
  renderInvGrid();
  toast(`¡Bienvenido, ${name}! 👋 Todo se sincroniza en tiempo real.`);
}

function switchTab(name) {
  document.querySelectorAll('.tab').forEach(tab => {
    tab.classList.toggle('active', tab.getAttribute('onclick').includes(name));
  });
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
  document.getElementById(`tab-${name}`).classList.add('active');

  if (name === 'precios') renderPrices();
  if (name === 'resumen') renderResumen();
  if (name === 'tickets') renderTicketsList();
  if (name === 'inventario') renderInvGrid();
}

function renderPrices() {
  const grid = document.getElementById('price-grid');
  if (!grid) return;
  grid.innerHTML = PRODUCTS.map(p => `
    <div class="price-item">
      <div class="plabel">${p.emoji} ${p.name}</div>
      <input type="number" id="p-${p.id}" min="0" step="0.5" value="${state.prices[p.id] || 0}" class="price-input">
    </div>
  `).join('');
}

function applyPrices() {
  PRODUCTS.forEach(p => {
    const input = document.getElementById(`p-${p.id}`);
    if (input) state.prices[p.id] = parseFloat(input.value) || 0;
  });
  db.collection('global').doc('prices').set(state.prices)
    .then(() => {
      renderProductCards();
      toast('✅ Precios actualizados en todos los dispositivos');
    })
    .catch(err => {
      console.error(err);
      toast('No se pudieron guardar los precios');
    });
}

function renderProductCards() {
  const grid = document.getElementById('products-grid');
  if (!grid) return;
  grid.innerHTML = PRODUCTS.map(p => {
    const inv = state.inventario[p.id] || { inicial: 0, actual: 0 };
    const stockLabel = inv.inicial > 0 ? (inv.actual <= 0 ? 'Sin stock' : `Stock: ${inv.actual}`) : 'Sin stock configurado';
    const stockClass = inv.actual <= 0 ? 'out' : (inv.actual <= 5 ? 'low' : '');

    return `
      <div class="product-card">
        <div class="icon">${p.emoji}</div>
        <div class="pname">${p.name}</div>
        <div class="pprice">$${(state.prices[p.id] || 0).toFixed(2)}</div>
        <div class="pstock ${stockClass}">${stockLabel}</div>
        <div class="counter-row">
          <button class="btn-count" onclick="changeCart('${p.id}', -1)">−</button>
          <input type="number" min="0" id="cnt-${p.id}" value="${state.carrito[p.id] || 0}" onchange="setCartQty('${p.id}', this.value)" class="count-input">
          <button class="btn-count" onclick="changeCart('${p.id}', 1)">+</button>
        </div>
      </div>`;
  }).join('');
}

function changeCart(id, delta) {
  const inv = state.inventario[id] || { inicial: 0, actual: 0 };
  let newVal = (state.carrito[id] || 0) + delta;
  if (newVal < 0) return;
  if (inv.inicial <= 0 || inv.actual <= 0) return toast('⚠️ No hay stock configurado para este producto');
  if (newVal > inv.actual) return toast(`⚠️ Solo quedan ${inv.actual} en stock`);
  state.carrito[id] = newVal;
  renderProductCards();
  renderCartLines();
}

function setCartQty(id, value) {
  const inv = state.inventario[id] || { inicial: 0, actual: 0 };
  let qty = parseInt(value, 10) || 0;
  if (inv.inicial <= 0 || inv.actual <= 0) {
    qty = 0;
    toast('⚠️ No hay stock configurado para este producto');
  } else if (qty > inv.actual) {
    qty = inv.actual;
    toast(`⚠️ Solo quedan ${inv.actual} en stock`);
  }
  state.carrito[id] = qty;
  renderProductCards();
  renderCartLines();
}

function renderCartLines() {
  const container = document.getElementById('cart-lines');
  const submitBtn = document.getElementById('btn-registrar-venta');
  let total = 0;
  const items = PRODUCTS.filter(p => (state.carrito[p.id] || 0) > 0);

  if (!container) return;
  if (items.length === 0) {
    container.innerHTML = '<div class="cart-empty">Sin productos aún</div>';
    document.getElementById('cart-total').textContent = '$0.00';
    if (submitBtn) submitBtn.disabled = true;
    return;
  }

  container.innerHTML = items.map(p => {
    const sub = (state.carrito[p.id] || 0) * (state.prices[p.id] || 0);
    total += sub;
    return `<div class="cart-row"><span>${p.emoji} ${p.name} × ${state.carrito[p.id]}</span><span style="font-family:var(--mono)">$${sub.toFixed(2)}</span></div>`;
  }).join('');

  document.getElementById('cart-total').textContent = '$' + total.toFixed(2);
  if (submitBtn) submitBtn.disabled = false;
}

function limpiarCarrito() {
  PRODUCTS.forEach(p => state.carrito[p.id] = 0);
  renderProductCards();
  renderCartLines();
}

function registrarVenta() {
  const items = PRODUCTS.filter(p => (state.carrito[p.id] || 0) > 0).map(p => ({
    id: p.id,
    name: p.name,
    emoji: p.emoji,
    qty: state.carrito[p.id],
    price: state.prices[p.id] || 0,
    sub: (state.carrito[p.id] || 0) * (state.prices[p.id] || 0)
  }));

  if (items.length === 0) return toast('Agrega productos al ticket');

  const invalid = items.reduce((acc, item) => {
    const inv = state.inventario[item.id] || { inicial: 0, actual: 0 };
    if (inv.inicial <= 0 || inv.actual <= 0) {
      acc.push(`${item.name}: sin stock`);
    } else if (item.qty > inv.actual) {
      acc.push(`${item.name}: solo quedan ${inv.actual}`);
    }
    return acc;
  }, []);

  if (invalid.length > 0) {
    toast(`⚠️ Stock insuficiente: ${invalid.join(', ')}`);
    return;
  }

  const total = items.reduce((sum, i) => sum + i.sub, 0);
  const ticket = {
    num: Date.now(),
    time: new Date().toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' }),
    date: new Date().toLocaleDateString('es-MX'),
    seller: state.currentUser,
    items,
    total,
    timestamp: firebase.firestore.FieldValue.serverTimestamp()
  };

  db.collection('tickets').add(ticket)
    .then(() => {
      items.forEach(i => {
        if (state.inventario[i.id]) {
          state.inventario[i.id].actual = Math.max(0, state.inventario[i.id].actual - i.qty);
        }
      });
      return db.collection('global').doc('inventario').set(state.inventario);
    })
    .then(() => {
      limpiarCarrito();
      renderInvGrid();
      renderProductCards();
      renderTicketsList();
      mostrarTicketModal(ticket);
      toast('✅ Venta registrada y sincronizada en todos los dispositivos');
    })
    .catch(err => {
      console.error(err);
      toast('No se pudo registrar la venta');
    });
}

function renderInvGrid() {
  const grid = document.getElementById('inv-grid');
  if (!grid) return;
  grid.innerHTML = PRODUCTS.map(p => {
    const inv = state.inventario[p.id] || { inicial: 0, actual: 0 };
    const pct = inv.inicial > 0 ? Math.round((inv.actual / inv.inicial) * 100) : 0;
    const barColor = pct > 40 ? 'var(--green)' : pct > 15 ? 'var(--amber)' : 'var(--red)';
    const vendidos = inv.inicial - inv.actual;

    return `
      <div class="inv-card">
        <div class="inv-card-header">
          <div class="inv-icon">${p.emoji}</div>
          <div class="inv-name">${p.name}</div>
        </div>
        ${inv.inicial > 0 ? `
        <div class="inv-bar-wrap"><div class="inv-bar" style="width:${pct}%; background:${barColor}"></div></div>
        <div class="inv-stats">
          <div>Restante <span class="val">${inv.actual}</span></div>
          <div>Vendidos <span class="val">${vendidos}</span></div>
          <div>Inicial <span class="val">${inv.inicial}</span></div>
        </div>` : `<p style="color:var(--muted); text-align:center; padding:15px 0;">Sin stock inicial configurado</p>`}
        <div class="inv-edit-row">
          <input type="number" id="inv-${p.id}" value="${inv.inicial || 0}" placeholder="Stock inicial">
        </div>
      </div>`;
  }).join('');
}

function saveInventory() {
  PRODUCTS.forEach(p => {
    const input = document.getElementById(`inv-${p.id}`);
    if (!input) return;
    const val = parseInt(input.value, 10) || 0;
    const vendidos = state.tickets.reduce((acc, t) => {
      const item = t.items.find(i => i.id === p.id);
      return acc + (item ? item.qty : 0);
    }, 0);
    state.inventario[p.id] = { inicial: val, actual: Math.max(0, val - vendidos) };
  });
  db.collection('global').doc('inventario').set(state.inventario)
    .then(() => {
      renderInvGrid();
      renderProductCards();
      toast('✅ Stock actualizado en todos los dispositivos');
    })
    .catch(err => {
      console.error(err);
      toast('No se pudo guardar el inventario');
    });
}

let salesChartInstance = null;

function renderSalesChart() {
  const ctx = document.getElementById('salesChart');
  if (!ctx) return;

  const totals = {};
  PRODUCTS.forEach(p => totals[p.id] = 0);
  state.tickets.forEach(t => t.items.forEach(i => totals[i.id] += i.qty));

  const labels = [];
  const data = [];
  PRODUCTS.forEach(p => {
    if (totals[p.id] > 0) {
      labels.push(p.name);
      data.push(totals[p.id]);
    }
  });

  if (salesChartInstance) salesChartInstance.destroy();
  salesChartInstance = new Chart(ctx, {
    type: 'pie',
    data: {
      labels,
      datasets: [{ data, backgroundColor: ['#4f8ef7', '#2ecc8a', '#f5a623', '#e05252', '#9b59b6'] }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { position: 'bottom', labels: { color: '#e8eaf2' } }
      }
    }
  });
}

function renderResumen() {
  const totals = {};
  PRODUCTS.forEach(p => totals[p.id] = 0);
  state.tickets.forEach(t => t.items.forEach(i => totals[i.id] += i.qty));

  let grandTotal = 0;
  let totalUnits = 0;
  const rows = PRODUCTS.map(p => {
    const qty = totals[p.id];
    const price = state.prices[p.id] || 0;
    const subtotal = qty * price;
    grandTotal += subtotal;
    totalUnits += qty;
    return { p, qty, price, subtotal };
  });

  document.getElementById('metrics-grid').innerHTML = `
    <div class="metric"><div class="metric-label">Total Vendido</div><div class="metric-val green">$${grandTotal.toFixed(2)}</div></div>
    <div class="metric"><div class="metric-label">Tickets</div><div class="metric-val">${state.tickets.length}</div></div>
    <div class="metric"><div class="metric-label">Unidades</div><div class="metric-val">${totalUnits}</div></div>
  `;

  let tableHTML = rows.filter(r => r.qty > 0).map(r => `
    <tr><td>${r.p.emoji} ${r.p.name}</td><td class="right mono">$${r.price.toFixed(2)}</td><td class="right mono">${r.qty}</td><td class="right mono">$${r.subtotal.toFixed(2)}</td></tr>
  `).join('') || `<tr><td colspan="4" style="text-align:center;padding:30px;color:var(--muted);">Aún no hay ventas</td></tr>`;

  document.getElementById('resumen-body').innerHTML = tableHTML;
  document.getElementById('resumen-foot').innerHTML = grandTotal > 0 ? `
    <tr class="total-row"><td colspan="3"><strong>Total General</strong></td><td class="right"><strong>$${grandTotal.toFixed(2)}</strong></td></tr>` : '';

  renderSalesChart();
}

function mostrarTicketModal(ticket) {
  const itemsHtml = ticket.items.map(i => `
    <tr><td>${i.emoji} ${i.name}</td><td style="text-align:center">${i.qty}</td><td style="text-align:right">$${i.price.toFixed(2)}</td><td style="text-align:right">$${i.sub.toFixed(2)}</td></tr>`).join('');

  const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Ticket</title><style>body{font-family:Inter,sans-serif;max-width:320px;margin:20px auto;padding:15px;background:white;color:black;}table{width:100%;border-collapse:collapse;}th,td{padding:6px 0;border-bottom:1px dashed #ccc;}.total{font-size:18px;font-weight:600;border-top:2px solid black;padding-top:10px;margin-top:10px;display:flex;justify-content:space-between;}</style></head><body><h2>🍺 Caja del Evento</h2><p>${ticket.date} ${ticket.time} | ${ticket.seller}</p><table><thead><tr><th>Producto</th><th>Cant</th><th>P.U.</th><th>Total</th></tr></thead><tbody>${itemsHtml}</tbody></table><div class="total"><span>TOTAL</span><span>$${ticket.total.toFixed(2)}</span></div></body></html>`;

  const w = window.open('', '_blank');
  w.document.write(html);
  w.document.close();
  setTimeout(() => w.print(), 500);
}

function renderTicketsList() {
  const container = document.getElementById('tickets-list');
  if (!container) return;
  if (state.tickets.length === 0) {
    container.innerHTML = '<div class="empty-note">No hay ventas registradas aún.</div>';
    return;
  }

  container.innerHTML = state.tickets.map(ticket => `
    <div class="ticket-card">
      <div class="ticket-header">
        <div class="ticket-num">Ticket #${String(ticket.num).slice(-6)}</div>
        <div class="ticket-datetime">${ticket.date} ${ticket.time}</div>
      </div>
      <div class="ticket-seller">👤 ${ticket.seller}</div>
      <div class="ticket-items">
        ${ticket.items.map(i => `<div class="ticket-item-row"><span>${i.emoji} ${i.name} × ${i.qty}</span><span>$${i.sub.toFixed(2)}</span></div>`).join('')}
      </div>
      <div class="ticket-total">Total: <span class="total-amount">$${ticket.total.toFixed(2)}</span></div>
    </div>`).join('');
}

function exportPDF() {
  const totals = {};
  PRODUCTS.forEach(p => totals[p.id] = 0);
  state.tickets.forEach(t => t.items.forEach(i => totals[i.id] += i.qty));

  let grandTotal = 0;
  const rows = PRODUCTS.map(p => {
    const qty = totals[p.id];
    const price = state.prices[p.id] || 0;
    const subtotal = qty * price;
    grandTotal += subtotal;
    return { name: p.name, emoji: p.emoji, qty, price, subtotal };
  }).filter(r => r.qty > 0);

  const rowsHtml = rows.map(r => `
    <tr><td>${r.emoji} ${r.name}</td><td style="text-align:center">${r.qty}</td><td style="text-align:right">$${r.price.toFixed(2)}</td><td style="text-align:right">$${r.subtotal.toFixed(2)}</td></tr>
  `).join('');

  const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Corte de Caja</title><style>body{font-family:Arial,sans-serif;padding:20px;background:#fff;color:#000}h2{text-align:center;margin-bottom:10px}table{width:100%;border-collapse:collapse}th,td{padding:8px;border:1px solid #333}th{background:#f0f0f0}.total-row{background:#f0f0f0;font-weight:bold}</style></head><body><h2>🍺 CORTE DE CAJA</h2><p style="text-align:center;color:#666">Fecha: ${new Date().toLocaleDateString('es-MX')}<br>Vendedor: ${state.currentUser}</p><table><thead><tr><th>Producto</th><th>Cant</th><th>P.U.</th><th>Sub</th></tr></thead><tbody>${rowsHtml}<tr class="total-row"><td colspan="3" style="text-align:right">TOTAL GENERAL</td><td style="text-align:right">$${grandTotal.toFixed(2)}</td></tr></tbody></table><p style="text-align:center;color:#666">Total de Tickets: ${state.tickets.length}</p></body></html>`;

  const ventana = window.open('', '_blank');
  ventana.document.write(html);
  ventana.document.close();
  setTimeout(() => ventana.print(), 500);
  toast('📄 Abre la ventana de impresión para guardar como PDF');
}

function exportExcel() {
  const totals = {};
  PRODUCTS.forEach(p => totals[p.id] = 0);
  state.tickets.forEach(t => t.items.forEach(i => totals[i.id] += i.qty));

  let grandTotal = 0;
  const rows = PRODUCTS.map(p => {
    const qty = totals[p.id];
    const price = state.prices[p.id] || 0;
    const subtotal = qty * price;
    grandTotal += subtotal;
    return { Producto: p.name, Cantidad: qty, 'Precio Unit.': price, Subtotal: subtotal };
  }).filter(r => r.Cantidad > 0);

  rows.push({ Producto: 'TOTAL GENERAL', Cantidad: '', 'Precio Unit.': '', Subtotal: grandTotal });
  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [{ wch: 20 }, { wch: 12 }, { wch: 15 }, { wch: 15 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Corte Caja');
  XLSX.writeFile(wb, `corte_${new Date().toISOString().split('T')[0]}.xlsx`);
  toast('📊 Excel descargado correctamente');
}

function resetAll() {
  if (confirm('¿Reiniciar TODO? (Esto afectará a todos los dispositivos)')) {
    db.collection('tickets').get().then(snapshot => {
      snapshot.docs.forEach(doc => doc.ref.delete());
    });
    db.collection('global').doc('inventario').set({});
    location.reload();
  }
}

window.onload = () => {
  document.getElementById('username-input').addEventListener('keydown', e => {
    if (e.key === 'Enter') enterApp();
  });
};

window.onbeforeunload = () => {
  if (unsubscribeTickets) unsubscribeTickets();
  if (unsubscribePrices) unsubscribePrices();
  if (unsubscribeInventario) unsubscribeInventario();
};