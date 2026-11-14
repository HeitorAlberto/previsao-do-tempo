import { calculateCardCondition, getWeatherDescription, calculateDayPeriodsIcons, hasThunderstormCode } from './processamento.js';

function getTempColor(temp) {
    if (temp < 15) return '#007bff';     // Azul claro (< 15)
    if (temp <= 29) return '#000000';    // Preto (15 a 29)
    return '#df0000';                    // Vermelho escuro (>= 30)
}

function getPrecipColor(precip) {
    if (precip === 0 || precip === 0.0) return '#000000'; 
    if (precip <= 2) return '#006aff';                 
    if (precip < 10) return '#9d00ff';                 
    return '#df0000';                                           
}

function generateTurnSummary(turnHoursData) {
    if (!turnHoursData || turnHoursData.length === 0) return 'Dados indisponíveis para este turno.';

    const maxWind = Math.max(...turnHoursData.map(h => h.wind));
    const avgCloud = turnHoursData.reduce((sum, h) => sum + h.cloudcover, 0) / turnHoursData.length;
    const totalPrecip = turnHoursData.reduce((sum, h) => sum + h.precip, 0);

    const lightHours = turnHoursData.filter(h => h.precip > 0 && h.precip <= 2.0);
    const moderateHours = turnHoursData.filter(h => h.precip > 2.0 && h.precip < 10.0);
    const heavyHours = turnHoursData.filter(h => h.precip >= 10.0);

    const totalRainHours = lightHours.length + moderateHours.length + heavyHours.length;

    // Verifica se há trovoada em pelo menos uma hora do turno
    const hasThunder = turnHoursData.some(h => hasThunderstormCode(h.weathercode));

    const lines = [];

    // --- 1. CONDIÇÃO DE NUVENS ---
    let cloudText = '';
    if (avgCloud <= 20) {
        cloudText = 'Poucas nuvens';
    } else if (avgCloud <= 50) {
        cloudText = 'Nuvens esparsas';
    } else if (avgCloud <= 80) {
        cloudText = 'Muitas nuvens';
    } else {
        cloudText = 'Nublado';
    }

    if (hasThunder) {
        cloudText += ' ⚡';
    }

    lines.push(cloudText);

    // --- 2. CONDIÇÃO DE CHUVA ---
    let rainDescription = '';
    if (totalRainHours > 0) {
        if (heavyHours.length > 0) {
            if (heavyHours.length === 6) {
                rainDescription = 'Chuva forte persistente';
            } else {
                rainDescription = 'Momentos de chuva forte';
            }
        } else if (moderateHours.length > 0) {
            if (moderateHours.length === 6) {
                rainDescription = 'Chuva moderada persistente';
            } else if (moderateHours.length >= 3) {
                rainDescription = 'Pancadas de chuva moderada';
            } else {
                rainDescription = 'Momentos de chuva moderada';
            }
        } else if (lightHours.length > 0) {
            rainDescription = 'Pancadas de chuva leve';
        }
    } else {
        rainDescription = 'Sem chuva';
    }

    lines.push(rainDescription);

    // Mostra o acumulado atualizado apenas se houver precipitação maior que 0
    if (totalPrecip > 0) {
        lines.push(`Acumulado: ${totalPrecip.toFixed(1)} mm`);
    }

    // --- 3. CONDIÇÃO DE VENTOS ---
    if (maxWind >= 80) {
        lines.push(`Ventos intensos ⚠️`);
    } else if (maxWind >= 60) {
        lines.push(`Ventos fortes ⚠️`);
    } else if (maxWind >= 40) {
        lines.push(`Ventos moderados ⚠️`);
    }

    return lines.join('<br>');
}

export function renderHistory(history, onClick) {
    const historyContainer = document.getElementById('historyContainer');
    const historyList = document.getElementById('historyList');
    if (history.length === 0) { historyContainer.style.display = 'none'; return; }
    
    historyContainer.style.display = 'block';
    historyList.innerHTML = '';
    history.forEach(item => {
        const div = document.createElement('div');
        div.className = 'history-item';
        div.textContent = item.name;
        div.addEventListener('click', () => onClick(item));
        historyList.appendChild(div);
    });
}

