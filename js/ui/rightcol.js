// Right column UI components for Hydro-Lines
// Balance section and Supply mix section

/**
 * Render the Balance section showing REST slack and 24h demand sparkline
 * @param {HTMLElement} el - Container element
 * @param {Object} R - Engine result object
 * @param {Object} day - Day data object
 * @param {number} hour - Current hour (1-24)
 */
export function renderBalance(el, R, day, hour) {
  // Clear existing content
  el.innerHTML = '';

  // Section header
  const header = document.createElement('div');
  header.className = 'sh';
  header.innerHTML = `
    <b>BALANCE</b>
    <span class="note">REST slack · ±1,500 MW</span>
  `;
  el.appendChild(header);

  // REST slack bar
  const slackBar = document.createElement('div');
  slackBar.className = 'slack-bar';

  const zeroLine = document.createElement('div');
  zeroLine.className = 'zero-line';
  slackBar.appendChild(zeroLine);

  const barContainer = document.createElement('div');
  barContainer.className = 'bar-container';

  const bar = document.createElement('div');
  bar.className = 'slack-bar-fill';

  // Calculate bar width based on slackMW
  const maxSlack = 1500;
  const absSlack = Math.abs(R.slackMW || 0);
  const barWidth = Math.min(absSlack / maxSlack, 0.5) * 100;

  bar.style.width = `${barWidth}%`;
  bar.style.left = `${R.slackMW < 0 ? 0 : 50 - barWidth}%`;

  // Set color based on slack value
  if (Math.abs(R.slackMW || 0) > maxSlack) {
    bar.classList.add('slack-warning');
  }

  barContainer.appendChild(bar);
  slackBar.appendChild(barContainer);
  el.appendChild(slackBar);

  // 24h demand sparkline
  const sparklineContainer = document.createElement('div');
  sparklineContainer.className = 'sparkline-container';

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', '284');
  svg.setAttribute('height', '46');
  svg.setAttribute('viewBox', '0 0 284 46');

  // Add title for accessibility
  const title = document.createElementNS('http://www.w3.org/2000/svg', 'title');
  title.textContent = 'Ontario demand (IESO) 24 h';
  svg.appendChild(title);

  // Draw sparkline path
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  const demandData = day?.ontario_demand_h || [];

  if (demandData.length > 0) {
    let pathData = `M0,${46 - normalizeValue(demandData[0], demandData)} `;

    for (let i = 1; i < demandData.length; i++) {
      const x = (i / (demandData.length - 1)) * 284;
      const y = 46 - normalizeValue(demandData[i], demandData);
      pathData += `L${x},${y} `;
    }

    path.setAttribute('d', pathData);
    path.setAttribute('stroke', '#4ec9ff');
    path.setAttribute('stroke-width', '1');
    path.setAttribute('fill', 'none');
    svg.appendChild(path);

    // Add hour marker
    const markerX = ((hour - 1) / 23) * 284;
    const marker = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    marker.setAttribute('x1', markerX);
    marker.setAttribute('y1', '0');
    marker.setAttribute('x2', markerX);
    marker.setAttribute('y2', '46');
    marker.setAttribute('stroke', '#4ec9ff');
    marker.setAttribute('stroke-width', '2');
    svg.appendChild(marker);

    // Add hour label
    const label = document.createElement('div');
    label.className = 'sparkline-label';
    label.textContent = `h${hour} ${demandData[hour - 1] || 0} MW`;
    sparklineContainer.appendChild(label);
  }

  sparklineContainer.appendChild(svg);
  el.appendChild(sparklineContainer);
}

/**
 * Render the Supply mix section showing generation by fuel
 * @param {HTMLElement} el - Container element
 * @param {Object} R - Engine result object
 * @param {Object} day - Day data object
 */
export function renderMix(el, R, day) {
  // Clear existing content
  el.innerHTML = '';

  // Section header with EST badge if needed
  const header = document.createElement('div');
  header.className = 'sh';
  header.innerHTML = `
    <b>SUPPLY MIX</b>
    ${day?.dispatch === 'auto' ? '<span class="est-badge">EST</span>' : ''}
    <span class="note">src ieso_gen</span>
  `;
  el.appendChild(header);

  // Mix table
  const table = document.createElement('div');
  table.className = 'mix-table';

  // Get mix data sorted by MW descending
  const mix = R.mix || {};
  const sortedFuels = Object.entries(mix)
    .map(([fuel, mw]) => ({ fuel, mw }))
    .sort((a, b) => b.mw - a.mw);

  // Fuel labels mapping
  const fuelLabels = {
    NUCLEAR: 'Nuclear',
    HYDRO: 'Hydro',
    GAS: 'Gas',
    WIND: 'Wind',
    SOLAR: 'Solar',
    OTHER: 'Storage/oth',
    BIOFUEL: 'Biofuel'
  };

  // Add rows for each fuel
  sortedFuels.forEach(({ fuel, mw }) => {
    const row = document.createElement('div');
    row.className = 'mix-row';

    const label = fuelLabels[fuel] || fuel;
    const percentage = ((mw / (R.gen || 1)) * 100).toFixed(1);

    row.innerHTML = `
      <span class="mix-label">${label}</span>
      <div class="mix-bar" style="--fuel-color: ${getFuelColor(fuel)}; --bar-width: ${Math.min(mw / 10000, 1) * 100}%"></div>
      <span class="mix-mw">${formatMW(mw)}</span>
      <span class="mix-pct">${percentage}%</span>
    `;

    table.appendChild(row);
  });

  el.appendChild(table);
}

// Helper function to normalize values for sparkline
function normalizeValue(value, data) {
  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min;
  return range > 0 ? ((value - min) / range) * 40 : 20; // Scale to 0-40 range
}

// Helper function to get fuel color
function getFuelColor(fuel) {
  // These should match PALETTE.fuel from palette.js
  const colors = {
    NUCLEAR: '#c66bff',
    HYDRO: '#2fb6ff',
    GAS: '#ff8a3d',
    WIND: '#9ee34a',
    SOLAR: '#ffd23d',
    OTHER: '#3df0d8',
    BIOFUEL: '#a3846a'
  };
  return colors[fuel] || '#ffffff';
}

// Helper function to format MW values
function formatMW(mw) {
  return Math.round(mw).toLocaleString();
}
