#!/usr/bin/env node
// Install playwright + Chromium locally. Keep the authenticated state outside the repo.
// node dashboard/capture.mjs --host user@host --port PORT --storage-state /absolute/path --phase train
// Dashboard contract: <img id="vast"> and a visible #phase (or data-phase).
import { parseArgs, promisify } from 'node:util';
import { execFile } from 'node:child_process';
import { realpath, mkdtemp, writeFile, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { setTimeout as sleep } from 'node:timers/promises';

const run = promisify(execFile);
const env = process.env;
const { values: args } = parseArgs({ options: {
  ...Object.fromEntries(['host','port','storage-state','phase','dashboard','tag','selector']
    .map(key => [key, { type: 'string' }])),
  once: { type: 'boolean' }, help: { type: 'boolean' }
}});
const usage = `node dashboard/capture.mjs --host USER@HOST --port PORT --storage-state PATH --phase train|eval
  [--dashboard http://127.0.0.1:9200/] [--selector '#vast'] [--tag LABEL] [--once]
  Environment: SSH_HOST, SSH_PORT, VAST_STORAGE_STATE, PHASE, DASHBOARD_URL, VAST_SELECTOR, STUDENT_TAG, FRAMES_DIR`;
const host = args.host ?? env.SSH_HOST;
const port = args.port ?? env.SSH_PORT;
const phase = args.phase ?? env.PHASE ?? env.PHASE_PREFIX;
const state = args['storage-state'] ?? env.VAST_STORAGE_STATE ?? env.STORAGE_STATE;
const tag = args.tag ?? env.STUDENT_TAG ?? 'hw-29a-9t631h';
const panel = args.selector ?? env.VAST_SELECTOR ?? 'img#vast, img#vast-image, img[data-vast]';
const remote = env.FRAMES_DIR ?? 'evidence/evidence/live/timelapse/frames';
const sshOptions = ['-o','BatchMode=yes','-o','ConnectTimeout=5','-o','StrictHostKeyChecking=yes'];
const ssh = command => run('ssh', [...sshOptions, '-p', port, host, command], { timeout: 9000 });
const redaction = `
  header, nav, [role="banner"], input, textarea, [data-private],
  [class*="balance" i], [id*="balance" i], [class*="credit" i],
  [class*="email" i], [class*="api-key" i], [class*="apikey" i],
  [aria-label*="balance" i], [data-testid*="balance" i], [data-redact-vast] {
    filter: blur(16px) !important; opacity: 0 !important; transition: none !important;
  }
  .osano-cm-window, .osano-cm-dialog, [class*="osano-cm"] { display: none !important; }`;

async function instances(page) {
  const label = page.getByText(tag, { exact: false }).first();
  await label.waitFor({ state: 'visible', timeout: 12000 });
  if (!/^https:\/\/cloud\.vast\.ai\/instances\/?([?#]|$)/.test(page.url()))
    throw Error('Expected authenticated Vast.ai Instances page');
  await label.scrollIntoViewIfNeeded();
  // Mark text-only fields too, including unlabelled account totals outside the instance row.
  await page.evaluate(() => {
    for (const el of document.body.querySelectorAll('*')) {
      const text = Array.from(el.childNodes).filter(n => n.nodeType === 3)
        .map(n => n.textContent).join(' ').trim();
      if (/@|api[ _-]?key|balance|credits?|[a-z0-9_-]{32,}/i.test(text) ||
          (/\$\s*\d|\d\s*USD/i.test(text) && !/\/\s*h|hour|hr\b/i.test(el.parentElement?.innerText ?? text))) {
        el.setAttribute('data-redact-vast', '');
        if (/balance|credits?|api[ _-]?key/i.test(text))
          el.nextElementSibling?.setAttribute('data-redact-vast', '');
      }
    }
  });
  await page.addStyleTag({ content: redaction });
  if (!await label.evaluate(el => el.checkVisibility({ checkOpacity: true }) &&
      el.getBoundingClientRect().top < innerHeight && el.getBoundingClientRect().bottom > 0))
    throw Error('Instance label hidden after redaction');
  return page.screenshot({ type: 'jpeg', quality: 70, style: redaction, animations: 'disabled' });
}

async function frame(dash, vast) {
  const photo = await instances(vast);
  const published = await dash.request.put(new URL("/vast.jpg", dash.url()).href, { data: photo, headers: {"Content-Type":"image/jpeg"} });
  if (!published.ok()) throw Error("Cannot publish redacted Vast image");
  const img = dash.locator(panel).first();
  await img.evaluate(async (el, src) => {
    el.removeAttribute('srcset');
    el.src = src;
    el.hidden = false;
    await el.decode();
  }, 'data:image/jpeg;base64,' + photo.toString('base64'));
  await img.waitFor({ state: 'visible' });
  const current = await dash.evaluate(() => document.querySelector('[data-phase]')?.dataset.phase ||
    document.querySelector('#phase')?.textContent?.trim());
  if (current !== phase) throw Error('Dashboard phase missing or different from requested phase');
  if (await dash.locator('body[data-ready="false"]').count()) throw Error("Missing evidence SHA, live GPUs or eval total");
  const jpeg = await dash.screenshot({ type: 'jpeg', quality: 70, animations: 'disabled' });
  if (jpeg.length > 150000) throw Error('Dashboard JPEG exceeds 150 KB');
  return jpeg;
}

async function main() {
  if (args.help) return console.log(usage);
  if (!/^[\w.-]+(?:\/[\w.-]+)*$/.test(remote) || remote.split('/').includes('..') ||
      !/^(?:[\w.][\w.-]*@)?[\w][\w.-]*$/.test(host ?? '') ||
      !/^\d{1,5}$/.test(port ?? '') || +port < 1 || +port > 65535 ||
      !['train','eval'].includes(phase) || !state || !tag.trim()) throw Error(usage);
  const url = new URL(args.dashboard ?? env.DASHBOARD_URL ?? 'http://127.0.0.1:9200/');
  if (!['localhost','127.0.0.1','[::1]'].includes(url.hostname) || url.protocol !== 'http:')
    throw Error('Dashboard must use local HTTP');
  const app = fileURLToPath(new URL('../', import.meta.url));
  const root = await run('git', ['-C', app, 'rev-parse', '--show-toplevel'])
    .then(r => r.stdout.trim(), () => dirname(app.replace(/\/$/, '')));
  const storageState = await realpath(state);
  if (storageState.startsWith(await realpath(root) + sep))
    throw Error('Storage state must be outside the repository');
  const { chromium } = await import('playwright');
  const { stdout } = await ssh(`mkdir -p ~/${remote} && cd ~/${remote} && printf '%s\\n' ${phase}_[0-9][0-9][0-9][0-9].jpg`);
  const last = Math.max(0, ...Array.from(stdout.matchAll(/_(\d{4})\.jpg/g), m => Number(m[1])));
  if (last >= 180) throw Error('Phase already has 180 frames');
  const dir = await mkdtemp(join(tmpdir(), 'coolercheck-'));
  let browser;
  try {
    browser = await chromium.launch();
    const viewport = { width: 1280, height: 720 };
    const vast = await browser.newPage({ viewport, storageState, bypassCSP: true });
    const dash = await browser.newPage({ viewport });
    for (const page of [vast, dash]) page.setDefaultTimeout(12000);
    await Promise.all([
      vast.goto('https://cloud.vast.ai/instances/', { waitUntil: 'domcontentloaded' }),
      dash.goto(url.href, { waitUntil: 'domcontentloaded' })
    ]);
    await vast.getByText(tag, { exact: false }).first().waitFor();
    await dash.waitForFunction(expected => (document.querySelector('[data-phase]')?.dataset.phase ||
      document.querySelector('#phase')?.textContent?.trim()) === expected, phase);
    let due = performance.now();
    for (let n = last + 1; n <= 180; n++) {
      await sleep(Math.max(0, due - performance.now()));
      const jpeg = await frame(dash, vast);
      const name = phase + '_' + String(n).padStart(4, '0') + '.jpg';
      const path = join(dir, name);
      await writeFile(path, jpeg, { mode: 0o600 });
      // Upload outside the recorder's JPEG glob, then publish without overwriting.
      const part = '.' + name + '.' + process.pid + '.part';
      await run('scp', [...sshOptions, '-P', port, path, host + ':' + remote + '/' + part],
        { timeout: 10000 });
      await ssh(`cd ~/${remote} && ln ${part} ${name} && rm ${part}`);
      console.log(new Date().toISOString(), name, jpeg.length);
      if (args.once || n === 180) break;
      due += 20000;
      await sleep(Math.max(0, due - performance.now() - 8000));
      await vast.reload({ waitUntil: 'domcontentloaded', timeout: 10000 });
      await vast.getByText(tag, { exact: false }).first().waitFor();
    }
  } finally {
    await browser?.close();
    await rm(dir, { recursive: true, force: true });
  }
}
main().catch(error => {
  console.error(error.message.split('Call log:')[0]);
  process.exitCode = 1;
});
