const cityInput = document.getElementById("cityInput");
const suggestionsBox = document.getElementById("suggestions");
const historyBar = document.getElementById("historyBar");
const statusMsg = document.getElementById("statusMsg");
const weatherContent = document.getElementById("weatherContent");
const cityNameDisplay = document.getElementById("cityNameDisplay");
const nextHoursCards = document.getElementById("nextHoursCards");
const dailyCards = document.getElementById("dailyCards");
const longTermCards = document.getElementById("longTermCards");
const acumulado45DiasEl = document.getElementById("acumulado-45-dias");

const BACKUP_STORAGE_KEY = "ecmwf_location_backups_v6";
const HISTORY_STORAGE_KEY = "ecmwf_search_history_v1";
const TAB_PAYLOAD_PREFIX = "ecmwf_hourly_tab_";
const VALIDITY_HOURS = [0, 6, 12, 18];
const LONG_TERM_MAX_DAYS = 45;
const WEATHER_ICON_BASE_PATH = "icons";

const DEFAULT_LOCATION = {
  lat: -23.5505,
  lon: -46.6333,
  displayName: "São Paulo - São Paulo, Brasil"
};

let debounceTimer = null;
const diasSemana = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

function isThunderstormCode(code) {
  return code === 95 || code === 96 || code === 99;
}

