(() => {
  const colors = ['#5d9363', '#d0a265', '#779dae', '#b17e72', '#839c66', '#8879a5'];
  const page = document.body.dataset.page;
  let stations = [];
  let parameters = [];
  let latestDate = '';
  let activeMap;
  let activeCharts = [];

  const one = (selector, root = document) => root.querySelector(selector);
  const all = (selector, root = document) => [...root.querySelectorAll(selector)];

  async function api(path) {
    const response = await fetch(path);
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'The request could not be completed.');
    return result;
  }

  function say(selector, message = '') {
    const box = one(selector);
    if (box) box.textContent = message;
  }

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, char => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[char]);
  }

  function stationById(id) {
    return stations.find(station => station.id === Number(id));
  }

  function parameterById(id) {
    return parameters.find(parameter => parameter.id === Number(id));
  }

  function statusLabel(status) {
    return ({above_limit: 'Above limit', within_limit: 'Within limit', no_limit: 'No limit', no_data: 'No data'})[status] || status;
  }

  function statusClass(status) {
    return ({above_limit: 'above', within_limit: 'within', no_limit: 'nolimit', no_data: 'nolimit'})[status] || '';
  }

  function number(value, digits = 1) {
    return value === null || value === undefined ? '—' : Number(value).toLocaleString(undefined, {maximumFractionDigits: digits});
  }

  function niceDate(value, options = {month: 'short', day: 'numeric', year: 'numeric'}) {
    if (!value) return '—';
    const datePart = value.slice(0, 10);
    const monthParts = datePart.split('-');
    if (monthParts.length === 2) {
      return new Date(Number(monthParts[0]), Number(monthParts[1]) - 1, 1)
        .toLocaleDateString('en', {month: 'short', year: 'numeric'});
    }
    const parts = datePart.split('-').map(Number);
    return new Date(parts[0], parts[1] - 1, parts[2]).toLocaleDateString('en', options);
  }

  function fillSelect(select, items, label, value = item => item.id) {
    if (!select) return;
    const old = select.value;
    select.innerHTML = items.map(item => `<option value="${escapeHtml(value(item))}">${escapeHtml(label(item))}</option>`).join('');
    if (items.some(item => String(value(item)) === old)) select.value = old;
  }

  function allowedParameters(station) {
    return parameters.filter(parameter => station.type === 'water'
      ? parameter.category === 'water'
      : parameter.category !== 'water');
  }

  function chartOptions(unit, beginAtZero = false) {
    return {
      responsive: true,
      maintainAspectRatio: false,
      interaction: {intersect: false, mode: 'nearest'},
      plugins: {
        legend: {display: false},
        tooltip: {
          backgroundColor: '#284a33', padding: 10,
          titleFont: {family: 'DM Sans', size: 10},
          bodyFont: {family: 'DM Sans', size: 10},
          callbacks: {label: item => ` ${item.dataset.label}: ${number(item.parsed.y, 2)}${unit ? ` ${unit}` : ''}`}
        }
      },
      scales: {
        x: {grid: {display: false}, border: {display: false}, ticks: {color: '#a4aea5', font: {family: 'DM Sans', size: 8}, maxTicksLimit: 8}},
        y: {beginAtZero, grid: {color: '#eff3ef'}, border: {display: false, dash: [3, 4]}, ticks: {color: '#a4aea5', font: {family: 'DM Sans', size: 8}, padding: 7}, title: {display: Boolean(unit), text: unit, color: '#a4aea5', font: {family: 'DM Sans', size: 8}}}
      }
    };
  }

  function replaceChart(canvas, config) {
    // Reuse the canvas cleanly when a filter changes.
    activeCharts = activeCharts.filter(chart => {
      if (chart.canvas === canvas) { chart.destroy(); return false; }
      return true;
    });
    if (canvas && window.Chart) activeCharts.push(new Chart(canvas, config));
  }

  function lineDataset(label, points, color, style = {}) {
    return {
      label,
      data: points.map(point => point.value),
      borderColor: color,
      backgroundColor: style.fill ? `${color}18` : 'transparent',
      borderWidth: style.width || 1.8,
      borderDash: style.dash || [],
      pointRadius: 0,
      pointHoverRadius: 3,
      tension: 0.28,
      fill: Boolean(style.fill),
      spanGaps: false
    };
  }

  function setNav() {
    all('[data-nav]').forEach(link => {
      const selected = link.dataset.nav === (page === 'station-detail' ? 'stations' : page);
      link.classList.toggle('active', selected);
    });
    one('#mobile-menu')?.addEventListener('click', () => one('#sidebar')?.classList.toggle('open'));
  }

  async function loadSharedData() {
    const [stationData, parameterData] = await Promise.all([api('/api/stations'), api('/api/parameters')]);
    stations = stationData.stations;
    parameters = parameterData.parameters;
  }

  async function loadDashboard() {
    const body = one('#latest-readings');
    try {
      const [summary, stationData, parameterData] = await Promise.all([
        api('/api/dashboard'), api('/api/stations'), api('/api/parameters')
      ]);
      stations = stationData.stations;
      parameters = parameterData.parameters;
      latestDate = summary.latest_date;
      const regions = [...new Set(stations.map(station => station.region))];
      one('#region-list').innerHTML = regions.map((region, index) => {
        const count = stations.filter(station => station.region === region).length;
        return `<a href="/stations" class="region-row"><span class="region-visual region-tone-${index % 3}">${escapeHtml(region.slice(0, 1))}<span></span></span><span class="region-copy"><strong>${escapeHtml(region)}</strong><small>${count} monitoring stations</small></span><span class="region-arrow">↗</span></a>`;
      }).join('');
      one('#metric-stations').textContent = summary.counts.stations;
      one('#metric-parameters').textContent = summary.counts.parameters;
      one('#metric-readings').textContent = number(summary.counts.readings, 0);
      one('#metric-latest').textContent = niceDate(summary.latest_date, {month: 'short', day: 'numeric'});
      one('#metric-exceedances').textContent = `${number(summary.above_limit_last_30_days, 0)} readings outside limits in the last 30 days`;

      body.innerHTML = summary.latest_readings.slice(0, 8).map(row => `
        <tr>
          <td><span class="place-cell"><span class="place-pin">⌖</span><span><strong>${escapeHtml(row.station)}</strong><small>${escapeHtml(row.region)}</small></span></span></td>
          <td>${escapeHtml(row.parameter)}</td>
          <td><span class="table-value">${number(row.value, 2)} <small>${escapeHtml(row.unit)}</small></span></td>
          <td><span class="reading-status ${statusClass(row.status)}">${statusLabel(row.status)}</span></td>
          <td>${niceDate(row.date, {month: 'short', day: 'numeric'})} · ${escapeHtml(row.time)}</td>
          <td><a class="station-card-link" href="/stations/${row.station_id}">View →</a></td>
        </tr>`).join('');

      fillSelect(one('#dashboard-parameter'), parameters, item => item.name);
      fillSelect(one('#dashboard-station'), stations.filter(item => item.type === 'air_weather'), item => item.name);
      one('#dashboard-parameter')?.addEventListener('change', updateDashboardStations);
      one('#dashboard-station')?.addEventListener('change', drawDashboardTrend);
      updateDashboardStations();
    } catch (error) {
      if (body) body.innerHTML = `<tr><td colspan="6">${escapeHtml(error.message)}</td></tr>`;
      say('#dashboard-message', error.message);
    }
  }

  function updateDashboardStations() {
    const selected = parameterById(one('#dashboard-parameter')?.value);
    const available = stations.filter(station => selected && allowedParameters(station).some(parameter => parameter.id === selected.id));
    fillSelect(one('#dashboard-station'), available, item => item.name);
    drawDashboardTrend();
  }

  async function drawDashboardTrend() {
    const parameter = parameterById(one('#dashboard-parameter')?.value);
    const station = stationById(one('#dashboard-station')?.value);
    if (!parameter || !station) return;
    const end = latestDate;
    const startDate = new Date(`${end}T12:00:00`);
    startDate.setDate(startDate.getDate() - 29);
    const start = startDate.toISOString().slice(0, 10);
    const query = new URLSearchParams({station_id: station.id, parameter_id: parameter.id, resolution: 'daily', from: start, to: end});
    say('#dashboard-chart-message', 'Loading measurements…');
    try {
      const result = await api(`/api/measurements?${query}`);
      if (!result.points.length) { say('#dashboard-chart-message', 'No data for this selection.'); return; }
      say('#dashboard-chart-message');
      one('#dashboard-chart-title').textContent = `${parameter.name}, over time`;
      one('#dashboard-chart-subtitle').textContent = `${station.name} · ${station.region}`;
      one('#dashboard-unit').textContent = parameter.unit;
      const points = result.points;
      const datasets = [lineDataset('Daily value', points, '#639668', {fill: true})];
      if (parameter.limit) datasets.push({label: 'Guideline', data: points.map(() => parameter.limit.value), borderColor: '#d0a265', borderDash: [5, 5], borderWidth: 1.2, pointRadius: 0});
      replaceChart(one('#dashboard-chart'), {type: 'line', data: {labels: points.map(point => niceDate(point.date, {month: 'short', day: 'numeric'})), datasets}, options: chartOptions(parameter.unit)});
      one('#dashboard-chart-dates').innerHTML = `<span>${niceDate(points[0].date, {month: 'short', day: 'numeric'})}</span><span>${niceDate(points.at(-1).date, {month: 'short', day: 'numeric'})}</span>`;
    } catch (error) { say('#dashboard-chart-message', error.message); }
  }

  async function loadStations() {
    const grid = one('#station-grid');
    try {
      const [stationData, parameterData] = await Promise.all([api('/api/stations'), api('/api/parameters')]);
      stations = stationData.stations;
      parameters = parameterData.parameters;
      const regions = [...new Set(stations.map(station => station.region))];
      one('#region-filter').innerHTML += regions.map(region => `<option value="${escapeHtml(region)}">${escapeHtml(region)}</option>`).join('');
      const types = [...new Set(stations.map(station => station.type))];
      one('#type-filter').innerHTML += types.map(type => `<option value="${escapeHtml(type)}">${type === 'water' ? 'Water' : 'Air & weather'}</option>`).join('');
      const latest = await Promise.all(stations.map(station => api(`/api/stations/${station.id}`)));
      const latestById = new Map(latest.map(result => [result.station.id, result.latest[0]]));
      const paint = () => {
        const term = (one('#station-search')?.value || '').toLowerCase();
        const region = one('#region-filter')?.value || 'all';
        const type = one('#type-filter')?.value || 'all';
        const shown = stations.filter(station => `${station.name} ${station.region}`.toLowerCase().includes(term)
          && (region === 'all' || station.region === region) && (type === 'all' || station.type === type));
        grid.innerHTML = shown.length ? shown.map(station => {
          const reading = latestById.get(station.id);
          return `<article class="station-card"><div class="station-card-top"><span class="station-symbol">${station.type === 'water' ? '⌁' : '⌖'}</span><span class="station-type">${station.type === 'water' ? 'Water' : 'Air & weather'}</span></div><h3>${escapeHtml(station.name)}</h3><p>${escapeHtml(station.region)} · ${station.latitude.toFixed(4)}, ${station.longitude.toFixed(4)}</p><div class="station-card-meta"><span class="station-reading"><small>Latest ${escapeHtml(reading?.parameter || 'reading')}</small><strong>${reading ? `${number(reading.value, 2)} ${escapeHtml(reading.unit)}` : 'No reading'}</strong></span><a class="station-card-link" href="/stations/${station.id}">View station →</a></div></article>`;
        }).join('') : '<div class="empty-state">No stations match this search.</div>';
      };
      one('#station-search')?.addEventListener('input', paint);
      ['#region-filter', '#type-filter'].forEach(selector => one(selector)?.addEventListener('change', paint));
      paint();
    } catch (error) { grid.innerHTML = `<div class="empty-state">${escapeHtml(error.message)}</div>`; }
  }

  async function loadStationDetail() {
    const id = Number(location.pathname.split('/').filter(Boolean).at(-1));
    const latestBox = one('#station-latest');
    try {
      await loadSharedData();
      const result = await api(`/api/stations/${id}`);
      const station = result.station;
      one('#station-title').textContent = station.name;
      one('#station-description').textContent = `${station.region} · ${station.type === 'water' ? 'Water station' : 'Air and weather station'} · ${station.latitude}, ${station.longitude}`;
      latestBox.innerHTML = result.latest.map(reading => `<article class="metric-card"><div class="metric-top"><span>${escapeHtml(reading.parameter)}</span><span class="metric-icon green">⌁</span></div><div class="metric-value">${number(reading.value, 2)} <small>${escapeHtml(reading.unit)}</small></div><div class="metric-foot"><span class="reading-status ${statusClass(reading.status)}">${statusLabel(reading.status)}</span></div></article>`).join('');
      const chartBox = one('#station-charts');
      chartBox.innerHTML = allowedParameters(station).map(parameter => `<article class="panel station-chart-card"><div class="panel-heading"><div><div class="eyebrow muted-eyebrow">DAILY HISTORY</div><h2>${escapeHtml(parameter.name)}</h2></div><span class="unit-chip">${escapeHtml(parameter.unit || 'No unit')}</span></div><div class="chart-wrap"><canvas id="station-chart-${parameter.id}"></canvas></div><p class="inline-message" id="station-chart-message-${parameter.id}" role="status"></p></article>`).join('');
      for (const parameter of allowedParameters(station)) {
        const query = new URLSearchParams({station_id: station.id, parameter_id: parameter.id, resolution: 'daily'});
        try {
          const series = await api(`/api/measurements?${query}`);
          const points = series.points;
          if (!points.length) { say(`#station-chart-message-${parameter.id}`, 'No data for this parameter.'); continue; }
          const datasets = [lineDataset(parameter.name, points, colors[parameter.id % colors.length], {fill: true})];
          if (parameter.limit) datasets.push({label: 'Guideline', data: points.map(() => parameter.limit.value), borderColor: '#d0a265', borderDash: [5, 5], borderWidth: 1.2, pointRadius: 0});
          replaceChart(one(`#station-chart-${parameter.id}`), {type: 'line', data: {labels: points.map(point => niceDate(point.date, {month: 'short', day: 'numeric'})), datasets}, options: chartOptions(parameter.unit)});
        } catch (error) { say(`#station-chart-message-${parameter.id}`, error.message); }
      }
    } catch (error) {
      if (latestBox) latestBox.innerHTML = `<div class="empty-state">${escapeHtml(error.message)}</div>`;
      say('#station-message', error.message);
    }
  }

  async function loadMap() {
    const mapNode = one('#station-map');
    if (!mapNode || !window.L) return;
    try {
      const [stationData, parameterData, summary] = await Promise.all([api('/api/stations'), api('/api/parameters'), api('/api/dashboard')]);
      stations = stationData.stations;
      parameters = parameterData.parameters;
      latestDate = summary.latest_date;
      const dateInput = one('#map-date');
      dateInput.value = latestDate;
      dateInput.max = latestDate;
      fillSelect(one('#map-parameter'), parameters, item => item.name);
      activeMap = L.map(mapNode, {scrollWheelZoom: false}).setView([5.35, -1.2], 7);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {maxZoom: 18, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(activeMap);
      const layer = L.featureGroup().addTo(activeMap);
      const update = async () => {
        const parameter = parameterById(one('#map-parameter').value);
        const day = dateInput.value || latestDate;
        const query = new URLSearchParams({parameter_id: parameter.id, from: day, to: day});
        say('#map-message', 'Loading station readings…');
        try {
          const result = await api(`/api/map/stations?${query}`);
          layer.clearLayers();
          const values = result.stations.filter(item => item.value !== null).map(item => item.value);
          const low = Math.min(...values), high = Math.max(...values);
          result.stations.forEach(item => {
            const status = item.status;
            let color = status === 'above_limit' ? '#c87468' : status === 'within_limit' ? '#71a276' : '#aeb8ae';
            if (status === 'no_limit' && item.value !== null) {
              // For measures without a limit, the map uses a low-to-high color scale.
              const ratio = high === low ? 0.5 : (item.value - low) / (high - low);
              color = ratio > 0.5 ? '#315f40' : '#8fb49a';
            }
            const markerIcon = L.divIcon({className: '', html: `<span class="custom-marker" style="background:${color}"></span>`, iconSize: [17, 17], iconAnchor: [8, 8]});
            const popup = `<strong>${escapeHtml(item.name)}</strong><br>${escapeHtml(item.region)}<br>${number(item.value, 2)} ${escapeHtml(item.unit)}<br>${statusLabel(status)}<br><a href="/stations/${item.id}">Station details →</a>`;
            L.marker([item.latitude, item.longitude], {icon: markerIcon}).bindPopup(popup).addTo(layer);
          });
          if (layer.getLayers().length) activeMap.fitBounds(layer.getBounds().pad(0.18));
          one('#map-station-count').textContent = `${result.stations.length} stations · ${niceDate(day)}`;
          one('#map-station-list').innerHTML = result.stations.map(item => `<div class="map-station-item"><span class="place-pin">⌖</span><div><strong>${escapeHtml(item.name)}</strong><small>${escapeHtml(item.region)} · ${statusLabel(item.status)}</small></div><b>${number(item.value, 1)}</b></div>`).join('') || '<p class="empty-state">No stations measure this parameter.</p>';
          one('#map-legend').innerHTML = parameter.limit
            ? '<span><i class="legend-dot red-dot"></i> Above limit</span><span><i class="legend-dot green-dot"></i> Within limit</span><span><i class="legend-dot gray-dot"></i> No data</span>'
            : '<span><i class="legend-dot" style="background:#8fb49a"></i> Lower value</span><span><i class="legend-dot" style="background:#315f40"></i> Higher value</span><span><i class="legend-dot gray-dot"></i> No data</span>';
          say('#map-message');
        } catch (error) { say('#map-message', error.message); }
      };
      one('#map-parameter').addEventListener('change', update);
      dateInput.addEventListener('change', update);
      await update();
      setTimeout(() => activeMap.invalidateSize(), 100);
    } catch (error) { say('#map-message', error.message); }
  }

  async function loadTrends() {
    try {
      const [stationData, parameterData] = await Promise.all([api('/api/stations'), api('/api/parameters')]);
      stations = stationData.stations;
      parameters = parameterData.parameters;
      fillSelect(one('#trend-parameter'), parameters, item => item.name);
      const fillStations = () => {
        const parameter = parameterById(one('#trend-parameter').value);
        const eligible = stations.filter(station => allowedParameters(station).some(item => item.id === parameter.id));
        one('#trend-station').innerHTML = `<option value="all">All stations</option>${eligible.map(station => `<option value="${station.id}">${escapeHtml(station.name)}</option>`).join('')}`;
      };
      one('#trend-parameter').addEventListener('change', fillStations);
      one('#trend-apply').addEventListener('click', drawTrend);
      fillStations();
      await drawTrend();
    } catch (error) { say('#trend-message', error.message); }
  }

  async function drawTrend() {
    const parameter = parameterById(one('#trend-parameter').value);
    const stationValue = one('#trend-station').value;
    const selectedStations = stationValue === 'all'
      ? stations.filter(station => allowedParameters(station).some(item => item.id === parameter.id))
      : [stationById(stationValue)];
    const query = new URLSearchParams({parameter_id: parameter.id, station_id: selectedStations.map(item => item.id).join(','), resolution: one('#trend-resolution').value});
    say('#trend-message', 'Loading trend…');
    try {
      const result = await api(`/api/analysis/trend?${query}`);
      if (!result.series.length) { say('#trend-message', 'No data for this selection.'); return; }
      const datasets = [];
      const labels = result.series[0].points.map(point => point.date);
      result.series.forEach((series, index) => {
        const color = colors[index % colors.length];
        datasets.push(lineDataset(series.station, series.points, color, {fill: index === 0}));
        datasets.push(lineDataset(`${series.station} moving average`, series.points.map(point => ({value: point.moving_average})), color, {dash: [4, 3], width: 1.5}));
        datasets.push(lineDataset(`${series.station} trend`, series.points.map(point => ({value: point.trend_line})), color, {dash: [2, 4], width: 1.2}));
      });
      if (result.limit) datasets.push({label: 'Guideline', data: labels.map(() => result.limit.value), borderColor: '#d0a265', borderDash: [5, 5], borderWidth: 1.2, pointRadius: 0});
      replaceChart(one('#trend-chart'), {type: 'line', data: {labels: labels.map(day => niceDate(day, {month: 'short', day: 'numeric'})), datasets}, options: chartOptions(result.unit)});
      one('#trend-chart-title').textContent = `${result.parameter} trend`;
      one('#trend-limit-legend').hidden = !result.limit;
      one('#trend-summary').innerHTML = result.series.map(series => `<article class="metric-card"><div class="metric-top"><span>${escapeHtml(series.station)}</span><span class="metric-icon green">↗</span></div><div class="metric-value ${series.slope_per_year < 0 ? 'trend-positive' : ''}">${number(series.slope_per_year, 2)} <small>${escapeHtml(result.unit)} / year</small></div><div class="metric-foot">${series.percent_change === null ? 'Change unavailable' : `${number(series.percent_change, 1)}% change`} · ${series.point_count} points · ${number(series.missing_share * 100, 1)}% missing</div></article>`).join('');
      say('#trend-message');
    } catch (error) { say('#trend-message', error.message); }
  }

  async function loadCompare() {
    try {
      const [parameterData, summary] = await Promise.all([api('/api/parameters'), api('/api/dashboard')]);
      parameters = parameterData.parameters;
      latestDate = summary.latest_date;
      await loadSharedData();
      fillSelect(one('#compare-parameter'), parameters, item => item.name);
      one('#compare-apply').addEventListener('click', drawCompare);
      one('#correlation-apply').addEventListener('click', drawCorrelation);
      one('#compare-parameter').addEventListener('change', drawCompare);
      one('#compare-group').addEventListener('change', drawCompare);
      one('#compare-period').addEventListener('change', drawCompare);
      one('#correlation-place-type').addEventListener('change', updateCorrelationPlace);
      one('#correlation-region').addEventListener('change', drawCorrelation);
      one('#correlation-station').addEventListener('change', drawCorrelation);
      one('#correlation-x').addEventListener('change', updateCorrelationStations);
      one('#correlation-y').addEventListener('change', updateCorrelationStations);
      const regions = [...new Map(stations.map(station => [station.region_id, station.region])).entries()];
      one('#correlation-region').innerHTML = regions.map(([id, name]) => `<option value="${id}">${escapeHtml(name)}</option>`).join('');
      fillSelect(one('#correlation-x'), parameters, item => item.name);
      fillSelect(one('#correlation-y'), parameters, item => item.name);
      const secondParameter = parameters.find(parameter => parameter.id !== Number(one('#correlation-x').value));
      if (secondParameter) one('#correlation-y').value = secondParameter.id;
      fillCorrelationStations();
      await drawCompare();
      await drawCorrelation();
    } catch (error) { say('#compare-message', error.message); }
  }

  function comparisonDates() {
    const days = Number(one('#compare-period').value);
    if (!days) return {};
    const end = new Date(`${latestDate}T12:00:00`);
    const start = new Date(end);
    start.setDate(start.getDate() - days + 1);
    return {from: start.toISOString().slice(0, 10), to: latestDate};
  }

  async function drawCompare() {
    const parameter = parameterById(one('#compare-parameter').value);
    const groupBy = one('#compare-group').value;
    const query = new URLSearchParams({parameter_id: parameter.id, group_by: groupBy, ...comparisonDates()});
    say('#compare-message', 'Loading comparison…');
    try {
      const result = await api(`/api/analysis/compare?${query}`);
      if (!result.groups.length) { one('#compare-table').innerHTML = '<tr><td colspan="8">No data for this selection.</td></tr>'; say('#compare-message'); return; }
      one('#compare-unit').textContent = `${result.parameter}${result.unit ? ` · ${result.unit}` : ''}`;
      one('#compare-chart-label').textContent = `AVERAGE BY ${groupBy.toUpperCase()}`;
      one('#compare-chart-subtitle').textContent = `Mean ${result.parameter}${result.unit ? ` · ${result.unit}` : ''}`;
      one('#compare-table').innerHTML = result.groups.map(group => `<tr><td><span class="place-cell"><span class="place-pin">⌖</span><strong>${escapeHtml(group.group)}</strong></span></td><td>${number(group.mean, 2)}</td><td>${number(group.median, 2)}</td><td>${number(group.lowest, 2)}</td><td>${number(group.highest, 2)}</td><td>${number(group.standard_deviation, 2)}</td><td>${number(group.count, 0)}</td><td>${group.share_above_limit === null ? '—' : `${number(group.share_above_limit * 100, 1)}%`}</td></tr>`).join('');
      const top = [...result.groups].sort((a, b) => b.mean - a.mean);
      one('#compare-insights').innerHTML = `<div class="insight-feature"><span class="insight-icon">✳</span><div><small>HIGHEST AVERAGE</small><strong>${escapeHtml(top[0].group)} <span>· ${number(top[0].mean, 2)} ${escapeHtml(result.unit)}</span></strong><p>${top[0].count} readings in this group.</p></div></div>${top.length > 1 ? `<div class="insight-feature"><span class="insight-icon soft-icon">⌁</span><div><small>LOWEST AVERAGE</small><strong>${escapeHtml(top.at(-1).group)} <span>· ${number(top.at(-1).mean, 2)} ${escapeHtml(result.unit)}</span></strong><p>${top.at(-1).count} readings in this group.</p></div></div>` : ''}`;
      replaceChart(one('#compare-chart'), {type: 'bar', data: {labels: result.groups.map(group => group.group), datasets: [{label: 'Mean', data: result.groups.map(group => group.mean), backgroundColor: result.groups.map((_, index) => colors[index % colors.length]), borderRadius: 7, maxBarThickness: 46}]}, options: {...chartOptions(result.unit, true), plugins: {...chartOptions(result.unit, true).plugins, legend: {display: false}}}});
      const unusualQuery = new URLSearchParams({parameter_id: parameter.id, ...comparisonDates()});
      const unusual = await api(`/api/analysis/unusual?${unusualQuery}`);
      one('#unusual-table').innerHTML = unusual.readings.length ? unusual.readings.map(reading => `<tr><td>${escapeHtml(reading.station)}</td><td>${niceDate(reading.date)}</td><td>${number(reading.value, 2)} ${escapeHtml(reading.unit)}</td><td>${number(reading.standard_deviations_from_mean, 2)} standard deviations</td></tr>`).join('') : '<tr><td colspan="4">No readings more than three standard deviations from their station average.</td></tr>';
      say('#compare-message');
    } catch (error) { say('#compare-message', error.message); }
  }

  function fillCorrelationStations() {
    const xId = Number(one('#correlation-x').value), yId = Number(one('#correlation-y').value);
    const eligible = stations.filter(station => allowedParameters(station).some(parameter => parameter.id === xId)
      && allowedParameters(station).some(parameter => parameter.id === yId));
    fillSelect(one('#correlation-station'), eligible, station => station.name);
  }

  function updateCorrelationStations() {
    fillCorrelationStations();
    drawCorrelation();
  }

  function updateCorrelationPlace() {
    const byRegion = one('#correlation-place-type').value === 'region';
    one('#correlation-region-wrap').classList.toggle('hidden', !byRegion);
    one('#correlation-station-wrap').classList.toggle('hidden', byRegion);
    drawCorrelation();
  }

  async function drawCorrelation() {
    if (!one('#correlation-x')?.value || !one('#correlation-y')?.value) return;
    const query = new URLSearchParams({parameter_x: one('#correlation-x').value, parameter_y: one('#correlation-y').value});
    if (one('#correlation-place-type').value === 'region') query.set('region_id', one('#correlation-region').value);
    else if (one('#correlation-station').value) query.set('station_id', one('#correlation-station').value);
    else { say('#correlation-message', 'No station measures both selected parameters.'); return; }
    say('#correlation-message', 'Loading paired readings…');
    try {
      const result = await api(`/api/analysis/correlation?${query}`);
      one('#correlation-value').textContent = number(result.correlation, 3);
      one('#correlation-count').textContent = `${result.point_count} paired days · ${result.parameter_x} and ${result.parameter_y}`;
      const xParameter = parameterById(one('#correlation-x').value);
      const yParameter = parameterById(one('#correlation-y').value);
      const xLabel = xParameter.unit ? `${xParameter.name} (${xParameter.unit})` : xParameter.name;
      const yLabel = yParameter.unit ? `${yParameter.name} (${yParameter.unit})` : yParameter.name;
      replaceChart(one('#correlation-chart'), {type: 'scatter', data: {datasets: [{label: 'Daily paired values', data: result.points.map(point => ({x: point.x, y: point.y})), backgroundColor: '#6d9c71', pointRadius: 3}]}, options: {...chartOptions(''), scales: {x: {title: {display: true, text: xLabel}, grid: {color: '#eff3ef'}}, y: {title: {display: true, text: yLabel}, grid: {color: '#eff3ef'}}}}});
      say('#correlation-message');
    } catch (error) { one('#correlation-value').textContent = '—'; one('#correlation-count').textContent = 'Not enough paired readings'; say('#correlation-message', error.message); }
  }

  async function start() {
    setNav();
    if (page === 'dashboard') await loadDashboard();
    if (page === 'stations') await loadStations();
    if (page === 'station-detail') await loadStationDetail();
    if (page === 'map') await loadMap();
    if (page === 'trends') await loadTrends();
    if (page === 'compare') await loadCompare();
  }

  start();
})();
