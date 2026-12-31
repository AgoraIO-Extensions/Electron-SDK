import createAgoraRtcEngine from '../AgoraSdk';
import { RdtStreamType } from '../Private/AgoraBase';
import {
  AgoraElectronBridge,
  EVENT_PROCESSORS,
  emitEvent,
} from '../Private/internal/IrisApiEngine';

// CSD-81104: RDT / media control data is binary. It must not go through the
// JSON (0x00 truncates it, invalid UTF-8 crashes iris), but through buffers.
const payload = new Uint8Array([
  0xa5, 0x00, 0x80, 0xff, 0xc3, 0x28, 0x00, 0x7f,
]);
const connection = { channelId: 'ch', localUid: 1 };

let callApi: jest.SpyInstance;

beforeEach(() => {
  callApi = jest.spyOn(AgoraElectronBridge, 'CallApi');
});

afterEach(() => {
  callApi.mockRestore();
});

function lastCall() {
  const [funcName, params, buffers, bufferCount] =
    callApi.mock.calls[callApi.mock.calls.length - 1];
  return { funcName, params: JSON.parse(params), buffers, bufferCount };
}

test.each([
  [
    'sendRdtMessage',
    'RtcEngine_sendRdtMessage_ea5e5d7',
    (e: any) =>
      e.sendRdtMessage(
        123,
        RdtStreamType.RdtStreamData,
        payload,
        payload.length
      ),
  ],
  [
    'sendMediaControlMessage',
    'RtcEngine_sendMediaControlMessage_77edd82',
    (e: any) => e.sendMediaControlMessage(123, payload, payload.length),
  ],
  [
    'sendRdtMessageEx',
    'RtcEngineEx_sendRdtMessageEx_3a2998e',
    (e: any) =>
      e.sendRdtMessageEx(
        123,
        RdtStreamType.RdtStreamData,
        payload,
        payload.length,
        connection
      ),
  ],
  [
    'sendMediaControlMessageEx',
    'RtcEngineEx_sendMediaControlMessageEx_907822a',
    (e: any) =>
      e.sendMediaControlMessageEx(123, payload, payload.length, connection),
  ],
  // RtcEngineEx_* calls used to skip the buffer switch, so
  // sendStreamMessageEx never passed its data either.
  [
    'sendStreamMessageEx',
    'RtcEngineEx_sendStreamMessageEx_0c34857',
    (e: any) => e.sendStreamMessageEx(1, payload, payload.length, connection),
  ],
])('%s passes data in buffers', (_name, apiType, send) => {
  send(createAgoraRtcEngine());
  const { funcName, params, buffers, bufferCount } = lastCall();
  expect(funcName).toBe(apiType);
  expect(params.data).toBeUndefined();
  expect(params.length).toBe(payload.length);
  expect(bufferCount).toBe(1);
  expect(Array.from(buffers[0])).toEqual(Array.from(payload));
});

test('onRdtMessage receives data from buffers', () => {
  const engine = createAgoraRtcEngine();
  const callback = jest.fn();
  engine.addListener('onRdtMessage', callback);
  emitEvent(
    'onRdtMessage',
    // emitEvent clears preprocess after one call; pass a copy like handleEvent
    { ...EVENT_PROCESSORS.IRtcEngineEventHandler },
    {
      connection,
      userId: 123,
      type: RdtStreamType.RdtStreamData,
      data: 140000000000,
      length: payload.length,
    },
    [payload]
  );
  engine.removeListener('onRdtMessage', callback);
  expect(callback).toBeCalledTimes(1);
  const [, userId, type, data, length] = callback.mock.calls[0];
  expect(userId).toBe(123);
  expect(type).toBe(RdtStreamType.RdtStreamData);
  expect(Array.from(data)).toEqual(Array.from(payload));
  expect(length).toBe(payload.length);
});

test('onMediaControlMessage receives data from buffers', () => {
  const engine = createAgoraRtcEngine();
  const callback = jest.fn();
  engine.addListener('onMediaControlMessage', callback);
  emitEvent(
    'onMediaControlMessage',
    // emitEvent clears preprocess after one call; pass a copy like handleEvent
    { ...EVENT_PROCESSORS.IRtcEngineEventHandler },
    { connection, userId: 123, data: 140000000000, length: payload.length },
    [payload]
  );
  engine.removeListener('onMediaControlMessage', callback);
  expect(callback).toBeCalledTimes(1);
  const [, userId, data, length] = callback.mock.calls[0];
  expect(userId).toBe(123);
  expect(Array.from(data)).toEqual(Array.from(payload));
  expect(length).toBe(payload.length);
});
