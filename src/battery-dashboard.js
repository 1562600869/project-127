#!/usr/bin/env node

const { execSync } = require('child_process');

const BATTERY_STATUS = {
  1: 'Unknown',
  2: 'Charging',
  3: 'Discharging',
  4: 'Not Charging',
  5: 'Full',
};

function checkAdb() {
  try {
    execSync('adb version', { stdio: 'pipe' });
  } catch {
    console.error('Error: adb is not installed or not in PATH.');
    console.error('Please install Android SDK Platform Tools and ensure adb is accessible.');
    process.exit(1);
  }
}

function getDevices() {
  const output = execSync('adb devices', { encoding: 'utf-8' });
  const lines = output.trim().split('\n').slice(1); // skip "List of devices attached"
  const devices = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const parts = trimmed.split('\t');
    if (parts.length >= 2) {
      devices.push({ serial: parts[0], state: parts[1] });
    }
  }

  return devices;
}

function getBatteryInfo(serial) {
  try {
    const output = execSync(`adb -s ${serial} shell dumpsys battery`, {
      encoding: 'utf-8',
      timeout: 10000,
    });

    const levelMatch = output.match(/level:\s*(\d+)/);
    const statusMatch = output.match(/status:\s*(\d+)/);
    const acMatch = output.match(/AC powered:\s*(true|false)/);
    const usbMatch = output.match(/USB powered:\s*(true|false)/);
    const wirelessMatch = output.match(/Wireless powered:\s*(true|false)/);

    const level = levelMatch ? parseInt(levelMatch[1], 10) : null;
    const statusCode = statusMatch ? parseInt(statusMatch[1], 10) : null;
    const status = statusCode !== null ? (BATTERY_STATUS[statusCode] || `Unknown(${statusCode})`) : 'N/A';

    const powerSources = [];
    if (acMatch && acMatch[1] === 'true') powerSources.push('AC');
    if (usbMatch && usbMatch[1] === 'true') powerSources.push('USB');
    if (wirelessMatch && wirelessMatch[1] === 'true') powerSources.push('Wireless');

    return { level, status, powerSource: powerSources.join('+') || 'Battery' };
  } catch (err) {
    return { level: null, status: 'Error', powerSource: 'N/A', error: err.message };
  }
}

function buildProgressBar(level, width = 20) {
  if (level === null) return '[ ??? ]';
  const filled = Math.round((level / 100) * width);
  const empty = width - filled;
  let color;
  if (level >= 60) color = '\x1b[32m';      // green
  else if (level >= 20) color = '\x1b[33m';  // yellow
  else color = '\x1b[31m';                    // red
  const reset = '\x1b[0m';
  return `${color}[${'█'.repeat(filled)}${'░'.repeat(empty)}]${reset} ${level}%`;
}

function printDashboard(results) {
  const divider = '═'.repeat(70);
  console.log();
  console.log(`╔${divider}╗`);
  console.log(`║${'  Android Device Battery Dashboard'.padEnd(70)}║`);
  console.log(`╠${divider}╣`);

  if (results.length === 0) {
    console.log(`║${'  No devices found.'.padEnd(70)}║`);
    console.log(`╚${divider}╝`);
    return;
  }

  for (const r of results) {
    const serialLine = `  Device: ${r.serial}`;
    console.log(`║${serialLine.padEnd(70)}║`);

    if (r.state !== 'device') {
      const stateLine = `  Status: ${r.state.toUpperCase()} (cannot query battery)`;
      console.log(`║${stateLine.padEnd(70)}║`);
    } else if (r.battery.error) {
      const errLine = `  Error: ${r.battery.error.substring(0, 55)}`;
      console.log(`║${errLine.padEnd(70)}║`);
    } else {
      const bar = buildProgressBar(r.battery.level);
      // padEnd won't count ANSI codes, so we print without padding for the bar line
      console.log(`║  Battery: ${bar}`.padEnd(79) + '  ║');
      const chargeLine = `  Charge: ${r.battery.status} (${r.battery.powerSource})`;
      console.log(`║${chargeLine.padEnd(70)}║`);
    }

    console.log(`╟${'─'.repeat(70)}╢`);
  }

  // Replace last separator with bottom border
  process.stdout.write('\x1b[1A'); // move cursor up
  console.log(`╚${divider}╝`);
}

function main() {
  checkAdb();

  const devices = getDevices();
  if (devices.length === 0) {
    console.log('No devices connected. Please connect a device and enable USB debugging.');
    process.exit(0);
  }

  const results = devices.map((dev) => {
    const battery = dev.state === 'device' ? getBatteryInfo(dev.serial) : {};
    return { serial: dev.serial, state: dev.state, battery };
  });

  printDashboard(results);
}

main();