function getZonedNowParts(timeZone) {
  const now = new Date();
  try {
    const opts = {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false
    };
    if (timeZone) opts.timeZone = timeZone;

    const parts = new Intl.DateTimeFormat("en-CA", opts).formatToParts(now);
    const map = {};
    parts.forEach((p) => {
      map[p.type] = p.value;
    });
    const hour = map.hour === "24" ? 0 : parseInt(map.hour, 10);
    const minute = parseInt(map.minute, 10);
    return {
      dateStr: `${map.year}-${map.month}-${map.day}`,
      hour,
      minute: Number.isNaN(minute) ? 0 : minute
    };
  } catch (e) {
    return {
      dateStr: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`,
      hour: now.getHours(),
      minute: now.getMinutes()
    };
  }
}

function parseIsoMinutes(isoStr) {
  if (!isoStr || typeof isoStr !== "string" || !isoStr.includes("T")) return null;
  const [, timePart] = isoStr.split("T");
  const [h, m = 0] = timePart.split(":").map(Number);
  return Number.isNaN(h) || Number.isNaN(m) ? null : h * 60 + m;
}

function isNightHour(hour, dateStr = null, sunTimes = null, timeZone = null) {
  const h = Number(hour);
  const daySun = dateStr && sunTimes ? sunTimes[dateStr] : null;
  const sunriseMin = parseIsoMinutes(daySun?.sunrise);
  const sunsetMin = parseIsoMinutes(daySun?.sunset);
  if (sunriseMin !== null && sunsetMin !== null) {
    const zonedNow = getZonedNowParts(timeZone);
    const isSameLocalHour = dateStr === zonedNow.dateStr && h === zonedNow.hour;
    const mins = isSameLocalHour ? h * 60 + zonedNow.minute : h * 60;
    return mins < sunriseMin || mins >= sunsetMin;
  }
  return h < 6 || h >= 18;
}

function buildSunTimesMap(daily) {
  const map = {};
  if (!daily?.time) return map;
  daily.time.forEach((d, i) => {
    map[d] = {
      sunrise: daily.sunrise?.[i] ?? null,
      sunset: daily.sunset?.[i] ?? null
    };
  });
  return map;
}

function getCloudBgClass(percent, hasThunderstorm) {
  const pct = Number(percent);
  if (hasThunderstorm || (Number.isFinite(pct) && pct > 45)) {
    return "cloud-bg-dark-gray";
  }
  if (Number.isFinite(pct) && pct > 25) {
    return "cloud-bg-light-gray";
  }
  return "cloud-bg-light-blue";
}

function getCloudIconEl(percent, hasThunderstorm, isNight) {
  const pct = Number(percent);
  const hasPct = Number.isFinite(pct);

  let fileName;
  let label;

  if (hasThunderstorm) {
    if (hasPct && pct > 75) {
      fileName = isNight
        ? "MUITAS-NUVENS-NOITE-TROVOADAS.svg"
        : "MUITAS-NUVENS-DIA-TROVOADAS.svg";
      label = isNight ? "Muitas nuvens e trovoadas (noite)" : "Muitas nuvens e trovoadas";
    } else if (hasPct && pct > 25) {
      fileName = isNight
        ? "NUVENS-ESPARSAS-NOITE-TROVOADAS.svg"
        : "NUVENS-ESPARSAS-DIA-TROVOADAS.svg";
      label = isNight ? "Nuvens esparsas e trovoadas (noite)" : "Nuvens esparsas e trovoadas";
    } else {
      fileName = "NUBLADO-TROVOADAS.svg";
      label = isNight ? "Trovoadas (noite)" : "Trovoadas";
    }
  } else if (hasPct && pct <= 5) {
    fileName = isNight ? "LUA.svg" : "SOL.svg";
    label = isNight ? "Noite limpa" : "Céu limpo";
  } else if (hasPct && pct <= 25) {
    fileName = isNight ? "POUCAS-NUVENS-NOITE.svg" : "POUCAS-NUVENS-DIA.svg";
    label = "Poucas nuvens";
  } else if (hasPct && pct <= 45) {
    fileName = isNight ? "NUVENS-ESPARSAS-NOITE.svg" : "NUVENS-ESPARSAS-DIA.svg";
    label = "Nuvens esparsas";
  } else if (hasPct && pct <= 75) {
    fileName = isNight ? "MUITAS-NUVENS-NOITE.svg" : "MUITAS-NUVENS-DIA.svg";
    label = "Muitas nuvens";
  } else {
    fileName = "NUBLADO.svg";
    label = isNight ? "Noite nublada" : "Nublado";
  }

  const img = document.createElement("img");
  img.className = "card-weather-icon";
  img.src = `${WEATHER_ICON_BASE_PATH}/${fileName}`;
  img.alt = label;
  img.title = label;
  return img;
}

function createForecastCard({
  title,
  titleClass = "",
  cloudPercent = 0,
  hasThunderstorm = false,
  isNight = false,
  maxTemp = "--",
  minTemp = "",
  rainMm = "0.0 mm",
  gustText = "-- km/h",
  clickableTitle = "",
  onClick = null,
  showIcon = true,
  showGust = true
}) {
  const card = document.createElement("div");
  card.className = "forecast-card";
  if (onClick) {
    card.classList.add("forecast-card--clickable");
    if (clickableTitle) card.title = clickableTitle;
    card.addEventListener("click", onClick);
  }

  const header = document.createElement("div");
  header.className = "forecast-card__header";

  const titleEl = document.createElement("div");
  titleEl.className = `forecast-card__title ${titleClass}`.trim();
  titleEl.textContent = title;
  header.appendChild(titleEl);

  const body = document.createElement("div");
  body.className = "forecast-card__body";

  const leftGroup = document.createElement("div");
  leftGroup.className = "forecast-card__left";

  if (showIcon) {
    const iconWrap = document.createElement("div");
    iconWrap.className = `forecast-card__icon-wrap ${getCloudBgClass(cloudPercent, hasThunderstorm)}`;
    iconWrap.appendChild(getCloudIconEl(cloudPercent, hasThunderstorm, isNight));
    leftGroup.appendChild(iconWrap);
  }

  const tempsWrap = document.createElement("div");
  tempsWrap.className = "forecast-card__temps";

  const maxEl = document.createElement("span");
  maxEl.className = "forecast-card__temp-max";
  maxEl.textContent = maxTemp;
  tempsWrap.appendChild(maxEl);

  if (minTemp !== "") {
    const minEl = document.createElement("span");
    minEl.className = "forecast-card__temp-min";
    minEl.textContent = minTemp;
    tempsWrap.appendChild(minEl);
  }

  leftGroup.appendChild(tempsWrap);

  const rainEl = document.createElement("div");
  rainEl.className = "forecast-card__rain";
  rainEl.textContent = rainMm;

  body.appendChild(leftGroup);
  body.appendChild(rainEl);

  card.appendChild(header);
  card.appendChild(body);

  if (showGust) {
    const footer = document.createElement("div");
    footer.className = "forecast-card__footer";
    footer.textContent = `Rajadas de vento: ${gustText}`;
    card.appendChild(footer);
  }

  return card;
}

function createEmptyCard(message) {
  const card = document.createElement("div");
  card.className = "forecast-card forecast-card--empty";
  card.textContent = message;
  return card;
}

function cleanupOldHourlyTabs() {
  const maxAgeMs = 24 * 60 * 60 * 1000;
  const now = Date.now();
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key && key.startsWith(TAB_PAYLOAD_PREFIX)) {
        const raw = localStorage.getItem(key);
        if (!raw) {
          localStorage.removeItem(key);
          continue;
        }
        const parsed = JSON.parse(raw);
        if (!parsed.createdAt || now - parsed.createdAt > maxAgeMs) {
          localStorage.removeItem(key);
        }
      }
    }
  } catch (e) {}
}

function openHourlyInSameTab(dateLabel, cityName, hoursList, meta = {}) {
  cleanupOldHourlyTabs();

  const tabId = `${TAB_PAYLOAD_PREFIX}${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const payload = {
    dateLabel,
    dateStr: meta.dateStr ?? null,
    timezone: meta.timezone ?? null,
    sunTimes: meta.sunTimes ?? null,
    cityName,
    hoursList,
    lat: meta.lat ?? null,
    lon: meta.lon ?? null,
    dayIndex: meta.dayIndex ?? null,
    createdAt: Date.now()
  };

  try {
    localStorage.setItem(tabId, JSON.stringify(payload));
  } catch (e) {
    console.error("Erro ao salvar dados para a página hora a hora:", e);
    return;
  }

  window.location.href = `hora-a-hora.html?id=${encodeURIComponent(tabId)}`;
}

function getHistoryLabel(item) {
  if (item && typeof item.label === "string" && item.label.trim().length > 0) {
    return item.label.trim();
  }
  const raw = String(item?.displayName || "").trim();
  if (!raw) return "Local";
  if (raw.includes(" - ")) return raw.split(" - ")[0].trim();
  if (raw.includes(",")) return raw.split(",")[0].trim();
  return raw;
}

function loadSearchHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item) =>
        item &&
        typeof item.displayName === "string" &&
        item.displayName.trim().length > 0 &&
        item.lat !== undefined &&
        item.lon !== undefined &&
        !isNaN(Number(item.lat)) &&
        !isNaN(Number(item.lon))
    );
  } catch (e) {
    return [];
  }
}

