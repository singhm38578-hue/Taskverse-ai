import assert from 'node:assert/strict';
import {
  addMeetingActionItem,
  addMeetingReference,
  appendMeetingChatMessage,
  createDirectCall,
  createLiveMeeting,
  endLiveMeeting,
  getDirectCall,
  getIceServersConfig,
  getLiveMeeting,
  hostManageParticipant,
  inviteMemberToMeeting,
  joinLiveMeeting,
  leaveLiveMeeting,
  listCallsForUser,
  listLiveMeetings,
  purgeRtcWorkspaceForTest,
  relayCallSignal,
  relayMeetingSignal,
  updateDirectCallAction,
  updateMeetingNotes,
  type RtcUserRef,
} from '../server/realtimeRtcStore';

const WS_A = 'ws-rtc-test-alpha';
const WS_B = 'ws-rtc-test-beta';

const owner: RtcUserRef = { uid: 'uid-owner', email: 'owner@acme.test', name: 'Owner User', role: 'Owner' };
const manager: RtcUserRef = { uid: 'uid-mgr', email: 'mgr@acme.test', name: 'Manager User', role: 'Manager' };
const memberA: RtcUserRef = { uid: 'uid-mema', email: 'alice@acme.test', name: 'Alice Member', role: 'Member' };
const memberB: RtcUserRef = { uid: 'uid-memb', email: 'bob@acme.test', name: 'Bob Member', role: 'Member' };
const outsider: RtcUserRef = { uid: 'uid-out', email: 'out@other.test', name: 'Outsider', role: 'Member' };

let passed = 0;
function test(name: string, fn: () => void) {
  try {
    fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  } catch (err) {
    console.error(`FAIL: ${name}`);
    throw err;
  }
}

