const SLOTS_ORDER = [0, 6, 12, 18];
const SLOT_RANGES = {
  0: { start: 0, end: 5 },
  6: { start: 6, end: 11 },
  12: { start: 12, end: 17 },
  18: { start: 18, end: 23 }
};

const BACKUP_STORAGE_KEY = "ecmwf_location_backups_v6";
const TAB_PAYLOAD_PREFIX = "ecmwf_hourly_tab_";
const WEATHER_ICON_BASE_PATH = "icons";
const diasSemana = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

let currentHoursList = [];
let currentSlot = 0;
let currentPayload = null;

function getZonedDateParts(timeZone) {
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

function getLocalCurrentHour() {
  return getZonedDateParts(currentPayload?.timezone).hour;
}

function getLocalTodayStr() {
  return getZonedDateParts(currentPayload?.timezone).dateStr;
}

function getSlotForHour(hour) {
  if (hour >= 18) return 18;
  if (hour >= 12) return 12;
  if (hour >= 6) return 6;
  return 0;
}

function isThunderstormCode(code) {
  return code === 95 || code === 96 || code === 99;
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
    const zonedNow = getZonedDateParts(timeZone);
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

function formatarData(dateStr, dayOrder) {
  const [ano, mes, dia] = dateStr.split("-").map(Number);
  const dateObj = new Date(ano, mes - 1, dia);
  const dayOfWeek = dateObj.getDay();
  const diaSemana = diasSemana[dayOfWeek];
  const dataMes = `${String(dia).padStart(2, "0")}/${String(mes).padStart(2, "0")}`;
  return `(${dayOrder}) ${diaSemana}, ${dataMes}`;
}

function getLocationKey(lat, lon) {
  return `${Number(lat).toFixed(4)}_${Number(lon).toFixed(4)}`;
}

function getBackupForCurrentLocation() {
  if (!currentPayload) return null;
  try {
    const raw = localStorage.getItem(BACKUP_STORAGE_KEY);
    const backups = raw ? JSON.parse(raw) : {};

    if (
      currentPayload.lat !== null &&
      currentPayload.lat !== undefined &&
      currentPayload.lon !== null &&
      currentPayload.lon !== undefined
    ) {
      const byCoords = backups[getLocationKey(currentPayload.lat, currentPayload.lon)];
      if (byCoords && byCoords.data) return byCoords.data;
    }

    for (const key of Object.keys(backups)) {
      const entry = backups[key];
      if (entry && entry.displayName === currentPayload.cityName && entry.data) {
        return entry.data;
      }
    }
  } catch (e) {}
  return null;
}

function resolveCurrentDayIndex(weatherData) {
  if (typeof currentPayload?.dayIndex === "number") return currentPayload.dayIndex;
  const times = weatherData?.daily?.time;
  if (!Array.isArray(times)) return -1;
  if (currentPayload?.dateStr) {
    const byDateStr = times.indexOf(currentPayload.dateStr);
    if (byDateStr !== -1) return byDateStr;
  }
  const match = String(currentPayload?.dateLabel || "").match(/(\d{2})\/(\d{2})/);
  if (match) {
    const ddMm = `${match[2]}-${match[1]}`;
    const found = times.findIndex((d) => d.endsWith(ddMm));
    if (found !== -1) return found;
  }
  return -1;
}

function isDisplayedDayToday() {
  const todayStr = getLocalTodayStr();
  if (currentPayload?.dateStr) return currentPayload.dateStr === todayStr;
  const [, month, day] = todayStr.split("-");
  return String(currentPayload?.dateLabel || "").includes(`${day}/${month}`);
}

function buildDayPayloadFromBackup(weatherData, targetIndex) {
  const daily = weatherData?.daily;
  const hourly = weatherData?.hourly;
  if (!daily || !hourly || !Array.isArray(daily.time)) return null;
  if (targetIndex < 0 || targetIndex >= daily.time.length) return null;

  const dateStr = daily.time[targetIndex];
  const timezone = weatherData.timezone || currentPayload.timezone || null;
  const todayStr = getZonedDateParts(timezone).dateStr;
  if (dateStr < todayStr) return null;

  const firstValidIndex = daily.time.findIndex((d) => d >= todayStr);
  const dayOrder = firstValidIndex !== -1 ? targetIndex - firstValidIndex + 1 : targetIndex + 1;
  const dateLabel = formatarData(dateStr, dayOrder);
  const sunTimes = buildSunTimesMap(daily);

  const hoursList = [];
  hourly.time.forEach((isoTime, idx) => {
    const [datePart, timePart] = isoTime.split("T");
    if (datePart !== dateStr) return;

    const hour = parseInt(timePart.split(":")[0], 10);
    const wCode = hourly.weather_code ? hourly.weather_code[idx] : null;

    hoursList.push({
      hour,
      temp: hourly.temperature_2m ? hourly.temperature_2m[idx] : null,
      precip: hourly.precipitation ? hourly.precipitation[idx] : null,
      cloud: hourly.cloud_cover ? hourly.cloud_cover[idx] : 0,
      gusts: hourly.wind_gusts_10m ? hourly.wind_gusts_10m[idx] : null,
      weatherCode: wCode,
      hasThunderstorm: isThunderstormCode(wCode)
    });
  });

  return {
    dateLabel,
    dateStr,
    timezone,
    sunTimes,
    cityName: currentPayload.cityName,
    hoursList,
    lat: currentPayload.lat ?? null,
    lon: currentPayload.lon ?? null,
    dayIndex: targetIndex,
    createdAt: Date.now()
  };
}

function navigateToAdjacentDay(dayOffset, targetSlot) {
  const weatherData = getBackupForCurrentLocation();
  if (!weatherData) return;
  const currentIdx = resolveCurrentDayIndex(weatherData);
  if (currentIdx === -1) return;
  const nextPayload = buildDayPayloadFromBackup(weatherData, currentIdx + dayOffset);
  if (!nextPayload) return;

  const newTabId = `${TAB_PAYLOAD_PREFIX}${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  try {
    localStorage.setItem(newTabId, JSON.stringify(nextPayload));
  } catch (e) {
    return;
  }

  const url = new URL(window.location.href);
  url.searchParams.set("id", newTabId);
  url.searchParams.set("slot", targetSlot);
  window.location.href = url.toString();
}

function setActiveSlotButton(slot) {
  const buttons = document.querySelectorAll("#slotBar .slot-btn");
  buttons.forEach((btn) => {
    btn.classList.toggle("active", Number(btn.dataset.slot) === slot);
  });
}

function showEmptyMessage(message) {
  const gridEl = document.getElementById("hoursCardsGrid");
  const summaryEl = document.getElementById("periodRainSummary");
  const emptyEl = document.getElementById("emptyMsg");

  gridEl.innerHTML = "";
  gridEl.classList.add("hidden");
  summaryEl.classList.add("hidden");
  emptyEl.textContent = message;
  emptyEl.classList.remove("hidden");
}

function createHourCard({
  timeStr,
  isCurrentHour,
  cloudPercent,
  hasThunderstorm,
  isNight,
  tempStr,
  rainStr,
  gustStr
}) {
  const card = document.createElement("div");
  card.className = "forecast-card";
  if (isCurrentHour) card.classList.add("current-hour-card");

  const header = document.createElement("div");
  header.className = "forecast-card__header";

  const title = document.createElement("div");
  title.className = "forecast-card__title";
  title.textContent = isCurrentHour ? `${timeStr} (agora)` : timeStr;
  header.appendChild(title);

  const body = document.createElement("div");
  body.className = "forecast-card__body";

  const leftGroup = document.createElement("div");
  leftGroup.className = "forecast-card__left";

  const iconWrap = document.createElement("div");
  iconWrap.className = `forecast-card__icon-wrap ${getCloudBgClass(cloudPercent, hasThunderstorm)}`;
  iconWrap.appendChild(getCloudIconEl(cloudPercent, hasThunderstorm, isNight));

  const tempsWrap = document.createElement("div");
  tempsWrap.className = "forecast-card__temps";

  const tempEl = document.createElement("span");
  tempEl.className = "forecast-card__temp-max";
  tempEl.textContent = tempStr;
  tempsWrap.appendChild(tempEl);

  leftGroup.appendChild(iconWrap);
  leftGroup.appendChild(tempsWrap);

  const rainEl = document.createElement("div");
  rainEl.className = "forecast-card__rain";
  rainEl.textContent = rainStr;

  body.appendChild(leftGroup);
  body.appendChild(rainEl);

  const footer = document.createElement("div");
  footer.className = "forecast-card__footer";
  footer.textContent = `Rajadas de vento: ${gustStr}`;

  card.appendChild(header);
  card.appendChild(body);
  card.appendChild(footer);

  return card;
}

function renderHoursForSlot(slot) {
  currentSlot = slot;
  setActiveSlotButton(slot);

  const gridEl = document.getElementById("hoursCardsGrid");
  const summaryEl = document.getElementById("periodRainSummary");
  const emptyEl = document.getElementById("emptyMsg");

  gridEl.innerHTML = "";

  const range = SLOT_RANGES[slot] || SLOT_RANGES[0];
  const filtered = currentHoursList.filter(
    (h) => Number(h.hour) >= range.start && Number(h.hour) <= range.end
  );

  if (filtered.length === 0) {
    showEmptyMessage("Dados horários indisponíveis para este intervalo.");
    return;
  }

  emptyEl.classList.add("hidden");
  gridEl.classList.remove("hidden");

  const localHour = getLocalCurrentHour();
  const isToday = isDisplayedDayToday();
  let totalRain = 0;

  filtered.forEach((h) => {
    const hourNum = Number(h.hour);
    const isCurrentHour = isToday && hourNum === localHour;
    const precipVal =
      h.precip !== null && h.precip !== undefined && !Number.isNaN(Number(h.precip))
        ? Number(h.precip)
        : 0;
    totalRain += precipVal;

    const timeStr = `${String(hourNum).padStart(2, "0")}:00`;
    const tempStr = h.temp !== null && h.temp !== undefined ? `${Math.round(h.temp)}°` : "--";
    const rainStr = `${precipVal.toFixed(1)} mm`;
    const gustStr =
      h.gusts !== null && h.gusts !== undefined ? `${Math.round(h.gusts)} km/h` : "--";
    const hasThunder = h.hasThunderstorm ?? isThunderstormCode(h.weatherCode);

    gridEl.appendChild(
      createHourCard({
        timeStr,
        isCurrentHour,
        cloudPercent: h.cloud ?? 0,
        hasThunderstorm: hasThunder,
        isNight: isNightHour(
          hourNum,
          currentPayload?.dateStr,
          currentPayload?.sunTimes,
          currentPayload?.timezone
        ),
        tempStr,
        rainStr,
        gustStr
      })
    );
  });

  summaryEl.textContent = `Chuva acumulada: ${totalRain.toFixed(1)} mm`;
  summaryEl.classList.remove("hidden");
}

function stepSlot(direction) {
  if (!currentHoursList || currentHoursList.length === 0) return;
  const currentIndex = SLOTS_ORDER.indexOf(currentSlot);
  if (currentIndex === -1) return;
  const nextIndex = currentIndex + direction;

  if (nextIndex >= 0 && nextIndex < SLOTS_ORDER.length) {
    renderHoursForSlot(SLOTS_ORDER[nextIndex]);
  } else if (nextIndex >= SLOTS_ORDER.length) {
    navigateToAdjacentDay(1, 0);
  } else {
    navigateToAdjacentDay(-1, 18);
  }
}

function initKeyboardNavigation() {
  document.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    if (["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName)) return;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      stepSlot(1);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      stepSlot(-1);
    }
  });
}

function initSlotButtons() {
  const buttons = document.querySelectorAll("#slotBar .slot-btn");
  buttons.forEach((btn) => {
    btn.addEventListener("click", () => {
      renderHoursForSlot(Number(btn.dataset.slot));
    });
  });
}

function renderHourlyPage() {
  initSlotButtons();
  initKeyboardNavigation();

  const params = new URLSearchParams(window.location.search);
  const tabId = params.get("id");
  const slotParam = params.get("slot");

  const titleEl = document.getElementById("pageTitle");
  const subtitleEl = document.getElementById("pageSubtitle");
  const slotBar = document.getElementById("slotBar");

  if (!tabId) {
    slotBar.style.display = "none";
    subtitleEl.textContent = "Nenhum dia selecionado.";
    showEmptyMessage("Abra esta página clicando em um dia na previsão principal.");
    return;
  }

  let payload = null;
  try {
    const raw = localStorage.getItem(tabId);
    payload = raw ? JSON.parse(raw) : null;
  } catch (e) {
    payload = null;
  }

  if (!payload || !Array.isArray(payload.hoursList)) {
    slotBar.style.display = "none";
    subtitleEl.textContent = "Dados não encontrados ou expirados.";
    showEmptyMessage("Não foi possível localizar os dados horários deste dia.");
    return;
  }

  currentPayload = payload;
  document.title = `${payload.dateLabel} - ${payload.cityName}`;
  titleEl.textContent = payload.dateLabel;
  subtitleEl.textContent = payload.cityName;

  if (payload.hoursList.length === 0) {
    slotBar.style.display = "none";
    showEmptyMessage("Dados horários indisponíveis para este dia.");
    return;
  }

  currentHoursList = payload.hoursList;
  const parsedSlot = slotParam !== null ? Number(slotParam) : NaN;
  currentSlot = SLOTS_ORDER.includes(parsedSlot)
    ? parsedSlot
    : getSlotForHour(getLocalCurrentHour());

  renderHoursForSlot(currentSlot);
}

window.addEventListener("DOMContentLoaded", renderHourlyPage);
