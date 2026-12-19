(() => {
  'use strict';

  const STORAGE_KEY = 'terraria_weather_state_v4';
  const MAX_SLOTS = 9;

  const PRESET_CITIES = [
    { name: 'Москва', country: 'Россия', lat: 55.7558, lon: 37.6173 },
    { name: 'Санкт-Петербург', country: 'Россия', lat: 59.9343, lon: 30.3351 },
    { name: 'Новосибирск', country: 'Россия', lat: 55.0084, lon: 82.9357 },
    { name: 'Екатеринбург', country: 'Россия', lat: 56.8389, lon: 60.6057 },
    { name: 'Казань', country: 'Россия', lat: 55.7961, lon: 49.1064 },
    { name: 'Нижний Новгород', country: 'Россия', lat: 56.2965, lon: 43.9361 },
    { name: 'Краснодар', country: 'Россия', lat: 45.0355, lon: 38.9753 },
    { name: 'Сочи', country: 'Россия', lat: 43.5855, lon: 39.7231 },
    { name: 'Владивосток', country: 'Россия', lat: 43.1155, lon: 131.8855 },
    { name: 'Калининград', country: 'Россия', lat: 54.7104, lon: 20.4522 },
    { name: 'Самара', country: 'Россия', lat: 53.1959, lon: 50.1002 },
    { name: 'Ростов-на-Дону', country: 'Россия', lat: 47.2357, lon: 39.7015 },
    { name: 'Минск', country: 'Беларусь', lat: 53.9006, lon: 27.559 },
    { name: 'Алматы', country: 'Казахстан', lat: 43.222, lon: 76.8512 },
    { name: 'Астана', country: 'Казахстан', lat: 51.1694, lon: 71.4491 },
    { name: 'Стамбул', country: 'Турция', lat: 41.0082, lon: 28.9784 },
    { name: 'Лондон', country: 'Великобритания', lat: 51.5072, lon: -0.1276 },
    { name: 'Париж', country: 'Франция', lat: 48.8566, lon: 2.3522 },
    { name: 'Берлин', country: 'Германия', lat: 52.52, lon: 13.405 },
    { name: 'Франкфурт-на-Майне', country: 'Германия', lat: 50.1109, lon: 8.6821 },
    { name: 'Токио', country: 'Япония', lat: 35.6762, lon: 139.6503 },
    { name: 'Нью-Йорк', country: 'США', lat: 40.7128, lon: -74.006 },
    { name: 'Сидней', country: 'Австралия', lat: -33.8688, lon: 151.2093 },
    { name: 'Дубай', country: 'ОАЭ', lat: 25.2048, lon: 55.2708 }
  ];

  function detectCalendarSeason(lat = 55, isoDate = null) {
    const d = isoDate ? new Date(isoDate) : new Date();
    let month = Number.isNaN(d.getTime()) ? new Date().getMonth() : d.getMonth();
    if (lat < 0) month = (month + 6) % 12;
    if (month === 11 || month === 0 || month === 1) return 'winter';
    if (month >= 2 && month <= 4) return 'spring';
    if (month >= 5 && month <= 7) return 'summer';
    return 'autumn';
  }

  // Логический выбор визуального сезона с учётом реальной температуры и осадков
  function resolveVisualSeason(calendarSeason, temp, weatherType) {
    // Снежная зима — только если действительно холодно (<= 1°C)
    if (temp <= -2) return 'winter';
    if (temp <= 1 && (calendarSeason === 'winter' || weatherType === 'snow')) {
      return 'winter';
    }

    // Если по календарю зима, но на улице плюс
    if (calendarSeason === 'winter') {
      if (temp >= 15) return 'summer'; // тёплый климат (Дубай, тропики)
      return 'mild_winter';            // бесснежная прохладная зима
    }

    // Осень при высокой температуре выглядит как тёплое лето
    if (calendarSeason === 'autumn' && temp >= 23) return 'summer';

    return calendarSeason;
  }

  const state = {
    cities: [],
    activeId: null,
    soundEnabled: true,
    weatherCache: new Map(),
    suggestions: [],
    selectedCandidate: null,
    highlightIndex: -1,
    activeScene: {
      type: 'clear',
      isDay: true,
      season: 'summer',
      temp: 18,
      wind: 10
    }
  };

  const dom = {
    canvas: document.getElementById('sky-canvas'),
    btnSound: document.getElementById('btn-sound'),
    btnRefresh: document.getElementById('btn-refresh'),
    btnAddTop: document.getElementById('btn-add-top'),
    hotbar: document.getElementById('city-hotbar'),

    stateLoading: document.getElementById('state-loading'),
    loadingText: document.getElementById('loading-text'),
    stateError: document.getElementById('state-error'),
    errorMessage: document.getElementById('error-message'),
    btnRetry: document.getElementById('btn-retry'),
    btnErrorAdd: document.getElementById('btn-error-add'),
    stateEmpty: document.getElementById('state-empty'),
    btnEmptyGeo: document.getElementById('btn-empty-geo'),
    btnEmptyAdd: document.getElementById('btn-empty-add'),
    stateWeather: document.getElementById('state-weather'),

    cityName: document.getElementById('city-name'),
    cityCountry: document.getElementById('city-country'),
    currentIcon: document.getElementById('current-icon'),
    currentTemp: document.getElementById('current-temp'),
    currentDesc: document.getElementById('current-desc'),
    statFeels: document.getElementById('stat-feels'),
    statWind: document.getElementById('stat-wind'),
    statHumidity: document.getElementById('stat-humidity'),
    statPressure: document.getElementById('stat-pressure'),
    forecastGrid: document.getElementById('forecast-grid'),

    modalOverlay: document.getElementById('modal-overlay'),
    btnModalClose: document.getElementById('btn-modal-close'),
    modalGeoNotice: document.getElementById('modal-geo-notice'),
    addCityForm: document.getElementById('add-city-form'),
    cityInput: document.getElementById('city-input'),
    cityDropdown: document.getElementById('city-dropdown'),
    cityInputError: document.getElementById('city-input-error'),
    btnUseGeo: document.getElementById('btn-use-geo')
  };

  /* ======================== ЗВУКИ TERRARIA ======================== */
  let audioCtx = null;
  const TERRARIA_SOUNDS = {
    tick: './sounds/Menu_Tick.wav',
    open: './sounds/Menu_Open.wav',
    close: './sounds/Menu_Close.wav',
    grab: './sounds/Grab.wav',
    coins: './sounds/Coins.wav',
    hurt: './sounds/Player_Hit_0.wav'
  };

  const audioBank = {};
  Object.entries(TERRARIA_SOUNDS).forEach(([key, src]) => {
    const audio = new Audio();
    audio.src = src;
    audio.volume = 0.45;
    audio.preload = 'auto';
    audio.addEventListener('canplaythrough', () => { audioBank[key] = audio; }, { once: true });
  });

  function playSynthTerraria(name) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    if (!audioCtx) audioCtx = new AudioContextClass();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const now = audioCtx.currentTime;

    const note = (freq, start, dur, type = 'triangle', vol = 0.08, endFreq = null) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + start);
      if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, now + start + dur);
      gain.gain.setValueAtTime(0.001, now + start);
      gain.gain.linearRampToValueAtTime(vol, now + start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.001, now + start + dur);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now + start);
      osc.stop(now + start + dur + 0.01);
    };

    if (name === 'tick') note(880, 0, 0.045, 'triangle', 0.09, 520);
    if (name === 'open') { note(340, 0, 0.08, 'triangle', 0.08, 620); note(520, 0.04, 0.09, 'sine', 0.06, 780); }
    if (name === 'close') note(600, 0, 0.09, 'triangle', 0.08, 300);
    if (name === 'grab') note(420, 0, 0.05, 'sine', 0.09, 680);
    if (name === 'coins') { note(1568, 0, 0.08, 'sine', 0.07); note(2093, 0.055, 0.14, 'sine', 0.07); }
    if (name === 'hurt') note(180, 0, 0.15, 'sawtooth', 0.07, 70);
  }

  function playTerrariaSound(name) {
    if (!state.soundEnabled) return;
    try {
      if (audioBank[name]) {
        const clone = audioBank[name].cloneNode();
        clone.volume = 0.45;
        clone.play().catch(() => playSynthTerraria(name));
      } else {
        playSynthTerraria(name);
      }
    } catch {}
  }

  const sfx = {
    click: () => playTerrariaSound('tick'),
    open: () => playTerrariaSound('open'),
    close: () => playTerrariaSound('close'),
    grab: () => playTerrariaSound('grab'),
    success: () => playTerrariaSound('coins'),
    error: () => playTerrariaSound('hurt')
  };

  /* ======================== ПОГОДА И ПИКСЕЛЬНЫЕ ИКОНКИ ======================== */
  function describeWeather(code, isDay = true) {
    if (code === 0) return { label: isDay ? 'Ясно' : 'Ясная ночь', type: 'clear' };
    if ([1, 2].includes(code)) return { label: 'Облачно с прояснениями', type: 'partly' };
    if (code === 3) return { label: 'Пасмурно', type: 'cloudy' };
    if ([45, 48].includes(code)) return { label: 'Туман', type: 'fog' };
    if ([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return { label: 'Дождь', type: 'rain' };
    if ([71, 73, 75, 77, 85, 86].includes(code)) return { label: 'Снег', type: 'snow' };
    if ([95, 96, 99].includes(code)) return { label: 'Гроза', type: 'storm' };
    return { label: 'Облачно', type: 'cloudy' };
  }

  function getPixelIconSvg(type, isDay = true) {
    if (type === 'clear') {
      return isDay
        ? `<svg viewBox="0 0 16 16" shape-rendering="crispEdges"><rect x="6" y="1" width="4" height="2" fill="#ffd94a"/><rect x="6" y="13" width="4" height="2" fill="#ffd94a"/><rect x="1" y="6" width="2" height="4" fill="#ffd94a"/><rect x="13" y="6" width="2" height="4" fill="#ffd94a"/><rect x="3" y="3" width="10" height="10" fill="#11152c"/><rect x="4" y="4" width="8" height="8" fill="#ffb81c"/><rect x="5" y="5" width="6" height="6" fill="#fff280"/></svg>`
        : `<svg viewBox="0 0 16 16" shape-rendering="crispEdges"><rect x="4" y="2" width="8" height="12" fill="#11152c"/><rect x="5" y="3" width="6" height="10" fill="#dce6ff"/><rect x="8" y="4" width="4" height="8" fill="#23306b"/><rect x="12" y="2" width="2" height="2" fill="#ffd94a"/></svg>`;
    }
    if (type === 'partly') return `<svg viewBox="0 0 16 16" shape-rendering="crispEdges"><rect x="1" y="1" width="8" height="8" fill="#11152c"/><rect x="2" y="2" width="6" height="6" fill="#ffd94a"/><rect x="4" y="6" width="10" height="8" fill="#11152c"/><rect x="5" y="7" width="8" height="6" fill="#e6eeff"/></svg>`;
    if (type === 'rain') return `<svg viewBox="0 0 16 16" shape-rendering="crispEdges"><rect x="2" y="2" width="12" height="8" fill="#11152c"/><rect x="3" y="3" width="10" height="6" fill="#8ea4d2"/><rect x="4" y="11" width="2" height="3" fill="#4cc9ff"/><rect x="8" y="10" width="2" height="4" fill="#4cc9ff"/><rect x="11" y="11" width="2" height="3" fill="#4cc9ff"/></svg>`;
    if (type === 'snow') return `<svg viewBox="0 0 16 16" shape-rendering="crispEdges"><rect x="2" y="2" width="12" height="8" fill="#11152c"/><rect x="3" y="3" width="10" height="6" fill="#d9e7ff"/><rect x="4" y="11" width="2" height="2" fill="#fff"/><rect x="8" y="12" width="2" height="2" fill="#fff"/><rect x="11" y="10" width="2" height="2" fill="#fff"/></svg>`;
    if (type === 'storm') return `<svg viewBox="0 0 16 16" shape-rendering="crispEdges"><rect x="2" y="1" width="12" height="8" fill="#11152c"/><rect x="3" y="2" width="10" height="6" fill="#5e6b94"/><rect x="8" y="8" width="3" height="2" fill="#ffd94a"/><rect x="6" y="10" width="4" height="2" fill="#ffd94a"/><rect x="7" y="12" width="2" height="3" fill="#fff59c"/></svg>`;
    return `<svg viewBox="0 0 16 16" shape-rendering="crispEdges"><rect x="3" y="3" width="10" height="8" fill="#11152c"/><rect x="1" y="5" width="14" height="7" fill="#11152c"/><rect x="4" y="4" width="8" height="6" fill="#e0ebff"/><rect x="2" y="6" width="12" height="5" fill="#b4c4eb"/></svg>`;
  }

  /* ======================== LOCAL STORAGE ======================== */
  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        cities: state.cities,
        activeId: state.activeId,
        soundEnabled: state.soundEnabled
      }));
    } catch {}
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return false;
      const parsed = JSON.parse(raw);
      if (typeof parsed.soundEnabled === 'boolean') state.soundEnabled = parsed.soundEnabled;
      if (Array.isArray(parsed.cities) && parsed.cities.length > 0) {
        state.cities = parsed.cities.filter((c) => c && typeof c.lat === 'number' && typeof c.lon === 'number' && typeof c.name === 'string');
        state.activeId = parsed.activeId || (state.cities[0] ? state.cities[0].id : null);
        return state.cities.length > 0;
      }
    } catch {}
    return false;
  }

  /* ======================== UI ======================== */
  function setViewState(mode, message = '') {
    dom.stateLoading.classList.toggle('hidden', mode !== 'loading');
    dom.stateError.classList.toggle('hidden', mode !== 'error');
    dom.stateEmpty.classList.toggle('hidden', mode !== 'empty');
    dom.stateWeather.classList.toggle('hidden', mode !== 'weather');
    if (mode === 'loading' && message) dom.loadingText.textContent = message;
    if (mode === 'error' && message) dom.errorMessage.textContent = message;
    dom.btnRefresh.disabled = mode === 'loading' || state.cities.length === 0;
  }

  function updateSoundButton() {
    dom.btnSound.textContent = state.soundEnabled ? '🔊' : '🔇';
    dom.btnSound.setAttribute('aria-pressed', String(state.soundEnabled));
  }

  function renderHotbar() {
    dom.hotbar.innerHTML = '';

    state.cities.forEach((city) => {
      const slot = document.createElement('div');
      slot.className = 'city-slot' + (city.id === state.activeId ? ' active' : '');
      slot.setAttribute('role', 'tab');
      slot.setAttribute('aria-selected', String(city.id === state.activeId));
      slot.tabIndex = 0;

      const nameEl = document.createElement('span');
      nameEl.className = 'slot-name';
      nameEl.textContent = city.isGeo ? `📍 ${city.name}` : city.name;

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'slot-remove';
      removeBtn.textContent = '×';
      removeBtn.setAttribute('aria-label', `Удалить ${city.name}`);
      removeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        sfx.close();
        removeCity(city.id);
      });

      slot.append(nameEl, removeBtn);

      const selectHandler = () => {
        if (state.activeId === city.id) return;
        sfx.grab();
        state.activeId = city.id;
        saveState();
        renderHotbar();
        loadActiveCityWeather(false);
      };

      slot.addEventListener('click', selectHandler);
      slot.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectHandler(); }
      });

      dom.hotbar.appendChild(slot);
    });
  }

  function removeCity(id) {
    state.cities = state.cities.filter((c) => c.id !== id);
    state.weatherCache.delete(id);
    if (state.cities.length === 0) {
      state.activeId = null;
      saveState();
      renderHotbar();
      setViewState('empty');
      return;
    }
    if (state.activeId === id) state.activeId = state.cities[0].id;
    saveState();
    renderHotbar();
    loadActiveCityWeather(false);
  }

  /* ======================== ГЕОКОДИРОВАНИЕ И ПОГОДА ======================== */
  async function reverseGeocode(lat, lon) {
    try {
      const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&localityLanguage=ru`;
      const res = await fetch(url);
      if (!res.ok) throw new Error();
      const data = await res.json();
      return {
        name: data.city || data.locality || data.principalSubdivision || 'Текущее местоположение',
        country: data.countryName || ''
      };
    } catch {
      return { name: 'Текущее местоположение', country: '' };
    }
  }

  async function fetchWeather(city) {
    const params = new URLSearchParams({
      latitude: city.lat.toFixed(4),
      longitude: city.lon.toFixed(4),
      current: 'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,surface_pressure,wind_speed_10m',
      daily: 'weather_code,temperature_2m_max,temperature_2m_min',
      timezone: 'auto',
      forecast_days: '4'
    });
    const response = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`, { cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    if (!data.current || !data.daily) throw new Error('Некорректный формат данных.');
    return data;
  }

  async function loadActiveCityWeather(forceRefresh = false) {
    const city = state.cities.find((c) => c.id === state.activeId);
    if (!city) { setViewState('empty'); return; }
    if (!forceRefresh && state.weatherCache.has(city.id)) {
      renderWeather(city, state.weatherCache.get(city.id));
      return;
    }
    setViewState('loading', `Загрузка: ${city.name}...`);
    try {
      const data = await fetchWeather(city);
      state.weatherCache.set(city.id, data);
      if (state.activeId === city.id) renderWeather(city, data);
    } catch (err) {
      if (state.activeId === city.id) {
        sfx.error();
        setViewState('error', err.message || 'Не удалось получить прогноз.');
      }
    }
  }

  function formatDayName(isoDate, index) {
    if (index === 0) return 'Сегодня';
    if (index === 1) return 'Завтра';
    const w = new Date(`${isoDate}T12:00:00`).toLocaleDateString('ru-RU', { weekday: 'short' });
    return w.charAt(0).toUpperCase() + w.slice(1);
  }

  function renderWeather(city, data) {
    const cur = data.current;
    const isDay = cur.is_day === 1;
    const info = describeWeather(cur.weather_code, isDay);
    const calSeason = detectCalendarSeason(city.lat, cur.time);
    const visualSeason = resolveVisualSeason(calSeason, cur.temperature_2m, info.type);

    state.activeScene = {
      type: info.type,
      isDay,
      season: visualSeason,
      temp: cur.temperature_2m,
      wind: cur.wind_speed_10m || 8
    };

    dom.cityName.textContent = city.isGeo ? `📍 ${city.name}` : city.name;
    dom.cityCountry.textContent = city.country || '';

    dom.currentIcon.innerHTML = getPixelIconSvg(info.type, isDay);
    dom.currentTemp.textContent = `${Math.round(cur.temperature_2m)}°`;
    dom.currentDesc.textContent = info.label;
    dom.statFeels.textContent = `${Math.round(cur.apparent_temperature)}°C`;
    dom.statWind.textContent = `${Math.round(cur.wind_speed_10m)} км/ч`;
    dom.statHumidity.textContent = `${Math.round(cur.relative_humidity_2m)}%`;
    dom.statPressure.textContent = `${Math.round(cur.surface_pressure)} гПа`;

    dom.forecastGrid.innerHTML = '';
    (data.daily.time || []).slice(0, 4).forEach((isoDate, i) => {
      const dayInfo = describeWeather(data.daily.weather_code[i], true);
      const card = document.createElement('article');
      card.className = 'forecast-card' + (i === 0 ? ' is-today' : '');
      card.innerHTML = `
        <div class="fc-day">${formatDayName(isoDate, i)}</div>
        <div class="fc-date">${new Date(`${isoDate}T12:00:00`).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })}</div>
        <div class="fc-icon" aria-hidden="true">${getPixelIconSvg(dayInfo.type, true)}</div>
        <div class="fc-temps">
          <span>${Math.round(data.daily.temperature_2m_max[i])}°</span>
          <span class="fc-min">${Math.round(data.daily.temperature_2m_min[i])}°</span>
        </div>
        <div class="fc-desc">${dayInfo.label}</div>
      `;
      dom.forecastGrid.appendChild(card);
    });

    setViewState('weather');
  }

  function requestGeolocation(isInitial = false) {
    if (!navigator.geolocation) {
      if (isInitial) { setViewState('empty'); openModal(true); }
      else dom.cityInputError.textContent = 'Геолокация не поддерживается браузером.';
      return;
    }
    setViewState('loading', 'Определяем город...');
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lon = pos.coords.longitude;
        const place = await reverseGeocode(lat, lon);
        const existingGeo = state.cities.find((c) => c.isGeo);
        if (existingGeo) {
          existingGeo.name = place.name;
          existingGeo.country = place.country;
          existingGeo.lat = lat;
          existingGeo.lon = lon;
          state.activeId = existingGeo.id;
          state.weatherCache.delete(existingGeo.id);
        } else {
          const geoCity = { id: 'geo_current', name: place.name, country: place.country, lat, lon, isGeo: true };
          state.cities.unshift(geoCity);
          if (state.cities.length > MAX_SLOTS) state.cities.pop();
          state.activeId = geoCity.id;
        }
        closeModal();
        saveState();
        renderHotbar();
        sfx.success();
        loadActiveCityWeather(true);
      },
      () => {
        sfx.error();
        if (state.cities.length === 0) setViewState('empty');
        else loadActiveCityWeather(false);
        openModal(true);
      },
      { timeout: 10000, maximumAge: 300000 }
    );
  }

  /* ======================== МОДАЛКА И АВТОДОПОЛНЕНИЕ ======================== */
  let searchTimer = null;
  let searchAbortController = null;

  function openModal(showGeoNotice = false) {
    dom.modalOverlay.classList.remove('hidden');
    dom.modalGeoNotice.classList.toggle('hidden', !showGeoNotice);
    dom.cityInput.value = '';
    dom.cityInputError.textContent = '';
    state.selectedCandidate = null;
    state.suggestions = [];
    state.highlightIndex = -1;
    hideDropdown();
    setTimeout(() => dom.cityInput.focus(), 40);
  }

  function closeModal() {
    dom.modalOverlay.classList.add('hidden');
    hideDropdown();
  }

  function hideDropdown() {
    dom.cityDropdown.classList.add('hidden');
    dom.cityDropdown.innerHTML = '';
    dom.cityInput.setAttribute('aria-expanded', 'false');
  }

  function renderDropdown(items, loading = false) {
    dom.cityDropdown.innerHTML = '';
    state.suggestions = items;
    state.highlightIndex = -1;

    if (loading || items.length === 0) {
      const li = document.createElement('li');
      li.className = 'dropdown-status';
      li.textContent = loading ? 'Поиск...' : 'Ничего не найдено';
      dom.cityDropdown.appendChild(li);
      dom.cityDropdown.classList.remove('hidden');
      dom.cityInput.setAttribute('aria-expanded', 'true');
      return;
    }

    items.forEach((city, idx) => {
      const li = document.createElement('li');
      li.className = 'dropdown-item';
      li.setAttribute('role', 'option');
      li.innerHTML = `<span>${city.name}${city.admin ? ', ' + city.admin : ''}</span><span class="dropdown-country">${city.country || ''}</span>`;
      li.addEventListener('mousedown', (e) => { e.preventDefault(); pickSuggestion(idx); });
      dom.cityDropdown.appendChild(li);
    });

    dom.cityDropdown.classList.remove('hidden');
    dom.cityInput.setAttribute('aria-expanded', 'true');
  }

  function pickSuggestion(index) {
    const picked = state.suggestions[index];
    if (!picked) return;
    sfx.click();
    state.selectedCandidate = picked;
    dom.cityInput.value = picked.country ? `${picked.name}, ${picked.country}` : picked.name;
    dom.cityInputError.textContent = '';
    hideDropdown();
  }

  async function searchCities(query) {
    const trimmed = query.trim();
    if (trimmed.length < 2) { hideDropdown(); return; }

    const q = trimmed.toLowerCase();
    const localMatches = PRESET_CITIES.filter((c) => c.name.toLowerCase().includes(q)).slice(0, 6);
    renderDropdown(localMatches, localMatches.length === 0);

    if (searchAbortController) searchAbortController.abort();
    searchAbortController = new AbortController();

    try {
      const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(trimmed)}&count=6&language=ru&format=json`;
      const res = await fetch(url, { signal: searchAbortController.signal });
      if (!res.ok) return;
      const data = await res.json();
      const apiCities = (data.results || []).map((r) => ({
        name: r.name,
        admin: r.admin1 && r.admin1 !== r.name ? r.admin1 : '',
        country: r.country || '',
        lat: r.latitude,
        lon: r.longitude
      }));

      const combined = [...localMatches];
      apiCities.forEach((ac) => {
        if (!combined.some((c) => c.name.toLowerCase() === ac.name.toLowerCase() && Math.abs(c.lat - ac.lat) < 0.2)) {
          combined.push(ac);
        }
      });

      if (dom.cityInput.value.trim() === trimmed) renderDropdown(combined.slice(0, 7), false);
    } catch (err) {
      if (err.name !== 'AbortError' && localMatches.length === 0) renderDropdown([], false);
    }
  }

  function handleAddCitySubmit(e) {
    e.preventDefault();
    dom.cityInputError.textContent = '';

    if (state.cities.length >= MAX_SLOTS) {
      sfx.error();
      dom.cityInputError.textContent = `Максимум ${MAX_SLOTS} городов.`;
      return;
    }

    const rawValue = dom.cityInput.value.trim();
    if (!rawValue) {
      sfx.error();
      dom.cityInputError.textContent = 'Введите название города.';
      return;
    }

    let candidate = state.selectedCandidate;
    if (!candidate) {
      const n = rawValue.toLowerCase();
      candidate =
        state.suggestions.find((c) => c.name.toLowerCase() === n || `${c.name}, ${c.country}`.toLowerCase() === n) ||
        PRESET_CITIES.find((c) => c.name.toLowerCase() === n || `${c.name}, ${c.country}`.toLowerCase() === n);
    }

    if (!candidate) {
      sfx.error();
      dom.cityInputError.textContent = 'Город не найден. Выберите город из списка.';
      return;
    }

    if (state.cities.some((c) => !c.isGeo && c.name.toLowerCase() === candidate.name.toLowerCase() && Math.abs(c.lat - candidate.lat) < 0.2)) {
      sfx.error();
      dom.cityInputError.textContent = 'Этот город уже добавлен.';
      return;
    }

    const newCity = {
      id: `city_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: candidate.name,
      country: candidate.country || '',
      lat: candidate.lat,
      lon: candidate.lon,
      isGeo: false
    };
    state.cities.push(newCity);
    state.activeId = newCity.id;
    saveState();
    renderHotbar();
    closeModal();
    sfx.success();
    loadActiveCityWeather(true);
  }

