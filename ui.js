import { getWeatherDescription, calculateDayPeriodsIcons, getPeriodName } from './processamento.js';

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

function getWindColor() {
    return '#0d8a5e';                    // Verde para rajadas
}

function formatHourShort(hourStr = '') {
    const hourNum = parseInt(String(hourStr).split(':')[0], 10);
    if (Number.isNaN(hourNum)) return hourStr;
    return `${hourNum}h`;
}

const PERIOD_CONFIG = {
    madrugada: { label: 'Madrugada', hours: [0, 1, 2, 3, 4, 5] },
    manha:     { label: 'Manhã',     hours: [6, 7, 8, 9, 10, 11] },
    tarde:     { label: 'Tarde',     hours: [12, 13, 14, 15, 16, 17] },
    noite:     { label: 'Noite',     hours: [18, 19, 20, 21, 22, 23] }
};

function extractDayHoursData(data, dateStr, hourNums = null) {
    const times = data.hourly?.time || [];
    const targetHours = Array.isArray(hourNums)
        ? hourNums
        : Array.from({ length: 24 }, (_, h) => h);

    const hoursList = [];
    targetHours.forEach(hourNum => {
        const hourStr = `${String(hourNum).padStart(2, '0')}:00`;
        const fullDateTime = `${dateStr}T${hourStr}`;
        const hIndex = times.indexOf(fullDateTime);

        if (hIndex !== -1) {
            hoursList.push({
                cloudcover: data.hourly.cloudcover?.[hIndex] ?? 0,
                weathercode: data.hourly.weathercode?.[hIndex] ?? 0,
                temp: Math.round(data.hourly.temperature_2m?.[hIndex] || 0),
                precip: parseFloat(data.hourly.precipitation?.[hIndex] || 0),
                wind: Math.round(data.hourly.wind_gusts_10m?.[hIndex] || 0),
                hourStr,
                fullDateTime
            });
        }
    });

    return hoursList;
}

function getPeriodMeta(periodKey = '') {
    const normalized = String(periodKey).toLowerCase();
    if (PERIOD_CONFIG[normalized]) {
        return PERIOD_CONFIG[normalized];
    }
    return { label: periodKey || 'Dia inteiro', hours: null };
}

// --- MODAL HORA A HORA (ABRE APENAS AO CLICAR NO ÍCONE) ---
let activeModalKeydownHandler = null;

function closeHourlyModal() {
    const existingModal = document.getElementById('hourlyModalOverlay');
    if (existingModal) {
        existingModal.remove();
    }
    document.body.style.overflow = '';

    if (activeModalKeydownHandler) {
        document.removeEventListener('keydown', activeModalKeydownHandler);
        activeModalKeydownHandler = null;
    }
}