try {
  test('ICE config defaults to public Google STUN without fake TURN', () => {
    const cfg = getIceServersConfig();
    assert.ok(Array.isArray(cfg.iceServers) && cfg.iceServers.length >= 1);
    assert.equal(typeof cfg.turnConfigured, 'boolean');
    assert.ok(cfg.note.length > 0);
  });

  test('Direct call lifecycle: create, caller cannot accept, callee accepts, mute, reconnect, end', () => {
    const call = createDirectCall({
      workspaceId: WS_A,
      caller: owner,
      calleeEmail: memberA.email,
      calleeName: memberA.name,
    });
    assert.equal(call.workspaceId, WS_A);
    assert.equal(call.status, 'calling');

    // Caller cannot accept their own call
    const selfAccept = updateDirectCallAction({
      workspaceId: WS_A,
      callId: call.id,
      actor: owner,
      action: 'accept',
    });
    assert.equal(selfAccept.ok, false);
    if (!selfAccept.ok) assert.equal(selfAccept.status, 400);

    // Caller cannot reject their own call
    const selfReject = updateDirectCallAction({
      workspaceId: WS_A,
      callId: call.id,
      actor: owner,
      action: 'reject',
    });
    assert.equal(selfReject.ok, false);
    if (!selfReject.ok) assert.equal(selfReject.status, 400);

    // Non-participant denied (403)
    const intruder = updateDirectCallAction({
      workspaceId: WS_A,
      callId: call.id,
      actor: memberB,
      action: 'accept',
    });
    assert.equal(intruder.ok, false);
    if (!intruder.ok) assert.equal(intruder.status, 403);

    // Cross-workspace lookup returns null
    assert.equal(getDirectCall(WS_B, call.id), null);

    // Callee accepts
    const accepted = updateDirectCallAction({
      workspaceId: WS_A,
      callId: call.id,
      actor: memberA,
      action: 'accept',
    });
    assert.equal(accepted.ok, true);
    if (accepted.ok) {
      assert.equal(accepted.call.status, 'connected');
      assert.ok(accepted.call.answeredAt);
    }

    // Mute toggle
    const muted = updateDirectCallAction({
      workspaceId: WS_A,
      callId: call.id,
      actor: memberA,
      action: 'mute',
      muted: true,
    });
    assert.equal(muted.ok, true);
    if (muted.ok) assert.equal(muted.call.calleeMuted, true);

    // Reconnecting -> Connected transition
    const reconn = updateDirectCallAction({
      workspaceId: WS_A,
      callId: call.id,
      actor: owner,
      action: 'reconnecting',
    });
    assert.equal(reconn.ok, true);
    if (reconn.ok) assert.equal(reconn.call.status, 'reconnecting');

    const back = updateDirectCallAction({
      workspaceId: WS_A,
      callId: call.id,
      actor: owner,
      action: 'connected',
    });
    assert.equal(back.ok, true);
    if (back.ok) assert.equal(back.call.status, 'connected');

    // End call
    const ended = updateDirectCallAction({
      workspaceId: WS_A,
      callId: call.id,
      actor: owner,
      action: 'end',
    });
    assert.equal(ended.ok, true);
    if (ended.ok) assert.equal(ended.call.status, 'ended');
  });

  test('Direct call reject marks status declined and blocks non-participant signaling', () => {
    const call = createDirectCall({
      workspaceId: WS_A,
      caller: memberA,
      calleeEmail: memberB.email,
      calleeName: memberB.name,
    });

    // Unauthorized signaling blocked
    const badSig = relayCallSignal({
      workspaceId: WS_A,
      callId: call.id,
      from: outsider,
      signalType: 'offer',
      data: { type: 'offer', sdp: 'fake' },
    });
    assert.equal(badSig.ok, false);
    if (!badSig.ok) assert.equal(badSig.status, 403);

    // Authorized signaling succeeds (0 delivered since offline)
    const okSig = relayCallSignal({
      workspaceId: WS_A,
      callId: call.id,
      from: memberA,
      signalType: 'offer',
      data: { type: 'offer', sdp: 'v=0' },
    });
    assert.equal(okSig.ok, true);

    const declined = updateDirectCallAction({
      workspaceId: WS_A,
      callId: call.id,
      actor: memberB,
      action: 'reject',
    });
    assert.equal(declined.ok, true);
    if (declined.ok) assert.equal(declined.call.status, 'declined');

    // Workspace B sees zero calls from Workspace A
    assert.equal(listCallsForUser(WS_B, owner).length, 0);
  });

  test('Private room meeting RBAC: invited/manager allowed, uninvited member blocked (403)', () => {
    const meeting = createLiveMeeting({
      workspaceId: WS_A,
      host: owner,
      title: 'Executive Roadmap',
      description: 'Private Q1 planning',
      isPrivate: true,
      invitedEmails: [memberA.email],
      invitedAgentIds: ['ag-pm'],
    });
    assert.equal(meeting.status, 'active');
    assert.equal(meeting.isPrivate, true);

    // Uninvited member B cannot see or join private meeting
    assert.equal(listLiveMeetings(WS_A, memberB).some((m) => m.id === meeting.id), false);
    const deniedJoin = joinLiveMeeting({ workspaceId: WS_A, meetingId: meeting.id, user: memberB });
    assert.equal(deniedJoin.ok, false);
    if (!deniedJoin.ok) assert.equal(deniedJoin.status, 403);

    // Invited member A can join
    const aliceJoin = joinLiveMeeting({ workspaceId: WS_A, meetingId: meeting.id, user: memberA });
    assert.equal(aliceJoin.ok, true);

    // Manager can access even if not explicitly invited
    const mgrJoin = joinLiveMeeting({ workspaceId: WS_A, meetingId: meeting.id, user: manager });
    assert.equal(mgrJoin.ok, true);

    // Cross-workspace isolation
    assert.equal(getLiveMeeting(WS_B, meeting.id), null);
    assert.equal(listLiveMeetings(WS_B, owner).length, 0);
  });

  test('Meeting signaling requires joined membership; host controls enforce RBAC', () => {
    const meeting = createLiveMeeting({
      workspaceId: WS_A,
      host: owner,
      title: 'Sprint Standup',
      isPrivate: false,
    });

    // Cannot signal before joining
    const unjoinedSig = relayMeetingSignal({
      workspaceId: WS_A,
      meetingId: meeting.id,
      from: memberB,
      toUid: owner.uid,
      signalType: 'ice',
      data: { candidate: 'candidate:1' },
    });
    assert.equal(unjoinedSig.ok, false);
    if (!unjoinedSig.ok) assert.equal(unjoinedSig.status, 403);

    joinLiveMeeting({ workspaceId: WS_A, meetingId: meeting.id, user: memberA });
    joinLiveMeeting({ workspaceId: WS_A, meetingId: meeting.id, user: memberB });

    const validSig = relayMeetingSignal({
      workspaceId: WS_A,
      meetingId: meeting.id,
      from: memberA,
      toUid: memberB.uid,
      signalType: 'offer',
      data: { type: 'offer', sdp: 'v=0' },
    });
    assert.equal(validSig.ok, true);

    // Regular member cannot host-mute or remove or end
    const memMute = hostManageParticipant({
      workspaceId: WS_A,
      meetingId: meeting.id,
      actor: memberA,
      targetUid: memberB.uid,
      action: 'mute',
    });
    assert.equal(memMute.ok, false);
    if (!memMute.ok) assert.equal(memMute.status, 403);

    const memEnd = endLiveMeeting(WS_A, meeting.id, memberA);
    assert.equal(memEnd.ok, false);
    if (!memEnd.ok) assert.equal(memEnd.status, 403);

    // Host can mute, unmute, remove
    const hostMute = hostManageParticipant({
      workspaceId: WS_A,
      meetingId: meeting.id,
      actor: owner,
      targetUid: memberB.uid,
      action: 'mute',
    });
    assert.equal(hostMute.ok, true);
    if (hostMute.ok) {
      const bob = hostMute.meeting.participants.find((p) => p.uid === memberB.uid);
      assert.equal(bob?.hostMuted, true);
      assert.equal(bob?.micEnabled, false);
    }

    const hostRemove = hostManageParticipant({
      workspaceId: WS_A,
      meetingId: meeting.id,
      actor: owner,
      targetUid: memberB.uid,
      action: 'remove',
    });
    assert.equal(hostRemove.ok, true);
    if (hostRemove.ok) {
      assert.equal(hostRemove.meeting.participants.some((p) => p.uid === memberB.uid), false);
    }

    // Leave works
    const left = leaveLiveMeeting(WS_A, meeting.id, memberA);
    assert.equal(left.ok, true);
    if (left.ok) {
      assert.equal(left.meeting.participants.some((p) => p.uid === memberA.uid), false);
    }

    // Invite, chat, references, action items, notes
    const invited = inviteMemberToMeeting({
      workspaceId: WS_A,
      meetingId: meeting.id,
      actor: owner,
      email: 'new@acme.test',
    });
    assert.equal(invited.ok, true);
    if (invited.ok) assert.ok(invited.meeting.invitedEmails.includes('new@acme.test'));

    const msg = appendMeetingChatMessage({
      workspaceId: WS_A,
      meetingId: meeting.id,
      senderType: 'user',
      senderId: owner.uid,
      senderName: owner.name,
      senderRole: owner.role,
      text: 'Let us ship the API docs today.',
      linkedProjectId: 'proj-1',
    });
    assert.ok(msg && msg.text.includes('API docs'));

    const withRef = addMeetingReference({
      workspaceId: WS_A,
      meetingId: meeting.id,
      kind: 'project',
      refId: 'proj-1',
      title: 'Launch Campaign',
      status: 'Active',
      addedBy: owner.name,
    });
    assert.equal(withRef?.references.length, 1);

    const withAct = addMeetingActionItem({
      workspaceId: WS_A,
      meetingId: meeting.id,
      title: 'Publish onboarding checklist',
      assigneeName: memberA.name,
      assigneeEmail: memberA.email,
      priority: 'High',
      createdInWorkspace: true,
      createdBy: owner.name,
    });
    assert.equal(withAct?.actionItems.length, 1);

    const withNotes = updateMeetingNotes(WS_A, meeting.id, 'Agreed on Friday launch.', 'Short summary.');
    assert.equal(withNotes?.notes, 'Agreed on Friday launch.');
    assert.equal(withNotes?.summary, 'Short summary.');

    // Host ends meeting; joining ended meeting returns 409
    const ended = endLiveMeeting(WS_A, meeting.id, owner);
    assert.equal(ended.ok, true);
    const rejoin = joinLiveMeeting({ workspaceId: WS_A, meetingId: meeting.id, user: memberA });
    assert.equal(rejoin.ok, false);
    if (!rejoin.ok) assert.equal(rejoin.status, 409);
  });

  console.log(`\nALL ${passed} REALTIME RTC TESTS PASSED`);
} finally {
  purgeRtcWorkspaceForTest(WS_A);
  purgeRtcWorkspaceForTest(WS_B);
}
