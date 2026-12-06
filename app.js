const DERIV_WS_PRIMARY = "wss://ws.derivws.com/websockets/v3?app_id=1089";
const DERIV_WS_BACKUP = "wss://api.derivws.com/trading/v1/options/ws/public";
const GHOST_BLOODLINE_SEC = 60; // 1-minute (60s) Ghost bloodline load

const MARKETS = [
    { symbol: 'R_10',    name: 'Volatility 10',      group: 'volatility',    pip: 3, base: 6321.456 },
    { symbol: 'R_25',    name: 'Volatility 25',      group: 'volatility',    pip: 3, base: 3120.104 },
    { symbol: 'R_50',    name: 'Volatility 50',      group: 'volatility',    pip: 3, base: 2450.752 },
    { symbol: 'R_75',    name: 'Volatility 75',      group: 'volatility',    pip: 3, base: 8940.208 },
    { symbol: 'R_100',   name: 'Volatility 100',     group: 'volatility',    pip: 3, base: 4120.905 },
    { symbol: '1HZ10V',  name: 'Volatility 10 (1s)', group: 'volatility_1s', pip: 2, base: 9452.18  },
    { symbol: '1HZ25V',  name: 'Volatility 25 (1s)', group: 'volatility_1s', pip: 2, base: 5320.44  },
    { symbol: '1HZ50V',  name: 'Volatility 50 (1s)', group: 'volatility_1s', pip: 2, base: 48912.36 },
    { symbol: '1HZ75V',  name: 'Volatility 75 (1s)', group: 'volatility_1s', pip: 2, base: 12450.82 },
    { symbol: '1HZ100V', name: 'Volatility 100 (1s)',group: 'volatility_1s', pip: 2, base: 1428.64  },
    { symbol: 'JD50',    name: 'Jump 50 Index',      group: 'jump',          pip: 2, base: 3420.16  },
    { symbol: 'JD100',   name: 'Jump 100 Index',     group: 'jump',          pip: 2, base: 8940.28  }
];

let selectedGroup = 'all';
let activeSymbol = 'R_75';
let barsBySymbol = {};
let digitsBySymbol = {};
let resultsBySymbol = {};
let ghostLogs = [];
let lastLoggedKey = {};
let lastTickMs = 0;

let ghostTimer = null;
let ghostElapsed = 0;

function nowStr() {
    return new Date().toLocaleTimeString('en-GB', { hour12: false });
}

function logGhost(tag, msg, tone = 'cyan') {
    ghostLogs.unshift({ time: nowStr(), tag, msg, tone });
    if (ghostLogs.length > 150) ghostLogs.pop();
    renderGhostLog();
}

function renderGhostLog() {
    const list = document.getElementById('ghost-log-list');
    const countEl = document.getElementById('ghost-log-count');
    if (!list) return;
    if (countEl) countEl.innerText = `${ghostLogs.length} entries`;

    if (!ghostLogs.length) {
        list.innerHTML = `<div class="text-slate-500">No Ghost 1M bloodline entries yet.</div>`;
        return;
    }

    list.innerHTML = ghostLogs.map(x => {
        const cls = x.tone === 'green'
            ? 'text-fxgreen border-fxgreen/40 bg-emerald-950/60'
            : x.tone === 'rose'
                ? 'text-rose-300 border-rose-500/40 bg-rose-950/60'
                : 'text-cyan-300 border-cyan-500/30 bg-slate-900';
        return `
            <div class="p-2 rounded-lg bg-slate-900/80 border border-slate-800 flex items-start gap-2">
                <span class="text-slate-500 shrink-0">[${x.time}]</span>
                <span class="px-1.5 py-0.5 rounded border text-[9px] font-bold shrink-0 ${cls}">${x.tag}</span>
                <span class="text-slate-200 break-words">${x.msg}</span>
            </div>
        `;
    }).join('');
}

function clearGhostLog() {
    ghostLogs = [];
    logGhost('GHOST-1M', 'Ghost 1M log cleared.', 'cyan');
}

function copyGhostLog() {
    const txt = ghostLogs.slice().reverse().map(x => `[${x.time}] [${x.tag}] ${x.msg}`).join('\n');
    navigator.clipboard?.writeText(txt);
    alert('Ghost 1M Bloodline Log copied.');
}