function openHourlyModal({ dateStr, dayNameShort, periodLabel, hoursData, currentDateTimeStr }) {
    closeHourlyModal();

    const dateObj = new Date(dateStr + 'T00:00:00');
    const formattedDate = dateObj.toLocaleDateString('pt-BR');
    const titleSuffix = periodLabel ? ` • ${periodLabel}` : '';

    const overlay = document.createElement('div');
    overlay.id = 'hourlyModalOverlay';
    overlay.className = 'modal-overlay';

    const modalBox = document.createElement('div');
    modalBox.className = 'modal-content-box';

    const headerHtml = `
        <div class="modal-header">
            <h3>${dayNameShort}, ${formattedDate}${titleSuffix}</h3>
            <button type="button" id="closeModalBtn" class="modal-close-btn" title="Fechar">✕</button>
        </div>
    `;

    let bodyHtml = '';
    if (!hoursData || hoursData.length === 0) {
        bodyHtml = `<div class="modal-body"><div class="hourly-modal-empty">Sem dados horários disponíveis.</div></div>`;
    } else {
        const rows = hoursData.map(h => {
            const hourNum = parseInt(h.hourStr.split(':')[0], 10);
            const isNight = hourNum < 6 || hourNum >= 18;
            const condDesc = getWeatherDescription(h.cloudcover, h.weathercode, isNight);
            const tempColor = getTempColor(h.temp);
            const precipColor = getPrecipColor(h.precip);
            const windColor = getWindColor();
            const isCurrent = h.fullDateTime === currentDateTimeStr ? ' is-current-hour' : '';
            const shortHour = formatHourShort(h.hourStr);

            const iconPart = condDesc.icon
                ? `<img src="${condDesc.icon}" alt="${condDesc.text}" class="hourly-modal-icon" />`
                : '';

            return `
                <div class="hourly-modal-row${isCurrent}">
                    <div class="hourly-modal-time">${shortHour}</div>
                    <div class="hourly-modal-grid">
                        <div class="hourly-modal-cond">${iconPart}<span>${condDesc.text}</span></div>
                        <div class="hourly-modal-temp" style="color: ${tempColor};"><strong>${h.temp}°</strong></div>
                        <div class="hourly-modal-precip" style="color: ${precipColor};">Chuva <strong>${h.precip.toFixed(1)} mm</strong></div>
                        <div class="hourly-modal-wind" style="color: ${windColor};">Rajadas <strong>${h.wind} km/h</strong></div>
                    </div>
                </div>
            `;
        }).join('');

        bodyHtml = `<div class="modal-body">${rows}</div>`;
    }

    modalBox.innerHTML = headerHtml + bodyHtml;
    overlay.appendChild(modalBox);
    document.body.appendChild(overlay);

    // Bloqueia rolagem do body enquanto o modal estiver aberto
    document.body.style.overflow = 'hidden';

    overlay.querySelector('#closeModalBtn')?.addEventListener('click', closeHourlyModal);
    overlay.addEventListener('click', (e) => {
        if (e.target === overlay) closeHourlyModal();
    });

    activeModalKeydownHandler = (e) => {
        if (e.key === 'Escape') closeHourlyModal();
    };
    document.addEventListener('keydown', activeModalKeydownHandler);
}

export function renderHistory(history, onClick) {
    const historyContainer = document.getElementById('historyContainer');
    const historyList = document.getElementById('historyList');
    if (history.length === 0) {
        historyContainer.style.display = 'none';
        return;
    }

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

export function renderForecast(data, cityName) {
    closeHourlyModal();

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

        const iconsWrapper = document.createElement('div');
        iconsWrapper.className = 'condition-flex-wrapper';

        dayPeriodsIcons.forEach(p => {
            const meta = getPeriodMeta(p.periodKey);
            const hoursForModal = extractDayHoursData(data, dateStr, meta.hours);
            const fallbackPeriod = hoursForModal[0]
                ? getPeriodName(parseInt(hoursForModal[0].hourStr.split(':')[0], 10))
                : meta.label;

            const img = document.createElement('img');
            img.src = p.icon;
            img.alt = fallbackPeriod;
            img.title = fallbackPeriod;
            img.className = 'period-icon-img';
            img.style.cursor = 'pointer';

            img.addEventListener('click', (e) => {
                e.stopPropagation();
                openHourlyModal({
                    dateStr,
                    dayNameShort,
                    periodLabel: fallbackPeriod,
                    hoursData: hoursForModal,
                    currentDateTimeStr
                });
            });

            iconsWrapper.appendChild(img);
        });

        const metrics = [
            { label: 'Condição', valueEl: iconsWrapper, bg: 'bg-condition', noLabel: true },
            { label: 'Temperatura', value: `${Math.round(data.daily.temperature_2m_min[index])}° a ${Math.round(data.daily.temperature_2m_max[index])}°`, bg: 'bg-temp' },
            { label: 'Chuva Acumulada', value: `${data.daily.precipitation_sum[index]} mm`, bg: 'bg-precip' },
            { label: 'Rajada de Vento', value: `${Math.round(data.daily.wind_gusts_10m_max[index])} km/h`, bg: 'bg-wind' }
        ];

        metrics.forEach(m => {
            const mDiv = document.createElement('div');
            mDiv.className = `weather-metric-div ${m.bg}`;

            if (m.noLabel) {
                mDiv.appendChild(m.valueEl);
                mDiv.style.display = 'flex';
                mDiv.style.alignItems = 'center';
                mDiv.style.justifyContent = 'center';
            } else {
                mDiv.innerHTML = `<div class="metric-label-div">${m.label}</div><div class="metric-value-div">${m.value}</div>`;
            }
            body.appendChild(mDiv);
        });

        card.appendChild(body);
        container.appendChild(card);
    });
}