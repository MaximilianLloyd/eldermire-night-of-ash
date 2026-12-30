import fs from 'node:fs';
import {
  PREVIEW_URL,
  SFX_DIR,
  SPATIAL_AUDIO_SRC,
  listFilesRecursive,
  recordResult,
} from './report.mjs';

// =============================================================================
// Suite A Constants & Domain Coverage
// =============================================================================

const MIN_WAV_COUNT = 60;
const ALLOWED_SAMPLE_RATES = new Set([22050, 44100]);
const MIN_WAV_DURATION_SEC = 0.08;
const MIN_WAV_RMS = 0.004;

const SFX_CATEGORIES = [
  {
    name: 'foley',
    regex: /footstep|step_|dodge|roll|jump|land|armor|chain|cloth|cape|leather|foley|sprint|walk/i,
  },
  {
    name: 'combat',
    regex:
      /swing|slash|hit|impact|parry|block|clang|crit|sword|dagger|axe|polearm|greatsword|scythe|shield|stagger|cleave|whoosh|blade/i,
  },
  {
    name: 'creatures',
    regex:
      /enemy|boss|growl|roar|hound|wraith|skeleton|golem|butcher|sovereign|lurker|monster|creature|death|hurt|screech|howl|snarl|grunt|hiss|undead/i,
  },
  {
    name: 'world_loops',
    regex:
      /loop|ambient|wind|drone|fire|brazier|hearth|shrine|seal|marsh|bog|citadel|rumble|hum|water|rain|crackle|flame|torch|crypt|ruins/i,
  },
  {
    name: 'wildlife',
    regex:
      /owl|wolf|crow|raven|frog|croak|cricket|bird|insect|bat|cicada|wildlife|bubble|creak|twig|branch|woods|forest/i,
  },
  {
    name: 'interactables',
    regex:
      /chest|shrine|kindle|seal|monolith|pickup|loot|potion|flask|drink|vial|consum|resin|oil|coat|door|gate|lever|bell|chime|interact|level|heal|warp|ash|open/i,
  },
  {
    name: 'ui',
    regex:
      /ui_|click|hover|menu|equip|swap|open|close|button|tab|map|save|toast|confirm|cancel|select|inventory|page|scroll/i,
  },
];

// =============================================================================
// WAV RIFF/PCM Parser & Validator
// =============================================================================

/**
 * Parses and validates a WAV binary buffer (supports extra RIFF chunks before/after `data`).
 */