function saveSearchHistory(list) {
  try {
    localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(list));
  } catch (e) {}
}

function addToSearchHistory(lat, lon, displayName, label = "") {
  if (!displayName || typeof displayName !== "string") return;
  const cleanName = displayName.trim();
  const resolvedLabel = label.trim() || getHistoryLabel({ displayName: cleanName });
  const key = getLocationKey(lat, lon);
  let history = loadSearchHistory().filter(
    (item) => getLocationKey(item.lat, item.lon) !== key && item.displayName !== cleanName
  );
  history.unshift({
    lat: Number(lat),
    lon: Number(lon),
    displayName: cleanName,
    label: resolvedLabel
  });
  history = history.slice(0, 5);
  saveSearchHistory(history);
  renderHistoryButtons();
}

function renderHistoryButtons() {
  const history = loadSearchHistory();
  historyBar.innerHTML = "";
  history.forEach((item) => {
    const label = getHistoryLabel(item);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "history-btn";
    btn.textContent = label;
    btn.title = item.displayName;
    btn.addEventListener("click", () => {
      cityInput.value = "";
      loadWeather(item.lat, item.lon, item.displayName, label);
    });
    historyBar.appendChild(btn);
  });
}

function loadAllBackups() {
  try {
    const raw = localStorage.getItem(BACKUP_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch (e) {
    return {};
  }
}

function saveAllBackups(backups) {
  try {
    localStorage.setItem(BACKUP_STORAGE_KEY, JSON.stringify(backups));
  } catch (e) {}
}

function getValidityWindow(referenceDate = new Date()) {
  const now = new Date(referenceDate);
  const currentHour = now.getHours();

  let slotHour = 0;
  for (const h of VALIDITY_HOURS) {
    if (currentHour >= h) slotHour = h;
  }

  const slotStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), slotHour, 0, 0, 0);
  const nextSlot = new Date(slotStart.getTime() + 6 * 60 * 60 * 1000);

  return {
    slotStartMs: slotStart.getTime(),
    nextSlotMs: nextSlot.getTime()
  };
}

