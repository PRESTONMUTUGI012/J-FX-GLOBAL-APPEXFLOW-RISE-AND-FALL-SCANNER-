class RiseFallConfluenceEngine {
    static getDecimals(asset) {
        return typeof asset.pip === 'number' && !isNaN(asset.pip) ? asset.pip : 3;
    }

    static emaSeries(values, period) {
        if (!Array.isArray(values) || values.length === 0) return [];
        const k = 2 / (period + 1);
        const out = [values[0]];
        for (let i = 1; i < values.length; i++) {
            out.push(values[i] * k + out[i - 1] * (1 - k));
        }
        return out;
    }

    static vwapSeries(candles) {
        if (!Array.isArray(candles) || candles.length === 0) return [];
        let cumPV = 0;
        let cumActivity = 0;
        return candles.map(c => {
            const typical = ((c.high ?? c.close) + (c.low ?? c.close) + c.close) / 3;
            const activity = Math.max(1, Number(c.activity ?? c.ticksInBar ?? 1));
            cumPV += typical * activity;
            cumActivity += activity;
            return cumPV / cumActivity;
        });
    }

    static atrSeries(candles, period = 14) {
        if (!Array.isArray(candles) || candles.length < 2) return [0.5];
        const trs = [Math.max(0.01, (candles[0].high ?? candles[0].close) - (candles[0].low ?? candles[0].close))];
        for (let i = 1; i < candles.length; i++) {
            const cur = candles[i];
            const prevClose = candles[i - 1].close;
            trs.push(Math.max(
                cur.high - cur.low,
                Math.abs(cur.high - prevClose),
                Math.abs(cur.low - prevClose)
            ));
        }
        const out = [];
        for (let i = 0; i < trs.length; i++) {
            const slice = trs.slice(Math.max(0, i - period + 1), i + 1);
            out.push(slice.reduce((a, b) => a + b, 0) / Math.max(1, slice.length));
        }
        return out;
    }

    static rsiSeries(closes, period = 14) {
        if (!Array.isArray(closes) || closes.length < 2) return [50.0];
        const out = [50.0];
        for (let idx = 1; idx < closes.length; idx++) {
            const start = Math.max(1, idx - period + 1);
            let gains = 0;
            let losses = 0;
            const n = Math.max(1, idx - start + 1);
            for (let i = start; i <= idx; i++) {
                const diff = closes[i] - closes[i - 1];
                if (diff > 0) gains += diff;
                else losses += Math.abs(diff);
            }
            const avgGain = gains / n;
            const avgLoss = losses / n;
            if (avgLoss === 0) out.push(avgGain === 0 ? 50.0 : 100.0);
            else {
                const rs = avgGain / avgLoss;
                out.push(Number((100 - (100 / (1 + rs))).toFixed(1)));
            }
        }
        return out;
    }

    static adx(candles, period = 14, smoothing = 14) {
        if (!Array.isArray(candles) || candles.length < period + 2) {
            return { adx: 26.0, plusDI: 27.0, minusDI: 16.0 };
        }
        const plusDM = [];
        const minusDM = [];
        const trs = [];
        for (let i = 1; i < candles.length; i++) {
            const up = candles[i].high - candles[i - 1].high;
            const dn = candles[i - 1].low - candles[i].low;
            plusDM.push(up > dn && up > 0 ? up : 0);
            minusDM.push(dn > up && dn > 0 ? dn : 0);
            trs.push(Math.max(
                candles[i].high - candles[i].low,
                Math.abs(candles[i].high - candles[i - 1].close),
                Math.abs(candles[i].low - candles[i - 1].close)
            ));
        }
        const dxList = [];
        let lastPdi = 25;
        let lastMdi = 18;
        for (let endIdx = period; endIdx <= trs.length; endIdx++) {
            const start = Math.max(0, endIdx - period);
            const trSum = trs.slice(start, endIdx).reduce((a, b) => a + b, 0) || 1;
            const pSum = plusDM.slice(start, endIdx).reduce((a, b) => a + b, 0);
            const mSum = minusDM.slice(start, endIdx).reduce((a, b) => a + b, 0);
            const pdi = (pSum / trSum) * 100;
            const mdi = (mSum / trSum) * 100;
            lastPdi = pdi;
            lastMdi = mdi;
            const denom = pdi + mdi;
            dxList.push(denom > 0 ? (Math.abs(pdi - mdi) / denom) * 100 : 0);
        }
        const smooth = dxList.slice(-smoothing);
        const avgDx = smooth.reduce((a, b) => a + b, 0) / Math.max(1, smooth.length);
        const adxVal = Number(Math.min(85, Math.max(10, avgDx + 10)).toFixed(1));
        return { adx: adxVal, plusDI: Number(lastPdi.toFixed(1)), minusDI: Number(lastMdi.toFixed(1)) };
    }

    static rvol(candles, maPeriod = 20) {
        if (!Array.isArray(candles) || candles.length === 0) return { rvol: 1.0, rising: false };
        const acts = candles.map(c => Math.max(1, Number(c.activity ?? c.ticksInBar ?? 1)));
        const cur = acts[acts.length - 1];
        const prevSlice = acts.slice(-maPeriod - 1, -1);
        const avg = prevSlice.length ? prevSlice.reduce((a, b) => a + b, 0) / prevSlice.length : cur;
        const prev = acts.length >= 2 ? acts[acts.length - 2] : cur;
        return { rvol: Number((cur / Math.max(1, avg)).toFixed(2)), rising: cur >= prev };
    }

    static pickEntryDigit(direction, recentDigits, rsiVal, adxVal) {
        const targetDigits = direction === 'RISE' ? [1, 3, 5, 7, 9] : [0, 2, 4, 6, 8];
        const counts = Array(10).fill(0);
        recentDigits.slice(-25).forEach(d => {
            if (typeof d === 'number' && d >= 0 && d <= 9) counts[d]++;
        });

        let entryDigit = targetDigits[0];
        let bestCount = -1;
        targetDigits.forEach(d => {
            if (counts[d] > bestCount) {
                bestCount = counts[d];
                entryDigit = d;
            }
        });
        if (bestCount <= 0) {
            entryDigit = targetDigits[Math.abs(Math.round(rsiVal + adxVal)) % targetDigits.length];
        }

        const last3 = recentDigits.slice(-3);
        const hitCount = last3.filter(d => targetDigits.includes(d)).length;
        const digitReady = last3.length >= 2 && hitCount >= 2;

        return { targetDigits, entryDigit, last3, hitCount, digitReady };
    }

    static evaluate({
        asset,
        candles,
        recentDigits = [],
        execTfMinutes = 1,
        htfMinutes = 5,
        rsiPeriod = 14,
        minAdx = 25,
        minRvol = 1.5,
        durationMode = 'auto',
        guards = {}
    }) {
        const decimals = this.getDecimals(asset);
        const closes = candles.map(c => c.close);
        const lastBar = candles[candles.length - 1] || {};
        const prevBar = candles[candles.length - 2] || lastBar;
        const entryPrice = Number(lastBar.close) || Number(asset.base) || 100;

        const htfStep = Math.max(2, Math.round(htfMinutes / Math.max(1, execTfMinutes)));
        const htfCloses = [];
        for (let i = htfStep - 1; i < closes.length; i += htfStep) {
            htfCloses.push(closes[i]);
        }
        if (!htfCloses.length) htfCloses.push(entryPrice);
        const htfEma200Arr = this.emaSeries(htfCloses, 200);
        const htfEma200 = htfEma200Arr[htfEma200Arr.length - 1];
        const htfPrice = htfCloses[htfCloses.length - 1];

        const ema9Arr = this.emaSeries(closes, 9);
        const ema21Arr = this.emaSeries(closes, 21);
        const ema50Arr = this.emaSeries(closes, 50);
        const ema200Arr = this.emaSeries(closes, 200);
        const vwapArr = this.vwapSeries(candles.slice(-60));
        const rsiArr = this.rsiSeries(closes, rsiPeriod);
        const atrArr = this.atrSeries(candles, 14);

        const ema9 = ema9Arr[ema9Arr.length - 1];
        const ema21 = ema21Arr[ema21Arr.length - 1];
        const ema50 = ema50Arr[ema50Arr.length - 1];
        const ema200 = ema200Arr[ema200Arr.length - 1];
        const prevEma9 = ema9Arr[ema9Arr.length - 2] ?? ema9;
        const vwap = vwapArr[vwapArr.length - 1] ?? entryPrice;
        const rsi = rsiArr[rsiArr.length - 1];
        const prevRsi = rsiArr[rsiArr.length - 2] ?? rsi;
        const atr = atrArr[atrArr.length - 1];
        const prevAtr = atrArr[atrArr.length - 2] ?? atr;
        const atrRising = atr >= prevAtr;

        const adxInfo = this.adx(candles, 14, 14);
        const volInfo = this.rvol(candles, 20);

        const bullStack = entryPrice > ema200 && ema9 > ema21 && ema21 > ema50;
        const bearStack = entryPrice < ema200 && ema9 < ema21 && ema21 < ema50;

        const direction = (bullStack || (!bearStack && adxInfo.plusDI >= adxInfo.minusDI)) ? 'RISE' : 'FALL';
        const contract = direction === 'RISE' ? 'CALL' : 'PUT';
        const digitInfo = this.pickEntryDigit(direction, recentDigits, rsi, adxInfo.adx);

        const isBullBar = entryPrice > (lastBar.open ?? entryPrice);
        const isBearBar = entryPrice < (lastBar.open ?? entryPrice);

        const pullbackOk = direction === 'RISE'
            ? ((lastBar.low ?? entryPrice) <= ema21 * 1.0015 || (lastBar.low ?? entryPrice) <= vwap * 1.0015 || (prevBar.low ?? entryPrice) <= ema21 * 1.0015) && (lastBar.close ?? entryPrice) >= ema50
            : ((lastBar.high ?? entryPrice) >= ema21 * 0.9985 || (lastBar.high ?? entryPrice) >= vwap * 0.9985 || (prevBar.high ?? entryPrice) >= ema21 * 0.9985) && (lastBar.close ?? entryPrice) <= ema50;

        const triggerOk = direction === 'RISE'
            ? (isBullBar && entryPrice >= ema9 && prevEma9 <= ema9 * 1.002)
            : (isBearBar && entryPrice <= ema9 && prevEma9 >= ema9 * 0.998);

        const htfOk = direction === 'RISE' ? (htfPrice > htfEma200) : (htfPrice < htfEma200);
        const rsiNonExhausted = guards.rsiBand
            ? (direction === 'RISE' ? rsi < 70 : rsi > 30)
            : true;
        const barConfirmed = guards.barClose ? (lastBar.ticksInBar ?? 10) >= 8 : true;

        const trendPts = ((direction === 'RISE' ? bullStack && htfOk : bearStack && htfOk) ? 25 : 12)
            + ((!guards.pullback || pullbackOk) ? 10 : 3);
        const momPts = ((direction === 'RISE' ? (rsi > 50 && prevRsi <= 55) : (rsi < 50 && prevRsi >= 45)) ? 15 : 8)
            + (rsiNonExhausted ? 10 : 0);
        const strPts = adxInfo.adx > minAdx ? 20 : 9;
        const volPts = (volInfo.rvol > minRvol ? 12 : 5) + (atrRising ? 8 : 4);
        const score = Math.min(100, trendPts + momPts + strPts + volPts);

        let waitReason = null;
        if (!barConfirmed) waitReason = 'Wait for bar close confirmation';
        else if (!htfOk) waitReason = `Wait for ${htfMinutes}m trend alignment`;
        else if (guards.pullback && !pullbackOk) waitReason = 'Wait for 21 EMA/VWAP pullback';
        else if (!rsiNonExhausted) waitReason = `RSI ${rsi} in exhaustion zone`;
        else if (!triggerOk) waitReason = `Wait for candle close past 9 EMA`;
        else if (adxInfo.adx <= minAdx) waitReason = `ADX ${adxInfo.adx} below ${minAdx}`;
        else if (volInfo.rvol <= minRvol) waitReason = `RVOL ${volInfo.rvol}x below ${minRvol}x`;

        const isAPlus = !waitReason && score >= 85;

        const stopLoss = direction === 'RISE'
            ? Math.max(0.0001, entryPrice - (1.5 * atr))
            : entryPrice + (1.5 * atr);
        const takeProfit = direction === 'RISE'
            ? entryPrice + (3.0 * atr)
            : Math.max(0.0001, entryPrice - (3.0 * atr));

        const exactTicks = asset.group === 'volatility_1s' ? 10 : 5;
        const exactMinutes = execTfMinutes === 1 ? 3 : execTfMinutes;

        let durationText = `${exactTicks} Ticks / ${exactMinutes}m`;
        if (durationMode === '5t') durationText = '5 Ticks';
        else if (durationMode === '10t') durationText = '10 Ticks';
        else if (durationMode === '3m') durationText = '3 Mins';
        else if (durationMode === '5m') durationText = '5 Mins';

        return {
            direction,
            contract,
            isAPlus,
            waitReason,
            score,
            decimals,
            entryPrice,
            stopLoss,
            takeProfit,
            atr,
            atrRising,
            rsi,
            adxInfo,
            volInfo,
            digitInfo,
            exactTicks,
            exactMinutes,
            durationText,
            execTfMinutes,
            htfMinutes,
            series: {
                candles,
                ema9: ema9Arr,
                ema21: ema21Arr,
                ema50: ema50Arr,
                ema200: ema200Arr,
                vwap: vwapArr
            }
        };
    }
}