function lastDigitFromQuote(quote, pip) {
    const n = Number(quote);
    if (isNaN(n)) return 0;
    const s = n.toFixed(pip);
    const ch = s.charAt(s.length - 1);
    return /\d/.test(ch) ? Number(ch) : 0;
}

function initSeedData() {
    MARKETS.forEach((m, idx) => {
        const bars = [];
        const digits = [];
        let p = m.base;
        const trendDir = idx % 2 === 0 ? 1 : -1;
        const step = Math.pow(10, -m.pip) * 18;
        for (let i = 0; i < 210; i++) {
            const move = ((Math.random() - 0.45) * trendDir) * step * 1.25;
            const open = p;
            const close = Math.max(Math.pow(10, -m.pip) * 10, open + move);
            const high = Math.max(open, close) + Math.abs(move) * 0.55;
            const low = Math.min(open, close) - Math.abs(move) * 0.55;
            bars.push({ open, high, low, close, activity: 10, ticksInBar: 10 });
            digits.push(lastDigitFromQuote(close, m.pip));
            p = close;
        }
        barsBySymbol[m.symbol] = bars;
        digitsBySymbol[m.symbol] = digits.slice(-80);
    });
}

function updateGhostLoaderUi() {
    const pct = Math.min(100, Math.round((ghostElapsed / GHOST_BLOODLINE_SEC) * 100));
    const rem = Math.max(0, GHOST_BLOODLINE_SEC - ghostElapsed);
    const mm = String(Math.floor(rem / 60)).padStart(2, '0');
    const ss = String(rem % 60).padStart(2, '0');

    const tEl = document.getElementById('ghost-timer-text');
    const pEl = document.getElementById('ghost-pct-text');
    const bEl = document.getElementById('ghost-progress-bar');
    const sEl = document.getElementById('ghost-stage-text');

    if (tEl) tEl.innerText = `${mm}:${ss} / 1M`;
    if (pEl) pEl.innerText = `${pct}%`;
    if (bEl) bEl.style.width = `${pct}%`;

    if (sEl) {
        if (pct < 35) sEl.innerText = 'Ghost 1M: Locking 1m default timeframe & live ticks...';
        else if (pct < 70) sEl.innerText = 'Ghost 1M: Evaluating EMA(9/21/50/200), VWAP, RSI & ADX(14)...';
        else sEl.innerText = 'Ghost 1M: Mapping entry digits, ticks/minutes & ATR(14) levels...';
    }
}

function finishGhostLoadNow() {
    if (ghostTimer) {
        clearInterval(ghostTimer);
        ghostTimer = null;
    }
    ghostElapsed = GHOST_BLOODLINE_SEC;
    updateGhostLoaderUi();

    const overlay = document.getElementById('ghost-loader-overlay');
    if (overlay) overlay.classList.add('hidden');

    logGhost('GHOST-1M', '1-minute Ghost bloodline load complete. Scanner active.', 'green');
    scanAll();
}

function startGhostOneMinuteLoad() {
    if (ghostTimer) clearInterval(ghostTimer);
    ghostElapsed = 0;

    const tfSelect = document.getElementById('exec-tf-select');
    if (tfSelect) tfSelect.value = '1';

    const overlay = document.getElementById('ghost-loader-overlay');
    if (overlay) overlay.classList.remove('hidden');

    logGhost('GHOST-1M', 'Started 1m (60s) Ghost bloodline calibration.', 'rose');
    updateGhostLoaderUi();

    ghostTimer = setInterval(() => {
        ghostElapsed += 1;
        updateGhostLoaderUi();
        if (ghostElapsed >= GHOST_BLOODLINE_SEC) {
            finishGhostLoadNow();
        }
    }, 1000);
}

