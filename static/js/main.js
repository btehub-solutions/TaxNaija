// TaxNaija Application Logic

const formatCurrency = (val) => new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN' }).format(val);
const parseCurrency = (val) => parseFloat(String(val).replace(/,/g, '')) || 0;

// --- Dynamic Input Currency Formatting ---
document.querySelectorAll('.currency-input').forEach(input => {
    input.addEventListener('input', (e) => {
        let val = e.target.value.replace(/,/g, '').replace(/[^\d.]/g, '');
        if (val) {
            const parts = val.split('.');
            parts[0] = parseInt(parts[0] || '0', 10).toLocaleString('en-US');
            e.target.value = parts.join('.');
        } else {
            e.target.value = '';
        }
    });
});


// --- PAYE Tax Classifier Logic ---
const payeGrossInput = document.getElementById('paye-gross');
const payeModeBtns = document.querySelectorAll('#paye-mode-toggle .toggle-btn');
const payeDetailedFields = document.getElementById('paye-detailed-fields');

const payePension = document.getElementById('paye-pension');
const payeNhis = document.getElementById('paye-nhis');
const payeNhf = document.getElementById('paye-nhf');
const payeCra = document.getElementById('paye-cra');
const payeOther = document.getElementById('paye-other');

const lblBasic = document.getElementById('lbl-basic');
const lblPension = document.getElementById('lbl-pension');
const lblNhis = document.getElementById('lbl-nhis');
const lblNhf = document.getElementById('lbl-nhf');
const lblCra = document.getElementById('lbl-cra');
const lblTotalReliefs = document.getElementById('lbl-total-reliefs');

let isDetailedMode = false;

// Toggle modes
if (payeModeBtns.length > 0) {
    payeModeBtns.forEach(btn => {
        btn.addEventListener('click', (e) => {
            payeModeBtns.forEach(b => b.classList.remove('active'));
            e.target.classList.add('active');
            isDetailedMode = e.target.dataset.mode === 'detailed';
            
            if (isDetailedMode) {
                payeDetailedFields.classList.remove('hide');
            } else {
                payeDetailedFields.classList.add('hide');
            }
            updatePayeLive();
        });
    });

    payeGrossInput.addEventListener('input', updatePayeLive);
    payeOther.addEventListener('input', updatePayeLive);

    // Track manual overrides
    [payePension, payeNhis, payeNhf].forEach(input => {
        input.addEventListener('input', () => {
            input.classList.add('manual-override');
            updatePayeLive();
        });
    });

    const btnResetReliefs = document.getElementById('btn-reset-reliefs');
    if (btnResetReliefs) {
        btnResetReliefs.addEventListener('click', (e) => {
            e.preventDefault();
            [payePension, payeNhis, payeNhf].forEach(input => {
                input.classList.remove('manual-override');
                input.value = "";
            });
            updatePayeLive();
        });
    }

    document.getElementById('btn-classify-paye').addEventListener('click', classifyPayeTax);
}

function triggerFlash(el) {
    if (!el) return;
    el.classList.remove('flash-animation');
    void el.offsetWidth;
    el.classList.add('flash-animation');
}

function getReliefs(gross) {
    const basic = 0.6 * gross;
    
    const autoPension = 0.08 * basic;
    const autoNhis = 0.05 * basic;
    const autoNhf = 0.025 * basic;
    const autoCra = Math.max(200000, 0.01 * gross) + (0.2 * gross);

    // Use override if manually edited, else auto value
    let pension = payePension.classList.contains('manual-override') && payePension.value ? parseCurrency(payePension.value) : autoPension;
    let nhis = payeNhis.classList.contains('manual-override') && payeNhis.value ? parseCurrency(payeNhis.value) : autoNhis;
    let nhf = payeNhf.classList.contains('manual-override') && payeNhf.value ? parseCurrency(payeNhf.value) : autoNhf;
    let other = payeOther ? parseCurrency(payeOther.value) : 0;
    
    let cra = autoCra;

    return { 
        basic,
        autoPension, autoNhis, autoNhf, autoCra,
        pension, nhis, nhf, cra, other,
        total: pension + nhis + nhf + cra + other 
    };
}