function getLocationKey(lat, lon) {
  return `${Number(lat).toFixed(4)}_${Number(lon).toFixed(4)}`;
}

function getValidBackup(lat, lon) {
  const backups = loadAllBackups();
  const key = getLocationKey(lat, lon);
  const entry = backups[key];
  if (!entry || !entry.data || !entry.savedAt) return null;

  const currentWindow = getValidityWindow(new Date());
  if (entry.savedAt >= currentWindow.slotStartMs && entry.savedAt < currentWindow.nextSlotMs) {
    return entry;
  }
  return null;
}

function saveLocationBackup(lat, lon, displayName, data, seasonalData = null) {
  const backups = loadAllBackups();
  const key = getLocationKey(lat, lon);
  const now = new Date();

  backups[key] = {
    lat: Number(lat),
    lon: Number(lon),
    displayName,
    savedAt: now.getTime(),
    data,
    seasonalData
  };

  saveAllBackups(backups);
}

cityInput.addEventListener("input", () => {
  clearTimeout(debounceTimer);
  const query = cityInput.value.trim();

  if (query.length < 2) {
    suggestionsBox.classList.remove("active");
    suggestionsBox.innerHTML = "";
    return;
  }

  debounceTimer = setTimeout(() => {
    fetchCitySuggestions(query);
  }, 300);
});

document.addEventListener("click", (e) => {
  if (!e.target.closest(".search-wrapper")) {
    suggestionsBox.classList.remove("active");
  }
});