function handleTick(symbol, quote, pipSize) {
    const asset = MARKETS.find(m => m.symbol === symbol);
    if (!asset) return;
    const price = Number(quote);
    if (isNaN(price)) return;

    const pip = typeof pipSize === 'number' && !isNaN(pipSize) ? pipSize : asset.pip;
    lastTickMs = Date.now();

    const d = lastDigitFromQuote(price, pip);
    digitsBySymbol[symbol].push(d);
    if (digitsBySymbol[symbol].length > 80) digitsBySymbol[symbol].shift();

    const bars = barsBySymbol[symbol];
    const cur = bars[bars.length - 1];
    cur.high = Math.max(cur.high, price);
    cur.low = Math.min(cur.low, price);
    cur.close = price;
    cur.activity = (cur.activity || 1) + 1;
    cur.ticksInBar = (cur.ticksInBar || 0) + 1;

    if (cur.ticksInBar >= 10) {
        bars.push({ open: price, high: price, low: price, close: price, activity: 1, ticksInBar: 0 });
        if (bars.length > 240) bars.shift();
    }

    scanAll();
}

function connectFeed() {
    const sub = (ws) => {
        MARKETS.forEach((m, i) => {
            setTimeout(() => {
                if (ws.readyState === WebSocket.OPEN) {
                    ws.send(JSON.stringify({
                        ticks_history: m.symbol,
                        style: 'ticks',
                        count: 100,
                        end: 'latest',
                        subscribe: 1
                    }));
                }
            }, i * 35);
        });
    };

    const open = (url, backup = false) => {
        try {
            const ws = new WebSocket(url);
            ws.onopen = () => {
                sub(ws);
                updateFeedBadge();
                logGhost('GHOST-WS', 'Live tick feed connected.', 'green');
            };
            ws.onmessage = (ev) => {
                try {
                    const data = JSON.parse(ev.data);
                    if (data.msg_type === 'tick' && data.tick) {
                        handleTick(data.tick.symbol, data.tick.quote, data.tick.pip_size);
                    } else if (data.msg_type === 'history' && data.history && data.echo_req?.ticks_history) {
                        const sym = data.echo_req.ticks_history;
                        (data.history.prices || []).slice(-80).forEach(q => handleTick(sym, q, data.pip_size));
                    }
                } catch (e) {}
            };
            ws.onerror = () => {
                if (!backup) open(DERIV_WS_BACKUP, true);
            };
            ws.onclose = () => {
                updateFeedBadge();
                setTimeout(() => open(backup ? DERIV_WS_PRIMARY : url, false), 3500);
            };
        } catch (e) {
            if (!backup) open(DERIV_WS_BACKUP, true);
        }
    };

    open(DERIV_WS_PRIMARY, false);
}

function updateFeedBadge() {
    const badge = document.getElementById('feed-status-badge');
    if (!badge) return;
    const live = lastTickMs && (Date.now() - lastTickMs < 20000);
    badge.innerText = live ? 'LIVE • GHOST 1M' : 'RECONNECTING...';
    badge.className = live
        ? 'px-2.5 py-1 rounded-lg bg-emerald-950/80 border border-fxgreen/50 text-fxgreen font-bold'
        : 'px-2.5 py-1 rounded-lg bg-amber-950/80 border border-gold/40 text-gold font-bold';
}

function getRules() {
    return {
        execTfMinutes: parseInt(document.getElementById('exec-tf-select')?.value, 10) || 1,
        htfMinutes: parseInt(document.getElementById('htf-select')?.value, 10) || 5,
        rsiPeriod: parseInt(document.getElementById('rsi-len-select')?.value, 10) || 14,
        minAdx: parseFloat(document.getElementById('min-adx-input')?.value) || 25,
        minRvol: parseFloat(document.getElementById('min-rvol-input')?.value) || 1.5,
        durationMode: document.getElementById('duration-select')?.value || 'auto',
        guards: {
            barClose: true,
            pullback: true,
            rsiBand: true
        }
    };
}