function updatePayeLive() {
    const gross = parseCurrency(payeGrossInput.value);
    const reliefs = getReliefs(gross);
    
    // Update labels
    lblBasic.innerText = formatCurrency(reliefs.basic);
    lblPension.innerText = formatCurrency(reliefs.autoPension);
    lblNhis.innerText = formatCurrency(reliefs.autoNhis);
    lblNhf.innerText = formatCurrency(reliefs.autoNhf);
    lblCra.innerText = formatCurrency(reliefs.autoCra);
    lblTotalReliefs.innerText = formatCurrency(reliefs.total);

    // Update overrides & placeholders
    if (gross > 0) {
        if (!payePension.classList.contains('manual-override')) payePension.value = "";
        payePension.placeholder = `Auto: ${formatCurrency(reliefs.autoPension)}`;
        
        if (!payeNhis.classList.contains('manual-override')) payeNhis.value = "";
        payeNhis.placeholder = `Auto: ${formatCurrency(reliefs.autoNhis)}`;
        
        if (!payeNhf.classList.contains('manual-override')) payeNhf.value = "";
        payeNhf.placeholder = `Auto: ${formatCurrency(reliefs.autoNhf)}`;
        
        payeCra.value = formatCurrency(reliefs.autoCra);
        
        if (isDetailedMode) {
            triggerFlash(lblTotalReliefs);
        }
    } else {
        payePension.placeholder = ""; payeNhis.placeholder = ""; payeNhf.placeholder = ""; payeCra.value = "";
    }
}