/* ======================== ТЕКСТУРЫ И ФОН В СТИЛЕ TERRARIA ======================== */
  function initSeasonalField() {
    const ctx = dom.canvas.getContext('2d');
    const TILE = 16;
    const PX = 2; // размер одного «игрового» пикселя
    let w = 0, h = 0, flashAlpha = 0, bolt = null;

    const stars = Array.from({ length: 95 }, () => ({
      x: Math.random(), y: Math.random() * 0.56,
      s: Math.random() > 0.75 ? 3 : 2, p: Math.random() * Math.PI * 2
    }));
    let shootingStar = null;

    const clouds = Array.from({ length: 7 }, (_, i) => ({
      x: (i / 7) * 1.25,
      y: 0.08 + (i % 3) * 0.08,
      scale: 0.8 + (i % 3) * 0.25,
      layer: i % 2,
      sp: (i % 2 === 0 ? 0.000035 : 0.000075) + (i % 3) * 0.000018
    }));

    const particles = Array.from({ length: 120 }, () => ({
      x: Math.random(), y: Math.random(),
      sp: 0.003 + Math.random() * 0.0055,
      drift: (Math.random() - 0.5) * 0.0018
    }));
    const splashes = [];

    const birds = Array.from({ length: 4 }, (_, i) => ({
      x: Math.random(), y: 0.14 + i * 0.06,
      sp: 0.00045 + Math.random() * 0.0003,
      wing: Math.random() * 6
    }));
    const butterflies = Array.from({ length: 6 }, (_, i) => ({
      x: Math.random(), y: 0.7 + (i % 3) * 0.05,
      p: Math.random() * 6,
      color: ['#ffd94a', '#ff85c0', '#70d6ff'][i % 3]
    }));
    const fireflies = Array.from({ length: 20 }, () => ({
      x: Math.random(), y: 0.66 + Math.random() * 0.22,
      p: Math.random() * Math.PI * 2, sp: 0.00018 + Math.random() * 0.00025
    }));

    const slime = {
      x: 140, y: 0, vx: 0, vy: 0, dir: 1,
      state: 'idle', timer: 60, scaleX: 1, scaleY: 1, inited: false
    };
    const slimeDrops = [];

    const SEASONS = {
      winter: {
        skyDay: ['#639ad6', '#cbe4fc'],
        skyNight: ['#070d22', '#192b57'],
        mtn: ['#7c9ec4', '#142240'],
        mtnCap: ['#ddeeff', '#5f7a99'],
        hillFar: ['#89afd6', '#162547'],
        hillNear: ['#a8c9e8', '#1d325c'],
        grass: [['#ffffff', '#d8ecfc', '#a8cbe8', '#6a8eb0'], ['#b0cce6', '#83a2bf', '#5c7894', '#384c63']],
        dirt: [['#8c6c56', '#705442', '#573f31', '#3d2c22'], ['#45342a', '#362820', '#291e18', '#1c1410']],
        trunk: [['#734c32', '#593924', '#3d2618'], ['#382519', '#291a11', '#1a100b']],
        leaf: [['#378772', '#266957', '#17473b', '#0f2e26'], ['#1c4a3e', '#13362d', '#0c241e', '#071713']],
        snowCap: ['#f2f9ff', '#9ab8d4']
      },
      mild_winter: {
        skyDay: ['#5e82b0', '#b8cbe0'],
        skyNight: ['#090f24', '#1c2847'],
        mtn: ['#5c708a', '#162036'],
        mtnCap: null,
        hillFar: ['#5a6f87', '#182238'],
        hillNear: ['#496150', '#192922'],
        grass: [['#8da858', '#6f8a42', '#526930', '#384a20'], ['#42542b', '#314020', '#232e16', '#171f0f']],
        dirt: [['#8c5e3c', '#70492e', '#573722', '#3d2617'], ['#422d1e', '#332216', '#24170f', '#170f0a']],
        trunk: [['#734c32', '#593924', '#3d2618'], ['#382519', '#291a11', '#1a100b']],
        leaf: [['#4d875f', '#366947', '#234a31', '#163020'], ['#264531', '#1a3323', '#112418', '#0a170f']],
        snowCap: null
      },
      spring: {
        skyDay: ['#3690ed', '#b8ebff'],
        skyNight: ['#080e26', '#1c2e63'],
        mtn: ['#639bd4', '#16264a'],
        mtnCap: null,
        hillFar: ['#5ea1d4', '#17274d'],
        hillNear: ['#4ca868', '#194029'],
        grass: [['#89eb67', '#5fd444', '#3da62d', '#246b1c'], ['#3a803b', '#28632a', '#1a471e', '#0f2e13']],
        dirt: [['#a36a3e', '#85532f', '#663e22', '#472a16'], ['#4a301d', '#382415', '#291a0f', '#1a1009']],
        trunk: [['#8f5c38', '#73482a', '#4f301b'], ['#452c1b', '#332013', '#21140c']],
        leaf: [['#ffd4e8', '#f295c0', '#c96192', '#873a60'], ['#a65f82', '#7a3f5c', '#54273e', '#361627']],
        leafAlt: [['#8df073', '#52cc47', '#30962d', '#1c611c'], ['#3b873e', '#26632a', '#17451c', '#0d2b11']],
        snowCap: null
      },
      summer: {
        skyDay: ['#2178e6', '#8fd6ff'],
        skyNight: ['#060b1f', '#182759'],
        mtn: ['#4f8bc9', '#142242'],
        mtnCap: null,
        hillFar: ['#4c8cc4', '#152447'],
        hillNear: ['#389452', '#153b23'],
        grass: [['#6ee34b', '#44ba34', '#2b8a24', '#1a5c17'], ['#2d7332', '#1d5723', '#123d18', '#0a260f']],
        dirt: [['#9e653a', '#804f2b', '#633b1f', '#452814'], ['#472d1b', '#362214', '#26170d', '#170e08']],
        trunk: [['#8a5734', '#6b4224', '#4a2c17'], ['#422a19', '#301e11', '#1f130b']],
        leaf: [['#69e854', '#38b033', '#207a22', '#134d17'], ['#2e8034', '#1b5922', '#103b16', '#08240d']],
        snowCap: null
      },
      autumn: {
        skyDay: ['#5279bf', '#f2bd80'],
        skyNight: ['#101029', '#29224a'],
        mtn: ['#7c7094', '#1e1933'],
        mtnCap: null,
        hillFar: ['#8a728c', '#211c38'],
        hillNear: ['#9c683e', '#362418'],
        grass: [['#f0b848', '#cc9131', '#9c681e', '#694312'], ['#805d24', '#63461a', '#473111', '#2e1f0a']],
        dirt: [['#945c36', '#754627', '#59341c', '#3d2212'], ['#422918', '#331e11', '#24150b', '#170d07']],
        trunk: [['#78492a', '#5c361e', '#3d2313'], ['#382214', '#29180e', '#1a0f08']],
        leaf: [['#f7c03e', '#db6621', '#a13615', '#661f0b'], ['#9e711d', '#6e3211', '#4a190a', '#2e0e05']],
        leafAlt: [['#f07f37', '#c93c22', '#8c2214', '#57130b'], ['#8c451c', '#631d10', '#421009', '#290905']],
        snowCap: null
      }
    };

    /* === ГЕНЕРАТОР ПИКСЕЛЬНЫХ ТАЙЛОВ TERRARIA (8×8 -> 16×16) === */
    const tileCache = new Map();

    function hash2d(x, y, seed) {
      let n = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
      n = (n ^ (n >> 13)) * 1274126177;
      return ((n ^ (n >> 16)) >>> 0) / 4294967295;
    }

    function buildTileSprite(type, season, d, variant) {
      const key = `${type}_${season}_${d}_${variant}`;
      if (tileCache.has(key)) return tileCache.get(key);

      const c = document.createElement('canvas');
      c.width = TILE;
      c.height = TILE;
      const g = c.getContext('2d');
      const pal = SEASONS[season];
      const seed = variant * 97 + d * 31;

      const put = (gx, gy, color) => {
        g.fillStyle = color;
        g.fillRect(gx * PX, gy * PX, PX, PX);
      };

      if (type === 'dirt' || type === 'grass') {
        const dirtColors = pal.dirt[d];
        for (let gy = 0; gy < 8; gy++) {
          for (let gx = 0; gx < 8; gx++) {
            const r = hash2d(gx, gy, seed);
            let col = dirtColors[1];
            if (r < 0.16) col = dirtColors[0];
            else if (r > 0.78) col = dirtColors[2];
            else if (r > 0.92) col = dirtColors[3];
            put(gx, gy, col);
          }
        }
        // Тёмные камушки в земле
        const px1 = (variant * 3 + 1) % 6;
        const py1 = (variant * 2 + 4) % 4 + 3;
        put(px1, py1, dirtColors[3]);
        put(px1 + 1, py1, dirtColors[2]);

        if (type === 'grass') {
          const grassColors = pal.grass[d];
          // Неровный свисающий край травы/снега, как в Terraria
          const depths = [3, 4, 2, 4, 3, 2, 4, 3];
          for (let gx = 0; gx < 8; gx++) {
            const depth = depths[(gx + variant) % 8];
            put(gx, 0, grassColors[3]); // тёмная верхняя кромка
            for (let gy = 1; gy <= depth; gy++) {
              const r = hash2d(gx, gy, seed + 13);
              if (gy === 1) put(gx, gy, r > 0.35 ? grassColors[0] : grassColors[1]);
              else if (gy === depth) put(gx, gy, grassColors[2]);
              else put(gx, gy, r > 0.5 ? grassColors[1] : grassColors[2]);
            }
            // Тень от травы на земле
            if (depth + 1 < 8) put(gx, depth + 1, dirtColors[3]);
          }
        }
      } else if (type === 'stone' || type === 'ore_copper' || type === 'ore_gold') {
        const stoneCols = d === 0
          ? ['#9097a6', '#727887', '#565c6b', '#3a3e4a']
          : ['#474c5c', '#363a47', '#272a36', '#1a1c24'];
        for (let gy = 0; gy < 8; gy++) {
          for (let gx = 0; gx < 8; gx++) {
            const r = hash2d(gx, gy, seed + 55);
            let col = stoneCols[1];
            if (r < 0.18) col = stoneCols[0];
            else if (r > 0.72) col = stoneCols[2];
            if ((gy === 3 && gx > 1 && gx < 6) || (gx === 5 && gy > 3 && gy < 7)) {
              col = stoneCols[3]; // трещины камня
            }
            put(gx, gy, col);
          }
        }
        if (type !== 'stone') {
          const oreCols = type === 'ore_gold'
            ? (d === 0 ? ['#fff08a', '#e8b92c', '#9c6c0e'] : ['#9e8b38', '#755a14', '#473309'])
            : (d === 0 ? ['#f2a766', '#c97236', '#7d3e18'] : ['#8c5734', '#663a1c', '#3d200e']);
          const pts = [[2, 2], [3, 2], [4, 3], [2, 3], [5, 4], [4, 4], [3, 5]];
          pts.forEach(([ox, oy], i) => {
            put(ox, oy, oreCols[i < 2 ? 0 : i < 5 ? 1 : 2]);
          });
        }
      }

      tileCache.set(key, c);
      return c;
    }

    function resize() {
      w = dom.canvas.width = window.innerWidth;
      h = dom.canvas.height = window.innerHeight;
      ctx.imageSmoothingEnabled = false;
    }
    resize();
    window.addEventListener('resize', resize);

    function groundY(col) {
      const base = Math.floor((h - 108) / TILE) * TILE;
      return base + Math.round(Math.sin(col * 0.13) * 1.4 + Math.cos(col * 0.05) * 0.8) * TILE;
    }

    function drawPixelCircle(cx, cy, r, step = 4) {
      const rSq = r * r;
      for (let dy = -r; dy <= r; dy += step) {
        const span = Math.floor(Math.sqrt(Math.max(0, rSq - dy * dy)) / step) * step;
        if (span > 0) {
          ctx.fillRect(Math.round(cx - span), Math.round(cy + dy), span * 2, step);
        }
      }
    }

    // Облака с мягким пиксельным контуром
    function drawCloud(cx, cy, scale, isDay, isOvercast, layer) {
      const puffs = [
        { dx: -32, dy: 6, r: 16 },
        { dx: -14, dy: -4, r: 22 },
        { dx: 12, dy: -8, r: 24 },
        { dx: 34, dy: 2, r: 18 },
        { dx: 0, dy: 6, r: 20 }
      ];

      ctx.globalAlpha = layer === 0 ? 0.52 : 0.88;
      const shade = !isDay ? '#2e385e' : isOvercast ? '#7785a3' : '#bfd4f2';
      const mid = !isDay ? '#425080' : isOvercast ? '#9aa7c2' : '#e6f1ff';
      const top = !isDay ? '#56679e' : isOvercast ? '#b8c4db' : '#ffffff';

      ctx.fillStyle = shade;
      puffs.forEach((p) => drawPixelCircle(cx + p.dx * scale, cy + (p.dy + 4) * scale, p.r * scale, 4));
      ctx.fillStyle = mid;
      puffs.forEach((p) => drawPixelCircle(cx + p.dx * scale, cy + p.dy * scale, p.r * scale, 4));
      ctx.fillStyle = top;
      puffs.slice(1, 4).forEach((p) => drawPixelCircle(cx + p.dx * scale, cy + (p.dy - 3) * scale, p.r * 0.72 * scale, 4));
      ctx.globalAlpha = 1;
    }

    function drawMountainsAndHills(pal, d, season) {
      const step = 6;
      const snowLine = h - 225;

      for (let x = 0; x < w + step; x += step) {
        const wave = Math.sin(x * 0.0042) * 58 + Math.cos(x * 0.011) * 28 + Math.sin(x * 0.021) * 10;
        const topY = Math.round((h - 195 - wave) / 4) * 4;
        ctx.fillStyle = pal.mtn[d];
        ctx.fillRect(x, topY, step + 1, h - topY);

        if (season === 'winter' && pal.mtnCap && topY < snowLine) {
          ctx.fillStyle = pal.mtnCap[d];
          ctx.fillRect(x, topY, step + 1, snowLine - topY);
        }
      }

      ctx.fillStyle = pal.hillFar[d];
      for (let x = 0; x < w + step; x += step) {
        const hh = Math.round((148 + Math.sin(x * 0.006) * 34 + Math.cos(x * 0.014) * 16) / 4) * 4;
        ctx.fillRect(x, h - hh, step + 1, hh);
      }

      ctx.fillStyle = pal.hillNear[d];
      for (let x = 0; x < w + step; x += step) {
        const hh = Math.round((114 + Math.sin(x * 0.009 + 1.5) * 24 + Math.cos(x * 0.02) * 10) / 4) * 4;
        ctx.fillRect(x, h - hh, step + 1, hh);
      }
    }

    // Дерево в стиле Terraria: текстурированный ствол с корой + пиксельная крона с контуром
    function drawTree(x, gy, season, isDay, idx, time, windFactor) {
      const pal = SEASONS[season];
      const d = isDay ? 0 : 1;
      const trunkCols = pal.trunk[d];
      const trunkH = 76 + (idx % 3) * 22;
      const sway = Math.round(Math.sin(time * 0.002 * windFactor + idx) * (windFactor > 1.6 ? 2 : 1));

      // Контур корней и ствола
      ctx.fillStyle = '#141218';
      ctx.fillRect(x - 8, gy - 6, 30, 6);
      ctx.fillRect(x - 2, gy - trunkH, 18, trunkH);

      // Кора ствола (3 вертикальных полосы + сучки)
      ctx.fillStyle = trunkCols[0];
      ctx.fillRect(x, gy - trunkH, 4, trunkH);
      ctx.fillStyle = trunkCols[1];
      ctx.fillRect(x + 4, gy - trunkH, 6, trunkH);
      ctx.fillStyle = trunkCols[2];
      ctx.fillRect(x + 10, gy - trunkH, 4, trunkH);

      // Корни
      ctx.fillStyle = trunkCols[1];
      ctx.fillRect(x - 6, gy - 4, 26, 4);
      ctx.fillStyle = trunkCols[2];
      for (let by = gy - 14; by > gy - trunkH + 10; by -= 14) {
        ctx.fillRect(x + 2, by, 4, 2);
        ctx.fillRect(x + 8, by - 6, 4, 2);
      }

      const leafSet = (pal.leafAlt && idx % 2 === 0) ? pal.leafAlt[d] : pal.leaf[d];

      if (season === 'winter' || season === 'mild_winter') {
        const tiers = [
          { dx: -26, dy: 22, tw: 66, th: 16 },
          { dx: -20, dy: 6, tw: 54, th: 16 },
          { dx: -14, dy: -10, tw: 42, th: 16 },
          { dx: -8, dy: -26, tw: 30, th: 16 },
          { dx: -2, dy: -38, tw: 18, th: 12 }
        ];
        tiers.forEach((t, ti) => {
          const sx = x + t.dx + (ti > 1 ? sway : 0);
          const sy = gy - trunkH + t.dy;
          ctx.fillStyle = leafSet[3];
          ctx.fillRect(sx - 2, sy + 2, t.tw + 4, t.th);
          ctx.fillStyle = leafSet[2];
          ctx.fillRect(sx, sy + 4, t.tw, t.th - 4);
          ctx.fillStyle = leafSet[1];
          ctx.fillRect(sx + 4, sy, t.tw - 8, t.th - 4);
          ctx.fillStyle = leafSet[0];
          ctx.fillRect(sx + 8, sy, t.tw - 16, 4);
          if (season === 'winter' && pal.snowCap) {
            ctx.fillStyle = pal.snowCap[d];
            ctx.fillRect(sx + 4, sy - 2, t.tw - 8, 4);
          }
        });
      } else {
        // Боковая ветка
        const bSide = idx % 2 === 0 ? -12 : 14;
        ctx.fillStyle = '#141218';
        ctx.fillRect(x + bSide - 2, gy - trunkH + 20, 16, 8);
        ctx.fillStyle = trunkCols[1];
        ctx.fillRect(x + bSide, gy - trunkH + 22, 12, 4);

        const cx = x + 7 + sway;
        const cy = gy - trunkH - 12;

        // Тёмный пиксельный контур кроны
        ctx.fillStyle = leafSet[3];
        drawPixelCircle(cx - 16, cy + 4, 24, 4);
        drawPixelCircle(cx + 16, cy + 4, 24, 4);
        drawPixelCircle(cx, cy - 12, 28, 4);

        // Теневой и основной слои листвы
        ctx.fillStyle = leafSet[2];
        drawPixelCircle(cx - 15, cy + 4, 20, 4);
        drawPixelCircle(cx + 15, cy + 4, 20, 4);
        drawPixelCircle(cx, cy - 10, 24, 4);

        ctx.fillStyle = leafSet[1];
        drawPixelCircle(cx - 13, cy, 16, 4);
        drawPixelCircle(cx + 13, cy, 16, 4);
        drawPixelCircle(cx, cy - 14, 20, 4);

        // Светлые пиксельные кластеры листвы сверху
        ctx.fillStyle = leafSet[0];
        drawPixelCircle(cx - 6, cy - 18, 11, 4);
        drawPixelCircle(cx - 15, cy - 4, 8, 4);
        drawPixelCircle(cx + 10, cy - 12, 8, 4);
      }
    }

    function drawLightningBolt() {
      if (!bolt || bolt.alpha <= 0) return;
      ctx.strokeStyle = `rgba(255, 252, 210, ${bolt.alpha.toFixed(2)})`;
      ctx.lineWidth = 4;
      ctx.beginPath();
      bolt.points.forEach(([px, py], i) => {
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
      bolt.alpha -= 0.06;
    }

    function frame(time) {
      const { type, isDay, season, temp, wind } = state.activeScene;
      const pal = SEASONS[season] || SEASONS.summer;
      const d = isDay ? 0 : 1;
      const isStorm = type === 'storm';
      const isRain = type === 'rain' || isStorm;
      const isSnowing = type === 'snow' && temp <= 3;
      const isOvercast = isStorm || isRain || type === 'cloudy' || type === 'fog';
      const windFactor = Math.max(0.5, Math.min(3, wind / 12));

      // 1. Небо
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      if (!isDay) {
        grad.addColorStop(0, pal.skyNight[0]);
        grad.addColorStop(1, pal.skyNight[1]);
      } else if (isStorm || type === 'fog') {
        grad.addColorStop(0, '#3a496b');
        grad.addColorStop(1, '#7585a8');
      } else if (type === 'cloudy' || isRain) {
        grad.addColorStop(0, '#587196');
        grad.addColorStop(1, '#98adc9');
      } else {
        grad.addColorStop(0, pal.skyDay[0]);
        grad.addColorStop(1, pal.skyDay[1]);
      }
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // 2. Звёзды и падающая звезда ночью
      if (!isDay && !isStorm) {
        stars.forEach((s) => {
          const alpha = 0.35 + 0.65 * Math.sin(time * 0.002 + s.p);
          ctx.fillStyle = `rgba(255,248,210,${alpha.toFixed(2)})`;
          ctx.fillRect(Math.floor(s.x * w), Math.floor(s.y * h), s.s, s.s);
        });
        if (!shootingStar && Math.random() < 0.0025) {
          shootingStar = { x: Math.random() * w * 0.7 + w * 0.1, y: Math.random() * h * 0.25, life: 1 };
        }
        if (shootingStar) {
          ctx.fillStyle = `rgba(255, 250, 200, ${shootingStar.life.toFixed(2)})`;
          ctx.fillRect(shootingStar.x, shootingStar.y, 6, 3);
          ctx.fillRect(shootingStar.x - 10, shootingStar.y - 4, 8, 2);
          shootingStar.x += 9;
          shootingStar.y += 3.5;
          shootingStar.life -= 0.04;
          if (shootingStar.life <= 0) shootingStar = null;
        }
      }

      // 3. Солнце или Луна
      const sx = Math.floor(w * 0.84), sy = Math.floor(h * 0.16);
      if (isDay && !isOvercast) {
        const sunGlow = ctx.createRadialGradient(sx, sy, 16, sx, sy, 70);
        sunGlow.addColorStop(0, 'rgba(255, 240, 140, 0.42)');
        sunGlow.addColorStop(1, 'rgba(255, 240, 140, 0)');
        ctx.fillStyle = sunGlow;
        ctx.beginPath();
        ctx.arc(sx, sy, 70, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#ffe052';
        drawPixelCircle(sx, sy, 24, 4);
        ctx.fillStyle = '#fff7b5';
        drawPixelCircle(sx - 2, sy - 2, 16, 4);
      } else if (!isDay && !isStorm) {
        const moonGlow = ctx.createRadialGradient(sx, sy, 12, sx, sy, 52);
        moonGlow.addColorStop(0, 'rgba(210, 228, 255, 0.28)');
        moonGlow.addColorStop(1, 'rgba(210, 228, 255, 0)');
        ctx.fillStyle = moonGlow;
        ctx.beginPath();
        ctx.arc(sx, sy, 52, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#e1ebff';
        drawPixelCircle(sx, sy, 20, 4);
        ctx.fillStyle = pal.skyNight[0];
        drawPixelCircle(sx + 8, sy - 4, 16, 4);
      }

      // 4. Облака и горы
      clouds.filter((c) => c.layer === 0).forEach((c) => {
        c.x += c.sp * windFactor;
        if (c.x > 1.2) c.x = -0.25;
        drawCloud(Math.floor(c.x * w), Math.floor(c.y * h), c.scale, isDay, isOvercast, 0);
      });

      drawMountainsAndHills(pal, d, season);

      clouds.filter((c) => c.layer === 1).forEach((c) => {
        c.x += c.sp * windFactor;
        if (c.x > 1.2) c.x = -0.25;
        drawCloud(Math.floor(c.x * w), Math.floor(c.y * h), c.scale, isDay, isOvercast, 1);
      });

      // 5. Птицы в ясный день
      if (isDay && !isRain && !isSnowing) {
        ctx.fillStyle = '#1d2642';
        birds.forEach((b) => {
          b.x += b.sp * windFactor;
          b.wing += 0.15;
          if (b.x > 1.08) b.x = -0.08;
          const bx = Math.floor(b.x * w), by = Math.floor(b.y * h);
          const wy = Math.sin(b.wing) > 0 ? -3 : 2;
          ctx.fillRect(bx, by, 4, 2);
          ctx.fillRect(bx - 4, by + wy, 4, 2);
          ctx.fillRect(bx + 4, by + wy, 4, 2);
        });
      }

      // 6. Тайловое поле Terraria (запечённые 16×16 текстуры), деревья и декор
      const cols = Math.ceil(w / TILE) + 1;
      const grassSway = Math.round(Math.sin(time * 0.004 * windFactor));
      for (let c = 0; c < cols; c++) {
        const x = c * TILE;
        const gy = groundY(c);

        // Верхний тайл травы/снега
        ctx.drawImage(buildTileSprite('grass', season, d, c % 4), x, gy);

        // Колышущиеся травинки
        if (season !== 'winter' && c % 2 === 0) {
          ctx.fillStyle = pal.grass[d][1];
          ctx.fillRect(x + 3 + grassSway, gy - 4, 2, 4);
          ctx.fillRect(x + 11 + grassSway, gy - 5, 2, 5);
        }

        // Слои земли, камня и руды
        for (let y = gy + TILE; y < h; y += TILE) {
          const row = Math.floor((y - gy) / TILE);
          const variant = (c * 3 + row * 5) % 4;
          let tileType = 'dirt';
          if (row >= 3) {
            const oreHash = (c * 7 + row * 13) % 29;
            tileType = oreHash === 0 ? 'ore_gold' : oreHash === 11 ? 'ore_copper' : 'stone';
          }
          ctx.drawImage(buildTileSprite(tileType, season, d, variant), x, y);
        }

        // Деревья
        if (c % 11 === 4) {
          drawTree(x, gy, season, isDay, c, time, windFactor);
        }

        // Декор поверхности
        if (c % 11 !== 4 && c % 11 !== 5) {
          if (!isDay && c % 17 === 9) {
            const tGlow = ctx.createRadialGradient(x + 8, gy - 18, 4, x + 8, gy - 18, 36);
            tGlow.addColorStop(0, 'rgba(255, 190, 70, 0.36)');
            tGlow.addColorStop(1, 'rgba(255, 190, 70, 0)');
            ctx.fillStyle = tGlow;
            ctx.beginPath();
            ctx.arc(x + 8, gy - 18, 36, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = '#5c3b1e';
            ctx.fillRect(x + 6, gy - 16, 4, 16);
            const fl = Math.sin(time * 0.025 + c) > 0 ? 1 : 0;
            ctx.fillStyle = '#ff981a';
            ctx.fillRect(x + 4, gy - 23 - fl, 8, 8);
            ctx.fillStyle = '#fff275';
            ctx.fillRect(x + 6, gy - 21 - fl, 4, 5);
          } else if (c % 15 === 6) {
            ctx.fillStyle = '#141218';
            ctx.fillRect(x + 1, gy - 7, 14, 7);
            ctx.fillStyle = isDay ? '#7f8694' : '#3a3f4d';
            ctx.fillRect(x + 3, gy - 5, 10, 5);
            ctx.fillStyle = isDay ? '#b0b7c4' : '#555c6e';
            ctx.fillRect(x + 3, gy - 5, 6, 2);
          } else if (isDay && season === 'spring' && c % 6 === 2) {
            ctx.fillStyle = '#3ca832';
            ctx.fillRect(x + 7, gy - 8, 2, 8);
            ctx.fillStyle = c % 2 === 0 ? '#ff94c2' : '#fff37a';
            ctx.fillRect(x + 5, gy - 12, 6, 5);
          } else if (isDay && season === 'summer' && c % 13 === 2) {
            ctx.fillStyle = '#339e2b';
            ctx.fillRect(x + 7, gy - 14, 3, 14);
            ctx.fillStyle = '#ffd94a';
            ctx.fillRect(x + 4, gy - 20, 9, 8);
            ctx.fillStyle = '#6b4122';
            ctx.fillRect(x + 6, gy - 18, 5, 4);
          } else if ((season === 'autumn' || isRain) && c % 12 === 2) {
            ctx.fillStyle = '#e8dcc8';
            ctx.fillRect(x + 6, gy - 6, 4, 6);
            ctx.fillStyle = '#d9483b';
            ctx.fillRect(x + 4, gy - 10, 8, 4);
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(x + 6, gy - 9, 2, 2);
          }
        }
      }

      // 7. Слизень с физикой и полупрозрачной гелевой текстурой Terraria
      const sCol = Math.max(0, Math.min(cols - 1, Math.floor(slime.x / TILE)));
      const sGround = groundY(sCol);
      if (!slime.inited) { slime.y = sGround; slime.inited = true; }

      if (slime.state === 'idle') {
        slime.y = sGround;
        const breath = Math.sin(time * 0.006) * 0.06;
        slime.scaleX = 1 + breath;
        slime.scaleY = 1 - breath;
        if (--slime.timer <= 0) {
          if (slime.x > w - 80) slime.dir = -1;
          else if (slime.x < 60) slime.dir = 1;
          else if (Math.random() < 0.35) slime.dir *= -1;
          slime.state = 'windup';
          slime.timer = 14;
        }
      } else if (slime.state === 'windup') {
        slime.y = sGround;
        const p = 1 - slime.timer / 14;
        slime.scaleX = 1 + p * 0.32;
        slime.scaleY = 1 - p * 0.32;
        if (--slime.timer <= 0) {
          const bigHop = Math.random() < 0.3;
          slime.vx = (bigHop ? 2.4 : 1.7) * slime.dir;
          slime.vy = bigHop ? -8.2 : -6.2;
          slime.state = 'air';
        }
      } else if (slime.state === 'air') {
        slime.x += slime.vx + (isStorm ? -0.04 * windFactor : 0);
        slime.y += slime.vy;
        slime.vy += 0.32;
        const stretch = Math.min(0.28, Math.abs(slime.vy) * 0.035);
        slime.scaleX = 1 - stretch * 0.7;
        slime.scaleY = 1 + stretch;

        const airCol = Math.max(0, Math.min(cols - 1, Math.floor(slime.x / TILE)));
        const targetGround = groundY(airCol);
        if (slime.y >= targetGround && slime.vy > 0) {
          slime.y = targetGround;
          slime.vy = 0;
          slime.vx = 0;
          slime.state = 'land';
          slime.timer = 10;
          for (let i = 0; i < 4; i++) {
            slimeDrops.push({
              x: slime.x + 11, y: slime.y - 2,
              vx: (Math.random() - 0.5) * 2.6, vy: -1.5 - Math.random() * 2, life: 1
            });
          }
        }
      } else if (slime.state === 'land') {
        slime.y = sGround;
        const p = slime.timer / 10;
        slime.scaleX = 1 + p * 0.35;
        slime.scaleY = 1 - p * 0.32;
        if (--slime.timer <= 0) {
          slime.state = 'idle';
          slime.timer = isRain ? 35 + Math.floor(Math.random() * 55) : 55 + Math.floor(Math.random() * 95);
        }
      }

      slime.x = Math.max(24, Math.min(w - 48, slime.x));
      const slimePalette = season === 'winter'
        ? { body: 'rgba(142,230,255,0.88)', light: '#eefcff', dark: 'rgba(65,165,205,0.9)' }
        : season === 'autumn'
          ? { body: 'rgba(242,184,48,0.88)', light: '#fff4b3', dark: 'rgba(176,115,16,0.9)' }
          : { body: 'rgba(40,169,255,0.86)', light: '#b3ebff', dark: 'rgba(18,100,186,0.9)' };

      const shadowScale = Math.max(0.35, 1 - Math.max(0, sGround - slime.y) / 120);
      const shadowW = Math.round(24 * shadowScale);
      ctx.fillStyle = 'rgba(12, 16, 38, 0.38)';
      ctx.fillRect(Math.round(slime.x + 11 - shadowW / 2), sGround - 2, shadowW, 4);

      const sw = Math.round(24 * slime.scaleX);
      const sh = Math.round(16 * slime.scaleY);
      const sxPos = Math.round(slime.x + 11 - sw / 2);
      const syPos = Math.round(slime.y - sh);

      ctx.fillStyle = '#141218';
      ctx.fillRect(sxPos - 2, syPos + 2, sw + 4, sh - 2);
      ctx.fillRect(sxPos, syPos - 2, sw, sh + 2);
      ctx.fillStyle = slimePalette.body;
      ctx.fillRect(sxPos, syPos, sw, sh);
      ctx.fillRect(sxPos + 2, syPos - 2, sw - 4, 2);
      ctx.fillStyle = slimePalette.dark;
      ctx.fillRect(sxPos, syPos + sh - 4, sw, 4);
      ctx.fillStyle = slimePalette.light;
      ctx.fillRect(sxPos + 3, syPos + 2, Math.max(4, Math.round(sw * 0.28)), 4);

      if (isRain) {
        const ux = Math.round(sxPos + sw / 2);
        ctx.fillStyle = '#5c3b1e';
        ctx.fillRect(ux - 1, syPos - 13, 2, 13);
        ctx.fillStyle = '#e63946';
        ctx.fillRect(ux - 10, syPos - 17, 20, 5);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(ux - 3, syPos - 17, 6, 5);
      }

      for (let i = slimeDrops.length - 1; i >= 0; i--) {
        const dr = slimeDrops[i];
        dr.x += dr.vx; dr.y += dr.vy; dr.vy += 0.22; dr.life -= 0.08;
        ctx.fillStyle = slimePalette.light;
        ctx.globalAlpha = Math.max(0, dr.life);
        ctx.fillRect(Math.round(dr.x), Math.round(dr.y), 3, 3);
        ctx.globalAlpha = 1;
        if (dr.life <= 0) slimeDrops.splice(i, 1);
      }

      // 8. Бабочки днём и светлячки тёплой ночью
      if (isDay && !isRain && !isSnowing && (season === 'spring' || season === 'summer') && temp >= 14) {
        butterflies.forEach((b, i) => {
          b.x += 0.00035 * Math.cos(time * 0.001 + i);
          const bx = Math.floor(((b.x % 1) + 1) % 1 * w);
          const by = Math.floor((b.y + Math.sin(time * 0.004 + b.p) * 0.03) * h);
          const flap = Math.sin(time * 0.025 + i) > 0 ? 4 : 2;
          ctx.fillStyle = b.color;
          ctx.fillRect(bx - flap, by, flap, 3);
          ctx.fillRect(bx + 1, by, flap, 3);
        });
      } else if (!isDay && !isRain && !isSnowing && temp >= 12) {
        fireflies.forEach((f) => {
          f.x += Math.sin(time * 0.001 + f.p) * f.sp;
          const fx = Math.floor(((f.x % 1) + 1) % 1 * w);
          const fy = Math.floor((f.y + Math.sin(time * 0.002 + f.p) * 0.03) * h);
          const glow = 0.4 + 0.6 * Math.sin(time * 0.005 + f.p);
          ctx.fillStyle = `rgba(210, 255, 110, ${glow.toFixed(2)})`;
          ctx.fillRect(fx, fy, 4, 4);
        });
      }

      // 9. Осадки, брызги и сезонные частицы
      const showAutumnLeaves = !isRain && !isSnowing && season === 'autumn';
      const showSpringPetals = !isRain && !isSnowing && season === 'spring' && temp >= 10;

      if (isRain || isSnowing || showAutumnLeaves || showSpringPetals) {
        particles.forEach((p, idx) => {
          if (isRain) { p.y += p.sp * 2.5; p.x -= 0.0012 * windFactor; }
          else { p.y += p.sp * 0.35; p.x += p.drift * windFactor + Math.sin(time * 0.0015 + idx) * 0.0005; }

          const px = Math.floor(p.x * w), py = Math.floor(p.y * h);
          const gy = groundY(Math.max(0, Math.floor(px / TILE)));

          if (isRain && py >= gy) {
            if (splashes.length < 35) splashes.push({ x: px, y: gy, life: 1 });
            p.y = -0.02; p.x = Math.random();
          } else if (p.y > 1) { p.y = -0.02; p.x = Math.random(); }
          if (p.x < 0) p.x = 1;
          if (p.x > 1) p.x = 0;

          if (isRain) {
            ctx.fillStyle = 'rgba(145,220,255,0.78)';
            ctx.fillRect(px, py, 2, 13);
          } else if (isSnowing) {
            ctx.fillStyle = 'rgba(255,255,255,0.92)';
            ctx.fillRect(px, py, 4, 4);
          } else if (showAutumnLeaves && idx % 2 === 0) {
            ctx.fillStyle = idx % 4 === 0 ? '#eb7a23' : '#f2c138';
            ctx.fillRect(px, py, 5, 4);
          } else if (showSpringPetals && idx % 3 === 0) {
            ctx.fillStyle = '#ffd1e6';
            ctx.fillRect(px, py, 4, 3);
          }
        });
      }

      for (let i = splashes.length - 1; i >= 0; i--) {
        const sp = splashes[i];
        ctx.fillStyle = `rgba(180, 235, 255, ${sp.life.toFixed(2)})`;
        ctx.fillRect(sp.x - 3, sp.y - 3, 2, 2);
        ctx.fillRect(sp.x + 3, sp.y - 3, 2, 2);
        sp.life -= 0.12;
        if (sp.life <= 0) splashes.splice(i, 1);
      }

      // 10. Туман и молния
      if (type === 'fog') {
        ctx.fillStyle = isDay ? 'rgba(220, 232, 245, 0.3)' : 'rgba(40, 52, 82, 0.36)';
        ctx.fillRect(0, 0, w, h);
      }

      if (isStorm && Math.random() < 0.005) {
        flashAlpha = 0.42;
        let bx = Math.floor(w * (0.2 + Math.random() * 0.6));
        let by = 0;
        const pts = [[bx, by]];
        while (by < h * 0.68) {
          bx += (Math.random() - 0.5) * 48;
          by += 32 + Math.random() * 26;
          pts.push([bx, by]);
        }
        bolt = { points: pts, alpha: 1 };
      }
      drawLightningBolt();
      if (flashAlpha > 0) {
        ctx.fillStyle = `rgba(255,255,230,${flashAlpha.toFixed(2)})`;
        ctx.fillRect(0, 0, w, h);
        flashAlpha = Math.max(0, flashAlpha - 0.04);
      }

      requestAnimationFrame(frame);
    }

    requestAnimationFrame(frame);
  }

  /* ======================== СОБЫТИЯ И СТАРТ ======================== */
  function bindEvents() {
    dom.btnSound.addEventListener('click', () => {
      state.soundEnabled = !state.soundEnabled;
      updateSoundButton();
      saveState();
      if (state.soundEnabled) sfx.click();
    });
    dom.btnRefresh.addEventListener('click', () => { sfx.click(); state.weatherCache.clear(); loadActiveCityWeather(true); });
    dom.btnAddTop.addEventListener('click', () => { sfx.open(); openModal(false); });
    dom.btnRetry.addEventListener('click', () => { sfx.click(); loadActiveCityWeather(true); });
    dom.btnErrorAdd.addEventListener('click', () => { sfx.open(); openModal(false); });
    dom.btnEmptyGeo.addEventListener('click', () => { sfx.click(); requestGeolocation(false); });
    dom.btnEmptyAdd.addEventListener('click', () => { sfx.open(); openModal(false); });
    dom.btnModalClose.addEventListener('click', () => { sfx.close(); closeModal(); });
    dom.modalOverlay.addEventListener('click', (e) => { if (e.target === dom.modalOverlay) { sfx.close(); closeModal(); } });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !dom.modalOverlay.classList.contains('hidden')) { sfx.close(); closeModal(); } });
    dom.btnUseGeo.addEventListener('click', () => { sfx.click(); requestGeolocation(false); });

    dom.cityInput.addEventListener('input', () => {
      state.selectedCandidate = null;
      dom.cityInputError.textContent = '';
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => searchCities(dom.cityInput.value), 220);
    });

    dom.cityInput.addEventListener('keydown', (e) => {
      if (dom.cityDropdown.classList.contains('hidden') || state.suggestions.length === 0) return;
      const items = dom.cityDropdown.querySelectorAll('.dropdown-item');
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        state.highlightIndex = (state.highlightIndex + 1) % state.suggestions.length;
        items.forEach((el, i) => el.classList.toggle('highlighted', i === state.highlightIndex));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        state.highlightIndex = (state.highlightIndex - 1 + state.suggestions.length) % state.suggestions.length;
        items.forEach((el, i) => el.classList.toggle('highlighted', i === state.highlightIndex));
      } else if (e.key === 'Enter' && state.highlightIndex >= 0) {
        e.preventDefault();
        pickSuggestion(state.highlightIndex);
      }
    });

    dom.addCityForm.addEventListener('submit', handleAddCitySubmit);
  }

  document.addEventListener('DOMContentLoaded', () => {
    initSeasonalField();
    bindEvents();
    const hasSaved = loadState();
    updateSoundButton();
    renderHotbar();
    if (hasSaved) loadActiveCityWeather(true);
    else requestGeolocation(true);
  });
})();