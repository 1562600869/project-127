#!/usr/bin/env node

const { execFile } = require('child_process');
const { promisify } = require('util');

const execFileAsync = promisify(execFile);

// ============================================================
// adb 输出格式说明：
//
// 1) adb devices 输出：
//    List of devices attached
//    emulator-5554	device
//    ABC123DEF	device
//    XYZ789	offline
//
//    每行格式: <设备序列号>\t<状态>
//    状态值: device(在线), offline(离线), unauthorized(未授权)
//
// 2) adb shell dumpsys battery 输出：
//    Current Battery Service state:
//      AC powered: false
//      USB powered: true
//      Wireless powered: false
//      status: 2
//      health: 2
//      present: true
//      level: 85
//      scale: 100
//      voltage: 4200
//      temperature: 250
//      technology: Li-ion
//
//    关键字段:
//    - level: 电量百分比 (0-100)
//    - status: 充电状态
//      1=Unknown, 2=Charging, 3=Discharging, 4=Not charging, 5=Full
//    - temperature: 温度（单位0.1摄氏度）
// ============================================================

/**
 * 充电状态码映射
 * Android BatteryManager 定义的状态值：
 *   1 - BATTERY_STATUS_UNKNOWN
 *   2 - BATTERY_STATUS_CHARGING
 *   3 - BATTERY_STATUS_DISCHARGING
 *   4 - BATTERY_STATUS_NOT_CHARGING
 *   5 - BATTERY_STATUS_FULL
 */
const CHARGE_STATUS_MAP = {
  1: '未知',
  2: '充电中 ⚡',
  3: '放电中 🔋',
  4: '未充电',
  5: '已充满 ✅',
};

/**
 * 检查 adb 是否已安装
 */
async function checkAdbInstalled() {
  try {
    await execFileAsync('adb', ['version']);
    return true;
  } catch (err) {
    if (err.code === 'ENOENT') {
      return false;
    }
    // adb version 命令即使 adb 存在也可能报错，但 ENOENT 表示找不到
    return true;
  }
}

/**
 * 获取已连接设备列表
 * 解析 adb devices 输出，返回 [{id, status}] 数组
 */
async function getDevices() {
  const { stdout } = await execFileAsync('adb', ['devices']);
  const lines = stdout.split('\n');
  const devices = [];

  for (const line of lines) {
    const trimmed = line.trim();
    // 跳过空行和标题行
    if (!trimmed || trimmed.startsWith('List of devices')) {
      continue;
    }
    // 格式: <serial>\t<status>
    const parts = trimmed.split('\t');
    if (parts.length === 2) {
      devices.push({
        id: parts[0].trim(),
        status: parts[1].trim(),
      });
    }
  }

  return devices;
}

/**
 * 获取单台设备的电池信息
 * 执行 adb -s <deviceId> shell dumpsys battery 并解析输出
 */
async function getBatteryInfo(deviceId) {
  const { stdout } = await execFileAsync('adb', [
    '-s', deviceId,
    'shell', 'dumpsys', 'battery',
  ]);

  const info = {
    level: null,
    status: null,
    temperature: null,
    acPowered: false,
    usbPowered: false,
    wirelessPowered: false,
  };

  for (const line of stdout.split('\n')) {
    const trimmed = line.trim();

    // 解析 level (电量百分比)
    const levelMatch = trimmed.match(/^level:\s*(\d+)/);
    if (levelMatch) {
      info.level = parseInt(levelMatch[1], 10);
    }

    // 解析 status (充电状态)
    const statusMatch = trimmed.match(/^status:\s*(\d+)/);
    if (statusMatch) {
      info.status = parseInt(statusMatch[1], 10);
    }

    // 解析 temperature (温度，单位0.1°C)
    const tempMatch = trimmed.match(/^temperature:\s*(\d+)/);
    if (tempMatch) {
      info.temperature = parseInt(tempMatch[1], 10) / 10;
    }

    // 解析充电方式
    const acMatch = trimmed.match(/^AC powered:\s*(true|false)/);
    if (acMatch) {
      info.acPowered = acMatch[1] === 'true';
    }

    const usbMatch = trimmed.match(/^USB powered:\s*(true|false)/);
    if (usbMatch) {
      info.usbPowered = usbMatch[1] === 'true';
    }

    const wirelessMatch = trimmed.match(/^Wireless powered:\s*(true|false)/);
    if (wirelessMatch) {
      info.wirelessPowered = wirelessMatch[1] === 'true';
    }
  }

  return info;
}

/**
 * 生成电量进度条
 * @param {number} level - 电量百分比 0-100
 * @param {number} width - 进度条总宽度
 */
function renderBatteryBar(level, width = 20) {
  const filled = Math.round((level / 100) * width);
  const empty = width - filled;
  const bar = '█'.repeat(filled) + '░'.repeat(empty);

  // 根据电量选择颜色标识
  let colorTag = '';
  if (level <= 15) {
    colorTag = '🔴';
  } else if (level <= 30) {
    colorTag = '🟡';
  } else {
    colorTag = '🟢';
  }

  return `${colorTag} [${bar}] ${level}%`;
}