async function classifyPayeTax() {
    const gross = parseCurrency(payeGrossInput.value);
    const resultsCard = document.getElementById('paye-results');
    
    if (gross <= 0) {
        resultsCard.innerHTML = `<div style="padding: 2rem; color: var(--danger);">Please enter a valid gross income.</div>`;
        return;
    }

    const empType = document.getElementById('paye-emp-type') ? document.getElementById('paye-emp-type').value : 'Salaried';
    const state = document.getElementById('paye-state') ? document.getElementById('paye-state').value : 'Lagos';
    const dependants = document.getElementById('paye-dependants') ? parseInt(document.getElementById('paye-dependants').value) || 0 : 0;
    const rent = document.getElementById('paye-rent') ? parseCurrency(document.getElementById('paye-rent').value) : 0;
    
    // Use the correctly sourced reliefs (including overrides or defaults)
    const reliefs = getReliefs(gross);
    const totalReliefs = reliefs.total;
    const pension = reliefs.pension;

    // Show Skeleton loading state
    resultsCard.innerHTML = `
        <div style="text-align: left;">
            <div class="skeleton skeleton-title"></div>
            <div class="skeleton skeleton-text"></div>
            <div class="skeleton skeleton-text"></div>
            <div class="skeleton skeleton-block"></div>
        </div>
    `;

    try {
        const response = await fetch('/api/classify', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                annual_income: gross,
                employment_type: empType,
                num_dependants: dependants,
                rent_paid: rent,
                pension_contribution: pension,
                state: state
            })
        });

        const data = await response.json();

        if (data.success) {
            let taxable = gross - totalReliefs;
            if (taxable < 0) taxable = 0;

            // Progressive Band calculation for the breakdown (Nigerian Tax Law)
            let taxSteps = [];
            let tax = 0;
            let balance = taxable;

            const bands = [
                { limit: 300000, rate: 0.07, label: 'First ₦300k' },
                { limit: 300000, rate: 0.11, label: 'Next ₦300k' },
                { limit: 500000, rate: 0.15, label: 'Next ₦500k' },
                { limit: 500000, rate: 0.19, label: 'Next ₦500k' },
                { limit: 1600000, rate: 0.21, label: 'Next ₦1.6m' },
                { limit: Infinity, rate: 0.24, label: 'Above ₦3.2m' }
            ];

            bands.forEach(band => {
                if (balance > 0) {
                    const amt = Math.min(band.limit, balance);
                    const stepTax = amt * band.rate;
                    tax += stepTax;
                    taxSteps.push(`<li>${band.label} at ${(band.rate * 100).toFixed(0)}% = ${formatCurrency(stepTax)}</li>`);
                    balance -= amt;
                }
            });
            const mathBreakdown = `<ul style="list-style:none; padding: 0.5rem 0; font-size: 0.8rem; color: var(--text-muted); border-top: 1px dotted var(--border); margin-top: 0.5rem;">${taxSteps.join('')}</ul>`;

            
            if (data.prediction === 0 || gross <= 800000) {
                // Exempt
                resultsCard.innerHTML = `
                    <div>
                        <span class="material-icons-outlined" style="font-size: 5rem; color: var(--secondary); margin-bottom: 1rem;">verified</span>
                        <div class="result-exempt">Exempt from PAYE</div>
                        <p style="margin-top: 1rem;">Model Confidence: ${data.confidence.toFixed(1)}%</p>
                        <div class="results-box">
                            <div style="display: flex; justify-content: space-between;"><span>Taxable Income:</span> <span>₦0.00</span></div>
                            <div style="display: flex; justify-content: space-between; font-weight: bold; color: var(--primary); margin-top: 0.5rem; border-top: 1px solid var(--border); padding-top: 0.5rem;"><span>Annual Tax:</span> <span>₦0.00</span></div>
                        </div>
                    </div>
                `;
            } else {
                // Liable
                resultsCard.innerHTML = `
                    <div>
                        <span class="material-icons-outlined" style="font-size: 5rem; color: var(--primary); margin-bottom: 1rem;">receipt_long</span>
                        <div class="result-tax">Taxable Status (Liable)</div>
                        <p style="margin-top: 0.5rem; font-size: 0.9rem; color: var(--text-muted);">Model Confidence: ${data.confidence.toFixed(1)}%</p>
                        <div class="results-box">
                            <div style="display: flex; justify-content: space-between; margin-bottom: 0.5rem;"><span>Gross Income:</span> <span>${formatCurrency(gross)}</span></div>
                            <div style="display: flex; justify-content: space-between; margin-bottom: 0.25rem;">
                                <span>Total Reliefs:</span> 
                                <span>${formatCurrency(totalReliefs)}</span>
                            </div>
                            <p style="font-size: 0.75rem; color: var(--secondary); margin-bottom: 0.5rem;">(CRA: ${formatCurrency(reliefs.cra)} + Pension: ${formatCurrency(reliefs.pension)} + Health/Housing)</p>
                            
                            <div style="display: flex; justify-content: space-between; margin-bottom: 0.5rem;"><span>Taxable Income:</span> <span>${formatCurrency(taxable)}</span></div>
                            
                            <div style="display: flex; justify-content: space-between; font-size: 1.25rem; font-weight: bold; color: var(--primary); margin-top: 1rem; border-top: 1px solid var(--border); padding-top: 1rem;">
                                <span>Annual Tax:</span> <span>${formatCurrency(tax)}</span>
                            </div>
                            <div style="margin-top: 0.5rem;">
                                <p style="font-size: 0.8rem; font-weight: 600; color: var(--text-main); cursor: pointer;" onclick="this.nextElementSibling.classList.toggle('hide')">View Math Breakdown ▾</p>
                                <div id="tax-math" class="hide">${mathBreakdown}</div>
                            </div>
                            <div style="display: flex; justify-content: space-between; font-weight: bold; color: var(--secondary); margin-top: 0.5rem;">
                                <span>Monthly Tax:</span> <span>${formatCurrency(tax/12)}</span>
                            </div>
                            <div style="display: flex; justify-content: space-between; font-size: 0.85rem; color: var(--text-muted); margin-top: 0.5rem;">
                                <span>Effective Tax Rate:</span> <span>${((tax/gross)*100).toFixed(2)}%</span>
                            </div>
                        </div>
                    </div>
                `;
            }
        } else {
            resultsCard.innerHTML = `<div style="padding: 2rem; color: var(--danger);">Prediction error: ${data.error}</div>`;
        }
    } catch (err) {
        console.error(err);
        resultsCard.innerHTML = `<div style="padding: 2rem; color: var(--danger);">Failed to connect to prediction API. Make sure the server is running.</div>`;
    }
}

// --- Business Tax Predictor ---
const bizTurnoverInput = document.getElementById('biz-turnover');
const bizProfitInput = document.getElementById('biz-profit');
const bizVatRegInput = document.getElementById('biz-vat-registered');
const bizCapAllowInput = document.getElementById('biz-cap-allowance');

if (bizTurnoverInput && bizProfitInput) {
    [bizTurnoverInput, bizProfitInput, bizVatRegInput, bizCapAllowInput].forEach(el => {
        el.addEventListener('input', updateBizLive);
    });
}