function scanAll() {
    updateFeedBadge();
    const rules = getRules();

    MARKETS.forEach(asset => {
        const res = RiseFallConfluenceEngine.evaluate({
            asset,
            candles: barsBySymbol[asset.symbol],
            recentDigits: digitsBySymbol[asset.symbol] || [],
            execTfMinutes: rules.execTfMinutes,
            htfMinutes: rules.htfMinutes,
            rsiPeriod: rules.rsiPeriod,
            minAdx: rules.minAdx,
            minRvol: rules.minRvol,
            durationMode: rules.durationMode,
            guards: rules.guards
        });
        resultsBySymbol[asset.symbol] = res;

        if (res.isAPlus) {
            const key = `${res.direction}-${res.entryPrice.toFixed(res.decimals)}-${res.digitInfo.entryDigit}`;
            if (lastLoggedKey[asset.symbol] !== key) {
                lastLoggedKey[asset.symbol] = key;
                logGhost(
                    'GHOST-A+',
                    `${asset.symbol} ${res.direction} (${res.score}/100) • TF ${res.execTfMinutes}m • ${res.durationText} • Entry Digit ${res.digitInfo.entryDigit} @ ${res.entryPrice.toFixed(res.decimals)}`,
                    'green'
                );
            }
        }
    });

    renderMarketList();
    renderTicket();
    drawCandleChart();
}

function renderMarketList() {
    const wrap = document.getElementById('scanner-list');
    const badge = document.getElementById('aplus-count-badge');
    if (!wrap) return;

    const filtered = selectedGroup === 'all' ? MARKETS : MARKETS.filter(m => m.group === selectedGroup);
    const items = filtered.map(a => ({ a, r: resultsBySymbol[a.symbol] }))
        .filter(x => Boolean(x.r))
        .sort((x, y) => (y.r.isAPlus - x.r.isAPlus) || (y.r.score - x.r.score));

    if (badge) badge.innerText = `${items.filter(x => x.r.isAPlus).length} A+`;

    wrap.innerHTML = '';
    items.forEach(({ a, r }) => {
        const active = a.symbol === activeSymbol;
        const dirCls = r.direction === 'RISE' ? 'text-fxgreen' : 'text-rose-400';
        const tag = r.isAPlus
            ? `<span class="text-[9px] px-1.5 py-0.5 rounded bg-emerald-950 text-fxgreen border border-fxgreen/50 font-black">A+ ${r.score}</span>`
            : `<span class="text-[9px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">WAIT ${r.score}</span>`;

        const row = document.createElement('div');
        row.onclick = () => selectMarket(a.symbol);
        row.className = `cursor-pointer p-2.5 rounded-xl border transition ${
            active ? 'bg-emerald-950/50 border-fxgreen' : 'bg-slate-900/90 border-slate-800 hover:border-slate-700'
        }`;
        row.innerHTML = `
            <div class="flex justify-between items-center">
                <span class="font-black text-xs text-white">${a.symbol} <span class="text-[9px] text-cyan-400">${r.execTfMinutes}m</span></span>
                ${tag}
            </div>
            <div class="flex justify-between items-center text-[10px] mt-1">
                <span class="${dirCls} font-bold">${r.direction} • Digit ${r.digitInfo.entryDigit}</span>
                <span class="text-gold font-bold">${r.durationText}</span>
            </div>
            <div class="flex justify-between text-[9px] text-slate-400 mt-0.5">
                <span>RSI ${r.rsi}</span>
                <span>ADX ${r.adxInfo.adx}</span>
                <span>RVOL ${r.volInfo.rvol}x</span>
            </div>
        `;
        wrap.appendChild(row);
    });
}