/**
 * 获取充电来源描述
 */
function getChargeSource(info) {
  const sources = [];
  if (info.acPowered) sources.push('AC');
  if (info.usbPowered) sources.push('USB');
  if (info.wirelessPowered) sources.push('无线');
  return sources.length > 0 ? sources.join('+') : '无';
}

/**
 * 输出分隔线
 */
function printSeparator(char = '─', width = 60) {
  console.log(char.repeat(width));
}

/**
 * 主函数：多设备电量看板
 */
async function main() {
  console.log('');
  printSeparator('═', 60);
  console.log('         📱 Android 多设备电量看板 📱');
  printSeparator('═', 60);
  console.log('');

  // 1. 检查 adb 是否安装
  const adbInstalled = await checkAdbInstalled();
  if (!adbInstalled) {
    console.log('❌ 错误: 未找到 adb 命令。');
    console.log('   请确保已安装 Android SDK Platform Tools。');
    console.log('   安装方法:');
    console.log('   - macOS: brew install android-platform-tools');
    console.log('   - Linux: sudo apt install android-tools-adb');
    console.log('   - Windows: 从 Google 官网下载 Platform Tools');
    console.log('');
    process.exit(1);
  }

  // 2. 获取设备列表
  let devices;
  try {
    devices = await getDevices();
  } catch (err) {
    console.log('❌ 获取设备列表失败:');
    console.log(`   ${err.message}`);
    console.log('');
    process.exit(1);
  }

  // 3. 检查是否有设备连接
  if (devices.length === 0) {
    console.log('⚠️  未检测到任何已连接的 Android 设备。');
    console.log('   请确认：');
    console.log('   1) 设备已通过 USB 连接或 WiFi 配对');
    console.log('   2) 设备已开启 USB 调试模式');
    console.log('   3) 已在设备上授权此电脑的调试请求');
    console.log('');
    process.exit(0);
  }

  // 4. 统计设备状态
  const onlineDevices = devices.filter(d => d.status === 'device');
  const offlineDevices = devices.filter(d => d.status !== 'device');

  console.log(`📊 检测到 ${devices.length} 台设备` +
    `（${onlineDevices.length} 台在线，${offlineDevices.length} 台不可用）`);
  console.log('');

  // 5. 显示离线/不可用设备
  if (offlineDevices.length > 0) {
    console.log('⚠️  以下设备不可用，跳过电量查询：');
    for (const dev of offlineDevices) {
      const statusText = {
        offline: '离线',
        unauthorized: '未授权',
        recovery: '恢复模式',
        sideload: '侧载模式',
      }[dev.status] || dev.status;
      console.log(`   • ${dev.id}  [${statusText}]`);
    }
    console.log('');
  }

  // 6. 逐台查询在线设备的电池信息
  if (onlineDevices.length === 0) {
    console.log('❌ 没有在线设备可以查询电量。');
    console.log('');
    process.exit(0);
  }

  printSeparator('─', 60);
  console.log(
    '  设备ID'.padEnd(28) +
    '电量'.padEnd(28) +
    '状态'
  );
  printSeparator('─', 60);

  for (const device of onlineDevices) {
    try {
      const batteryInfo = await getBatteryInfo(device.id);
      const statusText = CHARGE_STATUS_MAP[batteryInfo.status] || `未知(${batteryInfo.status})`;

      // 设备ID列（截断过长ID）
      const displayId = device.id.length > 24
        ? device.id.substring(0, 21) + '...'
        : device.id;

      // 电量进度条
      const levelText = batteryInfo.level !== null
        ? renderBatteryBar(batteryInfo.level, 18)
        : '❓ 无法读取';

      // 温度
      const tempText = batteryInfo.temperature !== null
        ? `${batteryInfo.temperature}°C`
        : '';

      console.log(
        `  ${displayId.padEnd(26)}` +
        `${levelText.padEnd(26)}` +
        `${statusText}`
      );

      // 附加信息行
      const chargeSource = getChargeSource(batteryInfo);
      const details = [];
      if (tempText) details.push(`🌡️ ${tempText}`);
      if (chargeSource !== '无') details.push(`🔌 ${chargeSource}`);
      if (details.length > 0) {
        console.log(`    ${details.join('  ')}`);
      }

    } catch (err) {
      const displayId = device.id.length > 24
        ? device.id.substring(0, 21) + '...'
        : device.id;
      console.log(`  ${displayId.padEnd(26)}  ❌ 查询失败: ${err.message}`);
    }
  }

  printSeparator('─', 60);
  console.log('');
  console.log(`🕐 查询时间: ${new Date().toLocaleString('zh-CN')}`);
  console.log('');
}

main().catch(err => {
  console.error('❌ 程序运行异常:', err.message);
  process.exit(1);
});