function updateBizLive() {
    const turnover = parseCurrency(bizTurnoverInput.value);
    const profit = parseCurrency(bizProfitInput.value);
    const vatReg = bizVatRegInput ? parseInt(bizVatRegInput.value) : 1;
    const capAllow = parseCurrency(bizCapAllowInput.value);

    const assessableProfit = Math.max(0, profit - capAllow);
    
    // CIT Calculation (matches app.py)
    let cit = 0;
    if (turnover >= 25000000 && turnover <= 100000000) cit = assessableProfit * 0.20;
    else if (turnover > 100000000) cit = assessableProfit * 0.30;

    // Education Tax (EDT) - 3% (Recently increased from 2.5%)
    const edt = assessableProfit * 0.03;

    // VAT (matches app.py)
    const vat = vatReg ? (turnover * 0.075) : 0;
    
    // Dev Levy (matches app.py)
    const dev = assessableProfit > 0 && cit > 0 ? (assessableProfit * (cit / assessableProfit * (4/30))) : 0;

    const total = cit + vat + dev + edt;

    // Update the Summary Table labels in the form
    document.getElementById('lbl-biz-assessable').innerText = formatCurrency(assessableProfit);
    document.getElementById('lbl-biz-cit').innerText = formatCurrency(cit);
    document.getElementById('lbl-biz-edt').innerText = formatCurrency(edt);
    document.getElementById('lbl-biz-vat').innerText = formatCurrency(vat);
    document.getElementById('lbl-biz-dev').innerText = formatCurrency(dev);
    document.getElementById('lbl-biz-total').innerText = formatCurrency(total);

    const exemptNotice = document.getElementById('biz-exempt-notice');
    if (turnover > 0 && turnover < 25000000) {
        exemptNotice.classList.remove('hide');
    } else {
        exemptNotice.classList.add('hide');
    }

    // Update result column synchronously for instant feedback
    if (turnover > 0 || profit > 0) {
        document.getElementById('biz-placeholder').classList.add('hide');
        document.getElementById('biz-charts-container').classList.remove('hide');
        
        document.getElementById('biz-cit').innerHTML = `${formatCurrency(cit)} <span style="font-size: 0.7rem; color: var(--text-muted);">${cit <= 0 && turnover > 0 ? '(Exempt: Turnover < ₦25M)' : ''}</span>`;
        document.getElementById('biz-vat').innerHTML = `${formatCurrency(vat)} <span style="font-size: 0.7rem; color: var(--text-muted);">(7.5% of Turnover${vatReg ? '' : ' - Not Reg'})</span>`;
        document.getElementById('biz-dev').innerText = formatCurrency(dev);
        document.getElementById('biz-total-tax').innerText = formatCurrency(total);
    }
}

let bizChartInstance = null;
const btnPredictBiz = document.getElementById('btn-predict-biz');

