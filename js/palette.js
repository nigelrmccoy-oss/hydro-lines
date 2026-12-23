export const PALETTE = {
  kv: { 500: '#e0483e', 345: '#e8902a', 230: '#3d8fe0', 115: '#2fb874' },
  fuel: { NUCLEAR: '#c66bff', HYDRO: '#2fb6ff', GAS: '#ff8a3d', WIND: '#9ee34a', SOLAR: '#ffd23d', OTHER: '#3df0d8', BIOFUEL: '#a3846a' },
  alarm: { 1: '#ff2d3a', 2: '#ff9a1f', 3: '#f2d43a', ev: '#4ec9ff' },
  est: '#ffb84d', planned: '#ffb84d', retired: '#8a96a2', select: '#4ec9ff', out: '#6b7783',
};

/** Loading ratio (1 = 100 %) -> CSS colour, design ramp <0.8 / 0.8-0.9 / 0.9-1.0 / >1. */
export const rampColor = l => l > 1 ? '#ff2d3a' : l >= 0.9 ? '#ff9a1f' : l >= 0.8 ? '#f2d43a' : '#38d07a';