function openHourlyModal(turnLabel, dateStr, dayNameShort, turnHoursData, currentDateTimeStr) {
    const existingModal = document.getElementById('hourlyModalOverlay');
    if (existingModal) existingModal.remove();

    const dateObj = new Date(dateStr + 'T00:00:00');
    const formattedDate = dateObj.toLocaleDateString('pt-BR');
    
    const modalTitleText = `${dayNameShort}: ${formattedDate} - ${turnLabel.split(' ')[0]}`;

    const overlay = document.createElement('div');
    overlay.id = 'hourlyModalOverlay';
    overlay.className = 'modal-overlay';

    const modalContent = document.createElement('div');
    modalContent.className = 'modal-content-box';

    const modalHeader = document.createElement('div');
    modalHeader.className = 'modal-header';
    modalHeader.innerHTML = `
        <h3>${modalTitleText}</h3>
        <button id="closeModalBtn" class="modal-close-btn">✕</button>
    `;

    const modalBody = document.createElement('div');
    modalBody.className = 'modal-body';

    if (turnHoursData.length === 0) {
        modalBody.innerHTML = '<div style="text-align: center; color: #6c757d;">Dados indisponíveis para este período.</div>';
    } else {
        turnHoursData.forEach(h => {
            const rowDiv = document.createElement('div');
            rowDiv.className = 'card-hourly-row';
            if (h.fullDateTime === currentDateTimeStr) {
                rowDiv.classList.add('current-hour-highlight');
            }

            const isNight = parseInt(h.hourStr.split(':')[0], 10) < 6 || parseInt(h.hourStr.split(':')[0], 10) >= 18;
            const condDesc = getWeatherDescription(h.cloudcover, h.weathercode, isNight);
            const precipFormatted = h.precip.toFixed(1);
            const tempColor = getTempColor(h.temp);
            const precipColor = getPrecipColor(h.precip);

            let condDisplay = condDesc.icon 
                ? `<div class="hourly-cond-wrapper"><img src="${condDesc.icon}" alt="${condDesc.text}" /><span>${condDesc.text}</span></div>`
                : `<span>${condDesc.text}</span>`;

            rowDiv.innerHTML = `
                <div class="hourly-time-label">${h.hourStr}</div>
                <div class="hourly-details-group">
                    <div class="weather-metric-div bg-condition hourly-metric-cell">${condDisplay}</div>
                    <div class="weather-metric-div bg-temp hourly-metric-cell"><span style="color: ${tempColor};">${h.temp}°C</span></div>
                    <div class="weather-metric-div bg-precip hourly-metric-cell"><span style="color: ${precipColor};">${precipFormatted} mm</span></div>
                    <div class="weather-metric-div bg-wind hourly-metric-cell"><span>${h.wind} km/h</span></div>
                </div>
            `;
            modalBody.appendChild(rowDiv);
        });
    }

    modalContent.appendChild(modalHeader);
    modalContent.appendChild(modalBody);
    overlay.appendChild(modalContent);
    document.body.appendChild(overlay);

    const closeModal = () => overlay.remove();
    document.getElementById('closeModalBtn').addEventListener('click', closeModal);
    overlay.addEventListener('click', (e) => {
        if (e.target === overlay) closeModal();
    });
}

