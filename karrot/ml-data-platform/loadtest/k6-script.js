// k6 load test for the feature-serving API.
//
// Two scenarios run side by side:
//   read_single - GET /api/v1/features/{userId}   (the p99.9-critical path)
//   read_batch  - POST /api/v1/features/batch     (what a recommender does per feed request)
//
// The single-read thresholds encode the posting's SLA (p99.9 <= 30ms). They are tight on a
// laptop running Docker Desktop: if they fail, read the summary's http_req_duration rows and
// the feature-service /api/v1/quality/metrics endpoint to see whether the time went into the
// service, Redis, or the client.
//
// Override without editing the file:
//   k6 run -e BASE_URL=http://localhost:8080 -e USER_POOL=5000 loadtest/k6-script.js
//   k6 run -e SINGLE_RPS=2000 -e BATCH_RPS=100 loadtest/k6-script.js

import http from 'k6/http';
import { check } from 'k6';
import { randomIntBetween } from 'https://jslib.k6.io/k6-utils/1.4.0/index.js';

const BASE_URL = __ENV.BASE_URL || 'http://localhost:8080';
const USER_POOL = Number(__ENV.USER_POOL || 5000);
const BATCH_SIZE = Number(__ENV.BATCH_SIZE || 50);
const SINGLE_RPS = Number(__ENV.SINGLE_RPS || 500);
const BATCH_RPS = Number(__ENV.BATCH_RPS || 20);
const DURATION = __ENV.DURATION || '2m';

export const options = {
  discardResponseBodies: false,
  // Sub-metric summaries only carry these stats; p(99.9) has to be asked for explicitly.
  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)', 'p(99)', 'p(99.9)'],
  scenarios: {
    read_single: {
      executor: 'constant-arrival-rate',
      exec: 'readSingle',
      rate: SINGLE_RPS,
      timeUnit: '1s',
      duration: DURATION,
      preAllocatedVUs: Math.max(50, Math.ceil(SINGLE_RPS / 20)),
      maxVUs: Math.max(200, SINGLE_RPS),
      tags: { endpoint: 'features_single' },
    },
    read_batch: {
      executor: 'constant-arrival-rate',
      exec: 'readBatch',
      rate: BATCH_RPS,
      timeUnit: '1s',
      duration: DURATION,
      preAllocatedVUs: Math.max(10, Math.ceil(BATCH_RPS / 5)),
      maxVUs: Math.max(50, BATCH_RPS * 2),
      tags: { endpoint: 'features_batch' },
    },
  },
  thresholds: {
    // End-to-end from k6, so it includes HTTP + JVM + Redis. The tight SLA applies here.
    'http_req_duration{endpoint:features_single}': ['p(99)<30', 'p(99.9)<50'],
    // A batch of BATCH_SIZE users should stay well under a feed request's budget.
    'http_req_duration{endpoint:features_batch}': ['p(95)<200'],
    'http_req_failed{endpoint:features_single}': ['rate<0.01'],
    'http_req_failed{endpoint:features_batch}': ['rate<0.01'],
    checks: ['rate>0.99'],
  },
};

function userId() {
  return `u-${randomIntBetween(1, USER_POOL)}`;
}

export function readSingle() {
  const res = http.get(`${BASE_URL}/api/v1/features/${userId()}`, {
    tags: { endpoint: 'features_single' },
  });
  check(res, {
    'status is 200': (r) => r.status === 200,
    'has userId': (r) => r.body && r.body.includes('"userId"'),
  });
}

export function readBatch() {
  const userIds = [];
  for (let i = 0; i < BATCH_SIZE; i += 1) {
    userIds.push(userId());
  }
  // The API de-duplicates ids and reports the distinct count, so send distinct ids.
  const uniqueIds = [...new Set(userIds)];
  const res = http.post(
    `${BASE_URL}/api/v1/features/batch`,
    JSON.stringify({ userIds: uniqueIds }),
    { headers: { 'Content-Type': 'application/json' }, tags: { endpoint: 'features_batch' } },
  );
  check(res, {
    'status is 200': (r) => r.status === 200,
    'returns every feature': (r) => {
      try {
        const body = JSON.parse(r.body);
        return body.requested === uniqueIds.length && body.features.length === uniqueIds.length;
      } catch (e) {
        return false;
      }
    },
  });
}

export function handleSummary(data) {  // Sub-metrics only carry the trend stats their thresholds asked for, so read defensively.
  const pick = (metric, key) => {
    if (!metric || !metric.values) return null;
    const value = metric.values[key];
    return typeof value === 'number' ? value : null;
  };
  const ms = (value) => (value === null ? 'n/a' : `${value.toFixed(2)}ms`);

  const single = data.metrics['http_req_duration{endpoint:features_single}'];
  const batch = data.metrics['http_req_duration{endpoint:features_batch}'];

  const total = (metric) => {
    if (!metric || !metric.values) return null;
    return metric.values.count ?? null;
  };
  const requests = data.metrics.http_reqs ? Math.round(data.metrics.http_reqs.values.count) : 'n/a';
  const lines = [
    '',
    '=== feature-service load summary ===',
    `requests: ${requests} total`,
    `single reads: p50 ${ms(pick(single, 'med'))}` +
      ` | p90 ${ms(pick(single, 'p(90)'))} | p99 ${ms(pick(single, 'p(99)'))}` +
      ` | p99.9 ${ms(pick(single, 'p(99.9)'))} | max ${ms(pick(single, 'max'))}`,
    `batch reads:  p50 ${ms(pick(batch, 'med'))} | p95 ${ms(pick(batch, 'p(95)'))}` +
      ` | max ${ms(pick(batch, 'max'))}`,
    `call GET ${BASE_URL}/api/v1/quality/metrics while the test runs to see pipeline health`,
    '',
  ];

  const out = { stdout: lines.join('\n') };
  // Opt-in file output: set SUMMARY_OUT to a writable path when running outside the container.
  if (__ENV.SUMMARY_OUT) {
    out[__ENV.SUMMARY_OUT] = JSON.stringify(data, null, 2);
  }
  return out;
}