async function fetchCitySuggestions(query) {
  try {
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=6&language=pt&format=json`;
    const res = await fetch(url);
    const data = await res.json();

    suggestionsBox.innerHTML = "";
    if (!data.results || data.results.length === 0) {
      suggestionsBox.classList.remove("active");
      return;
    }

    data.results.forEach((place) => {
      const item = document.createElement("div");
      item.className = "suggestion-item";

      const admin = place.admin1 ? `${place.admin1}, ` : "";
      const country = place.country || "";

      item.innerHTML = `
        <span class="suggestion-name">${place.name}</span>
        <span class="suggestion-sub">${admin}${country}</span>
      `;

      item.addEventListener("click", () => {
        cityInput.value = "";
        suggestionsBox.classList.remove("active");
        loadWeather(
          place.latitude,
          place.longitude,
          `${place.name} - ${admin}${country}`,
          place.name
        );
      });

      suggestionsBox.appendChild(item);
    });

    suggestionsBox.classList.add("active");
  } catch (err) {
    console.error("Erro ao buscar cidades:", err);
  }
}

function calcularMediaSemExtremos(valores) {
  const validos = valores.filter((v) => v !== null && v !== undefined && !isNaN(v));
  if (validos.length === 0) return 0;
  if (validos.length <= 2) {
    const soma = validos.reduce((acc, val) => acc + val, 0);
    return soma / validos.length;
  }

  const ordenados = [...validos].sort((a, b) => a - b);
  const semExtremos = ordenados.slice(1, -1);
  const soma = semExtremos.reduce((acc, val) => acc + val, 0);
  return soma / semExtremos.length;
}

function formatarData(dateStr, dayOrder) {
  const [ano, mes, dia] = dateStr.split("-").map(Number);
  const dateObj = new Date(ano, mes - 1, dia);
  const dayOfWeek = dateObj.getDay();
  const diaSemana = diasSemana[dayOfWeek];
  const dataMes = `${String(dia).padStart(2, "0")}/${String(mes).padStart(2, "0")}`;
  const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
  return {
    text: `(${dayOrder}) ${diaSemana}, ${dataMes}`,
    isWeekend
  };
}

function formatarDiaMes(dateStr) {
  const [, mes, dia] = dateStr.split("-").map(Number);
  return `${String(dia).padStart(2, "0")}/${String(mes).padStart(2, "0")}`;
}

function formatTempRange(values) {
  if (!Array.isArray(values) || values.length === 0) return "--";
  const low = Math.min(...values);
  const high = Math.max(...values);
  if (low === high) return `${low}°`;
  return `${low}° - ${high}°`;
}

function getCurrentIsoHourKey(timezone) {
  const zoned = getZonedNowParts(timezone);
  const h = String(zoned.hour).padStart(2, "0");
  return `${zoned.dateStr}T${h}:00`;
}

function renderNextHoursCards(data, sunTimes) {
  nextHoursCards.innerHTML = "";
  const hourly = data?.hourly;

  if (!hourly || !Array.isArray(hourly.time) || hourly.time.length === 0) {
    nextHoursCards.appendChild(createEmptyCard("Dados horários indisponíveis."));
    return;
  }

  const currentKey = getCurrentIsoHourKey(data.timezone);
  let startIdx = hourly.time.indexOf(currentKey);
  if (startIdx === -1) startIdx = hourly.time.findIndex((t) => t >= currentKey);
  if (startIdx === -1) startIdx = 0;

  const endIdx = Math.min(startIdx + 6, hourly.time.length);

  for (let i = startIdx; i < endIdx; i++) {
    const isoTime = hourly.time[i];
    const [datePart, timePart] = isoTime.split("T");
    const hourNum = parseInt(timePart.split(":")[0], 10);
    const hourLabel = i === startIdx ? `${timePart.slice(0, 2)}h (agora)` : `${timePart.slice(0, 2)}h`;

    const tempVal =
      hourly.temperature_2m && hourly.temperature_2m[i] !== null
        ? Math.round(hourly.temperature_2m[i])
        : null;
    const tempStr = tempVal !== null ? `${tempVal}°` : "--";

    const rainVal =
      hourly.precipitation && hourly.precipitation[i] !== null
        ? hourly.precipitation[i].toFixed(1)
        : "0.0";

    const cloudVal =
      hourly.cloud_cover && hourly.cloud_cover[i] !== null
        ? Math.round(hourly.cloud_cover[i])
        : 0;

    const wCode = hourly.weather_code ? hourly.weather_code[i] : null;
    const gustVal =
      hourly.wind_gusts_10m && hourly.wind_gusts_10m[i] !== null
        ? `${Math.round(hourly.wind_gusts_10m[i])} km/h`
        : "--";

    nextHoursCards.appendChild(
      createForecastCard({
        title: hourLabel,
        cloudPercent: cloudVal,
        hasThunderstorm: isThunderstormCode(wCode),
        isNight: isNightHour(hourNum, datePart, sunTimes, data.timezone),
        maxTemp: tempStr,
        rainMm: `${rainVal} mm`,
        gustText: gustVal
      })
    );
  }
}

function renderLongTermCards(seasonalData) {
  longTermCards.innerHTML = "";
  if (acumulado45DiasEl) acumulado45DiasEl.textContent = "";

  const daily = seasonalData?.daily;
  if (!daily || !Array.isArray(daily.time) || daily.time.length === 0) {
    longTermCards.appendChild(createEmptyCard("Dados de longo prazo indisponíveis no momento."));
    if (acumulado45DiasEl) acumulado45DiasEl.textContent = "Acumulado em 45 dias: --";
    return;
  }

  const times = daily.time.slice(0, LONG_TERM_MAX_DAYS);
  const precipList = (daily.precipitation_sum || []).slice(0, LONG_TERM_MAX_DAYS);
  const minList = (daily.temperature_2m_min || []).slice(0, LONG_TERM_MAX_DAYS);
  const maxList = (daily.temperature_2m_max || []).slice(0, LONG_TERM_MAX_DAYS);

  let total45Rain = 0;
  for (let idx = 0; idx < times.length; idx++) {
    const val = precipList[idx];
    if (val !== null && val !== undefined && !Number.isNaN(Number(val))) {
      total45Rain += Number(val);
    }
  }

  if (acumulado45DiasEl) {
    acumulado45DiasEl.textContent = `Chuva acumulada: ${total45Rain.toFixed(1)} mm`;
  }

  let weekCount = 0;

  function buildWeekCard(periodoStr, startIdx, endIdxInclusive) {
    const weekPrecip = precipList.slice(startIdx, endIdxInclusive + 1);
    const weekMin = minList.slice(startIdx, endIdxInclusive + 1);
    const weekMax = maxList.slice(startIdx, endIdxInclusive + 1);

    const hasValidData = weekMax.some(
      (v) => v !== null && v !== undefined && !Number.isNaN(Number(v))
    );
    if (!hasValidData) return null;

    weekCount += 1;

    const rainSum = weekPrecip.reduce(
      (acc, val) =>
        acc + (val !== null && val !== undefined && !Number.isNaN(Number(val)) ? Number(val) : 0),
      0
    );

    const validMins = weekMin
      .filter((val) => val !== null && val !== undefined && !Number.isNaN(Number(val)))
      .map((val) => Math.round(Number(val)));

    const validMaxs = weekMax
      .filter((val) => val !== null && val !== undefined && !Number.isNaN(Number(val)))
      .map((val) => Math.round(Number(val)));

    const minRange = formatTempRange(validMins);
    const maxRange = formatTempRange(validMaxs);
    const avgCloud = rainSum >= 20 ? 70 : rainSum >= 5 ? 40 : 18;

    return createForecastCard({
      title: `(${weekCount}) ${periodoStr}`,
      cloudPercent: avgCloud,
      hasThunderstorm: rainSum >= 45,
      isNight: false,
      maxTemp: maxRange,
      minTemp: minRange,
      rainMm: `${rainSum.toFixed(1)} mm`,
      showIcon: false,
      showGust: false
    });
  }

  let firstSundayIdx = -1;
  for (let i = 0; i < times.length; i++) {
    const [ano, mes, dia] = times[i].split("-").map(Number);
    const dateObj = new Date(ano, mes - 1, dia);
    if (dateObj.getDay() === 0) {
      firstSundayIdx = i;
      break;
    }
  }

  if (firstSundayIdx === -1) return;

  const firstPeriodLabel = `até ${formatarDiaMes(times[firstSundayIdx])}`;
  const firstCard = buildWeekCard(firstPeriodLabel, 0, firstSundayIdx);
  if (firstCard) longTermCards.appendChild(firstCard);

  const nextMondayIdx = firstSundayIdx + 1;
  for (let i = nextMondayIdx; i + 6 < times.length; i += 7) {
    const weekStart = times[i];
    const weekEnd = times[i + 6];
    const periodoStr = `${formatarDiaMes(weekStart)} a ${formatarDiaMes(weekEnd)}`;
    const card = buildWeekCard(periodoStr, i, i + 6);
    if (!card) break;
    longTermCards.appendChild(card);
  }
}

async function loadWeather(lat, lon, displayName, label = "") {
  cityInput.value = "";
  addToSearchHistory(lat, lon, displayName, label);

  const cached = getValidBackup(lat, lon);
  if (cached && cached.seasonalData && cached.data?.daily?.sunrise) {
    renderWeather(cached.data, cached.seasonalData, displayName, { lat, lon });
    return;
  }

  statusMsg.textContent = "Carregando dados de alta resolução ECMWF e longo prazo...";
  statusMsg.classList.remove("hidden");
  weatherContent.classList.add("hidden");

  try {
    const forecastParams = new URLSearchParams({
      latitude: lat,
      longitude: lon,
      models: "ecmwf_ifs",
      daily: "temperature_2m_max,temperature_2m_min,precipitation_sum,wind_gusts_10m_max,weather_code,sunrise,sunset",
      hourly: "temperature_2m,precipitation,cloud_cover,wind_gusts_10m,weather_code",
      timezone: "auto",
      forecast_days: 15
    });

    const seasonalParams = new URLSearchParams({
      latitude: lat,
      longitude: lon,
      models: "ecmwf_ec46_ensemble_mean",
      daily: "temperature_2m_min,temperature_2m_max,precipitation_sum",
      timezone: "auto",
      forecast_days: LONG_TERM_MAX_DAYS
    });

    const forecastUrl = `https://api.open-meteo.com/v1/forecast?${forecastParams.toString()}`;
    const seasonalUrl = `https://seasonal-api.open-meteo.com/v1/seasonal?${seasonalParams.toString()}`;

    const [forecastRes, seasonalRes] = await Promise.all([
      fetch(forecastUrl),
      fetch(seasonalUrl).catch(() => null)
    ]);

    if (!forecastRes.ok) throw new Error("Falha na requisição à API Open-Meteo");

    const data = await forecastRes.json();
    const seasonalData = seasonalRes && seasonalRes.ok ? await seasonalRes.json() : null;

    saveLocationBackup(lat, lon, displayName, data, seasonalData);
    renderWeather(data, seasonalData, displayName, { lat, lon });
  } catch (error) {
    console.error(error);
    const backups = loadAllBackups();
    const fallback = backups[getLocationKey(lat, lon)];
    if (fallback && fallback.data) {
      renderWeather(fallback.data, fallback.seasonalData || null, displayName, { lat, lon });
      return;
    }
    statusMsg.textContent = "Erro ao carregar dados meteorológicos. Tente novamente.";
  }
}