export function parseAndValidateWav(buf) {
  const errors = [];
  if (!Buffer.isBuffer(buf) || buf.length < 44) {
    return {
      ok: false,
      errors: [`File too small (${buf ? buf.length : 0} bytes < 44 byte WAV minimum)`],
    };
  }

  const riff = buf.toString('ascii', 0, 4);
  const wave = buf.toString('ascii', 8, 12);
  if (riff !== 'RIFF') errors.push(`Invalid RIFF header: "${riff}"`);
  if (wave !== 'WAVE') errors.push(`Invalid WAVE header: "${wave}"`);

  const declaredRiffSize = buf.readUInt32LE(4);
  if (declaredRiffSize + 8 > buf.length + 1) {
    errors.push(`RIFF chunk size (${declaredRiffSize + 8}) exceeds file size (${buf.length})`);
  }

  let fmt = null;
  let dataChunk = null;
  let offset = 12;

  while (offset + 8 <= buf.length) {
    const id = buf.toString('ascii', offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    const payloadOffset = offset + 8;

    if (payloadOffset + size > buf.length) {
      errors.push(
        `Chunk "${id}" at offset ${offset} has size ${size} exceeding file length ${buf.length}`
      );
      break;
    }

    if (id === 'fmt ') {
      if (size < 16) {
        errors.push(`"fmt " chunk too short (${size} < 16 bytes)`);
      } else {
        fmt = {
          audioFormat: buf.readUInt16LE(payloadOffset),
          channels: buf.readUInt16LE(payloadOffset + 2),
          sampleRate: buf.readUInt32LE(payloadOffset + 4),
          byteRate: buf.readUInt32LE(payloadOffset + 8),
          blockAlign: buf.readUInt16LE(payloadOffset + 12),
          bitsPerSample: buf.readUInt16LE(payloadOffset + 14),
        };
      }
    } else if (id === 'data') {
      dataChunk = { offset: payloadOffset, size };
    }

    // RIFF chunks are word-aligned (padded by 1 byte if size is odd)
    offset = payloadOffset + size + (size & 1);
  }

  if (!fmt) {
    errors.push('Missing "fmt " chunk');
  } else {
    if (fmt.audioFormat !== 1) {
      errors.push(`Expected PCM audioFormat=1, got ${fmt.audioFormat}`);
    }
    if (fmt.channels !== 1) {
      errors.push(`Expected mono (channels=1 for HRTF 3D spatialization), got ${fmt.channels}`);
    }
    if (!ALLOWED_SAMPLE_RATES.has(fmt.sampleRate)) {
      errors.push(`Expected sampleRate 22050 or 44100, got ${fmt.sampleRate}`);
    }
    if (fmt.bitsPerSample !== 16) {
      errors.push(`Expected 16-bit PCM, got ${fmt.bitsPerSample}-bit`);
    }
    const expectedBlockAlign = fmt.channels * (fmt.bitsPerSample / 8);
    if (fmt.blockAlign !== expectedBlockAlign) {
      errors.push(`Invalid blockAlign=${fmt.blockAlign} (expected ${expectedBlockAlign})`);
    }
    const expectedByteRate = fmt.sampleRate * expectedBlockAlign;
    if (fmt.byteRate !== expectedByteRate) {
      errors.push(`Invalid byteRate=${fmt.byteRate} (expected ${expectedByteRate})`);
    }
  }

  let durationSec = 0;
  let rms = 0;
  let peak = 0;
  let sampleCount = 0;

  if (!dataChunk) {
    errors.push('Missing "data" chunk');
  } else if (dataChunk.size === 0) {
    errors.push('Empty "data" chunk (0 bytes)');
  } else if (fmt && fmt.bitsPerSample === 16 && fmt.channels >= 1 && fmt.sampleRate > 0) {
    if (dataChunk.size % 2 !== 0) {
      errors.push(`Odd data chunk byte count (${dataChunk.size}) for 16-bit PCM`);
    }
    sampleCount = Math.floor(dataChunk.size / 2);
    durationSec = sampleCount / (fmt.sampleRate * fmt.channels);
    if (durationSec < MIN_WAV_DURATION_SEC) {
      errors.push(
        `Duration too short: ${durationSec.toFixed(4)}s < ${MIN_WAV_DURATION_SEC}s minimum`
      );
    }

    let sumSq = 0;
    for (let i = 0; i < sampleCount; i++) {
      const s = buf.readInt16LE(dataChunk.offset + i * 2) / 32768;
      const abs = Math.abs(s);
      if (abs > peak) peak = abs;
      sumSq += s * s;
    }
    rms = sampleCount > 0 ? Math.sqrt(sumSq / sampleCount) : 0;

    if (!Number.isFinite(rms) || peak === 0) {
      errors.push('Corrupted or completely silent audio buffer (peak=0)');
    } else if (rms <= MIN_WAV_RMS) {
      errors.push(`Audio buffer nearly silent: RMS=${rms.toFixed(5)} <= ${MIN_WAV_RMS}`);
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    meta: {
      bytes: buf.length,
      audioFormat: fmt?.audioFormat ?? -1,
      channels: fmt?.channels ?? -1,
      sampleRate: fmt?.sampleRate ?? -1,
      bitsPerSample: fmt?.bitsPerSample ?? -1,
      sampleCount,
      durationSec,
      rms,
      peak,
    },
  };
}

// =============================================================================
// Suite A — Python-Generated WAV Asset Integrity (Disk & HTTP)
// =============================================================================

export async function runSuiteADisk() {
  const failures = [];
  if (!fs.existsSync(SFX_DIR)) {
    recordResult('Suite A', 'WAV Asset Disk Integrity', false, 'public/sfx/ missing', [
      `Directory not found: ${SFX_DIR}`,
    ]);
    return [];
  }

  const wavFiles = listFilesRecursive(SFX_DIR, '.wav');
  if (wavFiles.length < MIN_WAV_COUNT) {
    failures.push(
      `Found only ${wavFiles.length} .wav file(s) in ${SFX_DIR}; expected at least ${MIN_WAV_COUNT}`
    );
  }

  // Cross-check against SFX_MANIFEST in src/game/spatialAudio.ts if present
  if (fs.existsSync(SPATIAL_AUDIO_SRC)) {
    const srcText = fs.readFileSync(SPATIAL_AUDIO_SRC, 'utf8');
    const manifestMatch = srcText.match(/export const SFX_MANIFEST[^=]*=\s*\[([\s\S]*?)\]/);
    if (manifestMatch) {
      const expectedIds = Array.from(
        manifestMatch[1].matchAll(/['"]([a-z0-9_/-]+)['"]/gi),
        (m) => m[1]
      );
      const presentBasenames = new Set(wavFiles.map((f) => f.rel.replace(/\.wav$/i, '')));
      for (const id of expectedIds) {
        if (!presentBasenames.has(id)) {
          failures.push(`Missing manifest WAV asset: public/sfx/${id}.wav`);
        }
      }
    }
  }

  // Check category coverage across all 7 required sound domains
  const categoryCounts = new Map();
  for (const cat of SFX_CATEGORIES) {
    const matches = wavFiles.filter((f) => cat.regex.test(f.rel));
    categoryCounts.set(cat.name, matches.length);
    if (matches.length === 0) {
      failures.push(`No WAV files matched expected audio category "${cat.name}"`);
    }
  }

  let validCount = 0;
  let minDur = Infinity;
  let maxDur = 0;
  let minRms = Infinity;
  let maxRms = 0;
  const sampleRatesSeen = new Set();

  /** @type {Array<{ rel: string, full: string, bytes: number }>} */
  const diskInventory = [];

  for (const wf of wavFiles) {
    const buf = fs.readFileSync(wf.full);
    diskInventory.push({ rel: wf.rel, full: wf.full, bytes: buf.length });
    const parsed = parseAndValidateWav(buf);
    if (!parsed.ok) {
      failures.push(`${wf.rel}: ${parsed.errors.join('; ')}`);
    } else {
      validCount++;
      minDur = Math.min(minDur, parsed.meta.durationSec);
      maxDur = Math.max(maxDur, parsed.meta.durationSec);
      minRms = Math.min(minRms, parsed.meta.rms);
      maxRms = Math.max(maxRms, parsed.meta.rms);
      sampleRatesSeen.add(parsed.meta.sampleRate);
    }
  }

  const catSummary = Array.from(categoryCounts.entries())
    .map(([k, v]) => `${k}:${v}`)
    .join(', ');

  const passed = failures.length === 0;
  const detail =
    wavFiles.length === 0
      ? '0 WAV files found'
      : `${validCount}/${wavFiles.length} valid mono 16-bit PCM (dur ${minDur.toFixed(2)}-${maxDur.toFixed(2)}s, RMS ${minRms.toFixed(3)}-${maxRms.toFixed(3)})`;

  recordResult('Suite A', 'WAV Disk Header, PCM & Category Integrity', passed, detail, failures);
  console.log(
    `       Categories: ${catSummary} | Sample rates: [${Array.from(sampleRatesSeen).join(', ')}]`
  );

  return diskInventory;
}

export async function runSuiteAHttp(diskInventory) {
  const failures = [];
  if (diskInventory.length === 0) {
    recordResult('Suite A', 'WAV HTTP Asset Serving (Vite Preview)', false, 'No WAVs to verify', [
      'Disk scan found 0 WAV files to verify over HTTP',
    ]);
    return;
  }

  const CONCURRENCY = 16;
  let okCount = 0;
  let idx = 0;

  async function worker() {
    while (idx < diskInventory.length) {
      const item = diskInventory[idx++];
      const encodedRel = item.rel
        .split('/')
        .map((seg) => encodeURIComponent(seg))
        .join('/');
      const url = `${PREVIEW_URL}/sfx/${encodedRel}`;
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
        if (res.status !== 200) {
          failures.push(`HTTP ${res.status} for ${url}`);
          continue;
        }
        const ab = await res.arrayBuffer();
        const buf = Buffer.from(ab);
        if (buf.length !== item.bytes) {
          failures.push(
            `Byte size mismatch for /sfx/${item.rel}: HTTP=${buf.length} vs disk=${item.bytes} (dist/ may be stale — run npm run build)`
          );
          continue;
        }
        if (
          buf.length < 12 ||
          buf.toString('ascii', 0, 4) !== 'RIFF' ||
          buf.toString('ascii', 8, 12) !== 'WAVE'
        ) {
          failures.push(`HTTP body for /sfx/${item.rel} is not a valid RIFF/WAVE payload`);
          continue;
        }
        okCount++;
      } catch (err) {
        failures.push(`Fetch error for ${url}: ${err?.message ?? String(err)}`);
      }
    }
  }

  const workers = Array.from({ length: Math.min(CONCURRENCY, diskInventory.length) }, () =>
    worker()
  );
  await Promise.all(workers);

  recordResult(
    'Suite A',
    'WAV HTTP Integrity (Vite Preview 200s)',
    failures.length === 0,
    `${okCount}/${diskInventory.length} WAVs served HTTP 200 & byte-verified`,
    failures
  );
}
