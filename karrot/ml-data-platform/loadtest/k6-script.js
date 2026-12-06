// k6 gRPC load test for the Karrot ML data platform demo.
//
// The threshold is the posting's own number: p99.9 under 30ms ("p99.9 기준 30ms 이하"), the same
// budget the server uses to call itself DEGRADED. It is asserted on grpc_req_duration, which k6
// measures end to end (client -> gRPC -> Go -> Redis and back), while the service reports its own
// server-side percentiles at GET :8080/metrics.
//
// Run locally:
//   k6 run loadtest/k6-script.js
//   k6 run -e SINGLE_RPS=2000 -e BATCH_RPS=40 -e DURATION=5m loadtest/k6-script.js
// Through compose:
//   docker compose --profile loadtest run --rm k6
import grpc from 'k6/net/grpc';
import { check } from 'k6';
import { Counter } from 'k6/metrics';

const GRPC_ADDR = __ENV.GRPC_ADDR || 'localhost:50051';
const PROTO_DIR = __ENV.PROTO_DIR || '../src/serving/proto';
const USER_POOL = Number(__ENV.USER_POOL || 5000);
const SINGLE_RPS = Number(__ENV.SINGLE_RPS || 400);
const BATCH_RPS = Number(__ENV.BATCH_RPS || 20);
const BATCH_USERS = Number(__ENV.BATCH_USERS || 20);
const DURATION = __ENV.DURATION || '2m';
const P999_BUDGET = Number(__ENV.P999_BUDGET || 30);
// Calling services named in x-caller-id, picked at random per request (rate limiting is per caller).
const CALLERS = (__ENV.CALLERS || 'k6').split(',');
// WINDOW_SECONDS > 0 tags every request with the window it started in (after WARMUP_SECONDS) and
// reports p99.9 per window; requests during the warm-up are tagged "warmup".
const WINDOW_SECONDS = Number(__ENV.WINDOW_SECONDS || 0);
const WARMUP_SECONDS = Number(__ENV.WARMUP_SECONDS || 0);
// SLOW_LOG_MS > 0 logs every GetFeatures that took at least this long, as seen by the VU, with the
// x-request-id the server logs too (diagnosis only).
const SLOW_LOG_MS = Number(__ENV.SLOW_LOG_MS || 0);

const SERVICE = 'featurestore.v1.FeatureStoreService';

const client = new grpc.Client();
client.load([PROTO_DIR], 'feature_store.proto');

let connected = false;

function connect() {
  if (!connected) {
    client.connect(GRPC_ADDR, { plaintext: true });
    connected = true;
  }
  return client;
}

// A rate-limited (RESOURCE_EXHAUSTED) or limiter-down (UNAVAILABLE) answer is a deliberate
// rejection, not a broken response: it is counted here and kept out of the check failures.
const rejections = new Counter('grpc_rejections');

function durationSeconds(text) {
  const m = /^(\d+)(s|m)$/.exec(text);
  if (!m) throw new Error(`DURATION must look like 630s or 10m, got ${text}`);
  return Number(m[1]) * (m[2] === 'm' ? 60 : 1);
}

function windowTag(start) {
  const elapsed = (Date.now() - start) / 1000 - WARMUP_SECONDS;
  return elapsed < 0 ? 'warmup' : String(Math.floor(elapsed / WINDOW_SECONDS));
}

function tagsFor(endpoint, data) {
  return WINDOW_SECONDS > 0 ? { endpoint, window: windowTag(data.start) } : { endpoint };
}

function metadata() {
  return {
    'x-caller-id': CALLERS[Math.floor(Math.random() * CALLERS.length)],
    'x-request-id': `${__VU}-${__ITER}`,
  };
}

function isRejection(res) {
  return !!res && (res.status === grpc.StatusResourceExhausted || res.status === grpc.StatusUnavailable);
}

function userId() {
  // Local RNG on purpose: no jslib import, so the script also runs on an air-gapped machine.
  return `u-${1 + Math.floor(Math.random() * USER_POOL)}`;
}

const thresholds = {
  'grpc_req_duration{endpoint:features_single}': [`p(99.9)<${P999_BUDGET}`],
  'grpc_req_duration{endpoint:features_batch}': [`p(99.9)<${P999_BUDGET}`],
  checks: ['rate>0.99'],
};
if (WINDOW_SECONDS > 0) {
  // A threshold per window makes k6 report that window's submetric in the summary.
  const windows = Math.ceil((durationSeconds(DURATION) - WARMUP_SECONDS) / WINDOW_SECONDS);
  for (let w = 0; w < windows; w++) {
    for (const endpoint of ['features_single', 'features_batch']) {
      thresholds[`grpc_req_duration{endpoint:${endpoint},window:${w}}`] = [`p(99.9)<${P999_BUDGET}`];
      thresholds[`grpc_rejections{endpoint:${endpoint},window:${w}}`] = ['count>=0'];
    }
    // The same window split by outcome: OK (0) and limiter-down UNAVAILABLE (14).
    for (const code of [0, 14]) {
      thresholds[`grpc_req_duration{endpoint:features_single,window:${w},status:${code}}`] = [`p(99.9)<${P999_BUDGET}`];
    }
  }
}