if (btnPredictBiz) {
    btnPredictBiz.addEventListener('click', async () => {
        const turnover = parseCurrency(document.getElementById('biz-turnover').value);
        const profit = parseCurrency(document.getElementById('biz-profit').value);
        const capAllow = parseCurrency(document.getElementById('biz-cap-allowance').value);
        const bizType = document.getElementById('biz-type').value;
        const bizSector = document.getElementById('biz-sector').value;
        const bizEmployees = parseInt(document.getElementById('biz-employees').value) || 0;
        const bizYears = parseInt(document.getElementById('biz-years').value) || 0;
        const bizState = document.getElementById('biz-state') ? document.getElementById('biz-state').value : 'Lagos';
        const bizVatReg = document.getElementById('biz-vat-registered') ? parseInt(document.getElementById('biz-vat-registered').value) : 1;

        const resultsCard = document.getElementById('biz-results');
        const originalContent = resultsCard.innerHTML;

        document.getElementById('biz-placeholder').classList.add('hide');
        
        // Show Skeleton loading state
        resultsCard.innerHTML = `
            <div style="text-align: left; width: 100%;">
                <div class="skeleton skeleton-chart"></div>
                <div class="skeleton skeleton-block"></div>
            </div>
        `;

        try {
            const response = await fetch('/api/predict-business', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    annual_turnover: turnover,
                    annual_profit: profit,
                    num_employees: bizEmployees,
                    years_in_operation: bizYears,
                    capital_allowance: capAllow,
                    vat_registered: bizVatReg,
                    business_type: bizType,
                    sector: bizSector,
                    state: bizState
                })
            });

            const data = await response.json();

            if (data.success) {
                const totalTax = data.predicted_total_tax;
                const { cit, dev_levy, vat, edt } = data.breakdown;

                // Restore HTML structure
                resultsCard.innerHTML = originalContent;
                document.getElementById('biz-placeholder').classList.add('hide');
                document.getElementById('biz-charts-container').classList.remove('hide');

                document.getElementById('biz-cit').innerHTML = `${formatCurrency(cit)} <span style="font-size: 0.7rem; color: var(--text-muted);">${cit <= 0 && turnover > 0 ? '(Exempt: Turnover < ₦25M)' : ''}</span>`;
                document.getElementById('biz-edt-final').innerText = formatCurrency(edt);
                document.getElementById('biz-vat').innerHTML = `${formatCurrency(vat)} <span style="font-size: 0.7rem; color: var(--text-muted);">(7.5% of Turnover)</span>`;
                document.getElementById('biz-dev').innerText = formatCurrency(dev_levy);
                document.getElementById('biz-total-tax').innerText = formatCurrency(totalTax);

                renderBizChart([cit, edt, dev_levy, vat]);
            } else {
                console.error(data.error);
                resultsCard.innerHTML = originalContent;
                document.getElementById('biz-total-tax').innerHTML = `<span style="color: var(--danger); font-size: 0.9rem;">Error: ${data.error.substring(0, 20)}</span>`;
            }
        } catch (err) {
            console.error(err);
            resultsCard.innerHTML = originalContent;
            document.getElementById('biz-total-tax').innerHTML = `<span style="color: var(--danger); font-size: 0.9rem;">Connection Error</span>`;
        }
    });
}

function renderBizChart(data) {
    const ctx = document.getElementById('bizTaxChart').getContext('2d');
    if (bizChartInstance) bizChartInstance.destroy();

    bizChartInstance = new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels: ['CIT', 'EDT', 'Dev Levy', 'VAT'],
            datasets: [{
                data: data,
                backgroundColor: ['#0ea5e9', '#f59e0b', '#3b82f6', '#22c55e'],
                borderWidth: 0,
                hoverOffset: 4
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: '70%',
            plugins: { 
                legend: { position: 'bottom', labels: { usePointStyle: true, padding: 20 } },
                tooltip: {
                    backgroundColor: 'rgba(15, 23, 42, 0.9)',
                    titleFont: { size: 14, family: 'Inter' },
                    bodyFont: { size: 13, family: 'Inter' },
                    padding: 12,
                    cornerRadius: 8
                }
            }
        }
    });
}

// --- Dashboard Logic ---
const dashboardCharts = document.querySelectorAll('.dashboard-charts-section');
const toggleChartsBtn = document.getElementById('toggle-charts');

if (toggleChartsBtn) {
    toggleChartsBtn.addEventListener('click', () => {
        dashboardCharts.forEach(el => el.classList.toggle('hide'));
    });

    // Render static charts
    const exemptCtx = document.getElementById('exemptPieChart').getContext('2d');
    new Chart(exemptCtx, {
        type: 'pie',
        data: {
            labels: ['Exempt', 'Taxable'],
            datasets: [{ data: [145, 168], backgroundColor: ['#22c55e', '#ef4444'] }]
        },
        options: { responsive: true, maintainAspectRatio: false }
    });

    const incomeCtx = document.getElementById('incomeBarChart').getContext('2d');
    new Chart(incomeCtx, {
        type: 'bar',
        data: {
            labels: ['< 800k', '800k - 2m', '2m - 5m', '5m - 10m', '> 10m'],
            datasets: [{
                label: 'Employees',
                data: [145, 60, 50, 40, 18],
                backgroundColor: '#0f172a'
            }]
        },
        options: { responsive: true, maintainAspectRatio: false }
    });

    const avgCtx = document.getElementById('avgTaxBarChart').getContext('2d');
    new Chart(avgCtx, {
        type: 'bar',
        data: {
            labels: ['800k - 2m', '2m - 5m', '5m - 10m', '> 10m'],
            datasets: [{
                label: 'Average Annual Tax (₦)',
                data: [150000, 450000, 1200000, 3500000],
                backgroundColor: '#3b82f6'
            }]
        },
        options: { responsive: true, maintainAspectRatio: false }
    });
}