function renderTicket() {
    const asset = MARKETS.find(m => m.symbol === activeSymbol) || MARKETS[3];
    const r = resultsBySymbol[asset.symbol];
    if (!r) return;

    const card = document.getElementById('signal-card');
    if (card) {
        card.className = r.isAPlus
            ? 'bg-slate-950/95 border-2 border-fxgreen rounded-2xl p-4 sm:p-5 space-y-4 font-mono shadow-[0_0_25px_rgba(0,255,136,0.18)]'
            : 'bg-slate-950/95 border-2 border-slate-700 rounded-2xl p-4 sm:p-5 space-y-4 font-mono shadow-xl';
    }

    document.getElementById('sig-market-title').innerText = `${asset.name} (${asset.symbol})`;
    document.getElementById('sig-tf-pill').innerText = `${r.execTfMinutes}m Candle • ${r.htfMinutes}m HTF`;

    const cBadge = document.getElementById('sig-contract-badge');
    cBadge.innerText = `${r.direction} (${r.contract})`;
    cBadge.className = r.direction === 'RISE'
        ? 'text-xs font-black px-2.5 py-0.5 rounded bg-emerald-500 text-slate-950'
        : 'text-xs font-black px-2.5 py-0.5 rounded bg-rose-500 text-white';

    const scoreEl = document.getElementById('sig-score-text');
    scoreEl.innerText = `SCORE: ${r.score} / 100`;
    scoreEl.className = r.isAPlus ? 'text-sm font-black text-fxgreen' : 'text-sm font-black text-gold';

    const stateEl = document.getElementById('sig-state-text');
    if (r.isAPlus && r.digitInfo.digitReady) {
        stateEl.innerText = `READY • Digit ${r.digitInfo.entryDigit} & Confluence Confirmed`;
        stateEl.className = 'text-[10px] text-fxgreen font-bold';
    } else if (r.isAPlus) {
        stateEl.innerText = `A+ Setup Ready • Confirm Digit ${r.digitInfo.entryDigit} on Chart`;
        stateEl.className = 'text-[10px] text-cyan-300 font-bold';
    } else {
        stateEl.innerText = r.waitReason || 'Waiting for setup';
        stateEl.className = 'text-[10px] text-slate-400';
    }

    document.getElementById('box-contract').innerText = `${r.direction} • ${r.execTfMinutes}m`;
    document.getElementById('box-duration').innerText = `${r.durationText} (${r.exactTicks}t / ${r.exactMinutes}m)`;

    document.getElementById('box-entry-digit').innerText = `Digit ${r.digitInfo.entryDigit}`;
    document.getElementById('box-confirm-digits').innerText = `Set: ${r.digitInfo.targetDigits.join(', ')}`;

    document.getElementById('box-entry-price').innerText = `Entry: ${r.entryPrice.toFixed(r.decimals)}`;
    document.getElementById('box-sl-tp').innerText = `SL: ${r.stopLoss.toFixed(r.decimals)} • TP: ${r.takeProfit.toFixed(r.decimals)}`;

    document.getElementById('box-rsi-adx').innerText = `RSI ${r.rsi} • ADX ${r.adxInfo.adx}`;
    document.getElementById('box-rvol-atr').innerText = `RVOL ${r.volInfo.rvol}x • ATR ${r.atr.toFixed(r.decimals)}`;

    const last10 = (digitsBySymbol[asset.symbol] || []).slice(-10);
    const strip = document.getElementById('digit-strip');
    if (strip) {
        strip.innerHTML = last10.map(d => {
            const isTarget = r.digitInfo.targetDigits.includes(d);
            const isEntry = d === r.digitInfo.entryDigit;
            const cls = isEntry
                ? 'bg-emerald-500 text-slate-950 border-fxgreen ring-2 ring-fxgreen/60'
                : isTarget
                    ? 'bg-emerald-950 text-fxgreen border-fxgreen/50'
                    : 'bg-slate-950 text-slate-400 border-slate-700';
            return `<span class="w-6 h-6 rounded-md border flex items-center justify-center text-[11px] font-black ${cls}">${d}</span>`;
        }).join('');
    }

    document.getElementById('chart-header-label').innerText =
        `Live Chart: ${asset.name} (${asset.symbol}) • ${r.execTfMinutes}m`;
}

