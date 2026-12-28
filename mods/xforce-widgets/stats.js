import { exec } from "herdr";

const metrics = `export LC_ALL=C
/usr/sbin/sysctl -n vm.loadavg hw.ncpu
/usr/bin/memory_pressure -Q
/usr/sbin/sysctl -n vm.swapusage`;

export function parseMacStats(text) {
  const cpu = text.match(/\{\s*([\d.]+)[^}]*\}\s*(\d+)/);
  const memory = text.match(/free percentage:\s*(\d+)%/i);
  const swap = text.match(/total\s*=\s*([\d.]+)M\s+used\s*=\s*([\d.]+)M/i);
  if (!cpu || !memory || !swap) return null;
  const stats = { load: Number(cpu[1]), cores: Number(cpu[2]), free: Number(memory[1]),
    total: Number(swap[1]) / 1024, used: Number(swap[2]) / 1024 };
  return Object.values(stats).every(Number.isFinite) && stats.cores > 0 && stats.free <= 100 ? stats : null;
}

export async function macStats() {
  try {
    const r = await exec("/bin/sh", ["-c",metrics], { timeout: 5000 });
    return r.code === 0 ? parseMacStats(r.stdout) : null;
  } catch { return null; }
}

function quota(buckets, window) {
  const b = buckets.find(b => b?.window === window);
  const left = b?.remaining_fraction;
  if (!Number.isFinite(left) || left < 0 || left > 1) return null;
  const reset = typeof b.reset_time === "string" ? Date.parse(b.reset_time) : NaN;
  return { used: 1 - left, reset: Number.isFinite(reset) ? reset : null };
}

export function parseAgyUsage(data, at = Date.now()) {
  const groups = data?.command?.data?.groups;
  if (!Array.isArray(groups)) return null;
  const group = name => {
    const list = groups.find(g => g?.name === name)?.buckets;
    const buckets = Array.isArray(list) ? list : [];
    return { short: quota(buckets, "5h"), week: quota(buckets, "weekly") };
  };
  const gemini = group("Gemini Models"), other = group("Claude and GPT models");
  return gemini.short || gemini.week || other.short || other.week ? { gemini, other, at } : null;
}

export async function agyUsage() {
  try {
    const cmd = 'PATH="$HOME/.local/bin:/opt/homebrew/bin:$PATH" exec agy usage --json';
    const { code, stdout } = await exec("/bin/sh", ["-c", cmd], { timeout: 20000 });
    return code === 0 ? parseAgyUsage(JSON.parse(stdout)) : null;
  } catch { return null; }
}


export async function diskStats() {
  try {
    const { code, stdout } = await exec("/usr/sbin/diskutil", ["apfs", "list"], { timeout: 5000 });
    // Simulators and disk images have containers too: read the one holding this Mac's data.
    const own = stdout.split("+-- Container ").find(c => c.includes("(Data)")) ?? "";
    const size = own.match(/Size \(Capacity Ceiling\):\s+(\d+) B/);
    const used = own.match(/Capacity In Use By Volumes:\s+(\d+) B/);
    if (code !== 0 || !size || !used) return null;
    const total = Number(size[1]) / 1e9;
    const occupied = Number(used[1]) / 1e9;
    const free = total - occupied;
    return [total, occupied, free].every(Number.isFinite) && total > 0 && free >= 0
      ? { total, used: occupied, free } : null;
  } catch { return null; }
}


export async function batteryStats() {
  try {
    const [pm, io] = await Promise.all([
      exec("/usr/bin/pmset", ["-g", "batt"], { timeout: 3000 }),
      exec("/usr/sbin/ioreg", ["-rn", "AppleSmartBattery"], { timeout: 3000 }),
    ]);
    const percent = pm.stdout.match(/(\d+)%/)?.[1];
    const adapter = io.stdout.match(/\"Watts\"=(\d+)/)?.[1];
    const input = io.stdout.match(/\"SystemPowerIn\"=(\d+)/)?.[1];
    const charging = /\"IsCharging\" = Yes/.test(io.stdout) || /\bcharging\b/i.test(pm.stdout);
    const external = /\"ExternalConnected\" = Yes/.test(io.stdout);
    if (!percent) return null;
    return { percent: Number(percent), charging, external, adapterWatts: Number(adapter) || null, inputWatts: Number(input) ? Number(input) / 1000 : null };
  } catch { return null; }
}


export async function networkStats() {
  try {
    const { code, stdout } = await exec("/sbin/route", ["-n", "get", "default"], { timeout: 3000 });
    if (code !== 0) return null;
    const iface = stdout.match(/interface:\s*(\S+)/)?.[1];
    return iface ? { iface } : null;
  } catch { return null; }
}