export const options = {
  scenarios: {
    // One lookup per feed request: the shape the posting's 100K rps describes.
    features_single: {
      exec: 'singleRead',
      executor: 'constant-arrival-rate',
      rate: SINGLE_RPS,
      timeUnit: '1s',
      duration: DURATION,
      preAllocatedVUs: Math.max(10, Math.min(200, Math.ceil(SINGLE_RPS / 5))),
      maxVUs: Math.max(20, Math.min(500, SINGLE_RPS * 2)),
      tags: { scenario: 'single' },
    },
    // One lookup per page of candidates: the batch API.
    features_batch: {
      exec: 'batchRead',
      executor: 'constant-arrival-rate',
      rate: BATCH_RPS,
      timeUnit: '1s',
      duration: DURATION,
      preAllocatedVUs: Math.max(5, Math.min(50, Math.ceil(BATCH_RPS / 2))),
      maxVUs: Math.max(10, BATCH_RPS * 5),
      tags: { scenario: 'batch' },
    },
  },
  thresholds,
  summaryTrendStats: ['avg', 'min', 'med', 'p(90)', 'p(95)', 'p(99)', 'p(99.9)', 'max'],
};

export function setup() {
  const start = Date.now();
  console.log(`T0 ${start}`); // experiment harnesses align fault injection to this line
  return { start };
}

export function singleRead(data) {
  const c = connect();
  const tags = tagsFor('features_single', data);
  const md = metadata();
  const sent = Date.now();
  const res = c.invoke(`${SERVICE}/GetFeatures`, { user_id: userId() }, { tags, metadata: md });
  const took = Date.now() - sent;
  if (SLOW_LOG_MS > 0 && took >= SLOW_LOG_MS) {
    console.log(`SLOW id=${md['x-request-id']} sent_ms=${sent} took_ms=${took} status=${res ? res.status : -1}`);
  }
  if (isRejection(res)) {
    rejections.add(1, tags);
    return;
  }
  check(res, {
    'single: rpc ok': (r) => r && r.status === grpc.StatusOK,
    // A miss is a valid answer (cold start), not a failure; only a broken response is.
    'single: has a features message': (r) => !!(r && r.message && r.message.features),
  });
}

export function batchRead(data) {
  const c = connect();
  const ids = [];
  for (let i = 0; i < BATCH_USERS; i++) {
    ids.push(userId());
  }
  const tags = tagsFor('features_batch', data);
  const res = c.invoke(`${SERVICE}/BatchGetFeatures`, { user_ids: ids }, { tags, metadata: metadata() });
  if (isRejection(res)) {
    rejections.add(1, tags);
    return;
  }
  check(res, {
    'batch: rpc ok': (r) => r && r.status === grpc.StatusOK,
    'batch: returns one feature per user': (r) =>
      !!(r && r.message && r.message.features && r.message.features.length === BATCH_USERS),
  });
}

export function handleSummary(data) {
  const latencyByEndpoint = Object.fromEntries(
    Object.entries(data.metrics)
      .filter(([name]) => name.startsWith('grpc_req_duration'))
      .map(([name, metric]) => [name, metric.values]),
  );
  const rejectionsByTag = Object.fromEntries(
    Object.entries(data.metrics)
      .filter(([name]) => name.startsWith('grpc_rejections'))
      .map(([name, metric]) => [name, metric.values.count]),
  );
  const latency = data.metrics.grpc_req_duration;
  return {
    stdout: JSON.stringify(
      {
        requests: data.metrics.grpc_reqs ? data.metrics.grpc_reqs.values.count : undefined,
        latency,
        latencyByEndpoint,
        rejectionsByTag,
        checks: data.metrics.checks,
        thresholdsByMetric: Object.fromEntries(
          Object.entries(data.metrics)
            .filter(([, metric]) => metric.thresholds)
            .map(([name, metric]) => [name, metric.thresholds]),
        ),
        failedThresholds: Object.entries(data.metrics)
          .filter(([, metric]) => metric.thresholds)
          .flatMap(([name, metric]) =>
            Object.entries(metric.thresholds)
              .filter(([, passed]) => !passed.ok)
              .map(([threshold]) => ({ metric: name, threshold })),
          ),
      },
      null,
      2,
    ),
  };
}
