import assert from 'node:assert/strict';
import fs from 'node:fs';
import { normalizeRoomMode, roomModePersonaDirective } from '../server/voiceEngine.ts';

let passed = 0;

function runTest(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

runTest('normalizeRoomMode accepts valid modes and defaults invalid input to business', () => {
  assert.equal(normalizeRoomMode('business'), 'business');
  assert.equal(normalizeRoomMode('chill'), 'chill');
  assert.equal(normalizeRoomMode('study'), 'study');
  assert.equal(normalizeRoomMode('invalid'), 'business');
  assert.equal(normalizeRoomMode(undefined), 'business');
  assert.equal(normalizeRoomMode(null), 'business');
});

runTest('roomModePersonaDirective differentiates Business, Chill, and Study tones', () => {
  const biz = roomModePersonaDirective('business');
  const chill = roomModePersonaDirective('chill');
  const study = roomModePersonaDirective('study');

  assert.match(biz, /startup/i);
  assert.match(biz, /execution/i);
  assert.match(chill, /Hinglish/i);
  assert.match(chill, /podcast/i);
  assert.match(study, /mentor|analogies|quiz/i);
});

runTest('runUnifiedRoomTurn uses single-call gemini-3.5-flash-lite inside voiceEngine.ts', () => {
  const src = fs.readFileSync('server/voiceEngine.ts', 'utf8');
  const start = src.indexOf('export async function runUnifiedRoomTurn');
  assert.ok(start !== -1, 'runUnifiedRoomTurn missing');
  const body = src.slice(start, start + 6000);
  assert.match(body, /modelOverride:\s*'gemini-3\.5-flash-lite'/);
  assert.match(body, /2–3 sentences/);
});

runTest('POST /api/meeting/room-turn is authenticated and workspace-scoped', () => {
  const srv = fs.readFileSync('server.ts', 'utf8');
  const idx = srv.indexOf("app.post('/api/meeting/room-turn'");
  assert.ok(idx !== -1, 'room-turn route missing');
  const block = srv.slice(idx, idx + 4000);
  assert.match(block, /requireVerifiedAuth/);
  assert.match(block, /verifyWorkspaceMembership\(workspaceId, caller\)/);
  assert.match(block, /runUnifiedRoomTurn\(/);
});

runTest('MeetingRoomPage displays 3 Room Mode pills and routes group turns to /api/meeting/room-turn', () => {
  const page = fs.readFileSync('src/pages/MeetingRoomPage.tsx', 'utf8');
  assert.match(page, /💼 Business & Work/);
  assert.match(page, /☕ Chill & Hangout/);
  assert.match(page, /🧠 Study & Brainstorm/);
  assert.match(page, /fetch\('\/api\/meeting\/room-turn'/);
});

console.log(`\nSummary: ${passed}/5 room mode checks passed.`);