function drawCandleChart() {
    const canvas = document.getElementById('live-candle-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const r = resultsBySymbol[activeSymbol];
    if (!r || !r.series?.candles?.length) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const n = 45;
    const candles = r.series.candles.slice(-n);
    const ema9 = r.series.ema9.slice(-n);
    const ema21 = r.series.ema21.slice(-n);
    const ema50 = r.series.ema50.slice(-n);
    const vwap = r.series.vwap.slice(-n);

    let minP = Infinity;
    let maxP = -Infinity;
    candles.forEach(c => {
        if (c.low < minP) minP = c.low;
        if (c.high > maxP) maxP = c.high;
    });
    const pad = Math.max(0.0001, (maxP - minP) * 0.12);
    minP -= pad;
    maxP += pad;

    const toY = (val) => h - 22 - ((val - minP) / Math.max(0.0001, maxP - minP)) * (h - 38);
    const stepX = (w - 24) / Math.max(1, candles.length);

    candles.forEach((c, idx) => {
        const x = 12 + idx * stepX;
        const bull = c.close >= c.open;
        ctx.strokeStyle = bull ? '#00ff88' : '#f43f5e';
        ctx.fillStyle = bull ? '#00ff88' : '#f43f5e';
        ctx.lineWidth = 1.2;

        ctx.beginPath();
        ctx.moveTo(x + stepX * 0.4, toY(c.high));
        ctx.lineTo(x + stepX * 0.4, toY(c.low));
        ctx.stroke();

        const top = Math.min(toY(c.open), toY(c.close));
        const barH = Math.max(2, Math.abs(toY(c.close) - toY(c.open)));
        ctx.fillRect(x + stepX * 0.12, top, Math.max(3, stepX * 0.56), barH);
    });

    const plotLine = (arr, color) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        arr.forEach((val, idx) => {
            const x = 12 + idx * stepX + stepX * 0.4;
            const y = toY(val);
            if (idx === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
        });
        ctx.stroke();
    };

    plotLine(ema9, '#fbbf24');
    plotLine(ema21, '#38bdf8');
    plotLine(ema50, '#a855f7');
    plotLine(vwap, '#f43f5e');
}

function selectMarket(symbol) {
    activeSymbol = symbol;
    renderMarketList();
    renderTicket();
    drawCandleChart();
}

function setGroup(grp) {
    selectedGroup = grp;
    ['all', 'volatility', 'volatility_1s', 'jump'].forEach(k => {
        const btn = document.getElementById(`grp-${k}`);
        if (!btn) return;
        btn.className = k === grp
            ? 'bg-emerald-500 text-slate-950 font-black py-1.5 rounded-lg'
            : 'bg-slate-900 text-slate-300 border border-slate-800 py-1.5 rounded-lg';
    });
    const pool = grp === 'all' ? MARKETS : MARKETS.filter(m => m.group === grp);
    if (pool.length && !pool.some(m => m.symbol === activeSymbol)) {
        selectMarket(pool[0].symbol);
    } else {
        renderMarketList();
    }
}

function rotateNextAsset() {
    const pool = selectedGroup === 'all' ? MARKETS : MARKETS.filter(m => m.group === selectedGroup);
    if (!pool.length) return;
    const idx = pool.findIndex(m => m.symbol === activeSymbol);
    selectMarket(pool[(idx + 1) % pool.length].symbol);
}

function onTfOrRuleChange() {
    scanAll();
}

function copySimpleSignal() {
    const asset = MARKETS.find(m => m.symbol === activeSymbol) || MARKETS[3];
    const r = resultsBySymbol[asset.symbol];
    if (!r) return;
    const txt = [
        `${asset.name} (${asset.symbol}) — ${r.direction} (${r.contract})`,
        `Candle TF: ${r.execTfMinutes}m (HTF ${r.htfMinutes}m) | Duration: ${r.durationText} (${r.exactTicks} Ticks / ${r.exactMinutes}m)`,
        `Entry Point Digit: ${r.digitInfo.entryDigit} | Confirm Digits: [${r.digitInfo.targetDigits.join(', ')}]`,
        `Entry: ${r.entryPrice.toFixed(r.decimals)} | SL (1.5x ATR): ${r.stopLoss.toFixed(r.decimals)} | TP (3.0x ATR): ${r.takeProfit.toFixed(r.decimals)}`,
        `RSI: ${r.rsi} | ADX(14): ${r.adxInfo.adx} | RVOL: ${r.volInfo.rvol}x | Score: ${r.score}/100`
    ].join('\n');
    navigator.clipboard?.writeText(txt);
    logGhost('GHOST-COPY', `Copied ${asset.symbol} ${r.direction} (Digit ${r.digitInfo.entryDigit}).`, 'cyan');
    alert(`Copied:\n\n${txt}`);
}

function boot() {
    initSeedData();
    renderGhostLog();
    scanAll();
    connectFeed();
    startGhostOneMinuteLoad();
    setInterval(updateFeedBadge, 4000);
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
} else {
    boot();
}