export function renderForecast(data, cityName) {
    const container = document.getElementById('forecastContainer');
    const locationDiv = document.getElementById('currentLocationContainer');
    locationDiv.textContent = `Local: ${cityName}`;
    locationDiv.style.display = 'block';
    container.innerHTML = '';

    const days = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
    const daysShort = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
    
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = String(now.getMonth() + 1).padStart(2, '0');
    const currentDay = String(now.getDate()).padStart(2, '0');
    const currentHour = String(now.getHours()).padStart(2, '0');
    
    const todayStr = `${currentYear}-${currentMonth}-${currentDay}`;
    const currentDateTimeStr = `${todayStr}T${currentHour}:00`;

    data.daily.time.forEach((dateStr, index) => {
        const dateObj = new Date(dateStr + 'T00:00:00');
        const dayName = days[dateObj.getDay()];
        const dayNameShort = daysShort[dateObj.getDay()];
        
        const card = document.createElement('div');
        card.className = 'forecast-card';

        const header = document.createElement('div');
        header.className = `card-header-div ${[0, 6].includes(dateObj.getDay()) ? 'weekend-header' : ''}`;
        header.textContent = `(${index + 1}) ${dayName}, ${dateObj.toLocaleDateString('pt-BR')}`;
        card.appendChild(header);

        const body = document.createElement('div');
        body.className = 'card-body-div';

        const dayPeriodsIcons = calculateDayPeriodsIcons(
            data.hourly?.time || [], 
            data.hourly?.cloudcover || [], 
            data.hourly?.weathercode || [], 
            dateStr
        );

        const iconsHtml = dayPeriodsIcons.map(p => `
            <img src="${p.icon}" alt="${p.periodKey}" title="${p.periodKey}" class="period-icon-img" />
        `).join('');

        const metrics = [
            { label: 'Condição', valueHtml: `<div class="condition-flex-wrapper">${iconsHtml}</div>`, bg: 'bg-condition', noLabel: true },
            { label: 'Temperatura', value: `${Math.round(data.daily.temperature_2m_min[index])}° a ${Math.round(data.daily.temperature_2m_max[index])}°`, bg: 'bg-temp' },
            { label: 'Chuva Acumulada', value: `${data.daily.precipitation_sum[index]} mm`, bg: 'bg-precip' },
            { label: 'Rajada de Vento', value: `${Math.round(data.daily.wind_gusts_10m_max[index])} km/h`, bg: 'bg-wind' }
        ];

        metrics.forEach(m => {
            const mDiv = document.createElement('div');
            mDiv.className = `weather-metric-div ${m.bg}`;

            if (m.noLabel) {
                mDiv.innerHTML = m.valueHtml;
                mDiv.style.display = 'flex';
                mDiv.style.alignItems = 'center';
                mDiv.style.justifyContent = 'center';
            } else if (m.valueHtml) {
                mDiv.innerHTML = `
                    <div class="metric-label-div">${m.label}</div>
                    <div class="metric-value-div">${m.valueHtml}</div>
                `;
            } else {
                mDiv.innerHTML = `<div class="metric-label-div">${m.label}</div><div class="metric-value-div">${m.value}</div>`;
            }
            body.appendChild(mDiv);
        });

        card.appendChild(body);

        const isToday = (dateStr === todayStr);

        const footerBase = document.createElement('div');
        footerBase.className = 'card-footer-base';

        const detailsToggleBtn = document.createElement('button');
        detailsToggleBtn.className = 'details-toggle-btn';

        const detailsContentArea = document.createElement('div');
        detailsContentArea.className = 'details-content-area-grid';

        if (isToday) {
            detailsContentArea.style.display = 'grid';
            detailsToggleBtn.textContent = 'Menos detalhes ▴';
        } else {
            detailsContentArea.style.display = 'none';
            detailsToggleBtn.textContent = 'Mais detalhes ▾';
        }

        const turns = [
            { label: 'Madrugada (0h - 6h)', hours: [0, 1, 2, 3, 4, 5] },
            { label: 'Manhã (6h - 12h)', hours: [6, 7, 8, 9, 10, 11] },
            { label: 'Tarde (12h - 18h)', hours: [12, 13, 14, 15, 16, 17] },
            { label: 'Noite (18h - 00h)', hours: [18, 19, 20, 21, 22, 23] }
        ];

        turns.forEach(turn => {
            const turnHoursData = [];

            turn.hours.forEach(hourNum => {
                const hourStr = `${String(hourNum).padStart(2, '0')}:00`;
                const fullDateTime = `${dateStr}T${hourStr}`;
                const hIndex = data.hourly?.time ? data.hourly.time.indexOf(fullDateTime) : -1;

                if (hIndex !== -1) {
                    const cloudcover = data.hourly.cloudcover?.[hIndex] ?? 0;
                    const weathercode = data.hourly.weathercode?.[hIndex] ?? 0;
                    const temp = Math.round(data.hourly.temperature_2m?.[hIndex] || 0);
                    const precip = parseFloat(data.hourly.precipitation?.[hIndex] || 0);
                    const wind = Math.round(data.hourly.wind_gusts_10m?.[hIndex] || 0);

                    turnHoursData.push({ cloudcover, weathercode, temp, precip, wind, hourStr, fullDateTime });
                }
            });

            const summaryBox = document.createElement('div');
            summaryBox.className = 'turn-summary-card';
            
            const summaryHtml = generateTurnSummary(turnHoursData);
            summaryBox.innerHTML = `
                <div class="turn-summary-title">${turn.label}</div>
                <div class="turn-summary-text-content">${summaryHtml}</div>
            `;

            summaryBox.addEventListener('click', () => {
                openHourlyModal(turn.label, dateStr, dayNameShort, turnHoursData, currentDateTimeStr);
            });

            detailsContentArea.appendChild(summaryBox);
        });

        detailsToggleBtn.addEventListener('click', () => {
            const isHidden = detailsContentArea.style.display === 'none';
            detailsContentArea.style.display = isHidden ? 'grid' : 'none';
            detailsToggleBtn.textContent = isHidden ? 'Menos detalhes ▴' : 'Mais detalhes ▾';
        });

        footerBase.appendChild(detailsToggleBtn);
        footerBase.appendChild(detailsContentArea);
        card.appendChild(footerBase);

        container.appendChild(card);
    });
}