function renderWeather(data, seasonalData, displayName, coords = {}) {
  const daily = data.daily;
  const hourly = data.hourly;
  const sunTimes = buildSunTimesMap(daily);

  renderNextHoursCards(data, sunTimes);

  const hourlyByDate = {};
  hourly.time.forEach((isoTime, idx) => {
    const [datePart, timePart] = isoTime.split("T");
    const hour = parseInt(timePart.split(":")[0], 10);

    if (!hourlyByDate[datePart]) hourlyByDate[datePart] = [];

    const wCode = hourly.weather_code ? hourly.weather_code[idx] : null;
    hourlyByDate[datePart].push({
      hour,
      temp: hourly.temperature_2m ? hourly.temperature_2m[idx] : null,
      precip: hourly.precipitation ? hourly.precipitation[idx] : null,
      cloud: hourly.cloud_cover ? hourly.cloud_cover[idx] : 0,
      gusts: hourly.wind_gusts_10m ? hourly.wind_gusts_10m[idx] : null,
      weatherCode: wCode,
      hasThunderstorm: isThunderstormCode(wCode)
    });
  });

  dailyCards.innerHTML = "";

  const resolvedLat = coords.lat ?? data.latitude ?? null;
  const resolvedLon = coords.lon ?? data.longitude ?? null;

  daily.time.forEach((dateStr, i) => {
    const diaData = formatarData(dateStr, i + 1);
    const tMinNum =
      daily.temperature_2m_min[i] !== null ? Math.round(daily.temperature_2m_min[i]) : null;
    const tMaxNum =
      daily.temperature_2m_max[i] !== null ? Math.round(daily.temperature_2m_max[i]) : null;
    const minStr = tMinNum !== null ? `${tMinNum}°` : "--";
    const maxStr = tMaxNum !== null ? `${tMaxNum}°` : "--";

    const chuva =
      daily.precipitation_sum[i] !== null ? `${daily.precipitation_sum[i].toFixed(1)}` : "0.0";

    const dayHours = hourlyByDate[dateStr] || [];
    const dayClouds6to18 = dayHours
      .filter((item) => item.hour >= 6 && item.hour <= 18)
      .map((item) => item.cloud);

    const avgCloud = Math.round(calcularMediaSemExtremos(dayClouds6to18));
    const dailyCode = daily.weather_code ? daily.weather_code[i] : null;
    const hasThunderstorm =
      isThunderstormCode(dailyCode) || dayHours.some((item) => item.hasThunderstorm);
    const maxGust =
      daily.wind_gusts_10m_max[i] !== null
        ? `${Math.round(daily.wind_gusts_10m_max[i])} km/h`
        : "--";

    dailyCards.appendChild(
      createForecastCard({
        title: diaData.text,
        titleClass: diaData.isWeekend ? "weekend-label" : "",
        cloudPercent: avgCloud,
        hasThunderstorm,
        isNight: false,
        maxTemp: maxStr,
        minTemp: minStr,
        rainMm: `${chuva} mm`,
        gustText: maxGust,
        clickableTitle: "Clique para ver a previsão hora a hora",
        onClick: () => {
          openHourlyInSameTab(diaData.text, displayName, dayHours, {
            dateStr,
            timezone: data.timezone || null,
            sunTimes,
            lat: resolvedLat,
            lon: resolvedLon,
            dayIndex: i
          });
        }
      })
    );
  });

  renderLongTermCards(seasonalData);

  cityNameDisplay.textContent = displayName;
  cityInput.value = "";

  statusMsg.classList.add("hidden");
  weatherContent.classList.remove("hidden");
}

window.addEventListener("DOMContentLoaded", () => {
  cleanupOldHourlyTabs();
  renderHistoryButtons();
  const history = loadSearchHistory();
  if (history.length > 0) {
    loadWeather(
      history[0].lat,
      history[0].lon,
      history[0].displayName,
      getHistoryLabel(history[0])
    );
  } else {
    loadWeather(
      DEFAULT_LOCATION.lat,
      DEFAULT_LOCATION.lon,
      DEFAULT_LOCATION.displayName,
      "São Paulo"
    );
  }
});
